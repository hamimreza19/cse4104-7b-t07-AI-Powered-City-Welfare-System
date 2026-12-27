import { Link, NavLink, useNavigate } from 'react-router-dom';
import { Home, Droplets, AlertTriangle, Zap, Search, ShieldCheck, LogOut } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useLang } from '../context/LanguageContext';

export default function Navbar() {
  const { user, logout, isStaff } = useAuth();
  const { lang, setLang, t } = useLang();
  const navigate = useNavigate();

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  const navLinks = [
    { to: user ? '/dashboard' : '/', label: t('home'), icon: Home },
    { to: '/waterlogging', label: t('waterlogging'), icon: Droplets },
    { to: '/city-reports', label: t('cityReports'), icon: AlertTriangle },
    { to: '/electricity', label: t('electricity'), icon: Zap },
    { to: '/lost-found', label: t('lostFound'), icon: Search },
  ];

  return (
    <>
      <header className="sticky m-2 top-0 z-30 border-solid rounded-md border-2 border-indigo-800 bg-orange-100 shadow-sm">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6">
          <Link to={user ? '/dashboard' : '/'} className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-full bg-blue-800 text-shadow-2xs font-bold text-white">
              K
            </div>
            <span className="text-sm text-shadow-2xs font-bold leading-tight text-black sm:text-base">
              {t('brand')}
            </span>
          </Link>

          <nav className="hidden items-center gap-6 md:flex">
            {navLinks.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) =>
                  `border-b-2 py-2 text-sm font-bold transition ${
                    isActive
                      ? 'border-emerald-700 text-emerald-800'
                      : 'border-transparent text-black hover:text-emerald-700'
                  }`
                }
              >
                {item.label}
              </NavLink>
            ))}
          </nav>

          <div className="flex items-center gap-2.5">
            <div className="flex items-center rounded-lg border border-gray-200 bg-gray-50 p-0.5 text-xs font-semibold">
              <button
                onClick={() => setLang('en')}
                className={`rounded-md px-2 py-1 ${
                  lang === 'en' ? 'bg-white text-emerald-800 shadow-sm' : 'text-gray-500'
                }`}
              >
               <b>EN</b> 
              </button>
              <button
                onClick={() => setLang('bn')}
                className={`rounded-md text-xs px-2 py-1 ${
                  lang === 'bn' ? 'bg-white text-emerald-800 shadow-sm' : 'text-gray-500'
                }`}
              >
               <b>BN</b>
              </button>
            </div>

            {user ? (
              <>
                <Link
                  to="/ai-assistant"
                  className="rounded-lg bg-emerald-800 px-2.5 py-1.5 text-xs font-bold text-white hover:bg-emerald-700"
                >
                  AI
                </Link>
                {isStaff && (
                  <Link
                    to="/admin"
                    title="Admin & Moderation Panel"
                    className="flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
                  >
                    <ShieldCheck className="h-4 w-4" />
                    <span className="hidden sm:inline">{t('adminPanel')}</span>
                  </Link>
                )}
                <Link
                  to="/profile"
                  className="flex h-8 w-8 items-center justify-center rounded-full bg-emerald-100 text-sm font-bold text-emerald-800"
                  title="Profile & Notifications"
                >
                  {user.full_name?.charAt(0)?.toUpperCase() || 'U'}
                </Link>
                <button
                  onClick={handleLogout}
                  title="Logout"
                  className="rounded-lg p-1.5 text-gray-500 hover:bg-gray-100 hover:text-red-600"
                >
                  <LogOut className="h-4 w-4" />
                </button>
              </>
            ) : (
              <Link
                to="/login"
                className="rounded-full bg-emerald-800 px-5 py-2 text-sm font-medium text-white hover:bg-emerald-700"
              >
                {t('login')}
              </Link>
            )}
          </div>
        </div>
      </header>

      <nav className="fixed bottom-0 left-0 right-0 z-30 flex justify-around border-t border-gray-200 bg-white py-2 sm:hidden">
        {navLinks.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) =>
                `flex flex-col items-center gap-0.5 text-[11px] font-medium ${
                  isActive ? 'text-emerald-800' : 'text-gray-500'
                }`
              }
            >
              <Icon className="h-5 w-5" />
              <span>{item.label}</span>
            </NavLink>
          );
        })}
      </nav>
    </>
  );
}
