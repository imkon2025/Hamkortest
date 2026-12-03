import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  Eye,
  History,
  PlayCircle,
  Plus,
  Save,
  ShieldCheck,
  Sparkles,
  XCircle,
} from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { useApp } from '../context/AppContext';
import { apiRequest } from '../lib/api';
import type {
  BillingSettings,
  Organization,
  PaymentRecord,
  Plan,
  SubscriptionHistoryItem,
  SubscriptionRecord,
  UserRecord,
} from '../types/platform';
import { formatLimitValue, subscriptionStatusTone } from './CenterSubscriptionSection';
import { Modal, SectionCard, StatusLabel } from './Primitives';
import { ProofViewerModal } from './ProofViewerModal';

export interface CenterDetailBundle {
  organization: Organization;
  subscription: SubscriptionRecord | null;
  effectivePlan: Plan;
  subscribedPlan: Plan;
  trialDaysRemaining: number | null;
  subscriptionDaysRemaining: number | null;
  usage: {
    students: number;
    teachers: number;
    tests: number;
  };
  payments: PaymentRecord[];
  history: SubscriptionHistoryItem[];
  users: UserRecord[];
}

export function PlanEditorCard({
  plan,
  onSave,
}: {
  plan: Plan;
  onSave: (updated: Plan) => Promise<void>;
}) {
  const [form, setForm] = useState<Plan>(plan);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);

  useEffect(() => {
    setForm(plan);
  }, [plan]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSavedNotice(false);
    try {
      await onSave(form);
      setSavedNotice(true);
      setTimeout(() => setSavedNotice(false), 2500);
    } finally {
      setSaving(false);
    }
  };

  return (
    <SectionCard
      title={`${form.nameEn} (${form.code})`}
      description={form.priceLabel}
      actions={
        <StatusLabel
          tone={form.isActive ? 'success' : 'neutral'}
          text={form.isActive ? 'Активен' : 'Скрыт'}
        />
      }
    >
      <form onSubmit={handleSave} className="space-y-3 text-xs">
        <div className="grid grid-cols-3 gap-2">
          <div>
            <label className="block text-slate-500 mb-1">RU</label>
            <input
              type="text"
              value={form.nameRu}
              onChange={(e) => setForm({ ...form, nameRu: e.target.value })}
              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>
          <div>
            <label className="block text-slate-500 mb-1">TG</label>
            <input
              type="text"
              value={form.nameTg}
              onChange={(e) => setForm({ ...form, nameTg: e.target.value })}
              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>
          <div>
            <label className="block text-slate-500 mb-1">EN</label>
            <input
              type="text"
              value={form.nameEn}
              onChange={(e) => setForm({ ...form, nameEn: e.target.value })}
              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>
        </div>

        <div>
          <label className="block text-slate-500 mb-1">Описание (RU)</label>
          <input
            type="text"
            value={form.descriptionRu}
            onChange={(e) => setForm({ ...form, descriptionRu: e.target.value })}
            className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
          />
        </div>

        <div className="grid grid-cols-3 gap-2">
          <div>
            <label className="block text-slate-500 mb-1">Цена</label>
            <input
              type="number"
              min={0}
              step="any"
              value={form.price}
              onChange={(e) => setForm({ ...form, price: Number(e.target.value) })}
              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono tabular-nums"
            />
          </div>
          <div>
            <label className="block text-slate-500 mb-1">Валюта</label>
            <input
              type="text"
              value={form.currency}
              onChange={(e) => setForm({ ...form, currency: e.target.value })}
              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>
          <div>
            <label className="block text-slate-500 mb-1">Период</label>
            <select
              value={form.billingPeriod}
              onChange={(e) =>
                setForm({ ...form, billingPeriod: e.target.value as 'monthly' | 'yearly' })
              }
              className="w-full px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              <option value="monthly">Месяц</option>
              <option value="yearly">Год</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2">
          <div>
            <label className="block text-slate-500 mb-1">Студенты</label>
            <input
              type="number"
              min={-1}
              value={form.maxStudents}
              onChange={(e) => setForm({ ...form, maxStudents: Number(e.target.value) })}
              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono tabular-nums"
            />
          </div>
          <div>
            <label className="block text-slate-500 mb-1">Преподав.</label>
            <input
              type="number"
              min={-1}
              value={form.maxTeachers}
              onChange={(e) => setForm({ ...form, maxTeachers: Number(e.target.value) })}
              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono tabular-nums"
            />
          </div>
          <div>
            <label className="block text-slate-500 mb-1">Тесты</label>
            <input
              type="number"
              min={-1}
              disabled={form.unlimitedTests}
              value={form.unlimitedTests ? -1 : form.maxTests}
              onChange={(e) => setForm({ ...form, maxTests: Number(e.target.value) })}
              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 disabled:opacity-50 font-mono tabular-nums"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="block text-slate-500 mb-1">Уровень аналитики</label>
            <select
              value={form.analyticsLevel}
              onChange={(e) =>
                setForm({
                  ...form,
                  analyticsLevel: e.target.value as 'basic' | 'detailed' | 'advanced',
                })
              }
              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              <option value="basic">Basic</option>
              <option value="detailed">Detailed</option>
              <option value="advanced">Advanced</option>
            </select>
          </div>
          <div>
            <label className="block text-slate-500 mb-1">Отчёты</label>
            <select
              value={form.reportsLevel}
              onChange={(e) =>
                setForm({ ...form, reportsLevel: e.target.value as 'basic' | 'extended' })
              }
              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              <option value="basic">Basic</option>
              <option value="extended">Extended</option>
            </select>
          </div>
        </div>

        <div className="pt-1 space-y-1.5 border-t border-slate-100 dark:border-slate-800">
          {(
            [
              ['unlimitedTests', 'Безлимит тестов'],
              ['excelExportEnabled', 'Экспорт в Excel'],
              ['ratingsEnabled', 'Рейтинги студентов'],
              ['aiEnabled', 'AI-ассистент'],
              ['prioritySupport', 'Приоритетная поддержка'],
              ['isActive', 'Тариф активен (доступен для выбора)'],
            ] as const
          ).map(([key, label]) => (
            <label key={key} className="flex items-center justify-between">
              <span className="text-slate-700 dark:text-slate-300">{label}</span>
              <input
                type="checkbox"
                checked={Boolean(form[key])}
                onChange={(e) => {
                  const checked = e.target.checked;
                  if (key === 'unlimitedTests') {
                    setForm({
                      ...form,
                      unlimitedTests: checked,
                      maxTests: checked ? -1 : form.maxTests > 0 ? form.maxTests : 50,
                    });
                  } else {
                    setForm({ ...form, [key]: checked });
                  }
                }}
              />
            </label>
          ))}
        </div>

        <div className="pt-2 flex items-center justify-between gap-2">
          {savedNotice ? (
            <span className="text-emerald-600 font-semibold inline-flex items-center gap-1">
              <CheckCircle2 className="w-3.5 h-3.5" /> Сохранено
            </span>
          ) : (
            <span />
          )}
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0943FF] hover:bg-[#0736D6] disabled:opacity-50 text-white font-semibold"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{saving ? 'Сохранение...' : 'Сохранить тариф'}</span>
          </button>
        </div>
      </form>
    </SectionCard>
  );
}

