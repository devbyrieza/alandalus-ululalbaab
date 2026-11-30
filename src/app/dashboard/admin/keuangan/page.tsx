"use client";

import React, { useState, useEffect } from "react";
import { Download, Search, Loader2, CreditCard, CheckCircle2, Clock, AlertCircle, XCircle, TrendingUp, ChevronDown, ChevronUp, ExternalLink, FileText, Users, Building2, BookOpen, Building } from "lucide-react";
import { formatCurrency } from "@/lib/utils";
import Alert from "@/components/ui/Alert";
import { exportToExcelProfessional, exportToPDF } from "@/lib/utils/export";

// ─── Types ───────────────────────────────────────────────────────────────────

interface RekapDaftarUlang {
  no: number;
  id: string;
  nama: string;
  nomor_pendaftaran: string;
  jenjang: string;
  status_kelulusan: string;
  is_diterima: boolean;
  total_bayar: number;
  total_bayar_up: number;
  total_bayar_spp: number;
  tipe_cicilan: string;
  tipe_cicilan_up: string;
  tipe_cicilan_spp: string;
  target_up_50: number;
  sisa_up_50: number;
  status_up_50: string;
  deadline_up_50: string;
  hari_terlambat_up_50: number;
  status_deadline_up_50: string;
  pengumuman_published_at?: string;
  keringanan_reason: string | null;
  diskon_label: string | null;
  sisa_tagihan: number;
  sisa_tagihan_up: number;
  sisa_tagihan_spp: number;
  last_updated: string;
  pembayaran_list?: any[];
  no_hp?: string;
  email?: string;
  ortu?: {
    nama_ayah: string;
    pekerjaan_ayah: string;
    penghasilan_ayah: string;
    no_hp_ayah: string;
    nama_ibu: string;
    pekerjaan_ibu: string;
    penghasilan_ibu: string;
    no_hp_ibu: string;
  } | null;
}

interface RekapPendaftaran {
  no: number;
  id: string;
  nama: string;
  nomor_pendaftaran: string;
  status_pendaftaran: string;
  total_bayar: number;
  jumlah_pembayaran: number;
  status_pembayaran: string;
  status_color: string;
  metode: string;
  tanggal_daftar: string;
  last_updated: string;
}

interface PendaftaranSummary {
  total: number;
  terverifikasi: number;
  menunggu: number;
  belum_upload: number;
  ditolak: number;
  total_terkumpul: number;
}

type ActiveTab = "pendaftaran" | "uang-pangkal" | "spp" | "tunggakan-up";

// ─── Status Badge Color ───────────────────────────────────────────────────────

