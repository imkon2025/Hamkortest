import {
  AlertTriangle,
  Building2,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  CreditCard,
  Eye,
  FileCheck2,
  History,
  Phone,
  ShieldAlert,
  Sparkles,
  Upload,
} from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useApp } from '../context/AppContext';
import { apiRequest, fileToBase64 } from '../lib/api';
import type {
  BillingSettings,
  Organization,
  PaymentRecord,
  Plan,
  SubscriptionHistoryItem,
  SubscriptionRecord,
  SubscriptionStatus,
} from '../types/platform';
import { SectionCard, StatusLabel } from './Primitives';
import { ProofViewerModal } from './ProofViewerModal';

export interface OrgSubscriptionBundle {
  organization: Organization;
  subscription: SubscriptionRecord | null;
  effectivePlan: Plan;
  subscribedPlan: Plan;
  isTrial: boolean;
  isBlocked: boolean;
  blockReason: string | null;
  trialDaysRemaining: number | null;
  subscriptionDaysRemaining: number | null;
  usage: {
    students: number;
    teachers: number;
    tests: number;
  };
  plans: Plan[];
  billingSettings: BillingSettings | null;
  payments: PaymentRecord[];
  history: SubscriptionHistoryItem[];
}

export function formatLimitValue(val: number, unlimitedFlag?: boolean, unlimitedLabel = '∞') {
  if (unlimitedFlag || val < 0) return unlimitedLabel;
  return String(val);
}

export function subscriptionStatusTone(status: SubscriptionStatus): 'success' | 'warning' | 'danger' | 'neutral' | 'primary' {
  if (status === 'active') return 'success';
  if (status === 'trial') return 'primary';
  if (status === 'expired' || status === 'suspended') return 'danger';
  if (status === 'past_due') return 'warning';
  return 'neutral';
}