export function CreatePlanModal({
  open,
  onClose,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  onCreated: () => void;
}) {
  const [form, setForm] = useState({
    code: '',
    nameRu: '',
    nameTg: '',
    nameEn: '',
    descriptionRu: '',
    price: 99,
    currency: 'сомони',
    billingPeriod: 'monthly' as 'monthly' | 'yearly',
    maxStudents: 150,
    maxTeachers: 15,
    maxTests: 100,
    unlimitedTests: false,
    analyticsLevel: 'detailed' as 'basic' | 'detailed' | 'advanced',
    reportsLevel: 'extended' as 'basic' | 'extended',
    excelExportEnabled: true,
    ratingsEnabled: true,
    aiEnabled: false,
    prioritySupport: false,
  });
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSaving(true);
    try {
      await apiRequest('/api/super-admin/plans', {
        method: 'POST',
        body: JSON.stringify(form),
      });
      onCreated();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось создать тариф');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title="Создать новый тарифный план" maxWidth="max-w-xl">
      <form onSubmit={handleSubmit} className="space-y-3 text-xs">
        {error && (
          <div className="p-2.5 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-red-700 dark:text-red-300">
            {error}
          </div>
        )}
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block font-medium mb-1">Код (латиница) *</label>
            <input
              type="text"
              required
              placeholder="enterprise"
              value={form.code}
              onChange={(e) => setForm({ ...form, code: e.target.value })}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>
          <div>
            <label className="block font-medium mb-1">Название (EN) *</label>
            <input
              type="text"
              required
              placeholder="Enterprise"
              value={form.nameEn}
              onChange={(e) => setForm({ ...form, nameEn: e.target.value })}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block font-medium mb-1">Название (RU)</label>
            <input
              type="text"
              value={form.nameRu}
              onChange={(e) => setForm({ ...form, nameRu: e.target.value })}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>
          <div>
            <label className="block font-medium mb-1">Название (TG)</label>
            <input
              type="text"
              value={form.nameTg}
              onChange={(e) => setForm({ ...form, nameTg: e.target.value })}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>
        </div>
        <div className="grid grid-cols-3 gap-3">
          <div>
            <label className="block font-medium mb-1">Цена</label>
            <input
              type="number"
              min={0}
              value={form.price}
              onChange={(e) => setForm({ ...form, price: Number(e.target.value) })}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
            />
          </div>
          <div>
            <label className="block font-medium mb-1">Валюта</label>
            <input
              type="text"
              value={form.currency}
              onChange={(e) => setForm({ ...form, currency: e.target.value })}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>
          <div>
            <label className="block font-medium mb-1">Период</label>
            <select
              value={form.billingPeriod}
              onChange={(e) =>
                setForm({ ...form, billingPeriod: e.target.value as 'monthly' | 'yearly' })
              }
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              <option value="monthly">Месяц</option>
              <option value="yearly">Год</option>
            </select>
          </div>
        </div>
        <div className="grid grid-cols-3 gap-3">
          <div>
            <label className="block font-medium mb-1">Студенты</label>
            <input
              type="number"
              min={-1}
              value={form.maxStudents}
              onChange={(e) => setForm({ ...form, maxStudents: Number(e.target.value) })}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
            />
          </div>
          <div>
            <label className="block font-medium mb-1">Преподаватели</label>
            <input
              type="number"
              min={-1}
              value={form.maxTeachers}
              onChange={(e) => setForm({ ...form, maxTeachers: Number(e.target.value) })}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
            />
          </div>
          <div>
            <label className="block font-medium mb-1">Тесты</label>
            <input
              type="number"
              min={-1}
              disabled={form.unlimitedTests}
              value={form.unlimitedTests ? -1 : form.maxTests}
              onChange={(e) => setForm({ ...form, maxTests: Number(e.target.value) })}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
            />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2 pt-2">
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={form.unlimitedTests}
              onChange={(e) => setForm({ ...form, unlimitedTests: e.target.checked })}
            />
            <span>Безлимит тестов</span>
          </label>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={form.excelExportEnabled}
              onChange={(e) => setForm({ ...form, excelExportEnabled: e.target.checked })}
            />
            <span>Экспорт Excel</span>
          </label>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={form.aiEnabled}
              onChange={(e) => setForm({ ...form, aiEnabled: e.target.checked })}
            />
            <span>AI-ассистент</span>
          </label>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={form.prioritySupport}
              onChange={(e) => setForm({ ...form, prioritySupport: e.target.checked })}
            />
            <span>Приоритетная поддержка</span>
          </label>
        </div>
        <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700"
          >
            Отмена
          </button>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0943FF] text-white font-semibold"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{saving ? 'Создание...' : 'Создать тариф'}</span>
          </button>
        </div>
      </form>
    </Modal>
  );
}

