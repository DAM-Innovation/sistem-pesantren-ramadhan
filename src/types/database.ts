export type AppRole =
  | 'super_admin'
  | 'school_admin'
  | 'teacher'
  | 'homeroom'
  | 'student';

export type ProgramStatus = 'draft' | 'active' | 'completed' | 'archived';

export interface School {
  id: string;
  name: string;
  npsn?: string | null;
  address?: string | null;
  city?: string | null;
  province?: string | null;
  email?: string | null;
  phone?: string | null;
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

export interface AuditLogItem {
  id: string;
  actor_email: string;
  actor_role: string;
  action: string;
  entity_type: string;
  details: string;
  created_at: string;
}
