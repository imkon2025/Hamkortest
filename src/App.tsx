import React, { useEffect } from 'react';
import { AppProvider, useApp } from './context/AppContext';
import { CenterLoginPage, LoginPage, RegisterCenterPage, SuperAdminLoginPage } from './pages/AuthPages';
import { CenterAdminDashboard } from './pages/CenterAdminDashboard';
import { ExamInterface } from './pages/ExamInterface';
import { PublicWebsite } from './pages/PublicWebsite';
import { StudentDashboard } from './pages/StudentDashboard';
import { SuperAdminDashboard } from './pages/SuperAdminDashboard';
import { TeacherDashboard } from './pages/TeacherDashboard';
import type { Role } from './types/platform';

const SUPER_ADMIN_TABS = new Set([
  'dashboard',
  'centers',
  'subscriptions',
  'trials',
  'suspended',
  'plans',
  'payments',
  'users',
  'analytics',
  'logs',
  'settings',
]);

const CENTER_ADMIN_TABS = new Set([
  'dashboard',
  'students',
  'teachers',
  'groups',
  'subjects',
  'tests',
  'results',
  'analytics',
  'subscription',
  'settings',
]);

function homePathForRole(role: Role): string {
  if (role === 'super_admin') return '/super-admin/dashboard';
  if (role === 'center_admin') return '/center/dashboard';
  if (role === 'teacher') return '/teacher';
  return '/student';
}

function Redirect({ to }: { to: string }) {
  const { navigate, dict } = useApp();
  useEffect(() => {
    navigate(to);
  }, [navigate, to]);
  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center text-sm text-slate-500">
      {dict.common.loading}
    </div>
  );
}

function AccessDenied({ role, backPath }: { role: Role; backPath: string }) {
  const { navigate, dict, logout } = useApp();
  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center p-6 text-center">
      <div className="max-w-sm w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4">
        <p className="text-sm font-medium text-red-600 dark:text-red-400">
          Доступ ограничен для роли: {dict.roles[role]}
        </p>
        <div className="flex items-center justify-center gap-2">
          <button
            type="button"
            onClick={() => navigate(backPath)}
            className="px-4 py-2 rounded-lg bg-[#0943FF] text-white text-xs font-semibold"
          >
            {dict.nav.cabinet}
          </button>
          <button
            type="button"
            onClick={() => logout()}
            className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300"
          >
            {dict.nav.logout}
          </button>
        </div>
      </div>
    </div>
  );
}

function RouterView() {
  const { user, loadingAuth, route, navigate, dict } = useApp();
  const cleanRoute = route.replace(/\/+$/, '') || '/';

  if (loadingAuth) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center text-sm text-slate-500">
        {dict.common.loading}
      </div>
    );
  }

  // Protected Exam Session Route (Student only)
  if (cleanRoute.startsWith('/exam/session/')) {
    const sessionId = cleanRoute.replace('/exam/session/', '').split('/')[0];
    if (!user || user.role !== 'student') {
      return <LoginPage />;
    }
    return <ExamInterface sessionId={sessionId} />;
  }

  // ==================== ISOLATED SUPER ADMIN SYSTEM ====================
  if (cleanRoute === '/super-admin/login') {
    if (user?.role === 'super_admin') {
      return <Redirect to="/super-admin/dashboard" />;
    }
    if (user) {
      return <AccessDenied role={user.role} backPath={homePathForRole(user.role)} />;
    }
    return <SuperAdminLoginPage />;
  }

  if (cleanRoute === '/super-admin' || cleanRoute.startsWith('/super-admin/')) {
    if (!user) {
      return <Redirect to="/super-admin/login" />;
    }
    if (user.role !== 'super_admin') {
      return <AccessDenied role={user.role} backPath={homePathForRole(user.role)} />;
    }
    if (cleanRoute === '/super-admin') {
      return <Redirect to="/super-admin/dashboard" />;
    }
    const subSegment = cleanRoute.replace('/super-admin/', '').split('/')[0];
    if (!SUPER_ADMIN_TABS.has(subSegment)) {
      return <Redirect to="/super-admin/dashboard" />;
    }
    return (
      <SuperAdminDashboard
        activeTab={subSegment}
        onSelectTab={(nextTab) => navigate(`/super-admin/${nextTab}`)}
      />
    );
  }

  // ==================== EDUCATIONAL CENTERS SYSTEM ====================
  if (cleanRoute === '/center/login') {
    if (user?.role === 'center_admin') {
      return <Redirect to="/center/dashboard" />;
    }
    if (user?.role === 'teacher') {
      return <Redirect to="/teacher" />;
    }
    if (user?.role === 'student') {
      return <Redirect to="/student" />;
    }
    if (user?.role === 'super_admin') {
      return <AccessDenied role={user.role} backPath="/super-admin/dashboard" />;
    }
    return <CenterLoginPage />;
  }

  if (cleanRoute === '/center' || cleanRoute.startsWith('/center/')) {
    if (!user) {
      return <Redirect to="/center/login" />;
    }
    if (user.role !== 'center_admin') {
      return <AccessDenied role={user.role} backPath={homePathForRole(user.role)} />;
    }
    if (cleanRoute === '/center') {
      return <Redirect to="/center/dashboard" />;
    }
    const subSegment = cleanRoute.replace('/center/', '').split('/')[0];
    if (!CENTER_ADMIN_TABS.has(subSegment)) {
      return <Redirect to="/center/dashboard" />;
    }
    return (
      <CenterAdminDashboard
        activeTab={subSegment}
        onSelectTab={(nextTab) => navigate(`/center/${nextTab}`)}
      />
    );
  }

  // Teacher Workspace
  if (cleanRoute === '/teacher' || cleanRoute.startsWith('/teacher/')) {
    if (!user) return <LoginPage />;
    if (user.role !== 'teacher') {
      return <AccessDenied role={user.role} backPath={homePathForRole(user.role)} />;
    }
    return <TeacherDashboard />;
  }

  // Student Workspace
  if (cleanRoute === '/student' || cleanRoute.startsWith('/student/')) {
    if (!user) return <LoginPage />;
    if (user.role !== 'student') {
      return <AccessDenied role={user.role} backPath={homePathForRole(user.role)} />;
    }
    return <StudentDashboard />;
  }

  // Public Auth Pages
  if (cleanRoute === '/login') {
    if (user) return <Redirect to={homePathForRole(user.role)} />;
    return <LoginPage />;
  }
  if (cleanRoute === '/register-center') return <RegisterCenterPage />;

  // Public Marketing Website
  if (cleanRoute === '/features') return <PublicWebsite page="features" />;
  if (cleanRoute === '/pricing') return <PublicWebsite page="pricing" />;
  if (cleanRoute === '/about') return <PublicWebsite page="about" />;
  return <PublicWebsite page="home" />;
}

export default function App() {
  return (
    <AppProvider>
      <RouterView />
    </AppProvider>
  );
}
