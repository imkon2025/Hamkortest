import {
  Activity,
  AlertTriangle,
  ArrowUpDown,
  Ban,
  Building2,
  CheckCircle2,
  Clock,
  CreditCard,
  Eye,
  FileCheck2,
  History,
  Layers,
  LayoutDashboard,
  Plus,
  Search,
  Settings,
  Shield,
  Sliders,
  Sparkles,
  Users,
} from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { subscriptionStatusTone } from '../components/CenterSubscriptionSection';
import { DashboardShell, type NavItem } from '../components/DashboardShell';
import { KpiCard, Modal, SectionCard, StatusLabel } from '../components/Primitives';
import {
  BillingSettingsModal,
  CenterDetailModal,
  CreatePlanModal,
  PaymentVerificationModal,
  PlanEditorCard,
  SubscriptionHistoryModal,
  SuspendCenterModal,
  SuspendedCentersView,
  TrialsManagementView,
} from '../components/SuperAdminSaasViews';
import { useApp } from '../context/AppContext';
import { apiRequest } from '../lib/api';
import { isSupabaseConfigured } from '../lib/supabase';
import type {
  AuditLog,
  BillingSettings,
  Organization,
  PaymentRecord,
  Plan,
  SubscriptionHistoryItem,
  SubscriptionRecord,
  UserRecord,
} from '../types/platform';

interface SuperAdminOverview {
  stats: {
    totalCenters: number;
    activeCenters: number;
    suspendedCenters: number;
    trialCenters: number;
    expiredSubscriptions: number;
    activePaidSubscriptions: number;
    pendingPaymentsCount: number;
    totalStudents: number;
    totalTeachers: number;
    totalTests: number;
    totalSessions: number;
    totalRevenue: number;
    monthlyRevenue: number;
  };
  analyticsCharts: {
    registrationsByMonth: { month: string; count: number }[];
    revenueByMonth: { month: string; revenue: number }[];
    planDistribution: { name: string; count: number }[];
    statusBreakdown: { status: string; count: number }[];
  };
  organizations: Organization[];
  subscriptions: SubscriptionRecord[];
  plans: Plan[];
  payments: PaymentRecord[];
  subscriptionHistory: SubscriptionHistoryItem[];
  billingSettings: BillingSettings;
  users: UserRecord[];
  auditLogs: AuditLog[];
  systemSettings: {
    platformName: string;
    defaultLanguage: 'ru' | 'tg' | 'en';
    maintenanceMode: boolean;
    allowPublicRegistration: boolean;
  };
}

interface SuperAdminDashboardProps {
  activeTab?: string;
  onSelectTab?: (tab: string) => void;
}

const PIE_COLORS = ['#0943FF', '#D49B27', '#10B981', '#EF4444', '#64748B'];

