import { AlertCircle, BarChart2, BrainCircuit, Plus } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { useApp } from '../context/AppContext';
import { apiRequest } from '../lib/api';
import type { Question, Test } from '../types/platform';
import { SectionCard } from './Primitives';

interface AiStatus {
  apiConfigured: boolean;
  planEnabled: boolean;
  userPermitted: boolean;
}

interface GeneratedQuestionDraft {
  questionType: 'single_choice' | 'true_false';
  prompt: string;
  options: string[];
  correctIndex: number;
  points: number;
  explanation?: string;
}

export function AiAssistantPanel({
  tests,
  onImportQuestionsToBuilder,
}: {
  tests: Test[];
  onImportQuestionsToBuilder: (questions: Partial<Question>[]) => void;
}) {
  const { lang } = useApp();
  const [status, setStatus] = useState<AiStatus | null>(null);
  const [topic, setTopic] = useState('');
  const [sourceText, setSourceText] = useState('');
  const [count, setCount] = useState(4);
  const [generated, setGenerated] = useState<GeneratedQuestionDraft[]>([]);
  const [selectedTestId, setSelectedTestId] = useState(tests[0]?.id || '');
  const [analysisText, setAnalysisText] = useState('');
  const [loadingGen, setLoadingGen] = useState(false);
  const [loadingAnalyze, setLoadingAnalyze] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    apiRequest<AiStatus>('/api/ai/status')
      .then(setStatus)
      .catch(() => setStatus({ apiConfigured: false, planEnabled: false, userPermitted: false }));
  }, []);

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoadingGen(true);
    try {
      const res = await apiRequest<{ questions: GeneratedQuestionDraft[] }>('/api/ai/generate-questions', {
        method: 'POST',
        body: JSON.stringify({ topic, sourceText, count, language: lang }),
      });
      setGenerated(res.questions || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'AI request failed');
    } finally {
      setLoadingGen(false);
    }
  };

  const handleAnalyze = async () => {
    setError('');
    setLoadingAnalyze(true);
    try {
      const res = await apiRequest<{ analysis: string }>('/api/ai/analyze-results', {
        method: 'POST',
        body: JSON.stringify({ testId: selectedTestId || undefined, language: lang }),
      });
      setAnalysisText(res.analysis || '');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'AI analysis failed');
    } finally {
      setLoadingAnalyze(false);
    }
  };

  const importGenerated = () => {
    const mapped: Partial<Question>[] = generated.map((g) => ({
      id: `temp-${crypto.randomUUID().slice(0, 8)}`,
      questionType: g.questionType === 'true_false' ? 'true_false' : 'single_choice',
      prompt: g.prompt,
      points: g.points || 1,
      explanation: g.explanation,
      options:
        g.questionType === 'true_false'
          ? []
          : (g.options || []).map((label, idx) => ({
              id: `opt-${crypto.randomUUID().slice(0, 8)}`,
              label,
              orderIndex: idx,
              isCorrect: idx === g.correctIndex,
            })),
      correctPayload:
        g.questionType === 'true_false' ? { trueFalse: g.correctIndex === 0 } : {},
    }));
    onImportQuestionsToBuilder(mapped);
  };

  return (
    <div className="space-y-6">
      {status && (!status.apiConfigured || !status.planEnabled || !status.userPermitted) && (
        <div className="p-4 rounded-xl border border-amber-200 dark:border-amber-900 bg-amber-50/70 dark:bg-amber-950/30 flex items-start gap-3 text-xs text-amber-800 dark:text-amber-300">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">Статус AI Assistant</p>
            {!status.planEnabled && <p className="mt-1">Ваш текущий тарифный план не включает AI-модуль (требуется Pro или Business).</p>}
            {!status.userPermitted && <p className="mt-1">Администратор центра ограничил доступ к AI для вашей учётной записи.</p>}
            {!status.apiConfigured && (
              <p className="mt-1">
                AI-модуль готов к работе на стороне сервера. Для активации генерации добавьте GEMINI_API_KEY в переменные окружения сервера (без имитации ответов).
              </p>
            )}
          </div>
        </div>
      )}

      {error && (
        <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <SectionCard
          title="Генерация вопросов по теме или тексту"
          description="Создавайте структурированные задания и импортируйте в Конструктор тестов"
        >
          <form onSubmit={handleGenerate} className="space-y-3 text-sm">
            <input
              type="text"
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              placeholder="Тема (напр. Квадратные уравнения / English Present Perfect)"
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
            <textarea
              rows={4}
              value={sourceText}
              onChange={(e) => setSourceText(e.target.value)}
              placeholder="Или вставьте учебный текст для генерации вопросов..."
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs">
                <span>Количество:</span>
                <input
                  type="number"
                  min={1}
                  max={10}
                  value={count}
                  onChange={(e) => setCount(Number(e.target.value))}
                  className="w-16 px-2 py-1 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                />
              </div>
              <button
                type="submit"
                disabled={loadingGen || !status?.apiConfigured || !status?.planEnabled}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0943FF] hover:bg-[#0736D6] disabled:opacity-50 text-white text-xs font-semibold"
              >
                <BrainCircuit className="w-4 h-4" />
                <span>{loadingGen ? 'Генерация...' : 'Сгенерировать'}</span>
              </button>
            </div>
          </form>

          {generated.length > 0 && (
            <div className="mt-5 pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold">Сгенерировано: {generated.length}</span>
                <button
                  type="button"
                  onClick={importGenerated}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Открыть в Конструкторе</span>
                </button>
              </div>
              {generated.map((g, idx) => (
                <div key={idx} className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 text-xs space-y-1">
                  <p className="font-semibold">{idx + 1}. {g.prompt}</p>
                  <p className="text-slate-500">{(g.options || []).join(' · ')}</p>
                </div>
              ))}
            </div>
          )}
        </SectionCard>

        <SectionCard
          title="Анализ результатов и слабых тем"
          description="Выявление сложных вопросов и индивидуальные рекомендации по реальным попыткам"
        >
          <div className="space-y-3 text-sm">
            <select
              value={selectedTestId}
              onChange={(e) => setSelectedTestId(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              <option value="">Все доступные тесты</option>
              {tests.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.title}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={handleAnalyze}
              disabled={loadingAnalyze || !status?.apiConfigured || !status?.planEnabled}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0943FF] hover:bg-[#0736D6] disabled:opacity-50 text-white text-xs font-semibold"
            >
              <BarChart2 className="w-4 h-4" />
              <span>{loadingAnalyze ? 'Анализ...' : 'Проанализировать результаты'}</span>
            </button>

            {analysisText && (
              <div className="mt-4 p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-xs whitespace-pre-wrap leading-relaxed">
                {analysisText}
              </div>
            )}
          </div>
        </SectionCard>
      </div>
    </div>
  );
}
