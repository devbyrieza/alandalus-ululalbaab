import { prisma } from "./prisma";
import { invalidateAdminPendaftarCache } from "./redis";
import {
  calculateFinalScore,
  evaluateAkademikGrade,
  evaluateKepribadianGrade,
  evaluateQuranGrade,
  evaluateHafalanGrade,
  evaluateArabGrade,
  evaluateWawancaraGrade,
  evaluateKesiapanGrade,
  evaluateStatusGrade,
  determineFinalDecision } from "./grading";

/**
 * ─── SCORING & GRADING SYSTEM ───
 * File ini mengelola semua logika perhitungan nilai seleksi.
 * Tugas utamanya: Normalisasi data, Penggabungan Nilai (Merge), 
 * dan Penentuan Kelulusan Otomatis.
 */

/**
 * normalizeSantriScore
 * Mengubah skala 1-5 (dari form penguji) menjadi skala 0-100.
 * Rumus: Nilai * 20.
 */
export function normalizeSantriScore(avg1to5: number): number {
  if (!avg1to5) return 0;
  return Math.min(100, Math.max(0, avg1to5 * 20));
}

/**
 * calculateOrangTuaScore
 * Menghitung skor wawancara orang tua berdasarkan jawaban A/B/C.
 * A = 100, B = 75, C = 50.
 */
export function calculateOrangTuaScore(detail: any): number {
  if (!detail) return 0;
  const keys = Array.from({ length: 12 }, (_, i) => `q${i + 1}`);
  let totalPoints = 0;
  let counted = 0;

  keys.forEach((key) => {
    const val = detail[key];
    if (val) {
      counted++;
      if (val.startsWith("A")) totalPoints += 100;
      else if (val.startsWith("B")) totalPoints += 75;
      else if (val.startsWith("C")) totalPoints += 50;
    }
  });

  return counted > 0 ? totalPoints / counted : 0;
}

/**
 * recalculateNilaiUjian
 * FUNGSI INTI: Menghitung total nilai akhir santri.
 * Menggabungkan semua data ujian (Al-Quran, Akademik, Wawancara) menjadi satu kesimpulan.
 */