export function SuperAdminDashboard({ activeTab, onSelectTab }: SuperAdminDashboardProps = {}) {
  const { dict } = useApp();
  const [localTab, setLocalTab] = useState('dashboard');
  const tab = activeTab || localTab;
  const handleSelectTab = onSelectTab || setLocalTab;
  const [data, setData] = useState<SuperAdminOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'suspended'>('all');
  const [centerSubFilter, setCenterSubFilter] = useState<string>('all');
  const [centerPlanFilter, setCenterPlanFilter] = useState<string>('all');
  const [centerSort, setCenterSort] = useState<{
    key: 'name' | 'createdAt' | 'planName' | 'subscriptionStatus' | 'expiresAt' | 'students' | 'teachers';
    dir: 'asc' | 'desc';
  }>({ key: 'createdAt', dir: 'desc' });

  const [subStatusFilter, setSubStatusFilter] = useState<string>('all');
  const [payFilter, setPayFilter] = useState<'all' | 'pending' | 'approved' | 'rejected'>('all');
  const [logLevel, setLogLevel] = useState<'all' | 'info' | 'warning' | 'error'>('all');
  const [errorMsg, setErrorMsg] = useState('');

  // Modals
  const [createOrgOpen, setCreateOrgOpen] = useState(false);
  const [orgForm, setOrgForm] = useState({
    name: '',
    city: '',
    phone: '',
    email: '',
    adminName: '',
    adminUsername: '',
    adminPassword: '',
    planCode: 'pro',
    startTrial: true,
  });

  const [paymentModalOpen, setPaymentModalOpen] = useState(false);
  const [paymentForm, setPaymentForm] = useState({
    organizationId: '',
    planCode: 'pro',
    amount: 149,
    currency: 'сомони',
    periodMonths: 1,
    status: 'approved',
    provider: 'invoice',
    referenceCode: '',
  });

  const [createPlanOpen, setCreatePlanOpen] = useState(false);
  const [detailOrgId, setDetailOrgId] = useState<string | null>(null);
  const [suspendTarget, setSuspendTarget] = useState<Organization | null>(null);
  const [inspectPayment, setInspectPayment] = useState<PaymentRecord | null>(null);
  const [billingModalOpen, setBillingModalOpen] = useState(false);
  const [historyTargetOrg, setHistoryTargetOrg] = useState<{ id: string; name: string } | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<SuperAdminOverview>('/api/super-admin/overview');
      setData(res);
      setErrorMsg('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to load platform data');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const navItems: NavItem[] = [
    { id: 'dashboard', label: dict.menu.dashboard, icon: LayoutDashboard },
    { id: 'centers', label: dict.menu.centers, icon: Building2 },
    { id: 'subscriptions', label: dict.menu.subscriptions, icon: Layers },
    { id: 'trials', label: dict.menu.trials, icon: Sparkles },
    { id: 'suspended', label: dict.menu.suspendedCenters, icon: Ban },
    { id: 'plans', label: dict.menu.plans, icon: FileCheck2 },
    {
      id: 'payments',
      label:
        data && data.stats.pendingPaymentsCount > 0
          ? `${dict.menu.payments} (${data.stats.pendingPaymentsCount})`
          : dict.menu.payments,
      icon: CreditCard,
    },
    { id: 'users', label: dict.menu.users, icon: Users },
    { id: 'analytics', label: dict.menu.analytics, icon: Activity },
    { id: 'logs', label: dict.menu.activityLogs, icon: Shield },
    { id: 'settings', label: dict.menu.settings, icon: Settings },
  ];

  const toggleSort = (
    key: 'name' | 'createdAt' | 'planName' | 'subscriptionStatus' | 'expiresAt' | 'students' | 'teachers'
  ) => {
    setCenterSort((prev) =>
      prev.key === key ? { key, dir: prev.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: 'asc' }
    );
  };

  const filteredOrgs = useMemo(() => {
    if (!data) return [];
    const list = data.organizations.filter((o) => {
      const matchSearch =
        o.name.toLowerCase().includes(search.toLowerCase()) ||
        (o.city || '').toLowerCase().includes(search.toLowerCase()) ||
        (o.email || '').toLowerCase().includes(search.toLowerCase());
      const matchStatus = statusFilter === 'all' || o.status === statusFilter;
      const matchSub = centerSubFilter === 'all' || (o.subscriptionStatus || 'active') === centerSubFilter;
      const matchPlan = centerPlanFilter === 'all' || (o.planCode || 'starter') === centerPlanFilter;
      return matchSearch && matchStatus && matchSub && matchPlan;
    });

    return [...list].sort((a, b) => {
      const dir = centerSort.dir === 'asc' ? 1 : -1;
      if (centerSort.key === 'name') return a.name.localeCompare(b.name) * dir;
      if (centerSort.key === 'planName') return (a.planName || '').localeCompare(b.planName || '') * dir;
      if (centerSort.key === 'subscriptionStatus') {
        return (a.subscriptionStatus || '').localeCompare(b.subscriptionStatus || '') * dir;
      }
      if (centerSort.key === 'students') return ((a.counts?.students || 0) - (b.counts?.students || 0)) * dir;
      if (centerSort.key === 'teachers') return ((a.counts?.teachers || 0) - (b.counts?.teachers || 0)) * dir;
      if (centerSort.key === 'expiresAt') {
        const aExp = a.subscriptionEndsAt || a.trialEndsAt || '';
        const bExp = b.subscriptionEndsAt || b.trialEndsAt || '';
        return aExp.localeCompare(bExp) * dir;
      }
      return (a.createdAt || '').localeCompare(b.createdAt || '') * dir;
    });
  }, [data, search, statusFilter, centerSubFilter, centerPlanFilter, centerSort]);

  const filteredSubs = useMemo(() => {
    if (!data) return [];
    if (subStatusFilter === 'all') return data.subscriptions;
    return data.subscriptions.filter((s) => s.status === subStatusFilter);
  }, [data, subStatusFilter]);

  const filteredPayments = useMemo(() => {
    if (!data) return [];
    return data.payments.filter((p) => {
      if (payFilter === 'all') return true;
      if (payFilter === 'approved') return p.status === 'approved' || p.status === 'paid';
      return p.status === payFilter;
    });
  }, [data, payFilter]);

  const filteredUsers = useMemo(() => {
    if (!data) return [];
    return data.users.filter(
      (u) =>
        u.fullName.toLowerCase().includes(search.toLowerCase()) ||
        u.username.toLowerCase().includes(search.toLowerCase()) ||
        (u.organizationName || '').toLowerCase().includes(search.toLowerCase())
    );
  }, [data, search]);

  const handleCreateOrg = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/super-admin/organizations', {
        method: 'POST',
        body: JSON.stringify(orgForm),
      });
      setCreateOrgOpen(false);
      setOrgForm({
        name: '',
        city: '',
        phone: '',
        email: '',
        adminName: '',
        adminUsername: '',
        adminPassword: '',
        planCode: 'pro',
        startTrial: true,
      });
      loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to create organization');
    }
  };

  const handleResumeOrg = async (org: Organization) => {
    await apiRequest(`/api/super-admin/centers/${org.id}/resume`, { method: 'POST' });
    loadData();
  };

  const updatePlan = async (plan: Plan) => {
    await apiRequest(`/api/super-admin/plans/${plan.id}`, {
      method: 'PATCH',
      body: JSON.stringify(plan),
    });
    loadData();
  };

  const updateSubscription = async (
    subId: string,
    patch: Partial<SubscriptionRecord> & { extendMonths?: number; extendDays?: number }
  ) => {
    await apiRequest(`/api/super-admin/subscriptions/${subId}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
    loadData();
  };

  const handleCreatePayment = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiRequest('/api/super-admin/payments', {
      method: 'POST',
      body: JSON.stringify(paymentForm),
    });
    setPaymentModalOpen(false);
    loadData();
  };

  const toggleUserStatus = async (u: UserRecord) => {
    await apiRequest(`/api/super-admin/users/${u.id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status: u.status === 'active' ? 'suspended' : 'active' }),
    });
    loadData();
  };

  const orgChartData = useMemo(() => {
    if (!data) return [];
    return data.organizations.map((o) => ({
      name: o.name.length > 14 ? `${o.name.slice(0, 14)}…` : o.name,
      students: o.counts?.students || 0,
      teachers: o.counts?.teachers || 0,
      tests: o.counts?.tests || 0,
      sessions: o.counts?.sessions || 0,
    }));
  }, [data]);

  return (
    <DashboardShell
      navItems={navItems}
      activeTab={tab}
      onSelectTab={handleSelectTab}
      title={navItems.find((i) => i.id === tab)?.label || 'Super Admin'}
      subtitle="HAMKOR.TEST · Multi-Tenant SaaS Control Plane"
      headerActions={
        <div className="flex items-center gap-2">
          {data && data.stats.pendingPaymentsCount > 0 && tab !== 'payments' && (
            <button
              type="button"
              onClick={() => handleSelectTab('payments')}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 text-amber-800 dark:text-amber-300 text-xs font-semibold"
            >
              <Clock className="w-3.5 h-3.5" />
              <span>Чеки: {data.stats.pendingPaymentsCount}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setCreateOrgOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#0943FF] hover:bg-[#0736D6] text-white text-xs font-semibold transition-colors whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>{dict.common.add}</span>
          </button>
        </div>
      }
    >
      {errorMsg && (
        <div className="mb-4 p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
          {errorMsg}
        </div>
      )}

      {loading || !data ? (
        <div className="py-16 text-center text-sm text-slate-500">{dict.common.loading}</div>
      ) : (
        <div className="space-y-6">
          {/* OVERVIEW */}
          {tab === 'dashboard' && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <KpiCard
                  label="Всего центров"
                  value={data.stats.totalCenters}
                  sublabel={`Активных: ${data.stats.activeCenters} · Приост.: ${data.stats.suspendedCenters}`}
                  icon={Building2}
                />
                <KpiCard
                  label="Trial (14 дней)"
                  value={data.stats.trialCenters}
                  sublabel={`Истекло подписок: ${data.stats.expiredSubscriptions}`}
                  icon={Sparkles}
                />
                <KpiCard
                  label="Активные платные"
                  value={data.stats.activePaidSubscriptions}
                  sublabel={`${data.stats.totalStudents} студ. · ${data.stats.totalTeachers} преп.`}
                  icon={CheckCircle2}
                />
                <KpiCard
                  label="Ожидают проверки"
                  value={data.stats.pendingPaymentsCount}
                  sublabel="Ручные квитанции"
                  icon={AlertTriangle}
                />
                <KpiCard
                  label="Общая выручка"
                  value={`${data.stats.totalRevenue.toLocaleString()} сомони`}
                  sublabel="Подтверждённые платежи"
                  icon={CreditCard}
                />
                <KpiCard
                  label="Доход за месяц"
                  value={`${data.stats.monthlyRevenue.toLocaleString()} сомони`}
                  sublabel="Текущий календарный месяц"
                  icon={Activity}
                />
                <KpiCard
                  label={dict.menu.tests}
                  value={data.stats.totalTests}
                  sublabel={`${data.stats.totalSessions} экзаменационных сессий`}
                  icon={FileCheck2}
                />
                <KpiCard
                  label={dict.menu.students}
                  value={data.stats.totalStudents}
                  sublabel={`${data.stats.totalTeachers} преподавателей`}
                  icon={Users}
                />
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <div className="lg:col-span-6">
                  <SectionCard title="Регистрации центров по месяцам" description="Реальная статистика базы данных">
                    {data.analyticsCharts.registrationsByMonth.length === 0 ? (
                      <p className="py-12 text-center text-sm text-slate-500">{dict.common.noData}</p>
                    ) : (
                      <div className="h-64 w-full">
                        <ResponsiveContainer width="100%" height="100%">
                          <BarChart data={data.analyticsCharts.registrationsByMonth}>
                            <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                            <XAxis dataKey="month" tick={{ fontSize: 12 }} />
                            <YAxis tick={{ fontSize: 12 }} allowDecimals={false} />
                            <Tooltip />
                            <Bar dataKey="count" name="Центры" fill="#0943FF" radius={[4, 4, 0, 0]} />
                          </BarChart>
                        </ResponsiveContainer>
                      </div>
                    )}
                  </SectionCard>
                </div>

                <div className="lg:col-span-6">
                  <SectionCard title="Подтверждённая выручка по месяцам" description="Только approved/paid платежи">
                    {data.analyticsCharts.revenueByMonth.length === 0 ? (
                      <p className="py-12 text-center text-sm text-slate-500">{dict.common.noData}</p>
                    ) : (
                      <div className="h-64 w-full">
                        <ResponsiveContainer width="100%" height="100%">
                          <LineChart data={data.analyticsCharts.revenueByMonth}>
                            <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                            <XAxis dataKey="month" tick={{ fontSize: 12 }} />
                            <YAxis tick={{ fontSize: 12 }} />
                            <Tooltip />
                            <Line type="monotone" dataKey="revenue" name="Доход" stroke="#10B981" strokeWidth={2.5} />
                          </LineChart>
                        </ResponsiveContainer>
                      </div>
                    )}
                  </SectionCard>
                </div>
              </div>

              <SectionCard title={dict.menu.activityLogs}>
                <div className="space-y-2.5 max-h-64 overflow-y-auto">
                  {data.auditLogs.length === 0 ? (
                    <p className="text-sm text-slate-500 py-8 text-center">{dict.common.noData}</p>
                  ) : (
                    data.auditLogs.slice(0, 10).map((log) => (
                      <div
                        key={log.id}
                        className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100 dark:border-slate-800 last:border-0 text-xs"
                      >
                        <div>
                          <span className="font-semibold text-slate-900 dark:text-white">{log.action}</span>
                          <span className="mx-2 text-slate-400">·</span>
                          <span className="text-slate-500 dark:text-slate-400">
                            {log.actorName} · {log.organizationName}
                          </span>
                        </div>
                        <span className="font-mono text-slate-400 tabular-nums">
                          {new Date(log.createdAt).toLocaleString()}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </SectionCard>
            </>
          )}

          {/* CENTERS */}
          {tab === 'centers' && (
            <SectionCard
              title={`${dict.menu.centers} (${filteredOrgs.length})`}
              actions={
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      placeholder={dict.common.search}
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      className="pl-8 pr-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                    />
                  </div>
                  <select
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value as 'all' | 'active' | 'suspended')}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  >
                    <option value="all">Статус центра: Все</option>
                    <option value="active">{dict.common.active}</option>
                    <option value="suspended">{dict.common.suspended}</option>
                  </select>
                  <select
                    value={centerSubFilter}
                    onChange={(e) => setCenterSubFilter(e.target.value)}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  >
                    <option value="all">Подписка: Все</option>
                    <option value="trial">Trial</option>
                    <option value="active">Active</option>
                    <option value="expired">Expired</option>
                    <option value="suspended">Suspended</option>
                  </select>
                  <select
                    value={centerPlanFilter}
                    onChange={(e) => setCenterPlanFilter(e.target.value)}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  >
                    <option value="all">Тариф: Все</option>
                    {data.plans.map((p) => (
                      <option key={p.id} value={p.code}>
                        {p.nameEn}
                      </option>
                    ))}
                  </select>
                </div>
              }
            >
              {filteredOrgs.length === 0 ? (
                <div className="py-12 text-center space-y-3">
                  <p className="text-sm text-slate-500">{dict.common.noData}</p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs sm:text-sm">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500">
                        <th className="py-2.5 pr-3">
                          <button type="button" onClick={() => toggleSort('name')} className="inline-flex items-center gap-1 font-medium">
                            <span>{dict.common.name}</span>
                            <ArrowUpDown className="w-3 h-3" />
                          </button>
                        </th>
                        <th className="py-2.5 px-2">
                          <button type="button" onClick={() => toggleSort('planName')} className="inline-flex items-center gap-1 font-medium">
                            <span>Тариф</span>
                            <ArrowUpDown className="w-3 h-3" />
                          </button>
                        </th>
                        <th className="py-2.5 px-2">
                          <button type="button" onClick={() => toggleSort('subscriptionStatus')} className="inline-flex items-center gap-1 font-medium">
                            <span>Подписка</span>
                            <ArrowUpDown className="w-3 h-3" />
                          </button>
                        </th>
                        <th className="py-2.5 px-2">
                          <button type="button" onClick={() => toggleSort('expiresAt')} className="inline-flex items-center gap-1 font-medium">
                            <span>Действует до</span>
                            <ArrowUpDown className="w-3 h-3" />
                          </button>
                        </th>
                        <th className="py-2.5 px-2 text-right">
                          <button type="button" onClick={() => toggleSort('students')} className="inline-flex items-center gap-1 font-medium">
                            <span>Студ.</span>
                            <ArrowUpDown className="w-3 h-3" />
                          </button>
                        </th>
                        <th className="py-2.5 px-2 text-right">
                          <button type="button" onClick={() => toggleSort('teachers')} className="inline-flex items-center gap-1 font-medium">
                            <span>Преп.</span>
                            <ArrowUpDown className="w-3 h-3" />
                          </button>
                        </th>
                        <th className="py-2.5 px-2 text-right">Тесты</th>
                        <th className="py-2.5 pl-2 text-right">{dict.common.actions}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {filteredOrgs.map((org) => {
                        const subEnd = org.subscriptionStatus === 'trial' ? org.trialEndsAt : org.subscriptionEndsAt;
                        return (
                          <tr key={org.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                            <td className="py-3 pr-3">
                              <button
                                type="button"
                                onClick={() => setDetailOrgId(org.id)}
                                className="text-left hover:text-[#0943FF]"
                              >
                                <p className="font-semibold text-slate-900 dark:text-white">{org.name}</p>
                                <p className="text-xs text-slate-500">
                                  {org.city || '—'} · {org.email}
                                </p>
                              </button>
                            </td>
                            <td className="py-3 px-2 uppercase text-xs font-semibold text-[#0943FF]">
                              {org.planName || org.planCode}
                            </td>
                            <td className="py-3 px-2">
                              <StatusLabel
                                tone={subscriptionStatusTone(org.subscriptionStatus || 'active')}
                                text={org.subscriptionStatus || 'active'}
                              />
                            </td>
                            <td className="py-3 px-2 font-mono text-xs text-slate-500 tabular-nums">
                              {subEnd ? new Date(subEnd).toLocaleDateString() : '—'}
                            </td>
                            <td className="py-3 px-2 text-right font-mono tabular-nums">{org.counts?.students ?? 0}</td>
                            <td className="py-3 px-2 text-right font-mono tabular-nums">{org.counts?.teachers ?? 0}</td>
                            <td className="py-3 px-2 text-right font-mono tabular-nums">{org.counts?.tests ?? 0}</td>
                            <td className="py-3 pl-2 text-right">
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => setDetailOrgId(org.id)}
                                  className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-xs"
                                >
                                  Детали
                                </button>
                                {org.status === 'active' ? (
                                  <button
                                    type="button"
                                    onClick={() => setSuspendTarget(org)}
                                    className="px-2.5 py-1 rounded-md border border-red-200 dark:border-red-900 text-red-600 text-xs"
                                  >
                                    Блок
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => handleResumeOrg(org)}
                                    className="px-2.5 py-1 rounded-md border border-emerald-200 dark:border-emerald-900 text-emerald-600 text-xs"
                                  >
                                    Актив.
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </SectionCard>
          )}

          {/* SUBSCRIPTIONS */}
          {tab === 'subscriptions' && (
            <SectionCard
              title={`${dict.menu.subscriptions} (${filteredSubs.length})`}
              actions={
                <div className="flex items-center gap-1 p-0.5 bg-slate-100 dark:bg-slate-800 rounded-lg text-xs">
                  {(['all', 'trial', 'active', 'expired', 'suspended', 'cancelled'] as const).map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setSubStatusFilter(st)}
                      className={`px-2.5 py-1 rounded-md font-medium capitalize ${
                        subStatusFilter === st ? 'bg-white dark:bg-slate-900 shadow-xs text-[#0943FF]' : 'text-slate-500'
                      }`}
                    >
                      {st}
                    </button>
                  ))}
                </div>
              }
            >
              {filteredSubs.length === 0 ? (
                <p className="py-10 text-center text-sm text-slate-500">{dict.common.noData}</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs sm:text-sm">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500">
                        <th className="py-2.5 pr-3 font-medium">Центр</th>
                        <th className="py-2.5 px-2 font-medium">Тариф</th>
                        <th className="py-2.5 px-2 font-medium">{dict.common.status}</th>
                        <th className="py-2.5 px-2 font-medium">Начало</th>
                        <th className="py-2.5 px-2 font-medium">Окончание</th>
                        <th className="py-2.5 pl-2 font-medium text-right">Продление и история</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {filteredSubs.map((sub) => (
                        <tr key={sub.id}>
                          <td className="py-3 pr-3 font-semibold">{sub.organizationName}</td>
                          <td className="py-3 px-2">
                            <select
                              value={sub.planCode}
                              onChange={(e) => updateSubscription(sub.id, { planCode: e.target.value })}
                              className="px-2.5 py-1 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                            >
                              {data.plans.map((p) => (
                                <option key={p.id} value={p.code}>
                                  {p.nameEn}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="py-3 px-2">
                            <select
                              value={sub.status}
                              onChange={(e) =>
                                updateSubscription(sub.id, {
                                  status: e.target.value as SubscriptionRecord['status'],
                                })
                              }
                              className="px-2.5 py-1 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                            >
                              <option value="trial">trial</option>
                              <option value="active">active</option>
                              <option value="expired">expired</option>
                              <option value="suspended">suspended</option>
                              <option value="cancelled">cancelled</option>
                            </select>
                          </td>
                          <td className="py-3 px-2 text-xs font-mono text-slate-500 tabular-nums">
                            {new Date(sub.startsAt).toLocaleDateString()}
                          </td>
                          <td className="py-3 px-2 text-xs font-mono text-slate-500 tabular-nums">
                            {sub.status === 'trial' && sub.trialEndsAt
                              ? new Date(sub.trialEndsAt).toLocaleDateString()
                              : sub.expiresAt || sub.endsAt
                              ? new Date((sub.expiresAt || sub.endsAt)!).toLocaleDateString()
                              : '∞'}
                          </td>
                          <td className="py-3 pl-2 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => updateSubscription(sub.id, { extendMonths: 1 })}
                                className="px-2.5 py-1 rounded-md bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-emerald-700 dark:text-emerald-300 text-xs font-semibold"
                              >
                                +1 мес
                              </button>
                              <button
                                type="button"
                                onClick={() => updateSubscription(sub.id, { extendDays: 14 })}
                                className="px-2.5 py-1 rounded-md bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-900 text-[#0943FF] dark:text-blue-300 text-xs font-semibold"
                              >
                                +14 дн
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setHistoryTargetOrg({
                                    id: sub.organizationId,
                                    name: sub.organizationName,
                                  })
                                }
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-xs"
                              >
                                <History className="w-3 h-3" />
                                <span>История</span>
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </SectionCard>
          )}

          {/* TRIALS */}
          {tab === 'trials' && (
            <TrialsManagementView subscriptions={data.subscriptions} onUpdated={loadData} />
          )}

          {/* SUSPENDED */}
          {tab === 'suspended' && (
            <SuspendedCentersView
              organizations={data.organizations}
              history={data.subscriptionHistory}
              onSuspendClick={(org) => setSuspendTarget(org)}
              onResumeClick={handleResumeOrg}
            />
          )}

          {/* PLANS */}
          {tab === 'plans' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-base font-display font-semibold text-slate-900 dark:text-white">
                    Управление тарифными планами ({data.plans.length})
                  </h2>
                  <p className="text-xs text-slate-500">
                    Все изменения цен, лимитов и функций применяются немедленно на всей платформе
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setCreatePlanOpen(true)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0943FF] text-white text-xs font-semibold"
                >
                  <Plus className="w-4 h-4" />
                  <span>Создать тариф</span>
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                {data.plans.map((p) => (
                  <PlanEditorCard key={p.id} plan={p} onSave={updatePlan} />
                ))}
              </div>
            </div>
          )}

          {/* PAYMENTS */}
          {tab === 'payments' && (
            <SectionCard
              title={dict.menu.payments}
              description="Проверка загруженных квитанций, подтверждение оплат и настройка реквизитов"
              actions={
                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex items-center p-0.5 bg-slate-100 dark:bg-slate-800 rounded-lg text-xs">
                    {(
                      [
                        ['all', 'Все'],
                        ['pending', `На проверке (${data.stats.pendingPaymentsCount})`],
                        ['approved', 'Подтверждены'],
                        ['rejected', 'Отклонены'],
                      ] as const
                    ).map(([k, lbl]) => (
                      <button
                        key={k}
                        type="button"
                        onClick={() => setPayFilter(k)}
                        className={`px-2.5 py-1 rounded-md font-medium ${
                          payFilter === k ? 'bg-white dark:bg-slate-900 shadow-xs text-[#0943FF]' : 'text-slate-500'
                        }`}
                      >
                        {lbl}
                      </button>
                    ))}
                  </div>

                  <button
                    type="button"
                    onClick={() => setBillingModalOpen(true)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold"
                  >
                    <Sliders className="w-3.5 h-3.5" />
                    <span>Реквизиты оплаты</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setPaymentForm((f) => ({
                        ...f,
                        organizationId: data.organizations[0]?.id || '',
                      }));
                      setPaymentModalOpen(true);
                    }}
                    className="px-3.5 py-1.5 rounded-lg bg-[#0943FF] text-white text-xs font-semibold"
                  >
                    + Записать платёж
                  </button>
                </div>
              }
            >
              {filteredPayments.length === 0 ? (
                <p className="py-10 text-center text-sm text-slate-500">{dict.common.noData}</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs sm:text-sm">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500">
                        <th className="py-2 pr-3">Чек / Код</th>
                        <th className="py-2 px-2">Центр</th>
                        <th className="py-2 px-2">Тариф</th>
                        <th className="py-2 px-2 text-right">Сумма</th>
                        <th className="py-2 px-2">Статус</th>
                        <th className="py-2 px-2">Дата</th>
                        <th className="py-2 pl-2 text-right">{dict.common.actions}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {filteredPayments.map((pay) => {
                        const pKey = pay.status as keyof typeof dict.billing.paymentStatuses;
                        const tone =
                          pay.status === 'approved' || pay.status === 'paid'
                            ? 'success'
                            : pay.status === 'pending'
                            ? 'warning'
                            : 'danger';
                        return (
                          <tr key={pay.id}>
                            <td className="py-2.5 pr-3 font-mono text-xs">{pay.referenceCode}</td>
                            <td className="py-2.5 px-2 font-semibold">{pay.organizationName}</td>
                            <td className="py-2.5 px-2 text-xs">
                              {pay.planNameSnapshot} · {pay.periodMonths || 1} мес.
                            </td>
                            <td className="py-2.5 px-2 text-right font-mono font-semibold tabular-nums">
                              {pay.amount} {pay.currency}
                            </td>
                            <td className="py-2.5 px-2">
                              <StatusLabel tone={tone} text={dict.billing.paymentStatuses[pKey] || pay.status} />
                            </td>
                            <td className="py-2.5 px-2 text-xs font-mono text-slate-500">
                              {new Date(pay.submittedAt || pay.createdAt).toLocaleDateString()}
                            </td>
                            <td className="py-2.5 pl-2 text-right">
                              <button
                                type="button"
                                onClick={() => setInspectPayment(pay)}
                                className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold ${
                                  pay.status === 'pending'
                                    ? 'bg-[#0943FF] text-white'
                                    : 'border border-slate-200 dark:border-slate-700'
                                }`}
                              >
                                <Eye className="w-3.5 h-3.5" />
                                <span>{pay.status === 'pending' ? 'Проверить чек' : 'Открыть'}</span>
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </SectionCard>
          )}

          {/* USERS */}
          {tab === 'users' && (
            <SectionCard
              title={dict.menu.users}
              actions={
                <input
                  type="text"
                  placeholder={dict.common.search}
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                />
              }
            >
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500">
                      <th className="py-2 pr-4">Name</th>
                      <th className="py-2 px-3">Role</th>
                      <th className="py-2 px-3">Center</th>
                      <th className="py-2 px-3">Status</th>
                      <th className="py-2 pl-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {filteredUsers.map((u) => (
                      <tr key={u.id}>
                        <td className="py-2.5 pr-4">
                          <p className="font-medium">{u.fullName}</p>
                          <p className="text-xs text-slate-500">@{u.username}</p>
                        </td>
                        <td className="py-2.5 px-3 text-xs">{dict.roles[u.role]}</td>
                        <td className="py-2.5 px-3 text-xs text-slate-500">{u.organizationName || 'Platform'}</td>
                        <td className="py-2.5 px-3">
                          <StatusLabel
                            tone={u.status === 'active' ? 'success' : 'danger'}
                            text={u.status === 'active' ? dict.common.active : dict.common.suspended}
                          />
                        </td>
                        <td className="py-2.5 pl-3 text-right">
                          {u.role !== 'super_admin' && (
                            <button
                              type="button"
                              onClick={() => toggleUserStatus(u)}
                              className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-xs"
                            >
                              {u.status === 'active' ? dict.common.suspended : dict.common.active}
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </SectionCard>
          )}

          {/* ANALYTICS */}
          {tab === 'analytics' && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <SectionCard title="Распределение центров по тарифам">
                  {data.analyticsCharts.planDistribution.length === 0 ? (
                    <p className="py-12 text-center text-sm text-slate-500">{dict.common.noData}</p>
                  ) : (
                    <div className="h-72 w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <PieChart>
                          <Pie
                            data={data.analyticsCharts.planDistribution}
                            dataKey="count"
                            nameKey="name"
                            cx="50%"
                            cy="50%"
                            outerRadius={90}
                            label
                          >
                            {data.analyticsCharts.planDistribution.map((_, idx) => (
                              <Cell key={idx} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                            ))}
                          </Pie>
                          <Tooltip />
                        </PieChart>
                      </ResponsiveContainer>
                    </div>
                  )}
                </SectionCard>

                <SectionCard title="Статусы подписок">
                  {data.analyticsCharts.statusBreakdown.length === 0 ? (
                    <p className="py-12 text-center text-sm text-slate-500">{dict.common.noData}</p>
                  ) : (
                    <div className="h-72 w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={data.analyticsCharts.statusBreakdown}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                          <XAxis dataKey="status" tick={{ fontSize: 12 }} />
                          <YAxis tick={{ fontSize: 12 }} allowDecimals={false} />
                          <Tooltip />
                          <Bar dataKey="count" name="Центров" fill="#0943FF" radius={[4, 4, 0, 0]} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  )}
                </SectionCard>
              </div>

              <SectionCard title={dict.menu.analytics} description="Использование ресурсов по учебным центрам">
                {orgChartData.length === 0 ? (
                  <p className="py-12 text-center text-sm text-slate-500">{dict.common.noData}</p>
                ) : (
                  <div className="h-80 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={orgChartData}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                        <XAxis dataKey="name" tick={{ fontSize: 12 }} />
                        <YAxis tick={{ fontSize: 12 }} allowDecimals={false} />
                        <Tooltip />
                        <Bar dataKey="students" name={dict.menu.students} fill="#0943FF" radius={[4, 4, 0, 0]} />
                        <Bar dataKey="teachers" name={dict.menu.teachers} fill="#0EA5E9" radius={[4, 4, 0, 0]} />
                        <Bar dataKey="sessions" name="Сессии" fill="#D49B27" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </SectionCard>
            </div>
          )}

          {/* LOGS */}
          {tab === 'logs' && (
            <SectionCard
              title={dict.menu.activityLogs}
              actions={
                <div className="flex items-center gap-1 p-0.5 bg-slate-100 dark:bg-slate-800 rounded-lg">
                  {(['all', 'info', 'warning', 'error'] as const).map((lvl) => (
                    <button
                      key={lvl}
                      type="button"
                      onClick={() => setLogLevel(lvl)}
                      className={`px-2.5 py-1 rounded-md text-xs font-medium uppercase ${
                        logLevel === lvl ? 'bg-white dark:bg-slate-900 shadow-xs' : 'text-slate-500'
                      }`}
                    >
                      {lvl}
                    </button>
                  ))}
                </div>
              }
            >
              <div className="space-y-2 max-h-[540px] overflow-y-auto">
                {data.auditLogs
                  .filter((l) => logLevel === 'all' || l.level === logLevel)
                  .map((log) => (
                    <div
                      key={log.id}
                      className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-lg border border-slate-100 dark:border-slate-800 text-xs"
                    >
                      <div>
                        <span className="font-semibold text-slate-900 dark:text-white">{log.action}</span>
                        <span className="mx-2 text-slate-400">·</span>
                        <span className="text-slate-600 dark:text-slate-400">
                          {log.actorName} ({log.organizationName})
                        </span>
                      </div>
                      <span className="font-mono text-slate-400 tabular-nums">
                        {new Date(log.createdAt).toLocaleString()}
                      </span>
                    </div>
                  ))}
              </div>
            </SectionCard>
          )}

          {/* SETTINGS */}
          {tab === 'settings' && (
            <SectionCard title={dict.menu.settings} description="System-wide SaaS settings & Supabase integration status">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-sm">
                <div className="space-y-4">
                  <label className="flex items-center justify-between p-3 rounded-lg border border-slate-200 dark:border-slate-800">
                    <span>Allow Public Center Registration</span>
                    <input
                      type="checkbox"
                      checked={data.systemSettings.allowPublicRegistration}
                      onChange={async (e) => {
                        await apiRequest('/api/super-admin/settings', {
                          method: 'PATCH',
                          body: JSON.stringify({ allowPublicRegistration: e.target.checked }),
                        });
                        loadData();
                      }}
                    />
                  </label>
                  <label className="flex items-center justify-between p-3 rounded-lg border border-slate-200 dark:border-slate-800">
                    <span>Maintenance Mode</span>
                    <input
                      type="checkbox"
                      checked={data.systemSettings.maintenanceMode}
                      onChange={async (e) => {
                        await apiRequest('/api/super-admin/settings', {
                          method: 'PATCH',
                          body: JSON.stringify({ maintenanceMode: e.target.checked }),
                        });
                        loadData();
                      }}
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() => setBillingModalOpen(true)}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#0943FF] text-white text-xs font-semibold"
                  >
                    <Sliders className="w-4 h-4" />
                    <span>Настроить реквизиты оплаты для центров</span>
                  </button>
                </div>

                <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2 text-xs">
                  <p className="font-semibold text-slate-900 dark:text-white">Database & Supabase Integration</p>
                  <p className="text-slate-500">
                    Supabase Client Configured: {isSupabaseConfigured ? 'Connected' : 'Using Built-in Express Persistent DB'}
                  </p>
                  <p className="text-slate-500">
                    PostgreSQL + RLS Schema: <span className="font-mono">supabase/schema.sql</span>
                  </p>
                  <p className="text-slate-500">
                    SaaS Billing Migration: <span className="font-mono">supabase/migrations/20261204_saas_billing.sql</span>
                  </p>
                </div>
              </div>
            </SectionCard>
          )}
        </div>
      )}

      {/* Create Organization Modal */}
      <Modal open={createOrgOpen} onClose={() => setCreateOrgOpen(false)} title={dict.auth.registerCenterTitle}>
        <form onSubmit={handleCreateOrg} className="space-y-3 text-sm">
          <input
            type="text"
            required
            placeholder={dict.auth.centerName}
            value={orgForm.name}
            onChange={(e) => setOrgForm({ ...orgForm, name: e.target.value })}
            className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
          />
          <div className="grid grid-cols-2 gap-3">
            <input
              type="text"
              placeholder={dict.auth.city}
              value={orgForm.city}
              onChange={(e) => setOrgForm({ ...orgForm, city: e.target.value })}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
            <select
              value={orgForm.planCode}
              onChange={(e) => setOrgForm({ ...orgForm, planCode: e.target.value })}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              {(data?.plans || []).map((p) => (
                <option key={p.id} value={p.code}>
                  {p.nameEn}
                </option>
              ))}
            </select>
          </div>
          <label className="flex items-center gap-2 text-xs">
            <input
              type="checkbox"
              checked={orgForm.startTrial}
              onChange={(e) => setOrgForm({ ...orgForm, startTrial: e.target.checked })}
            />
            <span>Запустить 14-дневный бесплатный Trial тарифа Pro</span>
          </label>
          <input
            type="text"
            required
            placeholder={dict.auth.adminName}
            value={orgForm.adminName}
            onChange={(e) => setOrgForm({ ...orgForm, adminName: e.target.value })}
            className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
          />
          <div className="grid grid-cols-2 gap-3">
            <input
              type="text"
              required
              placeholder={dict.auth.username}
              value={orgForm.adminUsername}
              onChange={(e) => setOrgForm({ ...orgForm, adminUsername: e.target.value })}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
            <input
              type="password"
              required
              minLength={6}
              placeholder={dict.auth.password}
              value={orgForm.adminPassword}
              onChange={(e) => setOrgForm({ ...orgForm, adminPassword: e.target.value })}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setCreateOrgOpen(false)} className="px-4 py-2 rounded-lg border border-slate-300 text-xs">
              {dict.common.cancel}
            </button>
            <button type="submit" className="px-4 py-2 rounded-lg bg-[#0943FF] text-white text-xs font-semibold">
              {dict.common.create}
            </button>
          </div>
        </form>
      </Modal>

      {/* Record Payment Modal */}
      <Modal open={paymentModalOpen} onClose={() => setPaymentModalOpen(false)} title="Записать платёж вручную">
        <form onSubmit={handleCreatePayment} className="space-y-3 text-sm">
          <select
            required
            value={paymentForm.organizationId}
            onChange={(e) => setPaymentForm({ ...paymentForm, organizationId: e.target.value })}
            className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
          >
            {data?.organizations.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ))}
          </select>
          <div className="grid grid-cols-2 gap-3">
            <select
              value={paymentForm.planCode}
              onChange={(e) => {
                const selected = data?.plans.find((p) => p.code === e.target.value);
                setPaymentForm({
                  ...paymentForm,
                  planCode: e.target.value,
                  amount: selected ? selected.price * paymentForm.periodMonths : paymentForm.amount,
                  currency: selected?.currency || paymentForm.currency,
                });
              }}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              {data?.plans.map((p) => (
                <option key={p.id} value={p.code}>
                  {p.nameEn}
                </option>
              ))}
            </select>
            <input
              type="number"
              min={1}
              max={12}
              value={paymentForm.periodMonths}
              onChange={(e) => setPaymentForm({ ...paymentForm, periodMonths: Number(e.target.value) })}
              placeholder="Месяцев"
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <input
              type="number"
              required
              placeholder="Сумма"
              value={paymentForm.amount}
              onChange={(e) => setPaymentForm({ ...paymentForm, amount: Number(e.target.value) })}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
            />
            <input
              type="text"
              placeholder="Валюта"
              value={paymentForm.currency}
              onChange={(e) => setPaymentForm({ ...paymentForm, currency: e.target.value })}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>
          <input
            type="text"
            placeholder="Номер чека / Инвойс"
            value={paymentForm.referenceCode}
            onChange={(e) => setPaymentForm({ ...paymentForm, referenceCode: e.target.value })}
            className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
          />
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setPaymentModalOpen(false)} className="px-4 py-2 rounded-lg border border-slate-300 text-xs">
              {dict.common.cancel}
            </button>
            <button type="submit" className="px-4 py-2 rounded-lg bg-[#0943FF] text-white text-xs font-semibold">
              {dict.common.save}
            </button>
          </div>
        </form>
      </Modal>

      <CreatePlanModal open={createPlanOpen} onClose={() => setCreatePlanOpen(false)} onCreated={loadData} />

      <SuspendCenterModal org={suspendTarget} onClose={() => setSuspendTarget(null)} onConfirmed={loadData} />

      <PaymentVerificationModal
        payment={inspectPayment}
        onClose={() => setInspectPayment(null)}
        onActionCompleted={loadData}
      />

      {data && (
        <BillingSettingsModal
          open={billingModalOpen}
          onClose={() => setBillingModalOpen(false)}
          settings={data.billingSettings}
          onSaved={loadData}
        />
      )}

      <CenterDetailModal
        orgId={detailOrgId}
        onClose={() => setDetailOrgId(null)}
        onSuspendClick={(org) => setSuspendTarget(org)}
        onResumeClick={handleResumeOrg}
        onInspectPayment={(pay) => setInspectPayment(pay)}
      />

      <SubscriptionHistoryModal
        orgName={historyTargetOrg?.name || null}
        items={(data?.subscriptionHistory || []).filter(
          (h) => h.organizationId === historyTargetOrg?.id
        )}
        onClose={() => setHistoryTargetOrg(null)}
      />
    </DashboardShell>
  );
}
