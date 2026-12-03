import {
  ArrowDown,
  ArrowUp,
  Eye,
  GripVertical,
  Image as ImageIcon,
  Plus,
  Save,
  Send,
  Trash2,
  Volume2,
} from 'lucide-react';
import React, { useState } from 'react';
import { useApp } from '../context/AppContext';
import { apiRequest, fileToBase64 } from '../lib/api';
import type { Group, Question, QuestionType, Subject, Test, TestStatus } from '../types/platform';
import { Modal, SectionCard } from './Primitives';
import { PublishTestModal } from './PublishTestModal';

interface TestBuilderProps {
  initialTest?: Test | null;
  subjects: Subject[];
  groups: Group[];
  questionBank: Question[];
  canPublish: boolean;
  onSaved: () => void;
  onCancel: () => void;
}

function makeEmptyQuestion(type: QuestionType = 'single_choice'): Partial<Question> {
  const opt1 = `opt-${crypto.randomUUID().slice(0, 8)}`;
  const opt2 = `opt-${crypto.randomUUID().slice(0, 8)}`;
  return {
    id: `temp-${crypto.randomUUID().slice(0, 8)}`,
    questionType: type,
    prompt: '',
    points: 1,
    inQuestionBank: false,
    options:
      type === 'true_false' || type === 'text_answer' || type === 'fill_blanks'
        ? []
        : [
            { id: opt1, label: '', pairLabel: '', orderIndex: 0, isCorrect: true },
            { id: opt2, label: '', pairLabel: '', orderIndex: 1, isCorrect: false },
          ],
    correctPayload: {
      trueFalse: true,
      acceptedText: [],
      blanks: [''],
      orderingIds: [opt1, opt2],
    },
    explanation: '',
  };
}

