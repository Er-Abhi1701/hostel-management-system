import { useState, type ReactNode } from 'react';
import {
  LayoutDashboard,
  Users,
  BedDouble,
  CreditCard,
  CalendarCheck,
  MessageSquareWarning,
  FileSpreadsheet,
  Shield,
  LogOut,
  Menu,
  X,
  Building2,
} from 'lucide-react';
import type { AuthUser } from '../types';

export type NavTab =
  | 'dashboard'
  | 'students'
  | 'rooms'
  | 'fees'
  | 'attendance'
  | 'complaints'
  | 'reports'
  | 'users';

interface LayoutProps {
  user: AuthUser;
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  onLogout: () => void;
  children: ReactNode;
}

export function Layout({ user, activeTab, onSelectTab, onLogout, children }: LayoutProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const navItems: Array<{ id: NavTab; label: string; icon: typeof LayoutDashboard; roles: Array<AuthUser['role']> }> = [
    { id: 'dashboard', label: user.role === 'student' ? 'My Overview' : 'Dashboard', icon: LayoutDashboard, roles: ['admin', 'staff', 'student'] },
    { id: 'students', label: 'Students', icon: Users, roles: ['admin', 'staff'] },
    { id: 'rooms', label: 'Rooms', icon: BedDouble, roles: ['admin', 'staff'] },
    { id: 'fees', label: user.role === 'student' ? 'My Fees' : 'Fee Management', icon: CreditCard, roles: ['admin', 'staff', 'student'] },
    { id: 'attendance', label: user.role === 'student' ? 'My Attendance' : 'Attendance', icon: CalendarCheck, roles: ['admin', 'staff', 'student'] },
    { id: 'complaints', label: 'Complaints', icon: MessageSquareWarning, roles: ['admin', 'staff', 'student'] },
    { id: 'reports', label: 'Reports & Export', icon: FileSpreadsheet, roles: ['admin', 'staff'] },
    { id: 'users', label: 'User Access', icon: Shield, roles: ['admin'] },
  ];

  const visibleNav = navItems.filter((item) => item.roles.includes(user.role));
  const currentTitle = visibleNav.find((item) => item.id === activeTab)?.label || 'Dashboard';

  const handleSelect = (tab: NavTab) => {
    onSelectTab(tab);
    setMobileMenuOpen(false);
  };

  const sidebarContent = (
    <div className="flex h-full flex-col justify-between bg-slate-50 border-r border-slate-200">
      <div>
        <div className="flex h-16 items-center gap-3 px-5 border-b border-slate-200 bg-white">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-600 text-white shrink-0">
            <Building2 className="h-4 w-4" />
          </div>
          <span className="text-base font-bold tracking-tight text-slate-900 whitespace-nowrap">
            HavenDesk
          </span>
        </div>

        <nav className="p-3 space-y-1" aria-label="Main navigation">
          {visibleNav.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelect(item.id)}
                className={`flex w-full items-center gap-3 rounded-lg px-3.5 py-2.5 text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-blue-600 text-white shadow-xs'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-white' : 'text-slate-400'}`} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>
      </div>

      <div className="border-t border-slate-200 bg-white p-4">
        <div className="mb-3">
          <p className="text-sm font-semibold text-slate-900 truncate">{user.full_name}</p>
          <p className="text-xs text-slate-500 truncate">
            {user.role.charAt(0).toUpperCase() + user.role.slice(1)} · {user.email}
          </p>
        </div>
        <button
          type="button"
          onClick={onLogout}
          className="flex w-full items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 hover:text-slate-900 transition-colors cursor-pointer"
        >
          <LogOut className="h-3.5 w-3.5" />
          <span>Sign Out</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-white flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 sticky top-0 h-screen no-print">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex no-print">
          <div
            className="fixed inset-0 bg-slate-900/30"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative z-10 w-64 max-w-[80vw] h-full bg-white shadow-xl">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              className="absolute right-3 top-4 rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
              aria-label="Close navigation menu"
            >
              <X className="h-5 w-5" />
            </button>
            {sidebarContent}
          </div>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0 bg-white">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-4 border-b border-slate-200 bg-white px-4 sm:px-6 lg:px-8 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-50 cursor-pointer"
              aria-label="Open navigation menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="hidden sm:inline text-slate-400">Hostel Portal</span>
              <span className="hidden sm:inline text-slate-300">/</span>
              <h2 className="text-base sm:text-lg font-semibold text-slate-900 truncate">
                {currentTitle}
              </h2>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <span className="hidden sm:inline text-xs font-medium text-slate-500">
              {user.role === 'admin' ? 'Administrator Access' : user.role === 'staff' ? 'Warden & Staff Access' : 'Student Portal'}
            </span>
          </div>
        </header>

        <main className="flex-1 bg-white px-4 py-6 sm:px-6 lg:px-8 max-w-[1440px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