function StatusBadge({ status, color }: { status: string; color: string }) {
  const colorMap: Record<string, string> = {
    green: "bg-emerald-100 text-emerald-700 border-emerald-200",
    orange: "bg-secondary-100 text-secondary-700 border-secondary-200",
    red: "bg-red-100 text-red-600 border-red-200",
    gray: "bg-slate-100 text-slate-500 border-slate-200" };
  return (
    <span
      className={`px-2 py-1 rounded-md text-xs font-bold border ${colorMap[color] || colorMap.gray}`}
    >
      {status.replace(/_/g, " ")}
    </span>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function KeuanganPage() {
  const [activeTab, setActiveTab] = useState<ActiveTab>("pendaftaran");
  const [search, setSearch] = useState("");
  const [error, setError] = useState("");
  const [expandedStudentId, setExpandedStudentId] = useState<string | null>(null);

  // Pendaftaran tab state
  const [pendaftaranData, setPendaftaranData] = useState<RekapPendaftaran[]>(
    [],
  );
  const [pendaftaranSummary, setPendaftaranSummary] =
    useState<PendaftaranSummary | null>(null);
  const [loadingPendaftaran, setLoadingPendaftaran] = useState(true);

  // Daftar ulang tab state
  const [daftarUlangData, setDaftarUlangData] = useState<RekapDaftarUlang[]>(
    [],
  );
  const [loadingDaftarUlang, setLoadingDaftarUlang] = useState(true);

  // TA state
  const [tahunAjaranList, setTahunAjaranList] = useState<any[]>([]);
  const [selectedTahunAjaranId, setSelectedTahunAjaranId] =
    useState<string>("2027/2028");

  useEffect(() => {
    const fetchTA = async () => {
      try {
        const res = await fetch("/api/admin/tahun-ajaran");
        if (res.ok) {
          const json = await res.json();
          let list = json.data || [];
          if (list.length === 0) {
            list = [
              { id: "ta-2027", nama: "2027/2028", is_active: true },
              { id: "ta-2026", nama: "2026/2027", is_active: false },
              { id: "ta-2025", nama: "2025/2026", is_active: false },
            ];
          }
          setTahunAjaranList(list);
          const active = list.find((t: any) => t.is_active);
          if (active) {
            setSelectedTahunAjaranId(active.nama || active.id);
          } else {
            setSelectedTahunAjaranId("2027/2028");
          }
        }
      } catch (err) {
        console.error("Failed to fetch TA list", err);
        setTahunAjaranList([
          { id: "ta-2027", nama: "2027/2028", is_active: true },
          { id: "ta-2026", nama: "2026/2027", is_active: false },
          { id: "ta-2025", nama: "2025/2026", is_active: false },
        ]);
        setSelectedTahunAjaranId("2027/2028");
      }
    };
    fetchTA();
  }, []);

  useEffect(() => {
    if (selectedTahunAjaranId) {
      fetchPendaftaran(selectedTahunAjaranId);
      fetchDaftarUlang(selectedTahunAjaranId);
    }
  }, [selectedTahunAjaranId]);

  const fetchPendaftaran = async (taId?: string) => {
    const targetId = taId !== undefined ? taId : selectedTahunAjaranId;
    try {
      setLoadingPendaftaran(true);
      const res = await fetch(
        `/api/admin/rekap-pembayaran?tahun_ajaran_id=${targetId}`,
      );
      if (!res.ok)
        throw new Error("Gagal mengambil data pembayaran pendaftaran");
      const json = await res.json();
      setPendaftaranData(json.data);
      setPendaftaranSummary(json.summary);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoadingPendaftaran(false);
    }
  };

  const fetchDaftarUlang = async (taId?: string) => {
    const targetId = taId !== undefined ? taId : selectedTahunAjaranId;
    try {
      setLoadingDaftarUlang(true);
      const res = await fetch(
        `/api/admin/rekap-keuangan?tahun_ajaran_id=${targetId}`,
      );
      if (!res.ok) throw new Error("Gagal mengambil data daftar ulang");
      const json = await res.json();
      setDaftarUlangData(json.data);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoadingDaftarUlang(false);
    }
  };

  // Filter
  const filteredPendaftaran = pendaftaranData.filter(
    (item) =>
      item.nama.toLowerCase().includes(search.toLowerCase()) ||
      item.nomor_pendaftaran.includes(search),
  );

  const filteredDaftarUlang = daftarUlangData.filter(
    (item) =>
      item.nama.toLowerCase().includes(search.toLowerCase()) ||
      item.nomor_pendaftaran.includes(search),
  );

  const filteredTunggakanUP = daftarUlangData.filter((item) => {
    const matchSearch =
      item.nama.toLowerCase().includes(search.toLowerCase()) ||
      item.nomor_pendaftaran.includes(search);
    return (
      item.is_diterima &&
      item.status_up_50 !== "LUNAS" &&
      matchSearch
    );
  });

  const tunggakanUPSorted = [...filteredTunggakanUP].sort(
    (a, b) =>
      new Date(a.deadline_up_50).getTime() -
      new Date(b.deadline_up_50).getTime(),
  );

  // Export handlers
  const handleExportKeringanan = async () => {
    try {
      const res = await fetch("/api/admin/laporan/keringanan");
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error || "Gagal mengambil data");
      
      const data = json.data;
      if (!data || data.length === 0) {
        alert("Tidak ada data keringanan/beasiswa untuk diexport.");
        return;
      }

      const header = Object.keys(data[0]);
      const sheets = [
        {
          name: "Laporan Keringanan",
          title: "LAPORAN KERINGANAN & BEASISWA PENDAFTAR",
          subTitle: `Tanggal Export: ${new Date().toLocaleDateString("id-ID")}`,
          header,
          data: data.map((d: any) => Object.values(d))
        }
      ];

      await exportToExcelProfessional({
        fileName: `Laporan_Keringanan_${new Date().toISOString().slice(0, 10)}`,
        sheets });
    } catch (e: any) {
      alert(e.message);
    }
  };

  const handleExport = async (type: "excel" | "pdf") => {
    if (activeTab === "pendaftaran") {
      if (filteredPendaftaran.length === 0) return;

      if (type === "excel") {
        const header = [
          "No",
          "Nama Santri",
          "No. Pendaftaran",
          "Jenjang",
          "Status Bayar",
          "Jumlah Bayar",
          "Metode",
          "Tgl Update",
        ];

        // Grouping
        const jenjangGroups: Record<string, RekapPendaftaran[]> = {};
        filteredPendaftaran.forEach((i) => {
          const j = (i as any).jenjang || "LAINNYA"; // Assuming jenjang might be available or fallback
          if (!jenjangGroups[j]) jenjangGroups[j] = [];
          jenjangGroups[j].push(i);
        });

        const formatRow = (i: RekapPendaftaran) => [
          i.no,
          i.nama.toUpperCase(),
          i.nomor_pendaftaran,
          (i as any).jenjang || "-",
          i.status_pembayaran === "verified" ? "TERVERIFIKASI" : i.status_pembayaran === "payment_verification" ? "MENUNGGU" : "BELUM BAYAR",
          i.jumlah_pembayaran,
          i.metode.toUpperCase(),
          new Date(i.last_updated).toLocaleDateString("id-ID"),
        ];

        const sheets: any[] = [
          {
            name: "TOTAL PENDAFTARAN",
            title: "REKAPITULASI PEMBAYARAN PENDAFTARAN (TOTAL)",
            subTitle: `Tanggal: ${new Date().toLocaleDateString("id-ID")}`,
            header,
            data: filteredPendaftaran.map(formatRow) },
        ];

        Object.keys(jenjangGroups)
          .sort()
          .forEach((j) => {
            sheets.push({
              name: j.substring(0, 31),
              title: `PEMBAYARAN PENDAFTARAN - ${j}`,
              subTitle: "",
              header,
              data: jenjangGroups[j].map(formatRow) });
          });

        await exportToExcelProfessional({
          fileName: `Rekap_Pendaftaran_${new Date().toISOString().slice(0, 10)}`,
          sheets });
      } else {
        const data = filteredPendaftaran.map((i) => ({
          No: i.no,
          "Nama Santri": i.nama.toUpperCase(),
          "No. Pendaftaran": i.nomor_pendaftaran,
          "Status Bayar": i.status_pembayaran === "verified" ? "Terverifikasi" : "Pending",
          "Jumlah (Rp)": i.jumlah_pembayaran,
          Metode: i.metode.toUpperCase(),
          "Tgl Update": new Date(i.last_updated).toLocaleDateString("id-ID") }));
        const headers = Object.keys(data[0]);
        const rows = data.map((item) => Object.values(item));
        exportToPDF(
          "Rekap Pembayaran Pendaftaran",
          headers,
          rows,
          `Rekap_Pendaftaran_${new Date().toISOString().slice(0, 10)}`,
          "landscape",
        );
      }
    } else {
      if (filteredDaftarUlang.length === 0) return;

      const isUP = activeTab === "uang-pangkal";
      const exportTitle = isUP ? "UANG PANGKAL" : "SPP";
      const fileNameStr = isUP ? "Uang_Pangkal" : "SPP";

      if (type === "excel") {
        const header = [
          "No",
          "Nama Santri",
          "Nomor Pendaftaran",
          "Jenjang",
          "No. HP Santri",
          "Email Santri",
          "Nama Ayah",
          "Pekerjaan Ayah",
          "Penghasilan Ayah",
          "No. HP Ayah",
          "Nama Ibu",
          "Pekerjaan Ibu",
          "Penghasilan Ibu",
          "No. HP Ibu",
          "Status Lulus",
          "Total Bayar",
          "Status Bayar",
          "Alasan Keringanan",
          "Sisa Tagihan",
          "Update",
        ];

        const lunas = filteredDaftarUlang.filter(
          (i) => (isUP ? i.tipe_cicilan_up : i.tipe_cicilan_spp) === "LUNAS",
        );
        const cicil = filteredDaftarUlang.filter(
          (i) => (isUP ? i.tipe_cicilan_up : i.tipe_cicilan_spp) === "CICILAN",
        );
        const belumBayar = filteredDaftarUlang.filter(
          (i) => (isUP ? i.tipe_cicilan_up : i.tipe_cicilan_spp) === "BELUM_BAYAR",
        );

        const formatRow = (i: RekapDaftarUlang) => [
          i.no,
          i.nama.toUpperCase(),
          i.nomor_pendaftaran,
          (i as any).jenjang || "-",
          i.no_hp || "-",
          i.email || "-",
          i.ortu?.nama_ayah || "-",
          i.ortu?.pekerjaan_ayah || "-",
          i.ortu?.penghasilan_ayah || "-",
          i.ortu?.no_hp_ayah || "-",
          i.ortu?.nama_ibu || "-",
          i.ortu?.pekerjaan_ibu || "-",
          i.ortu?.penghasilan_ibu || "-",
          i.ortu?.no_hp_ibu || "-",
          i.status_kelulusan,
          isUP ? i.total_bayar_up : i.total_bayar_spp,
          (isUP ? i.tipe_cicilan_up : i.tipe_cicilan_spp).replace(/_/g, " "),
          i.keringanan_reason || "-",
          isUP ? i.sisa_tagihan_up : i.sisa_tagihan_spp,
          new Date(i.last_updated).toLocaleDateString("id-ID"),
        ];

        const sheets: any[] = [
          {
            name: "REKAP TOTAL",
            title: `REKAPITULASI PEMBAYARAN ${exportTitle} (SEMUA)`,
            header,
            data: filteredDaftarUlang.map(formatRow) },
          {
            name: "LUNAS",
            title: `${exportTitle} - LUNAS`,
            header,
            data: lunas.map(formatRow) },
          {
            name: "CICILAN",
            title: `${exportTitle} - CICILAN`,
            header,
            data: cicil.map(formatRow) },
          {
            name: "BELUM BAYAR",
            title: `${exportTitle} - BELUM BAYAR`,
            header,
            data: belumBayar.map(formatRow) },
        ];

        await exportToExcelProfessional({
          fileName: `Rekap_${fileNameStr}_${new Date().toISOString().slice(0, 10)}`,
          sheets });
      } else {
        const data = filteredDaftarUlang.map((i) => ({
          No: i.no,
          "Nama Santri": i.nama.toUpperCase(),
          "No. Pendaftaran": i.nomor_pendaftaran,
          "Jenjang": (i as any).jenjang || "-",
          "No. HP Santri": i.no_hp || "-",
          "Email Santri": i.email || "-",
          "Nama Ayah": i.ortu?.nama_ayah || "-",
          "Pekerjaan Ayah": i.ortu?.pekerjaan_ayah || "-",
          "Penghasilan Ayah": i.ortu?.penghasilan_ayah || "-",
          "No. HP Ayah": i.ortu?.no_hp_ayah || "-",
          "Nama Ibu": i.ortu?.nama_ibu || "-",
          "Pekerjaan Ibu": i.ortu?.pekerjaan_ibu || "-",
          "Penghasilan Ibu": i.ortu?.penghasilan_ibu || "-",
          "No. HP Ibu": i.ortu?.no_hp_ibu || "-",
          "Status Seleksi": i.status_kelulusan,
          "Total Bayar (Rp)": isUP ? i.total_bayar_up : i.total_bayar_spp,
          "Status Bayar": (isUP ? i.tipe_cicilan_up : i.tipe_cicilan_spp) === "LUNAS" ? "Lunas" : ((isUP ? i.tipe_cicilan_up : i.tipe_cicilan_spp) === "BELUM_BAYAR" ? "Belum Bayar" : "Cicilan"),
          "Alasan Keringanan": i.keringanan_reason || "-",
          "Sisa Tagihan (Rp)": isUP ? i.sisa_tagihan_up : i.sisa_tagihan_spp,
          "Tgl Update": new Date(i.last_updated).toLocaleDateString("id-ID") }));
        const headers = Object.keys(data[0]);
        const rows = data.map((item) => Object.values(item));
        exportToPDF(
          `Rekap Keuangan ${exportTitle}`,
          headers,
          rows,
          `Rekap_${fileNameStr}_${new Date().toISOString().slice(0, 10)}`,
          "landscape",
        );
      }
    }
  };

  const handleExportTunggakanUP = async (type: "excel" | "pdf") => {
    if (tunggakanUPSorted.length === 0) {
      alert("Tidak ada tunggakan UP 50% untuk diexport.");
      return;
    }

    const formatDate = (value: string) =>
      new Date(value).toLocaleDateString("id-ID");

    if (type === "excel") {
      const header = [
        "No",
        "Nama Santri",
        "No. Pendaftaran",
        "Jenjang",
        "Status Kelulusan",
        "Target UP 50%",
        "Total Bayar UP",
        "Sisa UP 50%",
        "Tanggal Pengumuman",
        "Deadline UP 50%",
        "Hari Terlambat",
        "Status Deadline",
        "No. HP",
      ];
      const data = tunggakanUPSorted.map((item, index) => [
        index + 1,
        item.nama.toUpperCase(),
        item.nomor_pendaftaran,
        item.jenjang || "-",
        item.status_kelulusan,
        item.target_up_50,
        item.total_bayar_up,
        item.sisa_up_50,
        formatDate(item.pengumuman_published_at || item.deadline_up_50),
        formatDate(item.deadline_up_50),
        item.hari_terlambat_up_50,
        item.status_deadline_up_50.replace(/_/g, " "),
        item.no_hp || "-",
      ]);

      await exportToExcelProfessional({
        fileName: `Tunggakan_UP_50_${new Date().toISOString().slice(0, 10)}`,
        sheets: [
          {
            name: "Tunggakan UP 50%",
            title: "DAFTAR TUNGGAKAN UP 50%",
            header,
            data,
          },
        ],
      });
    } else {
      const data = tunggakanUPSorted.map((item, index) => ({
        No: index + 1,
        "Nama Santri": item.nama.toUpperCase(),
        "No. Pendaftaran": item.nomor_pendaftaran,
        Jenjang: item.jenjang || "-",
        "Status Kelulusan": item.status_kelulusan,
        "Target UP 50%": item.target_up_50,
        "Total Bayar UP": item.total_bayar_up,
        "Sisa UP 50%": item.sisa_up_50,
        "Tgl Pengumuman": formatDate(
          item.pengumuman_published_at || item.deadline_up_50,
        ),
        "Deadline UP 50%": formatDate(item.deadline_up_50),
        "Hari Terlambat": item.hari_terlambat_up_50,
        "Status Deadline": item.status_deadline_up_50.replace(/_/g, " "),
        "No. HP": item.no_hp || "-",
      }));
      const headers = Object.keys(data[0]);
      const rows = data.map((item) => Object.values(item));
      exportToPDF(
        "Tunggakan UP 50%",
        headers,
        rows,
        `Tunggakan_UP_50_${new Date().toISOString().slice(0, 10)}`,
        "landscape",
      );
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 bg-white p-5 md:p-6 rounded-2xl border border-slate-100 shadow-2xl">
        <div>
          <div className="flex items-center gap-3 mb-1">
            <h1 className="text-xl sm:text-2xl font-bold text-slate-800 tracking-tight whitespace-normal break-words">
              Rekap Keuangan
            </h1>
            {tahunAjaranList.length > 0 && (
              <select
                value={selectedTahunAjaranId}
                onChange={(e) => setSelectedTahunAjaranId(e.target.value)}
                className="bg-emerald-50 text-emerald-900 border border-emerald-300 text-xs font-black rounded-2xl px-3 py-1.5 focus:outline-none focus:ring-2 focus:ring-emerald-500 cursor-pointer hover:bg-emerald-100 transition-all whitespace-nowrap inline-block shrink-0 shadow-xs"
              >
                <option value="ALL">Semua Tahun Ajaran</option>
                {tahunAjaranList.map((ta: any) => (
                  <option key={ta.id || ta.nama} value={ta.nama || ta.id}>
                    TA {ta.nama} {ta.is_active ? "(Aktif)" : ""}
                  </option>
                ))}
              </select>
            )}
          </div>
          <p className="text-slate-500 text-sm">
            Monitoring status pembayaran seluruh pendaftar
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 w-full md:w-auto">
                      <button
              onClick={handleExportKeringanan}
              className="bg-gold-600 hover:bg-gold-700 text-white px-4 py-2 rounded-2xl flex items-center gap-2 font-bold shadow-md transition-colors"
            >
              <Download className="w-4 h-4" /> Export Keringanan
            </button>
            {activeTab !== "tunggakan-up" && (
              <>
                <button
                  onClick={() => handleExport("excel")}
                  className="bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2 rounded-2xl flex items-center gap-2 font-bold shadow-2xl transition-colors"
                >
                  <Download className="w-4 h-4" /> Export Excel
                </button>
                <button
                  onClick={() => handleExport("pdf")}
                  className="bg-rose-600 hover:bg-rose-700 text-white px-4 py-2 rounded-2xl flex items-center gap-2 font-bold shadow-2xl transition-colors"
                >
                  <Download className="w-4 h-4" /> Export PDF
                </button>
              </>
            )}
        </div>
      </div>

      {/* Tabs */}
      <div className="flex gap-1 bg-slate-100 p-1 rounded-3xl w-fit max-w-full overflow-x-auto whitespace-nowrap shrink-0">
        <button
          onClick={() => {
            setActiveTab("pendaftaran");
            setSearch("");
          }}
          className={`px-5 py-2 rounded-2xl text-sm font-bold transition-all ${ activeTab === "pendaftaran" ? "bg-white text-primary-800 shadow-2xl   " : "text-slate-500 hover:text-slate-700" }`}
        >
          <CreditCard className="w-4 h-4 inline-block mr-1" /> Pembayaran Pendaftaran
        </button>
        <button
          onClick={() => {
            setActiveTab("uang-pangkal");
            setSearch("");
          }}
          className={`px-5 py-2 rounded-2xl text-sm font-bold transition-all ${ activeTab === "uang-pangkal" ? "bg-white text-primary-800 shadow-2xl   " : "text-slate-500 hover:text-slate-700" }`}
        >
          <Building2 className="w-4 h-4 inline-block mr-1" /> Uang Pangkal
        </button>
        <button
          onClick={() => {
            setActiveTab("spp");
            setSearch("");
          }}
          className={`px-5 py-2 rounded-2xl text-sm font-bold transition-all ${ activeTab === "spp" ? "bg-white text-primary-800 shadow-2xl   " : "text-slate-500 hover:text-slate-700" }`}
        >
          <BookOpen className="w-4 h-4 inline-block mr-1" /> SPP Bln Pertama
        </button>
        <button
          onClick={() => {
            setActiveTab("tunggakan-up");
            setSearch("");
          }}
          className={`px-5 py-2 rounded-2xl text-sm font-bold transition-all ${ activeTab === "tunggakan-up" ? "bg-white text-primary-800 shadow-2xl   " : "text-slate-500 hover:text-slate-700" }`}
        >
          <AlertCircle className="w-4 h-4 inline-block mr-1" /> Tunggakan UP 50%
        </button>
      </div>

      {error && <Alert type="error">{error}</Alert>}

      {/* ── Pembayaran Pendaftaran Tab ── */}
      {activeTab === "pendaftaran" && (
        <div className="space-y-5">
          {/* Summary Cards */}
          {pendaftaranSummary && (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-4">
              <div className="bg-white rounded-3xl p-4 border border-slate-100 shadow-2xl">
                <p className="text-xs text-slate-500 font-medium mb-1">
                  Total Pendaftar
                </p>
                <p className="text-2xl font-black text-slate-800">
                  {pendaftaranSummary.total}
                </p>
              </div>
              <div className="bg-emerald-50 rounded-3xl p-4 border border-emerald-100 shadow-2xl">
                <div className="flex items-center gap-1.5 mb-1">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                  <p className="text-xs text-emerald-700 font-medium">
                    Terverifikasi
                  </p>
                </div>
                <p className="text-2xl font-black text-emerald-700">
                  {pendaftaranSummary.terverifikasi}
                </p>
              </div>
              <div className="bg-secondary-50 rounded-3xl p-4 border border-secondary-100 shadow-2xl">
                <div className="flex items-center gap-1.5 mb-1">
                  <Clock className="w-3.5 h-3.5 text-secondary-600" />
                  <p className="text-xs text-secondary-700 font-medium">Menunggu</p>
                </div>
                <p className="text-2xl font-black text-secondary-700">
                  {pendaftaranSummary.menunggu}
                </p>
              </div>
              <div className="bg-slate-50 rounded-3xl p-4 border border-slate-200 shadow-2xl">
                <div className="flex items-center gap-1.5 mb-1">
                  <AlertCircle className="w-3.5 h-3.5 text-slate-500" />
                  <p className="text-xs text-slate-500 font-medium">
                    Belum Upload
                  </p>
                </div>
                <p className="text-2xl font-black text-slate-600">
                  {pendaftaranSummary.belum_upload}
                </p>
              </div>
              <div className="bg-white rounded-3xl p-4 border border-primary-100 shadow-2xl col-span-2 md:col-span-1 lg:col-span-1">
                <div className="flex items-center gap-1.5 mb-1">
                  <TrendingUp className="w-3.5 h-3.5 text-primary-700" />
                  <p className="text-xs text-primary-800 font-medium">
                    Total Terkumpul
                  </p>
                </div>
                <p className="text-lg font-black text-primary-800">
                  {formatCurrency(pendaftaranSummary.total_terkumpul)}
                </p>
                <p className="text-[10px] text-slate-400 mt-0.5">
                  Pembayaran terverifikasi
                </p>
              </div>
            </div>
          )}

          {/* Search */}
          <div className="bg-white p-4 rounded-3xl shadow-2xl border border-slate-100">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 w-5 h-5" />
              <input
                type="text"
                placeholder="Cari nama santri atau nomor pendaftaran..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full pl-10 pr-4 py-2 border border-slate-200 rounded-2xl focus:ring-2 focus:ring-primary-600"
              />
            </div>
          </div>

          {/* Table */}
          <div className="bg-white rounded-3xl shadow-2xl border border-slate-100 overflow-hidden">
            {loadingPendaftaran ? (
              <div className="flex justify-center py-12">
                <Loader2 className="animate-spin w-6 h-6 text-slate-400" />
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="bg-slate-50 text-slate-500 font-bold border-b border-slate-200">
                    <tr>
                      <th className="px-6 py-3 w-12">No</th>
                      <th className="px-6 py-3">Nama Santri</th>
                      <th className="px-6 py-3">Status Bayar</th>
                      <th className="px-6 py-3">Jumlah</th>
                      <th className="px-6 py-3">Metode</th>
                      <th className="px-6 py-3">Update</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredPendaftaran.length > 0 ? (
                      filteredPendaftaran.map((row) => (
                        <tr
                          key={row.id}
                          className="hover:bg-slate-50 transition-colors"
                        >
                          <td className="px-6 py-3 text-center text-slate-400">
                            {row.no}
                          </td>
                          <td className="px-6 py-3 font-medium text-slate-900">
                            {row.nama}
                            <div className="text-xs text-slate-400 font-normal">
                              {row.nomor_pendaftaran}
                            </div>
                          </td>
                          <td className="px-6 py-3">
                            <StatusBadge
                              status={row.status_pembayaran}
                              color={row.status_color}
                            />
                          </td>
                          <td className="px-6 py-3 font-mono text-slate-700">
                            {row.jumlah_pembayaran > 0
                              ? formatCurrency(row.jumlah_pembayaran)
                              : "-"}
                          </td>
                          <td className="px-6 py-3 text-slate-500 capitalize">
                            {row.metode}
                          </td>
                          <td className="px-6 py-3 text-xs text-slate-400">
                            {new Date(row.last_updated).toLocaleDateString(
                              "id-ID",
                            )}
                          </td>
                        </tr>
                      ))
                    ) : (
                      <tr>
                        <td
                          colSpan={6}
                          className="px-6 py-10 text-center text-slate-400"
                        >
                          Tidak ada data ditemukan
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ── Uang Pangkal & SPP Tab ── */}
      {(activeTab === "uang-pangkal" || activeTab === "spp") && (
        <div className="space-y-5">
          <div className="bg-secondary-50 border border-secondary-200 rounded-3xl px-5 py-3 text-sm text-secondary-800 font-medium flex items-center gap-2">
            <CreditCard className="w-4 h-4 shrink-0" />
            Menampilkan rekap santri yang <strong>diterima</strong> dan
            status pembayaran {activeTab === "uang-pangkal" ? "uang pangkal" : "SPP bulan pertama"} mereka.
          </div>

          {/* Search */}
          <div className="bg-white p-4 rounded-3xl shadow-2xl border border-slate-100">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 w-5 h-5" />
              <input
                type="text"
                placeholder="Cari nama santri atau nomor pendaftaran..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full pl-10 pr-4 py-2 border border-slate-200 rounded-2xl focus:ring-2 focus:ring-primary-600"
              />
            </div>
          </div>

          {/* Table */}
          <div className="bg-white rounded-3xl shadow-2xl border border-slate-100 overflow-hidden">
            {loadingDaftarUlang ? (
              <div className="flex justify-center py-12">
                <Loader2 className="animate-spin w-6 h-6 text-slate-400" />
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="bg-slate-50 text-slate-500 font-bold border-b border-slate-200">
                    <tr>
                      <th className="px-6 py-3 w-12">No</th>
                      <th className="px-6 py-3">Nama Santri</th>
                      <th className="px-6 py-3">Status Kelulusan</th>
                      <th className="px-6 py-3">Total Bayar</th>
                      <th className="px-6 py-3">Status Bayar</th>
                      <th className="px-6 py-3">Sisa Tagihan</th>
                      <th className="px-6 py-3">Update</th>
                      <th className="px-6 py-3 text-center w-24">Detail</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredDaftarUlang.length > 0 ? (
                      filteredDaftarUlang.map((row) => {
                        const isUP = activeTab === "uang-pangkal";
                        const totalBayar = isUP ? row.total_bayar_up : row.total_bayar_spp;
                        const tipeCicilan = isUP ? row.tipe_cicilan_up : row.tipe_cicilan_spp;
                        const sisaTagihan = isUP ? row.sisa_tagihan_up : row.sisa_tagihan_spp;
                        
                        return (
                          <React.Fragment key={row.id}>
                            <tr
                              className="hover:bg-slate-50 transition-colors cursor-pointer"
                              onClick={() => setExpandedStudentId(expandedStudentId === row.id ? null : row.id)}
                            >
                              <td className="px-6 py-3 text-center text-slate-400">
                                {row.no}
                              </td>
                              <td className="px-6 py-3 font-medium text-slate-900">
                                {row.nama}
                                <div className="text-xs text-slate-400 font-normal">
                                  {row.nomor_pendaftaran}
                                </div>
                              </td>
                              <td className="px-6 py-3">
                                <span className="px-2 py-1 rounded-md bg-green-100 text-green-700 text-xs font-bold">
                                  {row.status_kelulusan}
                                </span>
                              </td>
                              <td className="px-6 py-3 font-mono text-slate-700">
                                {formatCurrency(totalBayar)}
                              </td>
                              <td className="px-6 py-3">
                                <span
                                  className={`px-2 py-1 rounded-md text-xs font-bold border ${ tipeCicilan === "LUNAS" ? "bg-emerald-100 text-emerald-700 border-emerald-200" : tipeCicilan === "BELUM_BAYAR" ? "bg-red-50 text-red-600 border-red-100" : "bg-primary-50 text-primary-600 border-primary-100" }`}
                                >
                                  {tipeCicilan.replace(/_/g, " ")}
                                </span>
                                {row.diskon_label && isUP && (() => {
                                  const isBeasiswa = row.diskon_label.toLowerCase().includes("beasiswa");
                                  const label = isBeasiswa ? "Beasiswa" : "Keringanan";
                                  const badgeClass = isBeasiswa
                                    ? "text-violet-700 bg-violet-50 border-violet-100"
                                    : "text-secondary-700 bg-secondary-50 border-secondary-100";
                                  return (
                                    <div 
                                      className={`mt-1 flex items-center gap-1 text-[9px] font-black px-1.5 py-0.5 rounded border uppercase tracking-tighter cursor-help ${badgeClass}`}
                                      title={row.keringanan_reason || ""}
                                    >
                                      <AlertCircle className="w-2.5 h-2.5" />
                                      {label}
                                    </div>
                                  );
                                })()}
                              </td>
                              <td className="px-6 py-3 font-mono text-slate-500">
                                {formatCurrency(sisaTagihan)}
                              </td>
                              <td className="px-6 py-3 text-xs text-slate-400">
                                {new Date(row.last_updated).toLocaleDateString(
                                  "id-ID",
                                )}
                              </td>
                              <td className="px-6 py-3 text-center">
                                <button
                                  className="p-1.5 rounded-full hover:bg-slate-100 text-slate-400 hover:text-slate-600 transition-colors whitespace-nowrap inline-block shrink-0"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setExpandedStudentId(expandedStudentId === row.id ? null : row.id);
                                  }}
                                >
                                  {expandedStudentId === row.id ? (
                                    <ChevronUp className="w-4 h-4" />
                                  ) : (
                                    <ChevronDown className="w-4 h-4" />
                                  )}
                                </button>
                              </td>
                            </tr>
                          {expandedStudentId === row.id && (
                            <tr className="bg-slate-50/50">
                              <td colSpan={8} className="px-6 py-4 border-t border-slate-100">
                                <div className="grid grid-cols-1 xl:grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 bg-white rounded-3xl border border-slate-200 shadow-2xl overflow-hidden p-5">
                                  
                                  {/* Data Orang Tua / Keluarga */}
                                  <div className="xl:col-span-1 space-y-4 border-r border-slate-100 pr-0 xl:pr-6">
                                    <div className="border-b border-slate-100 pb-2 flex items-center justify-between">
                                      <h3 className="text-sm font-bold text-slate-800 flex items-center gap-2">
                                        <Users className="w-4 h-4 text-primary-600" />
                                        Data Keluarga / Orang Tua
                                      </h3>
                                    </div>
                                    
                                    {row.ortu ? (
                                      <div className="space-y-3.5 text-xs">
                                        {/* Data Ayah */}
                                        <div className="bg-slate-50/70 p-3 rounded-2xl border border-slate-100">
                                          <h4 className="font-bold text-slate-700 border-b border-slate-200/60 pb-1 mb-2 flex justify-between items-center">
                                            <span>Data Ayah</span>
                                            <span className="text-[9px] bg-blue-50 text-blue-700 px-1.5 py-0.5 rounded font-black uppercase tracking-tight">Wali Utama</span>
                                          </h4>
                                          <div className="space-y-1.5">
                                            <div className="flex justify-between"><span className="text-slate-400">Nama:</span> <strong className="text-slate-800 text-right">{row.ortu.nama_ayah || "-"}</strong></div>
                                            <div className="flex justify-between"><span className="text-slate-400">Pekerjaan:</span> <strong className="text-slate-700 text-right">{row.ortu.pekerjaan_ayah || "-"}</strong></div>
                                            <div className="flex justify-between"><span className="text-slate-400">Penghasilan:</span> <strong className="text-emerald-700 text-right">{row.ortu.penghasilan_ayah || "-"}</strong></div>
                                            <div className="flex justify-between items-center"><span className="text-slate-400">No. HP Ayah:</span>{" "}
                                              {row.ortu.no_hp_ayah && row.ortu.no_hp_ayah !== "-" ? (
                                                <a href={`https://wa.me/${row.ortu.no_hp_ayah.replace(/[^0-9]/g, "")}`} target="_blank" rel="noopener noreferrer" className="text-primary-600 hover:text-primary-700 hover:underline font-bold inline-flex items-center gap-1">
                                                  {row.ortu.no_hp_ayah}
                                                  <ExternalLink className="w-3 h-3" />
                                                </a>
                                              ) : <strong className="text-slate-700">-</strong>}
                                            </div>
                                          </div>
                                        </div>

                                        {/* Data Ibu */}
                                        <div className="bg-slate-50/70 p-3 rounded-2xl border border-slate-100">
                                          <h4 className="font-bold text-slate-700 border-b border-slate-200/60 pb-1 mb-2">Data Ibu</h4>
                                          <div className="space-y-1.5">
                                            <div className="flex justify-between"><span className="text-slate-400">Nama:</span> <strong className="text-slate-800 text-right">{row.ortu.nama_ibu || "-"}</strong></div>
                                            <div className="flex justify-between"><span className="text-slate-400">Pekerjaan:</span> <strong className="text-slate-700 text-right">{row.ortu.pekerjaan_ibu || "-"}</strong></div>
                                            <div className="flex justify-between"><span className="text-slate-400">Penghasilan:</span> <strong className="text-emerald-700 text-right">{row.ortu.penghasilan_ibu || "-"}</strong></div>
                                            <div className="flex justify-between items-center"><span className="text-slate-400">No. HP Ibu:</span>{" "}
                                              {row.ortu.no_hp_ibu && row.ortu.no_hp_ibu !== "-" ? (
                                                <a href={`https://wa.me/${row.ortu.no_hp_ibu.replace(/[^0-9]/g, "")}`} target="_blank" rel="noopener noreferrer" className="text-primary-600 hover:text-primary-700 hover:underline font-bold inline-flex items-center gap-1">
                                                  {row.ortu.no_hp_ibu}
                                                  <ExternalLink className="w-3 h-3" />
                                                </a>
                                              ) : <strong className="text-slate-700">-</strong>}
                                            </div>
                                          </div>
                                        </div>

                                        {/* Kontak Santri */}
                                        <div className="text-[11px] text-slate-500 bg-slate-50/50 p-2.5 rounded-2xl border border-slate-100 space-y-1">
                                          <div className="flex justify-between"><span className="text-slate-400">No. HP Santri:</span> <strong className="text-slate-700">{row.no_hp || "-"}</strong></div>
                                          <div className="flex justify-between"><span className="text-slate-400">Email Santri:</span> <strong className="text-slate-700 break-all text-right">{row.email || "-"}</strong></div>
                                        </div>
                                      </div>
                                    ) : (
                                      <div className="text-center py-6 text-slate-400 italic bg-slate-50 rounded-2xl text-xs">
                                        Data orang tua belum diisi.
                                      </div>
                                    )}
                                  </div>

                                  {/* Riwayat Pembayaran */}
                                  <div className="xl:col-span-2 space-y-4">
                                    <div className="flex justify-between items-center border-b border-slate-100 pb-2">
                                      <h3 className="text-sm font-bold text-slate-800 flex items-center gap-2">
                                        <FileText className="w-4 h-4 text-primary-600" />
                                        Riwayat Pembayaran {activeTab === "uang-pangkal" ? "Uang Pangkal" : "SPP Bulan Pertama"} - {row.nama}
                                      </h3>
                                      <span className="text-[11px] text-slate-500">
                                        No. Pendaftaran: <strong>{row.nomor_pendaftaran}</strong>
                                      </span>
                                    </div>

                                    {(() => {
                                      const filteredPayments = row.pembayaran_list?.filter((p: any) => 
                                        activeTab === "uang-pangkal" ? p.jenis_pembayaran === "DAFTAR_ULANG" : p.jenis_pembayaran === "SPP"
                                      ) || [];

                                      if (filteredPayments.length === 0) {
                                        return (
                                          <div className="text-center py-6 text-slate-400 italic bg-slate-50 rounded-2xl text-xs">
                                            Belum ada riwayat pembayaran {activeTab === "uang-pangkal" ? "Uang Pangkal" : "SPP"}.
                                          </div>
                                        );
                                      }

                                      return (
                                        <div className="overflow-x-auto">
                                          <table className="w-full text-xs text-left">
                                            <thead className="bg-slate-50 text-slate-500 font-bold border-b border-slate-200">
                                              <tr>
                                                <th className="px-3 py-2">Cicilan Ke</th>
                                                <th className="px-3 py-2">Jumlah</th>
                                                <th className="px-3 py-2">Tanggal Upload</th>
                                                <th className="px-3 py-2">Metode</th>
                                                <th className="px-3 py-2">Bukti</th>
                                                <th className="px-3 py-2">Status</th>
                                                <th className="px-3 py-2">Catatan / Keringanan</th>
                                              </tr>
                                            </thead>
                                            <tbody className="divide-y divide-slate-100">
                                              {filteredPayments
                                                .sort((a: any, b: any) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime())
                                                .map((pay: any, payIndex: number) => (
                                                  <tr key={pay.id || payIndex} className="hover:bg-slate-50/50">
                                                    <td className="px-3 py-2.5 font-bold text-slate-700">
                                                      {pay.cicilan_ke ? `Cicilan Ke-${pay.cicilan_ke}` : (activeTab === "uang-pangkal" ? "Uang Pangkal" : "SPP")}
                                                    </td>
                                                    <td className="px-3 py-2.5 font-mono font-medium text-slate-800">
                                                      {formatCurrency(Number(pay.jumlah))}
                                                    </td>
                                                    <td className="px-3 py-2.5 text-slate-500">
                                                      {new Date(pay.created_at).toLocaleDateString("id-ID", {
                                                        day: "2-digit",
                                                        month: "short",
                                                        year: "numeric"
                                                      })}
                                                    </td>
                                                    <td className="px-3 py-2.5 text-slate-600 capitalize font-medium">
                                                      {pay.metode_pembayaran}
                                                    </td>
                                                    <td className="px-3 py-2.5">
                                                      {pay.bukti_transfer_path ? (
                                                        <a
                                                          href={`/api/files/${pay.bukti_transfer_path}`}
                                                          target="_blank"
                                                          rel="noopener noreferrer"
                                                          className="inline-flex items-center gap-0.5 text-primary-600 hover:text-primary-700 font-bold hover:underline"
                                                          onClick={(e) => e.stopPropagation()}
                                                        >
                                                          <ExternalLink className="w-3 h-3" />
                                                          Lihat
                                                        </a>
                                                      ) : (
                                                        <span className="text-slate-400 italic">Belum</span>
                                                      )}
                                                    </td>
                                                    <td className="px-3 py-2.5">
                                                      <span
                                                        className={`px-1.5 py-0.5 rounded-full text-[9px] font-bold border ${ pay.status_pembayaran === "verified" ? "bg-emerald-50 text-emerald-700 border-emerald-100" : pay.status_pembayaran === "rejected" ? "bg-red-50 text-red-600 border-red-100" : "bg-amber-50 text-amber-700 border-amber-100" }`}
                                                      >
                                                        {pay.status_pembayaran === "verified"
                                                          ? "Verified"
                                                          : pay.status_pembayaran === "rejected"
                                                            ? "Ditolak"
                                                            : "Pending"}
                                                      </span>
                                                    </td>
                                                    <td className="px-3 py-2.5 space-y-1 max-w-[200px]">
                                                      {pay.keringanan_reason && (
                                                        <div className="text-[9px] text-slate-600 bg-secondary-50/50 p-1 rounded border border-secondary-100">
                                                          <span className="font-bold text-secondary-800 uppercase tracking-tighter">Keringanan:</span>{" "}
                                                          {pay.keringanan_reason}
                                                        </div>
                                                      )}
                                                      {pay.catatan_verifikasi && (
                                                        <div className={`text-[9px] p-1 rounded border ${ pay.status_pembayaran === "rejected" ? "bg-red-50/50 text-red-700 border-red-100" : "bg-slate-50 text-slate-600 border-slate-100" }`}>
                                                          <span className="font-bold uppercase tracking-tighter">Catatan:</span>{" "}
                                                          {pay.catatan_verifikasi}
                                                        </div>
                                                      )}
                                                      {!pay.keringanan_reason && !pay.catatan_verifikasi && (
                                                        <span className="text-slate-400 italic">-</span>
                                                      )}
                                                    </td>
                                                  </tr>
                                                ))}
                                            </tbody>
                                          </table>
                                        </div>
                                      );
                                    })()}
                                  </div>
                                </div>
                              </td>
                            </tr>
                          )}
                        </React.Fragment>
                      );
                    })
                    ) : (
                      <tr>
                        <td
                          colSpan={8}
                          className="px-6 py-10 text-center text-slate-400"
                        >
                          Tidak ada data ditemukan
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {activeTab === "tunggakan-up" && (
        <div className="space-y-5">
          <div className="bg-amber-50 border border-amber-200 rounded-3xl px-5 py-3 text-sm text-amber-900 font-medium flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            Daftar santri <strong>diterima</strong> yang belum membayar{" "}
            <strong>50% Uang Pangkal</strong>. Deadline dihitung 7 hari setelah
            pengumuman terbit.
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <div className="bg-white rounded-3xl p-4 border border-slate-100 shadow-2xl">
              <p className="text-xs text-slate-500 font-medium mb-1">
                Total Tunggakan
              </p>
              <p className="text-2xl font-black text-slate-800">
                {tunggakanUPSorted.length}
              </p>
            </div>
            <div className="bg-red-50 rounded-3xl p-4 border border-red-100 shadow-2xl">
              <p className="text-xs text-red-700 font-medium mb-1">
                Terlambat
              </p>
              <p className="text-2xl font-black text-red-700">
                {
                  tunggakanUPSorted.filter(
                    (i) => i.status_deadline_up_50 === "TERLAMBAT",
                  ).length
                }
              </p>
            </div>
            <div className="bg-emerald-50 rounded-3xl p-4 border border-emerald-100 shadow-2xl">
              <p className="text-xs text-emerald-700 font-medium mb-1">
                Sudah 50%
              </p>
              <p className="text-2xl font-black text-emerald-700">
                {
                  daftarUlangData.filter(
                    (i) => i.is_diterima && i.status_up_50 === "LUNAS",
                  ).length
                }
              </p>
            </div>
            <div className="bg-secondary-50 rounded-3xl p-4 border border-secondary-100 shadow-2xl">
              <p className="text-xs text-secondary-700 font-medium mb-1">
                Total Sisa UP 50%
              </p>
              <p className="text-2xl font-black text-secondary-800">
                {formatCurrency(
                  tunggakanUPSorted.reduce(
                    (sum, i) => sum + i.sisa_up_50,
                    0,
                  ),
                )}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2 justify-end">
            <button
              onClick={() => handleExportTunggakanUP("excel")}
              className="bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2 rounded-2xl flex items-center gap-2 font-bold shadow-2xl transition-colors"
            >
              <Download className="w-4 h-4" /> Export Excel
            </button>
            <button
              onClick={() => handleExportTunggakanUP("pdf")}
              className="bg-rose-600 hover:bg-rose-700 text-white px-4 py-2 rounded-2xl flex items-center gap-2 font-bold shadow-2xl transition-colors"
            >
              <Download className="w-4 h-4" /> Export PDF
            </button>
          </div>

          <div className="bg-white p-4 rounded-3xl shadow-2xl border border-slate-100">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 w-5 h-5" />
              <input
                type="text"
                placeholder="Cari nama santri atau nomor pendaftaran..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full pl-10 pr-4 py-2 border border-slate-200 rounded-2xl focus:ring-2 focus:ring-primary-600"
              />
            </div>
          </div>

          <div className="bg-white rounded-3xl shadow-2xl border border-slate-100 overflow-hidden">
            {loadingDaftarUlang ? (
              <div className="flex justify-center py-12">
                <Loader2 className="animate-spin w-6 h-6 text-slate-400" />
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="bg-slate-50 text-slate-500 font-bold border-b border-slate-200">
                    <tr>
                      <th className="px-5 py-3 w-12">No</th>
                      <th className="px-5 py-3">Nama Santri</th>
                      <th className="px-5 py-3">Jenjang</th>
                      <th className="px-5 py-3">Target UP 50%</th>
                      <th className="px-5 py-3">Sudah Bayar</th>
                      <th className="px-5 py-3">Sisa 50%</th>
                      <th className="px-5 py-3">Deadline</th>
                      <th className="px-5 py-3">Terlambat</th>
                      <th className="px-5 py-3">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {tunggakanUPSorted.length > 0 ? (
                      tunggakanUPSorted.map((row, index) => {
                        const badgeClass =
                          row.status_deadline_up_50 === "TERLAMBAT"
                            ? "bg-red-50 text-red-700 border-red-100"
                            : row.status_deadline_up_50 === "SEGERA"
                              ? "bg-amber-50 text-amber-700 border-amber-100"
                              : "bg-emerald-50 text-emerald-700 border-emerald-100";
                        return (
                          <tr key={row.id} className="hover:bg-slate-50">
                            <td className="px-5 py-3 text-slate-400">
                              {index + 1}
                            </td>
                            <td className="px-5 py-3">
                              <div className="font-medium text-slate-900">
                                {row.nama}
                              </div>
                              <div className="text-xs text-slate-400">
                                {row.nomor_pendaftaran}
                              </div>
                            </td>
                            <td className="px-5 py-3">{row.jenjang || "-"}</td>
                            <td className="px-5 py-3 font-mono">
                              {formatCurrency(row.target_up_50)}
                            </td>
                            <td className="px-5 py-3 font-mono">
                              {formatCurrency(row.total_bayar_up)}
                            </td>
                            <td className="px-5 py-3 font-mono font-bold text-red-600">
                              {formatCurrency(row.sisa_up_50)}
                            </td>
                            <td className="px-5 py-3 text-slate-600">
                              {new Date(row.deadline_up_50).toLocaleDateString(
                                "id-ID",
                              )}
                            </td>
                            <td className="px-5 py-3">
                              {row.hari_terlambat_up_50 > 0
                                ? `${row.hari_terlambat_up_50} hari`
                                : "-"}
                            </td>
                            <td className="px-5 py-3">
                              <span
                                className={`px-2 py-1 rounded-md text-xs font-bold border ${badgeClass}`}
                              >
                                {row.status_deadline_up_50.replace(/_/g, " ")}
                              </span>
                            </td>
                          </tr>
                        );
                      })
                    ) : (
                      <tr>
                        <td
                          colSpan={9}
                          className="px-6 py-10 text-center text-slate-400"
                        >
                          Tidak ada tunggakan UP 50%.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