export function SuspendCenterModal({
  org,
  onClose,
  onConfirmed,
}: {
  org: Organization | null;
  onClose: () => void;
  onConfirmed: () => void;
}) {
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    setReason('');
    setError('');
  }, [org]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!org) return;
    if (!reason.trim()) {
      setError('Укажите причину приостановки');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await apiRequest(`/api/super-admin/centers/${org.id}/suspend`, {
        method: 'POST',
        body: JSON.stringify({ reason: reason.trim() }),
      });
      onConfirmed();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ошибка приостановки');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={Boolean(org)}
      onClose={onClose}
      title={org ? `Приостановить центр: ${org.name}` : ''}
    >
      <form onSubmit={handleSubmit} className="space-y-3 text-xs">
        {error && (
          <div className="p-2.5 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-red-700 dark:text-red-300">
            {error}
          </div>
        )}
        <p className="text-slate-600 dark:text-slate-300">
          После приостановки пользователи центра не смогут выполнять вход и создавать новые тесты до восстановления доступа.
        </p>
        <div>
          <label className="block font-medium mb-1">Причина приостановки *</label>
          <textarea
            rows={3}
            required
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Например: Просрочена оплата подписки более 10 дней"
            className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
          />
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700"
          >
            Отмена
          </button>
          <button
            type="submit"
            disabled={busy}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white font-semibold"
          >
            <Ban className="w-3.5 h-3.5" />
            <span>{busy ? 'Приостановка...' : 'Приостановить'}</span>
          </button>
        </div>
      </form>
    </Modal>
  );
}

