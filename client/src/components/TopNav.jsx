import React, { useEffect, useRef, useState } from 'react';
import { useSearchParams, useLocation, useNavigate, Link } from 'react-router-dom';
import { LogIn, LogOut, Menu, Moon, Search, ShieldAlert, Sun, X, User } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import NotificationBell from './NotificationBell';

export default function TopNav({ onMenuClick }) {
  const [searchParams, setSearchParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const searchValue = searchParams.get('q') || '';
  const [inputValue, setInputValue] = useState(searchValue);
  const debounceTimerRef = useRef(null);
  const {
    firebaseUser,
    firebaseLoading,
    isFirebaseConfigured,
    isSignedIn,
    openSignInPrompt,
    logout,
    user,
    studentData,
  } = useAuth();
  const { isDark, toggleTheme } = useTheme();

  useEffect(() => {
    setInputValue(searchValue);
  }, [searchValue]);

  useEffect(() => {
    return () => {
      if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    };
  }, []);

  const commitSearch = (value) => {
    const nextParams = new URLSearchParams(location.pathname === '/' ? searchParams : '');
    if (value.trim()) {
      nextParams.set('q', value);
      nextParams.set('view', 'all');
    } else {
      nextParams.delete('q');
    }
    if (location.pathname !== '/') {
      const query = nextParams.toString();
      navigate(query ? `/?${query}` : '/');
    } else {
      setSearchParams(nextParams);
    }
  };

  const handleSearch = (value) => {
    setInputValue(value);
    if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    debounceTimerRef.current = window.setTimeout(() => {
      commitSearch(value);
    }, 250);
  };

  const handleSearchKeyDown = (e) => {
    if (e.key === 'Enter') {
      if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
      commitSearch(inputValue);
    }
  };

  const clearSearch = () => {
    if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    setInputValue('');
    const nextParams = new URLSearchParams(searchParams);
    nextParams.delete('q');
    setSearchParams(nextParams);
  };

  const handleSignIn = () => openSignInPrompt({ reason: 'welcome' });

  return (
    <header className="bg-surface/90 backdrop-blur-md border-b border-border sticky top-0 z-20 w-full">
      <nav className="h-16 flex items-center justify-between px-3 sm:px-4 md:px-8">
        <div className="flex items-center gap-3 md:gap-10 flex-1 min-w-0">
          <div className="flex items-center gap-2.5 sm:gap-3">
            <button
              type="button"
              className="md:hidden p-1.5 -ml-1 rounded-lg text-textMuted hover:text-foreground hover:bg-surfaceElevated transition-colors"
              onClick={onMenuClick}
              aria-label="Open navigation menu"
            >
              <Menu size={22} />
            </button>
            <Link to="/" className="text-xl font-bold text-foreground tracking-tight flex-shrink-0 hover:opacity-90 transition-opacity">
              <span className="text-primaryText">Edu</span>Crate
            </Link>
          </div>

          <div className="relative hidden md:block">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-textMuted" />
            <input
              type="text"
              value={inputValue}
              onChange={(e) => handleSearch(e.target.value)}
              onKeyDown={handleSearchKeyDown}
              placeholder="Search resources..."
              className="bg-canvas text-sm text-foreground placeholder:text-textMuted border border-border rounded-full pl-10 pr-10 py-2 focus:outline-none focus:border-primary focus:bg-surface w-72 lg:w-80 transition-colors"
            />
            {inputValue && (
              <button
                type="button"
                onClick={clearSearch}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-textMuted hover:text-foreground"
                aria-label="Clear search"
              >
                <X size={15} />
              </button>
            )}
          </div>
        </div>
        <div className="ml-2 sm:ml-3 flex items-center gap-2 sm:gap-3 shrink-0">
          {/* Theme Toggle */}
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
            title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
            className="p-2 rounded-xl text-textMuted hover:text-foreground hover:bg-surfaceElevated transition-colors"
          >
            {isDark ? <Sun size={19} /> : <Moon size={19} />}
          </button>

          {/* Notifications */}
          <NotificationBell />

          {isSignedIn && (
            <button
              type="button"
              onClick={() => navigate('/account')}
              className="flex items-center gap-2 rounded-lg bg-canvas border border-border px-2.5 sm:px-3 py-2 text-xs font-semibold text-foreground transition-colors hover:bg-surfaceElevated"
              title="My Account"
            >
              <User size={15} />
              <span className="hidden sm:inline max-w-[100px] truncate">{studentData?.displayName || user?.email?.split('@')[0] || 'Account'}</span>
            </button>
          )}

          {isSignedIn ? (
            <button
              type="button"
              onClick={logout}
              className="flex items-center gap-2 rounded-lg bg-red-500/10 px-2.5 sm:px-3 py-2 text-xs font-semibold text-red-600 dark:text-red-400 transition-colors hover:bg-red-500/15"
              title={firebaseUser?.email || user?.email || 'Signed in'}
            >
              <LogOut size={15} />
              <span className="hidden sm:inline">Sign Out</span>
            </button>
          ) : !isFirebaseConfigured ? (
            <span
              className="hidden items-center gap-2 rounded-lg border border-amber-500/25 bg-amber-500/10 px-3 py-2 text-xs font-medium text-amber-700 dark:text-amber-300 sm:flex"
              title="Firebase client environment variables are missing"
            >
              <ShieldAlert size={15} />
              Auth unavailable
            </span>
          ) : (
            <button
              type="button"
              onClick={handleSignIn}
              disabled={firebaseLoading}
              className="flex items-center gap-2 rounded-lg bg-primary px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-primaryHover disabled:cursor-not-allowed disabled:opacity-60"
            >
              <LogIn size={15} />
              Sign In
            </button>
          )}
        </div>
      </nav>

      {/* Mobile Search Bar */}
      <div className="px-3 pb-3 md:hidden">
        <div className="relative">
          <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-textMuted" />
          <input
            type="text"
            value={inputValue}
            onChange={(e) => handleSearch(e.target.value)}
            onKeyDown={handleSearchKeyDown}
            placeholder="Search notes, subjects, PYQs..."
            className="w-full bg-canvas text-base sm:text-sm text-foreground placeholder:text-textMuted border border-border rounded-xl pl-9 pr-9 py-2 focus:outline-none focus:border-primary focus:bg-surface transition-colors"
          />
          {inputValue && (
            <button
              type="button"
              onClick={clearSearch}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-textMuted hover:text-foreground"
              aria-label="Clear search"
            >
              <X size={15} />
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
