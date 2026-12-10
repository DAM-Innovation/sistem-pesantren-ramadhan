import React, { useState } from 'react';
import {
  Building2,
  CalendarRange,
  CreditCard,
  FileCheck2,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Scale,
  ShieldAlert,
  Tags,
  X,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { AppRole, School, SubscriptionStatus } from '../../types/database';

export type NavTab =
  | 'dashboard'
  | 'school'
  | 'programs'
  | 'weights'
  | 'plans'
  | 'subscription'
  | 'history'
  | 'audit';

interface AppLayoutProps {
  school: School;
  subscriptionStatus?: SubscriptionStatus;
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  children: React.ReactNode;
}

const ROLE_LABELS: Record<AppRole, string> = {
  super_admin: 'Super Admin / Admin Utama',
  school_admin: 'Admin Sekolah',
  teacher: 'Guru Pembimbing',
  homeroom: 'Wali Kelas',
  student: 'Siswa',
};

const STATUS_BADGE_STYLES: Record<SubscriptionStatus, string> = {
  FREE: 'bg-slate-100 text-slate-700 border-slate-300',
  PENDING: 'bg-amber-100 text-amber-900 border-amber-300',
  ACTIVE: 'bg-emerald-100 text-[#087B55] border-emerald-300',
  EXPIRED: 'bg-orange-100 text-orange-800 border-orange-300',
  SUSPENDED: 'bg-red-100 text-red-800 border-red-300',
  CANCELLED: 'bg-rose-100 text-rose-800 border-rose-300',
};

export const AppLayout: React.FC<AppLayoutProps> = ({
  school,
  subscriptionStatus = 'FREE',
  activeTab,
  onSelectTab,
  children,
}) => {
  const { user, role, isSandbox, signOut } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);

  const menuItems: { id: NavTab; label: string; icon: React.ReactNode; roles: AppRole[] }[] = [
    {
      id: 'dashboard',
      label: 'Dashboard Utama',
      icon: <LayoutDashboard className="w-4 h-4" />,
      roles: ['super_admin', 'school_admin', 'teacher', 'homeroom', 'student'],
    },
    {
      id: 'school',
      label: 'Identitas Sekolah',
      icon: <Building2 className="w-4 h-4" />,
      roles: ['super_admin', 'school_admin'],
    },
    {
      id: 'programs',
      label: 'Program Ramadhan',
      icon: <CalendarRange className="w-4 h-4" />,
      roles: ['super_admin', 'school_admin'],
    },
    {
      id: 'weights',
      label: 'Bobot Penilaian',
      icon: <Scale className="w-4 h-4" />,
      roles: ['super_admin', 'school_admin'],
    },
    {
      id: 'plans',
      label: 'Paket & Promo SaaS',
      icon: <Tags className="w-4 h-4" />,
      roles: ['super_admin'],
    },
    {
      id: 'subscription',
      label: 'Paket & Langganan',
      icon: <CreditCard className="w-4 h-4" />,
      roles: ['super_admin', 'school_admin'],
    },
    {
      id: 'history',
      label: 'Riwayat & Status',
      icon: <History className="w-4 h-4" />,
      roles: ['super_admin', 'school_admin'],
    },
    {
      id: 'audit',
      label: 'Audit Log Sistem',
      icon: <FileCheck2 className="w-4 h-4" />,
      roles: ['super_admin', 'school_admin'],
    },
  ];

  const allowedMenus = menuItems.filter((item) => role && item.roles.includes(role));

  const renderSidebarContent = () => (
    <div className="flex flex-col h-full bg-[#142B45] text-white">
      <div className="p-5 border-b border-[#D6A747]/30 flex items-center gap-3">
        <div className="w-10 h-10 rounded-xl bg-white/10 border border-[#D6A747] flex items-center justify-center overflow-hidden shrink-0">
          {school.logo_url ? (
            <img src={school.logo_url} alt="Logo" className="w-full h-full object-contain p-1" />
          ) : (
            <Moon className="w-5 h-5 text-[#D6A747]" />
          )}
        </div>
        <div className="min-w-0">
          <p className="text-xs font-bold text-[#D6A747] truncate">PESANTREN RAMADHAN</p>
          <p className="text-xs text-white/80 truncate">{school.name}</p>
        </div>
      </div>

      <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
        {allowedMenus.map((item) => {
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              onClick={() => {
                onSelectTab(item.id);
                setMobileOpen(false);
              }}
              className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition cursor-pointer ${
                active
                  ? 'bg-[#087B55] text-white border border-[#D6A747]/60 shadow-sm'
                  : 'text-white/80 hover:bg-white/10 hover:text-white'
              }`}
            >
              {item.icon}
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      <div className="p-4 border-t border-white/10 space-y-3">
        <div className="bg-white/5 rounded-xl p-3 border border-white/10">
          <p className="text-xs font-semibold text-white truncate">{user?.full_name}</p>
          <p className="text-[11px] text-[#D6A747] truncate">{role ? ROLE_LABELS[role] : '-'}</p>
        </div>
        <button
          onClick={signOut}
          className="w-full flex items-center justify-center gap-2 py-2 px-3 rounded-xl bg-red-500/20 hover:bg-red-500/30 text-red-200 text-xs font-semibold transition cursor-pointer"
        >
          <LogOut className="w-4 h-4" />
          Keluar Aplikasi
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#F8F5EC]">
      {/* Sidebar Desktop */}
      <aside className="hidden lg:block w-64 shrink-0 border-r border-[#D6A747]/30">
        {renderSidebarContent()}
      </aside>

      {/* Drawer Mobile */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="w-64 max-w-[80vw] h-full shadow-2xl">{renderSidebarContent()}</div>
          <div className="flex-1 bg-black/50" onClick={() => setMobileOpen(false)} />
        </div>
      )}

      {/* Konten Utama */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="bg-white border-b border-[#D6A747]/40 px-4 lg:px-8 py-3.5 flex items-center justify-between gap-3 sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setMobileOpen(!mobileOpen)}
              className="lg:hidden p-2 rounded-lg border border-slate-200 text-[#142B45]"
              aria-label="Buka menu navigasi"
            >
              {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-xs text-slate-500 truncate">
                <span className="truncate">{school.name}</span>
                <span>/</span>
                <span className="text-[#087B55] font-semibold capitalize">{activeTab}</span>
              </div>
              <h2 className="text-base font-bold text-[#142B45] truncate">
                {role ? ROLE_LABELS[role] : 'Portal Pengguna'}
              </h2>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {role !== 'super_admin' && (
              <span
                className={`text-xs font-semibold px-2.5 py-1 rounded-full border ${STATUS_BADGE_STYLES[subscriptionStatus]}`}
              >
                Status: {subscriptionStatus}
              </span>
            )}
            {isSandbox && (
              <div className="hidden sm:flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-100 text-amber-900 text-xs font-medium border border-amber-300">
                <ShieldAlert className="w-3.5 h-3.5" />
                <span>Mode Simulasi</span>
              </div>
            )}
          </div>
        </header>

        <main className="flex-1 p-4 lg:p-8 max-w-6xl w-full mx-auto">{children}</main>
      </div>
    </div>
  );
};