export async function recalculateNilaiUjian(pendaftarId: string, overrideStatus?: string) {
  // 1. Ambil semua rekaman nilai untuk pendaftar ini (bisa lebih dari satu jika diinput bertahap)
  let allNilai = await prisma.nilaiUjian.findMany({
    where: { pendaftar_id: pendaftarId },
    orderBy: { updated_at: "desc" } });

  if (allNilai.length === 0) {
    if (!overrideStatus) return null;
    
    // Buat record kosong agar bisa menyimpan override status meskipun belum ada nilai sama sekali
    const emptyRecord = await prisma.nilaiUjian.create({
      data: { pendaftar_id: pendaftarId }
    });
    allNilai = [emptyRecord];
  }

  const isEffectivelyEmpty = (v: any) => {
    if (v == null || v === "") return true;
    if (typeof v === "object") {
      if (Array.isArray(v)) return v.length === 0;
      const keys = Object.keys(v);
      if (keys.length === 0) return true;
      // Check if all values inside are also null/empty
      return keys.every((key) => v[key] == null || v[key] === "");
    }
    return false;
  };

  // 2. MASTER MERGE: Gabungkan semua field dari catatan lama ke yang baru jika ada yang kosong
  const master: any = {};
  const jsonFields = ["nilai_tes_tertulis", "detail_akademik", "detail_kepribadian", "detail_kesiapan", "detail_quran", "detail_wawancara", "detail_cawalsan"];

  allNilai.forEach((record) => {
    Object.entries(record).forEach(([key, val]) => {
      if (["id", "created_at", "updated_at", "pendaftar_id"].includes(key))
        return;

      if (!isEffectivelyEmpty(val)) {
        if (jsonFields.includes(key) && typeof val === "object" && val !== null && !Array.isArray(val)) {
          // DEEP MERGE only for known JSON fields to avoid breaking Decimal objects
          if (!master[key]) master[key] = {};
          Object.entries(val).forEach(([subK, subV]) => {
            if (subV != null && subV !== "" && (master[key][subK] == null || master[key][subK] === "")) {
              master[key][subK] = subV;
            }
          });
        } else if (isEffectivelyEmpty(master[key])) {
          master[key] = val;
        }
      }
    });
  });

  // 3. Normalisasi & Ekstraksi Nilai
  const ak = (master.score_akademik != null ? Number(master.score_akademik) : (master.nilai_tes_tertulis_total != null ? Number(master.nilai_tes_tertulis_total) : null));
  const quran = (master.score_quran != null ? Number(master.score_quran) : (master.nilai_tes_quran != null ? Number(master.nilai_tes_quran) : null));
  const kp = master.score_kepribadian != null ? Number(master.score_kepribadian) : null;
  const ks = master.score_kesiapan != null ? Number(master.score_kesiapan) : null;

  let ws = master.score_wawancara != null ? Number(master.score_wawancara) : (master.nilai_wawancara_santri != null ? Number(master.nilai_wawancara_santri) : null);
  
  if (ws != null && ws <= 10 && ws > 0) ws = normalizeSantriScore(ws);

  const calculatedWo =
    master.detail_cawalsan && !isEffectivelyEmpty(master.detail_cawalsan)
      ? calculateOrangTuaScore(master.detail_cawalsan)
      : 0;
  const manualWo =
    master.nilai_wawancara_ortu != null
      ? Number(master.nilai_wawancara_ortu)
      : null;

  // Skor Ortu hanya valid jika hasil wawancara > 1 atau input manual > 1.
  // Nilai 0/1 adalah placeholder "belum ada", bukan nilai selesai.
  const wo =
    calculatedWo > 0
      ? calculatedWo
      : manualWo != null && manualWo > 1
        ? manualWo
        : null;

  // Nilai Lanjutan Khusus SMA / MA Langsung
  const hafalan = (master.score_hafalan != null ? Number(master.score_hafalan) : (master.nilai_hafalan_total != null ? Number(master.nilai_hafalan_total) : null));
  const arab = (master.score_arab != null ? Number(master.score_arab) : (master.nilai_arab_total != null ? Number(master.nilai_arab_total) : null));

  // Fetch data pendaftar untuk verifikasi jenjang (SMA/MA vs MTs/IL/SMP)
  const pendaftar = await prisma.pendaftar.findUnique({
    where: { id: pendaftarId },
    include: { orang_tua: true }
  });
  const rawJenjang = (pendaftar?.jenjang || "").toUpperCase();
  // Hanya jalur langsung SMA atau langsung MA (tanpa IL) yang memiliki 8 komponen nilai
  const isDirectSMAorMA = rawJenjang === "SMA" || rawJenjang === "MA";

  // Ambil data skipped_stages jika ada di dalam detail_akademik
  let skippedStages: string[] = [];
  if (master.detail_akademik) {
    let da = master.detail_akademik;
    if (typeof da === "string") {
      try { da = JSON.parse(da); } catch (e) {}
    }
    if (da && Array.isArray(da.skipped_stages)) {
      skippedStages = da.skipped_stages;
    }
  }

  // 4. Hitung Skor Akhir secara dinamis (Weighted Average) berdasarkan komponen yang aktif
  let totalWeighted = 0;
  let totalWeight = 0;

  if (isDirectSMAorMA) {
    // 8 Komponen Nilai untuk Jalur Langsung SMA / MA:
    // Akademik (20%), Bacaan Al-Qur'an (20%), Hafalan Al-Qur'an (15%), Lisan B. Arab (15%), Wawancara Santri (10%), Wawancara Ortu (10%), Kepribadian (5%), Kesiapan (5%)
    if (!skippedStages.includes("AKADEMIK")) {
      totalWeighted += (ak || 0) * 0.20;
      totalWeight += 0.20;
    }
    if (!skippedStages.includes("QURAN")) {
      totalWeighted += (quran || 0) * 0.20;
      totalWeight += 0.20;
    }
    if (!skippedStages.includes("HAFALAN")) {
      totalWeighted += (hafalan || 0) * 0.15;
      totalWeight += 0.15;
    }
    if (!skippedStages.includes("ARAB") && !skippedStages.includes("LISAN_ARAB")) {
      totalWeighted += (arab || 0) * 0.15;
      totalWeight += 0.15;
    }
    if (!skippedStages.includes("WAWANCARA_SANTRI")) {
      totalWeighted += (ws || 0) * 0.10;
      totalWeight += 0.10;
    }
    if (!skippedStages.includes("WAWANCARA_ORTU")) {
      totalWeighted += (wo || 0) * 0.10;
      totalWeight += 0.10;
    }
    if (!skippedStages.includes("KEPRIBADIAN")) {
      totalWeighted += (kp || 0) * 0.05;
      totalWeight += 0.05;
    }
    if (!skippedStages.includes("KESIAPAN")) {
      totalWeighted += (ks || 0) * 0.05;
      totalWeight += 0.05;
    }
  } else {
    // 6 Komponen Nilai Standar (SMP IT, MTs, IL):
    // Akademik (30%), Bacaan Al-Qur'an (30%), Wawancara Santri (10%), Wawancara Ortu (10%), Kepribadian (10%), Kesiapan (10%)
    if (!skippedStages.includes("AKADEMIK")) {
      totalWeighted += (ak || 0) * 0.30;
      totalWeight += 0.30;
    }
    if (!skippedStages.includes("QURAN")) {
      totalWeighted += (quran || 0) * 0.30;
      totalWeight += 0.30;
    }
    if (!skippedStages.includes("WAWANCARA_SANTRI")) {
      totalWeighted += (ws || 0) * 0.10;
      totalWeight += 0.10;
    }
    if (!skippedStages.includes("WAWANCARA_ORTU")) {
      totalWeighted += (wo || 0) * 0.10;
      totalWeight += 0.10;
    }
    if (!skippedStages.includes("KEPRIBADIAN")) {
      totalWeighted += (kp || 0) * 0.10;
      totalWeight += 0.10;
    }
    if (!skippedStages.includes("KESIAPAN")) {
      totalWeighted += (ks || 0) * 0.10;
      totalWeight += 0.10;
    }
  }

  const totalScore = totalWeight > 0 ? (totalWeighted / totalWeight) : 0;

  // 5. Tentukan Status Kelulusan (Matriks A/B/C)
  const isAkGraded = ak != null || skippedStages.includes("AKADEMIK");
  const isQuranGraded = quran != null || skippedStages.includes("QURAN");
  const isKpGraded = kp != null || skippedStages.includes("KEPRIBADIAN");
  const isKsGraded = ks != null || skippedStages.includes("KESIAPAN");
  const isWsGraded = ws != null || skippedStages.includes("WAWANCARA_SANTRI");
  const isWoGraded = wo != null || skippedStages.includes("WAWANCARA_ORTU");
  const isHafalanGraded = hafalan != null || skippedStages.includes("HAFALAN");
  const isArabGraded = arab != null || skippedStages.includes("ARAB") || skippedStages.includes("LISAN_ARAB");

  const allGraded = isDirectSMAorMA
    ? (isAkGraded && isQuranGraded && isKpGraded && isKsGraded && isWsGraded && isWoGraded && isHafalanGraded && isArabGraded)
    : (isAkGraded && isQuranGraded && isKpGraded && isKsGraded && isWsGraded && isWoGraded);

  let status: string = "BELUM LENGKAP";

  if (allGraded || overrideStatus) {
    const grades: any = {
      quran: skippedStages.includes("QURAN") ? "A" as const : (master.detail_quran?.rekomendasi ? evaluateStatusGrade(master.detail_quran.rekomendasi) : evaluateQuranGrade(quran || 0)),
      akademik: skippedStages.includes("AKADEMIK") ? "A" as const : evaluateAkademikGrade(ak || 0),
      kepribadian: skippedStages.includes("KEPRIBADIAN") ? "A" as const : evaluateKepribadianGrade(kp || 0),
      kesiapan: skippedStages.includes("KESIAPAN") ? "A" as const : evaluateKesiapanGrade(ks || 0),
      wawancaraSantri: skippedStages.includes("WAWANCARA_SANTRI") ? "A" as const : evaluateWawancaraGrade(ws || 0),
      wawancaraOrangTua: skippedStages.includes("WAWANCARA_ORTU") ? "A" as const : evaluateWawancaraGrade(wo || 0),
    };

    if (isDirectSMAorMA) {
      grades.hafalan = skippedStages.includes("HAFALAN") ? "A" as const : evaluateHafalanGrade(hafalan || 0);
      grades.arab = (skippedStages.includes("ARAB") || skippedStages.includes("LISAN_ARAB")) ? "A" as const : evaluateArabGrade(arab || 0);
    }

    status = overrideStatus || determineFinalDecision(grades, isDirectSMAorMA);

    // 6. Sinkronisasi ke Tabel Pendaftar & Pengumuman
    if (pendaftar && !["enrolled", "re_registered", "accepted"].includes(pendaftar.status_pendaftaran)) {
      const displayLabel = status === "DITERIMA" ? "Diterima" : (status === "DITOLAK" ? "Ditolak" : "Cadangan");

      await prisma.pendaftar.updateMany({
        where: { id: pendaftarId, status_pendaftaran: { notIn: ["enrolled", "re_registered", "accepted", "tested"] } },
        data: { status_pendaftaran: "tested" }
      });

      await prisma.pengumuman.upsert({
        where: { pendaftar_id: pendaftarId },
        update: { status_kelulusan: displayLabel, is_published: false },
        create: { pendaftar_id: pendaftarId, status_kelulusan: displayLabel, is_published: false, tahun_ajaran_id: pendaftar.tahun_ajaran_id }
      });

      console.log(`[Scoring] Semua ujian selesai. Status ${pendaftar.nama_lengkap} → tested. Rekomendasi: ${displayLabel}. Menunggu Rapat Kelulusan & publish manual Admin.`);
    }
  } else {
    const someGraded = ak != null || quran != null || kp != null || ks != null || ws != null || wo != null || hafalan != null || arab != null;
    if (someGraded && pendaftar && ["docs_verified", "scheduled", "selection", "tested"].includes(pendaftar.status_pendaftaran)) {
      await prisma.pendaftar.update({
        where: { id: pendaftarId },
        data: { status_pendaftaran: "testing" }
      });
    }
  }

  // 8. Simpan Hasil Akhir ke Database (Update yang terbaru/utama)
  const mainRecord = await prisma.nilaiUjian.update({
    where: { id: allNilai[0].id },
    data: {
      ...master,
      score_akademik: ak,
      nilai_tes_tertulis_total: ak, // Override Decimal field
      score_quran: quran,
      nilai_tes_quran: quran, // Override Decimal field
      score_kepribadian: kp,
      score_kesiapan: ks,
      score_wawancara: ws,
      nilai_wawancara_santri: ws,
      nilai_wawancara_ortu: wo,
      score_hafalan: hafalan,
      nilai_hafalan_total: hafalan,
      score_arab: arab,
      nilai_arab_total: arab,
      total_score: totalScore,
      nilai_total: totalScore,
      status_kelulusan: status,
      updated_at: new Date()
    }
  });

  // 9. Bersihkan duplikat jika ada (Hanya sisakan satu record utama)
  if (allNilai.length > 1) {
    const idsToDelete = allNilai.slice(1).map(n => n.id);
    await prisma.nilaiUjian.deleteMany({
      where: { id: { in: idsToDelete } }
    });
  }

  await invalidateAdminPendaftarCache();
  return mainRecord;
}
