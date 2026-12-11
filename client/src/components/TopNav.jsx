import React from 'react';
import { useSearchParams, useLocation, useNavigate, Link } from 'react-router-dom';
import { LogIn, LogOut, Menu, Search, ShieldAlert, X, User } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import NotificationBell from './NotificationBell';

export default function TopNav({ onMenuClick }) {
  const [searchParams, setSearchParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const searchValue = searchParams.get('q') || '';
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

  const handleSearch = (value) => {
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

  const clearSearch = () => {
    const nextParams = new URLSearchParams(searchParams);
    nextParams.delete('q');
    setSearchParams(nextParams);
  };

  const handleSignIn = () => openSignInPrompt({ reason: 'welcome' });

  return (
    <header className="bg-[#0f1523] border-b border-white/5 sticky top-0 z-20 w-full">
      <nav className="h-16 flex items-center justify-between px-3 sm:px-4 md:px-8">
        <div className="flex items-center gap-3 md:gap-10 flex-1 min-w-0">
          <div className="flex items-center gap-2.5 sm:gap-3">
            <button
              type="button"
              className="md:hidden p-1.5 -ml-1 rounded-lg text-textMuted hover:text-white hover:bg-white/5 transition-colors"
              onClick={onMenuClick}
              aria-label="Open navigation menu"
            >
              <Menu size={22} />
            </button>
            <Link to="/" className="text-xl font-bold text-white tracking-tight flex-shrink-0 hover:opacity-90 transition-opacity">
              <span className="text-primary">Edu</span>Crate
            </Link>
          </div>

          <div className="relative hidden md:block">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-textMuted" />
            <input
              type="text"
              value={searchValue}
              onChange={(e) => handleSearch(e.target.value)}
              placeholder="Search resources..."
              className="bg-[#151a28] text-sm text-white placeholder:text-gray-500 border border-white/5 rounded-full pl-10 pr-10 py-2 focus:outline-none focus:border-primary/50 w-72 lg:w-80 transition-colors"
            />
            {searchValue && (
              <button
                type="button"
                onClick={clearSearch}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-textMuted hover:text-white"
                aria-label="Clear search"
              >
                <X size={15} />
              </button>
            )}
          </div>
        </div>
        <div className="ml-2 sm:ml-3 flex items-center gap-2 sm:gap-3 shrink-0">
          {/* Notifications */}
          <NotificationBell />

          {isSignedIn && (
            <button
              type="button"
              onClick={() => navigate('/account')}
              className="flex items-center gap-2 rounded-lg bg-white/8 px-2.5 sm:px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-white/12"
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
              className="flex items-center gap-2 rounded-lg bg-red-500/10 px-2.5 sm:px-3 py-2 text-xs font-semibold text-red-400 transition-colors hover:bg-red-500/20"
              title={firebaseUser?.email || user?.email || 'Signed in'}
            >
              <LogOut size={15} />
              <span className="hidden sm:inline">Sign Out</span>
            </button>
          ) : !isFirebaseConfigured ? (
            <span
              className="hidden items-center gap-2 rounded-lg border border-amber-500/20 bg-amber-500/10 px-3 py-2 text-xs font-medium text-amber-300 sm:flex"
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
            value={searchValue}
            onChange={(e) => handleSearch(e.target.value)}
            placeholder="Search notes, subjects, PYQs..."
            className="w-full bg-[#151a28] text-sm text-white placeholder:text-gray-500 border border-white/8 rounded-xl pl-9 pr-9 py-2 focus:outline-none focus:border-primary/50 transition-colors"
          />
          {searchValue && (
            <button
              type="button"
              onClick={clearSearch}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-textMuted hover:text-white"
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
