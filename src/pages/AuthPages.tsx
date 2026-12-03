import { ArrowLeft, Building2, ShieldCheck } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { BrandLogo } from '../components/BrandLogo';
import { useApp } from '../context/AppContext';
import { apiRequest } from '../lib/api';
import type { Language, Plan, UserSession } from '../types/platform';

function AuthCardShell({
  children,
}: {
  children: React.ReactNode;
}) {
  const { navigate, dict, lang, setLang } = useApp();
  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex flex-col justify-between p-4 sm:p-8">
      <div className="max-w-md w-full mx-auto flex items-center justify-between">
        <button
          type="button"
          onClick={() => navigate('/')}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>{dict.common.back}</span>
        </button>
        <div className="flex items-center gap-1 p-0.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md">
          {(['ru', 'tg', 'en'] as Language[]).map((code) => (
            <button
              key={code}
              type="button"
              onClick={() => setLang(code)}
              className={`px-2 py-0.5 rounded text-[11px] font-semibold uppercase ${
                lang === code ? 'bg-[#0943FF] text-white' : 'text-slate-500'
              }`}
            >
              {code}
            </button>
          ))}
        </div>
      </div>

      {children}

      <div className="max-w-md w-full mx-auto text-center text-xs text-slate-400">
        HAMKOR.TEST · Multi-Tenant SaaS
      </div>
    </div>
  );
}

export function LoginPage() {
  const { applyLoginSuccess, navigate, dict } = useApp();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const data = await apiRequest<{ token: string; user: UserSession }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ identifier, password }),
      });
      applyLoginSuccess(data.token, data.user);
      if (data.user.role === 'center_admin') navigate('/center/dashboard');
      else if (data.user.role === 'teacher') navigate('/teacher');
      else navigate('/student');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Login failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthCardShell>
      <div className="max-w-md w-full mx-auto bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 sm:p-8 my-8">
        <div className="mb-6">
          <BrandLogo size="lg" onClick={() => navigate('/')} />
          <h1 className="mt-5 text-xl font-display font-bold text-slate-900 dark:text-white">
            {dict.auth.loginTitle}
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{dict.auth.loginSub}</p>
        </div>

        {error && (
          <div className="mb-4 p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs font-medium text-red-700 dark:text-red-300">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              {dict.auth.identifier}
            </label>
            <input
              type="text"
              required
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#0943FF]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              {dict.auth.password}
            </label>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#0943FF]"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-2.5 px-4 rounded-lg bg-[#0943FF] hover:bg-[#0736D6] disabled:opacity-60 text-white text-sm font-semibold transition-colors"
          >
            {submitting ? dict.common.loading : dict.auth.signIn}
          </button>
        </form>

        <div className="mt-6 pt-5 border-t border-slate-200 dark:border-slate-800 flex flex-col gap-2 text-xs text-slate-500 dark:text-slate-400">
          <button
            type="button"
            onClick={() => navigate('/center/login')}
            className="text-left font-semibold text-[#0943FF] hover:underline"
          >
            {dict.auth.centerLoginLink} →
          </button>
          <button
            type="button"
            onClick={() => navigate('/register-center')}
            className="text-left font-medium text-slate-600 dark:text-slate-300 hover:underline"
          >
            {dict.nav.registerCenter} →
          </button>
        </div>
      </div>
    </AuthCardShell>
  );
}

