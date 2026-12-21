import { ReactNode, useState, useEffect, useRef } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useStore } from '@/store';
import { authAPI, projectsAPI, type ProjectSummary } from '@/services/api';
import { inWordPress, standaloneURL } from '@/utils/host';
import {
  HomeIcon,
  PlayCircleIcon,
  FolderIcon,
  ChartBarIcon,
  ArrowRightOnRectangleIcon,
  BellIcon,
  UsersIcon,
  Cog6ToothIcon,
  ChevronUpDownIcon,
  CheckIcon,
  SparklesIcon,
  ChatBubbleLeftRightIcon,
  Bars3Icon,
  XMarkIcon,
  ShieldCheckIcon,
} from '@heroicons/react/24/outline';
import {
  HomeIcon as HomeSolid,
  PlayCircleIcon as PlaySolid,
  FolderIcon as FolderSolid,
  ChartBarIcon as ChartSolid,
  UsersIcon as UsersSolid,
  Cog6ToothIcon as CogSolid,
  SparklesIcon as SparklesSolid,
  ChatBubbleLeftRightIcon as ChatSolid,
  ShieldCheckIcon as ShieldSolid,
} from '@heroicons/react/24/solid';

interface LayoutProps {
  children: ReactNode;
}

const navigation = [
  { name: 'Dashboard',  href: '/',          Icon: HomeIcon,        ActiveIcon: HomeSolid },
  { name: 'Sessions',   href: '/sessions',   Icon: PlayCircleIcon,  ActiveIcon: PlaySolid },
  { name: 'Cases',      href: '/cases',      Icon: FolderIcon,      ActiveIcon: FolderSolid },
  { name: 'Analytics',  href: '/analytics',  Icon: ChartBarIcon,    ActiveIcon: ChartSolid },
  { name: 'Surveys',    href: '/surveys',    Icon: ChatBubbleLeftRightIcon, ActiveIcon: ChatSolid },
  { name: 'AI insights', href: '/insights',  Icon: SparklesIcon,    ActiveIcon: SparklesSolid },
];

const bottomNav = [
  { name: 'Team',       href: '/team',       Icon: UsersIcon,       ActiveIcon: UsersSolid },
  { name: 'Settings',   href: '/settings',   Icon: Cog6ToothIcon,   ActiveIcon: CogSolid },
];

type Project = ProjectSummary;

/** Set when the user picks a time zone themselves, so the browser's doesn't replace it. */
export const TZ_MANUAL_KEY = 'sw:timezone-chosen';

