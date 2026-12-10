import React, { useState } from 'react';
import {
  ArrowLeft,
  Building2,
  CheckCircle2,
  Eye,
  EyeOff,
  Lock,
  Mail,
  Moon,
  Phone,
  ShieldCheck,
  Sparkles,
  User,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { isSupabaseConfigured, supabase } from '../../integrations/supabase/client';
import { AppRole, School } from '../../types/database';

interface LoginPageProps {
  school: School;
}

const JENJANG_OPTIONS = [
  'SD / MI',
  'SMP / MTs',
  'SMA / MA',
  'SMK / MAK',
  'Pondok Pesantren',
  'Lainnya',
];

export const LoginPage: React.FC<LoginPageProps> = ({ school }) => {
  const { signInLive, signInSandbox } = useAuth();
  const [mode, setMode] = useState<'login' | 'register' | 'forgot'>('login');

  // State login
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);

  // State pendaftaran mandiri sekolah
  const [regForm, setRegForm] = useState({
    schoolName: '',
    jenjang: 'SMK / MAK',
    npsn: '',
    principalName: '',
    adminName: '',
    adminEmail: '',
    whatsapp: '',
    address: '',
    regPassword: '',
    confirmPassword: '',
  });
  const [showRegPass, setShowRegPass] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState<{
    type: 'error' | 'success' | 'info';
    text: string;
  } | null>(null);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setMessage(null);
    setSubmitting(true);
    const { error } = await signInLive(email, password);
    if (error) {
      setMessage({ type: 'error', text: error });
    }
    setSubmitting(false);
  };

  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isSupabaseConfigured || !supabase) {
      setMessage({ type: 'error', text: 'Koneksi Supabase belum aktif.' });
      return;
    }
    setSubmitting(true);
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: window.location.origin,
    });
    if (error) {
      setMessage({ type: 'error', text: error.message });
    } else {
      setMessage({
        type: 'success',
        text: 'Tautan atur ulang kata sandi telah dikirim ke email Anda jika terdaftar.',
      });
    }
    setSubmitting(false);
  };

  const validatePasswordStrength = (pwd: string): string | null => {
    if (pwd.length < 8) return 'Kata sandi minimal 8 karakter.';
    if (!/[A-Z]/.test(pwd)) return 'Kata sandi harus mengandung minimal 1 huruf kapital.';
    if (!/[a-z]/.test(pwd)) return 'Kata sandi harus mengandung minimal 1 huruf kecil.';
    if (!/[0-9]/.test(pwd)) return 'Kata sandi harus mengandung minimal 1 angka.';
    return null;
  };

  const handleRegisterSchool = async (e: React.FormEvent) => {
    e.preventDefault();
    setMessage(null);

    const normalizedEmail = regForm.adminEmail.trim().toLowerCase();
    if (!regForm.schoolName.trim() || !regForm.adminName.trim() || !normalizedEmail) {
      setMessage({ type: 'error', text: 'Nama sekolah, nama Admin Sekolah, dan email wajib diisi.' });
      return;
    }

    if (regForm.regPassword !== regForm.confirmPassword) {
      setMessage({ type: 'error', text: 'Konfirmasi kata sandi tidak cocok.' });
      return;
    }

    const pwdError = validatePasswordStrength(regForm.regPassword);
    if (pwdError) {
      setMessage({ type: 'error', text: pwdError });
      return;
    }

    if (!isSupabaseConfigured || !supabase) {
      setMessage({
        type: 'error',
        text: 'Pendaftaran sekolah membutuhkan koneksi Supabase aktif.',
      });
      return;
    }

    setSubmitting(true);

    try {
      // Cek keunikan email sebelum membuat akun auth
      const { data: emailExists, error: checkErr } = await supabase.rpc(
        'check_registration_email_exists',
        { p_email: normalizedEmail }
      );

      if (checkErr) {
        setMessage({
          type: 'error',
          text: `Gagal memeriksa keunikan email: ${checkErr.message}`,
        });
        setSubmitting(false);
        return;
      }

      if (emailExists) {
        setMessage({
          type: 'error',
          text: 'Email Admin Sekolah sudah terdaftar. Gunakan email lain atau masuk ke akun yang sudah ada.',
        });
        setSubmitting(false);
        return;
      }

      // Registrasi user baru lewat Supabase Auth (otomatis kirim email konfirmasi jika diaktifkan di Supabase)
      const { data: signUpData, error: signUpError } = await supabase.auth.signUp({
        email: normalizedEmail,
        password: regForm.regPassword,
        options: {
          emailRedirectTo: window.location.origin,
          data: {
            full_name: regForm.adminName.trim(),
            role: 'school_admin',
          },
        },
      });

      if (signUpError || !signUpData.user) {
        setMessage({
          type: 'error',
          text: signUpError?.message || 'Gagal mendaftarkan akun Admin Sekolah.',
        });
        setSubmitting(false);
        return;
      }

      // Jika sesi langsung aktif (email confirmation off), provisi sekolah + admin + status FREE/TRIAL di backend RPC
      if (signUpData.session) {
        const { error: rpcError } = await supabase.rpc('register_new_school_account', {
          p_school_name: regForm.schoolName.trim(),
          p_jenjang: regForm.jenjang,
          p_npsn: regForm.npsn.trim() || null,
          p_principal_name: regForm.principalName.trim() || null,
          p_admin_name: regForm.adminName.trim(),
          p_admin_email: normalizedEmail,
          p_whatsapp: regForm.whatsapp.trim() || null,
          p_address: regForm.address.trim() || null,
        });

        if (rpcError) {
          setMessage({
            type: 'error',
            text: `Akun auth terbuat, namun provisi profil sekolah gagal: ${rpcError.message}`,
          });
          setSubmitting(false);
          return;
        }

        await signInLive(normalizedEmail, regForm.regPassword);
        setSubmitting(false);
        return;
      }

      // Jika verifikasi email aktif di Supabase Auth: catat log pendaftaran awal & arahkan verifikasi email
      await supabase.rpc('log_pending_school_registration', {
        p_school_name: regForm.schoolName.trim(),
        p_jenjang: regForm.jenjang,
        p_admin_email: normalizedEmail,
        p_whatsapp: regForm.whatsapp.trim() || null,
        p_npsn: regForm.npsn.trim() || null,
        p_principal_name: regForm.principalName.trim() || null,
        p_address: regForm.address.trim() || null,
        p_admin_name: regForm.adminName.trim(),
      });

      setMessage({
        type: 'success',
        text: `Pendaftaran untuk ${regForm.schoolName.trim()} berhasil diajukan! Silakan cek inbox/spam email ${normalizedEmail} untuk verifikasi akun sebelum masuk ke dashboard.`,
      });
      setMode('login');
      setEmail(normalizedEmail);
    } catch (err: any) {
      setMessage({
        type: 'error',
        text: err?.message || 'Terjadi kesalahan saat memproses pendaftaran sekolah.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const sandboxRoles: { role: AppRole; label: string }[] = [
    { role: 'super_admin', label: 'Super Admin' },
    { role: 'school_admin', label: 'Admin Sekolah' },
    { role: 'teacher', label: 'Guru Pembimbing' },
    { role: 'homeroom', label: 'Wali Kelas' },
    { role: 'student', label: 'Siswa' },
  ];

  return (
    <div className="min-h-screen bg-[#142B45] flex flex-col justify-center items-center p-4 relative overflow-hidden">
      {/* Ornamen Geometris Islami */}
      <div
        className="absolute inset-0 opacity-10 pointer-events-none"
        style={{
          backgroundImage:
            'radial-gradient(#D6A747 1.5px, transparent 1.5px), radial-gradient(#087B55 1.5px, #142B45 1.5px)',
          backgroundSize: '36px 36px',
          backgroundPosition: '0 0, 18px 18px',
        }}
      />

      <div
        className={`w-full ${
          mode === 'register' ? 'max-w-2xl' : 'max-w-md'
        } bg-[#FFFFFF] rounded-2xl shadow-2xl border-2 border-[#D6A747]/60 overflow-hidden relative z-10 transition-all`}
      >
        {/* Header Islami */}
        <div className="bg-gradient-to-br from-[#087B55] to-[#142B45] p-6 text-center text-white border-b-2 border-[#D6A747]">
          <div className="mx-auto w-16 h-16 rounded-2xl bg-white/10 border border-[#D6A747] flex items-center justify-center mb-3 overflow-hidden">
            {school.logo_url ? (
              <img src={school.logo_url} alt="Logo Sekolah" className="w-full h-full object-contain p-1" />
            ) : (
              <Moon className="w-8 h-8 text-[#D6A747]" />
            )}
          </div>
          <p className="font-arabic text-lg text-[#D6A747] tracking-wide">
            بِسْمِ اللَّهِ الرَّحْمَنِ الرَّحِيم
          </p>
          <h1 className="text-xl font-bold mt-1">SISTEM INFORMASI PESANTREN RAMADHAN</h1>
          <p className="text-xs text-white/80 mt-1">
            Platform SaaS Multi-Sekolah • DAM Innovation
          </p>
        </div>

        <div className="p-6">
          {/* Switcher Masuk / Daftar Sekolah */}
          {mode !== 'forgot' && (
            <div className="grid grid-cols-2 gap-2 bg-[#F8F5EC] p-1 rounded-xl border border-slate-200 mb-5">
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setMessage(null);
                }}
                className={`py-2 rounded-lg text-xs font-semibold transition cursor-pointer ${
                  mode === 'login'
                    ? 'bg-[#087B55] text-white shadow-sm'
                    : 'text-[#142B45] hover:bg-white/60'
                }`}
              >
                Masuk Akun
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('register');
                  setMessage(null);
                }}
                className={`py-2 rounded-lg text-xs font-semibold transition cursor-pointer ${
                  mode === 'register'
                    ? 'bg-[#087B55] text-white shadow-sm'
                    : 'text-[#142B45] hover:bg-white/60'
                }`}
              >
                Daftar Sekolah Baru
              </button>
            </div>
          )}

          <div className="flex items-center justify-between mb-4">
            <span className="text-sm font-semibold text-[#142B45]">
              {mode === 'login' && 'Masuk ke Portal Kegiatan'}
              {mode === 'register' && 'Pendaftaran Mandiri Sekolah Baru'}
              {mode === 'forgot' && 'Pemulihan Kata Sandi'}
            </span>
            <span
              className={`text-[11px] px-2.5 py-0.5 rounded-full font-medium ${
                isSupabaseConfigured
                  ? 'bg-emerald-100 text-[#087B55]'
                  : 'bg-amber-100 text-amber-800'
              }`}
            >
              {isSupabaseConfigured ? 'Supabase Terhubung' : 'Mode Lokal / Sandbox'}
            </span>
          </div>

          {message && (
            <div
              className={`mb-4 p-3 rounded-xl text-xs border flex items-start gap-2 ${
                message.type === 'error'
                  ? 'bg-red-50 text-red-700 border-red-200'
                  : 'bg-emerald-50 text-[#087B55] border-emerald-200'
              }`}
            >
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{message.text}</span>
            </div>
          )}

          {/* MODE 1: LOGIN */}
          {mode === 'login' && (
            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-[#142B45] mb-1">Email Akun</label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="nama@sekolah.sch.id"
                    className="w-full pl-9 pr-3 py-2.5 text-sm border border-slate-300 rounded-xl focus:outline-none focus:border-[#087B55]"
                  />
                </div>
              </div>

              <div>
                <div className="flex justify-between items-center mb-1">
                  <label className="text-xs font-semibold text-[#142B45]">Kata Sandi</label>
                  <button
                    type="button"
                    onClick={() => {
                      setMode('forgot');
                      setMessage(null);
                    }}
                    className="text-xs text-[#087B55] hover:underline cursor-pointer"
                  >
                    Lupa kata sandi?
                  </button>
                </div>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                  <input
                    type={showPass ? 'text' : 'password'}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Masukkan kata sandi"
                    className="w-full pl-9 pr-10 py-2.5 text-sm border border-slate-300 rounded-xl focus:outline-none focus:border-[#087B55]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPass(!showPass)}
                    className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-600"
                    aria-label="Tampilkan atau sembunyikan kata sandi"
                  >
                    {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2.5 rounded-xl bg-[#087B55] hover:bg-[#066344] text-white font-semibold text-sm transition disabled:opacity-60 flex items-center justify-center gap-2 cursor-pointer"
              >
                <ShieldCheck className="w-4 h-4" />
                {submitting ? 'Memverifikasi Akses...' : 'Masuk Aplikasi'}
              </button>
            </form>
          )}

          {/* MODE 2: PENDAFTARAN SEKOLAH MANDIRI */}
          {mode === 'register' && (
            <form onSubmit={handleRegisterSchool} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#142B45] mb-1">
                    Nama Sekolah *
                  </label>
                  <div className="relative">
                    <Building2 className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                    <input
                      type="text"
                      required
                      value={regForm.schoolName}
                      onChange={(e) => setRegForm({ ...regForm, schoolName: e.target.value })}
                      placeholder="Contoh: SMA Islam Al-Hikmah"
                      className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:border-[#087B55]"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#142B45] mb-1">
                    Jenjang Sekolah *
                  </label>
                  <select
                    value={regForm.jenjang}
                    onChange={(e) => setRegForm({ ...regForm, jenjang: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl bg-white focus:outline-none focus:border-[#087B55]"
                  >
                    {JENJANG_OPTIONS.map((j) => (
                      <option key={j} value={j}>
                        {j}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#142B45] mb-1">
                    NPSN (Opsional)
                  </label>
                  <input
                    type="text"
                    value={regForm.npsn}
                    onChange={(e) => setRegForm({ ...regForm, npsn: e.target.value })}
                    placeholder="8 digit NPSN"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:border-[#087B55]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#142B45] mb-1">
                    Nama Kepala Sekolah (Opsional)
                  </label>
                  <input
                    type="text"
                    value={regForm.principalName}
                    onChange={(e) => setRegForm({ ...regForm, principalName: e.target.value })}
                    placeholder="Nama kepala sekolah"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:border-[#087B55]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#142B45] mb-1">
                    Nama Admin Sekolah *
                  </label>
                  <div className="relative">
                    <User className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                    <input
                      type="text"
                      required
                      value={regForm.adminName}
                      onChange={(e) => setRegForm({ ...regForm, adminName: e.target.value })}
                      placeholder="Nama lengkap admin"
                      className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:border-[#087B55]"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#142B45] mb-1">
                    Email Admin Sekolah (Unik) *
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                    <input
                      type="email"
                      required
                      value={regForm.adminEmail}
                      onChange={(e) => setRegForm({ ...regForm, adminEmail: e.target.value })}
                      placeholder="admin@sekolah.sch.id"
                      className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:border-[#087B55]"
                    />
                  </div>
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-[#142B45] mb-1">
                    Nomor WhatsApp *
                  </label>
                  <div className="relative">
                    <Phone className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                    <input
                      type="tel"
                      required
                      value={regForm.whatsapp}
                      onChange={(e) => setRegForm({ ...regForm, whatsapp: e.target.value })}
                      placeholder="Contoh: 081234567890"
                      className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:border-[#087B55]"
                    />
                  </div>
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-[#142B45] mb-1">
                    Alamat Sekolah *
                  </label>
                  <input
                    type="text"
                    required
                    value={regForm.address}
                    onChange={(e) => setRegForm({ ...regForm, address: e.target.value })}
                    placeholder="Jalan, Kelurahan/Kecamatan, Kota/Kabupaten"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:border-[#087B55]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#142B45] mb-1">
                    Kata Sandi *
                  </label>
                  <div className="relative">
                    <input
                      type={showRegPass ? 'text' : 'password'}
                      required
                      value={regForm.regPassword}
                      onChange={(e) => setRegForm({ ...regForm, regPassword: e.target.value })}
                      placeholder="Min. 8 karakter, huruf besar, kecil & angka"
                      className="w-full px-3 pr-9 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:border-[#087B55]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowRegPass(!showRegPass)}
                      className="absolute right-2.5 top-2.5 text-slate-400"
                      aria-label="Lihat kata sandi"
                    >
                      {showRegPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#142B45] mb-1">
                    Konfirmasi Kata Sandi *
                  </label>
                  <input
                    type={showRegPass ? 'text' : 'password'}
                    required
                    value={regForm.confirmPassword}
                    onChange={(e) => setRegForm({ ...regForm, confirmPassword: e.target.value })}
                    placeholder="Ulangi kata sandi"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:border-[#087B55]"
                  />
                </div>
              </div>

              <p className="text-[11px] text-slate-500 bg-[#F8F5EC] p-3 rounded-xl border border-slate-200">
                Sekolah baru akan mendapat status awal <strong>FREE</strong> (atau sesuai kebijakan sistem) dan belum otomatis aktif sebagai paket berbayar sebelum memilih paket dan menyelesaikan pembayaran.
              </p>

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2.5 rounded-xl bg-[#087B55] hover:bg-[#066344] text-white font-semibold text-sm transition disabled:opacity-60 cursor-pointer"
              >
                {submitting ? 'Mendaftarkan Sekolah...' : 'Daftarkan Sekolah Sekarang'}
              </button>
            </form>
          )}

          {/* MODE 3: LUPA KATA SANDI */}
          {mode === 'forgot' && (
            <form onSubmit={handleForgotPassword} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-[#142B45] mb-1">
                  Email Terdaftar
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="nama@sekolah.sch.id"
                  className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-xl focus:outline-none focus:border-[#087B55]"
                />
              </div>
              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2.5 rounded-xl bg-[#087B55] text-white font-semibold text-sm cursor-pointer"
              >
                {submitting ? 'Mengirim...' : 'Kirim Tautan Reset Password'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setMessage(null);
                }}
                className="w-full text-xs text-slate-600 hover:underline inline-flex items-center justify-center gap-1 cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" /> Kembali ke halaman masuk
              </button>
            </form>
          )}

          {/* Panel Pengujian Terisolasi (Sandbox QA) */}
          <div className="mt-6 pt-4 border-t border-dashed border-slate-200">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#142B45] mb-2">
              <Sparkles className="w-3.5 h-3.5 text-[#D6A747]" />
              <span>Uji Simulasi Peran (Terisolasi dari Data Produksi)</span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
              {sandboxRoles.map((item) => (
                <button
                  key={item.role}
                  type="button"
                  onClick={() => signInSandbox(item.role)}
                  className="text-left px-2.5 py-1.5 rounded-lg text-xs border border-slate-200 bg-[#F8F5EC] hover:border-[#087B55] hover:text-[#087B55] transition cursor-pointer"
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
