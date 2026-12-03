import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  CheckCircle2,
  Clock,
  Flag,
  WifiOff,
} from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BrandLogo } from '../components/BrandLogo';
import { Modal } from '../components/Primitives';
import { useApp } from '../context/AppContext';
import { ApiError, apiRequest } from '../lib/api';
import type { ExamAnswerInput, ExamResult, ExamSession, Question } from '../types/platform';

export function ExamInterface({ sessionId }: { sessionId: string }) {
  const { navigate, dict } = useApp();
  const [session, setSession] = useState<ExamSession | null>(null);
  const [result, setResult] = useState<ExamResult | null>(null);
  const [answers, setAnswers] = useState<Record<string, ExamAnswerInput>>({});
  const [flaggedIds, setFlaggedIds] = useState<Set<string>>(new Set());
  const [currentIdx, setCurrentIdx] = useState(0);
  const [remainingSeconds, setRemainingSeconds] = useState<number>(0);
  const [syncState, setSyncState] = useState<'idle' | 'saving' | 'saved' | 'offline'>('idle');
  const [confirmFinish, setConfirmFinish] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const pendingSyncRef = useRef<Record<string, ExamAnswerInput>>({});

  const loadSession = useCallback(async () => {
    try {
      const data = await apiRequest<{ session: ExamSession; result?: ExamResult }>(
        `/api/student/exams/sessions/${sessionId}`
      );
      setSession(data.session);
      setAnswers(data.session.answers || {});
      setRemainingSeconds(data.session.remainingSeconds);
      if (data.result) {
        setResult(data.result);
      }
      setErrorMsg('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to load exam session');
    }
  }, [sessionId]);

  useEffect(() => {
    loadSession();
  }, [loadSession]);

  const flushPendingAnswers = useCallback(async () => {
    const entries = Object.entries(pendingSyncRef.current);
    if (entries.length === 0) return;
    setSyncState('saving');
    try {
      for (const [qId, ans] of entries) {
        const res = await apiRequest<{ remainingSeconds: number }>(
          `/api/student/exams/sessions/${sessionId}/answer`,
          {
            method: 'PUT',
            body: JSON.stringify({ questionId: qId, answer: ans }),
          }
        );
        delete pendingSyncRef.current[qId];
        setRemainingSeconds(res.remainingSeconds);
      }
      setSyncState('saved');
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 409) {
          pendingSyncRef.current = {};
          await loadSession();
          return;
        }
        if (err.status === 403 || err.status === 401 || err.status === 404) {
          setErrorMsg(err.message);
          setSyncState('idle');
          return;
        }
      }
      setSyncState('offline');
    }
  }, [loadSession, sessionId]);

  useEffect(() => {
    const onOnline = () => {
      flushPendingAnswers();
    };
    window.addEventListener('online', onOnline);
    const interval = setInterval(() => {
      if (Object.keys(pendingSyncRef.current).length > 0) {
        flushPendingAnswers();
      }
    }, 5000);
    return () => {
      window.removeEventListener('online', onOnline);
      clearInterval(interval);
    };
  }, [flushPendingAnswers]);

  const handleSubmitExam = useCallback(async () => {
    if (submitting) return;
    setSubmitting(true);
    try {
      await flushPendingAnswers();
      const res = await apiRequest<{ result: ExamResult }>(`/api/student/exams/sessions/${sessionId}/submit`, {
        method: 'POST',
      });
      setResult(res.result);
      setConfirmFinish(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Submission error');
    } finally {
      setSubmitting(false);
    }
  }, [flushPendingAnswers, sessionId, submitting]);

  // Countdown tick based on server remainingSeconds
  useEffect(() => {
    if (!session || session.status !== 'in_progress' || result) return;
    const timer = setInterval(() => {
      setRemainingSeconds((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          handleSubmitExam();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [session, result, handleSubmitExam]);

  const saveAnswer = (questionId: string, nextAnswer: ExamAnswerInput) => {
    setAnswers((prev) => ({ ...prev, [questionId]: nextAnswer }));
    pendingSyncRef.current[questionId] = nextAnswer;
    flushPendingAnswers();
  };

  const questions: Question[] = session?.questions || [];
  const currentQuestion = questions[currentIdx];

  const isQuestionAnswered = (q: Question) => {
    const a = answers[q.id];
    if (!a) return false;
    if (a.selectedOptionIds && a.selectedOptionIds.length > 0) return true;
    if (typeof a.trueFalse === 'boolean') return true;
    if (a.text && a.text.trim().length > 0) return true;
    if (a.blanks && a.blanks.some((b) => b.trim().length > 0)) return true;
    if (a.orderingIds && a.orderingIds.length > 0) return true;
    if (a.matchingMap && Object.keys(a.matchingMap).length > 0) return true;
    return false;
  };

  const answeredCount = useMemo(() => questions.filter(isQuestionAnswered).length, [questions, answers]);

  const formatTimer = (secs: number) => {
    const h = Math.floor(secs / 3600);
    const m = Math.floor((secs % 3600) / 60);
    const s = secs % 60;
    if (h > 0) {
      return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
    }
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  if (result) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex items-center justify-center p-4">
        <div className="max-w-xl w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 sm:p-8 space-y-6">
          <div className="flex items-center justify-between">
            <BrandLogo size="md" />
            <CheckCircle2 className="w-7 h-7 text-emerald-600" />
          </div>

          <div>
            <h1 className="text-2xl font-display font-bold">{dict.exam.completedTitle}</h1>
            <p className="mt-1 text-sm text-slate-500">{session?.test?.title}</p>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
            <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800">
              <p className="text-xs text-slate-500">{dict.exam.score}</p>
              <p className="mt-1 text-lg font-mono font-bold tabular-nums">
                {result.totalPoints}/{result.maxPoints}
              </p>
            </div>
            <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800">
              <p className="text-xs text-slate-500">{dict.exam.percentage}</p>
              <p className="mt-1 text-lg font-mono font-bold tabular-nums text-[#0943FF]">
                {result.percentage}%
              </p>
            </div>
            <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800">
              <p className="text-xs text-slate-500">{dict.exam.correct}</p>
              <p className="mt-1 text-lg font-mono font-bold tabular-nums text-emerald-600">
                {result.correctCount}
              </p>
            </div>
            <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800">
              <p className="text-xs text-slate-500">{dict.exam.incorrect}</p>
              <p className="mt-1 text-lg font-mono font-bold tabular-nums text-red-600">
                {result.incorrectCount}
              </p>
            </div>
          </div>

          {result.pendingManualCount > 0 && (
            <p className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 text-xs text-amber-800 dark:text-amber-300">
              {dict.exam.manualPending}: {result.pendingManualCount}
            </p>
          )}

          <button
            type="button"
            onClick={() => navigate('/student')}
            className="w-full py-3 rounded-xl bg-[#0943FF] hover:bg-[#0736D6] text-white text-sm font-semibold transition-colors"
          >
            {dict.exam.returnDashboard}
          </button>
        </div>
      </div>
    );
  }

  if (!session || !currentQuestion) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center p-6 text-sm text-slate-500">
        {errorMsg ? (
          <div className="space-y-3 text-center">
            <p className="text-red-600">{errorMsg}</p>
            <button
              type="button"
              onClick={() => navigate('/student')}
              className="px-4 py-2 rounded-lg bg-[#0943FF] text-white text-xs font-semibold"
            >
              {dict.exam.returnDashboard}
            </button>
          </div>
        ) : (
          dict.common.loading
        )}
      </div>
    );
  }

  const currentAnswer = answers[currentQuestion.id] || {};
  const qType = currentQuestion.questionType;

  // Initialize ordering default order on first visit if untouched
  const orderingList =
    currentAnswer.orderingIds && currentAnswer.orderingIds.length === currentQuestion.options.length
      ? currentAnswer.orderingIds
      : currentQuestion.options.map((o) => o.id);

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col">
      {/* Slim Distraction-Free Header */}
      <header className="sticky top-0 z-30 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-4 sm:px-8 h-16 flex items-center justify-between gap-4">
        <div className="flex items-center gap-4 min-w-0">
          <BrandLogo size="sm" showWordmark={false} />
          <div className="min-w-0">
            <p className="text-sm font-display font-bold truncate">{session.test?.title}</p>
            <p className="text-xs text-slate-500">
              {answeredCount} / {questions.length} {dict.exam.answered.toLowerCase()}
              {syncState === 'saving' && ` · ${dict.exam.saving}`}
              {syncState === 'saved' && ` · ${dict.exam.saved}`}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <div
            className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg font-mono text-sm font-bold tabular-nums border ${
              remainingSeconds < 120
                ? 'border-red-300 bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300'
                : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800'
            }`}
          >
            <Clock className="w-4 h-4" />
            <span>{formatTimer(remainingSeconds)}</span>
          </div>

          <button
            type="button"
            onClick={() => setConfirmFinish(true)}
            className="px-4 py-2 rounded-lg bg-[#0943FF] hover:bg-[#0736D6] text-white text-xs sm:text-sm font-semibold whitespace-nowrap"
          >
            {dict.exam.finishExam}
          </button>
        </div>
      </header>

      {errorMsg && (
        <div className="bg-red-50 dark:bg-red-950/40 border-b border-red-200 dark:border-red-900 px-4 py-2 text-xs text-red-700 dark:text-red-300 text-center">
          {errorMsg}
        </div>
      )}

      {syncState === 'offline' && (
        <div className="bg-amber-50 dark:bg-amber-950/40 border-b border-amber-200 dark:border-amber-900 px-4 py-2 text-xs text-amber-800 dark:text-amber-300 flex items-center justify-center gap-2">
          <WifiOff className="w-4 h-4" />
          <span>{dict.exam.offlineWarning}</span>
        </div>
      )}

      {/* Progress Line */}
      <div className="h-1 bg-slate-200 dark:bg-slate-800">
        <div
          className="h-full bg-[#0943FF] transition-all duration-200"
          style={{ width: `${questions.length > 0 ? (answeredCount / questions.length) * 100 : 0}%` }}
        />
      </div>

      {/* Main Two-Column Exam Layout */}
      <main className="flex-1 max-w-[1280px] w-full mx-auto px-4 sm:px-8 py-6 lg:py-10 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Question Area */}
        <div className="lg:col-span-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 sm:p-8 space-y-6">
          <div className="flex items-center justify-between gap-4 pb-4 border-b border-slate-100 dark:border-slate-800">
            <span className="text-xs font-semibold text-[#0943FF] dark:text-blue-400">
              {dict.exam.questionOf} {currentIdx + 1} {dict.exam.of} {questions.length} ·{' '}
              {dict.questionTypes[qType]} · {currentQuestion.points} {dict.common.points}
            </span>
            <button
              type="button"
              onClick={() => {
                setFlaggedIds((prev) => {
                  const next = new Set(prev);
                  if (next.has(currentQuestion.id)) next.delete(currentQuestion.id);
                  else next.add(currentQuestion.id);
                  return next;
                });
              }}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium border ${
                flaggedIds.has(currentQuestion.id)
                  ? 'border-amber-400 bg-amber-50 dark:bg-amber-950/30 text-amber-700'
                  : 'border-slate-200 dark:border-slate-700 text-slate-500'
              }`}
            >
              <Flag className="w-3.5 h-3.5" />
              <span>{dict.exam.flagQuestion}</span>
            </button>
          </div>

          <h2 className="text-lg sm:text-xl font-medium leading-relaxed text-slate-900 dark:text-white">
            {currentQuestion.prompt}
          </h2>

          {currentQuestion.imageUrl && (
            <img
              src={currentQuestion.imageUrl}
              alt="Question visual"
              className="max-h-72 rounded-xl border border-slate-200 dark:border-slate-800"
            />
          )}

          {currentQuestion.audioUrl && (
            <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
              <audio controls src={currentQuestion.audioUrl} className="w-full" />
            </div>
          )}

          {/* Answer Input by Question Type */}
          <div className="space-y-3">
            {(qType === 'single_choice' ||
              qType === 'image_question' ||
              qType === 'audio_question' ||
              qType === 'listening') &&
              currentQuestion.options.map((opt) => {
                const selected = currentAnswer.selectedOptionIds?.[0] === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => saveAnswer(currentQuestion.id, { selectedOptionIds: [opt.id] })}
                    className={`w-full text-left p-4 rounded-xl border transition-colors flex items-center gap-3 ${
                      selected
                        ? 'border-[#0943FF] bg-blue-50/70 dark:bg-blue-950/40 text-slate-900 dark:text-white'
                        : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/40'
                    }`}
                  >
                    <span
                      className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${
                        selected ? 'border-[#0943FF] bg-[#0943FF]' : 'border-slate-400'
                      }`}
                    >
                      {selected && <span className="w-1.5 h-1.5 rounded-full bg-white" />}
                    </span>
                    <span className="text-sm sm:text-base">{opt.label}</span>
                  </button>
                );
              })}

            {qType === 'multiple_choice' &&
              currentQuestion.options.map((opt) => {
                const selectedIds = currentAnswer.selectedOptionIds || [];
                const selected = selectedIds.includes(opt.id);
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      const nextIds = selected
                        ? selectedIds.filter((id) => id !== opt.id)
                        : [...selectedIds, opt.id];
                      saveAnswer(currentQuestion.id, { selectedOptionIds: nextIds });
                    }}
                    className={`w-full text-left p-4 rounded-xl border transition-colors flex items-center gap-3 ${
                      selected
                        ? 'border-[#0943FF] bg-blue-50/70 dark:bg-blue-950/40'
                        : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/40'
                    }`}
                  >
                    <input type="checkbox" readOnly checked={selected} className="w-4 h-4 accent-[#0943FF]" />
                    <span className="text-sm sm:text-base">{opt.label}</span>
                  </button>
                );
              })}

            {qType === 'true_false' && (
              <div className="grid grid-cols-2 gap-4">
                {[
                  { val: true, label: 'Верно / True' },
                  { val: false, label: 'Неверно / False' },
                ].map((choice) => {
                  const selected = currentAnswer.trueFalse === choice.val;
                  return (
                    <button
                      key={String(choice.val)}
                      type="button"
                      onClick={() => saveAnswer(currentQuestion.id, { trueFalse: choice.val })}
                      className={`p-4 rounded-xl border text-sm font-semibold transition-colors ${
                        selected
                          ? 'border-[#0943FF] bg-blue-50/70 dark:bg-blue-950/40 text-[#0943FF] dark:text-blue-300'
                          : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/40'
                      }`}
                    >
                      {choice.label}
                    </button>
                  );
                })}
              </div>
            )}

            {(qType === 'text_answer' ||
              ((qType === 'image_question' || qType === 'audio_question' || qType === 'listening') &&
                currentQuestion.options.length === 0)) && (
              <textarea
                rows={4}
                value={currentAnswer.text || ''}
                onChange={(e) => saveAnswer(currentQuestion.id, { text: e.target.value })}
                placeholder="Введите ваш ответ..."
                className="w-full p-4 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm focus:outline-none focus:ring-2 focus:ring-[#0943FF]"
              />
            )}

            {qType === 'matching' && (
              <div className="space-y-3">
                {currentQuestion.options.map((leftOpt) => {
                  const pool = (currentQuestion.correctPayload?.matchingPairs || []).map((p) => p.rightLabel);
                  const currentMap = currentAnswer.matchingMap || {};
                  return (
                    <div
                      key={leftOpt.id}
                      className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center p-3 rounded-xl border border-slate-200 dark:border-slate-800"
                    >
                      <span className="text-sm font-medium">{leftOpt.label}</span>
                      <select
                        value={currentMap[leftOpt.id] || ''}
                        onChange={(e) =>
                          saveAnswer(currentQuestion.id, {
                            matchingMap: { ...currentMap, [leftOpt.id]: e.target.value },
                          })
                        }
                        className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                      >
                        <option value="">— Выберите соответствие —</option>
                        {pool.map((right, idx) => (
                          <option key={idx} value={right}>
                            {right}
                          </option>
                        ))}
                      </select>
                    </div>
                  );
                })}
              </div>
            )}

            {qType === 'fill_blanks' && (
              <div className="space-y-3">
                {(currentQuestion.correctPayload?.blanks || ['']).map((_, bIdx) => {
                  const arr = currentAnswer.blanks || [];
                  return (
                    <div key={bIdx} className="flex items-center gap-3">
                      <span className="font-mono text-xs text-slate-500">{`{{${bIdx + 1}}}`}</span>
                      <input
                        type="text"
                        value={arr[bIdx] || ''}
                        onChange={(e) => {
                          const next = [...arr];
                          next[bIdx] = e.target.value;
                          saveAnswer(currentQuestion.id, { blanks: next });
                        }}
                        placeholder={`Пропуск ${bIdx + 1}`}
                        className="flex-1 px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                      />
                    </div>
                  );
                })}
              </div>
            )}

            {qType === 'ordering' && (
              <div className="space-y-2">
                {orderingList.map((optId, idx) => {
                  const opt = currentQuestion.options.find((o) => o.id === optId);
                  if (!opt) return null;
                  return (
                    <div
                      key={optId}
                      className="flex items-center justify-between gap-3 p-3.5 rounded-xl border border-slate-200 dark:border-slate-800"
                    >
                      <div className="flex items-center gap-3">
                        <span className="font-mono text-xs font-bold text-[#0943FF]">{idx + 1}.</span>
                        <span className="text-sm">{opt.label}</span>
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => {
                            const next = [...orderingList];
                            [next[idx - 1], next[idx]] = [next[idx], next[idx - 1]];
                            saveAnswer(currentQuestion.id, { orderingIds: next });
                          }}
                          className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700 disabled:opacity-30"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === orderingList.length - 1}
                          onClick={() => {
                            const next = [...orderingList];
                            [next[idx + 1], next[idx]] = [next[idx], next[idx + 1]];
                            saveAnswer(currentQuestion.id, { orderingIds: next });
                          }}
                          className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700 disabled:opacity-30"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Prev / Next Navigation */}
          <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between">
            <button
              type="button"
              disabled={currentIdx === 0}
              onClick={() => setCurrentIdx((i) => Math.max(0, i - 1))}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 disabled:opacity-40 text-xs sm:text-sm font-medium"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>{dict.exam.prev}</span>
            </button>

            {currentIdx < questions.length - 1 ? (
              <button
                type="button"
                onClick={() => setCurrentIdx((i) => Math.min(questions.length - 1, i + 1))}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0943FF] text-white text-xs sm:text-sm font-semibold"
              >
                <span>{dict.exam.next}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmFinish(true)}
                className="px-4 py-2 rounded-lg bg-emerald-600 text-white text-xs sm:text-sm font-semibold"
              >
                {dict.exam.finishExam}
              </button>
            )}
          </div>
        </div>

        {/* Question Navigator Sidebar */}
        <aside className="lg:col-span-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4 sticky top-24">
          <h3 className="text-sm font-display font-semibold">Навигация по вопросам</h3>
          <div className="grid grid-cols-5 gap-2">
            {questions.map((q, idx) => {
              const answered = isQuestionAnswered(q);
              const flagged = flaggedIds.has(q.id);
              const isCurrent = idx === currentIdx;
              return (
                <button
                  key={q.id}
                  type="button"
                  onClick={() => setCurrentIdx(idx)}
                  className={`h-10 rounded-lg font-mono text-xs font-semibold tabular-nums border transition-colors ${
                    isCurrent
                      ? 'border-[#0943FF] ring-2 ring-[#0943FF]/30 bg-[#0943FF] text-white'
                      : flagged
                      ? 'border-amber-400 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300'
                      : answered
                      ? 'border-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300'
                      : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {idx + 1}
                </button>
              );
            })}
          </div>

          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-1.5 text-xs text-slate-500">
            <div className="flex justify-between">
              <span>{dict.exam.answered}</span>
              <span className="font-mono font-semibold text-emerald-600">{answeredCount}</span>
            </div>
            <div className="flex justify-between">
              <span>{dict.exam.unanswered}</span>
              <span className="font-mono font-semibold">{questions.length - answeredCount}</span>
            </div>
          </div>
        </aside>
      </main>

      {/* Confirm Finish Modal */}
      <Modal
        open={confirmFinish}
        onClose={() => setConfirmFinish(false)}
        title={dict.exam.confirmFinishTitle}
      >
        <div className="space-y-4 text-sm">
          <p className="text-slate-600 dark:text-slate-300">{dict.exam.confirmFinishDesc}</p>
          <p className="text-xs font-mono text-slate-500">
            {dict.exam.answered}: {answeredCount} / {questions.length}
          </p>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setConfirmFinish(false)}
              className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-medium"
            >
              {dict.common.cancel}
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={handleSubmitExam}
              className="px-4 py-2 rounded-lg bg-[#0943FF] text-white text-xs font-semibold"
            >
              {submitting ? dict.common.loading : dict.common.confirm}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