export function CenterLoginPage() {
  const { applyLoginSuccess, navigate, dict } = useApp();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const data = await apiRequest<{ token: string; user: UserSession }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ identifier, password }),
      });
      applyLoginSuccess(data.token, data.user);
      if (data.user.role === 'center_admin') navigate('/center/dashboard');
      else if (data.user.role === 'teacher') navigate('/teacher');
      else navigate('/student');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Login failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthCardShell>
      <div className="max-w-md w-full mx-auto bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 sm:p-8 my-8">
        <div className="mb-6">
          <div className="flex items-center justify-between gap-3">
            <BrandLogo size="lg" onClick={() => navigate('/')} />
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#0943FF] dark:text-blue-400">
              <Building2 className="w-4 h-4" />
              Center Portal
            </span>
          </div>
          <h1 className="mt-5 text-xl font-display font-bold text-slate-900 dark:text-white">
            {dict.auth.centerLoginTitle}
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{dict.auth.centerLoginSub}</p>
        </div>

        {error && (
          <div className="mb-4 p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs font-medium text-red-700 dark:text-red-300">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              {dict.auth.identifier}
            </label>
            <input
              type="text"
              required
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#0943FF]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              {dict.auth.password}
            </label>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#0943FF]"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-2.5 px-4 rounded-lg bg-[#0943FF] hover:bg-[#0736D6] disabled:opacity-60 text-white text-sm font-semibold transition-colors"
          >
            {submitting ? dict.common.loading : dict.auth.signIn}
          </button>
        </form>

        <div className="mt-6 pt-5 border-t border-slate-200 dark:border-slate-800 flex flex-col gap-2 text-xs text-slate-500 dark:text-slate-400">
          <button
            type="button"
            onClick={() => navigate('/register-center')}
            className="text-left font-semibold text-[#0943FF] hover:underline"
          >
            {dict.nav.registerCenter} →
          </button>
          <button
            type="button"
            onClick={() => navigate('/login')}
            className="text-left font-medium text-slate-600 dark:text-slate-300 hover:underline"
          >
            {dict.auth.studentTeacherLoginLink} →
          </button>
        </div>
      </div>
    </AuthCardShell>
  );
}

