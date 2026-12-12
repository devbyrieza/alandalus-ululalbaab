"use client";

import { useState, useEffect } from "react";
import { Video, AlertCircle, ExternalLink, 
  Users,
  Plus,
  Search,
  Edit,
  Trash2,
  Loader2,
  XCircle,
  ShieldAlert,
  Mail,
  SearchX,
  Key,
  Eye,
  EyeOff,
  Sparkles } from "lucide-react";
import Swal from "sweetalert2";
import { ActionDropdown } from "@/components/ui/ActionDropdown";
import { ROLE_LABELS, UserRole } from "@/lib/access-control";
import { generateProfessionalUsername, validateUsernameFormat } from "@/lib/utils/username";
import { isPutriInstitution } from "@/lib/utils/jenjang";

interface AdminUser {
  id: string;
  email: string;
  username?: string;
  full_name: string;
  role: string;
  secondary_roles?: string[];
  phone?: string;
  jenis_kelamin?: string;
  google_meet_link?: string;
  created_at: string;
}

const ROLE_OPTIONS = [
  { value: "admin_super", label: "Admin Super" },
  { value: "admin_berkas", label: "Admin Berkas" },
  { value: "admin_keuangan", label: "Admin Keuangan" },
  { value: "penguji", label: "Penguji Tes Al-Qur'an" },
  { value: "pewawancara_calsan", label: "Pewawancara Calon Santri" },
  { value: "pewawancara_cawalsan", label: "Pewawancara Calon Orang Tua/Wali" },
  { value: "penguji_bahasa_arab", label: "Penguji Tes Lisan Bahasa Arab" },
];

