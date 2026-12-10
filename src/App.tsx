import React, { useEffect, useState } from 'react';
import {
  Building2,
  CalendarRange,
  CheckCircle2,
  Lock,
  Plus,
  Scale,
  ShieldCheck,
  Sparkles,
  Users,
} from 'lucide-react';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { LoginPage } from './pages/auth/LoginPage';
import { AppLayout, NavTab } from './components/layout/AppLayout';
import { isSupabaseConfigured, supabase } from './integrations/supabase/client';
import {
  AuditLogItem,
  ProgramStatus,
  ProgramWeights,
  RamadanProgram,
  School,
} from './types/database';

const DEFAULT_SCHOOL: School = {
  id: 'default-school',
  name: 'Sekolah Islam Terpadu / SMK Negeri',
  npsn: '',
  address: '',
  city: 'Padang',
  province: 'Sumatera Barat',
  email: '',
  phone: '',
  website: '',
  principal_name: '',
  coordinator_name: '',
  logo_url: '',
  is_active: true,
};

const DEFAULT_WEIGHTS: ProgramWeights = {
  teacher_weight: 60,
  self_weight: 20,
  peer_weight: 20,
  aspect_religious: 20,
  aspect_worship: 20,
  aspect_personal: 20,
  aspect_social: 15,
  aspect_family_env: 15,
  aspect_reflection: 10,
  peer_evaluator_count: 3,
  predicate_excellent_min: 86,
  predicate_good_min: 76,
  predicate_fair_min: 60,
  is_locked: false,
};

