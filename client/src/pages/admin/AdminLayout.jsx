import React, { useEffect, useState, useCallback } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  BarChart3,
  Files,
  LogOut,
  Menu,
  Moon,
  ScrollText,
  Settings,
  ShieldCheck,
  Sun,
  FileQuestion,
  ExternalLink,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { getPendingPYQs } from '../../lib/api';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Separator } from '@/components/ui/separator';
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet';

const navItems = [
  { to: '/admin', label: 'Overview', Icon: BarChart3, end: true },
  { to: '/admin/resources', label: 'Manage Notes', Icon: Files },
  { to: '/admin/subjects', label: 'Subject Config', Icon: Settings },
  { to: '/admin/pyqs', label: 'PYQ Management', Icon: FileQuestion },
  { to: '/admin/syllabus', label: 'Syllabus', Icon: ScrollText },
];

function AdminSidebarContent({ user, pendingCount, onLogout, onNavigate }) {
  return (
    <div className="flex h-full flex-col bg-canvas">
      <div className="h-14 border-b border-border px-4 flex items-center gap-2.5 shrink-0">
        <div className="flex h-8 w-8 items-center justify-center rounded-md bg-secondary text-primaryText shrink-0">
          <ShieldCheck size={18} />
        </div>
        <div className="min-w-0 leading-tight">
          <p className="text-sm font-bold text-foreground truncate">EduCrate Admin</p>
          <p className="text-[11px] text-textMuted truncate">{user?.email}</p>
        </div>
      </div>

      <nav className="flex-1 space-y-1 p-3 overflow-y-auto" aria-label="Admin navigation">
        <p className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-wider text-textMuted/80">
          Management
        </p>
        {navItems.map(({ to, label, Icon, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            onClick={onNavigate}
            className={({ isActive }) =>
              `flex items-center gap-3 rounded-md px-3 py-2 text-sm transition-colors ${
                isActive
                  ? 'bg-secondary text-secondary-foreground font-semibold'
                  : 'text-textMuted font-medium hover:bg-accent hover:text-foreground'
              }`
            }
          >
            <Icon size={17} />
            <span className="flex-1">{label}</span>
            {to === '/admin/pyqs' && pendingCount > 0 && (
              <Badge variant="brass" className="px-1.5 py-0 text-[10px] tabular-nums">
                {pendingCount}
              </Badge>
            )}
          </NavLink>
        ))}
      </nav>

      <Separator />

      <div className="p-3 space-y-1.5">
        <Button asChild variant="outline" className="w-full justify-start gap-2.5 h-9 px-3 text-xs font-medium">
          <a href="https://educrate.live" target="_blank" rel="noopener noreferrer">
            <ExternalLink size={15} className="text-primaryText" />
            View Live Site
          </a>
        </Button>
        <Button
          type="button"
          variant="ghost"
          onClick={onLogout}
          className="w-full justify-start gap-2.5 h-9 px-3 text-xs font-medium text-destructive hover:bg-destructive/10 hover:text-destructive"
        >
          <LogOut size={15} />
          Logout
        </Button>
      </div>
    </div>
  );
}

export default function AdminLayout() {
  const navigate = useNavigate();
  const { user, logout } = useAuth();
  const { isDark, toggleTheme } = useTheme();
  const [pendingCount, setPendingCount] = useState(0);
  const [mobileOpen, setMobileOpen] = useState(false);

  const refreshPendingCount = useCallback(async () => {
    if (!user) return;
    try {
      const pending = await getPendingPYQs();
      setPendingCount(Array.isArray(pending) ? pending.length : 0);
    } catch (_err) {
      // Non-fatal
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
      {/* Desktop Sidebar */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 border-r border-border bg-canvas md:flex md:flex-col">
        <AdminSidebarContent
          user={user}
          pendingCount={pendingCount}
          onLogout={handleLogout}
        />
      </aside>

      {/* Mobile Sheet Drawer */}
      <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
        <SheetContent side="left" className="w-64 p-0 bg-canvas border-r border-border">
          <SheetTitle className="sr-only">Admin Navigation Menu</SheetTitle>
          <AdminSidebarContent
            user={user}
            pendingCount={pendingCount}
            onLogout={handleLogout}
            onNavigate={() => setMobileOpen(false)}
          />
        </SheetContent>
      </Sheet>

      <div className="md:ml-60 min-w-0 flex flex-col">
        <header className="sticky top-0 z-20 border-b border-border bg-surface/90 backdrop-blur-md">
          <div className="h-14 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                className="md:hidden text-textMuted hover:text-foreground shrink-0"
                onClick={() => setMobileOpen(true)}
                aria-label="Open admin menu"
              >
                <Menu size={20} />
              </Button>
              <div className="min-w-0">
                <h1 className="text-sm sm:text-base font-bold text-foreground truncate">
                  Resource Control Center
                </h1>
              </div>
              {pendingCount > 0 && (
                <Badge variant="brass" className="hidden sm:inline-flex text-[11px] tabular-nums">
                  {pendingCount} Pending PYQ{pendingCount !== 1 ? 's' : ''}
                </Badge>
              )}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <Button asChild variant="outline" size="sm" className="hidden sm:inline-flex gap-1.5 text-xs">
                <a href="https://educrate.live" target="_blank" rel="noopener noreferrer">
                  <ExternalLink size={13} className="text-primaryText" />
                  Live Site
                </a>
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                onClick={toggleTheme}
                aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
                title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
                className="text-textMuted hover:text-foreground"
              >
                {isDark ? <Sun size={18} /> : <Moon size={18} />}
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                onClick={handleLogout}
                aria-label="Logout"
                className="md:hidden text-destructive hover:bg-destructive/10"
              >
                <LogOut size={17} />
              </Button>
            </div>
          </div>
        </header>

        <main className="flex-1">
          <div className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
            <Outlet context={{ refreshPendingCount }} />
          </div>
        </main>
      </div>
    </div>
  );
}
