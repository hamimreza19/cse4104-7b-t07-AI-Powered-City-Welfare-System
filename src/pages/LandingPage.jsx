import { Link } from 'react-router-dom';
import { Droplets, AlertTriangle, Zap, Search } from 'lucide-react';
import { useLang } from '../context/LanguageContext';

export default function LandingPage() {
  const { t } = useLang();

  const modules = [
    {
      title: 'Waterlogging',
      desc: 'Monitor flooded areas',
      to: '/waterlogging',
      icon: Droplets,
    },
    {
      title: 'City Reports',
      desc: 'Report city problems',
      to: '/city-reports',
      icon: AlertTriangle,
    },
    {
      title: 'Electricity',
      desc: 'Outage notices',
      to: '/electricity',
      icon: Zap,
    },
    {
      title: 'Lost & Found',
      desc: 'Find lost items',
      to: '/lost-found',
      icon: Search,
    },
  ];

  const steps = [
    '1. Create an account',
    '2. Report or search',
    '3. Moderators verify',
    '4. Follow the status',
  ];

  return (
    <div className="min-h-screen flex flex-col">
      <section className="bg-emerald-50/70 py-14">
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <div className="grid items-center gap-10 lg:grid-cols-2">
            <div>
              <h1 className="text-4xl font-extrabold tracking-tight text-emerald-950 sm:text-5xl">
                {t('heroTitle')}
              </h1>
              <p className="mt-4 text-lg font-medium text-gray-800">{t('heroSub')}</p>
              <p className="mt-1 text-gray-600">{t('heroDesc')}</p>
              <div className="mt-7 flex flex-wrap gap-3">
                <Link
                  to="/register"
                  className="rounded-full bg-emerald-800 px-7 py-3 text-sm font-semibold text-white shadow-sm hover:bg-emerald-700"
                >
                  {t('getStarted')}
                </Link>
                <a
                  href="#how-it-works"
                  className="rounded-full border border-emerald-800 bg-white px-7 py-3 text-sm font-semibold text-emerald-800 hover:bg-emerald-50"
                >
                  {t('learnMore')}
                </a>
              </div>
            </div>

            <div className="rounded-2xl border border-emerald-200 bg-emerald-100/60 p-8 text-center">
              <div className="mx-auto flex h-56 flex-col items-center justify-center rounded-xl border border-emerald-300 bg-white/80 p-6">
                <span className="text-sm font-semibold text-emerald-900">
                  Khulna City Civic Portal
                </span>
                <p className="mt-2 text-xs text-gray-600">
                  Sonadanga • Khulna Sadar • Boyra • Daulatpur • Khalishpur
                </p>
              </div>
            </div>
          </div>

          <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {modules.map((m) => {
              const Icon = m.icon;
              return (
                <Link
                  key={m.title}
                  to={m.to}
                  className="rounded-2xl border border-gray-200 bg-white p-6 shadow-sm transition hover:-translate-y-0.5 hover:border-emerald-500"
                >
                  <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-full bg-emerald-100 text-emerald-800">
                    <Icon className="h-5 w-5" />
                  </div>
                  <h3 className="font-bold text-gray-900">{m.title}</h3>
                  <p className="mt-1 text-sm text-gray-500">{m.desc}</p>
                </Link>
              );
            })}
          </div>
        </div>
      </section>

      <section id="how-it-works" className="mx-auto w-full max-w-7xl px-4 py-12 sm:px-6">
        <h2 className="text-xl font-bold text-gray-900">How it works</h2>
        <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {steps.map((step) => (
            <div
              key={step}
              className="rounded-xl border border-gray-200 bg-white p-5 text-center text-sm font-semibold text-gray-800"
            >
              {step}
            </div>
          ))}
        </div>
      </section>

      <footer className="mt-auto bg-slate-900 py-5 text-xs text-slate-300">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between px-4 sm:px-6">
          <span>NUBT Khulna | CSE 4104 | Team T07</span>
          <div className="flex gap-4">
            <span>About</span>
            <span>Contact</span>
            <span>Privacy</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
