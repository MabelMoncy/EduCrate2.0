import React, { useEffect, useState, useCallback } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { BarChart3, Files, LogOut, Moon, ScrollText, Settings, ShieldCheck, Sun, FileQuestion, ExternalLink } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { getPendingPYQs } from '../../lib/api';

const navItems = [
  { to: '/admin', label: 'Overview', Icon: BarChart3, end: true },
  { to: '/admin/resources', label: 'Manage Notes', Icon: Files },
  { to: '/admin/subjects', label: 'Subject Config', Icon: Settings },
  { to: '/admin/pyqs', label: 'PYQ Management', Icon: FileQuestion },
  { to: '/admin/syllabus', label: 'Syllabus', Icon: ScrollText },
];

export default function AdminLayout() {
  const navigate = useNavigate();
  const { user, logout } = useAuth();
  const { isDark, toggleTheme } = useTheme();
  const [pendingCount, setPendingCount] = useState(0);

  const refreshPendingCount = useCallback(async () => {
    if (!user) return;
    try {
      const pending = await getPendingPYQs();
      setPendingCount(Array.isArray(pending) ? pending.length : 0);
    } catch (_err) {
      // Non-fatal: sidebar badge simply stays at last known count
    }
  }, [user]);

  useEffect(() => {
    refreshPendingCount();
    const interval = setInterval(refreshPendingCount, 30000);
    const onFocus = () => refreshPendingCount();
    window.addEventListener('focus', onFocus);
    return () => {
      clearInterval(interval);
      window.removeEventListener('focus', onFocus);
    };
  }, [refreshPendingCount]);

  const handleLogout = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  return (
    <div className="min-h-screen bg-background text-foreground">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-72 border-r border-border bg-canvas md:flex md:flex-col">
        <div className="border-b border-border p-6">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary/10 text-primaryText">
              <ShieldCheck size={23} />
            </div>
            <div className="min-w-0">
              <p className="text-lg font-bold text-foreground">EduCrate Admin</p>
              <p className="text-xs text-textMuted truncate">{user?.email}</p>
            </div>
          </div>
        </div>

        <nav className="flex-1 space-y-2 p-4">
          {navItems.map(({ to, label, Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) =>
                `flex items-center gap-3 rounded-xl px-4 py-3 text-sm font-medium transition-colors ${
                  isActive
                    ? 'bg-primary text-white shadow-lg shadow-primary/20'
                    : 'text-textMuted hover:bg-surfaceElevated hover:text-foreground'
                }`
              }
            >
              <Icon size={18} />
              <span className="flex-1">{label}</span>
              {to === '/admin/pyqs' && pendingCount > 0 && (
                <span className="rounded-full bg-red-500 px-2 py-0.5 text-[11px] font-bold text-white">
                  {pendingCount}
                </span>
              )}
            </NavLink>
          ))}
        </nav>

        <div className="border-t border-border p-4 space-y-2">
          <a
            href="https://educrate.live"
            target="_blank"
            rel="noopener noreferrer"
            className="flex w-full items-center gap-3 rounded-xl px-4 py-3 text-sm font-medium text-foreground bg-surface border border-border transition-colors hover:bg-surfaceElevated"
          >
            <ExternalLink size={18} className="text-primaryText" />
            View Original Site
          </a>
          <button
            type="button"
            onClick={handleLogout}
            className="flex w-full items-center gap-3 rounded-xl px-4 py-3 text-sm font-medium text-red-600 dark:text-red-300 transition-colors hover:bg-red-500/10"
          >
            <LogOut size={18} />
            Logout
          </button>
        </div>
      </aside>

      <div className="md:ml-72 min-w-0">
        <header className="sticky top-0 z-20 border-b border-border bg-surface/90 px-4 py-3.5 sm:py-4 backdrop-blur md:px-8">
          <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[11px] sm:text-xs font-semibold uppercase tracking-wider text-primaryText">Admin Panel</p>
                <h1 className="text-xl sm:text-2xl font-bold text-foreground truncate">Resource Control Center</h1>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <a
                  href="https://educrate.live"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-canvas px-3 py-2 text-xs font-semibold text-foreground hover:bg-surfaceElevated transition-colors"
                  title="Open educrate.live"
                >
                  <ExternalLink size={14} className="text-primaryText" />
                  <span className="hidden sm:inline">View Original Site</span>
                  <span className="sm:hidden">Live Site</span>
                </a>
                <button
                  type="button"
                  onClick={toggleTheme}
                  aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
                  title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
                  className="p-2 rounded-lg border border-border bg-canvas text-textMuted hover:text-foreground hover:bg-surfaceElevated transition-colors"
                >
                  {isDark ? <Sun size={16} /> : <Moon size={16} />}
                </button>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="md:hidden inline-flex items-center gap-1.5 rounded-lg bg-red-500/10 px-3 py-2 text-xs font-semibold text-red-600 dark:text-red-300 shrink-0"
                >
                  <LogOut size={14} />
                  Logout
                </button>
              </div>
            </div>
            <div className="flex items-center gap-2 overflow-x-auto pb-1 md:hidden">
              {navItems.map(({ to, label, end }) => (
                <NavLink
                  key={to}
                  to={to}
                  end={end}
                  className={({ isActive }) =>
                    `whitespace-nowrap rounded-lg px-3 py-2 text-xs font-semibold transition-colors shrink-0 ${
                      isActive ? 'bg-primary text-white' : 'bg-canvas border border-border text-textMuted'
                    }`
                  }
                >
                  {label}
                  {to === '/admin/pyqs' && pendingCount > 0 && (
                    <span className="ml-1.5 rounded-full bg-red-500 px-1.5 py-0.5 text-[10px] font-bold text-white">
                      {pendingCount}
                    </span>
                  )}
                </NavLink>
              ))}
            </div>
          </div>
        </header>

        <main className="p-4 md:p-8">
          <Outlet context={{ refreshPendingCount }} />
        </main>
      </div>
    </div>
  );
}
