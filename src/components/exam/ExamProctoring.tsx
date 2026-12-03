"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { ShieldAlert, ShieldCheck, Video } from "lucide-react";
import Swal from "sweetalert2";

type ExamType = "kepribadian" | "kesiapan";

const MAX_WARNINGS = 3;

/**
 * Pengawasan ujian untuk tes Kepribadian & Kesiapan:
 * - kamera pengawas
 * - deteksi pindah tab/halaman
 * - auto-submit setelah 3 pelanggaran
 *
 * Di halaman tes, beri atribut `data-exam-active="true"` pada container utama.
 * Halaman CBT Akademik punya pengawasan sendiri.
 */
export default function ExamProctoring() {
  const pathname = usePathname();

  const examType: ExamType | null = pathname.includes(
    "/ujian/kepribadian",
  )
    ? "kepribadian"
    : pathname.includes("/ujian/kesiapan")
      ? "kesiapan"
      : null;

  const [examActive, setExamActive] = useState(false);
  const [cameraActive, setCameraActive] = useState(false);
  const [warnings, setWarnings] = useState(0);

  const videoRef = useRef<HTMLVideoElement>(null);
  const limitReachedRef = useRef(false);
  const submittingRef = useRef(false);
  const warningsRef = useRef(0);

  // Aktif hanya ketika container ujian sudah tampil (bukan locked/already done)
  useEffect(() => {
    if (!examType) return;

    const checkActive = () => {
      const active = Boolean(
        document.querySelector('[data-exam-active="true"]'),
      );
      setExamActive(active);
    };

    checkActive();
    const observer = new MutationObserver(checkActive);
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["data-exam-active"],
    });

    return () => observer.disconnect();
  }, [examType]);

  // Kamera pengawas
  useEffect(() => {
    if (!examActive) return;

    let stream: MediaStream | null = null;

    async function initCamera() {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            width: { ideal: 320 },
            height: { ideal: 240 },
            facingMode: "user",
          },
          audio: false,
        });
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          setCameraActive(true);
        }
      } catch {
        setCameraActive(false);
      }
    }

    initCamera();

    return () => {
      if (stream) stream.getTracks().forEach((track) => track.stop());
      setCameraActive(false);
    };
  }, [examActive]);

  // Deteksi pindah tab/halaman
  useEffect(() => {
    if (!examActive || !examType) return;

    const forceSubmit = async () => {
      if (submittingRef.current) return;
      submittingRef.current = true;

      Swal.fire({
        icon: "error",
        title: "Ujian Dihentikan",
        html: `
          <p style="font-size: 13px; color: #475569; margin-top: 6px;">
            Anda terdeteksi berpindah tab/halaman sebanyak <strong>${MAX_WARNINGS} kali</strong>.
          </p>
          <div style="background: #fef2f2; border: 1px solid #fee2e2; border-radius: 12px; padding: 10px; margin-top: 12px;">
            <strong style="color: #dc2626; font-size: 13px;">Jawaban sedang dikumpulkan otomatis...</strong>
          </div>
        `,
        allowOutsideClick: false,
        allowEscapeKey: false,
        showConfirmButton: false,
      });

      try {
        let answers: Record<number, number> = {};
        if (typeof window !== "undefined") {
          const draftKey = Object.keys(localStorage).find((key) =>
            key.endsWith(`_ujian_${examType}_draft`),
          );
          if (draftKey) {
            try {
              const parsed = JSON.parse(localStorage.getItem(draftKey) || "{}");
              if (parsed && typeof parsed === "object") {
                answers = parsed;
              }
            } catch {
              // abaikan draft rusak
            }
          }
        }

        const params = new URLSearchParams(window.location.search);
        const pendaftarId = params.get("pendaftarId");

        const res = await fetch("/api/pendaftar/ujian/submit", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            type: examType,
            answers,
            ...(pendaftarId ? { pendaftar_id: pendaftarId } : {}),
          }),
        });

        if (!res.ok) {
          const json = await res.json().catch(() => ({}));
          throw new Error(json?.error || "Gagal mengumpulkan jawaban.");
        }

        if (typeof window !== "undefined") {
          Object.keys(localStorage)
            .filter((key) => key.endsWith(`_ujian_${examType}_draft`))
            .forEach((key) => localStorage.removeItem(key));
        }

        await Swal.fire({
          icon: "success",
          title: "Jawaban Dikumpulkan",
          text: "Ujian dihentikan karena pelanggaran. Jawaban Anda sudah tersimpan.",
          confirmButtonColor: "#0D7A5F",
          allowOutsideClick: false,
        });
      } catch (err: any) {
        await Swal.fire({
          icon: "error",
          title: "Gagal Mengumpulkan",
          text:
            err?.message ||
            "Jawaban gagal dikumpulkan. Silakan hubungi panitia.",
          confirmButtonColor: "#dc2626",
          allowOutsideClick: false,
        });
      } finally {
        window.location.href = "/dashboard/pendaftar/undangan-seleksi";
      }
    };

    const handleVisibilityChange = () => {
      if (!document.hidden || limitReachedRef.current) return;

      warningsRef.current += 1;
      const nextCount = warningsRef.current;
      setWarnings(nextCount);

      if (nextCount >= MAX_WARNINGS) {
        limitReachedRef.current = true;
        void forceSubmit();
      } else {
        Swal.fire({
          icon: "warning",
          title: "Peringatan Pengawas Ujian",
          html: `
            <p style="font-size: 13px; color: #475569; margin-top: 6px;">
              Anda terdeteksi berpindah tab browser / membuka aplikasi lain!
            </p>
            <div style="background: #fef2f2; border: 1px solid #fee2e2; border-radius: 12px; padding: 10px; margin-top: 12px;">
              <strong style="color: #dc2626; font-size: 14px;">Pelanggaran ke-${nextCount} dari ${MAX_WARNINGS}</strong>
              <p style="font-size: 11px; color: #b91c1c; margin: 4px 0 0;">
                Jika mencapai ${MAX_WARNINGS} pelanggaran, ujian akan dihentikan dan jawaban dikumpulkan otomatis.
              </p>
            </div>
          `,
          confirmButtonColor: "#0D7A5F",
          confirmButtonText: "Saya Mengerti, Kembali ke Soal",
          allowOutsideClick: false,
        });
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () =>
      document.removeEventListener("visibilitychange", handleVisibilityChange);
  }, [examActive, examType]);

  if (!examActive || !examType) return null;

  return (
    <div className="fixed bottom-4 left-4 z-[60] w-56 rounded-2xl border border-slate-200 bg-white/95 p-3 shadow-xl backdrop-blur">
      <div className="mb-2 flex items-center justify-between">
        <span className="flex items-center gap-1 text-[10px] font-black uppercase tracking-wider text-slate-700">
          <Video className="h-3.5 w-3.5 text-emerald-600" /> Kamera Pengawas
        </span>
        <span
          className={`rounded-full px-1.5 py-0.5 text-[9px] font-bold ${
            warnings >= MAX_WARNINGS
              ? "bg-red-100 text-red-700"
              : "bg-emerald-50 text-emerald-700"
          }`}
        >
          {warnings}/{MAX_WARNINGS}
        </span>
      </div>

      <div className="relative aspect-video overflow-hidden rounded-xl bg-slate-900">
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted
          className={`h-full w-full scale-x-[-1] object-cover ${
            cameraActive ? "block" : "hidden"
          }`}
        />
        {!cameraActive && (
          <div className="absolute inset-0 flex flex-col items-center justify-center p-2 text-center">
            <ShieldAlert className="mb-1 h-6 w-6 text-amber-400" />
            <span className="text-[9px] text-slate-300">Kamera tidak aktif</span>
          </div>
        )}
      </div>

      <div className="mt-2 flex items-center gap-1 text-[9px] font-bold text-slate-500">
        <ShieldCheck className="h-3 w-3 text-emerald-600" /> Jangan pindah
        tab/halaman
      </div>
    </div>
  );
}
