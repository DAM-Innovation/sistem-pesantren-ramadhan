export type AppRole =
  | 'super_admin'
  | 'school_admin'
  | 'teacher'
  | 'homeroom'
  | 'student';

export type ProgramStatus = 'draft' | 'active' | 'completed' | 'archived';

export type SubscriptionStatus =
  | 'FREE'
  | 'PENDING'
  | 'ACTIVE'
  | 'EXPIRED'
  | 'SUSPENDED'
  | 'CANCELLED';

export type PaymentStatus =
  | 'UNPAID'
  | 'PENDING'
  | 'PAID'
  | 'FAILED'
  | 'EXPIRED'
  | 'REFUNDED'
  | 'CANCELLED';

export interface School {
  id: string;
  name: string;
  jenjang?: string | null;
  npsn?: string | null;
  address?: string | null;
  city?: string | null;
  province?: string | null;
  email?: string | null;
  phone?: string | null;
  whatsapp?: string | null;
  website?: string | null;
  principal_name?: string | null;
  coordinator_name?: string | null;
  logo_url?: string | null;
  is_active: boolean;
}

export interface UserProfile {
  id: string;
  school_id?: string | null;
  full_name: string;
  email: string;
  phone?: string | null;
  avatar_url?: string | null;
  is_active: boolean;
}

export interface RamadanProgram {
  id: string;
  school_id: string;
  name: string;
  theme?: string | null;
  hijri_year: string;
  gregorian_year: number;
  start_date: string;
  end_date: string;
  status: ProgramStatus;
  description?: string | null;
  banner_url?: string | null;
}

export interface ProgramWeights {
  teacher_weight: number;
  self_weight: number;
  peer_weight: number;
  aspect_religious: number;
  aspect_worship: number;
  aspect_personal: number;
  aspect_social: number;
  aspect_family_env: number;
  aspect_reflection: number;
  peer_evaluator_count: number;
  predicate_excellent_min: number;
  predicate_good_min: number;
  predicate_fair_min: number;
  is_locked: boolean;
}

export interface SubscriptionPlan {
  id: string;
  code: string;
  name: string;
  description?: string | null;
  duration_months: number;
  duration_days: number;
  base_price_idr: number;
  discount_type: 'NONE' | 'PERCENT' | 'FIXED';
  discount_value: number;
  discount_starts_at?: string | null;
  discount_ends_at?: string | null;
  is_active: boolean;
  sort_order: number;
}

export interface SchoolSubscription {
  id: string;
  school_id: string;
  plan_id?: string | null;
  status: SubscriptionStatus;
  starts_at?: string | null;
  ends_at?: string | null;
  auto_renew?: boolean;
  notes?: string | null;
  updated_at?: string;
}

export interface SubscriptionTransaction {
  id: string;
  transaction_code: string;
  school_id: string;
  plan_id?: string | null;
  plan_name_snapshot: string;
  duration_months_snapshot: number;
  duration_days_snapshot: number;
  normal_price_idr: number;
  discount_amount_idr: number;
  discount_percent_snapshot: number;
  total_amount_idr: number;
  period_starts_at?: string | null;
  period_ends_at?: string | null;
  payment_status: PaymentStatus;
  midtrans_transaction_id?: string | null;
  midtrans_order_id?: string | null;
  created_at: string;
  paid_at?: string | null;
}

export interface SubscriptionStatusLog {
  id: string;
  school_id: string;
  subscription_id?: string | null;
  transaction_id?: string | null;
  changed_by?: string | null;
  changed_by_role?: string | null;
  previous_status?: string | null;
  new_status: string;
  reason?: string | null;
  metadata?: Record<string, unknown> | null;
  created_at: string;
}

export interface SchoolRegistrationLog {
  id: string;
  school_id?: string | null;
  school_name: string;
  jenjang?: string | null;
  admin_email: string;
  whatsapp?: string | null;
  initial_status: SubscriptionStatus;
  registration_source: string;
  created_at: string;
}

export interface AuditLogItem {
  id: string;
  actor_email: string;
  actor_role: string;
  action: string;
  entity_type: string;
  details: string;
  created_at: string;
}