export default function Layout({ children }: LayoutProps) {
  const location = useLocation();
  const navigate = useNavigate();
  const user = useStore((state) => state.user);
  const setUser = useStore((state) => state.setUser);
  const currentProject = useStore((state) => state.currentProject);
  const setCurrentProject = useStore((state) => state.setCurrentProject);
  const [loggingOut, setLoggingOut] = useState(false);
  const [projects, setProjects] = useState<Project[]>([]);
  const [projOpen, setProjOpen] = useState(false);
  const projRef = useRef<HTMLDivElement>(null);
  const [menuOpen, setMenuOpen] = useState(false);

  // Close the mobile menu after navigating.
  useEffect(() => { setMenuOpen(false); }, [location.pathname]);

  useEffect(() => {
    projectsAPI.list().then((list) => {
      setProjects(list);
      // Links from emails name a project: ?project=<id>.
      const params = new URLSearchParams(location.search);
      const linked = params.get('project');
      if (linked && list.some((p) => p.id === linked)) {
        setCurrentProject(linked);
        params.delete('project');
        navigate({ pathname: location.pathname, search: params.toString() ? `?${params}` : '' }, { replace: true });
        return;
      }
      // The stored selection may belong to a previous user's organization.
      const stillVisible = list.some((p) => p.id === currentProject);
      if (!stillVisible) {
        setCurrentProject(list.length > 0 ? list[0].id : '');
      }
    }).catch(() => {});
  }, []);

  // Morning summaries arrive at 8:00 in the user's time zone: follow the
  // browser's, unless the user picked one in Settings.
  useEffect(() => {
    if (!user || localStorage.getItem(TZ_MANUAL_KEY)) return;
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (tz && tz !== user.timezone) {
      authAPI.updatePreferences({ timezone: tz }).then(() => setUser({ ...user, timezone: tz })).catch(() => {});
    }
  }, [user?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Close dropdown when clicking outside
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (projRef.current && !projRef.current.contains(e.target as Node)) {
        setProjOpen(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  const isActive = (path: string) =>
    path === '/' ? location.pathname === '/' : location.pathname.startsWith(path);

  // Inside WordPress the admin menu has these pages, so there's no sidebar.
  const embedded = inWordPress();

  const handleLogout = async () => {
    setLoggingOut(true);
    authAPI.logout();
    setUser(null);
    navigate('/login');
  };

  const initials = user?.name
    ? user.name.split(' ').map((n) => n[0]).join('').toUpperCase().slice(0, 2)
    : '?';

  return (
    <div className={`${embedded ? 'min-h-[calc(100vh-32px)]' : 'min-h-screen'} flex bg-[#eef2fa]`}>
      {/* ── Sidebar ── */}
      {!embedded && menuOpen && (
        <div className="fixed inset-0 bg-slate-900/50 z-30 lg:hidden" onClick={() => setMenuOpen(false)} aria-hidden="true" />
      )}
      {!embedded && (
      <aside
        className={`fixed inset-y-0 left-0 w-64 lg:w-60 flex flex-col bg-slate-900 z-40 transition-transform duration-200 lg:translate-x-0 ${
          menuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        {/* Logo */}
        <div className="flex items-center gap-3 h-16 px-5 border-b border-slate-800">
          <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-sky-400 to-indigo-500 flex items-center justify-center flex-shrink-0">
            <svg className="w-4 h-4 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5}
                d="M15 10l4.553-2.069A1 1 0 0121 8.882v6.236a1 1 0 01-1.447.894L15 14M3 8a2 2 0 012-2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2V8z" />
            </svg>
          </div>
          <span className="text-white font-semibold text-[15px] tracking-tight">Session Witness</span>
          <button
            className="ml-auto lg:hidden text-slate-400 hover:text-white"
            onClick={() => setMenuOpen(false)}
            aria-label="Close menu"
          >
            <XMarkIcon className="w-6 h-6" />
          </button>
        </div>

        {/* Nav */}
        <nav className="flex-1 px-3 py-4 space-y-0.5 overflow-y-auto">
          {navigation.map(({ name, href, Icon, ActiveIcon }) => {
            const active = isActive(href);
            const NavIcon = active ? ActiveIcon : Icon;
            return (
              <Link
                key={name}
                to={href}
                className={`flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-xl transition-all ${
                  active
                    ? 'bg-sky-500/20 text-sky-400 nav-active-glow'
                    : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800'
                }`}
              >
                <NavIcon className="w-5 h-5 flex-shrink-0" />
                {name}
                {active && (
                  <span className="ml-auto w-1.5 h-1.5 rounded-full bg-sky-400" />
                )}
              </Link>
            );
          })}
        </nav>

        {/* Divider + user */}
        <div className="border-t border-slate-800 p-3">
          {/* Bottom nav items */}
          {(user?.is_operator && !embedded
            ? [...bottomNav, { name: 'Platform admin', href: '/admin', Icon: ShieldCheckIcon, ActiveIcon: ShieldSolid }]
            : bottomNav
          ).map(({ name, href, Icon, ActiveIcon }) => {
            const active = isActive(href);
            const NavIcon = active ? ActiveIcon : Icon;
            return (
              <Link
                key={name}
                to={href}
                className={`flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-xl transition-all mb-0.5 ${
                  active
                    ? 'bg-sky-500/20 text-sky-400 nav-active-glow'
                    : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800'
                }`}
              >
                <NavIcon className="w-5 h-5 flex-shrink-0" />
                {name}
                {active && <span className="ml-auto w-1.5 h-1.5 rounded-full bg-sky-400" />}
              </Link>
            );
          })}
          {/* Notifications */}
          <button className="w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium text-slate-400 hover:text-slate-200 hover:bg-slate-800 rounded-xl transition-all mb-0.5">
            <BellIcon className="w-5 h-5" />
            Notifications
          </button>

          {/* User row */}
          <div className="flex items-center gap-3 px-3 py-2.5 mt-1">
            <div className="w-8 h-8 rounded-full bg-gradient-to-br from-violet-500 to-indigo-500 flex items-center justify-center text-white text-xs font-bold flex-shrink-0">
              {initials}
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium text-slate-200 truncate">{user?.name}</p>
              <p className="text-xs text-slate-500 truncate">{user?.email}</p>
            </div>
            {!embedded && (
              <button
                onClick={handleLogout}
                disabled={loggingOut}
                title="Sign out"
                className="text-slate-500 hover:text-red-400 transition-colors"
              >
                <ArrowRightOnRectangleIcon className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      </aside>
      )}

      {/* ── Main ── */}
      <div className={`${embedded ? '' : 'lg:ml-60 min-h-screen'} flex-1 min-w-0 flex flex-col`}>
        {/* Top bar */}
        <header className={`h-14 border-b border-slate-100 bg-white/80 backdrop-blur-sm flex items-center px-4 sm:px-6 lg:px-8 sticky ${embedded ? 'top-[32px]' : 'top-0'} z-20 gap-3 sm:gap-4`}>
          <button
            className={`${embedded ? 'hidden' : 'lg:hidden'} -ml-1 p-1.5 rounded-lg text-slate-600 hover:bg-slate-100`}
            onClick={() => setMenuOpen(true)}
            aria-label="Open menu"
          >
            <Bars3Icon className="w-6 h-6" />
          </button>
          {/* Project switcher */}
          {projects.length > 0 && (
            <div className="relative" ref={projRef}>
              <button
                onClick={() => setProjOpen((o) => !o)}
                className="flex items-center gap-2 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 transition-colors text-sm font-medium text-slate-700 min-w-0 sm:min-w-[160px] max-w-[60vw]"
              >
                <span className={`w-2 h-2 rounded-full flex-shrink-0 ${projects.find((p) => p.id === currentProject)?.paused ? 'bg-amber-400' : 'bg-sky-500'}`} />
                <span className="flex-1 text-left truncate">
                  {projects.find((p) => p.id === currentProject)?.name ?? 'Select project'}
                </span>
                <ChevronUpDownIcon className="w-4 h-4 text-slate-400 flex-shrink-0" />
              </button>
              {projOpen && (
                <div className="absolute top-full left-0 mt-1 w-56 bg-white border border-slate-200 rounded-xl shadow-lg py-1 z-50">
                  {projects.map((p) => (
                    <button
                      key={p.id}
                      onClick={() => { setCurrentProject(p.id); setProjOpen(false); }}
                      className="w-full flex items-center gap-3 px-3 py-2 text-sm text-slate-700 hover:bg-slate-50 transition-colors"
                    >
                      <CheckIcon className={`w-4 h-4 flex-shrink-0 ${p.id === currentProject ? 'text-sky-500' : 'opacity-0'}`} />
                      <div className="flex-1 text-left min-w-0">
                        <p className="font-medium truncate">{p.name}</p>
                        <p className="text-xs text-slate-400 truncate">{p.domain}</p>
                      </div>
                      {p.paused && <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 flex-shrink-0">Paused</span>}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
          <div className="flex-1" />
          <div className="flex items-center gap-3">
            {embedded && (
              <a href={standaloneURL()} target="_blank" rel="noopener noreferrer"
                className="text-xs font-medium text-sky-700 hover:text-sky-900 whitespace-nowrap">
                Open in a new tab ↗
              </a>
            )}
            <span className="text-xs text-slate-400 bg-slate-100 px-2.5 py-1 rounded-full font-mono">
              {user?.role ?? 'admin'}
            </span>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 min-w-0">
          {children}
        </main>
      </div>
    </div>
  );
}
