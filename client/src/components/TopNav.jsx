import React, { useEffect, useRef, useState } from 'react';
import { useSearchParams, useLocation, useNavigate, Link } from 'react-router-dom';
import {
  ChevronDown,
  FileQuestion,
  FileText,
  FolderHeart,
  Loader2,
  LogIn,
  LogOut,
  Menu,
  Moon,
  Search,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Sun,
  UploadCloud,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { getPYQs, getResources } from '../lib/api';
import Avatar from './Avatar';
import NotificationBell from './NotificationBell';
import PDFPreviewModal from './PDFPreviewModal';
import PYQViewerModal from './PYQViewerModal';

export default function TopNav({ onMenuClick }) {
  const [searchParams, setSearchParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const searchValue = searchParams.get('q') || '';
  const [inputValue, setInputValue] = useState(searchValue);
  const [mobileSuggestionsOpen, setMobileSuggestionsOpen] = useState(false);
  const [suggestions, setSuggestions] = useState([]);
  const [suggestionsLoading, setSuggestionsLoading] = useState(false);
  const [previewTarget, setPreviewTarget] = useState(null);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const mobileSearchRef = useRef(null);
  const accountMenuRef = useRef(null);
  const debounceTimerRef = useRef(null);
  const {
    firebaseUser,
    firebaseLoading,
    isFirebaseConfigured,
    isSignedIn,
    isAdmin,
    openSignInPrompt,
    logout,
    user,
    studentData,
  } = useAuth();
  const { isDark, toggleTheme } = useTheme();

  const accountName =
    studentData?.displayName ||
    firebaseUser?.displayName ||
    user?.email?.split('@')[0] ||
    'Account';
  const accountEmail = studentData?.email || firebaseUser?.email || user?.email || '';
  const accountPhoto = studentData?.photoURL || firebaseUser?.photoURL || '';
  const useAvatarPhoto = studentData?.useAvatarPhoto !== false;
  const emailVerified = Boolean(firebaseUser?.emailVerified || studentData?.sessionInfo?.emailVerified);

  useEffect(() => {
    setInputValue(searchValue);
  }, [searchValue]);

  useEffect(() => {
    return () => {
      if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    };
  }, []);

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (mobileSearchRef.current && !mobileSearchRef.current.contains(event.target)) {
        setMobileSuggestionsOpen(false);
      }
      if (accountMenuRef.current && !accountMenuRef.current.contains(event.target)) {
        setAccountMenuOpen(false);
      }
    };
    const handleEscape = (event) => {
      if (event.key === 'Escape') {
        setAccountMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('touchstart', handleClickOutside);
    window.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('touchstart', handleClickOutside);
      window.removeEventListener('keydown', handleEscape);
    };
  }, []);

  useEffect(() => {
    const q = inputValue.trim();
    if (!q || !mobileSuggestionsOpen) {
      if (!q) {
        setSuggestions([]);
        setSuggestionsLoading(false);
      }
      return;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        setSuggestionsLoading(true);
        const [notesData, pyqsData] = await Promise.all([
          getResources({ search: q, limit: 6 }, { signal: controller.signal }),
          getPYQs({ search: q, limit: 6 }, { signal: controller.signal }),
        ]);
        if (controller.signal.aborted) return;

        const notesList = (Array.isArray(notesData) ? notesData : (notesData?.resources || [])).map((item) => ({
          ...item,
          _kind: 'notes',
        }));
        const pyqList = (Array.isArray(pyqsData) ? pyqsData : (pyqsData?.pyqs || [])).map((item) => ({
          ...item,
          _kind: 'pyq',
        }));

        setSuggestions([...notesList, ...pyqList].slice(0, 10));
      } catch (err) {
        if (err?.name !== 'AbortError') {
          setSuggestions([]);
        }
      } finally {
        if (!controller.signal.aborted) {
          setSuggestionsLoading(false);
        }
      }
    }, 200);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [inputValue, mobileSuggestionsOpen]);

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
    setSuggestions([]);
    setMobileSuggestionsOpen(false);
    const nextParams = new URLSearchParams(searchParams);
    nextParams.delete('q');
    setSearchParams(nextParams);
  };

  const handleSelectSuggestion = (item) => {
    const isPyq = item._kind === 'pyq';
    setMobileSuggestionsOpen(false);
    if (!isSignedIn) {
      openSignInPrompt({
        reason: 'preview',
        afterSignIn: () => setPreviewTarget({ item, isPyq }),
      });
      return;
    }
    setPreviewTarget({ item, isPyq });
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

          {isSignedIn ? (
            <div className="relative" ref={accountMenuRef}>
              <button
                type="button"
                onClick={() => setAccountMenuOpen((prev) => !prev)}
                aria-expanded={accountMenuOpen}
                aria-haspopup="menu"
                aria-label="Open account menu"
                className="flex items-center gap-2 rounded-xl bg-canvas border border-border pl-1.5 pr-2.5 py-1.5 text-xs font-semibold text-foreground transition-colors hover:bg-surfaceElevated hover:border-borderStrong"
              >
                <Avatar
                  src={accountPhoto}
                  name={accountName}
                  email={accountEmail}
                  usePhoto={useAvatarPhoto}
                  size="sm"
                />
                <span className="hidden sm:inline max-w-[110px] truncate">{accountName}</span>
                {studentData?.currentSemester && (
                  <span className="hidden md:inline-flex px-1.5 py-0.5 rounded bg-primary/10 text-primaryText text-[10px] font-bold">
                    {studentData.currentSemester}
                  </span>
                )}
                <ChevronDown
                  size={14}
                  className={`text-textMuted transition-transform ${accountMenuOpen ? 'rotate-180' : ''}`}
                />
              </button>

              {accountMenuOpen && (
                <div
                  role="menu"
                  className="absolute right-0 top-full mt-2 w-64 rounded-2xl border border-border bg-surface shadow-2xl z-50 overflow-hidden animate-[fadeInScale_0.15s_ease]"
                >
                  <div className="px-4 py-3.5 border-b border-border bg-canvas/60">
                    <div className="flex items-center gap-3">
                      <Avatar
                        src={accountPhoto}
                        name={accountName}
                        email={accountEmail}
                        usePhoto={useAvatarPhoto}
                        size="md"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold text-foreground truncate">{accountName}</p>
                        <p className="text-[11px] text-textMuted truncate">{accountEmail}</p>
                        <div className="flex items-center gap-1.5 mt-1">
                          {emailVerified && (
                            <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-700 dark:text-emerald-400">
                              <ShieldCheck size={11} /> Verified
                            </span>
                          )}
                          {isAdmin && (
                            <span className="inline-flex items-center px-1.5 py-0.2 rounded bg-primary/15 text-primaryText text-[10px] font-semibold">
                              Admin
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="p-1.5 space-y-0.5">
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setAccountMenuOpen(false);
                        navigate('/account');
                      }}
                      className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-foreground hover:bg-surfaceElevated transition-colors text-left"
                    >
                      <Settings size={15} className="text-primaryText" />
                      Account Settings
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setAccountMenuOpen(false);
                        navigate('/library');
                      }}
                      className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-foreground hover:bg-surfaceElevated transition-colors text-left"
                    >
                      <FolderHeart size={15} className="text-primaryText" />
                      My Library
                    </button>
                    {firebaseUser && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setAccountMenuOpen(false);
                          navigate('/account?tab=contributions');
                        }}
                        className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-foreground hover:bg-surfaceElevated transition-colors text-left"
                      >
                        <UploadCloud size={15} className="text-primaryText" />
                        My Contributions
                      </button>
                    )}
                    {isAdmin && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setAccountMenuOpen(false);
                          navigate('/admin');
                        }}
                        className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-primaryText hover:bg-primary/10 transition-colors text-left"
                      >
                        <ShieldCheck size={15} />
                        Admin Control Center
                      </button>
                    )}
                  </div>

                  <div className="p-1.5 border-t border-border">
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setAccountMenuOpen(false);
                        logout();
                      }}
                      className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold text-red-600 dark:text-red-400 hover:bg-red-500/10 transition-colors text-left"
                    >
                      <LogOut size={15} />
                      Sign Out
                    </button>
                  </div>
                </div>
              )}
            </div>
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
      <div className="px-3 pb-3 md:hidden" ref={mobileSearchRef}>
        <div className="relative">
          <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-textMuted" />
          <input
            type="text"
            value={inputValue}
            onFocus={() => setMobileSuggestionsOpen(true)}
            onChange={(e) => {
              setMobileSuggestionsOpen(true);
              handleSearch(e.target.value);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                setMobileSuggestionsOpen(false);
                return;
              }
              if (e.key === 'Enter') {
                setMobileSuggestionsOpen(false);
              }
              handleSearchKeyDown(e);
            }}
            placeholder="Search notes, subjects, PYQs..."
            aria-label="Search PDFs"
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

          {/* Mobile PDF Suggestions Dropdown */}
          {mobileSuggestionsOpen && inputValue.trim() && (
            <div className="absolute left-0 right-0 top-full mt-1.5 z-40 rounded-xl border border-border bg-surface shadow-xl overflow-hidden">
              {suggestionsLoading ? (
                <div className="flex items-center gap-2.5 p-3.5 text-xs text-textMuted">
                  <Loader2 size={14} className="animate-spin text-primary" />
                  Searching PDFs...
                </div>
              ) : suggestions.length > 0 ? (
                <>
                  <ul className="max-h-72 overflow-y-auto divide-y divide-border">
                    {suggestions.map((item) => {
                      const isPyq = item._kind === 'pyq';
                      return (
                        <li key={`${item._kind}-${item._id}`}>
                          <button
                            type="button"
                            onClick={() => handleSelectSuggestion(item)}
                            className="w-full flex items-center gap-2.5 px-3 py-2.5 text-left hover:bg-surfaceElevated active:bg-surfaceElevated transition-colors"
                          >
                            <div
                              className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                                isPyq
                                  ? 'bg-amber-500/12 text-amber-700 dark:text-amber-300'
                                  : 'bg-primary/10 text-primaryText'
                              }`}
                            >
                              {isPyq ? <FileQuestion size={15} /> : <FileText size={15} />}
                            </div>
                            <div className="min-w-0 flex-1">
                              <p className="text-xs font-semibold text-foreground truncate">
                                {item.title}
                              </p>
                              <div className="flex items-center gap-1.5 mt-0.5 min-w-0">
                                {item.semester && (
                                  <span className="px-1.5 py-0.2 rounded text-[10px] font-semibold bg-canvas border border-border text-textSecondary shrink-0">
                                    {item.semester}
                                  </span>
                                )}
                                <span
                                  className={`px-1.5 py-0.2 rounded text-[10px] font-semibold shrink-0 ${
                                    isPyq
                                      ? 'bg-amber-500/12 text-amber-700 dark:text-amber-300'
                                      : 'bg-primary/10 text-primaryText'
                                  }`}
                                >
                                  {isPyq ? `PYQ${item.year ? ` ${item.year}` : ''}` : 'Notes'}
                                </span>
                                <span className="text-[11px] text-textMuted truncate">
                                  {item.subject}
                                </span>
                              </div>
                            </div>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                  <button
                    type="button"
                    onClick={() => {
                      setMobileSuggestionsOpen(false);
                      commitSearch(inputValue);
                    }}
                    className="w-full border-t border-border bg-canvas px-3 py-2 text-xs font-semibold text-primaryText hover:bg-surfaceElevated transition-colors text-center"
                  >
                    View all results for &quot;{inputValue.trim()}&quot;
                  </button>
                </>
              ) : (
                <div className="p-3.5 text-xs text-textMuted text-center">
                  No PDFs matched &quot;{inputValue.trim()}&quot;
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {previewTarget && (
        previewTarget.isPyq ? (
          <PYQViewerModal
            pyq={previewTarget.item}
            onClose={() => setPreviewTarget(null)}
          />
        ) : (
          <PDFPreviewModal
            resource={previewTarget.item}
            onClose={() => setPreviewTarget(null)}
          />
        )
      )}
    </header>
  );
}
