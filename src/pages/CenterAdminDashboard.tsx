import {
  AlertTriangle,
  Archive,
  BarChart3,
  BookOpen,
  CheckCircle2,
  ClipboardList,
  CreditCard,
  Download,
  Edit3,
  Eye,
  FolderKanban,
  GraduationCap,
  LayoutDashboard,
  Plus,
  Search,
  Send,
  Settings,
  Sparkles,
  Trash2,
  UserCheck,
  Users,
} from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { CenterSubscriptionSection, formatLimitValue } from '../components/CenterSubscriptionSection';
import { DashboardShell, type NavItem } from '../components/DashboardShell';
import { KpiCard, Modal, SectionCard, StatusLabel } from '../components/Primitives';
import { PublishTestModal } from '../components/PublishTestModal';
import { TestBuilder } from '../components/TestBuilder';
import { useApp } from '../context/AppContext';
import { apiRequest } from '../lib/api';
import { exportResultsToExcel } from '../lib/excel';
import type {
  ExamResult,
  Group,
  Organization,
  Plan,
  Question,
  QuestionType,
  Subject,
  SubscriptionRecord,
  TeacherPermissions,
  Test,
  TestStatus,
  UserRecord,
} from '../types/platform';

export interface OrgOverviewData {
  organization: Organization;
  plan: Plan;
  subscribedPlan?: Plan;
  subscription?: SubscriptionRecord | null;
  isTrial?: boolean;
  isBlocked?: boolean;
  blockReason?: string | null;
  trialDaysRemaining?: number | null;
  subscriptionDaysRemaining?: number | null;
  usage?: {
    students: number;
    teachers: number;
    tests: number;
  };
  canExportExcel?: boolean;
  canUseAI?: boolean;
  subjects: Subject[];
  groups: Group[];
  allGroups: Group[];
  students: UserRecord[];
  teachers: UserRecord[];
  tests: Test[];
  questionBank: Question[];
  results: ExamResult[];
}

interface CenterAdminDashboardProps {
  activeTab?: string;
  onSelectTab?: (tab: string) => void;
}

