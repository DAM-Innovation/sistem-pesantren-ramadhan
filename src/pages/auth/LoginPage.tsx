import React, { useState } from 'react';
import { Eye, EyeOff, Lock, Mail, Moon, ShieldCheck, Sparkles } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { isSupabaseConfigured, supabase } from '../../integrations/supabase/client';
import { AppRole, School } from '../../types/database';

interface LoginPageProps {
  school: School;
}

export const LoginPage: React.FC<LoginPageProps> = ({ school }) => {
  const { signInLive, signInSandbox } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState<{ type: 'error' | 'success'; text: string } | null>(null);
  const [forgotMode, setForgotMode] = useState(false);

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

      <div className="w-full max-w-md bg-[#FFFFFF] rounded-2xl shadow-2xl border-2 border-[#D6A747]/60 overflow-hidden relative z-10">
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
          <p className="text-xs text-white/80 mt-1">{school.name}</p>
        </div>

        <div className="p-6">
          <div className="flex items-center justify-between mb-4">
            <span className="text-sm font-semibold text-[#142B45]">
              {forgotMode ? 'Pemulihan Kata Sandi' : 'Masuk ke Portal Kegiatan'}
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
              className={`mb-4 p-3 rounded-lg text-xs border ${
                message.type === 'error'
                  ? 'bg-red-50 text-red-700 border-red-200'
                  : 'bg-emerald-50 text-[#087B55] border-emerald-200'
              }`}
            >
              {message.text}
            </div>
          )}

          {!forgotMode ? (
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
                      setForgotMode(true);
                      setMessage(null);
                    }}
                    className="text-xs text-[#087B55] hover:underline"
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
          ) : (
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
                  setForgotMode(false);
                  setMessage(null);
                }}
                className="w-full text-xs text-slate-600 hover:underline"
              >
                Kembali ke halaman masuk
              </button>
            </form>
          )}

          {/* Panel Pengujian Terisolasi (Sandbox QA) */}
          <div className="mt-6 pt-4 border-t border-dashed border-slate-200">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#142B45] mb-2">
              <Sparkles className="w-3.5 h-3.5 text-[#D6A747]" />
              <span>Uji Simulasi Peran (Terisolasi dari Data Produksi)</span>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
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
