import {
  ArrowRight,
  BarChart3,
  Check,
  Clock,
  Layers,
  Lock,
  Menu,
  Moon,
  ShieldCheck,
  Sun,
  X,
} from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { BrandLogo } from '../components/BrandLogo';
import { useApp } from '../context/AppContext';
import { apiRequest } from '../lib/api';
import type { Language, Plan } from '../types/platform';

interface PublicStats {
  organizationsCount: number;
  testsCount: number;
  completedSessionsCount: number;
  supabaseConfigured: boolean;
}

export function PublicWebsite({ page }: { page: 'home' | 'features' | 'pricing' | 'about' }) {
  const { user, lang, setLang, theme, toggleTheme, navigate, dict } = useApp();
  const [plans, setPlans] = useState<Plan[]>([]);
  const [stats, setStats] = useState<PublicStats | null>(null);
  const [mobileMenu, setMobileMenu] = useState(false);

  useEffect(() => {
    apiRequest<{ plans: Plan[] }>('/api/public/plans')
      .then((d) => setPlans(d.plans))
      .catch(() => {});
    apiRequest<PublicStats>('/api/public/stats')
      .then((d) => setStats(d))
      .catch(() => {});
  }, []);

  const cabinetPath =
    user?.role === 'super_admin'
      ? '/super-admin/dashboard'
      : user?.role === 'center_admin'
      ? '/center/dashboard'
      : user?.role === 'teacher'
      ? '/teacher'
      : '/student';

  const navLinks = [
    { label: dict.nav.home, path: '/', active: page === 'home' },
    { label: dict.nav.features, path: '/features', active: page === 'features' },
    { label: dict.nav.pricing, path: '/pricing', active: page === 'pricing' },
    { label: dict.nav.about, path: '/about', active: page === 'about' },
  ];

  const planName = (p: Plan) => (lang === 'tg' ? p.nameTg : lang === 'en' ? p.nameEn : p.nameRu);
  const planDesc = (p: Plan) => (lang === 'tg' ? p.descriptionTg : lang === 'en' ? p.descriptionEn : p.descriptionRu);

  return (
    <div className="min-h-screen flex flex-col bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Strict 3-Zone Top Bar */}
      <header className="sticky top-0 z-40 bg-white/95 dark:bg-slate-950/95 backdrop-blur border-b border-slate-200 dark:border-slate-800">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-8 h-16 flex items-center justify-between gap-8">
          <div className="shrink-0">
            <BrandLogo size="md" onClick={() => navigate('/')} />
          </div>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium">
            {navLinks.map((item) => (
              <button
                key={item.path}
                type="button"
                onClick={() => navigate(item.path)}
                className={`whitespace-nowrap shrink-0 transition-colors hover:text-[#0943FF] ${
                  item.active
                    ? 'text-[#0943FF] dark:text-blue-400 underline underline-offset-8 decoration-2'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => navigate(user ? cabinetPath : '/center/login')}
              className="px-4 py-2 rounded-lg bg-[#0943FF] hover:bg-[#0736D6] text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0"
            >
              {user ? dict.nav.cabinet : dict.nav.login}
            </button>
            <button
              type="button"
              onClick={() => setMobileMenu((v) => !v)}
              className="md:hidden p-2 rounded-lg border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200"
              aria-label="Menu"
            >
              {mobileMenu ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {mobileMenu && (
          <div className="md:hidden border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 px-4 py-3 space-y-2">
            {navLinks.map((item) => (
              <button
                key={item.path}
                type="button"
                onClick={() => {
                  navigate(item.path);
                  setMobileMenu(false);
                }}
                className={`block w-full text-left px-3 py-2 rounded-lg text-sm font-medium ${
                  item.active ? 'bg-blue-50 dark:bg-blue-950 text-[#0943FF]' : 'text-slate-700 dark:text-slate-300'
                }`}
              >
                {item.label}
              </button>
            ))}
            <button
              type="button"
              onClick={() => {
                navigate('/register-center');
                setMobileMenu(false);
              }}
              className="block w-full text-left px-3 py-2 rounded-lg text-sm font-semibold text-[#0943FF]"
            >
              {dict.nav.registerCenter}
            </button>
          </div>
        )}
      </header>

      {/* Secondary Utility Strip for Language & Theme */}
      <div className="border-b border-slate-100 dark:border-slate-900 bg-slate-50/70 dark:bg-slate-900/40">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-8 py-2 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500 dark:text-slate-400">
          <span>{dict.slogan}</span>
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-1 p-0.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md">
              {(['ru', 'tg', 'en'] as Language[]).map((code) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => setLang(code)}
                  className={`px-2 py-0.5 rounded text-[11px] font-semibold uppercase transition-colors ${
                    lang === code
                      ? 'bg-[#0943FF] text-white'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {code}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={toggleTheme}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-700 transition-colors"
            >
              {theme === 'dark' ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
              <span>{theme === 'dark' ? dict.common.lightMode : dict.common.darkMode}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Main Content by Page */}
      <main className="flex-1">
        {page === 'home' && (
          <>
            {/* Hero Section */}
            <section className="max-w-[1440px] mx-auto px-4 sm:px-8 py-12 lg:py-20">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
                <div className="lg:col-span-6 flex flex-col justify-center">
                  <p className="text-xs font-semibold tracking-wide text-[#0943FF] dark:text-blue-400 mb-3">
                    Multi-Tenant EdTech SaaS · RU / TG / EN
                  </p>
                  <h1 className="font-display font-bold text-slate-900 dark:text-white tracking-tight text-balance text-[clamp(2rem,3.6vw,3.35rem)] leading-[1.12]">
                    {dict.landing.heroTitle}
                  </h1>
                  <p className="mt-5 text-base sm:text-lg text-slate-600 dark:text-slate-300 leading-relaxed max-w-2xl">
                    {dict.landing.heroDesc}
                  </p>
                  <div className="mt-8 flex flex-wrap items-center gap-4">
                    <button
                      type="button"
                      onClick={() => navigate('/register-center')}
                      className="inline-flex items-center gap-2 px-6 py-3 rounded-lg bg-[#0943FF] hover:bg-[#0736D6] text-white text-sm font-semibold transition-colors whitespace-nowrap"
                    >
                      <span>{dict.landing.heroPrimaryCta}</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => navigate('/login')}
                      className="inline-flex items-center gap-2 px-6 py-3 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-900 text-slate-800 dark:text-slate-200 text-sm font-semibold transition-colors whitespace-nowrap"
                    >
                      <span>{dict.landing.heroSecondaryCta}</span>
                    </button>
                  </div>
                </div>

                <div className="lg:col-span-6">
                  <div className="h-full min-h-[280px] rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-900">
                    <img
                      src="/src/assets/images/hero_exam_platform_1796301367751.jpg"
                      alt="HAMKOR.TEST Examination Hall"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  </div>
                </div>
              </div>

              {/* 4-column Platform Metrics Strip */}
              <div className="mt-12 grid grid-cols-2 lg:grid-cols-4 gap-4 border-t border-b border-slate-200 dark:border-slate-800 py-8">
                <div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">{dict.landing.statOrgs}</p>
                  <p className="mt-1 text-3xl font-display font-bold tabular-nums text-slate-900 dark:text-white">
                    {stats?.organizationsCount ?? 0}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">{dict.landing.statTests}</p>
                  <p className="mt-1 text-3xl font-display font-bold tabular-nums text-slate-900 dark:text-white">
                    {stats?.testsCount ?? 0}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">{dict.landing.statResults}</p>
                  <p className="mt-1 text-3xl font-display font-bold tabular-nums text-slate-900 dark:text-white">
                    {stats?.completedSessionsCount ?? 0}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">{dict.landing.statRoles}</p>
                  <p className="mt-1 text-3xl font-display font-bold tabular-nums text-[#0943FF] dark:text-blue-400">
                    4
                  </p>
                </div>
              </div>
            </section>

            {/* Asymmetric Capabilities Bento */}
            <section className="max-w-[1440px] mx-auto px-4 sm:px-8 py-12">
              <div className="max-w-2xl mb-8">
                <h2 className="text-2xl sm:text-3xl font-display font-bold text-slate-900 dark:text-white text-balance">
                  {dict.landing.capabilitiesTitle}
                </h2>
                <p className="mt-2 text-sm sm:text-base text-slate-600 dark:text-slate-400">
                  {dict.landing.capabilitiesSub}
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                <div className="md:col-span-2 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 sm:p-8 flex flex-col justify-between">
                  <div>
                    <p className="text-xs font-semibold text-[#0943FF] dark:text-blue-400">01. Advanced Test Builder</p>
                    <h3 className="mt-2 text-xl font-display font-bold text-slate-900 dark:text-white">
                      {lang === 'en'
                        ? '10 Question Formats with Media, Bank & Drag-and-Drop'
                        : lang === 'tg'
                        ? '10 намуди савол бо расм, аудио ва бонки саволҳо'
                        : '10 типов заданий с медиафайлами, банком вопросов и предпросмотром'}
                    </h3>
                    <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 max-w-xl">
                      {lang === 'en'
                        ? 'Single/Multiple Choice, True/False, Written Answer, Image, Audio, Listening, Matching, Fill in the Blanks, and Ordering.'
                        : lang === 'tg'
                        ? 'Интихоби ягона ва бисёркарата, Дуруст/Нодуруст, Ҷавоби хаттӣ, Расм, Аудио, Шунидан, Мувофиқат, Ҷойҳои холӣ ва Тартиб.'
                        : 'Один и несколько вариантов, Верно/Неверно, Письменный ответ, Изображение, Аудио, Аудирование, Сопоставление, Заполнение пропусков и Упорядочивание.'}
                    </p>
                  </div>
                  <div className="mt-6 grid grid-cols-2 sm:grid-cols-5 gap-2 text-xs text-slate-700 dark:text-slate-300">
                    {(Object.keys(dict.questionTypes) as Array<keyof typeof dict.questionTypes>).map((qt) => (
                      <div key={qt} className="px-3 py-2 rounded-lg bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 truncate">
                        {dict.questionTypes[qt]}
                      </div>
                    ))}
                  </div>
                </div>

                <div className="bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 sm:p-8 flex flex-col justify-between">
                  <div>
                    <p className="text-xs font-semibold text-[#0943FF] dark:text-blue-400">02. Server-Timed Exams</p>
                    <h3 className="mt-2 text-xl font-display font-bold text-slate-900 dark:text-white">
                      {lang === 'en'
                        ? 'Zero Answer Leaks & Crash Recovery'
                        : lang === 'tg'
                        ? 'Муҳофизати ҷавобҳо ва барқарории сессия'
                        : 'Защита ключей и восстановление сессии'}
                    </h3>
                    <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
                      {lang === 'en'
                        ? 'Timers and grading run exclusively on the server. Correct answers never leave the backend during an exam.'
                        : lang === 'tg'
                        ? 'Таймер ва санҷиши ҷавобҳо танҳо дар сервер иҷро мешаванд. Ҳангоми қатъи интернет сессия барқарор мешавад.'
                        : 'Таймер и проверка рассчитываются на сервере. Правильные ответы не передаются в браузер до завершения экзамена.'}
                    </p>
                  </div>
                  <div className="mt-6 pt-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                    <span className="inline-flex items-center gap-1.5">
                      <Lock className="w-4 h-4 text-[#0943FF]" />
                      Server Grading
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <Clock className="w-4 h-4 text-[#D49B27]" />
                      Auto-Save
                    </span>
                  </div>
                </div>
              </div>
            </section>
          </>
        )}

        {page === 'features' && (
          <section className="max-w-[1440px] mx-auto px-4 sm:px-8 py-12 lg:py-16">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center mb-14">
              <div className="lg:col-span-6">
                <h1 className="text-3xl sm:text-4xl font-display font-bold text-slate-900 dark:text-white text-balance">
                  {dict.nav.features} · HAMKOR.TEST
                </h1>
                <p className="mt-4 text-base text-slate-600 dark:text-slate-300 leading-relaxed">
                  {dict.landing.capabilitiesSub}
                </p>
                <div className="mt-8 space-y-4">
                  {[
                    {
                      icon: Layers,
                      title: '01. Multi-Tenant SaaS Isolation',
                      desc: 'Отдельные организации, пользователи, группы, предметы и результаты с изоляцией по organization_id и RLS.',
                    },
                    {
                      icon: ShieldCheck,
                      title: '02. Server-Side Examination Engine',
                      desc: 'Автосохранение каждого ответа, восстановление после перезагрузки страницы и автоматическая отправка по таймеру сервера.',
                    },
                    {
                      icon: BarChart3,
                      title: '03. Analytics & Excel Export',
                      desc: 'Графики успеваемости групп и предметов, рейтинг студентов, ручная проверка эссе и экспорт отчётов в .xlsx.',
                    },
                  ].map((item) => {
                    const Icon = item.icon;
                    return (
                      <div key={item.title} className="flex items-start gap-4 p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
                        <div className="p-2.5 rounded-lg bg-blue-50 dark:bg-blue-950/50 text-[#0943FF] dark:text-blue-400 shrink-0">
                          <Icon className="w-5 h-5" />
                        </div>
                        <div>
                          <h3 className="text-sm font-display font-semibold text-slate-900 dark:text-white">{item.title}</h3>
                          <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">{item.desc}</p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
              <div className="lg:col-span-6">
                <div className="rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800">
                  <img
                    src="/src/assets/images/feature_analytics_center_1796301369239.jpg"
                    alt="HAMKOR.TEST Assessment Analytics"
                    referrerPolicy="no-referrer"
                    className="w-full h-auto object-cover"
                  />
                </div>
              </div>
            </div>
          </section>
        )}

        {(page === 'pricing' || page === 'home') && (
          <section className="max-w-[1440px] mx-auto px-4 sm:px-8 py-12 lg:py-16">
            <div className="max-w-2xl mb-10">
              <h2 className="text-2xl sm:text-3xl font-display font-bold text-slate-900 dark:text-white text-balance">
                {dict.landing.plansTitle}
              </h2>
              <p className="mt-2 text-sm sm:text-base text-slate-600 dark:text-slate-400">
                {dict.landing.plansSub}
              </p>
              <p className="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold text-[#0943FF] dark:text-blue-400">
                {dict.billing.trialBannerTitle}
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {plans.map((p) => (
                <div
                  key={p.id}
                  className={`rounded-2xl p-6 sm:p-7 border flex flex-col justify-between bg-white dark:bg-slate-900 ${
                    p.code === 'pro'
                      ? 'border-[#0943FF] ring-1 ring-[#0943FF]/20'
                      : 'border-slate-200 dark:border-slate-800'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-3">
                      <h3 className="text-xl font-display font-bold text-slate-900 dark:text-white">
                        {planName(p)}
                      </h3>
                      <span className="text-xs font-semibold text-[#0943FF] dark:text-blue-400 tabular-nums">
                        {p.priceLabel}
                      </span>
                    </div>
                    <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">{planDesc(p)}</p>

                    <ul className="mt-6 space-y-3 text-sm text-slate-700 dark:text-slate-300 border-t border-slate-100 dark:border-slate-800 pt-5">
                      <li className="flex items-center justify-between">
                        <span>{dict.menu.students}</span>
                        <span className="font-mono font-semibold tabular-nums">
                          {p.maxStudents < 0 ? dict.billing.unlimited : p.maxStudents}
                        </span>
                      </li>
                      <li className="flex items-center justify-between">
                        <span>{dict.menu.teachers}</span>
                        <span className="font-mono font-semibold tabular-nums">
                          {p.maxTeachers < 0 ? dict.billing.unlimited : p.maxTeachers}
                        </span>
                      </li>
                      <li className="flex items-center justify-between">
                        <span>{dict.menu.tests}</span>
                        <span className="font-mono font-semibold tabular-nums">
                          {p.unlimitedTests || p.maxTests < 0 ? dict.billing.unlimited : p.maxTests}
                        </span>
                      </li>
                      <li className="flex items-center justify-between">
                        <span>{dict.common.exportExcel}</span>
                        <Check className={`w-4 h-4 ${p.excelExportEnabled ? 'text-emerald-600' : 'text-slate-300'}`} />
                      </li>
                      <li className="flex items-center justify-between">
                        <span>{dict.menu.aiAssistant}</span>
                        <Check className={`w-4 h-4 ${p.aiEnabled ? 'text-emerald-600' : 'text-slate-300'}`} />
                      </li>
                      <li className="flex items-center justify-between">
                        <span>Priority Support</span>
                        <Check className={`w-4 h-4 ${p.prioritySupport ? 'text-emerald-600' : 'text-slate-300'}`} />
                      </li>
                    </ul>
                  </div>

                  <button
                    type="button"
                    onClick={() => navigate(`/register-center?plan=${p.code}`)}
                    className={`mt-7 w-full py-2.5 px-4 rounded-lg text-sm font-semibold transition-colors ${
                      p.code === 'pro'
                        ? 'bg-[#0943FF] hover:bg-[#0736D6] text-white'
                        : 'border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-900 dark:text-white'
                    }`}
                  >
                    {dict.nav.registerCenter}
                  </button>
                </div>
              ))}
            </div>
          </section>
        )}

        {page === 'about' && (
          <section className="max-w-[1440px] mx-auto px-4 sm:px-8 py-12 lg:py-16">
            <div className="max-w-3xl">
              <h1 className="text-3xl sm:text-4xl font-display font-bold text-slate-900 dark:text-white">
                {dict.nav.about} · HAMKOR.TEST
              </h1>
              <p className="mt-4 text-base text-slate-600 dark:text-slate-300 leading-relaxed">
                {dict.landing.heroDesc}
              </p>
              <div className="mt-8 grid grid-cols-1 sm:grid-cols-2 gap-6">
                <div className="p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
                  <h3 className="text-base font-display font-semibold text-slate-900 dark:text-white">
                    PostgreSQL + RLS & Express Architecture
                  </h3>
                  <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
                    Платформа спроектирована с полной изоляцией данных образовательных центров по organization_id, серверной проверкой прав доступа и готовой схемой Row Level Security для Supabase.
                  </p>
                </div>
                <div className="p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
                  <h3 className="text-base font-display font-semibold text-slate-900 dark:text-white">
                    Русский · Тоҷикӣ · English
                  </h3>
                  <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
                    Единая система переключения языков во всех публичных разделах, административных панелях, конструкторе тестов и интерфейсе экзамена.
                  </p>
                </div>
              </div>
            </div>
          </section>
        )}
      </main>

      {/* Quiet Footer */}
      <footer className="border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-8 py-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-slate-500 dark:text-slate-400">
          <div className="flex items-center gap-3">
            <BrandLogo size="sm" onClick={() => navigate('/')} />
            <span>·</span>
            <span>© {new Date().getFullYear()} HAMKOR.TEST</span>
          </div>
          <div className="flex flex-wrap items-center gap-5">
            <button type="button" onClick={() => navigate('/features')} className="hover:text-slate-900 dark:hover:text-white">
              {dict.nav.features}
            </button>
            <button type="button" onClick={() => navigate('/pricing')} className="hover:text-slate-900 dark:hover:text-white">
              {dict.nav.pricing}
            </button>
            <button type="button" onClick={() => navigate('/register-center')} className="hover:text-slate-900 dark:hover:text-white">
              {dict.nav.registerCenter}
            </button>
            <button type="button" onClick={() => navigate('/super-admin/login')} className="hover:text-slate-900 dark:hover:text-white">
              Super Admin
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