const MainWorkspace: React.FC = () => {
  const { user, role, loading, isSandbox } = useAuth();
  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [school, setSchool] = useState<School>(DEFAULT_SCHOOL);
  const [programs, setPrograms] = useState<RamadanProgram[]>([]);
  const [weights, setWeights] = useState<ProgramWeights>(DEFAULT_WEIGHTS);
  const [auditLogs, setAuditLogs] = useState<AuditLogItem[]>([]);
  const [toast, setToast] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Form program baru
  const [newProgram, setNewProgram] = useState({
    name: '',
    theme: '',
    hijri_year: '1448 H',
    gregorian_year: 2027,
    start_date: '2027-02-15',
    end_date: '2027-03-05',
    status: 'draft' as ProgramStatus,
    description: '',
  });

  const notify = (type: 'success' | 'error', text: string) => {
    setToast({ type, text });
    setTimeout(() => setToast(null), 4500);
  };

  const appendLog = (action: string, entityType: string, details: string) => {
    const entry: AuditLogItem = {
      id: crypto.randomUUID(),
      actor_email: user?.email || 'system',
      actor_role: role || 'unknown',
      action,
      entity_type: entityType,
      details,
      created_at: new Date().toISOString(),
    };
    setAuditLogs((prev) => [entry, ...prev]);
  };

  // Sinkronisasi data dari Supabase saat mode live aktif
  useEffect(() => {
    if (!user || isSandbox || !isSupabaseConfigured || !supabase) return;

    const fetchInitialData = async () => {
      const { data: schoolList } = await supabase
        .from('schools')
        .select('*')
        .limit(1);

      if (schoolList && schoolList.length > 0) {
        const s = schoolList[0];
        setSchool(s);

        const { data: progList } = await supabase
          .from('ramadan_programs')
          .select('*')
          .eq('school_id', s.id)
          .order('gregorian_year', { ascending: false });

        if (progList) setPrograms(progList);
      }

      const { data: logs } = await supabase
        .from('audit_logs')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(30);

      if (logs) {
        setAuditLogs(
          logs.map((l: any) => ({
            id: l.id,
            actor_email: l.actor_id || 'pengguna',
            actor_role: l.actor_role || '-',
            action: l.action,
            entity_type: l.entity_type,
            details: JSON.stringify(l.new_data || {}),
            created_at: l.created_at,
          }))
        );
      }
    };

    fetchInitialData();
  }, [user, isSandbox]);

  // Proteksi halaman jika role tidak memiliki izin pada tab aktif
  useEffect(() => {
    if (!role) return;
    const adminOnlyTabs: NavTab[] = ['school', 'programs', 'weights', 'audit'];
    if (adminOnlyTabs.includes(activeTab) && !['super_admin', 'school_admin'].includes(role)) {
      setActiveTab('dashboard');
      notify('error', 'Akses ditolak: Anda tidak memiliki hak akses ke halaman tersebut.');
    }
  }, [role, activeTab]);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F8F5EC] text-[#142B45]">
        <p className="text-sm font-semibold animate-pulse">Memuat sesi Pesantren Ramadhan...</p>
      </div>
    );
  }

  if (!user || !role) {
    return <LoginPage school={school} />;
  }

  const handleSaveSchool = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!school.name.trim()) {
      notify('error', 'Nama sekolah wajib diisi.');
      return;
    }

    if (!isSandbox && isSupabaseConfigured && supabase) {
      if (school.id === 'default-school') {
        const { data, error } = await supabase
          .from('schools')
          .insert({
            name: school.name,
            npsn: school.npsn,
            address: school.address,
            city: school.city,
            province: school.province,
            email: school.email,
            phone: school.phone,
            website: school.website,
            principal_name: school.principal_name,
            coordinator_name: school.coordinator_name,
            logo_url: school.logo_url,
          })
          .select()
          .single();

        if (error) {
          notify('error', `Gagal menyimpan ke database: ${error.message}`);
          return;
        }
        if (data) setSchool(data);
      } else {
        const { error } = await supabase
          .from('schools')
          .update({
            name: school.name,
            npsn: school.npsn,
            address: school.address,
            city: school.city,
            province: school.province,
            email: school.email,
            phone: school.phone,
            website: school.website,
            principal_name: school.principal_name,
            coordinator_name: school.coordinator_name,
            logo_url: school.logo_url,
          })
          .eq('id', school.id);

        if (error) {
          notify('error', `Gagal memperbarui sekolah: ${error.message}`);
          return;
        }
      }
    }

    appendLog('UPDATE_SCHOOL', 'schools', `Memperbarui identitas ${school.name}`);
    notify('success', 'Identitas sekolah berhasil disimpan.');
  };

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      notify('error', 'Format logo harus PNG, JPG, atau WEBP.');
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      notify('error', 'Ukuran file logo maksimal 2 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setSchool((prev) => ({ ...prev, logo_url: reader.result as string }));
      notify('success', 'Pratinjau logo diperbarui. Klik Simpan Identitas untuk menyimpan.');
    };
    reader.readAsDataURL(file);
  };

  const handleCreateProgram = async (e: React.FormEvent) => {
    e.preventDefault();
    const duplicate = programs.some(
      (p) =>
        p.hijri_year.trim().toLowerCase() === newProgram.hijri_year.trim().toLowerCase() &&
        Number(p.gregorian_year) === Number(newProgram.gregorian_year)
    );
    if (duplicate) {
      notify(
        'error',
        `Program untuk periode ${newProgram.hijri_year} (${newProgram.gregorian_year}) sudah terdaftar pada sekolah ini.`
      );
      return;
    }

    const created: RamadanProgram = {
      id: crypto.randomUUID(),
      school_id: school.id,
      ...newProgram,
    };

    if (!isSandbox && isSupabaseConfigured && supabase && school.id !== 'default-school') {
      const { data, error } = await supabase
        .from('ramadan_programs')
        .insert({
          school_id: school.id,
          name: newProgram.name,
          theme: newProgram.theme,
          hijri_year: newProgram.hijri_year,
          gregorian_year: newProgram.gregorian_year,
          start_date: newProgram.start_date,
          end_date: newProgram.end_date,
          status: newProgram.status,
          description: newProgram.description,
        })
        .select()
        .single();

      if (error) {
        notify('error', `Gagal membuat program: ${error.message}`);
        return;
      }
      if (data) created.id = data.id;
    }

    setPrograms((prev) => [created, ...prev]);
    appendLog('CREATE_PROGRAM', 'ramadan_programs', `Menambah program ${created.name}`);
    setNewProgram({ ...newProgram, name: '', theme: '', description: '' });
    notify('success', 'Program Pesantren Ramadhan berhasil ditambahkan.');
  };

  const handleChangeProgramStatus = async (id: string, status: ProgramStatus) => {
    if (!isSandbox && isSupabaseConfigured && supabase) {
      const { error } = await supabase
        .from('ramadan_programs')
        .update({ status })
        .eq('id', id);
      if (error) {
        notify('error', error.message);
        return;
      }
    }
    setPrograms((prev) => prev.map((p) => (p.id === id ? { ...p, status } : p)));
    appendLog('CHANGE_PROGRAM_STATUS', 'ramadan_programs', `Status program ${id} -> ${status}`);
    notify('success', `Status program berhasil diubah menjadi ${status.toUpperCase()}.`);
  };

  const sourceTotal =
    Number(weights.teacher_weight) +
    Number(weights.self_weight) +
    Number(weights.peer_weight);

  const aspectTotal =
    Number(weights.aspect_religious) +
    Number(weights.aspect_worship) +
    Number(weights.aspect_personal) +
    Number(weights.aspect_social) +
    Number(weights.aspect_family_env) +
    Number(weights.aspect_reflection);

  const handleSaveWeights = (e: React.FormEvent) => {
    e.preventDefault();
    if (weights.is_locked) {
      notify('error', 'Konfigurasi bobot sudah dikunci sebagai snapshot penilaian.');
      return;
    }
    if (sourceTotal !== 100 || aspectTotal !== 100) {
      notify(
        'error',
        `Total bobot wajib 100%. Saat ini: Sumber = ${sourceTotal}%, Aspek = ${aspectTotal}%.`
      );
      return;
    }
    appendLog(
      'UPDATE_WEIGHTS',
      'program_settings',
      `Bobot diperbarui (Guru ${weights.teacher_weight}%, Diri ${weights.self_weight}%, Teman ${weights.peer_weight}%)`
    );
    notify('success', 'Konfigurasi bobot penilaian berhasil disimpan.');
  };

  const handleLockSnapshot = () => {
    if (sourceTotal !== 100 || aspectTotal !== 100) {
      notify('error', 'Pastikan total bobot 100% sebelum mengunci snapshot.');
      return;
    }
    setWeights((prev) => ({ ...prev, is_locked: true }));
    appendLog('LOCK_SNAPSHOT', 'program_settings', 'Snapshot konfigurasi penilaian dikunci.');
    notify('success', 'Snapshot konfigurasi dikunci. Perubahan berikutnya tidak akan memengaruhi nilai berjalan.');
  };

  const activeProgram = programs.find((p) => p.status === 'active');

  return (
    <AppLayout school={school} activeTab={activeTab} onSelectTab={setActiveTab}>
      {toast && (
        <div
          className={`mb-5 p-3.5 rounded-xl border text-sm font-medium flex items-center gap-2 shadow-sm ${
            toast.type === 'success'
              ? 'bg-emerald-50 border-emerald-300 text-[#087B55]'
              : 'bg-red-50 border-red-300 text-red-700'
          }`}
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{toast.text}</span>
        </div>
      )}

      {/* TAB 1: DASHBOARD SESUAI ROLE */}
      {activeTab === 'dashboard' && (
        <div className="space-y-6">
          <div className="bg-gradient-to-r from-[#142B45] to-[#087B55] rounded-2xl p-6 text-white border border-[#D6A747] shadow-md">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <p className="text-xs uppercase tracking-wider text-[#D6A747] font-semibold">
                  Assalamu&apos;alaikum, {user.full_name}
                </p>
                <h1 className="text-2xl font-bold mt-1">
                  {activeProgram ? activeProgram.name : 'Belum Ada Program Ramadhan Aktif'}
                </h1>
                <p className="text-sm text-white/80 mt-1">
                  {activeProgram?.theme ||
                    'Silakan aktifkan atau tambahkan program kegiatan Pesantren Ramadhan pada menu Program Ramadhan.'}
                </p>
              </div>
              <div className="bg-white/10 border border-[#D6A747]/50 rounded-xl px-4 py-3 text-right">
                <p className="text-xs text-[#D6A747]">Status Periode</p>
                <p className="text-sm font-bold">
                  {activeProgram ? `${activeProgram.hijri_year} / ${activeProgram.gregorian_year}` : 'Menunggu Aktivasi'}
                </p>
              </div>
            </div>
          </div>

          {/* Kartu Statistik Tanpa Data Palsu */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {role === 'super_admin' && (
              <>
                <StatCard label="Total Sekolah Terdaftar" value={school.id === 'default-school' ? '0' : '1'} />
                <StatCard label="Total Program Tersimpan" value={String(programs.length)} />
                <StatCard label="Program Aktif" value={activeProgram ? '1' : '0'} />
                <StatCard label="Catatan Audit Log" value={String(auditLogs.length)} />
              </>
            )}
            {role === 'school_admin' && (
              <>
                <StatCard label="Total Siswa Terdaftar" value="0" note="Siap diisi pada Tahap 2" />
                <StatCard label="Total Guru Pembimbing" value="0" note="Siap diisi pada Tahap 2" />
                <StatCard label="Total Kelas" value="0" note="Siap diisi pada Tahap 2" />
                <StatCard label="Program Aktif" value={activeProgram ? '1' : '0'} />
              </>
            )}
            {role === 'teacher' && (
              <>
                <StatCard label="Siswa Bimbingan" value="0" note="Belum ada penugasan siswa" />
                <StatCard label="Jurnal Menunggu Validasi" value="0" note="Modul jurnal aktif di Tahap 2" />
                <StatCard label="Penilaian Belum Selesai" value="0" />
                <StatCard label="Status Program" value={activeProgram ? 'Aktif' : 'Belum Aktif'} />
              </>
            )}
            {role === 'homeroom' && (
              <>
                <StatCard label="Siswa Kelas Binaan" value="0" note="Belum ada penugasan kelas" />
                <StatCard label="Rekap Nilai Selesai" value="0%" />
                <StatCard label="Predikat Sangat Baik" value="0" />
                <StatCard label="Status Laporan Kelas" value="Menunggu Data" />
              </>
            )}
            {role === 'student' && (
              <>
                <StatCard label="Identitas Peserta" value={user.full_name} />
                <StatCard label="Program Aktif" value={activeProgram ? activeProgram.hijri_year : '-'} />
                <StatCard label="Jurnal Harian Terisi" value="0 Hari" note="Modul jurnal hadir di Tahap 2" />
                <StatCard label="Status Penilaian Akhir" value="Belum Tersedia" />
              </>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: IDENTITAS SEKOLAH */}
      {activeTab === 'school' && (
        <form
          onSubmit={handleSaveSchool}
          className="bg-white rounded-2xl border border-[#D6A747]/40 p-6 space-y-5 shadow-sm"
        >
          <div className="flex items-center gap-2 border-b border-slate-100 pb-4">
            <Building2 className="w-5 h-5 text-[#087B55]" />
            <h3 className="text-lg font-bold text-[#142B45]">Pengaturan Identitas Sekolah</h3>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold mb-1">Nama Sekolah *</label>
              <input
                type="text"
                required
                value={school.name}
                onChange={(e) => setSchool({ ...school, name: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">NPSN (Opsional)</label>
              <input
                type="text"
                value={school.npsn || ''}
                onChange={(e) => setSchool({ ...school, npsn: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Kota / Kabupaten</label>
              <input
                type="text"
                value={school.city || ''}
                onChange={(e) => setSchool({ ...school, city: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Provinsi</label>
              <input
                type="text"
                value={school.province || ''}
                onChange={(e) => setSchool({ ...school, province: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Nama Kepala Sekolah</label>
              <input
                type="text"
                value={school.principal_name || ''}
                onChange={(e) => setSchool({ ...school, principal_name: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Penanggung Jawab Kegiatan</label>
              <input
                type="text"
                value={school.coordinator_name || ''}
                onChange={(e) => setSchool({ ...school, coordinator_name: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl"
              />
            </div>
            <div className="md:col-span-2">
              <label className="block text-xs font-semibold mb-1">Alamat Lengkap</label>
              <input
                type="text"
                value={school.address || ''}
                onChange={(e) => setSchool({ ...school, address: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl"
              />
            </div>
            <div className="md:col-span-2">
              <label className="block text-xs font-semibold mb-1">Logo Sekolah (PNG/JPG/WEBP, Maks 2MB)</label>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={handleLogoUpload}
                className="block w-full text-xs text-slate-600 file:mr-3 file:py-2 file:px-4 file:rounded-xl file:border-0 file:bg-[#087B55] file:text-white file:font-semibold cursor-pointer"
              />
            </div>
          </div>

          <button
            type="submit"
            className="px-5 py-2.5 rounded-xl bg-[#087B55] hover:bg-[#066344] text-white text-sm font-semibold cursor-pointer"
          >
            Simpan Identitas Sekolah
          </button>
        </form>
      )}

      {/* TAB 3: PROGRAM PESANTREN RAMADHAN */}
      {activeTab === 'programs' && (
        <div className="space-y-6">
          <form
            onSubmit={handleCreateProgram}
            className="bg-white rounded-2xl border border-[#D6A747]/40 p-6 space-y-4 shadow-sm"
          >
            <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
              <Plus className="w-5 h-5 text-[#087B55]" />
              <h3 className="text-lg font-bold text-[#142B45]">Tambah Periode Program Ramadhan</h3>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold mb-1">Nama Program *</label>
                <input
                  type="text"
                  required
                  placeholder="Contoh: Pesantren Ramadhan 1448 H"
                  value={newProgram.name}
                  onChange={(e) => setNewProgram({ ...newProgram, name: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Tema Kegiatan</label>
                <input
                  type="text"
                  placeholder="Contoh: Membentuk Generasi Qur'ani & Berakhlak Mulia"
                  value={newProgram.theme}
                  onChange={(e) => setNewProgram({ ...newProgram, theme: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Tahun Hijriah *</label>
                <input
                  type="text"
                  required
                  value={newProgram.hijri_year}
                  onChange={(e) => setNewProgram({ ...newProgram, hijri_year: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Tahun Masehi *</label>
                <input
                  type="number"
                  required
                  value={newProgram.gregorian_year}
                  onChange={(e) =>
                    setNewProgram({ ...newProgram, gregorian_year: Number(e.target.value) })
                  }
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Tanggal Mulai *</label>
                <input
                  type="date"
                  required
                  value={newProgram.start_date}
                  onChange={(e) => setNewProgram({ ...newProgram, start_date: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Tanggal Selesai *</label>
                <input
                  type="date"
                  required
                  value={newProgram.end_date}
                  onChange={(e) => setNewProgram({ ...newProgram, end_date: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl"
                />
              </div>
            </div>

            <button
              type="submit"
              className="px-5 py-2.5 rounded-xl bg-[#087B55] hover:bg-[#066344] text-white text-sm font-semibold cursor-pointer"
            >
              Simpan Program Baru
            </button>
          </form>

          <div className="bg-white rounded-2xl border border-[#D6A747]/40 p-6 shadow-sm">
            <div className="flex items-center gap-2 mb-4">
              <CalendarRange className="w-5 h-5 text-[#087B55]" />
              <h3 className="text-lg font-bold text-[#142B45]">Daftar Periode Program</h3>
            </div>

            {programs.length === 0 ? (
              <p className="text-sm text-slate-500 py-6 text-center bg-[#F8F5EC] rounded-xl">
                Belum ada program Pesantren Ramadhan yang dibuat.
              </p>
            ) : (
              <div className="space-y-3">
                {programs.map((prog) => (
                  <div
                    key={prog.id}
                    className="p-4 rounded-xl border border-slate-200 flex flex-wrap items-center justify-between gap-4"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <h4 className="font-bold text-[#142B45]">{prog.name}</h4>
                        <span className="text-xs px-2 py-0.5 rounded-full bg-emerald-100 text-[#087B55] font-semibold uppercase">
                          {prog.status}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 mt-1">
                        Periode: {prog.hijri_year} ({prog.gregorian_year}) • {prog.start_date} s.d.{' '}
                        {prog.end_date}
                      </p>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      {(['active', 'completed', 'archived'] as ProgramStatus[]).map((st) => (
                        <button
                          key={st}
                          type="button"
                          onClick={() => handleChangeProgramStatus(prog.id, st)}
                          className="px-3 py-1.5 rounded-lg text-xs font-semibold border border-slate-300 hover:border-[#087B55] hover:text-[#087B55] capitalize cursor-pointer"
                        >
                          {st === 'active'
                            ? 'Aktifkan'
                            : st === 'completed'
                            ? 'Selesaikan'
                            : 'Arsipkan'}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 4: BOBOT PENILAIAN */}
      {activeTab === 'weights' && (
        <form
          onSubmit={handleSaveWeights}
          className="bg-white rounded-2xl border border-[#D6A747]/40 p-6 space-y-6 shadow-sm"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-4">
            <div className="flex items-center gap-2">
              <Scale className="w-5 h-5 text-[#087B55]" />
              <h3 className="text-lg font-bold text-[#142B45]">Konfigurasi Bobot Penilaian (Wajib 100%)</h3>
            </div>
            {weights.is_locked && (
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-100 text-amber-900 text-xs font-semibold">
                <Lock className="w-3.5 h-3.5" /> Snapshot Terkunci
              </span>
            )}
          </div>

          <div>
            <div className="flex justify-between text-xs font-bold mb-2">
              <span>1. Bobot Sumber Penilai</span>
              <span className={sourceTotal === 100 ? 'text-[#087B55]' : 'text-red-600'}>
                Total: {sourceTotal}%
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <WeightInput
                label="Guru Pembimbing (%)"
                value={weights.teacher_weight}
                disabled={weights.is_locked}
                onChange={(v) => setWeights({ ...weights, teacher_weight: v })}
              />
              <WeightInput
                label="Penilaian Diri Siswa (%)"
                value={weights.self_weight}
                disabled={weights.is_locked}
                onChange={(v) => setWeights({ ...weights, self_weight: v })}
              />
              <WeightInput
                label="Teman Sebaya (%)"
                value={weights.peer_weight}
                disabled={weights.is_locked}
                onChange={(v) => setWeights({ ...weights, peer_weight: v })}
              />
            </div>
          </div>

          <div>
            <div className="flex justify-between text-xs font-bold mb-2">
              <span>2. Bobot Enam Aspek Karakter</span>
              <span className={aspectTotal === 100 ? 'text-[#087B55]' : 'text-red-600'}>
                Total: {aspectTotal}%
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <WeightInput
                label="1. Akhlak Beragama (%)"
                value={weights.aspect_religious}
                disabled={weights.is_locked}
                onChange={(v) => setWeights({ ...weights, aspect_religious: v })}
              />
              <WeightInput
                label="2. Pelaksanaan Ibadah (%)"
                value={weights.aspect_worship}
                disabled={weights.is_locked}
                onChange={(v) => setWeights({ ...weights, aspect_worship: v })}
              />
              <WeightInput
                label="3. Akhlak Pribadi (%)"
                value={weights.aspect_personal}
                disabled={weights.is_locked}
                onChange={(v) => setWeights({ ...weights, aspect_personal: v })}
              />
              <WeightInput
                label="4. Akhlak kepada Sesama (%)"
                value={weights.aspect_social}
                disabled={weights.is_locked}
                onChange={(v) => setWeights({ ...weights, aspect_social: v })}
              />
              <WeightInput
                label="5. Keluarga & Lingkungan (%)"
                value={weights.aspect_family_env}
                disabled={weights.is_locked}
                onChange={(v) => setWeights({ ...weights, aspect_family_env: v })}
              />
              <WeightInput
                label="6. Refleksi & Perbaikan Diri (%)"
                value={weights.aspect_reflection}
                disabled={weights.is_locked}
                onChange={(v) => setWeights({ ...weights, aspect_reflection: v })}
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-3 pt-2">
            <button
              type="submit"
              disabled={weights.is_locked}
              className="px-5 py-2.5 rounded-xl bg-[#087B55] hover:bg-[#066344] text-white text-sm font-semibold disabled:opacity-50 cursor-pointer"
            >
              Simpan Bobot Penilaian
            </button>
            <button
              type="button"
              onClick={handleLockSnapshot}
              disabled={weights.is_locked}
              className="px-5 py-2.5 rounded-xl bg-[#142B45] text-white text-sm font-semibold disabled:opacity-50 cursor-pointer"
            >
              Kunci Snapshot Penilaian
            </button>
          </div>
        </form>
      )}

      {/* TAB 5: AUDIT LOG */}
      {activeTab === 'audit' && (
        <div className="bg-white rounded-2xl border border-[#D6A747]/40 p-6 shadow-sm">
          <div className="flex items-center gap-2 mb-4">
            <ShieldCheck className="w-5 h-5 text-[#087B55]" />
            <h3 className="text-lg font-bold text-[#142B45]">Audit Log Aktivitas Sistem</h3>
          </div>

          {auditLogs.length === 0 ? (
            <p className="text-sm text-slate-500 py-6 text-center bg-[#F8F5EC] rounded-xl">
              Belum ada catatan aktivitas yang direkam pada sesi ini.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500">
                    <th className="py-2.5 pr-4">Waktu</th>
                    <th className="py-2.5 pr-4">Pelaku</th>
                    <th className="py-2.5 pr-4">Aksi</th>
                    <th className="py-2.5">Keterangan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {auditLogs.map((log) => (
                    <tr key={log.id}>
                      <td className="py-2.5 pr-4 whitespace-nowrap text-slate-500">
                        {new Date(log.created_at).toLocaleString('id-ID')}
                      </td>
                      <td className="py-2.5 pr-4 font-medium">{log.actor_email}</td>
                      <td className="py-2.5 pr-4">
                        <span className="px-2 py-0.5 rounded bg-slate-100 font-mono">{log.action}</span>
                      </td>
                      <td className="py-2.5 text-slate-600">{log.details}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </AppLayout>
  );
};

const StatCard: React.FC<{ label: string; value: string; note?: string }> = ({
  label,
  value,
  note,
}) => (
  <div className="bg-white rounded-2xl p-5 border border-[#D6A747]/40 shadow-sm">
    <p className="text-xs font-medium text-slate-500">{label}</p>
    <p className="text-2xl font-bold text-[#142B45] mt-1">{value}</p>
    {note && <p className="text-[11px] text-[#087B55] mt-1">{note}</p>}
  </div>
);

const WeightInput: React.FC<{
  label: string;
  value: number;
  disabled: boolean;
  onChange: (val: number) => void;
}> = ({ label, value, disabled, onChange }) => (
  <div className="p-3 rounded-xl bg-[#F8F5EC] border border-slate-200">
    <label className="block text-xs font-semibold text-[#142B45] mb-1">{label}</label>
    <input
      type="number"
      min={0}
      max={100}
      disabled={disabled}
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
      className="w-full px-3 py-1.5 text-sm bg-white border border-slate-300 rounded-lg"
    />
  </div>
);

export function App() {
  return (
    <AuthProvider>
      <MainWorkspace />
    </AuthProvider>
  );
}

export default App;
