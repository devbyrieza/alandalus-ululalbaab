/**
 * GET /api/pendaftar/status
 * Mengambil status pendaftaran untuk layout dashboard
 * Query: pendaftar_id (dari session)
 */
import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { prisma } from "@/lib/prisma";
import { syncPendaftarStatus } from "@/lib/status-sync";

export const dynamic = "force-dynamic";
export const revalidate = 0;

// JADWAL H+1 s/d H+14 (Maksimal 2 Pekan):
// 1. Pendaftar hanya dapat memilih jadwal mulai BESOK (H+1). Jadwal hari ini tidak dapat dipilih.
// 2. Pendaftar hanya dapat memilih jadwal maksimal 14 hari (2 pekan) ke depan.
function getEarliestSelectableDate(): Date {
  const WIB_OFFSET_MS = 7 * 60 * 60 * 1000;
  const nowWIB = new Date(Date.now() + WIB_OFFSET_MS);
  return new Date(
    Date.UTC(
      nowWIB.getUTCFullYear(),
      nowWIB.getUTCMonth(),
      nowWIB.getUTCDate() + 1,
      0, 0, 0, 0
    ) - WIB_OFFSET_MS,
  );
}

function getLatestSelectableDate(): Date {
  const WIB_OFFSET_MS = 7 * 60 * 60 * 1000;
  const nowWIB = new Date(Date.now() + WIB_OFFSET_MS);
  return new Date(
    Date.UTC(
      nowWIB.getUTCFullYear(),
      nowWIB.getUTCMonth(),
      nowWIB.getUTCDate() + 14,
      23, 59, 59, 999
    ) - WIB_OFFSET_MS,
  );
}

