import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { prisma } from "@/lib/prisma";
import { getAdminWhereClause, resolveTahunAjaran } from "@/lib/utils/admin";

const UP50_DEADLINE_DAYS = 7;

export async function GET(request: NextRequest) {
  try {
    // 1. Auth Check
    const cookieStore = await cookies();
    const sessionCookie = cookieStore.get("al_session");
    if (!sessionCookie) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const session = JSON.parse(sessionCookie.value);
    if (!session.role.startsWith("admin")) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const { searchParams } = new URL(request.url);
    const tahunAjaranParam = searchParams.get("tahun_ajaran_id") || "2027/2028";

    // 2. Resolve Target Year
    let targetYear = tahunAjaranParam;
    if (targetYear && targetYear.includes("-")) {
      const taRecord = await prisma.tahunAjaran.findUnique({
        where: { id: targetYear },
        select: { nama: true }
      });
      if (taRecord?.nama) {
        targetYear = taRecord.nama;
      }
    }

    // 3. Fetch Data - Get all students who passed / accepted
    const baseWhere = await getAdminWhereClause("all") as any;
    const allStudents = await prisma.pendaftar.findMany({
      where: {
        ...baseWhere,
        status_pendaftaran: {
          not: "mengundurkan_diri" },
        OR: [
          {
            nilai_ujian: {
              some: {
                status_kelulusan: { in: ["LULUS", "DITERIMA"] } } } },
          {
            hasil_seleksi: {
              status_seleksi: { in: ["DITERIMA", "CADANGAN"] } } },
          {
            pengumuman: {
              status_kelulusan: { in: ["Lulus", "Diterima", "Cadangan"] } } },
          {
            status_pendaftaran: { in: ["accepted", "announced", "cadangan", "passed", "enrolled", "enrolled_full", "re_registered"] } },
        ] } as any,
      select: {
        id: true,
        nomor_pendaftaran: true,
        nama_lengkap: true,
        jenjang: true,
        no_hp: true,
        email: true,
        data_lengkap: true,
        tahun_ajaran_id: true,
        created_at: true,
        updated_at: true,
        status_pendaftaran: true,
        tahun_ajaran: {
          select: { id: true, nama: true }
        },
        nilai_ujian: {
          select: { status_kelulusan: true } },
        pengumuman: {
          select: {
            published_at: true,
            status_kelulusan: true } },
        orang_tua: {
          select: {
            nama_ayah: true,
            pekerjaan_ayah: true,
            penghasilan_ayah: true,
            no_hp_ayah: true,
            nama_ibu: true,
            pekerjaan_ibu: true,
            penghasilan_ibu: true,
            no_hp_ibu: true } },
        pengajuan_beasiswa: {
          select: {
            status: true,
            jenis_pengajuan: true,
            nominal_potongan: true } },
        pembayaran: {
          where: {
            jenis_pembayaran: { in: ["DAFTAR_ULANG", "SPP"] } as any },
          select: {
            id: true,
            jumlah: true,
            jenis_pembayaran: true,
            status_pembayaran: true,
            metode_pembayaran: true,
            bukti_transfer_path: true,
            bukti_transfer_filename: true,
            catatan_verifikasi: true,
            keringanan_reason: true,
            cicilan_ke: true,
            created_at: true,
            updated_at: true } } } as any,
      orderBy: { nama_lengkap: "asc" } });

    // Filter by academic year
    const students = allStudents.filter((student: any) => {
      if (targetYear === "all" || targetYear === "ALL") return true;
      const resolved = resolveTahunAjaran(student);
      return resolved === targetYear || student.tahun_ajaran?.nama === targetYear;
    });

    // 4. Transform Data
    const rekapData = students.map((student: any, index: number) => {
      // Calculate Total Paid for Daftar Ulang + SPP (only verified payments)
      const verifiedDUPayments = student.pembayaran.filter(
        (p: any) => p.status_pembayaran === "verified" && p.jenis_pembayaran === "DAFTAR_ULANG",
      );
      const verifiedSPPPayments = student.pembayaran.filter(
        (p: any) => p.status_pembayaran === "verified" && p.jenis_pembayaran === "SPP",
      );
      const verifiedPayments = student.pembayaran.filter(
        (p: any) => p.status_pembayaran === "verified",
      );
      const totalBayarDU = verifiedDUPayments.reduce(
        (sum: number, p: any) => sum + Number(p.jumlah), 0,
      );
      const totalBayarSPP = verifiedSPPPayments.reduce(
        (sum: number, p: any) => sum + Number(p.jumlah), 0,
      );
      const totalBayar = totalBayarDU + totalBayarSPP;

      // Fetch approved scholarship details from database or fallback from JSON
      const dataLengkap = (student.data_lengkap as any) || {};
      const keringananJson = dataLengkap.keringanan_daftar_ulang || {};
      const isApproved = student.pengajuan_beasiswa?.status === "DISETUJUI" || !!keringananJson.nominal_potongan || !!keringananJson.potongan_uang_pangkal || !!keringananJson.potongan_spp;
      
      const potonganUP = Number(keringananJson.potongan_uang_pangkal || 0) || Number(keringananJson.nominal_potongan || 0) || (student.pengajuan_beasiswa?.status === "DISETUJUI" ? Number(student.pengajuan_beasiswa?.nominal_potongan || 0) : 0);
      const potonganSPP = Number(keringananJson.potongan_spp || 0);

      const nominalPotongan = potonganUP + potonganSPP;
      const expectedUP = 9900000 - potonganUP;
      const expectedSPP = 1100000 - potonganSPP;
      const requiredAmount = expectedUP + expectedSPP;

      // Determine Status
      let statusBayar = "BELUM_BAYAR";
      if (totalBayar >= requiredAmount) {
        statusBayar = "LUNAS";
      } else if (totalBayar > 0) {
        statusBayar = "CICILAN";
      }

      let statusBayarUP = "BELUM_BAYAR";
      if (totalBayarDU >= expectedUP) {
        statusBayarUP = "LUNAS";
      } else if (totalBayarDU > 0) {
        statusBayarUP = "CICILAN";
      }

      let statusBayarSPP = "BELUM_BAYAR";
      if (totalBayarSPP >= expectedSPP) {
        statusBayarSPP = "LUNAS";
      } else if (totalBayarSPP > 0) {
        statusBayarSPP = "CICILAN";
      }

      // Target UP 50% dan deadline pembayaran
      const targetUP50 = Math.ceil(expectedUP * 0.5);
      const sisaUP50 = Math.max(0, targetUP50 - totalBayarDU);
      let statusUP50 = "BELUM_BAYAR";
      if (totalBayarDU >= targetUP50) {
        statusUP50 = "LUNAS";
      } else if (totalBayarDU > 0) {
        statusUP50 = "BELUM_50";
      }

      const publishedAtRaw =
        student.pengumuman?.published_at || student.updated_at;
      const parsedPublishedAt = new Date(publishedAtRaw);
      const publishedAt = Number.isNaN(parsedPublishedAt.getTime())
        ? new Date()
        : parsedPublishedAt;
      const deadlineUP50 = new Date(
        publishedAt.getTime() +
          UP50_DEADLINE_DAYS * 24 * 60 * 60 * 1000,
      );
      const nowMs = Date.now();
      const hariTerlambatUP50 =
        statusUP50 === "LUNAS"
          ? 0
          : Math.max(
              0,
              Math.floor(
                (nowMs - deadlineUP50.getTime()) / (24 * 60 * 60 * 1000),
              ),
            );

      let statusDeadlineUP50 = "AMAN";
      if (statusUP50 === "LUNAS") {
        statusDeadlineUP50 = "LUNAS";
      } else if (nowMs > deadlineUP50.getTime()) {
        statusDeadlineUP50 = "TERLAMBAT";
      } else if (
        deadlineUP50.getTime() - nowMs <=
        3 * 24 * 60 * 60 * 1000
      ) {
        statusDeadlineUP50 = "SEGERA";
      }

      const statusKelulusan = [
        "accepted",
        "passed",
        "enrolled",
        "enrolled_full",
        "re_registered",
      ].includes(student.status_pendaftaran)
        ? "DITERIMA"
        : student.nilai_ujian[0]?.status_kelulusan || "LULUS";
      const isCadangan =
        ["cadangan", "announced"].includes(student.status_pendaftaran) ||
        String(student.pengumuman?.status_kelulusan || "").toLowerCase() ===
          "cadangan";
      const isDiterima =
        !isCadangan && ["DITERIMA", "LULUS"].includes(statusKelulusan);

      // Determine Last Updated (payment or student)
      const lastPayment = student.pembayaran.sort(
        (a: any, b: any) =>
          new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime(),
      )[0];
      const lastUpdate = lastPayment
          ? lastPayment.updated_at
          : student.updated_at;

      // Collect reasons
      const reasons = verifiedPayments
        .map((p: any) => p.keringanan_reason)
        .filter((r: any) => !!r);

      let diskon_label: string | null = null;
      if (isApproved) {
        let beasiswaLabel = "Keringanan Biaya";
        if (keringananJson.jenis) {
          beasiswaLabel = keringananJson.jenis;
        } else if (student.pengajuan_beasiswa?.status === "DISETUJUI") {
          const rawJenis = student.pengajuan_beasiswa.jenis_pengajuan || "";
          if (rawJenis === "BEASISWA_PRESTASI") {
            beasiswaLabel = "Beasiswa Prestasi";
          } else if (rawJenis === "KERINGANAN_BIAYA") {
            beasiswaLabel = "Keringanan Biaya";
          } else if (rawJenis) {
            beasiswaLabel = rawJenis
              .toLowerCase()
              .split("_")
              .map((word: string) => word.charAt(0).toUpperCase() + word.slice(1))
              .join(" ");
          }
        }
        diskon_label = beasiswaLabel;
        reasons.unshift(`${beasiswaLabel} (Potongan: Rp ${nominalPotongan.toLocaleString("id-ID")})`);
      }
      const keringanan_reason = reasons.length > 0 ? reasons.join(" | ") : null;

      const taResolved = resolveTahunAjaran(student);

      return {
        no: index + 1,
        id: student.id,
        nama: student.nama_lengkap,
        nomor_pendaftaran: student.nomor_pendaftaran,
        jenjang: student.jenjang || "-",
        tahun_ajaran: taResolved,
        status_kelulusan: statusKelulusan,
        is_diterima: isDiterima,
        total_bayar: totalBayar,
        total_bayar_up: totalBayarDU,
        total_bayar_spp: totalBayarSPP,
        tipe_cicilan: statusBayar,
        tipe_cicilan_up: statusBayarUP,
        tipe_cicilan_spp: statusBayarSPP,
        target_up_50: targetUP50,
        sisa_up_50: sisaUP50,
        status_up_50: statusUP50,
        deadline_up_50: deadlineUP50.toISOString(),
        hari_terlambat_up_50: hariTerlambatUP50,
        status_deadline_up_50: statusDeadlineUP50,
        pengumuman_published_at: publishedAt.toISOString(),
        keringanan_reason,
        diskon_label,
        sisa_tagihan: Math.max(0, requiredAmount - totalBayar),
        sisa_tagihan_up: Math.max(0, expectedUP - totalBayarDU),
        sisa_tagihan_spp: Math.max(0, expectedSPP - totalBayarSPP),
        last_updated: lastUpdate,
        pembayaran_list: student.pembayaran,
        no_hp: student.no_hp || "-",
        email: student.email || "-",
        ortu: (() => {
          const dataLengkap: any = student.data_lengkap || {};
          const ayah = dataLengkap.ayah || {};
          const ibu = dataLengkap.ibu || {};

          const cleanVal = (val: any) => {
            if (val === null || val === undefined) return null;
            const str = val.toString().trim();
            return str === "" || str === "-" ? null : str;
          };

          return {
            nama_ayah: cleanVal(student.orang_tua?.nama_ayah) || cleanVal(ayah.nama_lengkap) || "-",
            pekerjaan_ayah: cleanVal(student.orang_tua?.pekerjaan_ayah) || cleanVal(ayah.pekerjaan) || "-",
            penghasilan_ayah: cleanVal(student.orang_tua?.penghasilan_ayah) || cleanVal(ayah.penghasilan) || "-",
            no_hp_ayah: cleanVal(student.orang_tua?.no_hp_ayah) || cleanVal(ayah.no_hp) || "-",
            nama_ibu: cleanVal(student.orang_tua?.nama_ibu) || cleanVal(ibu.nama_lengkap) || "-",
            pekerjaan_ibu: cleanVal(student.orang_tua?.pekerjaan_ibu) || cleanVal(ibu.pekerjaan) || "-",
            penghasilan_ibu: cleanVal(student.orang_tua?.penghasilan_ibu) || cleanVal(ibu.penghasilan) || "-",
            no_hp_ibu: cleanVal(student.orang_tua?.no_hp_ibu) || cleanVal(ibu.no_hp) || "-" };
        })() };
    });

    return NextResponse.json({ success: true, data: rekapData, filter_ta: targetYear });
  } catch (error) {
    console.error("Error fetching finance rekap:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}
