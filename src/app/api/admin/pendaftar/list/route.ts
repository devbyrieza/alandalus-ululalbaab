import type { Prisma } from "@prisma/client";
import { cookies } from "next/headers";
import { type NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCache, setCache } from "@/lib/redis";
import { getAdminWhereClause, resolveTahunAjaranId } from "@/lib/utils/admin";
import { BRANDING } from "@/config/branding";
import { getInstitutionType, normalizeJenjang, isJenjangTanpaIL, isPutriInstitution } from "@/lib/utils/jenjang";

export async function GET(request: NextRequest) {
  try {
    // 1. Validasi session manual
    const cookieStore = await cookies();
    const sessionCookie = cookieStore.get("al_session");

    if (!sessionCookie) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    let session;
    try {
      session = JSON.parse(sessionCookie.value);
    } catch {
      return NextResponse.json({ error: "Invalid session" }, { status: 401 });
    }

    // Check custom role
    const allowedRoles = ["admin", "admin_super", "admin_berkas", "admin_keuangan", "penguji"];
    if (!allowedRoles.includes(session.role)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    // Auto-sync prefix & jenjang: Pastikan jenjang, prefix, dan jenis kelamin pendaftar konsisten sesuai branding sekolah
    try {
      const inst = getInstitutionType();

      if (inst === "ULUL_ALBAAB") {
        // Ulul Albaab / Putra: Jenjang MTs, IL, SMA (TIDAK ADA MA), Prefix MTA, ILA, SMA, jenis_kelamin "L"
        // 1. Direct bulk update jenjang MA -> SMA
        await prisma.pendaftar.updateMany({
          where: {
            OR: [
              { jenjang: "MA" },
              { jenjang: { startsWith: "MA" } },
              { jenjang: { contains: "Aliyah", mode: "insensitive" } },
            ],
          },
          data: { jenjang: "SMA" },
        });

        // 2. Direct bulk update jenis kelamin
        await prisma.pendaftar.updateMany({
          where: { jenis_kelamin: "P" },
          data: { jenis_kelamin: "L" },
        });

        // 3. Fix mismatched MAI / MAA prefix specifically (e.g. Alvaro MAI2700001 -> SMA2700001)
        const maiRecords = await prisma.pendaftar.findMany({
          where: {
            OR: [
              { nomor_pendaftaran: { startsWith: "MAI" } },
              { nomor_pendaftaran: { startsWith: "MAA" } },
              { nomor_pendaftaran: { startsWith: "SMI" } },
            ],
          },
          select: {
            id: true,
            nomor_pendaftaran: true,
            jenjang: true,
            data_lengkap: true,
          },
        });

        for (const item of maiRecords) {
          const oldNomor = item.nomor_pendaftaran;
          const candidate = `SMA${oldNomor.slice(3)}`;
          const conflict = await prisma.pendaftar.findUnique({
            where: { nomor_pendaftaran: candidate },
          });

          let finalNomor = candidate;
          if (conflict && conflict.id !== item.id) {
            const tahun = oldNomor.slice(3, 5);
            const existingList = await prisma.pendaftar.findMany({
              where: { nomor_pendaftaran: { startsWith: `SMA${tahun}` } },
              select: { nomor_pendaftaran: true },
            });
            const usedSeqs = new Set(
              existingList
                .map((p) => parseInt(p.nomor_pendaftaran.slice(5), 10))
                .filter((n) => !isNaN(n))
            );
            let nextSeq = 1;
            while (usedSeqs.has(nextSeq)) {
              nextSeq++;
            }
            finalNomor = `SMA${tahun}${String(nextSeq).padStart(5, "0")}`;
          }

          const dl = (item.data_lengkap as any) || {};
          dl.legacy_nomor_pendaftaran = oldNomor;

          await prisma.pendaftar.update({
            where: { id: item.id },
            data: {
              nomor_pendaftaran: finalNomor,
              jenjang: "SMA",
              jenis_kelamin: "L",
              data_lengkap: dl,
            },
          });
        }

        // 4. Other mismatched prefixes (MTI -> MTA, ILI -> ILA)
        const otherMismatched = await prisma.pendaftar.findMany({
          where: {
            OR: [
              { nomor_pendaftaran: { startsWith: "MTI" } },
              { nomor_pendaftaran: { startsWith: "ILI" } },
            ],
          },
          select: {
            id: true,
            nomor_pendaftaran: true,
            jenjang: true,
            data_lengkap: true,
          },
          take: 100,
        });

        for (const item of otherMismatched) {
          let targetPrefix = "MTA";
          const normJ = (item.jenjang || "").toUpperCase();
          if (normJ.includes("IL")) targetPrefix = "ILA";
          else targetPrefix = "MTA";

          const candidate = `${targetPrefix}${item.nomor_pendaftaran.slice(3)}`;
          const conflict = await prisma.pendaftar.findUnique({
            where: { nomor_pendaftaran: candidate },
          });

          let finalNomor = candidate;
          if (conflict && conflict.id !== item.id) {
            const tahun = item.nomor_pendaftaran.slice(3, 5);
            const existingList = await prisma.pendaftar.findMany({
              where: { nomor_pendaftaran: { startsWith: `${targetPrefix}${tahun}` } },
              select: { nomor_pendaftaran: true },
            });
            const usedSeqs = new Set(
              existingList
                .map((p) => parseInt(p.nomor_pendaftaran.slice(5), 10))
                .filter((n) => !isNaN(n))
            );
            let nextSeq = 1;
            while (usedSeqs.has(nextSeq)) {
              nextSeq++;
            }
            finalNomor = `${targetPrefix}${tahun}${String(nextSeq).padStart(5, "0")}`;
          }

          const dl = (item.data_lengkap as any) || {};
          dl.legacy_nomor_pendaftaran = item.nomor_pendaftaran;

          await prisma.pendaftar.update({
            where: { id: item.id },
            data: {
              nomor_pendaftaran: finalNomor,
              jenis_kelamin: "L",
              data_lengkap: dl,
            },
          });
        }
      } else if (inst === "AL_IMAM") {
        // Al-Imam / Putri: Jenjang MTs, IL, MA (TIDAK ADA SMA), Prefix MTI, ILI, MAI, jenis_kelamin "P"
        // 1. Direct bulk update jenjang SMA -> MA
        await prisma.pendaftar.updateMany({
          where: {
            OR: [
              { jenjang: "SMA" },
              { jenjang: { startsWith: "SMA" } },
            ],
          },
          data: { jenjang: "MA" },
        });

        // 2. Direct bulk update jenis kelamin
        await prisma.pendaftar.updateMany({
          where: { jenis_kelamin: "L" },
          data: { jenis_kelamin: "P" },
        });

        // 3. Fix mismatched SMA prefix specifically (SMA... -> MAI...)
        const smaRecords = await prisma.pendaftar.findMany({
          where: {
            OR: [
              { nomor_pendaftaran: { startsWith: "SMA" } },
              { nomor_pendaftaran: { startsWith: "MAA" } },
            ],
          },
          select: {
            id: true,
            nomor_pendaftaran: true,
            jenjang: true,
            data_lengkap: true,
          },
        });

        for (const item of smaRecords) {
          const oldNomor = item.nomor_pendaftaran;
          const candidate = `MAI${oldNomor.slice(3)}`;
          const conflict = await prisma.pendaftar.findUnique({
            where: { nomor_pendaftaran: candidate },
          });

          let finalNomor = candidate;
          if (conflict && conflict.id !== item.id) {
            const tahun = oldNomor.slice(3, 5);
            const existingList = await prisma.pendaftar.findMany({
              where: { nomor_pendaftaran: { startsWith: `MAI${tahun}` } },
              select: { nomor_pendaftaran: true },
            });
            const usedSeqs = new Set(
              existingList
                .map((p) => parseInt(p.nomor_pendaftaran.slice(5), 10))
                .filter((n) => !isNaN(n))
            );
            let nextSeq = 1;
            while (usedSeqs.has(nextSeq)) {
              nextSeq++;
            }
            finalNomor = `MAI${tahun}${String(nextSeq).padStart(5, "0")}`;
          }

          const dl = (item.data_lengkap as any) || {};
          dl.legacy_nomor_pendaftaran = oldNomor;

          await prisma.pendaftar.update({
            where: { id: item.id },
            data: {
              nomor_pendaftaran: finalNomor,
              jenjang: "MA",
              jenis_kelamin: "P",
              data_lengkap: dl,
            },
          });
        }

        // 4. Other mismatched prefixes (MTA -> MTI, ILA -> ILI)
        const otherMismatched = await prisma.pendaftar.findMany({
          where: {
            OR: [
              { nomor_pendaftaran: { startsWith: "MTA" } },
              { nomor_pendaftaran: { startsWith: "ILA" } },
            ],
          },
          select: {
            id: true,
            nomor_pendaftaran: true,
            jenjang: true,
            data_lengkap: true,
          },
          take: 100,
        });

        for (const item of otherMismatched) {
          let targetPrefix = "MTI";
          const normJ = (item.jenjang || "").toUpperCase();
          if (normJ.includes("IL")) targetPrefix = "ILI";
          else targetPrefix = "MTI";

          const candidate = `${targetPrefix}${item.nomor_pendaftaran.slice(3)}`;
          const conflict = await prisma.pendaftar.findUnique({
            where: { nomor_pendaftaran: candidate },
          });

          let finalNomor = candidate;
          if (conflict && conflict.id !== item.id) {
            const tahun = item.nomor_pendaftaran.slice(3, 5);
            const existingList = await prisma.pendaftar.findMany({
              where: { nomor_pendaftaran: { startsWith: `${targetPrefix}${tahun}` } },
              select: { nomor_pendaftaran: true },
            });
            const usedSeqs = new Set(
              existingList
                .map((p) => parseInt(p.nomor_pendaftaran.slice(5), 10))
                .filter((n) => !isNaN(n))
            );
            let nextSeq = 1;
            while (usedSeqs.has(nextSeq)) {
              nextSeq++;
            }
            finalNomor = `${targetPrefix}${tahun}${String(nextSeq).padStart(5, "0")}`;
          }

          const dl = (item.data_lengkap as any) || {};
          dl.legacy_nomor_pendaftaran = item.nomor_pendaftaran;

          await prisma.pendaftar.update({
            where: { id: item.id },
            data: {
              nomor_pendaftaran: finalNomor,
              jenis_kelamin: "P",
              data_lengkap: dl,
            },
          });
        }
      } else if (inst === "ANDALUS_PUSAT") {
        // Andalus Pusat: HANYA SMP IT dan IL
        // Putra: SMP IT -> SPA, IL -> ILA, gender -> L
        // Putri: SMP IT -> SPI, IL -> ILI, gender -> P
        const isPutri = isPutriInstitution();
        const targetGender = isPutri ? "P" : "L";
        const targetSMPPrefix = isPutri ? "SPI" : "SPA";
        const targetILPrefix = isPutri ? "ILI" : "ILA";

        // 1. Direct bulk update jenjang agar hanya SMP IT dan IL
        await prisma.pendaftar.updateMany({
          where: {
            AND: [
              { jenjang: { not: "IL" } },
              { jenjang: { not: "SMP IT" } },
            ],
          },
          data: { jenjang: "SMP IT" },
        });

        // 2. Direct bulk update jenis kelamin sesuai kampus
        await prisma.pendaftar.updateMany({
          where: { jenis_kelamin: { not: targetGender } },
          data: { jenis_kelamin: targetGender },
        });

        // 3. Auto-sync nomor pendaftaran yang prefix-nya salah
        const wrongPrefixes = isPutri
          ? ["MTA", "MTI", "SPA", "MAI", "MAA", "SMA", "ILA"]
          : ["MTI", "MTA", "SPI", "MAI", "MAA", "SMI", "ILI"];

        const mismatchedRecords = await prisma.pendaftar.findMany({
          where: {
            OR: wrongPrefixes.map((pfx) => ({ nomor_pendaftaran: { startsWith: pfx } })),
          },
          select: {
            id: true,
            nomor_pendaftaran: true,
            jenjang: true,
            data_lengkap: true,
          },
          take: 200,
        });

        for (const item of mismatchedRecords) {
          const oldNomor = item.nomor_pendaftaran;
          const normJ = (item.jenjang || "").toUpperCase();
          const targetPrefix =
            normJ.includes("IL") || normJ.includes("IDAD") || normJ.includes("LUGHAW")
              ? targetILPrefix
              : targetSMPPrefix;

          const candidate = `${targetPrefix}${oldNomor.slice(3)}`;
          const conflict = await prisma.pendaftar.findUnique({
            where: { nomor_pendaftaran: candidate },
          });

          let finalNomor = candidate;
          if (conflict && conflict.id !== item.id) {
            const tahun = oldNomor.slice(3, 5);
            const existingList = await prisma.pendaftar.findMany({
              where: { nomor_pendaftaran: { startsWith: `${targetPrefix}${tahun}` } },
              select: { nomor_pendaftaran: true },
            });
            const usedSeqs = new Set(
              existingList
                .map((p) => parseInt(p.nomor_pendaftaran.slice(5), 10))
                .filter((n) => !isNaN(n))
            );
            let nextSeq = 1;
            while (usedSeqs.has(nextSeq)) {
              nextSeq++;
            }
            finalNomor = `${targetPrefix}${tahun}${String(nextSeq).padStart(5, "0")}`;
          }

          const dl = (item.data_lengkap as any) || {};
          dl.legacy_nomor_pendaftaran = oldNomor;

          await prisma.pendaftar.update({
            where: { id: item.id },
            data: {
              nomor_pendaftaran: finalNomor,
              jenis_kelamin: targetGender,
              data_lengkap: dl,
            },
          });
        }
      }
    } catch (e: any) {
      console.warn("[AUTO-SYNC-PREFIX] Warning:", e?.message);
    }

    // Get query params
    const searchParams = request.nextUrl.searchParams;
    const page = parseInt(searchParams.get("page") || "1");
    const limit = parseInt(searchParams.get("limit") || "20");
    const search = searchParams.get("search") || "";
    const status = searchParams.get("status") || "";
    const jenjang = searchParams.get("jenjang") || "";
    const jenisKelamin = searchParams.get("jenis_kelamin") || "";
    const tahunAjaran = searchParams.get("tahun_ajaran") || "";
    const provinsi = searchParams.get("provinsi") || "";
    const kabupaten = searchParams.get("kabupaten") || "";
    const kecamatan = searchParams.get("kecamatan") || "";
    const kelurahan = searchParams.get("kelurahan") || "";
    const tipePendaftaran = searchParams.get("tipe_pendaftaran") || "";

    const skip = (page - 1) * limit;

    // Build filter
    const baseWhere = (await getAdminWhereClause(tahunAjaran || "all")) as any;
    const where: Prisma.PendaftarWhereInput = {
      ...baseWhere,
    };

    // Search filter
    if (search) {
      where.OR = [
        { nama_lengkap: { contains: search, mode: "insensitive" } },
        { nik: { contains: search, mode: "insensitive" } },
        { nomor_pendaftaran: { contains: search, mode: "insensitive" } },
      ];
    }

    // Status filter mapping
    if (status && status !== "all") {
      const filterMapping: Record<string, string[]> = {
        belum_bayar: ["draft", "waiting_payment", "awaiting_payment"],
        menunggu_verifikasi_pembayaran: ["payment_verification"],
        sudah_bayar: [
          "paid",
          "verified",
          "data_completed",
          "docs_uploaded",
          "docs_verified",
          "scheduled",
          "tested",
          "announced",
          "accepted",
          "enrolled",
        ],
        pembayaran_ditolak: ["rejected", "payment_rejected"],
        belum_isi_data: ["verified", "paid"],
        sudah_isi_data: [
          "data_completed",
          "docs_uploaded",
          "docs_verified",
          "scheduled",
          "tested",
          "announced",
          "accepted",
          "enrolled",
        ],
        belum_upload_dokumen: ["data_completed"],
        menunggu_verifikasi_dokumen: ["docs_uploaded"],
        dokumen_terverifikasi: [
          "docs_verified",
          "scheduled",
          "tested",
          "passed",
          "announced",
          "accepted",
          "enrolled",
        ],
        dokumen_ditolak: ["docs_rejected"],
        terjadwal_ujian: ["scheduled", "selection"],
        sedang_seleksi: ["selection", "scheduled", "testing", "tested"],
        belum_ujian: ["scheduled", "selection"],
        tested: ["tested", "passed", "announced", "accepted", "enrolled"],
        sudah_ujian: ["tested", "passed", "announced", "accepted", "enrolled"],
        hasil_ujian: ["passed", "announced", "accepted", "enrolled"],
        diterima: ["accepted", "passed"],
        cadangan: ["cadangan", "announced"],
        ditolak: ["rejected", "docs_rejected"],
        belum_daftar_ulang: ["accepted"],
        sudah_daftar_ulang: ["enrolled"],
        mengundurkan_diri: ["mengundurkan_diri"],
      };

      if (status.includes(",")) {
        const parts = status
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean);
        const allMapped: string[] = [];
        for (const part of parts) {
          if (filterMapping[part]) {
            allMapped.push(...filterMapping[part]);
          } else {
            allMapped.push(part);
          }
        }
        where.status_pendaftaran = { in: Array.from(new Set(allMapped)) };
      } else {
        const statusValues = filterMapping[status];
        if (statusValues && statusValues.length > 0) {
          where.status_pendaftaran = { in: statusValues };
        } else {
          where.status_pendaftaran = status;
        }
      }
    } else {
      where.status_pendaftaran = { not: "mengundurkan_diri" };
    }

    // Other filters
    if (jenjang) {
      const inst = getInstitutionType();
      if (inst === "ULUL_ALBAAB" && (jenjang.toUpperCase() === "SMA" || jenjang.toUpperCase() === "MA")) {
        where.OR = [
          { jenjang: { contains: "SMA", mode: "insensitive" } },
          { jenjang: { contains: "MA", mode: "insensitive" } },
        ];
      } else if (inst === "AL_IMAM" && (jenjang.toUpperCase() === "MA" || jenjang.toUpperCase() === "SMA")) {
        where.OR = [
          { jenjang: { contains: "MA", mode: "insensitive" } },
          { jenjang: { contains: "SMA", mode: "insensitive" } },
        ];
      } else {
        where.jenjang = { contains: jenjang, mode: "insensitive" };
      }
    }
    if (jenisKelamin) {
      where.jenis_kelamin = { contains: jenisKelamin, mode: "insensitive" };
    }
    if (tahunAjaran === "all" || tahunAjaran === "ALL") {
      delete where.tahun_ajaran_id;
    } else if (tahunAjaran) {
      const resolvedTaId = await resolveTahunAjaranId(tahunAjaran);
      if (resolvedTaId) {
        where.tahun_ajaran_id = resolvedTaId;
      }
    }
    if (provinsi) where.provinsi = provinsi;
    if (kabupaten) where.kabupaten = kabupaten;
    if (kecamatan) where.kecamatan = kecamatan;
    if (kelurahan) where.kelurahan = kelurahan;
    if (tipePendaftaran) where.tipe_pendaftaran = tipePendaftaran;

    // === REDIS CACHE CHECK ===
    const cacheKey = `admin_pendaftar_list_${tahunAjaran}_${page}_${limit}_${search}_${status}_${jenjang}_${jenisKelamin}_${tipePendaftaran}_${provinsi}_${kabupaten}_${kecamatan}_${kelurahan}`;
    const cachedData = await getCache<any>(cacheKey);
    if (cachedData) {
      return NextResponse.json(cachedData);
    }
    // =========================

    const total = await prisma.pendaftar.count({ where });

    const data = await prisma.pendaftar.findMany({
      where,
      select: {
        id: true,
        nomor_pendaftaran: true,
        nik: true,
        nama_lengkap: true,
        jenis_kelamin: true,
        jenjang: true,
        tipe_pendaftaran: true,
        tanggal_lahir: true,
        no_hp: true,
        email: true,
        status_pendaftaran: true,
        tahun_ajaran_id: true,
        data_lengkap: true,
        created_at: true,
        tahun_ajaran: {
          select: {
            nama: true,
          },
        },
        pembayaran: {
          select: { status_pembayaran: true },
        },
        dokumen: {
          select: { jenis_dokumen: true, is_verified: true, catatan: true },
        },
        nilai_ujian: {
          select: {
            id: true,
            nilai_total: true,
            score_akademik: true,
            score_kepribadian: true,
            score_kesiapan: true,
            score_quran: true,
            score_wawancara: true,
            nilai_wawancara_santri: true,
            nilai_wawancara_ortu: true,
            status_kelulusan: true,
            catatan_kelulusan: true,
            updated_at: true,
            detail_akademik: true,
            score_hafalan: true,
            score_arab: true,
            nilai_hafalan_total: true,
            nilai_arab_total: true,
            catatan_quran: true,
            catatan_santri: true,
            catatan_ortu: true,
            catatan_hafalan: true,
            catatan_arab: true,
            catatan_tes_tertulis: true,
            catatan_umum: true,
            detail_quran: true,
            detail_wawancara: true,
            detail_cawalsan: true,
            detail_hafalan: true,
            detail_arab: true,
            input_by_quran: true,
            input_by_santri: true,
            input_by_ortu: true,
            input_by_hafalan: true,
            input_by_arab: true,
            input_by_quran_profile: {
              select: { id: true, full_name: true },
            },
            input_by_santri_profile: {
              select: { id: true, full_name: true },
            },
            input_by_ortu_profile: {
              select: { id: true, full_name: true },
            },
            input_by_hafalan_profile: {
              select: { id: true, full_name: true },
            },
            input_by_arab_profile: {
              select: { id: true, full_name: true },
            },
            jadwal_ujian: {
              select: {
                id: true,
                penguji_quran: { select: { id: true, full_name: true, phone: true } },
                penguji_santri: { select: { id: true, full_name: true, phone: true } },
                penguji_ortu: { select: { id: true, full_name: true, phone: true } },
                penguji_hafalan: { select: { id: true, full_name: true, phone: true } },
                penguji_arab: { select: { id: true, full_name: true, phone: true } },
              },
            },
          },
        },
        pengumuman: {
          select: { status_kelulusan: true, is_published: true, surat_pengumuman_path: true },
        },
        orang_tua: {
          select: {
            nama_ayah: true,
            no_hp_ayah: true,
            nama_ibu: true,
            no_hp_ibu: true,
            nama_wali: true,
            no_hp_wali: true,
          },
        },
        jadwal_ujian: {
          select: {
            id: true,
            tanggal_ujian: true,
            metode_ujian: true,
            status_quran: true,
            status_santri: true,
            status_ortu: true,
            penguji_quran_id: true,
            penguji_santri_id: true,
            penguji_ortu_id: true,
            penguji_hafalan_id: true,
            penguji_arab_id: true,
            penguji_quran: {
              select: { id: true, full_name: true, phone: true },
            },
            penguji_santri: {
              select: { id: true, full_name: true, phone: true },
            },
            penguji_ortu: {
              select: { id: true, full_name: true, phone: true },
            },
            penguji_hafalan: {
              select: { id: true, full_name: true, phone: true },
            },
            penguji_arab: {
              select: { id: true, full_name: true, phone: true },
            },
          },
          orderBy: { created_at: "desc" },
        },
        whatsapp_logs: {
          orderBy: { created_at: "desc" },
          take: 1,
          select: { status: true, updated_at: true, error_message: true },
        },
      },
      orderBy: { created_at: "desc" },
      skip,
      take: limit,
    });

    const isEmpty = (v: any) => {
      if (v == null || v === "") return true;
      if (typeof v === "object") {
        if (Array.isArray(v)) return v.length === 0;
        const keys = Object.keys(v);
        if (keys.length === 0) return true;
        return keys.every((key) => v[key] == null || v[key] === "");
      }
      return false;
    };

    // Kumpulkan semua User ID penguji / pewawancara untuk fallback Profile lookup jika relasi null
    const referencedUserIds = new Set<string>();
    data.forEach((item: any) => {
      (item.nilai_ujian || []).forEach((nu: any) => {
        if (nu.input_by_quran) referencedUserIds.add(nu.input_by_quran);
        if (nu.input_by_santri) referencedUserIds.add(nu.input_by_santri);
        if (nu.input_by_ortu) referencedUserIds.add(nu.input_by_ortu);
        if (nu.input_by_hafalan) referencedUserIds.add(nu.input_by_hafalan);
        if (nu.input_by_arab) referencedUserIds.add(nu.input_by_arab);
      });
      (item.jadwal_ujian || []).forEach((ju: any) => {
        if (ju.penguji_quran_id) referencedUserIds.add(ju.penguji_quran_id);
        if (ju.penguji_santri_id) referencedUserIds.add(ju.penguji_santri_id);
        if (ju.penguji_ortu_id) referencedUserIds.add(ju.penguji_ortu_id);
        if (ju.penguji_hafalan_id) referencedUserIds.add(ju.penguji_hafalan_id);
        if (ju.penguji_arab_id) referencedUserIds.add(ju.penguji_arab_id);
      });
    });

    let profileMap = new Map<string, string>();
    if (referencedUserIds.size > 0) {
      try {
        const profiles = await prisma.profile.findMany({
          where: { id: { in: Array.from(referencedUserIds) } },
          select: { id: true, full_name: true },
        });
        profileMap = new Map(profiles.map((p) => [p.id, p.full_name]));
      } catch (e) {
        console.error("Failed to build profileMap fallback:", e);
      }
    }

    const transformedData = data.map((item) => {
      const scores = item.nilai_ujian || [];
      let mergedNilai = null;

      if (scores.length > 0) {
        const sorted = [...scores].sort(
          (a: any, b: any) =>
            new Date(b.updated_at || 0).getTime() - new Date(a.updated_at || 0).getTime()
        );

        const master: any = {};
        sorted.forEach((s) => {
          Object.entries(s).forEach(([k, v]) => {
            if (!isEmpty(v) && isEmpty(master[k])) {
              master[k] = v;
            }
          });
        });
        mergedNilai = master;
      }

      const isCandidateMA = isJenjangTanpaIL(item.jenjang);
      const requiredScoreCount = isCandidateMA ? 8 : 6;

      let skippedStages: string[] = [];
      try {
        const da = mergedNilai?.detail_akademik;
        const parsedDa = typeof da === "string" ? JSON.parse(da) : da;
        if (parsedDa && Array.isArray(parsedDa.skipped_stages)) {
          skippedStages = parsedDa.skipped_stages;
        }
      } catch {}

      const isSkipped = (stage: string) => skippedStages.includes(stage);
      const hasScore = (value: any) =>
        value !== null && value !== undefined && value !== "";

      const hasOrtuDetail = (() => {
        const detail = mergedNilai?.detail_cawalsan;
        const parsed =
          typeof detail === "string"
            ? (() => {
                try {
                  return JSON.parse(detail);
                } catch {
                  return null;
                }
              })()
            : detail;
        if (!parsed || typeof parsed !== "object") return false;
        return Array.from({ length: 12 }, (_, index) => parsed[`q${index + 1}`])
          .some((value) => typeof value === "string" && /^[ABC]/i.test(value.trim()));
      })();

      let examScoreCount = 0;
      const countExam = (stage: string, present: boolean) => {
        if (present || isSkipped(stage)) examScoreCount++;
      };

      countExam("QURAN", hasScore(mergedNilai?.score_quran));
      countExam("AKADEMIK", hasScore(mergedNilai?.score_akademik));
      countExam("KEPRIBADIAN", hasScore(mergedNilai?.score_kepribadian));
      countExam(
        "WAWANCARA_SANTRI",
        hasScore(mergedNilai?.nilai_wawancara_santri) ||
          hasScore(mergedNilai?.score_wawancara),
      );
      countExam(
        "WAWANCARA_ORTU",
        Number(mergedNilai?.nilai_wawancara_ortu) > 1 || hasOrtuDetail,
      );
      countExam("KESIAPAN", hasScore(mergedNilai?.score_kesiapan));

      if (isCandidateMA) {
        countExam(
          "HAFALAN",
          hasScore(mergedNilai?.score_hafalan) ||
            hasScore(mergedNilai?.nilai_hafalan_total),
        );
        countExam(
          "ARAB",
          hasScore(mergedNilai?.score_arab) ||
            hasScore(mergedNilai?.nilai_arab_total),
        );
      }

      if (
        ["tested", "exam_completed"].includes(item.status_pendaftaran) &&
        examScoreCount < requiredScoreCount
      ) {
        item.status_pendaftaran = "testing";
      }

      const jadwalList = item.jadwal_ujian || [];
      const j = jadwalList[0];
      const hasValidJadwal =
        Boolean(j && j.tanggal_ujian) ||
        ["scheduled", "selection", "testing", "tested", "passed"].includes(item.status_pendaftaran);

      // Kategori belum lengkap jika examScoreCount < requiredScoreCount (6 untuk MTs/IL, 8 untuk SMA/MA)
      // Aturan: Jika ada seleksi yang belum dinilai dan ada yang belum pilih jadwal, masukkan ke belum_pilih_jadwal
      let kategoriBelumLengkap: "belum_pilih_jadwal" | "menunggu_penilaian" | null = null;
      if (examScoreCount < requiredScoreCount) {
        if (
          !hasValidJadwal ||
          item.status_pendaftaran === "submitted" ||
          item.status_pendaftaran === "docs_verified" ||
          item.status_pendaftaran === "registered" ||
          item.status_pendaftaran === "data_completed"
        ) {
          kategoriBelumLengkap = "belum_pilih_jadwal";
        } else {
          kategoriBelumLengkap = "menunggu_penilaian";
        }
      }

      let examStatus = "unregistered";
      const sp = item.status_pendaftaran;
      if (
        sp === "scheduled" ||
        sp === "selection" ||
        sp === "testing" ||
        sp === "tested" ||
        sp === "passed"
      ) {
        if (examScoreCount >= requiredScoreCount || sp === "passed") {
          examStatus = "tested";
        } else if (examScoreCount > 0) {
          examStatus = "testing";
        } else {
          examStatus = "scheduled";
        }
      }

      // Komponen nilai yang belum diinput beserta penguji yang bertugas
      const missingComponents: Array<{
        key: string;
        name: string;
        type: "penguji" | "sistem";
        penguji_name?: string | null;
        penguji_phone?: string | null;
      }> = [];

      if (!mergedNilai || mergedNilai.score_quran == null) {
        missingComponents.push({
          key: "quran",
          name: "Bacaan Al-Qur'an",
          type: "penguji",
          penguji_name: j?.penguji_quran?.full_name || null,
          penguji_phone: j?.penguji_quran?.phone || null,
        });
      }
      if (!mergedNilai || mergedNilai.score_akademik == null) {
        missingComponents.push({
          key: "akademik",
          name: "CBT Akademik",
          type: "sistem",
        });
      }
      if (!mergedNilai || mergedNilai.score_kepribadian == null) {
        missingComponents.push({
          key: "kepribadian",
          name: "Tes Kepribadian",
          type: "sistem",
        });
      }
      if (!mergedNilai || (mergedNilai.nilai_wawancara_santri == null && mergedNilai.score_wawancara == null)) {
        missingComponents.push({
          key: "wawancara_santri",
          name: "Wawancara Calon Santri",
          type: "penguji",
          penguji_name: j?.penguji_santri?.full_name || null,
          penguji_phone: j?.penguji_santri?.phone || null,
        });
      }
      if (!mergedNilai || mergedNilai.nilai_wawancara_ortu == null) {
        missingComponents.push({
          key: "wawancara_ortu",
          name: "Wawancara Orang Tua",
          type: "penguji",
          penguji_name: j?.penguji_ortu?.full_name || null,
          penguji_phone: j?.penguji_ortu?.phone || null,
        });
      }
      if (!mergedNilai || mergedNilai.score_kesiapan == null) {
        missingComponents.push({
          key: "kesiapan",
          name: "Kesiapan Santri",
          type: "sistem",
        });
      }

      if (isCandidateMA) {
        if (!mergedNilai || mergedNilai.score_hafalan == null) {
          missingComponents.push({
            key: "hafalan",
            name: "Hafalan Al-Qur'an",
            type: "penguji",
            penguji_name: j?.penguji_hafalan?.full_name || null,
            penguji_phone: j?.penguji_hafalan?.phone || null,
          });
        }
        if (!mergedNilai || mergedNilai.score_arab == null) {
          missingComponents.push({
            key: "arab",
            name: "Lisan Bahasa Arab",
            type: "penguji",
            penguji_name: j?.penguji_arab?.full_name || null,
            penguji_phone: j?.penguji_arab?.phone || null,
          });
        }
      }

      const waliPhone =
        item.orang_tua?.no_hp_ayah ||
        item.orang_tua?.no_hp_ibu ||
        item.orang_tua?.no_hp_wali ||
        item.no_hp ||
        null;

      const waliName =
        item.orang_tua?.nama_ayah ||
        item.orang_tua?.nama_ibu ||
        item.orang_tua?.nama_wali ||
        "Bapak/Ibu Wali Santri";

      // Helper pencarian nama penguji/pewawancara multi-tier (scores -> profileMap -> jadwal -> exam session)
      const findExaminer = (
        componentKey: "quran" | "wawancara_santri" | "wawancara_ortu" | "hafalan" | "arab"
      ): string => {
        if (componentKey === "quran") {
          for (const s of scores) {
            const dq = s.detail_quran as any;
            const nameFromDetail = dq?.nama_penguji || dq?.penguji || dq?.nama || dq?.examiner_name;
            if (nameFromDetail && nameFromDetail !== "-") return nameFromDetail;
            if (s.input_by_quran_profile?.full_name && s.input_by_quran_profile.full_name !== "-") return s.input_by_quran_profile.full_name;
            if (s.input_by_quran && profileMap.get(s.input_by_quran)) return profileMap.get(s.input_by_quran)!;
            if ((s as any).jadwal_ujian?.penguji_quran?.full_name && (s as any).jadwal_ujian.penguji_quran.full_name !== "-") return (s as any).jadwal_ujian.penguji_quran.full_name;
          }
          for (const sch of jadwalList) {
            if (sch.penguji_quran?.full_name && sch.penguji_quran.full_name !== "-") return sch.penguji_quran.full_name;
            if (sch.penguji_quran_id && profileMap.get(sch.penguji_quran_id)) return profileMap.get(sch.penguji_quran_id)!;
          }
          return "-";
        }

        if (componentKey === "wawancara_santri") {
          for (const s of scores) {
            const dw = s.detail_wawancara as any;
            const nameFromDetail = dw?.nama_pewawancara || dw?.nama_penguji || dw?.pewawancara || dw?.penguji || dw?.nama;
            if (nameFromDetail && nameFromDetail !== "-") return nameFromDetail;
            if (s.input_by_santri_profile?.full_name && s.input_by_santri_profile.full_name !== "-") return s.input_by_santri_profile.full_name;
            if (s.input_by_santri && profileMap.get(s.input_by_santri)) return profileMap.get(s.input_by_santri)!;
            if ((s as any).jadwal_ujian?.penguji_santri?.full_name && (s as any).jadwal_ujian.penguji_santri.full_name !== "-") return (s as any).jadwal_ujian.penguji_santri.full_name;
          }
          for (const sch of jadwalList) {
            if (sch.penguji_santri?.full_name && sch.penguji_santri.full_name !== "-") return sch.penguji_santri.full_name;
            if (sch.penguji_santri_id && profileMap.get(sch.penguji_santri_id)) return profileMap.get(sch.penguji_santri_id)!;
          }
          return "-";
        }

        if (componentKey === "wawancara_ortu") {
          for (const s of scores) {
            const dc = s.detail_cawalsan as any;
            const nameFromDetail = dc?.nama_pewawancara || dc?.nama_penguji || dc?.pewawancara || dc?.penguji || dc?.nama;
            if (nameFromDetail && nameFromDetail !== "-") return nameFromDetail;
            if (s.input_by_ortu_profile?.full_name && s.input_by_ortu_profile.full_name !== "-") return s.input_by_ortu_profile.full_name;
            if (s.input_by_ortu && profileMap.get(s.input_by_ortu)) return profileMap.get(s.input_by_ortu)!;
            if ((s as any).jadwal_ujian?.penguji_ortu?.full_name && (s as any).jadwal_ujian.penguji_ortu.full_name !== "-") return (s as any).jadwal_ujian.penguji_ortu.full_name;
          }
          for (const sch of jadwalList) {
            if (sch.penguji_ortu?.full_name && sch.penguji_ortu.full_name !== "-") return sch.penguji_ortu.full_name;
            if (sch.penguji_ortu_id && profileMap.get(sch.penguji_ortu_id)) return profileMap.get(sch.penguji_ortu_id)!;
          }
          return "-";
        }

        if (componentKey === "hafalan") {
          for (const s of scores) {
            const dh = s.detail_hafalan as any;
            const nameFromDetail = dh?.nama_penguji || dh?.penguji || dh?.nama;
            if (nameFromDetail && nameFromDetail !== "-") return nameFromDetail;
            if (s.input_by_hafalan_profile?.full_name && s.input_by_hafalan_profile.full_name !== "-") return s.input_by_hafalan_profile.full_name;
            if (s.input_by_hafalan && profileMap.get(s.input_by_hafalan)) return profileMap.get(s.input_by_hafalan)!;
            if ((s as any).jadwal_ujian?.penguji_hafalan?.full_name && (s as any).jadwal_ujian.penguji_hafalan.full_name !== "-") return (s as any).jadwal_ujian.penguji_hafalan.full_name;
          }
          for (const sch of jadwalList) {
            if (sch.penguji_hafalan?.full_name && sch.penguji_hafalan.full_name !== "-") return sch.penguji_hafalan.full_name;
            if (sch.penguji_hafalan_id && profileMap.get(sch.penguji_hafalan_id)) return profileMap.get(sch.penguji_hafalan_id)!;
          }
          return "-";
        }

        if (componentKey === "arab") {
          for (const s of scores) {
            const da = (s.detail_arab || (s as any).detail_lisan_arab) as any;
            const nameFromDetail = da?.nama_penguji || da?.penguji || da?.nama;
            if (nameFromDetail && nameFromDetail !== "-") return nameFromDetail;
            if (s.input_by_arab_profile?.full_name && s.input_by_arab_profile.full_name !== "-") return s.input_by_arab_profile.full_name;
            if (s.input_by_arab && profileMap.get(s.input_by_arab)) return profileMap.get(s.input_by_arab)!;
            if ((s as any).jadwal_ujian?.penguji_arab?.full_name && (s as any).jadwal_ujian.penguji_arab.full_name !== "-") return (s as any).jadwal_ujian.penguji_arab.full_name;
          }
          for (const sch of jadwalList) {
            if (sch.penguji_arab?.full_name && sch.penguji_arab.full_name !== "-") return sch.penguji_arab.full_name;
            if (sch.penguji_arab_id && profileMap.get(sch.penguji_arab_id)) return profileMap.get(sch.penguji_arab_id)!;
          }
          return "-";
        }

        return "-";
      };

      const examinerInfo = {
        quran: {
          name: findExaminer("quran"),
          notes:
            mergedNilai?.catatan_quran ||
            mergedNilai?.detail_quran?.catatan ||
            "-",
          recommendation:
            mergedNilai?.detail_quran?.rekomendasi ||
            "-",
        },
        wawancara_santri: {
          name: findExaminer("wawancara_santri"),
          notes:
            mergedNilai?.catatan_santri ||
            mergedNilai?.detail_wawancara?.catatan ||
            "-",
          recommendation:
            mergedNilai?.detail_wawancara?.rekomendasi ||
            "-",
        },
        wawancara_ortu: {
          name: findExaminer("wawancara_ortu"),
          notes:
            mergedNilai?.catatan_ortu ||
            mergedNilai?.detail_cawalsan?.catatan ||
            "-",
          recommendation:
            mergedNilai?.detail_cawalsan?.rekomendasi ||
            "-",
        },
        hafalan: {
          name: findExaminer("hafalan"),
          notes:
            mergedNilai?.catatan_hafalan ||
            mergedNilai?.detail_hafalan?.catatan_tambahan ||
            "-",
          recommendation:
            mergedNilai?.detail_hafalan?.rekomendasi ||
            "-",
        },
        arab: {
          name: findExaminer("arab"),
          notes:
            mergedNilai?.catatan_arab ||
            mergedNilai?.detail_arab?.catatan_tambahan ||
            "-",
          recommendation:
            mergedNilai?.detail_arab?.rekomendasi ||
            mergedNilai?.detail_lisan_arab?.rekomendasi ||
            "-",
        },
      };

      let displayNomor = item.nomor_pendaftaran;
      const currentInst = getInstitutionType();
      if (currentInst === "ULUL_ALBAAB" && (displayNomor?.startsWith("MAI") || displayNomor?.startsWith("MAA"))) {
        displayNomor = "SMA" + displayNomor.slice(3);
      } else if (currentInst === "AL_IMAM" && displayNomor?.startsWith("SMA")) {
        displayNomor = "MAI" + displayNomor.slice(3);
      }

      return {
        ...item,
        nomor_pendaftaran: displayNomor,
        jenjang: normalizeJenjang(item.jenjang),
        nilai_ujian: mergedNilai,
        examiner_info: examinerInfo,
        exam_score_count: examScoreCount,
        required_score_count: requiredScoreCount,
        exam_status: examStatus,
        has_jadwal: hasValidJadwal,
        kategori_belum_lengkap: kategoriBelumLengkap,
        jadwal_ujian: j || null,
        missing_components: missingComponents,
        wali_phone: waliPhone,
        wali_name: waliName,
        whatsapp_status: item.whatsapp_logs?.[0] || null,
        dokumen: item.dokumen.map((doc) => ({
          jenis_dokumen: doc.jenis_dokumen,
          status_verifikasi: doc.is_verified ? "verified" : doc.catatan ? "rejected" : "pending",
        })),
      };
    });

    const responseData = {
      data: transformedData || [],
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };

    await setCache(cacheKey, responseData, 60);

    return NextResponse.json(responseData);
  } catch (error) {
    console.error("Error in admin pendaftar list API:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
