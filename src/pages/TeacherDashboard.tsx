import {
  BrainCircuit,
  CheckSquare,
  Database,
  Download,
  FilePlus2,
  FileText,
  GraduationCap,
  LayoutDashboard,
  Send,
  Settings,
  Trash2,
  Users,
} from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AiAssistantPanel } from '../components/AiAssistantPanel';
import { DashboardShell, type NavItem } from '../components/DashboardShell';
import { KpiCard, Modal, SectionCard, StatusLabel } from '../components/Primitives';
import { PublishTestModal } from '../components/PublishTestModal';
import { TestBuilder } from '../components/TestBuilder';
import { useApp } from '../context/AppContext';
import { apiRequest } from '../lib/api';
import { exportResultsToExcel } from '../lib/excel';
import type { ExamResult, Group, Question, Subject, Test, UserRecord } from '../types/platform';

interface TeacherOverview {
  subjects: Subject[];
  groups: Group[];
  allGroups?: Group[];
  students: UserRecord[];
  tests: Test[];
  questionBank: Question[];
  results: ExamResult[];
  canExportExcel?: boolean;
  canUseAI?: boolean;
  isBlocked?: boolean;
  blockReason?: string | null;
}

export function TeacherDashboard() {
  const { user, dict } = useApp();
  const [tab, setTab] = useState('dashboard');
  const [data, setData] = useState<TeacherOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [editingTest, setEditingTest] = useState<Test | null>(null);
  const [publishingTest, setPublishingTest] = useState<Test | null>(null);
  const [publishBusy, setPublishBusy] = useState(false);
  const [gradingResult, setGradingResult] = useState<ExamResult | null>(null);
  const [bankPrompt, setBankPrompt] = useState('');
  const [bankSubject, setBankSubject] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<TeacherOverview>('/api/org/overview');
      setData(res);
      setErrorMsg('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to load workspace');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const navItems: NavItem[] = [
    { id: 'dashboard', label: dict.menu.dashboard, icon: LayoutDashboard },
    { id: 'tests', label: dict.menu.myTests, icon: FileText },
    { id: 'builder', label: dict.menu.createTest, icon: FilePlus2 },
    { id: 'bank', label: dict.menu.questionBank, icon: Database },
    { id: 'groups', label: dict.menu.groups, icon: Users },
    { id: 'students', label: dict.menu.students, icon: GraduationCap },
    { id: 'results', label: dict.menu.results, icon: CheckSquare },
    { id: 'ai', label: dict.menu.aiAssistant, icon: BrainCircuit },
    { id: 'settings', label: dict.menu.settings, icon: Settings },
  ];

  const pendingManualResults = useMemo(
    () => (data?.results || []).filter((r) => r.pendingManualCount > 0),
    [data]
  );

  const avgScore = useMemo(() => {
    if (!data || data.results.length === 0) return 0;
    return Number(
      (data.results.reduce((s, r) => s + r.percentage, 0) / data.results.length).toFixed(1)
    );
  }, [data]);

  const chartData = useMemo(() => {
    if (!data) return [];
    return data.tests.map((t) => {
      const tRes = data.results.filter((r) => r.testId === t.id);
      const avg =
        tRes.length > 0 ? Number((tRes.reduce((s, r) => s + r.percentage, 0) / tRes.length).toFixed(1)) : 0;
      return {
        name: t.title.length > 14 ? `${t.title.slice(0, 14)}…` : t.title,
        avgScore: avg,
        attempts: tRes.length,
      };
    });
  }, [data]);

  const handleManualGradeSubmit = async (
    resultId: string,
    questionId: string,
    pointsAwarded: number,
    isCorrect: boolean,
    teacherFeedback: string
  ) => {
    const res = await apiRequest<{ result: ExamResult }>(`/api/results/${resultId}/manual-grade`, {
      method: 'POST',
      body: JSON.stringify({ questionId, pointsAwarded, isCorrect, teacherFeedback }),
    });
    setGradingResult(res.result);
    loadData();
  };

  return (
    <DashboardShell
      navItems={navItems}
      activeTab={tab}
      onSelectTab={(next) => {
        if (next !== 'builder') setEditingTest(null);
        setTab(next);
      }}
      title={navItems.find((i) => i.id === tab)?.label || dict.roles.teacher}
      subtitle={user?.organizationName || undefined}
      headerActions={
        <button
          type="button"
          onClick={() => {
            setEditingTest(null);
            setTab('builder');
          }}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#0943FF] hover:bg-[#0736D6] text-white text-xs font-semibold whitespace-nowrap"
        >
          <FilePlus2 className="w-4 h-4" />
          <span>{dict.menu.createTest}</span>
        </button>
      }
    >
      {errorMsg && (
        <div className="mb-4 p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
          {errorMsg}
        </div>
      )}

      {data?.isBlocked && (
        <div className="mb-4 p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 text-xs text-amber-800 dark:text-amber-300">
          {data.blockReason || dict.billing.expiredBannerDesc}
        </div>
      )}

      {loading || !data ? (
        <div className="py-16 text-center text-sm text-slate-500">{dict.common.loading}</div>
      ) : (
        <div className="space-y-6">
          {tab === 'dashboard' && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <KpiCard label={dict.menu.myTests} value={data.tests.length} icon={FileText} />
                <KpiCard label={dict.menu.groups} value={data.groups.length} icon={Users} />
                <KpiCard
                  label={dict.common.pendingReview}
                  value={pendingManualResults.length}
                  icon={CheckSquare}
                />
                <KpiCard label="Средний балл" value={`${avgScore}%`} icon={GraduationCap} />
              </div>

              <SectionCard title={dict.menu.analytics} description="Успеваемость по вашим тестам">
                {chartData.length === 0 ? (
                  <p className="py-12 text-center text-sm text-slate-500">{dict.common.noData}</p>
                ) : (
                  <div className="h-72 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={chartData}>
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
            </>
          )}

          {tab === 'tests' && (
            <SectionCard title={dict.menu.myTests}>
              {data.tests.length === 0 ? (
                <div className="py-12 text-center space-y-3">
                  <p className="text-sm text-slate-500">{dict.common.noData}</p>
                  <button
                    type="button"
                    onClick={() => setTab('builder')}
                    className="px-4 py-2 rounded-lg bg-[#0943FF] text-white text-xs font-semibold"
                  >
                    {dict.menu.createTest}
                  </button>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-sm">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500">
                        <th className="py-2 pr-4">{dict.common.name}</th>
                        <th className="py-2 px-3">{dict.menu.subjects}</th>
                        <th className="py-2 px-3 text-right">Q / Min</th>
                        <th className="py-2 px-3">{dict.common.status}</th>
                        <th className="py-2 pl-3 text-right">{dict.common.actions}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {data.tests.map((t) => (
                        <tr key={t.id}>
                          <td className="py-3 pr-4 font-semibold">{t.title}</td>
                          <td className="py-3 px-3 text-xs text-slate-500">{t.subjectName || '—'}</td>
                          <td className="py-3 px-3 text-right font-mono text-xs tabular-nums">
                            {t.questionCount} / {t.durationMinutes}m
                          </td>
                          <td className="py-3 px-3">
                            <StatusLabel
                              tone={
                                t.status === 'published'
                                  ? 'success'
                                  : t.status === 'draft'
                                  ? 'warning'
                                  : t.status === 'completed'
                                  ? 'primary'
                                  : 'neutral'
                              }
                              text={
                                t.status === 'published'
                                  ? dict.common.published
                                  : t.status === 'draft'
                                  ? dict.common.draft
                                  : t.status === 'completed'
                                  ? dict.common.completed
                                  : dict.common.archived
                              }
                            />
                          </td>
                          <td className="py-3 pl-3 text-right space-x-2">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingTest(t);
                                setTab('builder');
                              }}
                              className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-xs"
                            >
                              {dict.common.edit}
                            </button>
                            {user?.permissions.canPublishTests && (
                              <button
                                type="button"
                                onClick={() => setPublishingTest(t)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-emerald-700 dark:text-emerald-300 text-xs font-medium"
                              >
                                <Send className="w-3 h-3" />
                                <span>{t.status === 'published' ? dict.menu.groups : dict.common.publish}</span>
                              </button>
                            )}
                            {user?.permissions.canDeleteOwnTests && (
                              <button
                                type="button"
                                onClick={async () => {
                                  await apiRequest(`/api/tests/${t.id}`, { method: 'DELETE' });
                                  loadData();
                                }}
                                className="p-1.5 text-red-600 rounded-md hover:bg-red-50"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </SectionCard>
          )}

          {tab === 'builder' && (
            <TestBuilder
              initialTest={editingTest}
              subjects={data.subjects}
              groups={data.allGroups || data.groups}
              questionBank={data.questionBank}
              canPublish={Boolean(user?.permissions.canPublishTests)}
              onSaved={() => {
                setEditingTest(null);
                setTab('tests');
                loadData();
              }}
              onCancel={() => {
                setEditingTest(null);
                setTab('tests');
              }}
            />
          )}

          {tab === 'bank' && (
            <SectionCard title={dict.menu.questionBank}>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!bankPrompt.trim()) return;
                  await apiRequest('/api/question-bank', {
                    method: 'POST',
                    body: JSON.stringify({
                      prompt: bankPrompt.trim(),
                      subjectId: bankSubject || null,
                      questionType: 'single_choice',
                      points: 1,
                    }),
                  });
                  setBankPrompt('');
                  loadData();
                }}
                className="flex flex-wrap gap-2 mb-4"
              >
                <input
                  type="text"
                  value={bankPrompt}
                  onChange={(e) => setBankPrompt(e.target.value)}
                  placeholder="Быстро добавить шаблон вопроса в банк..."
                  className="flex-1 min-w-[200px] px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                />
                <select
                  value={bankSubject}
                  onChange={(e) => setBankSubject(e.target.value)}
                  className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                >
                  <option value="">{dict.menu.subjects}</option>
                  {data.subjects.map((s) => (
                    <option key={s.id} value={s.id}>{s.name}</option>
                  ))}
                </select>
                <button type="submit" className="px-4 py-2 rounded-lg bg-[#0943FF] text-white text-xs font-semibold">
                  {dict.common.add}
                </button>
              </form>

              {data.questionBank.length === 0 ? (
                <p className="py-8 text-center text-sm text-slate-500">{dict.common.noData}</p>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {data.questionBank.map((q) => (
                    <div key={q.id} className="py-3 flex items-center justify-between gap-3 text-sm">
                      <div>
                        <p className="text-xs text-[#0943FF] font-semibold">{dict.questionTypes[q.questionType]}</p>
                        <p>{q.prompt}</p>
                      </div>
                      {!q.testId && (
                        <button
                          type="button"
                          onClick={async () => {
                            await apiRequest(`/api/question-bank/${q.id}`, { method: 'DELETE' });
                            loadData();
                          }}
                          className="p-1.5 text-red-600 rounded-md hover:bg-red-50"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </SectionCard>
          )}

          {tab === 'groups' && (
            <SectionCard title={dict.menu.groups}>
              {data.groups.length === 0 ? (
                <p className="py-10 text-center text-sm text-slate-500">{dict.common.noData}</p>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  {data.groups.map((g) => (
                    <div key={g.id} className="p-4 rounded-xl border border-slate-200 dark:border-slate-800">
                      <h3 className="font-semibold">{g.name}</h3>
                      <p className="mt-1 text-xs text-slate-500">
                        {dict.menu.students}: <span className="font-mono">{g.studentIds.length}</span>
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </SectionCard>
          )}

          {tab === 'students' && (
            <SectionCard title={dict.menu.students}>
              {data.students.length === 0 ? (
                <p className="py-10 text-center text-sm text-slate-500">{dict.common.noData}</p>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                  {data.students.map((s) => (
                    <div key={s.id} className="py-2.5 flex items-center justify-between">
                      <div>
                        <p className="font-semibold">{s.fullName}</p>
                        <p className="text-xs text-slate-500 font-mono">@{s.username}</p>
                      </div>
                      <span className="text-xs text-slate-500">
                        {data.results.filter((r) => r.studentId === s.id).length} exams
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </SectionCard>
          )}

          {tab === 'results' && (
            <SectionCard
              title={dict.menu.results}
              actions={
                <button
                  type="button"
                  disabled={data.canExportExcel === false}
                  title={data.canExportExcel === false ? dict.billing.upgradePlanHint : undefined}
                  onClick={() => {
                    if (data.canExportExcel === false) {
                      setErrorMsg(dict.billing.upgradePlanHint);
                      return;
                    }
                    exportResultsToExcel(data.results);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0943FF] disabled:opacity-50 text-white text-xs font-semibold"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{dict.common.exportExcel}</span>
                </button>
              }
            >
              {data.results.length === 0 ? (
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
                        <th className="py-2 pl-3 text-right">{dict.common.actions}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {data.results.map((r) => (
                        <tr key={r.id}>
                          <td className="py-2.5 pr-4 font-semibold">{r.studentName}</td>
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
                          <td className="py-2.5 pl-3 text-right">
                            <button
                              type="button"
                              onClick={() => setGradingResult(r)}
                              className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-xs"
                            >
                              {r.pendingManualCount > 0 ? 'Проверить' : 'Детали'}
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

          {tab === 'ai' && (
            <AiAssistantPanel
              tests={data.tests}
              onImportQuestionsToBuilder={(imported) => {
                setEditingTest({
                  id: '',
                  organizationId: '',
                  createdBy: user?.id || '',
                  subjectId: data.subjects[0]?.id || null,
                  title: 'AI Generated Test',
                  topic: '',
                  description: '',
                  durationMinutes: 30,
                  passingScore: 60,
                  maxAttempts: 1,
                  shuffleQuestions: false,
                  shuffleOptions: false,
                  startsAt: null,
                  endsAt: null,
                  assignedGroupIds: [],
                  status: 'draft',
                  questions: imported as Question[],
                  createdAt: new Date().toISOString(),
                  updatedAt: new Date().toISOString(),
                });
                setTab('builder');
              }}
            />
          )}

          {tab === 'settings' && (
            <SectionCard title={dict.menu.settings}>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const fd = new FormData(e.currentTarget);
                  await apiRequest('/api/auth/preferences', {
                    method: 'PATCH',
                    body: JSON.stringify({
                      fullName: fd.get('fullName'),
                      phone: fd.get('phone'),
                      newPassword: fd.get('newPassword') || undefined,
                    }),
                  });
                  loadData();
                }}
                className="max-w-md space-y-3 text-sm"
              >
                <input
                  name="fullName"
                  defaultValue={user?.fullName}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
                <input
                  name="phone"
                  defaultValue={user?.phone || ''}
                  placeholder={dict.auth.phone}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
                <input
                  name="newPassword"
                  type="password"
                  placeholder="Новый пароль (необязательно)"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
                <button type="submit" className="px-4 py-2 rounded-lg bg-[#0943FF] text-white text-xs font-semibold">
                  {dict.common.save}
                </button>
              </form>
            </SectionCard>
          )}
        </div>
      )}

      {/* Manual Grading & Detail Modal */}
      <Modal
        open={Boolean(gradingResult)}
        onClose={() => setGradingResult(null)}
        title={gradingResult ? `${gradingResult.studentName} · ${gradingResult.testTitle}` : ''}
        maxWidth="max-w-2xl"
      >
        {gradingResult && (
          <div className="space-y-4 text-sm">
            <div className="flex items-center justify-between p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60">
              <span>
                {dict.exam.score}: <strong className="font-mono">{gradingResult.totalPoints}/{gradingResult.maxPoints}</strong>
              </span>
              <span className="font-mono font-bold text-[#0943FF]">{gradingResult.percentage}%</span>
            </div>

            {(gradingResult.details || []).map((d, i) => (
              <div key={d.questionId} className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold">
                    #{i + 1} · {dict.questionTypes[d.questionType]}
                  </span>
                  <span className="font-mono">
                    {d.pointsAwarded} / {d.points} {dict.common.points}
                  </span>
                </div>
                <p className="font-medium">{d.prompt}</p>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  Ответ студента: {d.responsePayload.text || JSON.stringify(d.responsePayload)}
                </p>

                {(d.needsManualReview || d.questionType === 'text_answer') && user?.permissions.canManualGrade && (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      const fd = new FormData(e.currentTarget);
                      const pts = Number(fd.get('pts'));
                      handleManualGradeSubmit(
                        gradingResult.id,
                        d.questionId,
                        pts,
                        pts > 0,
                        String(fd.get('fb') || '')
                      );
                    }}
                    className="pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center gap-2 text-xs"
                  >
                    <input
                      name="pts"
                      type="number"
                      min={0}
                      max={d.points}
                      step={0.5}
                      defaultValue={d.pointsAwarded}
                      className="w-20 px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                    />
                    <input
                      name="fb"
                      type="text"
                      defaultValue={d.teacherFeedback || ''}
                      placeholder="Комментарий преподавателя"
                      className="flex-1 min-w-[160px] px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                    />
                    <button type="submit" className="px-3 py-1 rounded bg-[#0943FF] text-white font-semibold">
                      {dict.common.save}
                    </button>
                  </form>
                )}
              </div>
            ))}
          </div>
        )}
      </Modal>

      {data && (
        <PublishTestModal
          open={Boolean(publishingTest)}
          onClose={() => setPublishingTest(null)}
          testTitle={publishingTest?.title || ''}
          groups={data.allGroups || data.groups}
          initialGroupIds={publishingTest?.assignedGroupIds || []}
          busy={publishBusy}
          confirmLabel={publishingTest?.status === 'published' ? dict.common.saveChanges : dict.common.publish}
          onConfirmPublish={async (chosenGroupIds) => {
            if (!publishingTest) return;
            setPublishBusy(true);
            try {
              await apiRequest(`/api/tests/${publishingTest.id}`, {
                method: 'PUT',
                body: JSON.stringify({
                  status: 'published',
                  assignedGroupIds: chosenGroupIds,
                }),
              });
              setPublishingTest(null);
              await loadData();
            } catch (err) {
              setErrorMsg(err instanceof Error ? err.message : 'Failed to publish test');
            } finally {
              setPublishBusy(false);
            }
          }}
        />
      )}
    </DashboardShell>
  );
}
