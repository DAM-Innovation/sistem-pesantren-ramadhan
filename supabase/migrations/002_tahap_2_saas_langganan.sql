-- ============================================================================
-- MIGRASI TAHAP 2: MULTI-SCHOOL SAAS, PAKET LANGGANAN, TRANSAKSI & AUDIT
-- Aman & idempoten: mempertahankan struktur Tahap 1 tanpa menghapus data lama.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. Penambahan kolom jenjang & whatsapp pada schools (jika belum ada)
ALTER TABLE public.schools
  ADD COLUMN IF NOT EXISTS jenjang TEXT,
  ADD COLUMN IF NOT EXISTS whatsapp TEXT;

-- 2. Tabel Paket Langganan & Kampanye Diskon (harga disimpan sebagai BIGINT integer Rupiah)
CREATE TABLE IF NOT EXISTS public.subscription_plans (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  description TEXT,
  duration_months INT NOT NULL DEFAULT 1 CHECK (duration_months >= 1),
  duration_days INT NOT NULL DEFAULT 30 CHECK (duration_days >= 1),
  base_price_idr BIGINT NOT NULL CHECK (base_price_idr >= 0),
  discount_type TEXT NOT NULL DEFAULT 'NONE' CHECK (discount_type IN ('NONE', 'PERCENT', 'FIXED')),
  discount_value BIGINT NOT NULL DEFAULT 0 CHECK (discount_value >= 0),
  discount_starts_at TIMESTAMPTZ,
  discount_ends_at TIMESTAMPTZ,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order INT NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Seed nilai awal paket langganan (1 Bulan: Rp250.000, 2 Bulan: Rp400.000, 3 Bulan: Rp500.000)
INSERT INTO public.subscription_plans
  (code, name, description, duration_months, duration_days, base_price_idr, discount_type, discount_value, is_active, sort_order)
VALUES
  ('paket_1_bulan', 'Paket 1 Bulan', 'Akses operasional Pesantren Ramadhan selama 30 hari', 1, 30, 250000, 'NONE', 0, TRUE, 1),
  ('paket_2_bulan', 'Paket 2 Bulan', 'Akses operasional Pesantren Ramadhan selama 60 hari', 2, 60, 400000, 'NONE', 0, TRUE, 2),
  ('paket_3_bulan', 'Paket 3 Bulan', 'Akses operasional Pesantren Ramadhan selama 90 hari', 3, 90, 500000, 'NONE', 0, TRUE, 3)
ON CONFLICT (code) DO NOTHING;

-- Tabel kampanye diskon terpisah/pendukung jika diperlukan
CREATE TABLE IF NOT EXISTS public.discount_campaigns (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  discount_type TEXT NOT NULL CHECK (discount_type IN ('PERCENT', 'FIXED')),
  discount_value BIGINT NOT NULL CHECK (discount_value >= 0),
  starts_at TIMESTAMPTZ,
  ends_at TIMESTAMPTZ,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Tabel Status Langganan per Sekolah
CREATE TABLE IF NOT EXISTS public.school_subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL UNIQUE REFERENCES public.schools(id) ON DELETE CASCADE,
  plan_id UUID REFERENCES public.subscription_plans(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'FREE'
    CHECK (status IN ('FREE', 'PENDING', 'ACTIVE', 'EXPIRED', 'SUSPENDED', 'CANCELLED')),
  starts_at TIMESTAMPTZ,
  ends_at TIMESTAMPTZ,
  auto_renew BOOLEAN NOT NULL DEFAULT FALSE,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. Tabel Transaksi Langganan (menyimpan snapshot harga & diskon saat transaksi)
CREATE TABLE IF NOT EXISTS public.subscription_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  transaction_code TEXT NOT NULL UNIQUE,
  school_id UUID NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  plan_id UUID REFERENCES public.subscription_plans(id) ON DELETE SET NULL,
  plan_name_snapshot TEXT NOT NULL,
  duration_months_snapshot INT NOT NULL CHECK (duration_months_snapshot >= 1),
  duration_days_snapshot INT NOT NULL CHECK (duration_days_snapshot >= 1),
  normal_price_idr BIGINT NOT NULL CHECK (normal_price_idr >= 0),
  discount_amount_idr BIGINT NOT NULL DEFAULT 0 CHECK (discount_amount_idr >= 0),
  discount_percent_snapshot INT NOT NULL DEFAULT 0 CHECK (discount_percent_snapshot >= 0),
  total_amount_idr BIGINT NOT NULL CHECK (total_amount_idr >= 0),
  period_starts_at TIMESTAMPTZ,
  period_ends_at TIMESTAMPTZ,
  payment_status TEXT NOT NULL DEFAULT 'PENDING'
    CHECK (payment_status IN ('UNPAID', 'PENDING', 'PAID', 'FAILED', 'EXPIRED', 'REFUNDED', 'CANCELLED')),
  midtrans_order_id TEXT,
  midtrans_transaction_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  paid_at TIMESTAMPTZ
);

-- 5. Tabel Riwayat Perubahan Status Langganan (immutable untuk Admin Sekolah)
CREATE TABLE IF NOT EXISTS public.subscription_status_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  subscription_id UUID REFERENCES public.school_subscriptions(id) ON DELETE SET NULL,
  transaction_id UUID REFERENCES public.subscription_transactions(id) ON DELETE SET NULL,
  changed_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  changed_by_role TEXT,
  previous_status TEXT,
  new_status TEXT NOT NULL,
  reason TEXT,
  metadata JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 6. Tabel Log Pendaftaran Mandiri Sekolah
CREATE TABLE IF NOT EXISTS public.school_registration_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID REFERENCES public.schools(id) ON DELETE SET NULL,
  school_name TEXT NOT NULL,
  jenjang TEXT,
  npsn TEXT,
  principal_name TEXT,
  address TEXT,
  admin_name TEXT,
  admin_email TEXT NOT NULL,
  whatsapp TEXT,
  initial_status TEXT NOT NULL DEFAULT 'FREE',
  registration_source TEXT NOT NULL DEFAULT 'self_service_web',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Helper function untuk mengecek role pengguna aktif tanpa rekursi RLS
CREATE OR REPLACE FUNCTION public.has_app_role(target_codes TEXT[])
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_roles ur
    JOIN public.roles r ON r.id = ur.role_id
    WHERE ur.user_id = auth.uid()
      AND ur.is_active = TRUE
      AND r.code = ANY(target_codes)
  );
$$;

-- Helper function untuk mengambil school_id milik pengguna aktif
CREATE OR REPLACE FUNCTION public.current_user_school_id()
RETURNS UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT school_id
  FROM public.profiles
  WHERE id = auth.uid()
  LIMIT 1;
$$;

-- Fungsi aman cek keunikan email sebelum pendaftaran mandiri
CREATE OR REPLACE FUNCTION public.check_registration_email_exists(p_email TEXT)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_email TEXT := LOWER(TRIM(p_email));
  v_exists BOOLEAN;
BEGIN
  SELECT EXISTS (
    SELECT 1 FROM auth.users WHERE LOWER(email) = v_email
    UNION ALL
    SELECT 1 FROM public.profiles WHERE LOWER(email) = v_email
    UNION ALL
    SELECT 1 FROM public.school_registration_logs WHERE LOWER(admin_email) = v_email
  ) INTO v_exists;

  RETURN COALESCE(v_exists, FALSE);
END;
$$;

-- Fungsi provisi akun sekolah baru + Admin Sekolah + status FREE + log pendaftaran
CREATE OR REPLACE FUNCTION public.register_new_school_account(
  p_school_name TEXT,
  p_jenjang TEXT DEFAULT NULL,
  p_npsn TEXT DEFAULT NULL,
  p_principal_name TEXT DEFAULT NULL,
  p_admin_name TEXT DEFAULT NULL,
  p_admin_email TEXT DEFAULT NULL,
  p_whatsapp TEXT DEFAULT NULL,
  p_address TEXT DEFAULT NULL
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_school_id UUID;
  v_role_id UUID;
  v_sub_id UUID;
  v_email TEXT := LOWER(TRIM(COALESCE(p_admin_email, '')));
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Sesi pengguna tidak ditemukan.';
  END IF;

  IF public.check_registration_email_exists(v_email) AND NOT EXISTS (
    SELECT 1 FROM auth.users WHERE id = v_uid AND LOWER(email) = v_email
  ) THEN
    RAISE EXCEPTION 'Email sudah terdaftar pada akun lain.';
  END IF;

  INSERT INTO public.schools (
    name, jenjang, npsn, principal_name, email, phone, whatsapp, address, is_active
  ) VALUES (
    TRIM(p_school_name), p_jenjang, p_npsn, p_principal_name, v_email, p_whatsapp, p_whatsapp, p_address, TRUE
  )
  RETURNING id INTO v_school_id;

  INSERT INTO public.profiles (
    id, school_id, full_name, email, phone, is_active
  ) VALUES (
    v_uid, v_school_id, COALESCE(NULLIF(TRIM(p_admin_name), ''), v_email), v_email, p_whatsapp, TRUE
  )
  ON CONFLICT (id) DO UPDATE
  SET school_id = EXCLUDED.school_id,
      full_name = EXCLUDED.full_name,
      email = EXCLUDED.email,
      phone = EXCLUDED.phone,
      is_active = TRUE;

  SELECT id INTO v_role_id FROM public.roles WHERE code = 'school_admin' LIMIT 1;
  IF v_role_id IS NOT NULL THEN
    INSERT INTO public.user_roles (user_id, role_id, school_id, is_active)
    VALUES (v_uid, v_role_id, v_school_id, TRUE)
    ON CONFLICT (user_id, role_id) DO UPDATE
    SET school_id = EXCLUDED.school_id, is_active = TRUE;
  END IF;

  INSERT INTO public.school_subscriptions (school_id, status, starts_at, ends_at, notes)
  VALUES (v_school_id, 'FREE', NULL, NULL, 'Akun baru berstatus FREE, belum berlangganan berbayar.')
  ON CONFLICT (school_id) DO NOTHING
  RETURNING id INTO v_sub_id;

  INSERT INTO public.subscription_status_logs (
    school_id, subscription_id, changed_by, changed_by_role, previous_status, new_status, reason
  ) VALUES (
    v_school_id, v_sub_id, v_uid, 'school_admin', NULL, 'FREE', 'Registrasi mandiri sekolah baru'
  );

  INSERT INTO public.school_registration_logs (
    school_id, school_name, jenjang, npsn, principal_name, address, admin_name, admin_email, whatsapp, initial_status
  ) VALUES (
    v_school_id, TRIM(p_school_name), p_jenjang, p_npsn, p_principal_name, p_address, p_admin_name, v_email, p_whatsapp, 'FREE'
  );

  RETURN v_school_id;
END;
$$;

-- Log pendaftaran awal bila pengguna masih menunggu konfirmasi email
CREATE OR REPLACE FUNCTION public.log_pending_school_registration(
  p_school_name TEXT,
  p_jenjang TEXT,
  p_admin_email TEXT,
  p_whatsapp TEXT,
  p_npsn TEXT DEFAULT NULL,
  p_principal_name TEXT DEFAULT NULL,
  p_address TEXT DEFAULT NULL,
  p_admin_name TEXT DEFAULT NULL
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF public.check_registration_email_exists(p_admin_email) THEN
    RETURN;
  END IF;

  INSERT INTO public.school_registration_logs (
    school_name, jenjang, npsn, principal_name, address, admin_name, admin_email, whatsapp, initial_status, registration_source
  ) VALUES (
    TRIM(p_school_name), p_jenjang, p_npsn, p_principal_name, p_address, p_admin_name, LOWER(TRIM(p_admin_email)), p_whatsapp, 'FREE', 'pending_email_verification'
  );
END;
$$;

-- Fungsi server-side validasi harga dari database & kalkulasi masa aktif (akumulasi bila masih aktif)
CREATE OR REPLACE FUNCTION public.create_and_settle_subscription_order(
  p_school_id UUID,
  p_plan_id UUID,
  p_midtrans_order_id TEXT DEFAULT NULL,
  p_midtrans_transaction_id TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_plan RECORD;
  v_sub RECORD;
  v_now TIMESTAMPTZ := NOW();
  v_discount_active BOOLEAN := FALSE;
  v_disc_amt BIGINT := 0;
  v_disc_pct INT := 0;
  v_final_amt BIGINT;
  v_start_period TIMESTAMPTZ;
  v_end_period TIMESTAMPTZ;
  v_trx_id UUID;
  v_trx_code TEXT;
  v_prev_status TEXT;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Autentikasi wajib dilakukan.';
  END IF;

  IF NOT public.has_app_role(ARRAY['super_admin'])
     AND public.current_user_school_id() IS DISTINCT FROM p_school_id THEN
    RAISE EXCEPTION 'Akses ditolak: Anda tidak berhak memproses langganan sekolah lain.';
  END IF;

  SELECT * INTO v_plan
  FROM public.subscription_plans
  WHERE id = p_plan_id AND is_active = TRUE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Paket langganan tidak ditemukan atau tidak aktif.';
  END IF;

  -- Evaluasi diskon dari database (bukan dari input browser)
  IF v_plan.discount_type <> 'NONE' AND v_plan.discount_value > 0 THEN
    IF (v_plan.discount_starts_at IS NULL OR v_plan.discount_starts_at <= v_now)
       AND (v_plan.discount_ends_at IS NULL OR v_plan.discount_ends_at >= v_now) THEN
      v_discount_active := TRUE;
    END IF;
  END IF;

  IF v_discount_active THEN
    IF v_plan.discount_type = 'PERCENT' THEN
      v_disc_pct := LEAST(100, GREATEST(0, v_plan.discount_value::INT));
      v_disc_amt := ROUND((v_plan.base_price_idr::NUMERIC * v_disc_pct::NUMERIC) / 100)::BIGINT;
    ELSIF v_plan.discount_type = 'FIXED' THEN
      v_disc_amt := LEAST(v_plan.base_price_idr, GREATEST(0, v_plan.discount_value));
      v_disc_pct := CASE
        WHEN v_plan.base_price_idr > 0 THEN ROUND((v_disc_amt::NUMERIC / v_plan.base_price_idr::NUMERIC) * 100)::INT
        ELSE 0
      END;
    END IF;
  END IF;

  v_final_amt := GREATEST(0, v_plan.base_price_idr - v_disc_amt);

  INSERT INTO public.school_subscriptions (school_id, status)
  VALUES (p_school_id, 'FREE')
  ON CONFLICT (school_id) DO NOTHING;

  SELECT * INTO v_sub
  FROM public.school_subscriptions
  WHERE school_id = p_school_id;

  v_prev_status := COALESCE(v_sub.status, 'FREE');

  -- Jika masih ACTIVE dan belum berakhir, tambahkan durasi setelah ends_at berjalan
  IF v_sub.status = 'ACTIVE' AND v_sub.ends_at IS NOT NULL AND v_sub.ends_at > v_now THEN
    v_start_period := v_sub.ends_at;
  ELSE
    v_start_period := v_now;
  END IF;

  v_end_period := v_start_period + make_interval(days => v_plan.duration_days);
  v_trx_code := 'TRX-' || to_char(v_now, 'YYYYMMDDHH24MISS') || '-' || upper(substr(gen_random_uuid()::TEXT, 1, 6));

  INSERT INTO public.subscription_transactions (
    transaction_code, school_id, plan_id,
    plan_name_snapshot, duration_months_snapshot, duration_days_snapshot,
    normal_price_idr, discount_amount_idr, discount_percent_snapshot, total_amount_idr,
    period_starts_at, period_ends_at, payment_status,
    midtrans_order_id, midtrans_transaction_id, paid_at
  ) VALUES (
    v_trx_code, p_school_id, v_plan.id,
    v_plan.name, v_plan.duration_months, v_plan.duration_days,
    v_plan.base_price_idr, v_disc_amt, v_disc_pct, v_final_amt,
    v_start_period, v_end_period, 'PAID',
    p_midtrans_order_id, p_midtrans_transaction_id, v_now
  )
  RETURNING id INTO v_trx_id;

  UPDATE public.school_subscriptions
  SET plan_id = v_plan.id,
      status = 'ACTIVE',
      starts_at = COALESCE(
        CASE WHEN v_sub.status = 'ACTIVE' AND v_sub.starts_at IS NOT NULL AND v_sub.ends_at > v_now
          THEN v_sub.starts_at ELSE v_start_period END,
        v_start_period
      ),
      ends_at = v_end_period,
      updated_at = v_now
  WHERE school_id = p_school_id;

  INSERT INTO public.subscription_status_logs (
    school_id, subscription_id, transaction_id, changed_by, changed_by_role,
    previous_status, new_status, reason, metadata
  ) VALUES (
    p_school_id, v_sub.id, v_trx_id, v_uid, 'subscription_checkout',
    v_prev_status, 'ACTIVE',
    'Aktivasi/perpanjangan paket ' || v_plan.name || ' (' || v_trx_code || ')',
    jsonb_build_object(
      'normal_price_idr', v_plan.base_price_idr,
      'discount_amount_idr', v_disc_amt,
      'total_amount_idr', v_final_amt,
      'period_starts_at', v_start_period,
      'period_ends_at', v_end_period
    )
  );

  RETURN jsonb_build_object(
    'transaction_id', v_trx_id,
    'transaction_code', v_trx_code,
    'total_amount_idr', v_final_amt,
    'period_starts_at', v_start_period,
    'period_ends_at', v_end_period
  );
END;
$$;

-- Fungsi perubahan status langganan manual khusus Admin Utama
CREATE OR REPLACE FUNCTION public.admin_update_school_subscription_status(
  p_school_id UUID,
  p_new_status TEXT,
  p_reason TEXT
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_prev_status TEXT;
  v_sub_id UUID;
BEGIN
  IF NOT public.has_app_role(ARRAY['super_admin']) THEN
    RAISE EXCEPTION 'Hanya Admin Utama yang dapat mengubah status langganan secara manual.';
  END IF;

  IF COALESCE(TRIM(p_reason), '') = '' THEN
    RAISE EXCEPTION 'Alasan perubahan status manual wajib diisi.';
  END IF;

  IF p_new_status NOT IN ('FREE', 'PENDING', 'ACTIVE', 'EXPIRED', 'SUSPENDED', 'CANCELLED') THEN
    RAISE EXCEPTION 'Status langganan tidak valid.';
  END IF;

  INSERT INTO public.school_subscriptions (school_id, status)
  VALUES (p_school_id, 'FREE')
  ON CONFLICT (school_id) DO NOTHING;

  SELECT id, status INTO v_sub_id, v_prev_status
  FROM public.school_subscriptions
  WHERE school_id = p_school_id;

  UPDATE public.school_subscriptions
  SET status = p_new_status,
      notes = TRIM(p_reason),
      updated_at = NOW()
  WHERE school_id = p_school_id;

  INSERT INTO public.subscription_status_logs (
    school_id, subscription_id, changed_by, changed_by_role,
    previous_status, new_status, reason
  ) VALUES (
    p_school_id, v_sub_id, v_uid, 'super_admin',
    v_prev_status, p_new_status, TRIM(p_reason)
  );
END;
$$;

-- ============================================================================
-- ISOLASI DATA MULTI-SEKOLAH DENGAN ROW LEVEL SECURITY (RLS)
-- ============================================================================

GRANT SELECT, INSERT, UPDATE, DELETE ON public.subscription_plans TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.discount_campaigns TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.school_subscriptions TO authenticated;
GRANT SELECT, INSERT ON public.subscription_transactions TO authenticated;
GRANT SELECT, INSERT ON public.subscription_status_logs TO authenticated;
GRANT SELECT, INSERT ON public.school_registration_logs TO authenticated;

ALTER TABLE public.schools ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ramadan_programs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscription_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.discount_campaigns ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.school_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscription_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscription_status_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.school_registration_logs ENABLE ROW LEVEL SECURITY;

-- Kebijakan isolasi sekolah pada tabel schools
DROP POLICY IF EXISTS "schools_select_authenticated" ON public.schools;
DROP POLICY IF EXISTS "schools_manage_admin" ON public.schools;

CREATE POLICY "schools_select_scoped" ON public.schools
  FOR SELECT TO authenticated
  USING (
    public.has_app_role(ARRAY['super_admin'])
    OR id = public.current_user_school_id()
  );

CREATE POLICY "schools_insert_scoped" ON public.schools
  FOR INSERT TO authenticated
  WITH CHECK (
    public.has_app_role(ARRAY['super_admin', 'school_admin'])
  );

CREATE POLICY "schools_update_scoped" ON public.schools
  FOR UPDATE TO authenticated
  USING (
    public.has_app_role(ARRAY['super_admin'])
    OR (public.has_app_role(ARRAY['school_admin']) AND id = public.current_user_school_id())
  )
  WITH CHECK (
    public.has_app_role(ARRAY['super_admin'])
    OR (public.has_app_role(ARRAY['school_admin']) AND id = public.current_user_school_id())
  );

-- Kebijakan isolasi program Ramadhan per school_id
DROP POLICY IF EXISTS "programs_select_authenticated" ON public.ramadan_programs;
DROP POLICY IF EXISTS "programs_manage_admin" ON public.ramadan_programs;

CREATE POLICY "programs_select_scoped" ON public.ramadan_programs
  FOR SELECT TO authenticated
  USING (
    public.has_app_role(ARRAY['super_admin'])
    OR school_id = public.current_user_school_id()
  );

CREATE POLICY "programs_insert_scoped" ON public.ramadan_programs
  FOR INSERT TO authenticated
  WITH CHECK (
    public.has_app_role(ARRAY['super_admin'])
    OR (public.has_app_role(ARRAY['school_admin']) AND school_id = public.current_user_school_id())
  );

CREATE POLICY "programs_update_scoped" ON public.ramadan_programs
  FOR UPDATE TO authenticated
  USING (
    public.has_app_role(ARRAY['super_admin'])
    OR (public.has_app_role(ARRAY['school_admin']) AND school_id = public.current_user_school_id())
  )
  WITH CHECK (
    public.has_app_role(ARRAY['super_admin'])
    OR (public.has_app_role(ARRAY['school_admin']) AND school_id = public.current_user_school_id())
  );

-- Kebijakan paket langganan & diskon
DROP POLICY IF EXISTS "plans_select_authenticated" ON public.subscription_plans;
DROP POLICY IF EXISTS "plans_manage_super_admin" ON public.subscription_plans;

CREATE POLICY "plans_select_authenticated" ON public.subscription_plans
  FOR SELECT TO authenticated
  USING (TRUE);

CREATE POLICY "plans_manage_super_admin" ON public.subscription_plans
  FOR ALL TO authenticated
  USING (public.has_app_role(ARRAY['super_admin']))
  WITH CHECK (public.has_app_role(ARRAY['super_admin']));

-- Kebijakan status langganan per sekolah
DROP POLICY IF EXISTS "subscriptions_select_scoped" ON public.school_subscriptions;
CREATE POLICY "subscriptions_select_scoped" ON public.school_subscriptions
  FOR SELECT TO authenticated
  USING (
    public.has_app_role(ARRAY['super_admin'])
    OR school_id = public.current_user_school_id()
  );

-- Kebijakan transaksi per sekolah
DROP POLICY IF EXISTS "transactions_select_scoped" ON public.subscription_transactions;
CREATE POLICY "transactions_select_scoped" ON public.subscription_transactions
  FOR SELECT TO authenticated
  USING (
    public.has_app_role(ARRAY['super_admin'])
    OR school_id = public.current_user_school_id()
  );

-- Kebijakan log status langganan (read-only bagi Admin Sekolah, tidak bisa di-UPDATE/DELETE oleh non-super_admin)
DROP POLICY IF EXISTS "status_logs_select_scoped" ON public.subscription_status_logs;
CREATE POLICY "status_logs_select_scoped" ON public.subscription_status_logs
  FOR SELECT TO authenticated
  USING (
    public.has_app_role(ARRAY['super_admin'])
    OR school_id = public.current_user_school_id()
  );

-- Kebijakan log pendaftaran hanya untuk Super Admin
DROP POLICY IF EXISTS "reg_logs_select_super_admin" ON public.school_registration_logs;
CREATE POLICY "reg_logs_select_super_admin" ON public.school_registration_logs
  FOR SELECT TO authenticated
  USING (public.has_app_role(ARRAY['super_admin']));