export function CenterAdminDashboard({ activeTab, onSelectTab }: CenterAdminDashboardProps = {}) {
  const { dict } = useApp();
  const [localTab, setLocalTab] = useState('dashboard');
  const tab = activeTab || localTab;
  const [data, setData] = useState<OrgOverviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [search, setSearch] = useState('');

  // Tests management state
  const [builderOpen, setBuilderOpen] = useState(false);
  const [editingTest, setEditingTest] = useState<Test | null>(null);
  const [viewingTest, setViewingTest] = useState<Test | null>(null);
  const [publishingTest, setPublishingTest] = useState<Test | null>(null);
  const [deletingTest, setDeletingTest] = useState<Test | null>(null);
  const [testSearch, setTestSearch] = useState('');
  const [testSubjectFilter, setTestSubjectFilter] = useState('all');
  const [testStatusFilter, setTestStatusFilter] = useState<'all' | TestStatus>('all');
  const [testActionBusy, setTestActionBusy] = useState(false);

  // Result filters
  const [groupFilter, setGroupFilter] = useState('all');
  const [subjectFilter, setSubjectFilter] = useState('all');
  const [teacherFilter, setTeacherFilter] = useState('all');

  // Modals
  const [userModal, setUserModal] = useState<{ open: boolean; role: 'student' | 'teacher'; editing?: UserRecord }>({
    open: false,
    role: 'student',
  });
  const [userFormError, setUserFormError] = useState('');
  const [userForm, setUserForm] = useState({
    fullName: '',
    username: '',
    email: '',
    phone: '',
    password: '',
    groupIds: [] as string[],
    subjectIds: [] as string[],
    permissions: {
      canPublishTests: true,
      canDeleteOwnTests: true,
      canManualGrade: true,
      canUseAI: true,
    } as TeacherPermissions,
  });

  const [groupModal, setGroupModal] = useState<{ open: boolean; editing?: Group }>({ open: false });
  const [groupForm, setGroupForm] = useState({
    name: '',
    academicYear: '2026',
    studentIds: [] as string[],
    teacherIds: [] as string[],
    subjectIds: [] as string[],
  });

  const [subjectModal, setSubjectModal] = useState<{ open: boolean; editing?: Subject }>({ open: false });
  const [subjectForm, setSubjectForm] = useState({ name: '', code: '', description: '' });

  const [selectedStudentResults, setSelectedStudentResults] = useState<UserRecord | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<OrgOverviewData>('/api/org/overview');
      setData(res);
      setErrorMsg('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to load center data');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleSelectTab = (next: string) => {
    if (next !== 'tests') {
      setBuilderOpen(false);
      setEditingTest(null);
    }
    if (onSelectTab) onSelectTab(next);
    else setLocalTab(next);
  };

  const navItems: NavItem[] = [
    { id: 'dashboard', label: dict.menu.dashboard, icon: LayoutDashboard },
    { id: 'students', label: dict.menu.students, icon: GraduationCap },
    { id: 'teachers', label: dict.menu.teachers, icon: UserCheck },
    { id: 'groups', label: dict.menu.groups, icon: Users },
    { id: 'subjects', label: dict.menu.subjects, icon: BookOpen },
    { id: 'tests', label: dict.menu.tests, icon: ClipboardList },
    { id: 'results', label: dict.menu.results, icon: FolderKanban },
    { id: 'analytics', label: dict.menu.analytics, icon: BarChart3 },
    { id: 'subscription', label: dict.menu.mySubscription, icon: CreditCard },
    { id: 'settings', label: dict.menu.settings, icon: Settings },
  ];

  const openUserModal = (role: 'student' | 'teacher', editing?: UserRecord) => {
    setUserFormError('');
    setUserModal({ open: true, role, editing });
    const initialGroupIds =
      role === 'student'
        ? editing?.groupIds && editing.groupIds.length > 0
          ? [editing.groupIds[0]]
          : []
        : editing?.groupIds || [];
    setUserForm({
      fullName: editing?.fullName || '',
      username: editing?.username || '',
      email: editing?.email || '',
      phone: editing?.phone || '',
      password: '',
      groupIds: initialGroupIds,
      subjectIds: editing?.subjectIds || [],
      permissions: editing?.permissions || {
        canPublishTests: true,
        canDeleteOwnTests: true,
        canManualGrade: true,
        canUseAI: true,
      },
    });
  };

  const saveUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setUserFormError('');
    const availableGroups = data?.allGroups || data?.groups || [];

    if (userModal.role === 'student') {
      if (availableGroups.length === 0) {
        setUserFormError(dict.common.createGroupFirst);
        return;
      }
      if (!userForm.groupIds[0]) {
        setUserFormError(dict.common.selectGroupPlaceholder);
        return;
      }
    }

    const payload = {
      ...userForm,
      groupIds:
        userModal.role === 'student'
          ? userForm.groupIds[0]
            ? [userForm.groupIds[0]]
            : []
          : Array.from(new Set(userForm.groupIds)),
    };

    try {
      if (userModal.editing) {
        await apiRequest(`/api/org/users/${userModal.editing.id}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
      } else {
        await apiRequest('/api/org/users', {
          method: 'POST',
          body: JSON.stringify({ ...payload, role: userModal.role }),
        });
      }
      setUserModal({ open: false, role: 'student' });
      setUserFormError('');
      loadData();
    } catch (err) {
      setUserFormError(err instanceof Error ? err.message : 'Failed to save user');
    }
  };

  const deleteUser = async (id: string) => {
    await apiRequest(`/api/org/users/${id}`, { method: 'DELETE' });
    loadData();
  };

  const openGroupModal = (editing?: Group) => {
    setGroupModal({ open: true, editing });
    setGroupForm({
      name: editing?.name || '',
      academicYear: editing?.academicYear || '2026',
      studentIds: editing?.studentIds || [],
      teacherIds: editing?.teacherIds || [],
      subjectIds: editing?.subjectIds || [],
    });
  };

  const saveGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (groupModal.editing) {
      await apiRequest(`/api/org/groups/${groupModal.editing.id}`, {
        method: 'PATCH',
        body: JSON.stringify(groupForm),
      });
    } else {
      await apiRequest('/api/org/groups', {
        method: 'POST',
        body: JSON.stringify(groupForm),
      });
    }
    setGroupModal({ open: false });
    loadData();
  };

  const saveSubject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (subjectModal.editing) {
      await apiRequest(`/api/org/subjects/${subjectModal.editing.id}`, {
        method: 'PATCH',
        body: JSON.stringify(subjectForm),
      });
    } else {
      await apiRequest('/api/org/subjects', {
        method: 'POST',
        body: JSON.stringify(subjectForm),
      });
    }
    setSubjectModal({ open: false });
    loadData();
  };

  const filteredResults = useMemo(() => {
    if (!data) return [];
    const testCreatorMap = new Map(data.tests.map((t) => [t.id, t.createdBy]));
    return data.results.filter((r) => {
      const mGroup = groupFilter === 'all' || (r.groupNames || []).includes(groupFilter);
      const mSubj = subjectFilter === 'all' || r.subjectName === subjectFilter;
      const mTeacher = teacherFilter === 'all' || testCreatorMap.get(r.testId) === teacherFilter;
      const mSearch =
        (r.studentName || '').toLowerCase().includes(search.toLowerCase()) ||
        (r.testTitle || '').toLowerCase().includes(search.toLowerCase());
      return mGroup && mSubj && mTeacher && mSearch;
    });
  }, [data, groupFilter, subjectFilter, teacherFilter, search]);

  const filteredTests = useMemo(() => {
    if (!data) return [];
    const q = testSearch.trim().toLowerCase();
    return data.tests.filter((t) => {
      const mTitle = !q || t.title.toLowerCase().includes(q) || (t.topic || '').toLowerCase().includes(q);
      const mSubj = testSubjectFilter === 'all' || (t.subjectId || '') === testSubjectFilter;
      const mStatus = testStatusFilter === 'all' || t.status === testStatusFilter;
      return mTitle && mSubj && mStatus;
    });
  }, [data, testSearch, testSubjectFilter, testStatusFilter]);

  const updateTestStatus = async (testId: string, status: TestStatus, assignedGroupIds?: string[]) => {
    setTestActionBusy(true);
    try {
      const bodyPayload: { status: TestStatus; assignedGroupIds?: string[] } = { status };
      if (assignedGroupIds) {
        bodyPayload.assignedGroupIds = Array.from(new Set(assignedGroupIds));
      }
      await apiRequest(`/api/tests/${testId}`, {
        method: 'PUT',
        body: JSON.stringify(bodyPayload),
      });
      if (viewingTest?.id === testId) {
        setViewingTest((prev) =>
          prev
            ? {
                ...prev,
                status,
                assignedGroupIds: assignedGroupIds ? Array.from(new Set(assignedGroupIds)) : prev.assignedGroupIds,
              }
            : null
        );
      }
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update test status');
    } finally {
      setTestActionBusy(false);
    }
  };

  const confirmPublishTest = async (chosenGroupIds: string[]) => {
    if (!publishingTest) return;
    await updateTestStatus(publishingTest.id, 'published', chosenGroupIds);
    setPublishingTest(null);
  };

  const confirmDeleteTest = async () => {
    if (!deletingTest) return;
    setTestActionBusy(true);
    try {
      await apiRequest(`/api/tests/${deletingTest.id}`, { method: 'DELETE' });
      if (viewingTest?.id === deletingTest.id) setViewingTest(null);
      setDeletingTest(null);
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to delete test');
    } finally {
      setTestActionBusy(false);
    }
  };

  const renderTestStatus = (status: TestStatus) => {
    const tone =
      status === 'published'
        ? 'success'
        : status === 'draft'
        ? 'warning'
        : status === 'completed'
        ? 'primary'
        : 'neutral';
    const text =
      status === 'published'
        ? dict.common.published
        : status === 'draft'
        ? dict.common.draft
        : status === 'completed'
        ? dict.common.completed
        : dict.common.archived;
    return <StatusLabel tone={tone} text={text} />;
  };

  const groupComparisonData = useMemo(() => {
    if (!data) return [];
    return data.groups.map((g) => {
      const grpResults = data.results.filter((r) => g.studentIds.includes(r.studentId));
      const avg =
        grpResults.length > 0
          ? Number((grpResults.reduce((s, r) => s + r.percentage, 0) / grpResults.length).toFixed(1))
          : 0;
      return {
        name: g.name,
        avgScore: avg,
        attempts: grpResults.length,
      };
    });
  }, [data]);

  return (
    <DashboardShell
      navItems={navItems}
      activeTab={tab}
      onSelectTab={handleSelectTab}
      title={navItems.find((i) => i.id === tab)?.label || dict.roles.center_admin}
      subtitle={data ? `${data.organization.name} · ${data.plan.nameEn} Plan` : undefined}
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
          {tab !== 'subscription' && data.isBlocked && (
            <div className="p-4 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 flex flex-wrap items-center justify-between gap-3 text-xs text-red-800 dark:text-red-300">
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold">{dict.billing.expiredBannerTitle}</p>
                  <p className="mt-0.5">{data.blockReason || dict.billing.expiredBannerDesc}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => handleSelectTab('subscription')}
                className="px-3.5 py-2 rounded-lg bg-[#0943FF] text-white font-semibold shrink-0"
              >
                {dict.billing.choosePlan}
              </button>
            </div>
          )}

          {tab !== 'subscription' && data.isTrial && !data.isBlocked && (
            <div className="p-3.5 rounded-xl bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-800 dark:text-slate-200">
              <div className="flex items-center gap-2.5">
                <Sparkles className="w-4 h-4 text-[#0943FF] shrink-0" />
                <span>
                  <strong className="text-[#0943FF] dark:text-blue-400">{dict.billing.trialBannerTitle}</strong> ·{' '}
                  {dict.billing.trialBannerDays}{' '}
                  <strong className="font-mono tabular-nums">{data.trialDaysRemaining ?? 0}</strong>
                </span>
              </div>
              <button
                type="button"
                onClick={() => handleSelectTab('subscription')}
                className="px-3 py-1.5 rounded-lg bg-[#0943FF] text-white font-semibold shrink-0"
              >
                {dict.menu.mySubscription}
              </button>
            </div>
          )}
          {tab === 'dashboard' && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
                <KpiCard label={dict.menu.students} value={data.students.length} icon={GraduationCap} />
                <KpiCard label={dict.menu.teachers} value={data.teachers.length} icon={UserCheck} />
                <KpiCard label={dict.menu.groups} value={data.groups.length} icon={Users} />
                <KpiCard label={dict.menu.subjects} value={data.subjects.length} icon={BookOpen} />
                <KpiCard label={dict.menu.tests} value={data.tests.length} icon={ClipboardList} />
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <div className="lg:col-span-7">
                  <SectionCard title={dict.menu.analytics} description="Средний балл по группам (%)">
                    {groupComparisonData.length === 0 ? (
                      <p className="py-12 text-center text-sm text-slate-500">{dict.common.noData}</p>
                    ) : (
                      <div className="h-72 w-full">
                        <ResponsiveContainer width="100%" height="100%">
                          <BarChart data={groupComparisonData}>
                            <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                            <XAxis dataKey="name" tick={{ fontSize: 12 }} />
                            <YAxis domain={[0, 100]} tick={{ fontSize: 12 }} />
                            <Tooltip />
                            <Bar dataKey="avgScore" name="Avg %" fill="#0943FF" radius={[4, 4, 0, 0]} />
                          </BarChart>
                        </ResponsiveContainer>
                      </div>
                    )}
                  </SectionCard>
                </div>

                <div className="lg:col-span-5">
                  <SectionCard title={dict.menu.results}>
                    {data.results.length === 0 ? (
                      <p className="py-12 text-center text-sm text-slate-500">{dict.common.noData}</p>
                    ) : (
                      <div className="space-y-3 max-h-72 overflow-y-auto">
                        {data.results.slice(0, 8).map((r) => (
                          <div key={r.id} className="flex items-center justify-between pb-2.5 border-b border-slate-100 dark:border-slate-800 last:border-0 text-xs">
                            <div className="min-w-0 pr-2">
                              <p className="font-semibold text-slate-900 dark:text-white truncate">{r.studentName}</p>
                              <p className="text-slate-500 truncate">{r.testTitle}</p>
                            </div>
                            <span className="font-mono font-semibold tabular-nums text-[#0943FF]">
                              {r.percentage}%
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </SectionCard>
                </div>
              </div>
            </>
          )}

          {tab === 'students' && (
            <SectionCard
              title={`${dict.menu.students} (${data.students.length} / ${formatLimitValue(data.plan.maxStudents, data.plan.maxStudents < 0, '∞')})`}
              actions={
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    placeholder={dict.common.search}
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => openUserModal('student')}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#0943FF] text-white text-xs font-semibold"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{dict.common.add}</span>
                  </button>
                </div>
              }
            >
              {data.students.length === 0 ? (
                <p className="py-10 text-center text-sm text-slate-500">{dict.common.noData}</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-sm">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500">
                        <th className="py-2 pr-4">ФИО / Логин</th>
                        <th className="py-2 px-3">{dict.menu.groups}</th>
                        <th className="py-2 px-3">{dict.common.status}</th>
                        <th className="py-2 pl-3 text-right">{dict.common.actions}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {data.students
                        .filter(
                          (s) =>
                            s.fullName.toLowerCase().includes(search.toLowerCase()) ||
                            s.username.toLowerCase().includes(search.toLowerCase())
                        )
                        .map((st) => {
                          const grpNames = data.groups
                            .filter((g) => g.studentIds.includes(st.id))
                            .map((g) => g.name)
                            .join(', ');
                          return (
                            <tr key={st.id}>
                              <td className="py-2.5 pr-4">
                                <p className="font-semibold">{st.fullName}</p>
                                <p className="text-xs text-slate-500 font-mono">@{st.username}</p>
                              </td>
                              <td className="py-2.5 px-3 text-xs text-slate-600 dark:text-slate-400">
                                {grpNames || '—'}
                              </td>
                              <td className="py-2.5 px-3">
                                <StatusLabel
                                  tone={st.status === 'active' ? 'success' : 'danger'}
                                  text={st.status === 'active' ? dict.common.active : dict.common.suspended}
                                />
                              </td>
                              <td className="py-2.5 pl-3 text-right space-x-2">
                                <button
                                  type="button"
                                  onClick={() => setSelectedStudentResults(st)}
                                  className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-xs"
                                >
                                  {dict.menu.results}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => openUserModal('student', st)}
                                  className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-xs"
                                >
                                  {dict.common.edit}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => deleteUser(st.id)}
                                  className="p-1.5 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 rounded-md"
                                  aria-label={dict.common.delete}
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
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

          {tab === 'teachers' && (
            <SectionCard
              title={`${dict.menu.teachers} (${data.teachers.length} / ${formatLimitValue(data.plan.maxTeachers, data.plan.maxTeachers < 0, '∞')})`}
              actions={
                <button
                  type="button"
                  onClick={() => openUserModal('teacher')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#0943FF] text-white text-xs font-semibold"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{dict.common.add}</span>
                </button>
              }
            >
              {data.teachers.length === 0 ? (
                <p className="py-10 text-center text-sm text-slate-500">{dict.common.noData}</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-sm">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500">
                        <th className="py-2 pr-4">ФИО / Логин</th>
                        <th className="py-2 px-3">{dict.menu.subjects}</th>
                        <th className="py-2 px-3">Permissions</th>
                        <th className="py-2 pl-3 text-right">{dict.common.actions}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {data.teachers.map((t) => (
                        <tr key={t.id}>
                          <td className="py-2.5 pr-4">
                            <p className="font-semibold">{t.fullName}</p>
                            <p className="text-xs text-slate-500 font-mono">@{t.username}</p>
                          </td>
                          <td className="py-2.5 px-3 text-xs text-slate-600 dark:text-slate-400">
                            {(t.subjectIds || [])
                              .map((sid) => data.subjects.find((s) => s.id === sid)?.name)
                              .filter(Boolean)
                              .join(', ') || '—'}
                          </td>
                          <td className="py-2.5 px-3 text-xs text-slate-500">
                            {[
                              t.permissions.canPublishTests && 'Publish',
                              t.permissions.canManualGrade && 'Grade',
                              t.permissions.canUseAI && 'AI',
                            ]
                              .filter(Boolean)
                              .join(' · ') || 'Restricted'}
                          </td>
                          <td className="py-2.5 pl-3 text-right space-x-2">
                            <button
                              type="button"
                              onClick={() => openUserModal('teacher', t)}
                              className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-xs"
                            >
                              {dict.common.edit}
                            </button>
                            <button
                              type="button"
                              onClick={() => deleteUser(t.id)}
                              className="p-1.5 text-red-600 hover:bg-red-50 rounded-md"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </SectionCard>
          )}

          {tab === 'groups' && (
            <SectionCard
              title={dict.menu.groups}
              actions={
                <button
                  type="button"
                  onClick={() => openGroupModal()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#0943FF] text-white text-xs font-semibold"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{dict.common.create}</span>
                </button>
              }
            >
              {data.groups.length === 0 ? (
                <p className="py-10 text-center text-sm text-slate-500">{dict.common.noData}</p>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {data.groups.map((g) => {
                    const memberStudents = data.students.filter((st) => g.studentIds.includes(st.id));
                    return (
                      <div key={g.id} className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2.5 flex flex-col justify-between">
                        <div className="space-y-2">
                          <div className="flex items-center justify-between">
                            <h3 className="font-semibold text-slate-900 dark:text-white">{g.name}</h3>
                            <span className="text-xs font-mono text-slate-500">{g.academicYear}</span>
                          </div>
                          <p className="text-xs text-slate-500">
                            {dict.menu.students}: <span className="font-mono font-semibold">{memberStudents.length}</span> ·{' '}
                            {dict.menu.teachers}: <span className="font-mono font-semibold">{g.teacherIds.length}</span>
                          </p>
                          {memberStudents.length > 0 && (
                            <div className="pt-1 border-t border-slate-100 dark:border-slate-800 space-y-1 max-h-28 overflow-y-auto">
                              {memberStudents.map((st) => (
                                <p key={st.id} className="text-xs text-slate-600 dark:text-slate-300 truncate">
                                  • {st.fullName}
                                </p>
                              ))}
                            </div>
                          )}
                        </div>
                        <div className="pt-2 flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => openGroupModal(g)}
                            className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-xs"
                          >
                            {dict.common.edit}
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              await apiRequest(`/api/org/groups/${g.id}`, { method: 'DELETE' });
                              loadData();
                            }}
                            className="p-1.5 text-red-600 rounded-md hover:bg-red-50"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </SectionCard>
          )}

          {tab === 'subjects' && (
            <SectionCard
              title={dict.menu.subjects}
              actions={
                <button
                  type="button"
                  onClick={() => {
                    setSubjectModal({ open: true });
                    setSubjectForm({ name: '', code: '', description: '' });
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#0943FF] text-white text-xs font-semibold"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{dict.common.create}</span>
                </button>
              }
            >
              {data.subjects.length === 0 ? (
                <p className="py-10 text-center text-sm text-slate-500">{dict.common.noData}</p>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {data.subjects.map((s) => (
                    <div key={s.id} className="py-3 flex items-center justify-between gap-4">
                      <div>
                        <p className="font-semibold text-sm">{s.name}</p>
                        <p className="text-xs text-slate-500">
                          {s.code ? `${s.code} · ` : ''}
                          {s.description || '—'}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setSubjectModal({ open: true, editing: s });
                            setSubjectForm({ name: s.name, code: s.code, description: s.description });
                          }}
                          className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-xs"
                        >
                          {dict.common.edit}
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await apiRequest(`/api/org/subjects/${s.id}`, { method: 'DELETE' });
                            loadData();
                          }}
                          className="p-1.5 text-red-600 rounded-md hover:bg-red-50"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </SectionCard>
          )}

          {tab === 'tests' && (
            builderOpen ? (
              <TestBuilder
                initialTest={editingTest}
                subjects={data.subjects}
                groups={data.allGroups || data.groups}
                questionBank={data.questionBank || []}
                canPublish={true}
                onSaved={() => {
                  setBuilderOpen(false);
                  setEditingTest(null);
                  loadData();
                }}
                onCancel={() => {
                  setBuilderOpen(false);
                  setEditingTest(null);
                }}
              />
            ) : (
              <SectionCard
                title={`${dict.menu.tests} (${data.tests.length} / ${formatLimitValue(data.plan.maxTests, data.plan.unlimitedTests, '∞')})`}
                description="Управление тестами центра, публикация по группам и контроль статусов"
                actions={
                  <button
                    type="button"
                    onClick={() => {
                      setEditingTest(null);
                      setBuilderOpen(true);
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0943FF] hover:bg-[#0736D6] text-white text-xs font-semibold transition-colors"
                  >
                    <Plus className="w-4 h-4" />
                    <span>{dict.menu.createTest}</span>
                  </button>
                }
              >
                <div className="mb-5 flex flex-wrap items-center gap-3">
                  <div className="relative flex-1 min-w-[200px] max-w-xs">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      placeholder={dict.common.search}
                      value={testSearch}
                      onChange={(e) => setTestSearch(e.target.value)}
                      className="w-full pl-8 pr-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                    />
                  </div>
                  <select
                    value={testSubjectFilter}
                    onChange={(e) => setTestSubjectFilter(e.target.value)}
                    className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                  >
                    <option value="all">{dict.menu.subjects}: {dict.common.all}</option>
                    {data.subjects.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                  <select
                    value={testStatusFilter}
                    onChange={(e) => setTestStatusFilter(e.target.value as 'all' | TestStatus)}
                    className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                  >
                    <option value="all">{dict.common.status}: {dict.common.all}</option>
                    <option value="draft">{dict.common.draft}</option>
                    <option value="published">{dict.common.published}</option>
                    <option value="completed">{dict.common.completed}</option>
                    <option value="archived">{dict.common.archived}</option>
                  </select>
                </div>

                {filteredTests.length === 0 ? (
                  <div className="py-12 text-center space-y-3">
                    <p className="text-sm text-slate-500">{dict.common.noData}</p>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingTest(null);
                        setBuilderOpen(true);
                      }}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0943FF] text-white text-xs font-semibold"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>{dict.menu.createTest}</span>
                    </button>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-sm">
                      <thead>
                        <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500">
                          <th className="py-2.5 pr-4">{dict.common.name}</th>
                          <th className="py-2.5 px-3">{dict.menu.subjects}</th>
                          <th className="py-2.5 px-3 text-right">Вопросы</th>
                          <th className="py-2.5 px-3 text-right">Время</th>
                          <th className="py-2.5 px-3 text-right">Проходной</th>
                          <th className="py-2.5 px-3">{dict.menu.groups}</th>
                          <th className="py-2.5 px-3">{dict.common.status}</th>
                          <th className="py-2.5 px-3">{dict.common.date}</th>
                          <th className="py-2.5 pl-3 text-right">{dict.common.actions}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {filteredTests.map((t) => {
                          const assignedGroups = (data.allGroups || data.groups).filter((g) =>
                            (t.assignedGroupIds || []).includes(g.id)
                          );
                          return (
                            <tr key={t.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                              <td className="py-3 pr-4">
                                <p className="font-semibold text-slate-900 dark:text-white">{t.title}</p>
                                <p className="text-xs text-slate-500">
                                  {t.creatorName || '—'}
                                  {t.topic ? ` · ${t.topic}` : ''}
                                </p>
                              </td>
                              <td className="py-3 px-3 text-xs text-slate-600 dark:text-slate-300">
                                {t.subjectName || '—'}
                              </td>
                              <td className="py-3 px-3 text-right font-mono text-xs tabular-nums">
                                {t.questionCount ?? t.questions?.length ?? 0}
                              </td>
                              <td className="py-3 px-3 text-right font-mono text-xs tabular-nums">
                                {t.durationMinutes} {dict.common.minutes}
                              </td>
                              <td className="py-3 px-3 text-right font-mono text-xs tabular-nums">
                                {t.passingScore}%
                              </td>
                              <td className="py-3 px-3 text-xs">
                                <span className="font-mono font-semibold tabular-nums">
                                  {assignedGroups.length}
                                </span>
                                {assignedGroups.length > 0 && (
                                  <span className="ml-1.5 text-slate-500 truncate max-w-[140px] inline-block align-bottom">
                                    ({assignedGroups.map((g) => g.name).join(', ')})
                                  </span>
                                )}
                              </td>
                              <td className="py-3 px-3">{renderTestStatus(t.status)}</td>
                              <td className="py-3 px-3 text-xs font-mono text-slate-500 tabular-nums">
                                {new Date(t.createdAt).toLocaleDateString()}
                              </td>
                              <td className="py-3 pl-3 text-right">
                                <div className="inline-flex items-center justify-end gap-1.5 flex-wrap">
                                  <button
                                    type="button"
                                    onClick={() => setViewingTest(t)}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-xs hover:bg-slate-100 dark:hover:bg-slate-800"
                                    title={dict.common.open}
                                  >
                                    <Eye className="w-3.5 h-3.5" />
                                    <span>{dict.common.open}</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingTest(t);
                                      setBuilderOpen(true);
                                    }}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-xs hover:bg-slate-100 dark:hover:bg-slate-800"
                                    title={dict.common.edit}
                                  >
                                    <Edit3 className="w-3.5 h-3.5" />
                                    <span>{dict.common.edit}</span>
                                  </button>
                                  {t.status !== 'published' && (
                                    <button
                                      type="button"
                                      disabled={testActionBusy}
                                      onClick={() => setPublishingTest(t)}
                                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-emerald-700 dark:text-emerald-300 text-xs font-medium"
                                    >
                                      <Send className="w-3 h-3" />
                                      <span>{dict.common.publish}</span>
                                    </button>
                                  )}
                                  {t.status === 'published' && (
                                    <>
                                      <button
                                        type="button"
                                        disabled={testActionBusy}
                                        onClick={() => setPublishingTest(t)}
                                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-xs hover:bg-slate-100 dark:hover:bg-slate-800"
                                      >
                                        <Users className="w-3 h-3" />
                                        <span>{dict.menu.groups}</span>
                                      </button>
                                      <button
                                        type="button"
                                        disabled={testActionBusy}
                                        onClick={() => updateTestStatus(t.id, 'completed')}
                                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-blue-200 dark:border-blue-900 text-[#0943FF] dark:text-blue-400 text-xs"
                                      >
                                        <CheckCircle2 className="w-3 h-3" />
                                        <span>{dict.common.complete}</span>
                                      </button>
                                    </>
                                  )}
                                  {t.status !== 'archived' && (
                                    <button
                                      type="button"
                                      disabled={testActionBusy}
                                      onClick={() => updateTestStatus(t.id, 'archived')}
                                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                                    >
                                      <Archive className="w-3 h-3" />
                                      <span>{dict.common.archive}</span>
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => setDeletingTest(t)}
                                    className="p-1.5 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 rounded-md"
                                    aria-label={dict.common.delete}
                                    title={dict.common.delete}
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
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
            )
          )}

          {tab === 'results' && (
            <SectionCard
              title={dict.menu.results}
              actions={
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={groupFilter}
                    onChange={(e) => setGroupFilter(e.target.value)}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                  >
                    <option value="all">{dict.menu.groups}: {dict.common.all}</option>
                    {data.groups.map((g) => (
                      <option key={g.id} value={g.name}>{g.name}</option>
                    ))}
                  </select>
                  <select
                    value={subjectFilter}
                    onChange={(e) => setSubjectFilter(e.target.value)}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                  >
                    <option value="all">{dict.menu.subjects}: {dict.common.all}</option>
                    {data.subjects.map((s) => (
                      <option key={s.id} value={s.name}>{s.name}</option>
                    ))}
                  </select>
                  <select
                    value={teacherFilter}
                    onChange={(e) => setTeacherFilter(e.target.value)}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                  >
                    <option value="all">{dict.menu.teachers}: {dict.common.all}</option>
                    {data.teachers.map((t) => (
                      <option key={t.id} value={t.id}>{t.fullName}</option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={data.canExportExcel === false}
                    title={data.canExportExcel === false ? dict.billing.upgradePlanHint : undefined}
                    onClick={() => {
                      if (data.canExportExcel === false) {
                        setErrorMsg(dict.billing.upgradePlanHint);
                        return;
                      }
                      exportResultsToExcel(filteredResults);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0943FF] disabled:opacity-50 text-white text-xs font-semibold"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>{dict.common.exportExcel}</span>
                  </button>
                </div>
              }
            >
              {filteredResults.length === 0 ? (
                <p className="py-10 text-center text-sm text-slate-500">{dict.common.noData}</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-sm">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500">
                        <th className="py-2 pr-4">{dict.roles.student}</th>
                        <th className="py-2 px-3">Test</th>
                        <th className="py-2 px-3 text-right">{dict.common.points}</th>
                        <th className="py-2 px-3 text-right">%</th>
                        <th className="py-2 px-3">{dict.common.status}</th>
                        <th className="py-2 pl-3">{dict.common.date}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {filteredResults.map((r) => (
                        <tr key={r.id}>
                          <td className="py-2.5 pr-4">
                            <p className="font-semibold">{r.studentName}</p>
                            <p className="text-xs text-slate-500">{(r.groupNames || []).join(', ') || '—'}</p>
                          </td>
                          <td className="py-2.5 px-3 text-xs">{r.testTitle}</td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                            {r.totalPoints} / {r.maxPoints}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono font-semibold tabular-nums">
                            {r.percentage}%
                          </td>
                          <td className="py-2.5 px-3">
                            <StatusLabel
                              tone={r.pendingManualCount > 0 ? 'warning' : r.passed ? 'success' : 'danger'}
                              text={
                                r.pendingManualCount > 0
                                  ? dict.common.pendingReview
                                  : r.passed
                                  ? dict.common.passed
                                  : dict.common.failed
                              }
                            />
                          </td>
                          <td className="py-2.5 pl-3 text-xs font-mono text-slate-500">
                            {new Date(r.gradedAt).toLocaleDateString()}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </SectionCard>
          )}

          {tab === 'analytics' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <SectionCard title="Group Comparison">
                <div className="h-72 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={groupComparisonData}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                      <XAxis dataKey="name" tick={{ fontSize: 12 }} />
                      <YAxis domain={[0, 100]} tick={{ fontSize: 12 }} />
                      <Tooltip />
                      <Bar dataKey="avgScore" fill="#0943FF" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </SectionCard>
              <SectionCard title="Recent Score Trend">
                <div className="h-72 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart
                      data={[...data.results]
                        .slice(0, 12)
                        .reverse()
                        .map((r, i) => ({ idx: `#${i + 1}`, score: r.percentage }))}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                      <XAxis dataKey="idx" tick={{ fontSize: 12 }} />
                      <YAxis domain={[0, 100]} tick={{ fontSize: 12 }} />
                      <Tooltip />
                      <Line type="monotone" dataKey="score" stroke="#0943FF" strokeWidth={2} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </SectionCard>
            </div>
          )}

          {tab === 'subscription' && (
            <CenterSubscriptionSection onSubscriptionChanged={loadData} />
          )}

          {tab === 'settings' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <SectionCard title="Center Profile">
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const fd = new FormData(e.currentTarget);
                    await apiRequest('/api/org/settings', {
                      method: 'PATCH',
                      body: JSON.stringify({
                        name: fd.get('name'),
                        city: fd.get('city'),
                        phone: fd.get('phone'),
                        email: fd.get('email'),
                      }),
                    });
                    loadData();
                  }}
                  className="space-y-3 text-sm"
                >
                  <input
                    name="name"
                    defaultValue={data.organization.name}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                  <input
                    name="city"
                    defaultValue={data.organization.city}
                    placeholder={dict.auth.city}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                  <input
                    name="phone"
                    defaultValue={data.organization.phone}
                    placeholder={dict.auth.phone}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                  <input
                    name="email"
                    defaultValue={data.organization.email}
                    placeholder={dict.auth.email}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                  <button type="submit" className="px-4 py-2 rounded-lg bg-[#0943FF] text-white text-xs font-semibold">
                    {dict.common.save}
                  </button>
                </form>
              </SectionCard>

              <SectionCard
                title={`Plan Usage · ${data.plan.nameEn}`}
                actions={
                  <button
                    type="button"
                    onClick={() => handleSelectTab('subscription')}
                    className="px-3 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-[#0943FF]"
                  >
                    {dict.menu.mySubscription}
                  </button>
                }
              >
                <div className="space-y-4 text-xs">
                  <div>
                    <div className="flex justify-between mb-1">
                      <span>{dict.menu.students}</span>
                      <span className="font-mono tabular-nums">
                        {data.students.length} / {formatLimitValue(data.plan.maxStudents, data.plan.maxStudents < 0, '∞')}
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div
                        className="h-full bg-[#0943FF]"
                        style={{
                          width: `${
                            data.plan.maxStudents <= 0
                              ? Math.min(100, data.students.length * 2)
                              : Math.min(100, (data.students.length / data.plan.maxStudents) * 100)
                          }%`,
                        }}
                      />
                    </div>
                  </div>
                  <div>
                    <div className="flex justify-between mb-1">
                      <span>{dict.menu.teachers}</span>
                      <span className="font-mono tabular-nums">
                        {data.teachers.length} / {formatLimitValue(data.plan.maxTeachers, data.plan.maxTeachers < 0, '∞')}
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div
                        className="h-full bg-[#0943FF]"
                        style={{
                          width: `${
                            data.plan.maxTeachers <= 0
                              ? Math.min(100, data.teachers.length * 5)
                              : Math.min(100, (data.teachers.length / data.plan.maxTeachers) * 100)
                          }%`,
                        }}
                      />
                    </div>
                  </div>
                  <div>
                    <div className="flex justify-between mb-1">
                      <span>{dict.menu.tests}</span>
                      <span className="font-mono tabular-nums">
                        {data.tests.length} / {formatLimitValue(data.plan.maxTests, data.plan.unlimitedTests, '∞')}
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div
                        className="h-full bg-[#D49B27]"
                        style={{
                          width: `${
                            data.plan.unlimitedTests || data.plan.maxTests <= 0
                              ? Math.min(100, data.tests.length * 4)
                              : Math.min(100, (data.tests.length / data.plan.maxTests) * 100)
                          }%`,
                        }}
                      />
                    </div>
                  </div>
                </div>
              </SectionCard>
            </div>
          )}
        </div>
      )}

      {/* Add/Edit Student or Teacher Modal */}
      <Modal
        open={userModal.open}
        onClose={() => {
          setUserModal({ open: false, role: 'student' });
          setUserFormError('');
        }}
        title={`${userModal.editing ? dict.common.edit : dict.common.add} · ${
          userModal.role === 'teacher' ? dict.roles.teacher : dict.roles.student
        }`}
      >
        <form onSubmit={saveUser} className="space-y-3 text-sm">
          {userFormError && (
            <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
              {userFormError}
            </div>
          )}

          <input
            type="text"
            required
            placeholder="ФИО / Full Name"
            value={userForm.fullName}
            onChange={(e) => setUserForm({ ...userForm, fullName: e.target.value })}
            className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
          />
          {!userModal.editing && (
            <input
              type="text"
              required
              placeholder="Логин / Username"
              value={userForm.username}
              onChange={(e) => setUserForm({ ...userForm, username: e.target.value })}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          )}
          <input
            type="password"
            required={!userModal.editing}
            minLength={userModal.editing ? 0 : 4}
            placeholder={userModal.editing ? 'Новый пароль (необязательно)' : 'Пароль (min 4)'}
            value={userForm.password}
            onChange={(e) => setUserForm({ ...userForm, password: e.target.value })}
            className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
          />
          <div className="grid grid-cols-2 gap-3">
            <input
              type="email"
              placeholder="Email"
              value={userForm.email}
              onChange={(e) => setUserForm({ ...userForm, email: e.target.value })}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
            <input
              type="text"
              placeholder={dict.auth.phone}
              value={userForm.phone}
              onChange={(e) => setUserForm({ ...userForm, phone: e.target.value })}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>

          {userModal.role === 'student' && data && (
            <div>
              <label className="block text-xs font-semibold mb-1.5 text-slate-700 dark:text-slate-300">
                {dict.common.studyGroup} *
              </label>
              {(data.allGroups || data.groups).length === 0 ? (
                <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 text-xs text-amber-800 dark:text-amber-300 flex items-center justify-between gap-2">
                  <span>{dict.common.createGroupFirst}</span>
                  <button
                    type="button"
                    onClick={() => {
                      setUserModal({ open: false, role: 'student' });
                      setUserFormError('');
                      handleSelectTab('groups');
                    }}
                    className="px-2.5 py-1 rounded bg-[#0943FF] text-white font-semibold shrink-0"
                  >
                    {dict.menu.groups}
                  </button>
                </div>
              ) : (
                <select
                  required
                  value={userForm.groupIds[0] || ''}
                  onChange={(e) => {
                    setUserFormError('');
                    setUserForm({
                      ...userForm,
                      groupIds: e.target.value ? [e.target.value] : [],
                    });
                  }}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                >
                  <option value="">{dict.common.selectGroupPlaceholder}</option>
                  {(data.allGroups || data.groups).map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name} ({g.studentIds.length})
                    </option>
                  ))}
                </select>
              )}
            </div>
          )}

          {userModal.role === 'teacher' && data && (data.allGroups || data.groups).length > 0 && (
            <div>
              <p className="text-xs font-semibold mb-1.5">{dict.menu.groups}</p>
              <div className="flex flex-wrap gap-2">
                {(data.allGroups || data.groups).map((g) => (
                  <label key={g.id} className="inline-flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700">
                    <input
                      type="checkbox"
                      checked={userForm.groupIds.includes(g.id)}
                      onChange={(e) =>
                        setUserForm({
                          ...userForm,
                          groupIds: e.target.checked
                            ? Array.from(new Set([...userForm.groupIds, g.id]))
                            : userForm.groupIds.filter((id) => id !== g.id),
                        })
                      }
                    />
                    <span>{g.name}</span>
                  </label>
                ))}
              </div>
            </div>
          )}

          {userModal.role === 'teacher' && data && (
            <>
              {data.subjects.length > 0 && (
                <div>
                  <p className="text-xs font-semibold mb-1.5">{dict.menu.subjects}</p>
                  <div className="flex flex-wrap gap-2">
                    {data.subjects.map((s) => (
                      <label key={s.id} className="inline-flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700">
                        <input
                          type="checkbox"
                          checked={userForm.subjectIds.includes(s.id)}
                          onChange={(e) =>
                            setUserForm({
                              ...userForm,
                              subjectIds: e.target.checked
                                ? [...userForm.subjectIds, s.id]
                                : userForm.subjectIds.filter((id) => id !== s.id),
                            })
                          }
                        />
                        <span>{s.name}</span>
                      </label>
                    ))}
                  </div>
                </div>
              )}
              <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-1.5 text-xs">
                <p className="font-semibold">Teacher Permissions</p>
                {(
                  [
                    ['canPublishTests', 'Can publish tests'],
                    ['canDeleteOwnTests', 'Can delete own tests'],
                    ['canManualGrade', 'Can grade written answers'],
                    ['canUseAI', 'Can use AI Assistant'],
                  ] as const
                ).map(([k, lbl]) => (
                  <label key={k} className="flex items-center justify-between">
                    <span>{lbl}</span>
                    <input
                      type="checkbox"
                      checked={userForm.permissions[k]}
                      onChange={(e) =>
                        setUserForm({
                          ...userForm,
                          permissions: { ...userForm.permissions, [k]: e.target.checked },
                        })
                      }
                    />
                  </label>
                ))}
              </div>
            </>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => {
                setUserModal({ open: false, role: 'student' });
                setUserFormError('');
              }}
              className="px-4 py-2 rounded-lg border border-slate-300 text-xs"
            >
              {dict.common.cancel}
            </button>
            <button
              type="submit"
              disabled={userModal.role === 'student' && Boolean(data && (data.allGroups || data.groups).length === 0)}
              className="px-4 py-2 rounded-lg bg-[#0943FF] disabled:opacity-50 text-white text-xs font-semibold"
            >
              {dict.common.save}
            </button>
          </div>
        </form>
      </Modal>

      {/* Group Modal */}
      <Modal
        open={groupModal.open}
        onClose={() => setGroupModal({ open: false })}
        title={groupModal.editing ? dict.common.edit : dict.common.create}
      >
        <form onSubmit={saveGroup} className="space-y-3 text-sm">
          <input
            type="text"
            required
            placeholder="Название группы (напр. IELTS-101)"
            value={groupForm.name}
            onChange={(e) => setGroupForm({ ...groupForm, name: e.target.value })}
            className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
          />
          <input
            type="text"
            placeholder="Учебный год"
            value={groupForm.academicYear}
            onChange={(e) => setGroupForm({ ...groupForm, academicYear: e.target.value })}
            className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
          />
          {data && data.students.length > 0 && (
            <div>
              <p className="text-xs font-semibold mb-1">{dict.menu.students}</p>
              <div className="max-h-32 overflow-y-auto space-y-1 border border-slate-200 dark:border-slate-800 rounded-lg p-2">
                {data.students.map((st) => (
                  <label key={st.id} className="flex items-center gap-2 text-xs">
                    <input
                      type="checkbox"
                      checked={groupForm.studentIds.includes(st.id)}
                      onChange={(e) =>
                        setGroupForm({
                          ...groupForm,
                          studentIds: e.target.checked
                            ? [...groupForm.studentIds, st.id]
                            : groupForm.studentIds.filter((id) => id !== st.id),
                        })
                      }
                    />
                    <span>{st.fullName}</span>
                  </label>
                ))}
              </div>
            </div>
          )}
          {data && data.teachers.length > 0 && (
            <div>
              <p className="text-xs font-semibold mb-1">{dict.menu.teachers}</p>
              <div className="max-h-28 overflow-y-auto space-y-1 border border-slate-200 dark:border-slate-800 rounded-lg p-2">
                {data.teachers.map((t) => (
                  <label key={t.id} className="flex items-center gap-2 text-xs">
                    <input
                      type="checkbox"
                      checked={groupForm.teacherIds.includes(t.id)}
                      onChange={(e) =>
                        setGroupForm({
                          ...groupForm,
                          teacherIds: e.target.checked
                            ? [...groupForm.teacherIds, t.id]
                            : groupForm.teacherIds.filter((id) => id !== t.id),
                        })
                      }
                    />
                    <span>{t.fullName}</span>
                  </label>
                ))}
              </div>
            </div>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setGroupModal({ open: false })} className="px-4 py-2 rounded-lg border border-slate-300 text-xs">
              {dict.common.cancel}
            </button>
            <button type="submit" className="px-4 py-2 rounded-lg bg-[#0943FF] text-white text-xs font-semibold">
              {dict.common.save}
            </button>
          </div>
        </form>
      </Modal>

      {/* Subject Modal */}
      <Modal
        open={subjectModal.open}
        onClose={() => setSubjectModal({ open: false })}
        title={subjectModal.editing ? dict.common.edit : dict.common.create}
      >
        <form onSubmit={saveSubject} className="space-y-3 text-sm">
          <input
            type="text"
            required
            placeholder="Название предмета"
            value={subjectForm.name}
            onChange={(e) => setSubjectForm({ ...subjectForm, name: e.target.value })}
            className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
          />
          <input
            type="text"
            placeholder="Код (напр. MATH-101)"
            value={subjectForm.code}
            onChange={(e) => setSubjectForm({ ...subjectForm, code: e.target.value })}
            className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
          />
          <textarea
            placeholder={dict.common.description}
            value={subjectForm.description}
            onChange={(e) => setSubjectForm({ ...subjectForm, description: e.target.value })}
            className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
          />
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setSubjectModal({ open: false })} className="px-4 py-2 rounded-lg border border-slate-300 text-xs">
              {dict.common.cancel}
            </button>
            <button type="submit" className="px-4 py-2 rounded-lg bg-[#0943FF] text-white text-xs font-semibold">
              {dict.common.save}
            </button>
          </div>
        </form>
      </Modal>

      {/* Student Exam History Modal */}
      <Modal
        open={Boolean(selectedStudentResults)}
        onClose={() => setSelectedStudentResults(null)}
        title={selectedStudentResults ? `${selectedStudentResults.fullName} · ${dict.menu.history}` : ''}
      >
        {data && selectedStudentResults && (
          <div className="space-y-2 text-xs">
            {data.results.filter((r) => r.studentId === selectedStudentResults.id).length === 0 ? (
              <p className="text-slate-500 py-6 text-center">{dict.common.noData}</p>
            ) : (
              data.results
                .filter((r) => r.studentId === selectedStudentResults.id)
                .map((r) => (
                  <div key={r.id} className="flex items-center justify-between p-3 rounded-lg border border-slate-200 dark:border-slate-800">
                    <div>
                      <p className="font-semibold">{r.testTitle}</p>
                      <p className="text-slate-500">{new Date(r.gradedAt).toLocaleString()}</p>
                    </div>
                    <div className="text-right font-mono">
                      <p className="font-semibold">{r.percentage}%</p>
                      <p className="text-slate-500">
                        {r.totalPoints}/{r.maxPoints}
                      </p>
                    </div>
                  </div>
                ))
            )}
          </div>
        )}
      </Modal>
      {/* Test Detail / Open Modal */}
      <Modal
        open={Boolean(viewingTest)}
        onClose={() => setViewingTest(null)}
        title={viewingTest ? viewingTest.title : ''}
        maxWidth="max-w-3xl"
      >
        {data && viewingTest && (
          <div className="space-y-5 text-sm">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 text-xs">
              <div>
                <p className="text-slate-500">{dict.menu.subjects}</p>
                <p className="mt-0.5 font-semibold">{viewingTest.subjectName || '—'}</p>
              </div>
              <div>
                <p className="text-slate-500">Длительность</p>
                <p className="mt-0.5 font-mono font-semibold">
                  {viewingTest.durationMinutes} {dict.common.minutes}
                </p>
              </div>
              <div>
                <p className="text-slate-500">Проходной балл</p>
                <p className="mt-0.5 font-mono font-semibold">{viewingTest.passingScore}%</p>
              </div>
              <div>
                <p className="text-slate-500">{dict.common.status}</p>
                <div className="mt-0.5">{renderTestStatus(viewingTest.status)}</div>
              </div>
            </div>

            {viewingTest.description && (
              <p className="text-xs text-slate-600 dark:text-slate-300">{viewingTest.description}</p>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 border-b border-slate-200 dark:border-slate-800 pb-3">
              <span>
                Назначенные группы:{' '}
                <strong className="text-slate-900 dark:text-white">
                  {(data.allGroups || data.groups)
                    .filter((g) => (viewingTest.assignedGroupIds || []).includes(g.id))
                    .map((g) => g.name)
                    .join(', ') || '—'}
                </strong>
              </span>
              <span className="font-mono">
                {dict.common.date}: {new Date(viewingTest.createdAt).toLocaleString()}
              </span>
            </div>

            <div className="space-y-3 max-h-80 overflow-y-auto pr-1">
              <p className="text-xs font-semibold text-slate-500">
                Вопросы ({viewingTest.questions?.length ?? viewingTest.questionCount ?? 0})
              </p>
              {(viewingTest.questions || []).length === 0 ? (
                <p className="text-xs text-slate-500 py-4 text-center">{dict.common.noData}</p>
              ) : (
                (viewingTest.questions || []).map((q, idx) => (
                  <div key={q.id} className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-[#0943FF]">
                        #{idx + 1} · {dict.questionTypes[q.questionType as QuestionType]}
                      </span>
                      <span className="font-mono">
                        {q.points} {dict.common.points}
                      </span>
                    </div>
                    <p className="text-sm font-medium">{q.prompt}</p>
                    {q.imageUrl && (
                      <img src={q.imageUrl} alt="Question attachment" className="max-h-36 rounded-lg border border-slate-200" />
                    )}
                    {q.audioUrl && <audio controls src={q.audioUrl} className="h-8 w-full max-w-xs" />}
                    {q.options && q.options.length > 0 && (
                      <ul className="mt-1 space-y-1 text-xs text-slate-600 dark:text-slate-400">
                        {q.options.map((opt) => (
                          <li key={opt.id} className={opt.isCorrect ? 'font-semibold text-emerald-600 dark:text-emerald-400' : ''}>
                            • {opt.label}
                            {opt.pairLabel ? ` → ${opt.pairLabel}` : ''}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                ))
              )}
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => {
                  const target = viewingTest;
                  setViewingTest(null);
                  setEditingTest(target);
                  setBuilderOpen(true);
                }}
                className="px-3.5 py-2 rounded-lg bg-[#0943FF] text-white text-xs font-semibold"
              >
                {dict.common.edit}
              </button>
              {viewingTest.status !== 'published' ? (
                <button
                  type="button"
                  disabled={testActionBusy}
                  onClick={() => setPublishingTest(viewingTest)}
                  className="px-3.5 py-2 rounded-lg border border-emerald-300 text-emerald-700 dark:text-emerald-300 text-xs font-semibold"
                >
                  {dict.common.publish}
                </button>
              ) : (
                <button
                  type="button"
                  disabled={testActionBusy}
                  onClick={() => setPublishingTest(viewingTest)}
                  className="px-3.5 py-2 rounded-lg border border-emerald-300 text-emerald-700 dark:text-emerald-300 text-xs font-semibold"
                >
                  {dict.menu.groups}
                </button>
              )}
              {viewingTest.status !== 'archived' && (
                <button
                  type="button"
                  disabled={testActionBusy}
                  onClick={() => updateTestStatus(viewingTest.id, 'archived')}
                  className="px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs"
                >
                  {dict.common.archive}
                </button>
              )}
              <button
                type="button"
                onClick={() => setViewingTest(null)}
                className="px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs"
              >
                {dict.common.cancel}
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Publish & Assign Groups Modal */}
      {data && (
        <PublishTestModal
          open={Boolean(publishingTest)}
          onClose={() => setPublishingTest(null)}
          testTitle={publishingTest?.title || ''}
          groups={data.allGroups || data.groups}
          initialGroupIds={publishingTest?.assignedGroupIds || []}
          busy={testActionBusy}
          confirmLabel={publishingTest?.status === 'published' ? dict.common.saveChanges : dict.common.publish}
          onConfirmPublish={confirmPublishTest}
        />
      )}

      {/* Delete Test Confirmation Modal */}
      <Modal
        open={Boolean(deletingTest)}
        onClose={() => setDeletingTest(null)}
        title={dict.common.confirmDeleteTitle}
      >
        {deletingTest && (
          <div className="space-y-4 text-sm">
            <p className="text-slate-600 dark:text-slate-300">{dict.common.confirmDeleteTestDesc}</p>
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800">
              <p className="font-semibold text-slate-900 dark:text-white">{deletingTest.title}</p>
              <p className="text-xs text-slate-500 mt-0.5">
                {deletingTest.subjectName || '—'} · {deletingTest.questionCount ?? 0} вопросов
              </p>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDeletingTest(null)}
                className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium"
              >
                {dict.common.cancel}
              </button>
              <button
                type="button"
                disabled={testActionBusy}
                onClick={confirmDeleteTest}
                className="px-4 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold"
              >
                {dict.common.delete}
              </button>
            </div>
          </div>
        )}
      </Modal>
    </DashboardShell>
  );
}