export async function GET(request: NextRequest) {
  try {
    // Auth Check
    const cookieStore = await cookies();
    const sessionCookie = cookieStore.get("al_session");
    if (!sessionCookie) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const session = JSON.parse(sessionCookie.value);

    const { searchParams } = new URL(request.url);
    let pendaftarIdRaw = searchParams.get("pendaftar_id");

    if (!pendaftarIdRaw) {
      if (session.role === "pendaftar") {
        pendaftarIdRaw = session.id;
      } else {
        return NextResponse.json(
          { error: "pendaftar_id is required" },
          { status: 400 },
        );
      }
    }

    const pendaftarId = pendaftarIdRaw as string;

    // If role is pendaftar, ensure they only access their own data
    if (session.role === "pendaftar" && session.id !== pendaftarId) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    await syncPendaftarStatus(pendaftarId);

    const data = await prisma.pendaftar.findUnique({
      where: { id: pendaftarId },
      select: {
        id: true,
        nama_lengkap: true,
        nomor_pendaftaran: true,
        status_pendaftaran: true,
        jenjang: true,
        tipe_pendaftaran: true,
        data_lengkap: true,
        updated_at: true,
        pembayaran: {
          where: { status_pembayaran: "verified" },
          take: 1 },
        pengumuman: {
          select: {
            status_kelulusan: true,
            catatan: true,
            surat_keputusan_url: true } },
        jenis_kelamin: true,
        ukuran_seragam_baju: true,
        ukuran_seragam_celana: true,
        ukuran_seragam_almamater: true } });

    if (!data) {
      return NextResponse.json(
        { error: "Failed to fetch status" },
        { status: 404 },
      );
    }

    // AUTO-FIX: Sync status_pendaftaran if payment is verified
    let currentStatus = data.status_pendaftaran || "draft";
    const { getStatusIndex } = await import("@/lib/access-control");

    if (
      data.pembayaran.length > 0 &&
      getStatusIndex(currentStatus) < getStatusIndex("verified")
    ) {
      console.log(
        `[AutoFix] Upgrading ${data.nomor_pendaftaran} status to verified (payment found)`,
      );
      await prisma.pendaftar.update({
        where: { id: pendaftarId },
        data: { status_pendaftaran: "verified" } });
      currentStatus = "verified";
    }

    // AUTO-FIX: Jika pembayaran sudah verified dan data lengkap sudah tersimpan,
    // majukan status ke data_completed agar menu Upload/Seleksi langsung terbuka.
    if (
      ["paid", "verified"].includes(currentStatus) &&
      data.data_lengkap
    ) {
      try {
        const dl: any =
          typeof data.data_lengkap === "string"
            ? JSON.parse(data.data_lengkap)
            : data.data_lengkap;
        const hasCompleteData = Boolean(
          dl &&
            typeof dl === "object" &&
            dl.santri?.nama_lengkap &&
            dl.santri?.nik &&
            (dl.ayah?.nama_lengkap || dl.ayah?.nama) &&
            (dl.ibu?.nama_lengkap || dl.ibu?.nama),
        );
        if (hasCompleteData) {
          await prisma.pendaftar.update({
            where: { id: pendaftarId },
            data: { status_pendaftaran: "data_completed" } });
          currentStatus = "data_completed";
        }
      } catch {
        // biarkan status apa adanya jika data_lengkap tidak bisa dibaca
      }
    }

    // Check if slots are available and pendaftar hasn't booked yet (within H+1 to H+14 window)
    const rawSessions = await prisma.examSession.findMany({
      where: {
        is_active: true,
        start_time: {
          gte: getEarliestSelectableDate(),
          lte: getLatestSelectableDate(),
        },
      },
      include: { 
        creator: { select: { jenis_kelamin: true } },
        _count: { select: { bookings: true } } 
      } });

    const jkPendaftar = data.jenis_kelamin?.toUpperCase() || "";
    const isPendaftarPutra = jkPendaftar === "L" || jkPendaftar === "LAKI-LAKI" || jkPendaftar.includes("PUTRA");

    const sessions = rawSessions.filter(s => {
      const creatorJk = s.creator?.jenis_kelamin?.toUpperCase() || "";
      if (!creatorJk) return true;
      const isCreatorPutra = creatorJk === "L" || creatorJk === "LAKI-LAKI" || creatorJk.includes("PUTRA");
      return isCreatorPutra === isPendaftarPutra;
    });
    const totalAvailableSlots = sessions.reduce(
      (acc, s) => acc + Math.max(0, s.quota - s._count.bookings),
      0,
    );

    const existingBooking = await prisma.jadwalUjian.findFirst({
      where: { pendaftar_id: pendaftarId } });

    const schedules_available = totalAvailableSlots > 0 && !existingBooking;

    // select nilai_ujian status
    const dataWithNilai = await prisma.pendaftar.findUnique({
      where: { id: pendaftarId },
      include: {
        nilai_ujian: true } });

    const nilai = dataWithNilai?.nilai_ujian[0];

    // 1. Check if they have done any online test (Grup A)
    const hasOnlineTest = dataWithNilai?.nilai_ujian?.some(
      (n) =>
        n.score_akademik != null ||
        n.score_kepribadian != null ||
        n.score_kesiapan != null ||
        n.detail_akademik != null ||
        n.detail_kepribadian != null ||
        n.detail_kesiapan != null,
    );

    // 2. Check if they have booked any schedule (Grup B)
    const hasBooking = await prisma.jadwalUjian.count({
      where: { pendaftar_id: pendaftarId } });

    if (
      currentStatus === "docs_verified" &&
      (hasOnlineTest || hasBooking > 0)
    ) {
      console.log(
        `[AutoFix] Upgrading ${data.nomor_pendaftaran} status to selection (tests/booking found)`,
      );
      await prisma.pendaftar.update({
        where: { id: pendaftarId },
        data: { status_pendaftaran: "selection" } });
      currentStatus = "selection";
    }

    // ─── CEK BERKAS TIDAK LENGKAP (untuk kasus khusus) ───
    const REQUIRED_DOCS = [
      "kartu_keluarga",
      "akta_kelahiran",
      "rapor_sem1",
      "rapor_sem2",
      "nisn",
      "foto_setengah_badan",
      "surat_kesehatan",
      "pakta_integritas_santri",
      "pakta_integritas_ortu",
      "pernyataan_bebas_negatif",
    ];
    const ADVANCED_STATUSES = [
      "docs_uploaded", "docs_incomplete", "docs_rejected", "docs_verified",
      "selection", "scheduled", "testing", "tested", "announced", "accepted",
      "enrolled", "enrolled_full",
    ];
    let has_incomplete_berkas = false;
    if (ADVANCED_STATUSES.includes(currentStatus)) {
      const uploadedDocs = await prisma.dokumen.findMany({
        where: { pendaftar_id: pendaftarId },
        select: { jenis_dokumen: true },
      });
      const uploadedTypes = new Set(uploadedDocs.map((d) => d.jenis_dokumen));
      has_incomplete_berkas = REQUIRED_DOCS.some((doc) => !uploadedTypes.has(doc));
    }

    // status_proses = status_pendaftaran (kompatibel dengan access-control)
    return NextResponse.json({
      id: data.id,
      nama_lengkap: data.nama_lengkap,
      nomor_pendaftaran: data.nomor_pendaftaran,
      jenjang: data.jenjang,
      status_proses: currentStatus,
      tipe_pendaftaran: data.tipe_pendaftaran,
      updated_at: data.updated_at,
      schedules_available: schedules_available,
      has_incomplete_berkas,
      ukuran_seragam_baju: data.ukuran_seragam_baju,
      ukuran_seragam_celana: data.ukuran_seragam_celana,
      ukuran_seragam_almamater: data.ukuran_seragam_almamater,
      data_lengkap: (data as any).data_lengkap,
      pengumuman: data.pengumuman,
      hasil_kelulusan: {
        status: (nilai as any)?.status_kelulusan || null,
        catatan: (nilai as any)?.catatan_kelulusan || null } });
  } catch (error) {
    console.error("Error in status API:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}
