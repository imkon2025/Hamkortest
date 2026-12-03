import {
  Award,
  BookOpen,
  Clock,
  FileCheck2,
  History,
  LayoutDashboard,
  Play,
  User,
} from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { DashboardShell, type NavItem } from '../components/DashboardShell';
import { KpiCard, Modal, SectionCard, StatusLabel } from '../components/Primitives';
import { useApp } from '../context/AppContext';
import { apiRequest } from '../lib/api';
import type { ExamResult, Group, Organization, Subject, Test } from '../types/platform';

interface AvailableTest extends Test {
  attemptsUsed: number;
  activeSessionId: string | null;
  windowStatus?: 'upcoming' | 'open' | 'closed';
}

interface ActiveSessionSummary {
  id: string;
  testId: string;
  testTitle: string;
  startedAt: string;
  expiresAt: string;
  remainingSeconds: number;
}

interface StudentOverview {
  organization: Organization;
  groups: Group[];
  subjects: Subject[];
  availableTests: AvailableTest[];
  activeSessions: ActiveSessionSummary[];
  results: ExamResult[];
}

export function StudentDashboard() {
  const { user, navigate, dict, refreshAuth } = useApp();
  const [tab, setTab] = useState('dashboard');
  const [data, setData] = useState<StudentOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [selectedResult, setSelectedResult] = useState<ExamResult | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<StudentOverview>('/api/student/overview');
      setData(res);
      setErrorMsg('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to load student dashboard');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const navItems: NavItem[] = [
    { id: 'dashboard', label: dict.menu.dashboard, icon: LayoutDashboard },
    { id: 'tests', label: dict.menu.availableTests, icon: BookOpen },
    { id: 'exams', label: dict.menu.myExams, icon: Clock },
    { id: 'results', label: dict.menu.results, icon: Award },
    { id: 'history', label: dict.menu.history, icon: History },
    { id: 'profile', label: dict.menu.profile, icon: User },
  ];

  const startOrResumeExam = async (testId: string, activeSessionId: string | null) => {
    setErrorMsg('');
    try {
      if (activeSessionId) {
        navigate(`/exam/session/${activeSessionId}`);
        return;
      }
      const res = await apiRequest<{ sessionId: string }>(`/api/student/exams/${testId}/start`, {
        method: 'POST',
      });
      navigate(`/exam/session/${res.sessionId}`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Cannot start exam');
    }
  };

  const avgScore = useMemo(() => {
    if (!data || data.results.length === 0) return 0;
    return Number(
      (data.results.reduce((s, r) => s + r.percentage, 0) / data.results.length).toFixed(1)
    );
  }, [data]);

  const progressData = useMemo(() => {
    if (!data) return [];
    return [...data.results]
      .reverse()
      .map((r, i) => ({
        name: `#${i + 1}`,
        score: r.percentage,
        title: r.testTitle,
      }));
  }, [data]);

  return (
    <DashboardShell
      navItems={navItems}
      activeTab={tab}
      onSelectTab={setTab}
      title={navItems.find((i) => i.id === tab)?.label || dict.roles.student}
      subtitle={data?.organization?.name}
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
          {tab === 'dashboard' && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <KpiCard label={dict.menu.availableTests} value={data.availableTests.length} icon={BookOpen} />
                <KpiCard label={dict.menu.myExams} value={data.activeSessions.length} icon={Clock} />
                <KpiCard label={dict.menu.results} value={data.results.length} icon={FileCheck2} />
                <KpiCard label="Средний балл" value={`${avgScore}%`} icon={Award} />
              </div>

              {data.activeSessions.length > 0 && (
                <SectionCard title={dict.menu.myExams}>
                  <div className="space-y-3">
                    {data.activeSessions.map((ses) => (
                      <div
                        key={ses.id}
                        className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-xl border border-blue-200 dark:border-blue-900 bg-blue-50/40 dark:bg-blue-950/30"
                      >
                        <div>
                          <p className="font-semibold text-sm">{ses.testTitle}</p>
                          <p className="text-xs font-mono text-slate-500">
                            {dict.exam.timeLeft}: {Math.floor(ses.remainingSeconds / 60)}m {ses.remainingSeconds % 60}s
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => navigate(`/exam/session/${ses.id}`)}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0943FF] text-white text-xs font-semibold"
                        >
                          <Play className="w-3.5 h-3.5" />
                          <span>{dict.exam.resumeExam}</span>
                        </button>
                      </div>
                    ))}
                  </div>
                </SectionCard>
              )}

              <SectionCard title="Прогресс обучения">
                {progressData.length === 0 ? (
                  <p className="py-10 text-center text-sm text-slate-500">{dict.common.noData}</p>
                ) : (
                  <div className="h-64 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={progressData}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                        <XAxis dataKey="name" tick={{ fontSize: 12 }} />
                        <YAxis domain={[0, 100]} tick={{ fontSize: 12 }} />
                        <Tooltip />
                        <Line type="monotone" dataKey="score" name="%" stroke="#0943FF" strokeWidth={2} />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </SectionCard>
            </>
          )}

          {tab === 'tests' && (
            <SectionCard title={dict.menu.availableTests}>
              {data.availableTests.length === 0 ? (
                <p className="py-12 text-center text-sm text-slate-500">{dict.common.noData}</p>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {data.availableTests.map((t) => {
                    const exhausted = !t.activeSessionId && t.attemptsUsed >= t.maxAttempts;
                    const isUpcoming = !t.activeSessionId && t.windowStatus === 'upcoming';
                    const isClosed = !t.activeSessionId && t.windowStatus === 'closed';
                    const cannotStart = exhausted || isUpcoming || isClosed;
                    return (
                      <div
                        key={t.id}
                        className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 flex flex-col justify-between gap-4"
                      >
                        <div>
                          <p className="text-xs text-[#0943FF] font-semibold">
                            {t.subjectName || dict.menu.tests} · {t.durationMinutes} {dict.common.minutes}
                          </p>
                          <h3 className="mt-1 text-base font-display font-bold">{t.title}</h3>
                          {t.description && (
                            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{t.description}</p>
                          )}
                          <div className="mt-3 flex flex-wrap gap-3 text-xs text-slate-500 font-mono tabular-nums">
                            <span>Вопросов: {t.questionCount}</span>
                            <span>
                              {dict.common.attempts}: {t.attemptsUsed}/{t.maxAttempts}
                            </span>
                            <span>Проходной: {t.passingScore}%</span>
                          </div>
                          {(t.startsAt || t.endsAt) && (
                            <p className="mt-2 text-[11px] font-mono text-slate-500 dark:text-slate-400">
                              Окно: {t.startsAt ? new Date(t.startsAt).toLocaleString() : '—'} →{' '}
                              {t.endsAt ? new Date(t.endsAt).toLocaleString() : '—'}
                            </p>
                          )}
                        </div>
                        <button
                          type="button"
                          disabled={cannotStart}
                          onClick={() => startOrResumeExam(t.id, t.activeSessionId)}
                          className="w-full py-2.5 px-4 rounded-lg bg-[#0943FF] hover:bg-[#0736D6] disabled:opacity-40 text-white text-xs font-semibold transition-colors"
                        >
                          {t.activeSessionId
                            ? dict.exam.resumeExam
                            : isUpcoming
                            ? 'Окно ещё не открылось'
                            : isClosed
                            ? 'Срок прохождения истёк'
                            : exhausted
                            ? `${dict.common.attempts}: 0`
                            : dict.exam.startExam}
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </SectionCard>
          )}

          {tab === 'exams' && (
            <SectionCard title={dict.menu.myExams}>
              {data.activeSessions.length === 0 ? (
                <p className="py-12 text-center text-sm text-slate-500">{dict.common.noData}</p>
              ) : (
                <div className="space-y-3">
                  {data.activeSessions.map((ses) => (
                    <div
                      key={ses.id}
                      className="flex items-center justify-between p-4 rounded-xl border border-slate-200 dark:border-slate-800"
                    >
                      <div>
                        <p className="font-semibold text-sm">{ses.testTitle}</p>
                        <p className="text-xs font-mono text-slate-500">
                          {dict.exam.timeLeft}: {Math.floor(ses.remainingSeconds / 60)}m {ses.remainingSeconds % 60}s
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => navigate(`/exam/session/${ses.id}`)}
                        className="px-4 py-2 rounded-lg bg-[#0943FF] text-white text-xs font-semibold"
                      >
                        {dict.exam.resumeExam}
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </SectionCard>
          )}

          {(tab === 'results' || tab === 'history') && (
            <SectionCard title={tab === 'results' ? dict.menu.results : dict.menu.history}>
              {data.results.length === 0 ? (
                <p className="py-12 text-center text-sm text-slate-500">{dict.common.noData}</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-sm">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500">
                        <th className="py-2 pr-4">Test</th>
                        <th className="py-2 px-3">{dict.menu.subjects}</th>
                        <th className="py-2 px-3 text-right">{dict.common.points}</th>
                        <th className="py-2 px-3 text-right">%</th>
                        <th className="py-2 px-3">{dict.common.status}</th>
                        <th className="py-2 px-3">{dict.common.date}</th>
                        <th className="py-2 pl-3 text-right">{dict.common.actions}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {data.results.map((r) => (
                        <tr key={r.id}>
                          <td className="py-2.5 pr-4 font-semibold">{r.testTitle}</td>
                          <td className="py-2.5 px-3 text-xs text-slate-500">{r.subjectName || '—'}</td>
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
                          <td className="py-2.5 px-3 text-xs font-mono text-slate-500">
                            {new Date(r.gradedAt).toLocaleDateString()}
                          </td>
                          <td className="py-2.5 pl-3 text-right">
                            <button
                              type="button"
                              onClick={() => setSelectedResult(r)}
                              className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-xs"
                            >
                              Детали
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

          {tab === 'profile' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <SectionCard title={dict.menu.profile}>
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
                    await refreshAuth();
                    loadData();
                  }}
                  className="space-y-3 text-sm"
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

              <SectionCard title={dict.menu.groups}>
                {data.groups.length === 0 ? (
                  <p className="text-sm text-slate-500">{dict.common.noData}</p>
                ) : (
                  <div className="space-y-2 text-sm">
                    {data.groups.map((g) => (
                      <div key={g.id} className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 flex justify-between">
                        <span className="font-medium">{g.name}</span>
                        <span className="text-xs font-mono text-slate-500">{g.academicYear}</span>
                      </div>
                    ))}
                  </div>
                )}
              </SectionCard>
            </div>
          )}
        </div>
      )}

      {/* Detailed Result Breakdown Modal */}
      <Modal
        open={Boolean(selectedResult)}
        onClose={() => setSelectedResult(null)}
        title={selectedResult ? `${selectedResult.testTitle} · ${selectedResult.percentage}%` : ''}
        maxWidth="max-w-2xl"
      >
        {selectedResult && (
          <div className="space-y-3 text-sm">
            {(selectedResult.details || []).map((d, idx) => (
              <div key={d.questionId} className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold">
                    #{idx + 1} · {dict.questionTypes[d.questionType]}
                  </span>
                  <span className="font-mono font-semibold">
                    {d.pointsAwarded} / {d.points} {dict.common.points}
                  </span>
                </div>
                <p className="font-medium">{d.prompt}</p>
                {d.correctSummary && (
                  <p className="text-xs text-emerald-700 dark:text-emerald-400">
                    Правильный ответ: {d.correctSummary}
                  </p>
                )}
                {d.explanation && (
                  <p className="text-xs text-slate-500 dark:text-slate-400">Объяснение: {d.explanation}</p>
                )}
                {d.teacherFeedback && (
                  <p className="text-xs text-[#0943FF]">Комментарий преподавателя: {d.teacherFeedback}</p>
                )}
              </div>
            ))}
          </div>
        )}
      </Modal>
    </DashboardShell>
  );
}
