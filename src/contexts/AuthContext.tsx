import React, { createContext, useContext, useEffect, useState } from 'react';
import { supabase, isSupabaseConfigured } from '../integrations/supabase/client';
import { AppRole, UserProfile } from '../types/database';

interface AuthContextType {
  user: UserProfile | null;
  role: AppRole | null;
  loading: boolean;
  isSandbox: boolean;
  refreshUserSession: () => Promise<void>;
  signInLive: (email: string, password: string) => Promise<{ error: string | null }>;
  signInSandbox: (role: AppRole) => void;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

const ROLE_PRIORITY: AppRole[] = [
  'super_admin',
  'school_admin',
  'teacher',
  'homeroom',
  'student',
];

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [role, setRole] = useState<AppRole | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [isSandbox, setIsSandbox] = useState<boolean>(false);

  const loadLiveProfileAndRole = async (userId: string, fallbackEmail?: string) => {
    if (!supabase) return;

    const { data: profileData } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', userId)
      .maybeSingle();

    const { data: roleRows } = await supabase
      .from('user_roles')
      .select('is_active, roles(code)')
      .eq('user_id', userId)
      .eq('is_active', true);

    const codes: AppRole[] = (roleRows || [])
      .map((r: any) => r.roles?.code as AppRole)
      .filter(Boolean);

    const resolvedRole = ROLE_PRIORITY.find((p) => codes.includes(p)) || null;

    if (!profileData || !profileData.is_active || !resolvedRole) {
      await supabase.auth.signOut();
      setUser(null);
      setRole(null);
      return;
    }

    setUser({
      id: profileData.id,
      school_id: profileData.school_id,
      full_name: profileData.full_name || fallbackEmail || 'Pengguna',
      email: profileData.email || fallbackEmail || '',
      phone: profileData.phone,
      avatar_url: profileData.avatar_url,
      is_active: profileData.is_active,
    });
    setRole(resolvedRole);
    setIsSandbox(false);
  };

  const refreshUserSession = async () => {
    if (!isSupabaseConfigured || !supabase || isSandbox) return;
    const { data } = await supabase.auth.getSession();
    if (data.session?.user) {
      await loadLiveProfileAndRole(data.session.user.id, data.session.user.email);
    }
  };

  useEffect(() => {
    let active = true;

    const initSession = async () => {
      if (!isSupabaseConfigured || !supabase) {
        if (active) setLoading(false);
        return;
      }

      const { data } = await supabase.auth.getSession();
      if (data.session?.user && active) {
        await loadLiveProfileAndRole(data.session.user.id, data.session.user.email);
      }
      if (active) setLoading(false);
    };

    initSession();

    if (isSupabaseConfigured && supabase) {
      const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
        if (session?.user) {
          loadLiveProfileAndRole(session.user.id, session.user.email);
        } else if (!isSandbox) {
          setUser(null);
          setRole(null);
        }
      });

      return () => {
        active = false;
        listener.subscription.unsubscribe();
      };
    }

    return () => {
      active = false;
    };
  }, []);

  const signInLive = async (email: string, password: string) => {
    if (!isSupabaseConfigured || !supabase) {
      return {
        error:
          'Supabase belum dikonfigurasi. Pastikan VITE_SUPABASE_URL dan VITE_SUPABASE_ANON_KEY sudah terpasang.',
      };
    }

    const { data, error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });

    if (error || !data.user) {
      return { error: error?.message || 'Gagal masuk. Periksa kembali email dan password.' };
    }

    await loadLiveProfileAndRole(data.user.id, data.user.email);
    return { error: null };
  };

  const signInSandbox = (selectedRole: AppRole) => {
    const names: Record<AppRole, string> = {
      super_admin: 'Penguji Super Admin',
      school_admin: 'Penguji Admin Sekolah',
      teacher: 'Penguji Guru Pembimbing',
      homeroom: 'Penguji Wali Kelas',
      student: 'Penguji Siswa',
    };
    setUser({
      id: `sandbox-${selectedRole}`,
      school_id: selectedRole === 'super_admin' ? null : 'sandbox-school-a',
      full_name: names[selectedRole],
      email: `${selectedRole}@sandbox.local`,
      is_active: true,
    });
    setRole(selectedRole);
    setIsSandbox(true);
  };

  const signOut = async () => {
    if (isSupabaseConfigured && supabase && !isSandbox) {
      await supabase.auth.signOut();
    }
    setUser(null);
    setRole(null);
    setIsSandbox(false);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        role,
        loading,
        isSandbox,
        refreshUserSession,
        signInLive,
        signInSandbox,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth harus digunakan di dalam AuthProvider');
  return ctx;
};
