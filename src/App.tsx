import React, { useEffect, useState } from 'react';
import {
  Building2,
  CalendarRange,
  CheckCircle2,
  Clock,
  CreditCard,
  History,
  Lock,
  Plus,
  Scale,
  ShieldAlert,
  ShieldCheck,
  Tags,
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
  SchoolRegistrationLog,
  SchoolSubscription,
  SubscriptionPlan,
  SubscriptionStatus,
  SubscriptionStatusLog,
  SubscriptionTransaction,
} from './types/database';
import { calculateEffectivePlanPrice, formatRupiah } from './utils/subscriptionPricing';

const DEFAULT_SCHOOL: School = {
  id: 'default-school',
  name: 'Sekolah Islam Terpadu / SMK Negeri',
  jenjang: 'SMK / MAK',
  npsn: '',
  address: '',
  city: 'Padang',
  province: 'Sumatera Barat',
  email: '',
  phone: '',
  whatsapp: '',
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

const INITIAL_PLANS: SubscriptionPlan[] = [
  {
    id: 'plan-1m',
    code: 'paket_1_bulan',
    name: 'Paket 1 Bulan',
    description: 'Akses penuh manajemen Pesantren Ramadhan selama 30 hari',
    duration_months: 1,
    duration_days: 30,
    base_price_idr: 250000,
    discount_type: 'NONE',
    discount_value: 0,
    is_active: true,
    sort_order: 1,
  },
  {
    id: 'plan-2m',
    code: 'paket_2_bulan',
    name: 'Paket 2 Bulan',
    description: 'Akses penuh manajemen Pesantren Ramadhan selama 60 hari',
    duration_months: 2,
    duration_days: 60,
    base_price_idr: 400000,
    discount_type: 'NONE',
    discount_value: 0,
    is_active: true,
    sort_order: 2,
  },
  {
    id: 'plan-3m',
    code: 'paket_3_bulan',
    name: 'Paket 3 Bulan',
    description: 'Akses penuh manajemen Pesantren Ramadhan selama 90 hari',
    duration_months: 3,
    duration_days: 90,
    base_price_idr: 500000,
    discount_type: 'NONE',
    discount_value: 0,
    is_active: true,
    sort_order: 3,
  },
];

const MainWorkspace: React.FC = () => {
  const { user, role, loading, isSandbox } = useAuth();
  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');

  // Data multi-sekolah
  const [schools, setSchools] = useState<School[]>([]);
  const [selectedSchoolId, setSelectedSchoolId] = useState<string>('default-school');
  const [school, setSchool] = useState<School>(DEFAULT_SCHOOL);

  // Data Tahap 1
  const [programs, setPrograms] = useState<RamadanProgram[]>([]);
  const [weights, setWeights] = useState<ProgramWeights>(DEFAULT_WEIGHTS);
  const [auditLogs, setAuditLogs] = useState<AuditLogItem[]>([]);

  // Data Tahap 2: Langganan, Paket, Transaksi & Riwayat
  const [plans, setPlans] = useState<SubscriptionPlan[]>(INITIAL_PLANS);
  const [subscription, setSubscription] = useState<SchoolSubscription>({
    id: 'sub-default',
    school_id: 'default-school',
    status: 'FREE',
    starts_at: null,
    ends_at: null,
  });
  const [transactions, setTransactions] = useState<SubscriptionTransaction[]>([]);
  const [statusLogs, setStatusLogs] = useState<SubscriptionStatusLog[]>([]);
  const [registrationLogs, setRegistrationLogs] = useState<SchoolRegistrationLog[]>([]);

  // Kontrol perubahan status manual oleh Admin Utama
  const [manualStatus, setManualStatus] = useState<SubscriptionStatus>('ACTIVE');
  const [manualReason, setManualReason] = useState<string>('');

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
    setTimeout(() => setToast(null), 5000);
  };

  const appendAuditLog = (action: string, entityType: string, details: string) => {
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

  const loadSchoolScopedData = async (targetSchool: School) => {
    setSchool(targetSchool);
    setSelectedSchoolId(targetSchool.id);

    if (isSandbox || !isSupabaseConfigured || !supabase) {
      setSubscription({
        id: `sub-${targetSchool.id}`,
        school_id: targetSchool.id,
        status: 'FREE',
        starts_at: null,
        ends_at: null,
      });
      return;
    }

    const sb = supabase;

    // 1. Program Ramadhan khusus sekolah ini (RLS juga mengisolasi per school_id)
    const { data: progList } = await sb
      .from('ramadan_programs')
      .select('*')
      .eq('school_id', targetSchool.id)
      .order('gregorian_year', { ascending: false });

    setPrograms(progList || []);

    // 2. Status & masa aktif langganan sekolah
    const { data: subRow } = await sb
      .from('school_subscriptions')
      .select('*')
      .eq('school_id', targetSchool.id)
      .maybeSingle();

    if (subRow) {
      setSubscription(subRow);
      setManualStatus(subRow.status as SubscriptionStatus);
    } else {
      setSubscription({
        id: `sub-${targetSchool.id}`,
        school_id: targetSchool.id,
        status: 'FREE',
        starts_at: null,
        ends_at: null,
      });
    }

    // 3. Riwayat transaksi (snapshot harga/diskon historis tidak berubah saat paket diedit)
    const { data: trxRows } = await sb
      .from('subscription_transactions')
      .select('*')
      .eq('school_id', targetSchool.id)
      .order('created_at', { ascending: false });

    setTransactions(trxRows || []);

    // 4. Riwayat perubahan status langganan (immutable log)
    const { data: sLogs } = await sb
      .from('subscription_status_logs')
      .select('*')
      .eq('school_id', targetSchool.id)
      .order('created_at', { ascending: false });

    setStatusLogs(sLogs || []);
  };

  useEffect(() => {
    if (!user || !role) return;

    if (isSandbox || !isSupabaseConfigured || !supabase) {
      const demoSchool: School = {
        ...DEFAULT_SCHOOL,
        id: user.school_id || 'sandbox-school-a',
        name:
          role === 'super_admin'
            ? 'Semua Sekolah (Mode Sandbox)'
            : 'Sekolah Uji Coba A (Sandbox)',
      };
      setSchools([demoSchool]);
      loadSchoolScopedData(demoSchool);
      return;
    }

    const sb = supabase;

    const fetchWorkspace = async () => {
      // Ambil daftar paket langganan dari database (tidak dikunci di frontend)
      const { data: planRows } = await sb
        .from('subscription_plans')
        .select('*')
        .order('sort_order', { ascending: true });

      if (planRows && planRows.length > 0) {
        setPlans(planRows);
      }

      // Ambil daftar sekolah sesuai hak akses (Super Admin melihat semua; Admin Sekolah hanya miliknya)
      const { data: schoolRows } = await sb
        .from('schools')
        .select('*')
        .order('created_at', { ascending: false });

      if (schoolRows && schoolRows.length > 0) {
        setSchools(schoolRows);
        const preferred =
          (user.school_id && schoolRows.find((s: School) => s.id === user.school_id)) ||
          schoolRows[0];
        await loadSchoolScopedData(preferred);
      } else {
        setSchools([]);
        setSchool({
          ...DEFAULT_SCHOOL,
          name:
            role === 'super_admin'
              ? 'Platform Pesantren Ramadhan (Belum Ada Sekolah Terdaftar)'
              : DEFAULT_SCHOOL.name,
        });
      }

      // Ambil audit logs
      const { data: logs } = await sb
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

      // Jika Super Admin, muat juga log pendaftaran sekolah
      if (role === 'super_admin') {
        const { data: regRows } = await sb
          .from('school_registration_logs')
          .select('*')
          .order('created_at', { ascending: false })
          .limit(30);

        setRegistrationLogs(regRows || []);
      }
    };

    fetchWorkspace();
  }, [user, role, isSandbox]);

  // Proteksi rute sesuai peran
  useEffect(() => {
    if (!role) return;
    if (activeTab === 'plans' && role !== 'super_admin') {
      setActiveTab('dashboard');
      notify('error', 'Halaman pengelolaan paket & promo SaaS hanya untuk Admin Utama.');
      return;
    }
    const adminTabs: NavTab[] = ['school', 'programs', 'weights', 'subscription', 'history', 'audit'];
    if (adminTabs.includes(activeTab) && !['super_admin', 'school_admin'].includes(role)) {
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

  const handleSelectSchoolSwitch = async (newSchoolId: string) => {
    const found = schools.find((s) => s.id === newSchoolId);
    if (found) {
      await loadSchoolScopedData(found);
      notify('success', `Konteks aktif beralih ke ${found.name}.`);
    }
  };

  // Fitur operasional berbayar dikunci jika akun belum ACTIVE dan masa aktif masih berlaku
  const isSubscriptionValidForOperational =
    role === 'super_admin' ||
    (subscription.status === 'ACTIVE' &&
      (!subscription.ends_at || new Date(subscription.ends_at) > new Date()));

  const handleSaveSchool = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!school.name.trim()) {
      notify('error', 'Nama sekolah wajib diisi.');
      return;
    }

    if (!isSandbox && isSupabaseConfigured && supabase) {
      const sb = supabase;
      if (school.id === 'default-school') {
        const { data, error } = await sb
          .from('schools')
          .insert({
            name: school.name,
            jenjang: school.jenjang || 'SMK / MAK',
            npsn: school.npsn,
            address: school.address,
            city: school.city,
            province: school.province,
            email: school.email,
            phone: school.phone,
            whatsapp: school.whatsapp,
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
        if (data) {
          setSchool(data);
          setSchools((prev) => [data, ...prev]);
          await loadSchoolScopedData(data);
        }
      } else {
        const { error } = await sb
          .from('schools')
          .update({
            name: school.name,
            jenjang: school.jenjang,
            npsn: school.npsn,
            address: school.address,
            city: school.city,
            province: school.province,
            email: school.email,
            phone: school.phone,
            whatsapp: school.whatsapp,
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
        setSchools((prev) => prev.map((s) => (s.id === school.id ? { ...school } : s)));
      }
    }

    appendAuditLog('UPDATE_SCHOOL', 'schools', `Memperbarui identitas ${school.name}`);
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
    if (!isSubscriptionValidForOperational) {
      notify(
        'error',
        `Status akun Anda saat ini ${subscription.status}. Silakan pilih paket langganan aktif terlebih dahulu.`
      );
      setActiveTab('subscription');
      return;
    }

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
    appendAuditLog('CREATE_PROGRAM', 'ramadan_programs', `Menambah program ${created.name}`);
    setNewProgram({ ...newProgram, name: '', theme: '', description: '' });
    notify('success', 'Program Pesantren Ramadhan berhasil ditambahkan.');
  };

  const handleChangeProgramStatus = async (id: string, status: ProgramStatus) => {
    if (!isSandbox && isSupabaseConfigured && supabase) {
      const { error } = await supabase
        .from('ramadan_programs')
        .update({ status })
        .eq('id', id)
        .eq('school_id', school.id);
      if (error) {
        notify('error', error.message);
        return;
      }
    }
    setPrograms((prev) => prev.map((p) => (p.id === id ? { ...p, status } : p)));
    appendAuditLog('CHANGE_PROGRAM_STATUS', 'ramadan_programs', `Status program ${id} -> ${status}`);
    notify('success', `Status program berhasil diubah menjadi ${status.toUpperCase()}.`);
  };

  // Super Admin mengubah paket/harga/diskon/durasi di database
  const handleUpdatePlan = async (plan: SubscriptionPlan) => {
    const cleanPrice = Math.max(0, Math.round(Number(plan.base_price_idr)));
    const cleanDurationMonths = Math.max(1, Math.round(Number(plan.duration_months)));
    const cleanDurationDays = Math.max(1, Math.round(Number(plan.duration_days)));
    const cleanDiscountVal = Math.max(0, Math.round(Number(plan.discount_value)));

    const updatedPlan: SubscriptionPlan = {
      ...plan,
      base_price_idr: cleanPrice,
      duration_months: cleanDurationMonths,
      duration_days: cleanDurationDays,
      discount_value: cleanDiscountVal,
    };

    if (!isSandbox && isSupabaseConfigured && supabase) {
      const { error } = await supabase
        .from('subscription_plans')
        .update({
          name: updatedPlan.name,
          description: updatedPlan.description,
          duration_months: updatedPlan.duration_months,
          duration_days: updatedPlan.duration_days,
          base_price_idr: updatedPlan.base_price_idr,
          discount_type: updatedPlan.discount_type,
          discount_value: updatedPlan.discount_value,
          discount_starts_at: updatedPlan.discount_starts_at || null,
          discount_ends_at: updatedPlan.discount_ends_at || null,
          is_active: updatedPlan.is_active,
        })
        .eq('id', updatedPlan.id);

      if (error) {
        notify('error', `Gagal menyimpan perubahan paket: ${error.message}`);
        return;
      }
    }

    setPlans((prev) => prev.map((p) => (p.id === updatedPlan.id ? updatedPlan : p)));
    appendAuditLog(
      'UPDATE_SUBSCRIPTION_PLAN',
      'subscription_plans',
      `Paket ${updatedPlan.name}: harga normal ${formatRupiah(updatedPlan.base_price_idr)}, aktif=${updatedPlan.is_active}`
    );
    notify(
      'success',
      `Paket "${updatedPlan.name}" diperbarui. Transaksi lama tetap menyimpan snapshot harga aslinya.`
    );
  };

  // Pembelian / perpanjangan paket dengan validasi & perhitungan masa aktif di server RPC
  const handleCheckoutPlan = async (plan: SubscriptionPlan) => {
    if (school.id === 'default-school') {
      notify('error', 'Simpan identitas sekolah terlebih dahulu sebelum memilih paket langganan.');
      setActiveTab('school');
      return;
    }

    if (isSandbox || !isSupabaseConfigured || !supabase) {
      const pricing = calculateEffectivePlanPrice(plan);
      const now = new Date();
      const currentEnd =
        subscription.status === 'ACTIVE' &&
        subscription.ends_at &&
        new Date(subscription.ends_at) > now
          ? new Date(subscription.ends_at)
          : now;
      const nextEnd = new Date(currentEnd.getTime() + plan.duration_days * 86400000);

      const newTrx: SubscriptionTransaction = {
        id: crypto.randomUUID(),
        transaction_code: `TRX-${Date.now()}`,
        school_id: school.id,
        plan_id: plan.id,
        plan_name_snapshot: plan.name,
        duration_months_snapshot: plan.duration_months,
        duration_days_snapshot: plan.duration_days,
        normal_price_idr: pricing.normalPriceIdr,
        discount_amount_idr: pricing.discountAmountIdr,
        discount_percent_snapshot: pricing.discountPercent,
        total_amount_idr: pricing.finalPriceIdr,
        period_starts_at: currentEnd.toISOString(),
        period_ends_at: nextEnd.toISOString(),
        payment_status: 'PAID',
        created_at: now.toISOString(),
        paid_at: now.toISOString(),
      };

      setTransactions((prev) => [newTrx, ...prev]);
      setSubscription({
        id: subscription.id,
        school_id: school.id,
        plan_id: plan.id,
        status: 'ACTIVE',
        starts_at: currentEnd.toISOString(),
        ends_at: nextEnd.toISOString(),
      });
      setStatusLogs((prev) => [
        {
          id: crypto.randomUUID(),
          school_id: school.id,
          subscription_id: subscription.id,
          transaction_id: newTrx.id,
          changed_by: user.id,
          changed_by_role: role,
          previous_status: subscription.status,
          new_status: 'ACTIVE',
          reason: `Pembelian ${plan.name} (${newTrx.transaction_code})`,
          created_at: now.toISOString(),
        },
        ...prev,
      ]);
      notify('success', `Paket ${plan.name} aktif hingga ${nextEnd.toLocaleDateString('id-ID')}.`);
      return;
    }

    const { data, error } = await supabase.rpc('create_and_settle_subscription_order', {
      p_school_id: school.id,
      p_plan_id: plan.id,
      p_midtrans_order_id: null,
      p_midtrans_transaction_id: null,
    });

    if (error) {
      notify('error', `Gagal memproses paket: ${error.message}`);
      return;
    }

    await loadSchoolScopedData(school);
    appendAuditLog(
      'PURCHASE_SUBSCRIPTION',
      'subscription_transactions',
      `Sekolah ${school.name} mengambil ${plan.name} (${JSON.stringify(data || {})})`
    );
    notify(
      'success',
      `Langganan ${plan.name} berhasil diproses dengan snapshot harga server dan masa aktif diperbarui.`
    );
  };

  // Perubahan status manual oleh Super Admin dengan alasan wajib
  const handleManualStatusUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (role !== 'super_admin') {
      notify('error', 'Hanya Admin Utama yang dapat mengubah status langganan secara manual.');
      return;
    }
    if (!manualReason.trim()) {
      notify('error', 'Alasan perubahan status manual wajib diisi untuk catatan audit.');
      return;
    }
    if (school.id === 'default-school') {
      notify('error', 'Pilih sekolah terdaftar terlebih dahulu.');
      return;
    }

    if (!isSandbox && isSupabaseConfigured && supabase) {
      const { error } = await supabase.rpc('admin_update_school_subscription_status', {
        p_school_id: school.id,
        p_new_status: manualStatus,
        p_reason: manualReason.trim(),
      });

      if (error) {
        notify('error', `Gagal mengubah status langganan: ${error.message}`);
        return;
      }
      await loadSchoolScopedData(school);
    } else {
      const prevSt = subscription.status;
      setSubscription((prev) => ({ ...prev, status: manualStatus }));
      setStatusLogs((prev) => [
        {
          id: crypto.randomUUID(),
          school_id: school.id,
          changed_by: user.id,
          changed_by_role: role,
          previous_status: prevSt,
          new_status: manualStatus,
          reason: manualReason.trim(),
          created_at: new Date().toISOString(),
        },
        ...prev,
      ]);
    }

    appendAuditLog(
      'MANUAL_SUBSCRIPTION_STATUS',
      'school_subscriptions',
      `Status ${school.name} diubah ke ${manualStatus}. Alasan: ${manualReason.trim()}`
    );
    setManualReason('');
    notify('success', `Status langganan sekolah diperbarui menjadi ${manualStatus} dan dicatat ke log.`);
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
    appendAuditLog(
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
    appendAuditLog('LOCK_SNAPSHOT', 'program_settings', 'Snapshot konfigurasi penilaian dikunci.');
    notify('success', 'Snapshot konfigurasi dikunci.');
  };

  const activeProgram = programs.find((p) => p.status === 'active');

  return (
    <AppLayout
      school={school}
      subscriptionStatus={subscription.status}
      activeTab={activeTab}
      onSelectTab={setActiveTab}
    >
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

      {/* Pemilih Konteks Sekolah untuk Super Admin */}
      {role === 'super_admin' && schools.length > 0 && (
        <div className="mb-5 bg-white border border-[#D6A747]/40 rounded-2xl p-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-slate-600">
            <span className="font-semibold text-[#142B45]">Konteks Sekolah Aktif:</span> Memantau data terisolasi per sekolah
          </div>
          <select
            value={selectedSchoolId}
            onChange={(e) => handleSelectSchoolSwitch(e.target.value)}
            className="px-3 py-1.5 text-xs font-semibold border border-slate-300 rounded-xl bg-[#F8F5EC] text-[#142B45]"
          >
            {schools.map((sc) => (
              <option key={sc.id} value={sc.id}>
                {sc.name} {sc.jenjang ? `(${sc.jenjang})` : ''}
              </option>
            ))}
          </select>
        </div>
      )}

      {/* Banner Informasi Status Akun & Langganan untuk Admin Sekolah */}
      {role === 'school_admin' && subscription.status !== 'ACTIVE' && (
        <div className="mb-5 bg-amber-50 border border-amber-300 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <ShieldAlert className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-bold text-amber-950">
                Status Langganan Sekolah: {subscription.status}
              </p>
              <p className="text-xs text-amber-800 mt-0.5">
                Akun sekolah Anda belum memiliki paket berbayar aktif. Silakan buka menu{' '}
                <strong>Paket &amp; Langganan</strong> untuk memilih paket (1 Bulan, 2 Bulan, atau 3 Bulan) dan mengaktifkan akses operasional penuh.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setActiveTab('subscription')}
            className="px-4 py-2 rounded-xl bg-[#087B55] hover:bg-[#066344] text-white text-xs font-semibold cursor-pointer"
          >
            Pilih Paket Langganan
          </button>
        </div>
      )}

      {/* TAB 1: DASHBOARD */}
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
                    'Kelola identitas sekolah, periode Pesantren Ramadhan, dan status langganan SaaS secara terisolasi per sekolah.'}
                </p>
              </div>
              <div className="bg-white/10 border border-[#D6A747]/50 rounded-xl px-4 py-3 text-right">
                <p className="text-xs text-[#D6A747]">Status Langganan</p>
                <p className="text-sm font-bold">{subscription.status}</p>
                {subscription.ends_at && (
                  <p className="text-[11px] text-white/80 mt-0.5">
                    Berlaku s.d. {new Date(subscription.ends_at).toLocaleDateString('id-ID')}
                  </p>
                )}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {role === 'super_admin' && (
              <>
                <StatCard label="Total Sekolah Terdaftar" value={String(schools.length)} />
                <StatCard label="Total Program Sekolah Aktif" value={String(programs.length)} />
                <StatCard label="Paket Langganan Aktif" value={String(plans.filter((p) => p.is_active).length)} />
                <StatCard label="Log Pendaftaran" value={String(registrationLogs.length)} />
              </>
            )}
            {role === 'school_admin' && (
              <>
                <StatCard label="Status Langganan" value={subscription.status} />
                <StatCard
                  label="Masa Aktif Berakhir"
                  value={
                    subscription.ends_at
                      ? new Date(subscription.ends_at).toLocaleDateString('id-ID')
                      : 'Belum Aktif'
                  }
                />
                <StatCard label="Total Program Sekolah" value={String(programs.length)} />
                <StatCard label="Total Transaksi" value={String(transactions.length)} />
              </>
            )}
            {['teacher', 'homeroom', 'student'].includes(role) && (
              <>
                <StatCard label="Sekolah" value={school.name} />
                <StatCard label="Status Program" value={activeProgram ? 'Aktif' : 'Belum Aktif'} />
                <StatCard label="Jurnal Tercatat" value="0 Hari" note="Aktif pada tahap modul harian" />
                <StatCard label="Status Penilaian" value="Menunggu" />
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
              <label className="block text-xs font-semibold mb-1">Jenjang Sekolah</label>
              <input
                type="text"
                value={school.jenjang || ''}
                onChange={(e) => setSchool({ ...school, jenjang: e.target.value })}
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
              <label className="block text-xs font-semibold mb-1">Nomor WhatsApp</label>
              <input
                type="text"
                value={school.whatsapp || school.phone || ''}
                onChange={(e) => setSchool({ ...school, whatsapp: e.target.value })}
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
              <label className="block text-xs font-semibold mb-1">
                Logo Sekolah (PNG/JPG/WEBP, Maks 2MB)
              </label>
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
              <h3 className="text-lg font-bold text-[#142B45]">
                Tambah Periode Program Ramadhan ({school.name})
              </h3>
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
                Belum ada program Pesantren Ramadhan yang dibuat pada sekolah ini.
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
              <h3 className="text-lg font-bold text-[#142B45]">
                Konfigurasi Bobot Penilaian (Wajib 100%)
              </h3>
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

      {/* TAB 5: PENGELOLAAN PAKET & PROMO (SUPER ADMIN) */}
      {activeTab === 'plans' && role === 'super_admin' && (
        <div className="space-y-6">
          <div className="bg-white rounded-2xl border border-[#D6A747]/40 p-6 shadow-sm">
            <div className="flex items-center gap-2 mb-4">
              <Tags className="w-5 h-5 text-[#087B55]" />
              <h3 className="text-lg font-bold text-[#142B45]">
                Pengaturan Paket Langganan &amp; Kampanye Diskon (Database-Driven)
              </h3>
            </div>
            <p className="text-xs text-slate-600 mb-4">
              Harga disimpan sebagai bilangan bulat Rupiah. Perubahan harga/diskon hanya berlaku untuk transaksi baru dan tidak mengubah riwayat transaksi lama.
            </p>

            <div className="space-y-4">
              {plans.map((pl) => (
                <PlanEditorCard
                  key={pl.id}
                  plan={pl}
                  onSave={handleUpdatePlan}
                />
              ))}
            </div>
          </div>

          {/* Log Pendaftaran Sekolah */}
          <div className="bg-white rounded-2xl border border-[#D6A747]/40 p-6 shadow-sm">
            <h3 className="text-base font-bold text-[#142B45] mb-3">
              Log Pendaftaran Mandiri Sekolah
            </h3>
            {registrationLogs.length === 0 ? (
              <p className="text-xs text-slate-500 py-4 text-center bg-[#F8F5EC] rounded-xl">
                Belum ada catatan pendaftaran sekolah baru.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500">
                      <th className="py-2 pr-3">Waktu</th>
                      <th className="py-2 pr-3">Nama Sekolah</th>
                      <th className="py-2 pr-3">Jenjang</th>
                      <th className="py-2 pr-3">Email Admin</th>
                      <th className="py-2">Status Awal</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {registrationLogs.map((r) => (
                      <tr key={r.id}>
                        <td className="py-2 pr-3 whitespace-nowrap text-slate-500">
                          {new Date(r.created_at).toLocaleString('id-ID')}
                        </td>
                        <td className="py-2 pr-3 font-semibold">{r.school_name}</td>
                        <td className="py-2 pr-3">{r.jenjang || '-'}</td>
                        <td className="py-2 pr-3">{r.admin_email}</td>
                        <td className="py-2">
                          <span className="px-2 py-0.5 rounded bg-slate-100 font-semibold">
                            {r.initial_status}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 6: PAKET & LANGGANAN SEKOLAH */}
      {activeTab === 'subscription' && (
        <div className="space-y-6">
          <div className="bg-white rounded-2xl border border-[#D6A747]/40 p-6 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4 mb-5">
              <div>
                <div className="flex items-center gap-2">
                  <CreditCard className="w-5 h-5 text-[#087B55]" />
                  <h3 className="text-lg font-bold text-[#142B45]">
                    Status &amp; Pilihan Paket Langganan — {school.name}
                  </h3>
                </div>
                <p className="text-xs text-slate-600 mt-1">
                  Perpanjangan sebelum masa aktif berakhir otomatis menambahkan durasi setelah tanggal berakhir aktif saat ini.
                </p>
              </div>
              <div className="text-right">
                <span className="inline-block px-3 py-1 rounded-full text-xs font-bold bg-[#142B45] text-[#D6A747]">
                  STATUS: {subscription.status}
                </span>
                {subscription.ends_at && (
                  <p className="text-xs text-slate-600 mt-1">
                    Aktif s.d.:{' '}
                    <strong>{new Date(subscription.ends_at).toLocaleDateString('id-ID')}</strong>
                  </p>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {plans
                .filter((p) => p.is_active)
                .map((plan) => {
                  const pricing = calculateEffectivePlanPrice(plan);
                  return (
                    <div
                      key={plan.id}
                      className="border border-slate-200 rounded-2xl p-5 flex flex-col justify-between bg-[#F8F5EC]/60"
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <h4 className="font-bold text-base text-[#142B45]">{plan.name}</h4>
                          <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-emerald-100 text-[#087B55]">
                            {plan.duration_months} Bulan ({plan.duration_days} Hari)
                          </span>
                        </div>
                        <p className="text-xs text-slate-600 mt-2">{plan.description}</p>

                        <div className="mt-4">
                          {pricing.isDiscountActive && pricing.discountAmountIdr > 0 && (
                            <p className="text-xs line-through text-slate-400">
                              {formatRupiah(pricing.normalPriceIdr)}
                            </p>
                          )}
                          <p className="text-2xl font-bold text-[#142B45]">
                            {formatRupiah(pricing.finalPriceIdr)}
                          </p>
                          {pricing.isDiscountActive && pricing.discountAmountIdr > 0 && (
                            <p className="text-[11px] font-semibold text-[#087B55] mt-0.5">
                              Hemat {formatRupiah(pricing.discountAmountIdr)} ({pricing.discountPercent}%)
                            </p>
                          )}
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleCheckoutPlan(plan)}
                        className="mt-5 w-full py-2.5 px-4 rounded-xl bg-[#087B55] hover:bg-[#066344] text-white text-xs font-semibold transition cursor-pointer"
                      >
                        Pilih &amp; Aktifkan {plan.name}
                      </button>
                    </div>
                  );
                })}
            </div>
          </div>

          {/* Kontrol Perubahan Status Manual oleh Admin Utama */}
          {role === 'super_admin' && (
            <form
              onSubmit={handleManualStatusUpdate}
              className="bg-white rounded-2xl border border-[#D6A747]/40 p-6 space-y-4 shadow-sm"
            >
              <div className="flex items-center gap-2">
                <Clock className="w-5 h-5 text-[#087B55]" />
                <h4 className="font-bold text-base text-[#142B45]">
                  Kontrol Status Langganan Manual (Khusus Admin Utama)
                </h4>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-semibold mb-1">Status Baru</label>
                  <select
                    value={manualStatus}
                    onChange={(e) => setManualStatus(e.target.value as SubscriptionStatus)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl bg-white"
                  >
                    {(['FREE', 'PENDING', 'ACTIVE', 'EXPIRED', 'SUSPENDED', 'CANCELLED'] as SubscriptionStatus[]).map(
                      (st) => (
                        <option key={st} value={st}>
                          {st}
                        </option>
                      )
                    )}
                  </select>
                </div>
                <div className="md:col-span-2">
                  <label className="block text-xs font-semibold mb-1">
                    Alasan Perubahan Status (Wajib Dicatat) *
                  </label>
                  <input
                    type="text"
                    required
                    value={manualReason}
                    onChange={(e) => setManualReason(e.target.value)}
                    placeholder="Contoh: Aktivasi manual setelah verifikasi bukti transfer"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl"
                  />
                </div>
              </div>
              <button
                type="submit"
                className="px-5 py-2.5 rounded-xl bg-[#142B45] text-white text-xs font-semibold cursor-pointer"
              >
                Terapkan Perubahan Status &amp; Catat ke Riwayat
              </button>
            </form>
          )}
        </div>
      )}

      {/* TAB 7: RIWAYAT TRANSAKSI & STATUS LANGGANAN */}
      {activeTab === 'history' && (
        <div className="space-y-6">
          <div className="bg-white rounded-2xl border border-[#D6A747]/40 p-6 shadow-sm">
            <div className="flex items-center gap-2 mb-4">
              <History className="w-5 h-5 text-[#087B55]" />
              <h3 className="text-lg font-bold text-[#142B45]">
                Riwayat Transaksi (Snapshot Harga &amp; Diskon Saat Transaksi)
              </h3>
            </div>

            {transactions.length === 0 ? (
              <p className="text-sm text-slate-500 py-6 text-center bg-[#F8F5EC] rounded-xl">
                Belum ada riwayat transaksi untuk sekolah ini.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500">
                      <th className="py-2.5 pr-3">Kode / ID</th>
                      <th className="py-2.5 pr-3">Paket</th>
                      <th className="py-2.5 pr-3">Harga Normal</th>
                      <th className="py-2.5 pr-3">Diskon</th>
                      <th className="py-2.5 pr-3">Total Bayar</th>
                      <th className="py-2.5 pr-3">Masa Aktif</th>
                      <th className="py-2.5">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {transactions.map((t) => (
                      <tr key={t.id}>
                        <td className="py-2.5 pr-3 font-mono">{t.transaction_code}</td>
                        <td className="py-2.5 pr-3 font-semibold">{t.plan_name_snapshot}</td>
                        <td className="py-2.5 pr-3">{formatRupiah(t.normal_price_idr)}</td>
                        <td className="py-2.5 pr-3 text-[#087B55]">
                          {formatRupiah(t.discount_amount_idr)} ({t.discount_percent_snapshot}%)
                        </td>
                        <td className="py-2.5 pr-3 font-bold">{formatRupiah(t.total_amount_idr)}</td>
                        <td className="py-2.5 pr-3">
                          {t.period_starts_at && t.period_ends_at
                            ? `${new Date(t.period_starts_at).toLocaleDateString('id-ID')} - ${new Date(
                                t.period_ends_at
                              ).toLocaleDateString('id-ID')}`
                            : `${t.duration_days_snapshot} hari`}
                        </td>
                        <td className="py-2.5">
                          <span className="px-2 py-0.5 rounded bg-emerald-100 text-[#087B55] font-semibold">
                            {t.payment_status}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="bg-white rounded-2xl border border-[#D6A747]/40 p-6 shadow-sm">
            <h3 className="text-base font-bold text-[#142B45] mb-3">
              Log Perubahan Status Langganan (Tidak Dapat Diubah oleh Admin Sekolah)
            </h3>
            {statusLogs.length === 0 ? (
              <p className="text-xs text-slate-500 py-5 text-center bg-[#F8F5EC] rounded-xl">
                Belum ada catatan perubahan status langganan.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500">
                      <th className="py-2 pr-3">Waktu</th>
                      <th className="py-2 pr-3">Status Sebelumnya</th>
                      <th className="py-2 pr-3">Status Baru</th>
                      <th className="py-2 pr-3">Peran Pelaku</th>
                      <th className="py-2">Alasan / Keterangan</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {statusLogs.map((log) => (
                      <tr key={log.id}>
                        <td className="py-2 pr-3 whitespace-nowrap text-slate-500">
                          {new Date(log.created_at).toLocaleString('id-ID')}
                        </td>
                        <td className="py-2 pr-3">{log.previous_status || '-'}</td>
                        <td className="py-2 pr-3 font-bold text-[#087B55]">{log.new_status}</td>
                        <td className="py-2 pr-3">{log.changed_by_role || 'system'}</td>
                        <td className="py-2 text-slate-700">{log.reason || '-'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 8: AUDIT LOG */}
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

const PlanEditorCard: React.FC<{
  plan: SubscriptionPlan;
  onSave: (plan: SubscriptionPlan) => void;
}> = ({ plan, onSave }) => {
  const [draft, setDraft] = useState<SubscriptionPlan>(plan);

  return (
    <div className="p-4 rounded-2xl border border-slate-200 bg-[#F8F5EC]/50 space-y-3">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div>
          <label className="block text-[11px] font-semibold mb-1">Nama Paket</label>
          <input
            type="text"
            value={draft.name}
            onChange={(e) => setDraft({ ...draft, name: e.target.value })}
            className="w-full px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
          />
        </div>
        <div>
          <label className="block text-[11px] font-semibold mb-1">Harga Normal (Rp / Integer)</label>
          <input
            type="number"
            step={1}
            min={0}
            value={draft.base_price_idr}
            onChange={(e) => setDraft({ ...draft, base_price_idr: Number(e.target.value) })}
            className="w-full px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
          />
        </div>
        <div>
          <label className="block text-[11px] font-semibold mb-1">Durasi (Bulan / Hari)</label>
          <div className="flex gap-2">
            <input
              type="number"
              min={1}
              value={draft.duration_months}
              onChange={(e) => setDraft({ ...draft, duration_months: Number(e.target.value) })}
              className="w-1/2 px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
            />
            <input
              type="number"
              min={1}
              value={draft.duration_days}
              onChange={(e) => setDraft({ ...draft, duration_days: Number(e.target.value) })}
              className="w-1/2 px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
            />
          </div>
        </div>
        <div>
          <label className="block text-[11px] font-semibold mb-1">Jenis &amp; Nilai Diskon</label>
          <div className="flex gap-2">
            <select
              value={draft.discount_type}
              onChange={(e) =>
                setDraft({ ...draft, discount_type: e.target.value as SubscriptionPlan['discount_type'] })
              }
              className="w-1/2 px-2 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
            >
              <option value="NONE">Tanpa</option>
              <option value="PERCENT">Persen (%)</option>
              <option value="FIXED">Nominal (Rp)</option>
            </select>
            <input
              type="number"
              min={0}
              value={draft.discount_value}
              onChange={(e) => setDraft({ ...draft, discount_value: Number(e.target.value) })}
              className="w-1/2 px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
            />
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <label className="inline-flex items-center gap-2 text-xs font-semibold cursor-pointer">
          <input
            type="checkbox"
            checked={draft.is_active}
            onChange={(e) => setDraft({ ...draft, is_active: e.target.checked })}
          />
          Paket Aktif Ditawarkan
        </label>
        <button
          type="button"
          onClick={() => onSave(draft)}
          className="px-4 py-2 rounded-xl bg-[#087B55] hover:bg-[#066344] text-white text-xs font-semibold cursor-pointer"
        >
          Simpan Paket
        </button>
      </div>
    </div>
  );
};

const StatCard: React.FC<{ label: string; value: string; note?: string }> = ({
  label,
  value,
  note,
}) => (
  <div className="bg-white rounded-2xl p-5 border border-[#D6A747]/40 shadow-sm">
    <p className="text-xs font-medium text-slate-500">{label}</p>
    <p className="text-2xl font-bold text-[#142B45] mt-1 break-words">{value}</p>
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
