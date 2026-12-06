import { prisma } from "@/lib/prisma";
import { STATUS_ORDER, getStatusIndex } from "@/lib/access-control";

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

function normalizeStatus(raw: string | null | undefined): string {
  const status = (raw || "draft").toLowerCase();
  if (STATUS_ORDER.includes(status as any)) return status;

  const legacy: Record<string, string> = {
    submitted: "docs_uploaded",
    waiting_payment: "awaiting_payment",
    diterima: "accepted",
    cadangan: "announced",
    mengundurkan_diri: "pindah_keluar",
  };

  return legacy[status] || "draft";
}

function hasCompleteData(value: any): boolean {
  if (!value) return false;

  try {
    const data =
      typeof value === "string" ? JSON.parse(value) : value;

    return Boolean(
      data &&
        typeof data === "object" &&
        data.santri?.nama_lengkap &&
        data.santri?.nik &&
        (data.ayah?.nama_lengkap || data.ayah?.nama) &&
        (data.ibu?.nama_lengkap || data.ibu?.nama),
    );
  } catch {
    return false;
  }
}

function expandDocType(type: string): string[] {
  if (type === "pakta_integritas") {
    return ["pakta_integritas_santri", "pakta_integritas_ortu"];
  }
  return [type];
}

/**
 * Menyelaraskan status_pendaftaran dengan fakta data terbaru.
 * Fungsi ini hanya menaikkan status (tidak pernah menurunkan status yang sudah lebih tinggi).
 */
export async function syncPendaftarStatus(
  pendaftarId: string,
): Promise<string | null> {
  const pendaftar = await prisma.pendaftar.findUnique({
    where: { id: pendaftarId },
    select: {
      status_pendaftaran: true,
      data_lengkap: true,
      pembayaran: {
        where: { status_pembayaran: "verified" },
        select: { id: true },
        take: 1,
      },
    },
  });

  if (!pendaftar) return null;

  const current = normalizeStatus(pendaftar.status_pendaftaran);
  let target = current;

  const promote = (status: string) => {
    if (getStatusIndex(status) > getStatusIndex(target)) {
      target = status;
    }
  };

  const hasVerifiedPayment = pendaftar.pembayaran.length > 0;
  const hasData = hasCompleteData(pendaftar.data_lengkap);
  const canReachDataStage =
    hasVerifiedPayment || getStatusIndex(current) >= getStatusIndex("verified");

  if (hasVerifiedPayment) promote("verified");
  if (canReachDataStage && hasData) promote("data_completed");

  const docs = await prisma.dokumen.findMany({
    where: { pendaftar_id: pendaftarId },
    select: {
      jenis_dokumen: true,
      is_verified: true,
      catatan: true,
    },
  });

  const presentTypes = new Set<string>();
  const verifiedTypes = new Set<string>();
  let hasRejectedDoc = false;

  for (const doc of docs) {
    for (const type of expandDocType(doc.jenis_dokumen)) {
      presentTypes.add(type);
      if (doc.is_verified) {
        verifiedTypes.add(type);
      } else if (doc.catatan) {
        hasRejectedDoc = true;
      }
    }
  }

  const hasAllDocs = REQUIRED_DOCS.every((type) => presentTypes.has(type));
  const hasAllDocsVerified = REQUIRED_DOCS.every((type) =>
    verifiedTypes.has(type),
  );
  const canReachDocsStage =
    hasData || getStatusIndex(target) >= getStatusIndex("data_completed");

  if (canReachDocsStage && hasAllDocs) {
    if (
      !hasRejectedDoc &&
      ["docs_incomplete", "docs_rejected"].includes(current)
    ) {
      target = "docs_uploaded";
    }
    promote("docs_uploaded");
  }

  if (canReachDocsStage && hasAllDocsVerified) {
    promote("docs_verified");
  }

  if (hasAllDocsVerified) {
    const [nilai, bookingCount] = await Promise.all([
      prisma.nilaiUjian.findFirst({
        where: {
          pendaftar_id: pendaftarId,
          OR: [
            { score_akademik: { not: null } },
            { score_kepribadian: { not: null } },
            { score_kesiapan: { not: null } },
            { detail_akademik: { not: null } },
            { detail_kepribadian: { not: null } },
            { detail_kesiapan: { not: null } },
          ],
        },
        select: { id: true },
      }),
      prisma.jadwalUjian.count({
        where: { pendaftar_id: pendaftarId },
      }),
    ]);

    if (nilai || bookingCount > 0) {
      promote("selection");
    }
  }

  if (target !== current) {
    await prisma.pendaftar.update({
      where: { id: pendaftarId },
      data: { status_pendaftaran: target },
    });
  }

  return target;
}
