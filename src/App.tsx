import { useEffect, useState } from 'react';
import { apiFetch, setAuthToken } from './api';
import type { AuthUser } from './types';
import { LoginView } from './components/LoginView';
import { Layout, type NavTab } from './components/Layout';
import { DashboardView } from './components/DashboardView';
import { StudentsView } from './components/StudentsView';
import { RoomsView } from './components/RoomsView';
import { FeesView } from './components/FeesView';
import { AttendanceView } from './components/AttendanceView';
import { ComplaintsView } from './components/ComplaintsView';
import { ReportsView } from './components/ReportsView';
import { UsersView } from './components/UsersView';
import { StudentPortalView } from './components/StudentPortalView';

export default function App() {
  const [bootLoading, setBootLoading] = useState(true);
  const [initialized, setInitialized] = useState(true);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');

  useEffect(() => {
    apiFetch<{ initialized: boolean }>('/api/auth/bootstrap-status')
      .then((res) => {
        setInitialized(res.initialized);
      })
      .catch(() => {
        setInitialized(true);
      })
      .finally(() => {
        setBootLoading(false);
      });
  }, []);

  const handleAuthenticated = (authedUser: AuthUser) => {
    setUser(authedUser);
    setInitialized(true);
    setActiveTab('dashboard');
  };

  const handleLogout = () => {
    setAuthToken(null);
    setUser(null);
    setActiveTab('dashboard');
  };

  if (bootLoading) {
    return (
      <div className="min-h-screen bg-white flex items-center justify-center">
        <div className="text-sm font-medium text-slate-500">Loading HavenDesk Hostel System...</div>
      </div>
    );
  }

  if (!user) {
    return <LoginView initialized={initialized} onAuthenticated={handleAuthenticated} />;
  }

  return (
    <Layout
      user={user}
      activeTab={activeTab}
      onSelectTab={setActiveTab}
      onLogout={handleLogout}
    >
      {user.role === 'student' ? (
        <StudentPortalView activeTab={activeTab} />
      ) : (
        <>
          {activeTab === 'dashboard' && <DashboardView onNavigate={setActiveTab} />}
          {activeTab === 'students' && <StudentsView userRole={user.role} />}
          {activeTab === 'rooms' && <RoomsView userRole={user.role} />}
          {activeTab === 'fees' && <FeesView />}
          {activeTab === 'attendance' && <AttendanceView />}
          {activeTab === 'complaints' && <ComplaintsView />}
          {activeTab === 'reports' && <ReportsView />}
          {activeTab === 'users' && user.role === 'admin' && <UsersView />}
        </>
      )}
    </Layout>
  );
}