export function RegisterCenterPage() {
  const { applyLoginSuccess, navigate, dict, lang } = useApp();
  const initialPlan = new URLSearchParams(window.location.search).get('plan');
  const [plans, setPlans] = useState<Plan[]>([]);
  const [form, setForm] = useState({
    centerName: '',
    city: '',
    phone: '',
    email: '',
    adminName: '',
    username: '',
    password: '',
    planCode: initialPlan || 'pro',
  });
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    apiRequest<{ plans: Plan[] }>('/api/public/plans')
      .then((d) => setPlans(d.plans || []))
      .catch(() => {});
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const data = await apiRequest<{ token: string; user: UserSession }>('/api/auth/register-center', {
        method: 'POST',
        body: JSON.stringify(form),
      });
      applyLoginSuccess(data.token, data.user);
      navigate('/center/dashboard');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Registration failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 p-4 sm:p-8 flex items-center justify-center">
      <div className="max-w-xl w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 sm:p-8">
        <div className="flex items-center justify-between mb-6">
          <BrandLogo size="md" onClick={() => navigate('/')} />
          <button
            type="button"
            onClick={() => navigate('/center/login')}
            className="text-xs font-semibold text-[#0943FF] hover:underline"
          >
            {dict.nav.login}
          </button>
        </div>

        <h1 className="text-2xl font-display font-bold text-slate-900 dark:text-white">
          {dict.auth.registerCenterTitle}
        </h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{dict.auth.registerCenterSub}</p>
        <div className="mt-3 p-3 rounded-xl bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900 text-xs text-[#0943FF] dark:text-blue-300 font-medium">
          {dict.billing.trialBannerTitle}
        </div>

        {error && (
          <div className="mt-4 p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs font-medium text-red-700 dark:text-red-300">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-6 grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium mb-1">{dict.auth.centerName} *</label>
            <input
              type="text"
              required
              value={form.centerName}
              onChange={(e) => setForm({ ...form, centerName: e.target.value })}
              className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">{dict.auth.city}</label>
            <input
              type="text"
              value={form.city}
              onChange={(e) => setForm({ ...form, city: e.target.value })}
              className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">{dict.auth.phone}</label>
            <input
              type="text"
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">{dict.auth.email}</label>
            <input
              type="email"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">{dict.auth.planSelect}</label>
            <select
              value={form.planCode}
              onChange={(e) => setForm({ ...form, planCode: e.target.value })}
              className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
            >
              {plans.length === 0 ? (
                <>
                  <option value="starter">Starter</option>
                  <option value="pro">Pro</option>
                  <option value="business">Business</option>
                </>
              ) : (
                plans.map((p) => (
                  <option key={p.id} value={p.code}>
                    {(lang === 'tg' ? p.nameTg : lang === 'en' ? p.nameEn : p.nameRu)} ({p.priceLabel})
                  </option>
                ))
              )}
            </select>
          </div>
          <div className="sm:col-span-2 pt-2 border-t border-slate-100 dark:border-slate-800">
            <label className="block text-xs font-medium mb-1">{dict.auth.adminName} *</label>
            <input
              type="text"
              required
              value={form.adminName}
              onChange={(e) => setForm({ ...form, adminName: e.target.value })}
              className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">{dict.auth.username} *</label>
            <input
              type="text"
              required
              value={form.username}
              onChange={(e) => setForm({ ...form, username: e.target.value })}
              className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">{dict.auth.password} (min 6) *</label>
            <input
              type="password"
              required
              minLength={6}
              value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
              className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
            />
          </div>
          <div className="sm:col-span-2 mt-2">
            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 px-4 rounded-lg bg-[#0943FF] hover:bg-[#0736D6] disabled:opacity-60 text-white text-sm font-semibold transition-colors"
            >
              {submitting ? dict.common.loading : dict.auth.createCenterBtn}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export function SuperAdminLoginPage() {
  const { applyLoginSuccess, navigate, dict } = useApp();
  const [claimed, setClaimed] = useState<boolean | null>(null);
  const [fullName, setFullName] = useState('Platform Owner');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    apiRequest<{ claimed: boolean }>('/api/super-admin/status')
      .then((d) => setClaimed(d.claimed))
      .catch(() => setClaimed(true));
  }, []);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const endpoint = claimed ? '/api/super-admin/login' : '/api/super-admin/bootstrap';
      const payload = claimed
        ? { identifier, password }
        : { fullName, email: identifier, password };
      const data = await apiRequest<{ token: string; user: UserSession }>(endpoint, {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      applyLoginSuccess(data.token, data.user);
      navigate('/super-admin/dashboard');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-4">
      <div className="max-w-md w-full bg-slate-900 border border-slate-800 rounded-2xl p-6 sm:p-8">
        <div className="flex items-center justify-between mb-6">
          <BrandLogo size="md" onClick={() => navigate('/')} />
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-400">
            <ShieldCheck className="w-4 h-4" />
            Isolated Portal
          </span>
        </div>

        <h1 className="text-xl font-display font-bold text-white">
          {claimed === false ? dict.auth.superAdminSetupTitle : dict.auth.superAdminTitle}
        </h1>
        <p className="mt-1 text-sm text-slate-400">
          {claimed === false ? dict.auth.superAdminSetupSub : dict.auth.superAdminSub}
        </p>

        {error && (
          <div className="mt-4 p-3 rounded-lg bg-red-950/60 border border-red-800 text-xs text-red-300">
            {error}
          </div>
        )}

        {claimed === null ? (
          <p className="mt-6 text-sm text-slate-400">{dict.common.loading}</p>
        ) : (
          <form onSubmit={handleLogin} className="mt-6 space-y-4">
            {!claimed && (
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">ФИО / Full Name</label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-lg border border-slate-700 bg-slate-950 text-sm text-white"
                />
              </div>
            )}
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">Email</label>
              <input
                type="email"
                required
                placeholder="admin@hamkor.test"
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-lg border border-slate-700 bg-slate-950 text-sm text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                {dict.auth.password} {!claimed ? '(min 8)' : ''}
              </label>
              <input
                type="password"
                required
                minLength={!claimed ? 8 : 1}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-lg border border-slate-700 bg-slate-950 text-sm text-white"
              />
            </div>
            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 px-4 rounded-lg bg-[#0943FF] hover:bg-[#0736D6] text-white text-sm font-semibold transition-colors"
            >
              {submitting
                ? dict.common.loading
                : claimed
                ? dict.auth.signIn
                : dict.auth.createSuperAdminBtn}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
