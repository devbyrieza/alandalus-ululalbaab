"use client";

import { useEffect, useRef, useState } from "react";
import { ShieldCheck, User, Video } from "lucide-react";
import Swal from "sweetalert2";

type ExamProctorProps = {
  onLimitReached?: () => void;
  className?: string;
};

export default function ExamProctor({ onLimitReached, className = "" }: ExamProctorProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const violationLimitRef = useRef(false);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState(false);
  const [warnings, setWarnings] = useState(0);

  useEffect(() => {
    let cancelled = false;

    async function initCamera() {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { width: { ideal: 320 }, height: { ideal: 240 }, facingMode: "user" },
          audio: false,
        });

        if (cancelled) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }

        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          setCameraActive(true);
        }
      } catch (err) {
        console.warn("Camera access not available or denied:", err);
        setCameraError(true);
      }
    }

    initCamera();

    return () => {
      cancelled = true;
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    const handleVisibilityChange = () => {
      if (!document.hidden || violationLimitRef.current) return;

      setWarnings((prev) => {
        const nextCount = prev + 1;

        if (nextCount >= 3) {
          violationLimitRef.current = true;
          Swal.fire({
            icon: "warning",
            title: "Peringatan Pengawas Ujian",
            html: `
              <p style="font-size: 13px; color: #475569; margin-top: 6px;">
                Anda terdeteksi berpindah tab browser / membuka aplikasi lain sebanyak <strong>3 kali</strong>.
              </p>
              <div style="background: #fef2f2; border: 1px solid #fee2e2; border-radius: 12px; padding: 10px; margin-top: 12px;">
                <strong style="color: #dc2626; font-size: 13px;">Tetap kerjakan ujian dengan jujur dan mandiri.</strong>
              </div>
            `,
            confirmButtonColor: "#0D7A5F",
            confirmButtonText: "Mengerti",
            allowOutsideClick: false,
          }).then(() => {
            onLimitReached?.();
          });
        } else {
          Swal.fire({
            icon: "warning",
            title: "Peringatan Pengawas Ujian!",
            html: `
              <p style="font-size: 13px; color: #475569; margin-top: 6px;">
                Anda terdeteksi berpindah tab browser / membuka aplikasi lain!
              </p>
              <div style="background: #fef2f2; border: 1px solid #fee2e2; border-radius: 12px; padding: 10px; margin-top: 12px;">
                <strong style="color: #dc2626; font-size: 14px;">Pelanggaran ke-${nextCount} dari 3</strong>
                <p style="font-size: 11px; color: #b91c1c; margin: 4px 0 0;">
                  Jika mencapai 3 pelanggaran, ujian dapat dihentikan.
                </p>
              </div>
            `,
            confirmButtonColor: "#0D7A5F",
            confirmButtonText: "Saya Mengerti, Kembali ke Ujian",
            allowOutsideClick: false,
          });
        }

        return nextCount;
      });
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => document.removeEventListener("visibilitychange", handleVisibilityChange);
  }, [onLimitReached]);

  return (
    <div className={`fixed bottom-24 right-4 z-40 w-44 sm:bottom-6 sm:right-6 sm:w-56 ${className}`}>
      <div className="overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-stone-100 px-3 py-2">
          <div className="flex items-center gap-1.5">
            <Video className="h-3.5 w-3.5 text-emerald-600" />
            <span className="text-[10px] font-black uppercase tracking-wider text-stone-700">
              Kamera Pengawas
            </span>
          </div>
          <span
            className={`flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[9px] font-bold ${
              cameraActive
                ? "border border-emerald-200 bg-emerald-50 text-emerald-700"
                : "border border-red-200 bg-red-50 text-red-600"
            }`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                cameraActive ? "animate-pulse bg-emerald-500" : "bg-red-500"
              }`}
            />
            {cameraActive ? "Aktif" : "Nonaktif"}
          </span>
        </div>

        <div className="relative flex aspect-video items-center justify-center bg-slate-900">
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            className={`h-full w-full scale-x-[-1] object-cover ${cameraActive ? "block" : "hidden"}`}
          />
          {!cameraActive && (
            <div className="p-2 text-center">
              <User className="mx-auto mb-1 h-6 w-6 animate-pulse text-emerald-400" />
              <p className="text-[9px] font-bold text-slate-300">
                {cameraError ? "Kamera tidak tersedia" : "Menyiapkan kamera..."}
              </p>
            </div>
          )}
          <div className="pointer-events-none absolute inset-2 rounded-lg border border-dashed border-emerald-400/40" />
        </div>

        <div className="space-y-1 px-3 py-2 text-[9px] font-medium text-stone-500">
          <div className="flex items-center justify-between">
            <span>Status Wajah</span>
            <span className="flex items-center gap-1 font-bold text-emerald-700">
              <ShieldCheck className="h-3 w-3" /> Terpantau
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span>Peringatan Tab</span>
            <span className={`font-bold ${warnings > 0 ? "text-red-600" : "text-stone-700"}`}>
              {warnings} / 3
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
