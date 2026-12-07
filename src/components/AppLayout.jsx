import { NavLink, Outlet, Link } from 'react-router-dom';
import { LayoutGrid, LayoutTemplate, Download, Settings, Shield, Sun, Moon, LogOut, Sparkles, Menu } from 'lucide-react';
import { useState } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { useTheme } from '@/hooks/useTheme';
import { Logo } from '@/components/ui';

export default function AppLayout() {
  const { user, account, logout, isAdmin } = useAuth();
  const [theme, , toggle] = useTheme();
  const [open, setOpen] = useState(false);
  const nav = [
    { to: '/dashboard', label: 'Projects', icon: LayoutGrid },
    { to: '/templates', label: 'Templates', icon: LayoutTemplate },
    { to: '/exports', label: 'Exports', icon: Download },
    { to: '/settings', label: 'Settings', icon: Settings },
    ...(isAdmin ? [{ to: '/admin', label: 'Admin', icon: Shield }] : []),
  ];
  const isPro = account?.plan && account.plan !== 'free';
  return (
    <div className="min-h-full flex flex-col">
      <header className="h-14 border-b border-line bg-panel flex items-center px-4 gap-4 sticky top-0 z-30">
        <button className="btn-icon md:hidden" onClick={() => setOpen(!open)} aria-label="Menu">
          <Menu size={18} />
        </button>
        <Link to="/dashboard">
          <Logo className="h-7" />
        </Link>
        <nav className={`${open ? 'flex' : 'hidden'} md:flex absolute md:static top-14 left-0 right-0 bg-panel md:bg-transparent flex-col md:flex-row gap-1 p-2 md:p-0 border-b md:border-0 border-line`}>
          {nav.map((n) => (
            <NavLink
              key={n.to}
              to={n.to}
              onClick={() => setOpen(false)}
              className={({ isActive }) => `btn-ghost justify-start ${isActive ? 'bg-panel2 text-ink' : 'text-muted'}`}
            >
              <n.icon size={16} /> {n.label}
            </NavLink>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-2">
          {account && (
            <span className="chip" title="AI credits remaining this month">
              <Sparkles size={12} className="text-brand" /> {account.credits ?? 0} credits
            </span>
          )}
          {!isPro && (
            <Link to="/pricing" className="btn-primary h-8 hidden sm:inline-flex">
              Upgrade
            </Link>
          )}
          <button className="btn-icon" onClick={toggle} aria-label="Toggle theme" title="Light / dark">
            {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
          </button>
          <span className="hidden sm:inline text-sm text-muted truncate max-w-[160px]">{user?.full_name || user?.email}</span>
          <button className="btn-icon" onClick={logout} aria-label="Log out" title="Log out">
            <LogOut size={16} />
          </button>
        </div>
      </header>
      <main className="flex-1">
        <Outlet />
      </main>
    </div>
  );
}