export function CenterSubscriptionSection({
  onSubscriptionChanged,
}: {
  onSubscriptionChanged?: () => void;
}) {
  const { dict, lang } = useApp();
  const [bundle, setBundle] = useState<OrgSubscriptionBundle | null>(null);
  const [loading, setLoading] = useState(true);
  const [subTab, setSubTab] = useState<'overview' | 'plans' | 'checkout'>('overview');
  const [selectedPlanCode, setSelectedPlanCode] = useState<string>('pro');
  const [periodMonths, setPeriodMonths] = useState<number>(1);
  const [comment, setComment] = useState('');
  const [proofUpload, setProofUpload] = useState<{
    proofFilePath: string;
    proofFileName: string;
    proofMimeType: string;
  } | null>(null);
  const [uploadingProof, setUploadingProof] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [viewingProof, setViewingProof] = useState<PaymentRecord | null>(null);

  const loadSubscription = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<OrgSubscriptionBundle>('/api/org/subscription');
      setBundle(res);
      const firstPaid = res.plans.find((p) => p.price > 0);
      setSelectedPlanCode((prev) => {
        if (prev && res.plans.some((p) => p.code === prev && p.price > 0)) return prev;
        return firstPaid?.code || res.plans[0]?.code || 'pro';
      });
      setErrorMsg('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to load subscription');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSubscription();
  }, [loadSubscription]);

  const planTitle = (p: Plan) => (lang === 'tg' ? p.nameTg : lang === 'en' ? p.nameEn : p.nameRu);
  const planDesc = (p: Plan) => (lang === 'tg' ? p.descriptionTg : lang === 'en' ? p.descriptionEn : p.descriptionRu);

  const paidPlans = useMemo(
    () => (bundle?.plans || []).filter((p) => p.price > 0),
    [bundle]
  );

  const selectedPaidPlan = useMemo(
    () => paidPlans.find((p) => p.code === selectedPlanCode) || paidPlans[0] || null,
    [paidPlans, selectedPlanCode]
  );

  const hasPendingForSelectedPlan = useMemo(() => {
    if (!bundle || !selectedPaidPlan) return false;
    return bundle.payments.some((p) => p.planId === selectedPaidPlan.id && p.status === 'pending');
  }, [bundle, selectedPaidPlan]);

  const handleSelectPlanAction = async (plan: Plan) => {
    setErrorMsg('');
    setSuccessMsg('');
    if (plan.price <= 0) {
      setSubmitting(true);
      try {
        await apiRequest('/api/org/subscription/select-free', {
          method: 'POST',
          body: JSON.stringify({ planId: plan.id, planCode: plan.code }),
        });
        setSuccessMsg(`${dict.billing.currentPlan}: ${planTitle(plan)}`);
        await loadSubscription();
        onSubscriptionChanged?.();
        setSubTab('overview');
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Не удалось активировать тариф');
      } finally {
        setSubmitting(false);
      }
      return;
    }

    setSelectedPlanCode(plan.code);
    setSubTab('checkout');
  };

  const handleProofFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg('');
    setUploadingProof(true);
    try {
      const base64Data = await fileToBase64(file);
      const uploaded = await apiRequest<{
        proofFilePath: string;
        proofFileName: string;
        proofMimeType: string;
      }>('/api/billing/proof-upload', {
        method: 'POST',
        body: JSON.stringify({
          fileName: file.name,
          mimeType: file.type || 'image/png',
          base64Data,
        }),
      });
      setProofUpload(uploaded);
    } catch (err) {
      setProofUpload(null);
      setErrorMsg(err instanceof Error ? err.message : 'Ошибка загрузки файла');
    } finally {
      setUploadingProof(false);
    }
  };

  const handleSubmitPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPaidPlan) return;
    if (!proofUpload) {
      setErrorMsg(dict.billing.uploadProof);
      return;
    }
    setErrorMsg('');
    setSuccessMsg('');
    setSubmitting(true);
    try {
      await apiRequest('/api/org/payments/submit', {
        method: 'POST',
        body: JSON.stringify({
          planId: selectedPaidPlan.id,
          planCode: selectedPaidPlan.code,
          periodMonths,
          proofFilePath: proofUpload.proofFilePath,
          proofFileName: proofUpload.proofFileName,
          proofMimeType: proofUpload.proofMimeType,
          comment,
        }),
      });
      setProofUpload(null);
      setComment('');
      setSuccessMsg(dict.billing.submittedSuccess);
      await loadSubscription();
      onSubscriptionChanged?.();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Не удалось отправить заявку');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading || !bundle) {
    return <div className="py-12 text-center text-sm text-slate-500">{dict.common.loading}</div>;
  }

  const sub = bundle.subscription;
  const statusKey = (sub?.status || 'active') as keyof typeof dict.billing.statuses;
  const effectivePlan = bundle.effectivePlan;
  const billingInstr =
    lang === 'tg'
      ? bundle.billingSettings?.paymentInstructionsTg
      : lang === 'en'
      ? bundle.billingSettings?.paymentInstructionsEn
      : bundle.billingSettings?.paymentInstructionsRu;

  const endDisplay = sub?.status === 'trial'
    ? sub.trialEndsAt || sub.endsAt
    : sub?.expiresAt || sub?.endsAt;
  const daysLeft = sub?.status === 'trial' ? bundle.trialDaysRemaining : bundle.subscriptionDaysRemaining;

  const usageRows = [
    {
      label: dict.menu.students,
      used: bundle.usage.students,
      limit: effectivePlan.maxStudents,
      unlimited: effectivePlan.maxStudents < 0,
      barColor: 'bg-[#0943FF]',
    },
    {
      label: dict.menu.teachers,
      used: bundle.usage.teachers,
      limit: effectivePlan.maxTeachers,
      unlimited: effectivePlan.maxTeachers < 0,
      barColor: 'bg-[#0EA5E9]',
    },
    {
      label: dict.menu.tests,
      used: bundle.usage.tests,
      limit: effectivePlan.maxTests,
      unlimited: effectivePlan.unlimitedTests || effectivePlan.maxTests < 0,
      barColor: 'bg-[#D49B27]',
    },
  ];

  return (
    <div className="space-y-6">
      {/* Sub-navigation */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center p-1 bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
          {(
            [
              ['overview', dict.billing.overviewTab],
              ['plans', dict.billing.plansTab],
              ['checkout', dict.billing.checkoutTab],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setSubTab(id)}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                subTab === id
                  ? 'bg-white dark:bg-slate-800 text-[#0943FF] dark:text-blue-400 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <StatusLabel
          tone={subscriptionStatusTone(sub?.status || 'active')}
          text={dict.billing.statuses[statusKey] || sub?.status || 'active'}
        />
      </div>

      {errorMsg && (
        <div className="p-3.5 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
          {errorMsg}
        </div>
      )}

      {successMsg && (
        <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-xs text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      {/* Status Alert Banners */}
      {bundle.organization.status === 'suspended' && (
        <div className="p-4 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 flex items-start gap-3 text-xs text-red-800 dark:text-red-300">
          <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">{dict.billing.suspendedBannerTitle}</p>
            {bundle.organization.suspensionReason && (
              <p className="mt-1">Причина: {bundle.organization.suspensionReason}</p>
            )}
          </div>
        </div>
      )}

      {bundle.isBlocked && bundle.organization.status !== 'suspended' && (
        <div className="p-4 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 flex flex-wrap items-center justify-between gap-3 text-xs text-red-800 dark:text-red-300">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">{dict.billing.expiredBannerTitle}</p>
              <p className="mt-0.5">{bundle.blockReason || dict.billing.expiredBannerDesc}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setSubTab('plans')}
            className="px-3.5 py-2 rounded-lg bg-[#0943FF] text-white font-semibold shrink-0"
          >
            {dict.billing.choosePlan}
          </button>
        </div>
      )}

      {bundle.isTrial && !bundle.isBlocked && (
        <div className="p-4 rounded-xl bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-800 dark:text-slate-200">
          <div className="flex items-start gap-3">
            <Sparkles className="w-4 h-4 text-[#0943FF] shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold text-[#0943FF] dark:text-blue-400">
                {dict.billing.trialBannerTitle}
              </p>
              <p className="mt-0.5 text-slate-600 dark:text-slate-300">
                {dict.billing.trialBannerDays}{' '}
                <strong className="font-mono tabular-nums">{bundle.trialDaysRemaining ?? 0}</strong>.{' '}
                {(bundle.trialDaysRemaining ?? 14) <= 7 ? dict.billing.trialEndingSoon : ''}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setSubTab('plans')}
            className="px-3.5 py-2 rounded-lg bg-[#0943FF] hover:bg-[#0736D6] text-white font-semibold shrink-0"
          >
            {dict.billing.payAndActivate}
          </button>
        </div>
      )}

      {/* SUB-TAB 1: OVERVIEW */}
      {subTab === 'overview' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7">
            <SectionCard
              title={`${dict.billing.currentPlan}: ${planTitle(effectivePlan)}`}
              description={bundle.isTrial ? 'Pro Trial Mode' : planDesc(effectivePlan)}
              actions={
                <button
                  type="button"
                  onClick={() => setSubTab('plans')}
                  className="px-3.5 py-1.5 rounded-lg bg-[#0943FF] text-white text-xs font-semibold"
                >
                  {dict.billing.choosePlan}
                </button>
              }
            >
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">
                <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/60">
                  <div className="flex items-center gap-1.5 text-xs text-slate-500">
                    <Calendar className="w-3.5 h-3.5" />
                    <span>{dict.billing.startDate}</span>
                  </div>
                  <p className="mt-1.5 text-sm font-mono font-semibold tabular-nums">
                    {sub?.startsAt ? new Date(sub.startsAt).toLocaleDateString() : '—'}
                  </p>
                </div>
                <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/60">
                  <div className="flex items-center gap-1.5 text-xs text-slate-500">
                    <Clock className="w-3.5 h-3.5" />
                    <span>{dict.billing.endDate}</span>
                  </div>
                  <p className="mt-1.5 text-sm font-mono font-semibold tabular-nums">
                    {endDisplay ? new Date(endDisplay).toLocaleDateString() : effectivePlan.price === 0 ? dict.billing.unlimited : '—'}
                  </p>
                </div>
                <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/60">
                  <div className="flex items-center gap-1.5 text-xs text-slate-500">
                    <FileCheck2 className="w-3.5 h-3.5" />
                    <span>{dict.billing.daysLeft}</span>
                  </div>
                  <p className="mt-1.5 text-sm font-mono font-bold tabular-nums text-[#0943FF] dark:text-blue-400">
                    {daysLeft !== null && daysLeft !== undefined ? `${daysLeft} дн.` : effectivePlan.price === 0 ? '∞' : '—'}
                  </p>
                </div>
              </div>

              <div className="space-y-4">
                {usageRows.map((row) => {
                  const pct = row.unlimited || row.limit <= 0 ? 15 : Math.min(100, Math.round((row.used / row.limit) * 100));
                  const overLimit = !row.unlimited && row.limit >= 0 && row.used >= row.limit;
                  return (
                    <div key={row.label} className="text-xs">
                      <div className="flex items-center justify-between mb-1.5">
                        <span className="font-medium text-slate-700 dark:text-slate-300">{row.label}</span>
                        <span className={`font-mono font-semibold tabular-nums ${overLimit ? 'text-red-600' : ''}`}>
                          {row.used} / {formatLimitValue(row.limit, row.unlimited, '∞')}
                        </span>
                      </div>
                      <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                        <div
                          className={`h-full transition-all ${overLimit ? 'bg-red-500' : row.barColor}`}
                          style={{ width: `${row.unlimited ? Math.min(100, row.used * 2) : pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </SectionCard>
          </div>

          <div className="lg:col-span-5">
            <SectionCard title="Возможности текущего доступа" description={effectivePlan.priceLabel}>
              <ul className="space-y-3 text-xs text-slate-700 dark:text-slate-300">
                <li className="flex items-center justify-between py-1.5 border-b border-slate-100 dark:border-slate-800">
                  <span>Аналитика</span>
                  <span className="font-semibold capitalize">{effectivePlan.analyticsLevel}</span>
                </li>
                <li className="flex items-center justify-between py-1.5 border-b border-slate-100 dark:border-slate-800">
                  <span>Отчёты</span>
                  <span className="font-semibold capitalize">{effectivePlan.reportsLevel}</span>
                </li>
                <li className="flex items-center justify-between py-1.5 border-b border-slate-100 dark:border-slate-800">
                  <span>{dict.common.exportExcel}</span>
                  <Check className={`w-4 h-4 ${effectivePlan.excelExportEnabled ? 'text-emerald-600' : 'text-slate-300'}`} />
                </li>
                <li className="flex items-center justify-between py-1.5 border-b border-slate-100 dark:border-slate-800">
                  <span>Рейтинг студентов</span>
                  <Check className={`w-4 h-4 ${effectivePlan.ratingsEnabled ? 'text-emerald-600' : 'text-slate-300'}`} />
                </li>
                <li className="flex items-center justify-between py-1.5 border-b border-slate-100 dark:border-slate-800">
                  <span>{dict.menu.aiAssistant}</span>
                  <Check className={`w-4 h-4 ${effectivePlan.aiEnabled ? 'text-emerald-600' : 'text-slate-300'}`} />
                </li>
                <li className="flex items-center justify-between py-1.5">
                  <span>Приоритетная поддержка</span>
                  <Check className={`w-4 h-4 ${effectivePlan.prioritySupport ? 'text-emerald-600' : 'text-slate-300'}`} />
                </li>
              </ul>

              <div className="mt-5 pt-4 border-t border-slate-100 dark:border-slate-800 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setSubTab('checkout')}
                  className="flex-1 px-4 py-2 rounded-lg bg-[#0943FF] hover:bg-[#0736D6] text-white text-xs font-semibold"
                >
                  {dict.billing.payAndActivate}
                </button>
              </div>
            </SectionCard>
          </div>
        </div>
      )}

      {/* SUB-TAB 2: PLANS */}
      {subTab === 'plans' && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {bundle.plans.map((p) => {
            const isCurrent =
              !bundle.isTrial &&
              sub?.status === 'active' &&
              sub.planId === p.id;
            return (
              <div
                key={p.id}
                className={`rounded-2xl p-6 border flex flex-col justify-between bg-white dark:bg-slate-900 ${
                  p.code === 'pro'
                    ? 'border-[#0943FF] ring-1 ring-[#0943FF]/20'
                    : 'border-slate-200 dark:border-slate-800'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-lg font-display font-bold text-slate-900 dark:text-white">
                      {planTitle(p)}
                    </h3>
                    {isCurrent && (
                      <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-900">
                        {dict.billing.currentPlan}
                      </span>
                    )}
                  </div>
                  <p className="mt-2 text-2xl font-display font-bold tabular-nums text-[#0943FF] dark:text-blue-400">
                    {p.priceLabel}
                  </p>
                  <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">{planDesc(p)}</p>

                  <ul className="mt-5 space-y-2.5 text-xs text-slate-700 dark:text-slate-300 border-t border-slate-100 dark:border-slate-800 pt-4">
                    <li className="flex items-center justify-between">
                      <span>{dict.menu.students}</span>
                      <span className="font-mono font-semibold tabular-nums">
                        {formatLimitValue(p.maxStudents, p.maxStudents < 0, dict.billing.unlimited)}
                      </span>
                    </li>
                    <li className="flex items-center justify-between">
                      <span>{dict.menu.teachers}</span>
                      <span className="font-mono font-semibold tabular-nums">
                        {formatLimitValue(p.maxTeachers, p.maxTeachers < 0, dict.billing.unlimited)}
                      </span>
                    </li>
                    <li className="flex items-center justify-between">
                      <span>{dict.menu.tests}</span>
                      <span className="font-mono font-semibold tabular-nums">
                        {formatLimitValue(p.maxTests, p.unlimitedTests, dict.billing.unlimited)}
                      </span>
                    </li>
                    <li className="flex items-center justify-between">
                      <span>Аналитика / Отчёты</span>
                      <span className="font-semibold capitalize">{p.analyticsLevel} / {p.reportsLevel}</span>
                    </li>
                    <li className="flex items-center justify-between">
                      <span>{dict.common.exportExcel}</span>
                      <Check className={`w-4 h-4 ${p.excelExportEnabled ? 'text-emerald-600' : 'text-slate-300'}`} />
                    </li>
                    <li className="flex items-center justify-between">
                      <span>Рейтинг студентов</span>
                      <Check className={`w-4 h-4 ${p.ratingsEnabled ? 'text-emerald-600' : 'text-slate-300'}`} />
                    </li>
                    <li className="flex items-center justify-between">
                      <span>{dict.menu.aiAssistant}</span>
                      <Check className={`w-4 h-4 ${p.aiEnabled ? 'text-emerald-600' : 'text-slate-300'}`} />
                    </li>
                    <li className="flex items-center justify-between">
                      <span>Приоритетная поддержка</span>
                      <Check className={`w-4 h-4 ${p.prioritySupport ? 'text-emerald-600' : 'text-slate-300'}`} />
                    </li>
                  </ul>
                </div>

                <button
                  type="button"
                  disabled={submitting || isCurrent}
                  onClick={() => handleSelectPlanAction(p)}
                  className={`mt-6 w-full py-2.5 px-4 rounded-lg text-xs font-semibold transition-colors disabled:opacity-50 ${
                    p.code === 'pro'
                      ? 'bg-[#0943FF] hover:bg-[#0736D6] text-white'
                      : 'border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-900 dark:text-white'
                  }`}
                >
                  {isCurrent
                    ? dict.billing.currentPlan
                    : p.price <= 0
                    ? dict.billing.activateFree
                    : dict.billing.payAndActivate}
                </button>
              </div>
            );
          })}
        </div>
      )}

      {/* SUB-TAB 3: CHECKOUT & HISTORY */}
      {subTab === 'checkout' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Payment Details Box */}
            <div className="lg:col-span-5">
              <SectionCard title={dict.billing.paymentDetails}>
                {bundle.billingSettings ? (
                  <div className="space-y-3 text-xs">
                    <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-slate-500">Получатель:</span>
                        <span className="font-semibold text-slate-900 dark:text-white">
                          {bundle.billingSettings.recipientName}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-slate-500">Банк / Кошелёк:</span>
                        <span className="font-semibold inline-flex items-center gap-1">
                          <Building2 className="w-3.5 h-3.5 text-[#0943FF]" />
                          {bundle.billingSettings.bankName}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-slate-500">Карта / Счёт:</span>
                        <span className="font-mono font-bold text-[#0943FF] dark:text-blue-400">
                          {bundle.billingSettings.accountOrCard}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-slate-500">Телефон оплаты:</span>
                        <span className="font-mono font-semibold inline-flex items-center gap-1">
                          <Phone className="w-3.5 h-3.5" />
                          {bundle.billingSettings.paymentPhone}
                        </span>
                      </div>
                    </div>

                    {billingInstr && (
                      <p className="text-slate-600 dark:text-slate-300 leading-relaxed">{billingInstr}</p>
                    )}

                    <p className="text-slate-500">
                      Поддержка: <strong className="text-slate-900 dark:text-white">{bundle.billingSettings.supportContact}</strong>
                    </p>
                  </div>
                ) : (
                  <p className="text-xs text-slate-500">{dict.common.noData}</p>
                )}
              </SectionCard>
            </div>

            {/* Proof Upload & Payment Submission Form */}
            <div className="lg:col-span-7">
              <SectionCard
                title={dict.billing.submitPayment}
                description="После ручной проверки чека администратором платформы тариф активируется или продлится автоматически"
              >
                {paidPlans.length === 0 ? (
                  <p className="text-xs text-slate-500">{dict.common.noData}</p>
                ) : (
                  <form onSubmit={handleSubmitPayment} className="space-y-4 text-xs">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block font-medium mb-1 text-slate-700 dark:text-slate-300">
                          {dict.auth.planSelect}
                        </label>
                        <select
                          value={selectedPaidPlan?.code || ''}
                          onChange={(e) => setSelectedPlanCode(e.target.value)}
                          className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                        >
                          {paidPlans.map((p) => (
                            <option key={p.id} value={p.code}>
                              {planTitle(p)} — {p.priceLabel}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="block font-medium mb-1 text-slate-700 dark:text-slate-300">
                          {dict.billing.periodLabel}
                        </label>
                        <select
                          value={periodMonths}
                          onChange={(e) => setPeriodMonths(Number(e.target.value))}
                          className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                        >
                          {[1, 3, 6, 12].map((m) => (
                            <option key={m} value={m}>
                              {m} {dict.billing.monthsUnit}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    {selectedPaidPlan && (
                      <div className="p-3 rounded-xl bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900 flex items-center justify-between">
                        <span className="text-slate-600 dark:text-slate-300">{dict.billing.amountToPay}:</span>
                        <span className="text-lg font-display font-bold tabular-nums text-[#0943FF] dark:text-blue-400">
                          {Number((selectedPaidPlan.price * periodMonths).toFixed(2))} {selectedPaidPlan.currency}
                        </span>
                      </div>
                    )}

                    {hasPendingForSelectedPlan && (
                      <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 text-amber-800 dark:text-amber-300">
                        {dict.billing.pendingExists}
                      </div>
                    )}

                    <div>
                      <label className="block font-medium mb-1.5 text-slate-700 dark:text-slate-300">
                        {dict.billing.uploadProof} *
                      </label>
                      <label className="flex flex-col items-center justify-center p-4 rounded-xl border-2 border-dashed border-slate-300 dark:border-slate-700 hover:border-[#0943FF] cursor-pointer transition-colors bg-slate-50/50 dark:bg-slate-950/40">
                        <Upload className="w-5 h-5 text-[#0943FF] mb-1.5" />
                        <span className="font-medium text-slate-700 dark:text-slate-200 text-center">
                          {uploadingProof
                            ? 'Загрузка файла...'
                            : proofUpload
                            ? `Файл прикреплён: ${proofUpload.proofFileName}`
                            : 'Нажмите, чтобы выбрать изображение (JPG, PNG, WEBP) или PDF'}
                        </span>
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp,application/pdf"
                          onChange={handleProofFileSelect}
                          className="hidden"
                        />
                      </label>
                    </div>

                    <div>
                      <label className="block font-medium mb-1 text-slate-700 dark:text-slate-300">
                        {dict.billing.commentLabel}
                      </label>
                      <input
                        type="text"
                        value={comment}
                        onChange={(e) => setComment(e.target.value)}
                        placeholder="Например: Перевод со счёта центра, время 14:35"
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                      />
                    </div>

                    <button
                      type="submit"
                      disabled={submitting || uploadingProof || !proofUpload || hasPendingForSelectedPlan}
                      className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#0943FF] hover:bg-[#0736D6] disabled:opacity-50 text-white font-semibold"
                    >
                      <CreditCard className="w-4 h-4" />
                      <span>{submitting ? dict.common.loading : dict.billing.submitPayment}</span>
                    </button>
                  </form>
                )}
              </SectionCard>
            </div>
          </div>

          {/* Payment History Table */}
          <SectionCard title={dict.billing.paymentHistory}>
            {bundle.payments.length === 0 ? (
              <p className="py-8 text-center text-xs text-slate-500">{dict.common.noData}</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs sm:text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500">
                      <th className="py-2 pr-3">{dict.common.date}</th>
                      <th className="py-2 px-3">Тариф</th>
                      <th className="py-2 px-3">Период</th>
                      <th className="py-2 px-3 text-right">Сумма</th>
                      <th className="py-2 px-3">{dict.common.status}</th>
                      <th className="py-2 px-3">{dict.billing.rejectionReason}</th>
                      <th className="py-2 pl-3 text-right">{dict.common.actions}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {bundle.payments.map((pay) => {
                      const pKey = pay.status as keyof typeof dict.billing.paymentStatuses;
                      const tone =
                        pay.status === 'approved' || pay.status === 'paid'
                          ? 'success'
                          : pay.status === 'pending'
                          ? 'warning'
                          : 'danger';
                      return (
                        <tr key={pay.id}>
                          <td className="py-2.5 pr-3 font-mono text-xs text-slate-500 tabular-nums">
                            {new Date(pay.submittedAt || pay.createdAt).toLocaleString()}
                          </td>
                          <td className="py-2.5 px-3 font-semibold">
                            {pay.planNameSnapshot}
                            <span className="block text-[11px] font-mono text-slate-400">{pay.referenceCode}</span>
                          </td>
                          <td className="py-2.5 px-3 font-mono text-xs tabular-nums">
                            {pay.periodMonths || 1} {dict.billing.monthsUnit}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono font-semibold tabular-nums">
                            {pay.amount} {pay.currency}
                          </td>
                          <td className="py-2.5 px-3">
                            <StatusLabel
                              tone={tone}
                              text={dict.billing.paymentStatuses[pKey] || pay.status}
                            />
                          </td>
                          <td className="py-2.5 px-3 text-xs text-red-600 dark:text-red-400 max-w-xs">
                            {pay.rejectionReason || '—'}
                          </td>
                          <td className="py-2.5 pl-3 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              {pay.proofFilePath && (
                                <button
                                  type="button"
                                  onClick={() => setViewingProof(pay)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-xs hover:bg-slate-100 dark:hover:bg-slate-800"
                                >
                                  <Eye className="w-3.5 h-3.5" />
                                  <span>{dict.billing.viewProof}</span>
                                </button>
                              )}
                              {pay.status === 'rejected' && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSelectedPlanCode(pay.planCode);
                                    setProofUpload(null);
                                  }}
                                  className="px-2.5 py-1 rounded-md bg-[#0943FF] text-white text-xs font-semibold"
                                >
                                  {dict.billing.resubmit}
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

          {/* Subscription History */}
          {bundle.history.length > 0 && (
            <SectionCard title={dict.billing.subscriptionHistory}>
              <div className="space-y-2.5 max-h-72 overflow-y-auto text-xs">
                {bundle.history.map((h) => (
                  <div
                    key={h.id}
                    className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-lg border border-slate-100 dark:border-slate-800"
                  >
                    <div className="flex items-start gap-2">
                      <History className="w-3.5 h-3.5 text-[#0943FF] shrink-0 mt-0.5" />
                      <div>
                        <p className="font-semibold text-slate-900 dark:text-white">
                          {h.action}
                          {h.toStatus ? ` → ${h.toStatus}` : ''}
                          {h.toPlanCode ? ` (${h.toPlanCode})` : ''}
                        </p>
                        {h.note && <p className="text-slate-500 mt-0.5">{h.note}</p>}
                      </div>
                    </div>
                    <span className="font-mono text-slate-400 tabular-nums">
                      {new Date(h.createdAt).toLocaleString()}
                    </span>
                  </div>
                ))}
              </div>
            </SectionCard>
          )}
        </div>
      )}

      <ProofViewerModal
        open={Boolean(viewingProof)}
        onClose={() => setViewingProof(null)}
        proofUrl={viewingProof?.proofFilePath || null}
        fileName={viewingProof?.proofFileName}
        mimeType={viewingProof?.proofMimeType}
        title={viewingProof ? `${viewingProof.referenceCode} · ${viewingProof.planNameSnapshot}` : undefined}
      />
    </div>
  );
}