export function TestBuilder({
  initialTest,
  subjects,
  groups,
  questionBank,
  canPublish,
  onSaved,
  onCancel,
}: TestBuilderProps) {
  const { dict } = useApp();
  const [title, setTitle] = useState(initialTest?.title || '');
  const [subjectId, setSubjectId] = useState(initialTest?.subjectId || '');
  const [topic, setTopic] = useState(initialTest?.topic || '');
  const [description, setDescription] = useState(initialTest?.description || '');
  const [durationMinutes, setDurationMinutes] = useState(initialTest?.durationMinutes || 30);
  const [passingScore, setPassingScore] = useState(initialTest?.passingScore ?? 60);
  const [maxAttempts, setMaxAttempts] = useState(initialTest?.maxAttempts || 1);
  const [shuffleQuestions, setShuffleQuestions] = useState(Boolean(initialTest?.shuffleQuestions));
  const [shuffleOptions, setShuffleOptions] = useState(Boolean(initialTest?.shuffleOptions));
  const [startsAt, setStartsAt] = useState(initialTest?.startsAt ? initialTest.startsAt.slice(0, 16) : '');
  const [endsAt, setEndsAt] = useState(initialTest?.endsAt ? initialTest.endsAt.slice(0, 16) : '');
  const [assignedGroupIds, setAssignedGroupIds] = useState<string[]>(
    Array.from(new Set(initialTest?.assignedGroupIds || []))
  );

  const [questions, setQuestions] = useState<Partial<Question>[]>(
    initialTest?.questions && initialTest.questions.length > 0
      ? initialTest.questions
      : [makeEmptyQuestion('single_choice')]
  );
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const [previewIdx, setPreviewIdx] = useState<number | null>(null);
  const [bankOpen, setBankOpen] = useState(false);
  const [publishModalOpen, setPublishModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const addQuestion = (type: QuestionType) => {
    setQuestions((prev) => [...prev, makeEmptyQuestion(type)]);
  };

  const updateQuestion = (idx: number, patch: Partial<Question>) => {
    setQuestions((prev) => prev.map((q, i) => (i === idx ? { ...q, ...patch } : q)));
  };

  const removeQuestion = (idx: number) => {
    setQuestions((prev) => prev.filter((_, i) => i !== idx));
  };

  const moveQuestion = (from: number, to: number) => {
    if (to < 0 || to >= questions.length || from === to) return;
    setQuestions((prev) => {
      const next = [...prev];
      const [moved] = next.splice(from, 1);
      next.splice(to, 0, moved);
      return next;
    });
  };

  const uploadMedia = async (idx: number, kind: 'image' | 'audio', file: File) => {
    setError('');
    try {
      const base64Data = await fileToBase64(file);
      const res = await apiRequest<{ url: string }>('/api/media/upload', {
        method: 'POST',
        body: JSON.stringify({
          fileName: file.name,
          mimeType: file.type,
          base64Data,
        }),
      });
      if (kind === 'image') updateQuestion(idx, { imageUrl: res.url });
      else updateQuestion(idx, { audioUrl: res.url });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Media upload failed');
    }
  };

  const handleSave = async (status: TestStatus, overrideGroupIds?: string[]) => {
    if (!title.trim()) {
      setError('Укажите название теста');
      return;
    }
    if (questions.length === 0) {
      setError('Добавьте хотя бы один вопрос');
      return;
    }
    if (startsAt && endsAt && new Date(endsAt).getTime() <= new Date(startsAt).getTime()) {
      setError('Время окончания окна должно быть позже времени начала');
      return;
    }
    const effectiveGroupIds = Array.from(new Set(overrideGroupIds ?? assignedGroupIds));
    if (status === 'published' && effectiveGroupIds.length === 0) {
      setError(dict.common.selectAtLeastOneGroup);
      setPublishModalOpen(true);
      return;
    }
    setSaving(true);
    setError('');
    try {
      const payload = {
        title: title.trim(),
        subjectId: subjectId || null,
        topic: topic.trim(),
        description: description.trim(),
        durationMinutes,
        passingScore,
        maxAttempts,
        shuffleQuestions,
        shuffleOptions,
        startsAt: startsAt ? new Date(startsAt).toISOString() : null,
        endsAt: endsAt ? new Date(endsAt).toISOString() : null,
        assignedGroupIds: effectiveGroupIds,
        status,
        questions: questions.map((q) => ({
          ...q,
          correctPayload:
            q.questionType === 'ordering'
              ? { ...q.correctPayload, orderingIds: (q.options || []).map((o) => o.id) }
              : q.correctPayload,
        })),
      };

      if (initialTest?.id) {
        await apiRequest(`/api/tests/${initialTest.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
      } else {
        await apiRequest('/api/tests', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
      }
      setPublishModalOpen(false);
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save test');
    } finally {
      setSaving(false);
    }
  };

  const openPublishModal = () => {
    if (!title.trim()) {
      setError('Укажите название теста');
      return;
    }
    if (questions.length === 0) {
      setError('Добавьте хотя бы один вопрос');
      return;
    }
    if (startsAt && endsAt && new Date(endsAt).getTime() <= new Date(startsAt).getTime()) {
      setError('Время окончания окна должно быть позже времени начала');
      return;
    }
    setError('');
    setPublishModalOpen(true);
  };

  const questionTypes = Object.keys(dict.questionTypes) as QuestionType[];

  return (
    <div className="space-y-6">
      {error && (
        <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      {/* Test Settings Card */}
      <SectionCard
        title={initialTest ? `${dict.common.edit}: ${initialTest.title}` : dict.menu.createTest}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onCancel}
              className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium"
            >
              {dict.common.cancel}
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => handleSave('draft')}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{dict.common.saveDraft}</span>
            </button>
            {canPublish && initialTest?.status === 'published' && (
              <button
                type="button"
                disabled={saving}
                onClick={() => handleSave('published')}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg border border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 text-xs font-semibold hover:bg-emerald-50 dark:hover:bg-emerald-950/30"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{dict.common.saveChanges}</span>
              </button>
            )}
            {canPublish && (
              <button
                type="button"
                disabled={saving}
                onClick={openPublishModal}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-[#0943FF] hover:bg-[#0736D6] text-white text-xs font-semibold"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{dict.common.publishTest}</span>
              </button>
            )}
          </div>
        }
      >
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-sm">
          <div className="md:col-span-2">
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              {dict.common.name} *
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Напр. Финальный экзамен по математике"
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              {dict.menu.subjects}
            </label>
            <select
              value={subjectId}
              onChange={(e) => setSubjectId(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              <option value="">—</option>
              {subjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Тема</label>
            <input
              type="text"
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              Длительность ({dict.common.minutes})
            </label>
            <input
              type="number"
              min={1}
              value={durationMinutes}
              onChange={(e) => setDurationMinutes(Number(e.target.value))}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Проходной (%)
              </label>
              <input
                type="number"
                min={0}
                max={100}
                value={passingScore}
                onChange={(e) => setPassingScore(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                {dict.common.attempts}
              </label>
              <input
                type="number"
                min={1}
                value={maxAttempts}
                onChange={(e) => setMaxAttempts(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
              />
            </div>
          </div>

          <div className="md:col-span-3">
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              {dict.common.description}
            </label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Начало окна</label>
            <input
              type="datetime-local"
              value={startsAt}
              onChange={(e) => setStartsAt(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Окончание окна</label>
            <input
              type="datetime-local"
              value={endsAt}
              onChange={(e) => setEndsAt(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
            />
            <p className="mt-1 text-[11px] text-slate-400">Оставьте поля пустыми для бессрочного доступа</p>
          </div>
          <div className="flex flex-col justify-end gap-2 text-xs">
            <label className="inline-flex items-center gap-2">
              <input
                type="checkbox"
                checked={shuffleQuestions}
                onChange={(e) => setShuffleQuestions(e.target.checked)}
              />
              <span>Перемешивать вопросы</span>
            </label>
            <label className="inline-flex items-center gap-2">
              <input
                type="checkbox"
                checked={shuffleOptions}
                onChange={(e) => setShuffleOptions(e.target.checked)}
              />
              <span>Перемешивать варианты ответов</span>
            </label>
          </div>

          {groups.length > 0 && (
            <div className="md:col-span-3 pt-2 border-t border-slate-100 dark:border-slate-800">
              <p className="text-xs font-semibold text-slate-600 dark:text-slate-400 mb-2">
                Назначить группам ({assignedGroupIds.length})
              </p>
              <div className="flex flex-wrap gap-2">
                {groups.map((g) => (
                  <label
                    key={g.id}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={assignedGroupIds.includes(g.id)}
                      onChange={(e) =>
                        setAssignedGroupIds((prev) =>
                          e.target.checked
                            ? Array.from(new Set([...prev, g.id]))
                            : prev.filter((id) => id !== g.id)
                        )
                      }
                    />
                    <span>{g.name}</span>
                  </label>
                ))}
              </div>
            </div>
          )}
        </div>
      </SectionCard>

      {/* Questions List with Drag-and-Drop */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-base font-display font-semibold text-slate-900 dark:text-white">
            Вопросы ({questions.length}) · Всего баллов:{' '}
            <span className="font-mono tabular-nums text-[#0943FF]">
              {questions.reduce((s, q) => s + Number(q.points || 1), 0)}
            </span>
          </h3>
          <div className="flex flex-wrap items-center gap-2">
            {questionBank.length > 0 && (
              <button
                type="button"
                onClick={() => setBankOpen(true)}
                className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold"
              >
                + Из банка вопросов ({questionBank.length})
              </button>
            )}
            <button
              type="button"
              onClick={() => addQuestion('single_choice')}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#0943FF] text-white text-xs font-semibold"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Добавить вопрос</span>
            </button>
          </div>
        </div>

        {questions.map((q, idx) => {
          const qType = (q.questionType || 'single_choice') as QuestionType;
          const opts = q.options || [];

          return (
            <div
              key={q.id || idx}
              draggable
              onDragStart={() => setDragIdx(idx)}
              onDragOver={(e) => e.preventDefault()}
              onDrop={() => {
                if (dragIdx !== null) moveQuestion(dragIdx, idx);
                setDragIdx(null);
              }}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
                <div className="flex items-center gap-2">
                  <span className="cursor-grab text-slate-400 hover:text-slate-600" title="Drag to reorder">
                    <GripVertical className="w-4 h-4" />
                  </span>
                  <span className="font-mono text-xs font-bold text-[#0943FF] tabular-nums">
                    #{idx + 1}
                  </span>
                  <select
                    value={qType}
                    onChange={(e) => {
                      const nextType = e.target.value as QuestionType;
                      const template = makeEmptyQuestion(nextType);
                      updateQuestion(idx, {
                        questionType: nextType,
                        options:
                          nextType === 'true_false' || nextType === 'text_answer' || nextType === 'fill_blanks'
                            ? []
                            : opts.length > 0
                            ? opts
                            : template.options,
                      });
                    }}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-medium"
                  >
                    {questionTypes.map((qt) => (
                      <option key={qt} value={qt}>
                        {dict.questionTypes[qt]}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex items-center gap-2">
                  <div className="flex items-center gap-1.5 text-xs">
                    <span className="text-slate-500">{dict.common.points}:</span>
                    <input
                      type="number"
                      min={0.5}
                      step={0.5}
                      value={q.points ?? 1}
                      onChange={(e) => updateQuestion(idx, { points: Number(e.target.value) })}
                      className="w-16 px-2 py-1 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-xs"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => moveQuestion(idx, idx - 1)}
                    disabled={idx === 0}
                    className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700 disabled:opacity-30"
                    aria-label="Move up"
                  >
                    <ArrowUp className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => moveQuestion(idx, idx + 1)}
                    disabled={idx === questions.length - 1}
                    className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700 disabled:opacity-30"
                    aria-label="Move down"
                  >
                    <ArrowDown className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewIdx(idx)}
                    className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"
                    title="Preview"
                  >
                    <Eye className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => removeQuestion(idx)}
                    className="p-1.5 rounded-md text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30"
                    aria-label="Remove question"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* Question Prompt & Media */}
              <div className="space-y-3">
                <textarea
                  rows={2}
                  value={q.prompt || ''}
                  onChange={(e) => updateQuestion(idx, { prompt: e.target.value })}
                  placeholder={
                    qType === 'fill_blanks'
                      ? 'Введите текст с пропусками, используя {{1}}, {{2}}...'
                      : 'Введите текст вопроса...'
                  }
                  className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                />

                <div className="flex flex-wrap items-center gap-3 text-xs">
                  <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800">
                    <ImageIcon className="w-3.5 h-3.5 text-[#0943FF]" />
                    <span>{q.imageUrl ? 'Заменить изображение' : 'Загрузить изображение'}</span>
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) uploadMedia(idx, 'image', file);
                      }}
                    />
                  </label>
                  <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800">
                    <Volume2 className="w-3.5 h-3.5 text-[#D49B27]" />
                    <span>{q.audioUrl ? 'Заменить аудио' : 'Загрузить аудио'}</span>
                    <input
                      type="file"
                      accept="audio/*"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) uploadMedia(idx, 'audio', file);
                      }}
                    />
                  </label>
                  <label className="inline-flex items-center gap-1.5 ml-auto text-slate-600 dark:text-slate-400">
                    <input
                      type="checkbox"
                      checked={Boolean(q.inQuestionBank)}
                      onChange={(e) => updateQuestion(idx, { inQuestionBank: e.target.checked })}
                    />
                    <span>Сохранить в Банк вопросов</span>
                  </label>
                </div>

                {q.imageUrl && (
                  <div className="relative inline-block">
                    <img src={q.imageUrl} alt="Question visual" className="max-h-44 rounded-lg border border-slate-200" />
                    <button
                      type="button"
                      onClick={() => updateQuestion(idx, { imageUrl: undefined })}
                      className="mt-1 text-xs text-red-600 hover:underline block"
                    >
                      Удалить изображение
                    </button>
                  </div>
                )}

                {q.audioUrl && (
                  <div className="flex items-center gap-3">
                    <audio controls src={q.audioUrl} className="h-9" />
                    <button
                      type="button"
                      onClick={() => updateQuestion(idx, { audioUrl: undefined })}
                      className="text-xs text-red-600 hover:underline"
                    >
                      Удалить аудио
                    </button>
                  </div>
                )}
              </div>

              {/* Type-specific Answer Config */}
              {(qType === 'single_choice' ||
                qType === 'multiple_choice' ||
                qType === 'image_question' ||
                qType === 'audio_question' ||
                qType === 'listening') && (
                <div className="space-y-2">
                  <p className="text-xs font-semibold text-slate-500">
                    Варианты ответа ({qType === 'multiple_choice' ? 'можно выбрать несколько' : 'выберите правильный'})
                  </p>
                  {opts.map((opt, oIdx) => (
                    <div key={opt.id} className="flex items-center gap-2">
                      <input
                        type={qType === 'multiple_choice' ? 'checkbox' : 'radio'}
                        name={`correct-${q.id || idx}`}
                        checked={Boolean(opt.isCorrect)}
                        onChange={(e) => {
                          const nextOpts = opts.map((o, i) => {
                            if (qType === 'multiple_choice') {
                              return i === oIdx ? { ...o, isCorrect: e.target.checked } : o;
                            }
                            return { ...o, isCorrect: i === oIdx };
                          });
                          updateQuestion(idx, { options: nextOpts });
                        }}
                      />
                      <input
                        type="text"
                        value={opt.label}
                        placeholder={`Вариант ${oIdx + 1}`}
                        onChange={(e) => {
                          const nextOpts = opts.map((o, i) => (i === oIdx ? { ...o, label: e.target.value } : o));
                          updateQuestion(idx, { options: nextOpts });
                        }}
                        className="flex-1 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                      />
                      <button
                        type="button"
                        onClick={() => updateQuestion(idx, { options: opts.filter((_, i) => i !== oIdx) })}
                        className="p-1.5 text-slate-400 hover:text-red-600"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                  <button
                    type="button"
                    onClick={() =>
                      updateQuestion(idx, {
                        options: [
                          ...opts,
                          {
                            id: `opt-${crypto.randomUUID().slice(0, 8)}`,
                            label: '',
                            orderIndex: opts.length,
                            isCorrect: false,
                          },
                        ],
                      })
                    }
                    className="text-xs font-semibold text-[#0943FF] hover:underline"
                  >
                    + Добавить вариант
                  </button>
                </div>
              )}

              {qType === 'true_false' && (
                <div className="flex items-center gap-4 text-sm">
                  <span className="text-xs font-semibold text-slate-500">Правильный ответ:</span>
                  <label className="inline-flex items-center gap-1.5">
                    <input
                      type="radio"
                      name={`tf-${q.id || idx}`}
                      checked={q.correctPayload?.trueFalse === true}
                      onChange={() =>
                        updateQuestion(idx, { correctPayload: { ...q.correctPayload, trueFalse: true } })
                      }
                    />
                    <span>Верно / True</span>
                  </label>
                  <label className="inline-flex items-center gap-1.5">
                    <input
                      type="radio"
                      name={`tf-${q.id || idx}`}
                      checked={q.correctPayload?.trueFalse === false}
                      onChange={() =>
                        updateQuestion(idx, { correctPayload: { ...q.correctPayload, trueFalse: false } })
                      }
                    />
                    <span>Неверно / False</span>
                  </label>
                </div>
              )}

              {qType === 'text_answer' && (
                <div>
                  <label className="block text-xs font-semibold text-slate-500 mb-1">
                    Эталонные ответы через запятую (оставьте пустым для ручной проверки преподавателем)
                  </label>
                  <input
                    type="text"
                    value={(q.correctPayload?.acceptedText || []).join(', ')}
                    onChange={(e) =>
                      updateQuestion(idx, {
                        correctPayload: {
                          ...q.correctPayload,
                          acceptedText: e.target.value
                            .split(',')
                            .map((s) => s.trim())
                            .filter(Boolean),
                        },
                      })
                    }
                    placeholder="Напр. 42, сорок два (или пусто для эссе)"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                  />
                </div>
              )}

              {qType === 'matching' && (
                <div className="space-y-2">
                  <p className="text-xs font-semibold text-slate-500">Пары сопоставления (Левый элемент → Правый элемент)</p>
                  {opts.map((opt, oIdx) => (
                    <div key={opt.id} className="grid grid-cols-1 sm:grid-cols-2 gap-2 items-center">
                      <input
                        type="text"
                        value={opt.label}
                        placeholder={`Левый ${oIdx + 1}`}
                        onChange={(e) =>
                          updateQuestion(idx, {
                            options: opts.map((o, i) => (i === oIdx ? { ...o, label: e.target.value } : o)),
                          })
                        }
                        className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                      />
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          value={opt.pairLabel || ''}
                          placeholder={`Соответствие ${oIdx + 1}`}
                          onChange={(e) =>
                            updateQuestion(idx, {
                              options: opts.map((o, i) => (i === oIdx ? { ...o, pairLabel: e.target.value } : o)),
                            })
                          }
                          className="flex-1 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                        />
                        <button
                          type="button"
                          onClick={() => updateQuestion(idx, { options: opts.filter((_, i) => i !== oIdx) })}
                          className="p-1.5 text-slate-400 hover:text-red-600"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                  <button
                    type="button"
                    onClick={() =>
                      updateQuestion(idx, {
                        options: [
                          ...opts,
                          {
                            id: `opt-${crypto.randomUUID().slice(0, 8)}`,
                            label: '',
                            pairLabel: '',
                            orderIndex: opts.length,
                          },
                        ],
                      })
                    }
                    className="text-xs font-semibold text-[#0943FF] hover:underline"
                  >
                    + Добавить пару
                  </button>
                </div>
              )}

              {qType === 'fill_blanks' && (
                <div className="space-y-2">
                  <p className="text-xs font-semibold text-slate-500">Правильные значения пропусков по порядку</p>
                  {(q.correctPayload?.blanks || ['']).map((b, bIdx) => (
                    <div key={bIdx} className="flex items-center gap-2">
                      <span className="font-mono text-xs text-slate-500">{`{{${bIdx + 1}}}`}</span>
                      <input
                        type="text"
                        value={b}
                        onChange={(e) => {
                          const next = [...(q.correctPayload?.blanks || [''])];
                          next[bIdx] = e.target.value;
                          updateQuestion(idx, { correctPayload: { ...q.correctPayload, blanks: next } });
                        }}
                        className="flex-1 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                      />
                    </div>
                  ))}
                  <button
                    type="button"
                    onClick={() =>
                      updateQuestion(idx, {
                        correctPayload: {
                          ...q.correctPayload,
                          blanks: [...(q.correctPayload?.blanks || ['']), ''],
                        },
                      })
                    }
                    className="text-xs font-semibold text-[#0943FF] hover:underline"
                  >
                    + Добавить пропуск
                  </button>
                </div>
              )}

              {qType === 'ordering' && (
                <div className="space-y-2">
                  <p className="text-xs font-semibold text-slate-500">
                    Задайте элементы в ПРАВИЛЬНОМ порядке (студент получит их перемешанными)
                  </p>
                  {opts.map((opt, oIdx) => (
                    <div key={opt.id} className="flex items-center gap-2">
                      <span className="font-mono text-xs text-slate-500 w-5">{oIdx + 1}.</span>
                      <input
                        type="text"
                        value={opt.label}
                        onChange={(e) =>
                          updateQuestion(idx, {
                            options: opts.map((o, i) => (i === oIdx ? { ...o, label: e.target.value } : o)),
                          })
                        }
                        className="flex-1 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                      />
                      <button
                        type="button"
                        onClick={() => updateQuestion(idx, { options: opts.filter((_, i) => i !== oIdx) })}
                        className="p-1.5 text-slate-400 hover:text-red-600"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                  <button
                    type="button"
                    onClick={() =>
                      updateQuestion(idx, {
                        options: [
                          ...opts,
                          {
                            id: `opt-${crypto.randomUUID().slice(0, 8)}`,
                            label: '',
                            orderIndex: opts.length,
                          },
                        ],
                      })
                    }
                    className="text-xs font-semibold text-[#0943FF] hover:underline"
                  >
                    + Добавить шаг
                  </button>
                </div>
              )}

              <div>
                <input
                  type="text"
                  value={q.explanation || ''}
                  onChange={(e) => updateQuestion(idx, { explanation: e.target.value })}
                  placeholder="Объяснение ответа для студента после экзамена (опционально)"
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-xs"
                />
              </div>
            </div>
          );
        })}
      </div>

      {/* Live Preview Modal */}
      <Modal
        open={previewIdx !== null}
        onClose={() => setPreviewIdx(null)}
        title={`Предпросмотр вопроса #${(previewIdx ?? 0) + 1}`}
      >
        {previewIdx !== null && questions[previewIdx] && (
          <div className="space-y-4">
            <p className="text-xs text-slate-500">
              {dict.questionTypes[(questions[previewIdx].questionType || 'single_choice') as QuestionType]} ·{' '}
              {questions[previewIdx].points} {dict.common.points}
            </p>
            <p className="text-base font-medium text-slate-900 dark:text-white">
              {questions[previewIdx].prompt || 'Текст вопроса не заполнен'}
            </p>
            {questions[previewIdx].imageUrl && (
              <img src={questions[previewIdx].imageUrl} alt="Preview" className="max-h-52 rounded-lg" />
            )}
            {questions[previewIdx].audioUrl && <audio controls src={questions[previewIdx].audioUrl} className="w-full" />}
            {(questions[previewIdx].options || []).length > 0 && (
              <div className="space-y-2">
                {(questions[previewIdx].options || []).map((o) => (
                  <div key={o.id} className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 text-sm">
                    {o.label || '—'} {o.pairLabel ? `→ ${o.pairLabel}` : ''}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* Import from Question Bank Modal */}
      <Modal open={bankOpen} onClose={() => setBankOpen(false)} title={dict.menu.questionBank} maxWidth="max-w-2xl">
        <div className="space-y-2 max-h-96 overflow-y-auto">
          {questionBank.map((bq) => (
            <div
              key={bq.id}
              className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3"
            >
              <div className="min-w-0">
                <p className="text-xs text-[#0943FF] font-semibold">{dict.questionTypes[bq.questionType]}</p>
                <p className="text-sm truncate">{bq.prompt}</p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setQuestions((prev) => [
                    ...prev,
                    { ...bq, id: `temp-${crypto.randomUUID().slice(0, 8)}`, testId: null },
                  ]);
                  setBankOpen(false);
                }}
                className="px-3 py-1.5 rounded-lg bg-[#0943FF] text-white text-xs font-semibold shrink-0"
              >
                {dict.common.add}
              </button>
            </div>
          ))}
        </div>
      </Modal>

      <PublishTestModal
        open={publishModalOpen}
        onClose={() => setPublishModalOpen(false)}
        testTitle={title || initialTest?.title || ''}
        groups={groups}
        initialGroupIds={assignedGroupIds}
        busy={saving}
        onConfirmPublish={async (chosenIds) => {
          setAssignedGroupIds(chosenIds);
          await handleSave('published', chosenIds);
        }}
      />
    </div>
  );
}