export default function UserManagementPage() {
  const isPutri = isPutriInstitution();
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [isModalOpen, setIsModalOpen] = useState(false);
  useEffect(() => {
    if (isModalOpen) {
      document.body.style.overflow = "hidden";
    } else {
      document.body.style.overflow = "unset";
    }
    return () => {
      document.body.style.overflow = "unset";
    };
  }, [isModalOpen]);
  const [isEditing, setIsEditing] = useState(false);
  const [message, setMessage] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const [showPassword, setShowPassword] = useState(false);

  const generateMagicLink = async (user: AdminUser) => {
    try {
      const response = await fetch(`/api/admin/users/magic-link`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ user_id: user.id }) });
      const data = await response.json();
      if (response.ok) {
        Swal.fire({
          title: "Magic Link Akses Cepat",
          html: `
            <div class="text-left font-sans">
              <p class="text-sm text-stone-500 mb-6 leading-relaxed">
                Bagikan link ini ke penguji/admin terkait untuk login tanpa password. <strong>PIN verifikasi (4 digit terakhir nomor WhatsApp)</strong> wajib dimasukkan saat link diakses.
              </p>
              
              <div class="mb-4">
                <label class="block text-[10px] font-black uppercase text-primary-600 mb-1.5 tracking-wider">
                  Link Singkat (Akses Cepat)
                </label>
                <input type="text" value="${data.shortLink}" class="w-full p-3 border-2 border-primary-100 rounded-lg bg-stone-50 font-bold focus:outline-none focus:border-primary-500 text-sm" readonly onclick="this.select()" />
              </div>

              <div>
                <label class="block text-[10px] font-black uppercase text-stone-400 mb-1.5 tracking-wider">
                  Link Lengkap (Alternatif)
                </label>
                <input type="text" value="${data.link}" class="w-full p-3 border border-stone-200 rounded-lg bg-stone-50 focus:outline-none text-xs text-stone-400" readonly onclick="this.select()" />
              </div>
            </div>
          `,
          icon: "success",
          confirmButtonText: "Tutup",
          confirmButtonColor: "#1e3a8a" });
      } else {
        Swal.fire("Gagal!", data.error || "Gagal membuat magic link", "error");
      }
    } catch (e: any) {
      Swal.fire("Error", e.message, "error");
    }
  };

  const [usernameTouched, setUsernameTouched] = useState(false);

  const [formData, setFormData] = useState({
    id: "",
    email: "",
    username: "",
    password: "",
    full_name: "",
    role: "admin_berkas",
    secondary_roles: [] as string[],
    phone: "",
    jenis_kelamin: isPutri ? "P" : "L",
    google_meet_link: "" });

  const fetchUsers = async () => {
    try {
      setLoading(true);
      const response = await fetch("/api/admin/users");
      if (response.ok) {
        const result = await response.json();
        setUsers(result.data || []);
      }
    } catch (error) {
      console.error(error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchUsers();
  }, []);

  const resetForm = () => {
    setFormData({
      id: "",
      email: "",
      username: "",
      password: "",
      full_name: "",
      role: "admin_berkas",
      secondary_roles: [],
      phone: "",
      jenis_kelamin: isPutri ? "P" : "L",
      google_meet_link: ""
    });
    setIsEditing(false);
    setUsernameTouched(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    // Validasi format username profesional (jika diisi)
    const usernameCheck = validateUsernameFormat(formData.username);
    if (!usernameCheck.isValid) {
      Swal.fire({
        title: "Format Username Tidak Valid",
        text: usernameCheck.error || "Gunakan huruf kecil, angka, titik, atau underscore (4-30 karakter).",
        icon: "warning",
        confirmButtonColor: "#e11d48" });
      return;
    }

    // Client-side validation: enforce phone number & Google Meet link for examiners and interviewers (primary or secondary)
    const isExaminerOrInterviewer = 
      (formData.role || "").includes("penguji") || 
      (formData.role || "").includes("pewawancara") ||
      formData.secondary_roles.some(role => role.includes("penguji") || role.includes("pewawancara"));

    if (isExaminerOrInterviewer && (!formData.phone || formData.phone === "-" || formData.phone.trim().length < 6)) {
      Swal.fire({
        title: "Nomor WhatsApp Wajib!",
        text: "Penguji / Pewawancara wajib memiliki nomor WhatsApp aktif untuk verifikasi PIN 4 digit terakhir.",
        icon: "error",
        confirmButtonColor: "#e11d48" });
      return;
    }

    const cleanMeet = (formData.google_meet_link || "").trim();
    if (isExaminerOrInterviewer && (!cleanMeet || cleanMeet === "-")) {
      Swal.fire({
        title: "Link Google Meet Wajib!",
        text: "Pengguna dengan peran Penguji / Pewawancara (baik role utama atau role tambahan) wajib memiliki Link Google Meet aktif. Akun pengguna tidak bisa dibuat tanpa Link Google Meet.",
        icon: "warning",
        confirmButtonColor: "#e11d48" });
      return;
    }

    if (isExaminerOrInterviewer && (!cleanMeet.startsWith("http://") && !cleanMeet.startsWith("https://") && !cleanMeet.includes("meet.google.com"))) {
      Swal.fire({
        title: "Format Link Tidak Valid!",
        text: "Harap masukkan tautan Google Meet yang benar (contoh: https://meet.google.com/xxx-yyyy-zzz).",
        icon: "warning",
        confirmButtonColor: "#e11d48" });
      return;
    }

    const finalRole = formData.role === "penguji_hafalan" ? "penguji" : formData.role;
    let finalSecRoles = (formData.secondary_roles || []).map((r) => r === "penguji_hafalan" ? "penguji" : r).filter((r) => r !== finalRole);
    finalSecRoles = [...new Set(finalSecRoles)];
    const submitData = { ...formData, username: usernameCheck.normalized, role: finalRole, secondary_roles: finalSecRoles, jenis_kelamin: formData.jenis_kelamin || (isPutri ? "P" : "L") };

    try {
      const method = isEditing ? "PUT" : "POST";
      const response = await fetch("/api/admin/users", {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(submitData) });
      if (response.ok) {
        Swal.fire({
          icon: "success",
          title: "Berhasil",
          text: "Data user berhasil disimpan",
          confirmButtonColor: "#1e3a8a" });
        setIsModalOpen(false);
        fetchUsers();
      } else {
        let errorText = "Gagal menyimpan data user.";
        try {
          const res = await response.json();
          errorText = res.error || errorText;
        } catch (e) {
          if (response.status === 502 || response.status === 503) {
            errorText = "Sistem sedang diperbarui/restart. Silakan coba beberapa saat lagi.";
          }
        }
        Swal.fire({
          icon: "error",
          title: "Gagal Menyimpan",
          text: errorText,
          confirmButtonColor: "#e11d48" });
      }
    } catch (err: any) {
      Swal.fire(
        "Error",
        "Sistem sedang sibuk atau offline. Coba lagi nanti.",
        "error",
      );
    }
  };

  const handleDelete = async (id: string, name: string) => {
    Swal.fire({
      title: "Hapus Akses?",
      text: `Akses untuk ${name} akan dihapus secara permanen.`,
      icon: "warning",
      showCancelButton: true,
      confirmButtonColor: "#e11d48",
      cancelButtonColor: "#94a3b8",
      confirmButtonText: "Ya, Hapus!",
      cancelButtonText: "Batal" }).then(async (result) => {
      if (result.isConfirmed) {
        try {
          const response = await fetch(`/api/admin/users?id=${id}`, {
            method: "DELETE" });
          if (response.ok) {
            Swal.fire(
              "Terhapus!",
              "Sistem akses user berhasil dicabut.",
              "success",
            );
            fetchUsers();
          } else {
            const res = await response.json();
            Swal.fire("Gagal!", res.error || "Gagal menghapus user", "error");
          }
        } catch (e: any) {
          Swal.fire("Error", e.message, "error");
        }
      }
    });
  };

  const filteredUsers = users.filter(
    (u) =>
      (u.full_name?.toLowerCase() || "").includes(search.toLowerCase()) ||
      (u.email?.toLowerCase() || "").includes(search.toLowerCase()),
  );

  const isSelectedRoleExaminer = 
    (formData.role || "").includes("penguji") || 
    (formData.role || "").includes("pewawancara") ||
    formData.secondary_roles.some(r => r.includes("penguji") || r.includes("pewawancara"));

  if (loading && users.length === 0)
    return (
      <div className="p-20 text-center">
        <Loader2 className="w-10 h-10 animate-spin mx-auto text-primary-600" />
      </div>
    );

  return (
    <div className="space-y-10 pb-16 animate-in fade-in duration-700">
      {/* Admin Banner */}
      <div className="relative overflow-hidden rounded-4xl bg-linear-to-br from-primary-700 to-primary-900 text-white p-6 md:p-10 shadow-2xl app-card border border-primary-600">
        <div className="absolute top-0 right-0 w-96 h-96 bg-secondary-400/10 rounded-full blur-3xl pointer-events-none" />
        <div className="relative z-10 flex flex-col md:flex-row items-center justify-between gap-10">
          <div className="flex items-center gap-6">
            <div className="w-20 h-20 rounded-3xl bg-white/10 flex items-center justify-center border border-white/20 text-secondary-300">
              <ShieldAlert className="w-10 h-10" />
            </div>
            <div>
              <span className="bg-white/10 px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-widest border border-white/10">
                Panel Kontrol
              </span>
              <h1 className="text-3xl md:text-2xl sm:text-3xl lg:text-5xl font-black font-display tracking-tight mt-2 italic text-white">
                Manajemen Admin
              </h1>
            </div>
          </div>
          <button
            onClick={() => {
              resetForm();
              setIsModalOpen(true);
            }}
            className="bg-secondary-400 hover:bg-secondary-300 text-primary-950 px-6 md:px-10 py-5 rounded-3xl font-black uppercase text-xs shadow-md hover:shadow-lg transition-all flex items-center justify-center gap-2 hover:scale-105 active:scale-95"
          >
            <Plus className="w-6 h-6" /> Tambah Pengguna
          </button>
        </div>
      </div>

      {/* User List Dashboard */}
      <div className="bg-white rounded-4xl border border-secondary-100 shadow-xl overflow-hidden app-card">
        <div className="p-5 md:p-8 border-b border-stone-50 flex flex-col md:flex-row justify-between items-center gap-6 bg-secondary-50/10">
          <div className="relative w-full md:w-[28rem]">
            <Search className="absolute left-6 top-1/2 -translate-y-1/2 w-5 h-5 text-stone-300" />
            <input
              type="text"
              placeholder="Cari pengguna sistem..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-16 pr-8 py-5 bg-white border-2 border-secondary-100 rounded-[2.5rem] focus:outline-none focus:border-primary-500 font-bold shadow-sm placeholder:text-stone-300"
            />
          </div>
          <p className="text-[10px] font-black uppercase tracking-widest text-stone-500 bg-stone-100 px-4 py-2 rounded-full whitespace-nowrap inline-block shrink-0">
            Total: {users.length} Data Pengguna
          </p>
        </div>

        <div className="overflow-x-auto custom-scrollbar">
          <table className="w-full min-w-[650px] text-left max-w-full">
            <thead className="bg-stone-50/50 text-[10px] font-black uppercase tracking-widest text-stone-500 border-b border-stone-50">
              <tr>
                <th className="p-5 md:p-8">Identitas Akun</th>
                <th className="p-5 md:p-8 text-center">Akses Sistem</th>
                <th className="p-5 md:p-8 text-right">Manajemen</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-50">
              {filteredUsers.length === 0 ? (
                <tr>
                  <td colSpan={3} className="p-20 text-center opacity-30">
                    <SearchX className="w-16 h-16 mx-auto mb-6" />
                    <p className="font-bold text-xl">User tidak terdaftar</p>
                  </td>
                </tr>
              ) : (
                filteredUsers.map((user) => (
                  <tr
                    key={user.id}
                    className="hover:bg-secondary-50/30 transition-colors group"
                  >
                    <td className="p-5 md:p-8">
                      <div className="flex items-center gap-5">
                        <div className="w-12 h-12 rounded-2xl bg-primary-100 flex items-center justify-center text-primary-700 font-black text-xs border-2 border-white shadow-sm whitespace-nowrap shrink-0">
                          {user.full_name.charAt(0)}
                        </div>
                        <div>
                          <div className="flex items-center gap-2 mb-1">
                            <p className="font-black text-ink-950 text-base leading-tight">
                              {user.full_name}
                            </p>
                            <span className={`px-2.5 py-0.5 text-[10px] font-black rounded-full uppercase tracking-wider ${user.jenis_kelamin === "P" ? "bg-rose-50 text-rose-700 border border-rose-200" : "bg-sky-50 text-sky-700 border border-sky-200"}`}>
                              {user.jenis_kelamin === "P" ? "Ustadzah" : "Ustadz"}
                            </span>
                          </div>
                          <div className="flex items-center gap-2 text-xs text-ink-400 font-bold">
                            <Mail className="w-3" /> {user.email}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="p-5 md:p-8 text-center">
                      <div className="flex flex-wrap justify-center gap-2">
                        <span className="px-4 py-1.5 bg-primary-50 text-primary-700 text-[10px] font-black rounded-3xl border border-primary-100 uppercase tracking-widest">
                          {ROLE_LABELS[(user.role === "penguji_hafalan" ? "penguji" : user.role) as UserRole] ||
                            user.role.replace("_", " ")}
                        </span>
                        {user.secondary_roles &&
                          user.secondary_roles
                            .map((r) => r === "penguji_hafalan" ? "penguji" : r)
                            .filter((r) => r !== (user.role === "penguji_hafalan" ? "penguji" : user.role))
                            .filter((r, idx, arr) => arr.indexOf(r) === idx)
                            .map((r, i) => (
                              <span
                                key={i}
                                className="px-4 py-1.5 bg-stone-100 text-stone-600 text-[10px] font-black rounded-3xl border border-stone-200 uppercase tracking-widest whitespace-nowrap inline-block shrink-0"
                              >
                                {ROLE_LABELS[r as UserRole] ||
                                  r.replace("_", " ")}
                              </span>
                            ))}
                      </div>
                    </td>
                    <td className="p-5 md:p-8 text-right">
                      <div className="flex justify-end gap-3 transition-all duration-300">
                        <ActionDropdown 
                          items={[
                            {
                              label: "Buat Magic Link Login",
                              icon: <Key className="w-4 h-4" />,
                              onClick: () => generateMagicLink(user) },
                            {
                              label: "Edit User",
                              icon: <Edit className="w-4 h-4" />,
                              onClick: () => {
                                const primaryRole = user.role === "penguji_hafalan" ? "penguji" : user.role;
                                let secRoles = (user.secondary_roles || []).map(r => r === "penguji_hafalan" ? "penguji" : r);
                                secRoles = [...new Set(secRoles.filter(r => r !== primaryRole))];
                                setFormData({
                                  id: user.id,
                                  email: user.email,
                                  username: user.username || "",
                                  password: "",
                                  full_name: user.full_name,
                                  role: primaryRole,
                                  secondary_roles: secRoles,
                                  phone: user.phone || "",
                                  jenis_kelamin: user.jenis_kelamin || (isPutri ? "P" : "L"),
                                  google_meet_link: user.google_meet_link || ""
                                });
                                setIsEditing(true);
                                setUsernameTouched(true);
                                setIsModalOpen(true);
                              } },
                            {
                              label: "Hapus Akses",
                              icon: <Trash2 className="w-4 h-4" />,
                              onClick: () => handleDelete(user.id, user.full_name),
                              variant: "danger"
                            }
                          ]} 
                        />
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {isModalOpen && (
        <div
          onWheel={(e) => e.stopPropagation()}
          className="fixed inset-0 z-50 flex items-start md:items-center pt-10 md:pt-0 pb-20 md:pb-0 justify-center p-6 bg-primary-950/40 animate-in fade-in duration-300 overflow-y-auto overflow-x-hidden overscroll-contain custom-scrollbar backdrop-blur-md"
        >
          <div className="bg-white rounded-[3rem] shadow-2xl w-full max-w-3xl flex flex-col max-h-[90vh] animate-in zoom-in duration-300 border border-white/20">
            <div className="p-6 md:p-12 border-b flex justify-between items-center bg-stone-50/50 shrink-0">
              <div>
                <h3 className="text-3xl font-black text-ink-950 font-display italic tracking-tight uppercase leading-none mb-1">
                  {isEditing ? "Konfigurasi" : "Inisialisasi"} Akun
                </h3>
                <p className="text-ink-400 font-bold text-sm tracking-wide">
                  Pengaturan aksesibilitas user dashboard.
                </p>
              </div>
              <button
                onClick={() => setIsModalOpen(false)}
                className="text-stone-300 hover:text-rose-600 transition-colors p-2 bg-stone-100 rounded-full hover:bg-rose-50 whitespace-nowrap inline-block shrink-0"
              >
                <XCircle className="w-10 h-10" />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="p-6 md:p-12 space-y-8 overflow-y-auto custom-scrollbar overscroll-contain">
              <div className="grid grid-cols-1 md:grid-cols-1 sm:grid-cols-2 gap-5 md:gap-8">
                <div className="col-span-1 md:col-span-2 grid grid-cols-1 md:grid-cols-3 gap-5">
                  <div className="md:col-span-2">
                    <label className="block text-[10px] font-black uppercase text-stone-500 mb-3 tracking-widest">
                      Nama Lengkap Personal
                    </label>
                    <input
                      required
                      type="text"
                      value={formData.full_name}
                      onChange={(e) => {
                        const newName = e.target.value;
                        if (!isEditing && !usernameTouched) {
                          setFormData({
                            ...formData,
                            full_name: newName,
                            username: generateProfessionalUsername(newName),
                          });
                        } else {
                          setFormData({ ...formData, full_name: newName });
                        }
                      }}
                      placeholder="Nama lengkap beserta gelar"
                      className="w-full px-4 md:px-5 py-4 bg-stone-100/50 border-2 border-transparent focus:border-primary-600 focus:bg-white focus:outline-none font-bold rounded-2xl transition-all whitespace-nowrap inline-block shrink-0"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-black uppercase text-stone-500 mb-3 tracking-widest flex items-center justify-between">
                      <span>Gender / Panggilan</span>
                      <span className="text-primary-600 font-bold normal-case text-[11px]">
                        {formData.jenis_kelamin === "P" ? "Ustadzah" : "Ustadz"}
                      </span>
                    </label>
                    <select
                      value={formData.jenis_kelamin || (isPutri ? "P" : "L")}
                      onChange={(e) =>
                        setFormData({ ...formData, jenis_kelamin: e.target.value })
                      }
                      className="w-full px-4 md:px-5 py-4 bg-stone-100/50 border-2 border-transparent focus:border-primary-600 focus:bg-white focus:outline-none font-bold rounded-2xl transition-all cursor-pointer text-sm"
                    >
                      <option value="L">Laki-laki (Ustadz)</option>
                      {(isPutri || formData.jenis_kelamin === "P") && (
                        <option value="P">Perempuan (Ustadzah)</option>
                      )}
                    </select>
                  </div>
                </div>
                <div className="col-span-1 md:col-span-2">
                  <label className="block text-[10px] font-black uppercase text-stone-500 mb-3 tracking-widest">
                    Email (Digunakan Untuk Login)
                  </label>
                  <input
                    required
                    type="email"
                    value={formData.email}
                    onChange={(e) =>
                      setFormData({ ...formData, email: e.target.value })
                    }
                    className="w-full px-4 md:px-5 py-4 bg-stone-100/50 border-2 border-transparent focus:border-primary-600 focus:bg-white focus:outline-none font-bold rounded-3xl transition-all whitespace-nowrap inline-block shrink-0"
                  />
                </div>
                <div className="col-span-1 md:col-span-2">
                  {(() => {
                    const suggested = generateProfessionalUsername(formData.full_name);
                    const validation = validateUsernameFormat(formData.username);
                    return (
                      <>
                        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                          <label className="block text-[10px] font-black uppercase text-stone-500 tracking-widest">
                            Username Khusus (Opsional, Bisa Untuk Login)
                          </label>
                          {suggested && suggested !== formData.username.trim().toLowerCase() && (
                            <button
                              type="button"
                              onClick={() => {
                                setUsernameTouched(true);
                                setFormData({ ...formData, username: suggested });
                              }}
                              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-primary-50 hover:bg-primary-100 text-primary-700 text-[10px] font-black tracking-wide transition-colors cursor-pointer"
                            >
                              <Sparkles className="w-3 h-3" />
                              Saran Format: {suggested}
                            </button>
                          )}
                        </div>
                        <input
                          type="text"
                          value={formData.username}
                          onChange={(e) => {
                            setUsernameTouched(true);
                            setFormData({
                              ...formData,
                              username: e.target.value.toLowerCase().replace(/\s+/g, "."),
                            });
                          }}
                          placeholder="Contoh: imron.abdillah"
                          className={`w-full px-4 md:px-5 py-4 bg-stone-100/50 border-2 focus:bg-white focus:outline-none font-bold rounded-3xl transition-all ${
                            formData.username && !validation.isValid
                              ? "border-red-400 focus:border-red-500 text-red-700"
                              : "border-transparent focus:border-primary-600"
                          }`}
                        />
                        {formData.username && !validation.isValid ? (
                          <p className="text-[11px] font-bold text-red-600 mt-2 ml-2">
                            {validation.error}
                          </p>
                        ) : (
                          <p className="text-[11px] text-stone-400 font-medium mt-2 ml-2">
                            Format profesional: <span className="font-bold text-stone-500">namadepan.namabelakang</span> (huruf kecil, angka, titik/underscore, 4–30 karakter, tanpa spasi).
                          </p>
                        )}
                      </>
                    );
                  })()}
                </div>
                <div>
                  <label className="block text-[10px] font-black uppercase text-stone-500 mb-3 tracking-widest">
                    Peran (Role)
                  </label>
                  <select
                    value={formData.role}
                    onChange={(e) =>
                      setFormData({ ...formData, role: e.target.value })
                    }
                    className="w-full px-4 md:px-5 py-4 bg-primary-50 border-2 border-primary-100 text-primary-900 rounded-2xl font-black text-xs uppercase tracking-widest cursor-pointer"
                  >
                    {ROLE_OPTIONS.map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] font-black uppercase text-stone-500 mb-3 tracking-widest">
                    Kata Sandi (Password)
                  </label>
                  <div className="relative group/pass">
                    <input
                      required={!isEditing}
                      type={showPassword ? "text" : "password"}
                      value={formData.password}
                      onChange={(e) =>
                        setFormData({ ...formData, password: e.target.value })
                      }
                      className="w-full px-4 md:px-5 py-4 bg-stone-100/50 border-2 border-transparent focus:border-primary-600 focus:bg-white focus:outline-none font-bold rounded-2xl transition-all pr-16 whitespace-nowrap inline-block shrink-0"
                      placeholder={
                        isEditing ? "(Abaikan jika sama)" : "••••••••"
                      }
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-4 top-1/2 -translate-y-1/2 p-2 text-stone-400 hover:text-primary-600 transition-colors z-10"
                    >
                      {showPassword ? (
                        <EyeOff className="w-5 h-5" />
                      ) : (
                        <Eye className="w-5 h-5" />
                      )}
                    </button>
                  </div>
                </div>
                <div className="col-span-1 md:col-span-2">
                  <label className="block text-[10px] font-black uppercase text-stone-500 mb-3 tracking-widest">
                    Nomor WhatsApp (untuk Magic Link)
                  </label>
                  <input
                    type="text"
                    placeholder="Contoh: 08123456789"
                    value={formData.phone}
                    onChange={(e) =>
                      setFormData({ ...formData, phone: e.target.value })
                    }
                    className="w-full px-4 md:px-5 py-4 bg-stone-100/50 border-2 border-transparent focus:border-primary-600 focus:bg-white focus:outline-none font-bold rounded-2xl transition-all whitespace-nowrap inline-block shrink-0"
                  />
                </div>
                <div className="col-span-1 md:col-span-2">
                  <label className="block text-[10px] font-black uppercase text-stone-500 mb-3 tracking-widest flex items-center justify-between">
                    <span className="flex items-center gap-1.5">
                      <Video className="w-3.5 h-3.5 text-primary-600" />
                      Link Google Meet (Wawancara Online)
                    </span>
                    {isSelectedRoleExaminer ? (
                      <span className="text-rose-600 font-black normal-case text-xs flex items-center gap-1 bg-rose-50 px-2.5 py-0.5 rounded-full border border-rose-200">
                        * WAJIB DIISI UNTUK PENGUJI / PEWAWANCARA
                      </span>
                    ) : (
                      <span className="text-stone-400 font-medium normal-case text-xs">
                        Opsional untuk staf non-penguji
                      </span>
                    )}
                  </label>
                  <div className="relative">
                    <input
                      type="url"
                      placeholder="Contoh: https://meet.google.com/abc-defg-hij"
                      value={formData.google_meet_link}
                      required={isSelectedRoleExaminer}
                      onChange={(e) =>
                        setFormData({ ...formData, google_meet_link: e.target.value })
                      }
                      className={`w-full px-4 md:px-5 py-4 border-2 font-bold rounded-xl transition-all font-mono text-sm whitespace-nowrap inline-block shrink-0 ${ isSelectedRoleExaminer && !formData.google_meet_link?.trim() ? "bg-rose-50/40 border-rose-300 focus:border-rose-600 focus:bg-white" : "bg-stone-100/50 border-transparent focus:border-primary-600 focus:bg-white focus:outline-none" }`}
                    />
                  </div>
                  <p className="text-[11px] text-stone-400 font-medium mt-1.5">
                    {isSelectedRoleExaminer ? (
                      <span className="text-rose-600 font-bold">
                        Akun penguji/pewawancara tidak dapat dibuat tanpa tautan Google Meet aktif.
                      </span>
                    ) : (
                      "Link Google Meet permanen penguji untuk sesi wawancara online santri/wali."
                    )}
                  </p>
                </div>
                <div className="col-span-1 md:col-span-2">
                  <label className="block text-[10px] font-black uppercase text-stone-500 mb-3 tracking-widest">
                    Secondary Roles (Multi-Role)
                  </label>
                  <div className="flex flex-wrap gap-3">
                    {ROLE_OPTIONS.map((o) => (
                      <label
                        key={o.value}
                        className={`flex items-center gap-2 px-4 py-2 rounded-3xl border cursor-pointer transition-all ${formData.secondary_roles.includes(o.value) ? "bg-primary-50 border-primary-200 text-primary-800" : "bg-stone-50 border-stone-200 text-stone-500 hover:bg-stone-100"} ${formData.role === o.value ? "opacity-50 cursor-not-allowed" : ""}`}
                      >
                        <input
                          type="checkbox"
                          className="w-4 h-4 rounded text-primary-600 focus:ring-primary-500 hidden"
                          checked={formData.secondary_roles.includes(o.value)}
                          onChange={(e) => {
                            if (e.target.checked) {
                              setFormData({
                                ...formData,
                                secondary_roles: [
                                  ...formData.secondary_roles,
                                  o.value,
                                ] });
                            } else {
                              setFormData({
                                ...formData,
                                secondary_roles:
                                  formData.secondary_roles.filter(
                                    (r) => r !== o.value,
                                  ) });
                            }
                          }}
                          disabled={formData.role === o.value}
                        />
                        <div
                          className={`w-4 h-4 rounded border flex flex-shrink-0 items-center justify-center ${formData.secondary_roles.includes(o.value) ? "bg-primary-600 border-primary-600 text-white" : "bg-white border-stone-300"}`}
                        >
                          {formData.secondary_roles.includes(o.value) && (
                            <svg
                              className="w-3 h-3"
                              fill="none"
                              viewBox="0 0 24 24"
                              stroke="currentColor"
                              strokeWidth={3}
                            >
                              <path
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                d="M5 13l4 4L19 7"
                              />
                            </svg>
                          )}
                        </div>
                        <span className="font-bold text-[11px]">{o.label}</span>
                      </label>
                    ))}
                  </div>
                </div>
              </div>

              <div className="pt-10">
                <button
                  type="submit"
                  className="w-full py-6 bg-primary-950 text-white font-black uppercase text-xs tracking-widest rounded-3xl shadow-md hover:bg-primary-800 hover:scale-[1.02] active:scale-95 transition-all"
                >
                  {isEditing ? "Simpan Perubahan" : "Tambah Pengguna Baru"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