export function PaymentVerificationModal({
  payment,
  onClose,
  onActionCompleted,
}: {
  payment: PaymentRecord | null;
  onClose: () => void;
  onActionCompleted: () => void;
}) {
  const { dict } = useApp();
  const [rejectionReason, setRejectionReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [previewOpen, setPreviewOpen] = useState(false);

  useEffect(() => {
    setRejectionReason(payment?.rejectionReason || '');
    setError('');
  }, [payment]);

  const handleApprove = async () => {
    if (!payment) return;
    setBusy(true);
    setError('');
    try {
      await apiRequest(`/api/super-admin/payments/${payment.id}/approve`, { method: 'POST' });
      onActionCompleted();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ошибка подтверждения платежа');
    } finally {
      setBusy(false);
    }
  };

  const handleReject = async () => {
    if (!payment) return;
    if (!rejectionReason.trim()) {
      setError('Укажите обязательную причину отклонения платежа');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await apiRequest(`/api/super-admin/payments/${payment.id}/reject`, {
        method: 'POST',
        body: JSON.stringify({ reason: rejectionReason.trim() }),
      });
      onActionCompleted();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ошибка отклонения платежа');
    } finally {
      setBusy(false);
    }
  };

  const pStatusKey = (payment?.status || 'pending') as keyof typeof dict.billing.paymentStatuses;

  return (
    <>
      <Modal
        open={Boolean(payment)}
        onClose={onClose}
        title={payment ? `Проверка чека · ${payment.referenceCode}` : ''}
        maxWidth="max-w-2xl"
      >
        {payment && (
          <div className="space-y-4 text-xs">
            {error && (
              <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-red-700 dark:text-red-300">
                {error}
              </div>
            )}

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60">
              <div>
                <p className="text-slate-500">Центр</p>
                <p className="mt-0.5 font-semibold text-slate-900 dark:text-white">{payment.organizationName}</p>
              </div>
              <div>
                <p className="text-slate-500">Тариф / Период</p>
                <p className="mt-0.5 font-semibold">
                  {payment.planNameSnapshot} · {payment.periodMonths || 1} мес.
                </p>
              </div>
              <div>
                <p className="text-slate-500">Сумма</p>
                <p className="mt-0.5 font-mono font-bold text-[#0943FF] dark:text-blue-400">
                  {payment.amount} {payment.currency}
                </p>
              </div>
              <div>
                <p className="text-slate-500">{dict.common.status}</p>
                <div className="mt-0.5">
                  <StatusLabel
                    tone={
                      payment.status === 'approved' || payment.status === 'paid'
                        ? 'success'
                        : payment.status === 'pending'
                        ? 'warning'
                        : 'danger'
                    }
                    text={dict.billing.paymentStatuses[pStatusKey] || payment.status}
                  />
                </div>
              </div>
            </div>

            {payment.comment && (
              <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800">
                <p className="text-slate-500 mb-0.5">Комментарий центра:</p>
                <p className="text-slate-900 dark:text-white">{payment.comment}</p>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl border border-slate-200 dark:border-slate-800">
              <div>
                <p className="font-semibold text-slate-900 dark:text-white">
                  Файл квитанции: {payment.proofFileName || 'Без файла (ручная запись)'}
                </p>
                <p className="text-slate-500 font-mono">
                  Отправлено: {new Date(payment.submittedAt || payment.createdAt).toLocaleString()}
                </p>
              </div>
              {payment.proofFilePath && (
                <button
                  type="button"
                  onClick={() => setPreviewOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 font-semibold"
                >
                  <Eye className="w-4 h-4 text-[#0943FF]" />
                  <span>Открыть чек (Изображение / PDF)</span>
                </button>
              )}
            </div>

            {payment.status === 'pending' ? (
              <div className="space-y-3 pt-2 border-t border-slate-200 dark:border-slate-800">
                <div>
                  <label className="block font-medium mb-1">
                    Причина отклонения (обязательно при отклонении)
                  </label>
                  <input
                    type="text"
                    value={rejectionReason}
                    onChange={(e) => setRejectionReason(e.target.value)}
                    placeholder="Например: Чек нечитаем или сумма не совпадает"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                  />
                </div>
                <div className="flex flex-wrap items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={onClose}
                    className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700"
                  >
                    Закрыть
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleReject}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white font-semibold"
                  >
                    <XCircle className="w-4 h-4" />
                    <span>Отклонить платёж</span>
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleApprove}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-semibold"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Подтвердить оплату</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/50 text-slate-600 dark:text-slate-300">
                {payment.reviewedAt && (
                  <p>
                    Проверено: {new Date(payment.reviewedAt).toLocaleString()} ({payment.reviewerName || 'Super Admin'})
                  </p>
                )}
                {payment.rejectionReason && (
                  <p className="mt-1 text-red-600 dark:text-red-400">
                    Причина отклонения: {payment.rejectionReason}
                  </p>
                )}
              </div>
            )}
          </div>
        )}
      </Modal>

      <ProofViewerModal
        open={previewOpen}
        onClose={() => setPreviewOpen(false)}
        proofUrl={payment?.proofFilePath || null}
        fileName={payment?.proofFileName}
        mimeType={payment?.proofMimeType}
        title={payment ? `${payment.organizationName} · ${payment.referenceCode}` : undefined}
      />
    </>
  );
}

export function BillingSettingsModal({
  open,
  onClose,
  settings,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  settings: BillingSettings;
  onSaved: () => void;
}) {
  const [form, setForm] = useState<BillingSettings>(settings);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setForm(settings);
  }, [settings]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await apiRequest('/api/super-admin/billing-settings', {
        method: 'PATCH',
        body: JSON.stringify(form),
      });
      onSaved();
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title="Реквизиты и инструкции оплаты" maxWidth="max-w-xl">
      <form onSubmit={handleSubmit} className="space-y-3 text-xs">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block font-medium mb-1">Получатель</label>
            <input
              type="text"
              value={form.recipientName}
              onChange={(e) => setForm({ ...form, recipientName: e.target.value })}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>
          <div>
            <label className="block font-medium mb-1">Банк / Кошелёк</label>
            <input
              type="text"
              value={form.bankName}
              onChange={(e) => setForm({ ...form, bankName: e.target.value })}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>
          <div>
            <label className="block font-medium mb-1">Номер карты / Счёта</label>
            <input
              type="text"
              value={form.accountOrCard}
              onChange={(e) => setForm({ ...form, accountOrCard: e.target.value })}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
            />
          </div>
          <div>
            <label className="block font-medium mb-1">Телефон для перевода</label>
            <input
              type="text"
              value={form.paymentPhone}
              onChange={(e) => setForm({ ...form, paymentPhone: e.target.value })}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
            />
          </div>
        </div>
        <div>
          <label className="block font-medium mb-1">Контакт поддержки</label>
          <input
            type="text"
            value={form.supportContact}
            onChange={(e) => setForm({ ...form, supportContact: e.target.value })}
            className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
          />
        </div>
        <div>
          <label className="block font-medium mb-1">Инструкция (RU)</label>
          <textarea
            rows={2}
            value={form.paymentInstructionsRu}
            onChange={(e) => setForm({ ...form, paymentInstructionsRu: e.target.value })}
            className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
          />
        </div>
        <div>
          <label className="block font-medium mb-1">Инструкция (TG)</label>
          <textarea
            rows={2}
            value={form.paymentInstructionsTg}
            onChange={(e) => setForm({ ...form, paymentInstructionsTg: e.target.value })}
            className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
          />
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700"
          >
            Отмена
          </button>
          <button
            type="submit"
            disabled={saving}
            className="px-4 py-2 rounded-lg bg-[#0943FF] text-white font-semibold"
          >
            {saving ? 'Сохранение...' : 'Сохранить реквизиты'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

export function CenterDetailModal({
  orgId,
  onClose,
  onSuspendClick,
  onResumeClick,
  onInspectPayment,
}: {
  orgId: string | null;
  onClose: () => void;
  onSuspendClick: (org: Organization) => void;
  onResumeClick: (org: Organization) => void;
  onInspectPayment: (pay: PaymentRecord) => void;
}) {
  const { dict } = useApp();
  const [detail, setDetail] = useState<CenterDetailBundle | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!orgId) {
      setDetail(null);
      return;
    }
    setLoading(true);
    apiRequest<CenterDetailBundle>(`/api/super-admin/centers/${orgId}`)
      .then(setDetail)
      .catch(() => setDetail(null))
      .finally(() => setLoading(false));
  }, [orgId]);

  return (
    <Modal
      open={Boolean(orgId)}
      onClose={onClose}
      title={detail ? `Центр: ${detail.organization.name}` : 'Детали учебного центра'}
      maxWidth="max-w-3xl"
    >
      {loading || !detail ? (
        <p className="py-10 text-center text-xs text-slate-500">{dict.common.loading}</p>
      ) : (
        <div className="space-y-5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60">
            <div>
              <p className="text-sm font-bold text-slate-900 dark:text-white">{detail.organization.name}</p>
              <p className="text-slate-500 mt-0.5">
                {detail.organization.city || '—'} · {detail.organization.phone || '—'} · {detail.organization.email}
              </p>
              {detail.organization.suspensionReason && (
                <p className="mt-1 text-red-600 dark:text-red-400">
                  Причина приостановки: {detail.organization.suspensionReason}
                </p>
              )}
            </div>
            <div className="flex items-center gap-2">
              {detail.organization.status === 'active' ? (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onSuspendClick(detail.organization);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-600 text-white font-semibold"
                >
                  <Ban className="w-3.5 h-3.5" />
                  <span>Приостановить</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onResumeClick(detail.organization);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 text-white font-semibold"
                >
                  <PlayCircle className="w-3.5 h-3.5" />
                  <span>Восстановить доступ</span>
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800">
              <p className="text-slate-500">Тариф</p>
              <p className="mt-1 font-semibold text-[#0943FF]">{detail.effectivePlan.nameEn}</p>
            </div>
            <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800">
              <p className="text-slate-500">Статус подписки</p>
              <div className="mt-1">
                <StatusLabel
                  tone={subscriptionStatusTone(detail.subscription?.status || 'active')}
                  text={detail.subscription?.status || 'active'}
                />
              </div>
            </div>
            <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800">
              <p className="text-slate-500">Студенты / Преп.</p>
              <p className="mt-1 font-mono font-semibold tabular-nums">
                {detail.usage.students}/{formatLimitValue(detail.effectivePlan.maxStudents, detail.effectivePlan.maxStudents < 0)} ·{' '}
                {detail.usage.teachers}/{formatLimitValue(detail.effectivePlan.maxTeachers, detail.effectivePlan.maxTeachers < 0)}
              </p>
            </div>
            <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800">
              <p className="text-slate-500">Тесты</p>
              <p className="mt-1 font-mono font-semibold tabular-nums">
                {detail.usage.tests}/{formatLimitValue(detail.effectivePlan.maxTests, detail.effectivePlan.unlimitedTests)}
              </p>
            </div>
          </div>

          <div>
            <p className="font-semibold text-slate-900 dark:text-white mb-2">Платежи центра ({detail.payments.length})</p>
            {detail.payments.length === 0 ? (
              <p className="text-slate-500">{dict.common.noData}</p>
            ) : (
              <div className="space-y-2 max-h-40 overflow-y-auto">
                {detail.payments.map((p) => (
                  <div key={p.id} className="flex items-center justify-between p-2.5 rounded-lg border border-slate-200 dark:border-slate-800">
                    <div>
                      <span className="font-semibold">{p.planNameSnapshot}</span> ·{' '}
                      <span className="font-mono">{p.amount} {p.currency}</span> ·{' '}
                      <span className="text-slate-500">{p.status}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onInspectPayment(p);
                      }}
                      className="px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700"
                    >
                      Проверить
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div>
            <p className="font-semibold text-slate-900 dark:text-white mb-2">История подписки ({detail.history.length})</p>
            {detail.history.length === 0 ? (
              <p className="text-slate-500">{dict.common.noData}</p>
            ) : (
              <div className="space-y-1.5 max-h-40 overflow-y-auto">
                {detail.history.map((h) => (
                  <div key={h.id} className="flex items-center justify-between p-2 rounded-lg border border-slate-100 dark:border-slate-800">
                    <span>
                      <strong>{h.action}</strong>
                      {h.note ? ` — ${h.note}` : ''}
                    </span>
                    <span className="font-mono text-slate-400">{new Date(h.createdAt).toLocaleDateString()}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </Modal>
  );
}

export function TrialsManagementView({
  subscriptions,
  onUpdated,
}: {
  subscriptions: SubscriptionRecord[];
  onUpdated: () => void;
}) {
  const [filter, setFilter] = useState<'all' | '7d' | '3d' | 'expired'>('all');
  const [customDays, setCustomDays] = useState(7);
  const [busyId, setBusyId] = useState<string | null>(null);

  const trialRows = subscriptions.filter((s) => s.status === 'trial' || Boolean(s.trialEndsAt));
  const nowMs = Date.now();

  const filtered = trialRows.filter((s) => {
    const endMs = s.trialEndsAt ? new Date(s.trialEndsAt).getTime() : NaN;
    const daysLeft = Number.isNaN(endMs) ? 0 : Math.ceil((endMs - nowMs) / (24 * 60 * 60 * 1000));
    if (filter === 'expired') return s.status === 'expired' || daysLeft <= 0;
    if (filter === '3d') return s.status === 'trial' && daysLeft > 0 && daysLeft <= 3;
    if (filter === '7d') return s.status === 'trial' && daysLeft > 0 && daysLeft <= 7;
    return true;
  });

  const extendTrial = async (subId: string, days: number) => {
    setBusyId(subId);
    try {
      await apiRequest(`/api/super-admin/trials/${subId}/extend`, {
        method: 'POST',
        body: JSON.stringify({ days }),
      });
      onUpdated();
    } finally {
      setBusyId(null);
    }
  };

  const finishTrial = async (subId: string) => {
    setBusyId(subId);
    try {
      await apiRequest(`/api/super-admin/trials/${subId}/finish`, { method: 'POST' });
      onUpdated();
    } finally {
      setBusyId(null);
    }
  };

  return (
    <SectionCard
      title="Управление пробным периодом (Trial 14 дней)"
      description="Контроль сроков 14-дневного Trial, продление или досрочное завершение"
      actions={
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <div className="flex items-center gap-1">
            <span className="text-slate-500">Дней для продления:</span>
            <input
              type="number"
              min={1}
              max={90}
              value={customDays}
              onChange={(e) => setCustomDays(Math.max(1, Number(e.target.value) || 7))}
              className="w-16 px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
            />
          </div>
          <div className="flex items-center p-0.5 bg-slate-100 dark:bg-slate-800 rounded-lg">
            {(
              [
                ['all', 'Все'],
                ['7d', '≤ 7 дн.'],
                ['3d', '≤ 3 дн.'],
                ['expired', 'Истёк'],
              ] as const
            ).map(([k, lbl]) => (
              <button
                key={k}
                type="button"
                onClick={() => setFilter(k)}
                className={`px-2.5 py-1 rounded-md font-medium ${
                  filter === k ? 'bg-white dark:bg-slate-900 shadow-xs text-[#0943FF]' : 'text-slate-500'
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>
        </div>
      }
    >
      {filtered.length === 0 ? (
        <p className="py-10 text-center text-sm text-slate-500">Нет центров в выбранном фильтре Trial</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs sm:text-sm">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500">
                <th className="py-2.5 pr-3">Центр</th>
                <th className="py-2.5 px-3">Старт Trial</th>
                <th className="py-2.5 px-3">Завершение Trial</th>
                <th className="py-2.5 px-3 text-right">Осталось</th>
                <th className="py-2.5 px-3">Статус</th>
                <th className="py-2.5 pl-3 text-right">Действия</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filtered.map((s) => {
                const endMs = s.trialEndsAt ? new Date(s.trialEndsAt).getTime() : NaN;
                const daysLeft = Number.isNaN(endMs)
                  ? 0
                  : Math.max(0, Math.ceil((endMs - nowMs) / (24 * 60 * 60 * 1000)));
                return (
                  <tr key={s.id}>
                    <td className="py-3 pr-3 font-semibold">{s.organizationName}</td>
                    <td className="py-3 px-3 font-mono text-xs text-slate-500 tabular-nums">
                      {s.trialStartedAt ? new Date(s.trialStartedAt).toLocaleDateString() : '—'}
                    </td>
                    <td className="py-3 px-3 font-mono text-xs text-slate-500 tabular-nums">
                      {s.trialEndsAt ? new Date(s.trialEndsAt).toLocaleDateString() : '—'}
                    </td>
                    <td className="py-3 px-3 text-right font-mono font-bold tabular-nums">
                      {s.status === 'trial' ? `${daysLeft} дн.` : '0 дн.'}
                    </td>
                    <td className="py-3 px-3">
                      <StatusLabel tone={subscriptionStatusTone(s.status)} text={s.status} />
                    </td>
                    <td className="py-3 pl-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={busyId === s.id}
                          onClick={() => extendTrial(s.id, customDays)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-900 text-[#0943FF] dark:text-blue-300 text-xs font-semibold"
                        >
                          <Sparkles className="w-3 h-3" />
                          <span>+{customDays} дн.</span>
                        </button>
                        {s.status === 'trial' && (
                          <button
                            type="button"
                            disabled={busyId === s.id}
                            onClick={() => finishTrial(s.id)}
                            className="px-2.5 py-1 rounded-md border border-red-200 dark:border-red-900 text-red-600 text-xs font-medium"
                          >
                            Завершить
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
  );
}

export function SuspendedCentersView({
  organizations,
  history,
  onSuspendClick,
  onResumeClick,
}: {
  organizations: Organization[];
  history: SubscriptionHistoryItem[];
  onSuspendClick: (org: Organization) => void;
  onResumeClick: (org: Organization) => void;
}) {
  const suspended = organizations.filter((o) => o.status === 'suspended');
  const activeOrgs = organizations.filter((o) => o.status === 'active');
  const [selectedToSuspend, setSelectedToSuspend] = useState(activeOrgs[0]?.id || '');

  useEffect(() => {
    if (!selectedToSuspend && activeOrgs[0]) {
      setSelectedToSuspend(activeOrgs[0].id);
    }
  }, [activeOrgs, selectedToSuspend]);

  const suspensionEvents = history.filter(
    (h) => h.action === 'center_suspended' || h.action === 'center_resumed'
  );

  return (
    <div className="space-y-6">
      <SectionCard
        title={`Приостановленные центры (${suspended.length})`}
        description="Временная блокировка и восстановление доступа образовательных центров с указанием причины"
        actions={
          activeOrgs.length > 0 && (
            <div className="flex items-center gap-2 text-xs">
              <select
                value={selectedToSuspend}
                onChange={(e) => setSelectedToSuspend(e.target.value)}
                className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                {activeOrgs.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => {
                  const target = activeOrgs.find((o) => o.id === selectedToSuspend);
                  if (target) onSuspendClick(target);
                }}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-red-600 text-white font-semibold"
              >
                <Ban className="w-3.5 h-3.5" />
                <span>Приостановить</span>
              </button>
            </div>
          )
        }
      >
        {suspended.length === 0 ? (
          <p className="py-10 text-center text-sm text-slate-500">Нет приостановленных центров</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500">
                  <th className="py-2.5 pr-3">Центр</th>
                  <th className="py-2.5 px-3">Причина приостановки</th>
                  <th className="py-2.5 px-3">Дата</th>
                  <th className="py-2.5 pl-3 text-right">Действие</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {suspended.map((org) => (
                  <tr key={org.id}>
                    <td className="py-3 pr-3">
                      <p className="font-semibold">{org.name}</p>
                      <p className="text-xs text-slate-500">{org.email}</p>
                    </td>
                    <td className="py-3 px-3 text-xs text-red-600 dark:text-red-400">
                      {org.suspensionReason || 'Причина не указана'}
                    </td>
                    <td className="py-3 px-3 font-mono text-xs text-slate-500 tabular-nums">
                      {org.suspendedAt ? new Date(org.suspendedAt).toLocaleString() : '—'}
                    </td>
                    <td className="py-3 pl-3 text-right">
                      <button
                        type="button"
                        onClick={() => onResumeClick(org)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
                      >
                        <PlayCircle className="w-3.5 h-3.5" />
                        <span>Восстановить доступ</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </SectionCard>

      <SectionCard title="Журнал блокировок и восстановлений">
        {suspensionEvents.length === 0 ? (
          <p className="py-6 text-center text-xs text-slate-500">Записи отсутствуют</p>
        ) : (
          <div className="space-y-2 max-h-72 overflow-y-auto text-xs">
            {suspensionEvents.map((ev) => (
              <div
                key={ev.id}
                className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-lg border border-slate-100 dark:border-slate-800"
              >
                <div className="flex items-center gap-2">
                  {ev.action === 'center_suspended' ? (
                    <AlertTriangle className="w-4 h-4 text-red-500 shrink-0" />
                  ) : (
                    <ShieldCheck className="w-4 h-4 text-emerald-500 shrink-0" />
                  )}
                  <div>
                    <p className="font-semibold">
                      {ev.organizationName} · {ev.action === 'center_suspended' ? 'Приостановлен' : 'Восстановлен'}
                    </p>
                    {ev.note && <p className="text-slate-500">{ev.note}</p>}
                  </div>
                </div>
                <span className="font-mono text-slate-400">{new Date(ev.createdAt).toLocaleString()}</span>
              </div>
            ))}
          </div>
        )}
      </SectionCard>
    </div>
  );
}

export function SubscriptionHistoryModal({
  orgName,
  items,
  onClose,
}: {
  orgName: string | null;
  items: SubscriptionHistoryItem[];
  onClose: () => void;
}) {
  return (
    <Modal
      open={Boolean(orgName)}
      onClose={onClose}
      title={orgName ? `История подписки · ${orgName}` : 'История подписки'}
      maxWidth="max-w-xl"
    >
      {items.length === 0 ? (
        <p className="py-8 text-center text-xs text-slate-500">События отсутствуют</p>
      ) : (
        <div className="space-y-2.5 max-h-96 overflow-y-auto text-xs">
          {items.map((h) => (
            <div key={h.id} className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 space-y-1">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 font-semibold text-slate-900 dark:text-white">
                  <History className="w-3.5 h-3.5 text-[#0943FF]" />
                  {h.action}
                </span>
                <span className="font-mono text-slate-400">{new Date(h.createdAt).toLocaleString()}</span>
              </div>
              <p className="text-slate-600 dark:text-slate-300">
                {h.fromStatus ? `${h.fromStatus} → ` : ''}
                {h.toStatus || ''}
                {h.toPlanCode ? ` · Тариф: ${h.toPlanCode}` : ''}
              </p>
              {h.note && <p className="text-slate-500">{h.note}</p>}
            </div>
          ))}
        </div>
      )}
    </Modal>
  );
}
