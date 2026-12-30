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
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

export default function TopNav({ onMenuClick }) {
  const [searchParams, setSearchParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const searchValue = searchParams.get('q') || '';
  const [inputValue, setInputValue] = useState(searchValue);
  const [suggestionsOpen, setSuggestionsOpen] = useState(false);
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const [suggestions, setSuggestions] = useState([]);
  const [suggestionsLoading, setSuggestionsLoading] = useState(false);
  const [previewTarget, setPreviewTarget] = useState(null);

  const desktopSearchRef = useRef(null);
  const desktopInputRef = useRef(null);
  const mobileSearchRef = useRef(null);
  const mobileInputRef = useRef(null);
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

  // Global Cmd+K / Ctrl+K shortcut focuses the inline search input
  useEffect(() => {
    const down = (e) => {
      if (e.key === 'k' && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        if (window.innerWidth < 768) {
          setMobileSearchOpen(true);
          window.setTimeout(() => mobileInputRef.current?.focus(), 0);
        } else {
          desktopInputRef.current?.focus();
          setSuggestionsOpen(true);
        }
      }
    };
    document.addEventListener('keydown', down);
    return () => document.removeEventListener('keydown', down);
  }, []);

  useEffect(() => {
    const handleClickOutside = (event) => {
      const inDesktop = desktopSearchRef.current?.contains(event.target);
      const inMobile = mobileSearchRef.current?.contains(event.target);
      if (!inDesktop && !inMobile) {
        setSuggestionsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('touchstart', handleClickOutside);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('touchstart', handleClickOutside);
    };
  }, []);

  useEffect(() => {
    const q = inputValue.trim();
    if (!q || !suggestionsOpen) {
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
  }, [inputValue, suggestionsOpen]);

  const commitSearch = (value) => {
    const nextParams = new URLSearchParams(location.pathname === '/' ? searchParams : '');
    if (value.trim()) {
      nextParams.set('q', value.trim());
      nextParams.set('view', 'all');
    } else {
      nextParams.delete('q');
    }
    setSuggestionsOpen(false);
    if (location.pathname !== '/') {
      const query = nextParams.toString();
      navigate(query ? `/?${query}` : '/');
    } else {
      setSearchParams(nextParams);
    }
  };

  const handleSearch = (value) => {
    setInputValue(value);
    setSuggestionsOpen(true);
    if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    debounceTimerRef.current = window.setTimeout(() => {
      const nextParams = new URLSearchParams(location.pathname === '/' ? searchParams : '');
      if (value.trim()) {
        nextParams.set('q', value.trim());
        nextParams.set('view', 'all');
      } else {
        nextParams.delete('q');
      }
      if (location.pathname === '/') {
        setSearchParams(nextParams);
      }
    }, 250);
  };

  const handleSearchKeyDown = (e) => {
    if (e.key === 'Escape') {
      setSuggestionsOpen(false);
      return;
    }
    if (e.key === 'Enter') {
      if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
      commitSearch(inputValue);
    }
  };

  const clearSearch = () => {
    if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    setInputValue('');
    setSuggestions([]);
    setSuggestionsOpen(false);
    const nextParams = new URLSearchParams(searchParams);
    nextParams.delete('q');
    setSearchParams(nextParams);
  };

  const handleSelectSuggestion = (item) => {
    const isPyq = item._kind === 'pyq';
    setSuggestionsOpen(false);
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

  const renderSuggestionsDropdown = () => {
    if (!suggestionsOpen || !inputValue.trim()) return null;
    return (
      <div className="absolute left-0 right-0 top-full mt-1.5 z-50 rounded-xl border border-border bg-popover text-popover-foreground shadow-lg overflow-hidden">
        {suggestionsLoading ? (
          <div className="flex items-center gap-2.5 p-3.5 text-xs text-textMuted">
            <Loader2 size={14} className="animate-spin text-primaryText" />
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
                      className="w-full flex items-center gap-2.5 px-3 py-2.5 text-left hover:bg-accent transition-colors"
                    >
                      <div
                        className={`w-8 h-8 rounded-md flex items-center justify-center shrink-0 ${
                          isPyq
                            ? 'bg-brass-muted text-brass-foreground'
                            : 'bg-secondary text-primaryText'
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
                            <Badge variant="outline" className="px-1.5 py-0 text-[10px] shrink-0">
                              {item.semester}
                            </Badge>
                          )}
                          <Badge
                            variant={isPyq ? 'brass' : 'secondary'}
                            className="px-1.5 py-0 text-[10px] shrink-0"
                          >
                            {isPyq ? `PYQ${item.year ? ` ${item.year}` : ''}` : 'Notes'}
                          </Badge>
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
              onClick={() => commitSearch(inputValue)}
              className="w-full border-t border-border bg-canvas px-3 py-2 text-xs font-semibold text-primaryText hover:bg-accent transition-colors text-center"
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
    );
  };

  return (
    <>
      <header className="bg-surface/90 backdrop-blur-md border-b border-border sticky top-0 z-20 w-full">
        <nav className="h-14 flex items-center justify-between px-3 sm:px-6 lg:px-8 max-w-7xl mx-auto gap-3">
          {/* Left: Mobile Menu + Brand + Desktop Inline Search */}
          <div className="flex items-center gap-3 flex-1 min-w-0">
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              className="md:hidden text-textMuted hover:text-foreground shrink-0"
              onClick={onMenuClick}
              aria-label="Open navigation menu"
            >
              <Menu size={20} />
            </Button>

            <Link
              to="/"
              className="md:hidden text-lg font-bold text-foreground tracking-tight flex-shrink-0 hover:opacity-90 transition-opacity"
            >
              <span className="text-primaryText">Edu</span>Crate
            </Link>

            {/* Desktop Inline Search */}
            <div className="relative hidden md:block w-72 lg:w-96" ref={desktopSearchRef}>
              <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-textMuted pointer-events-none" />
              <Input
                ref={desktopInputRef}
                type="text"
                value={inputValue}
                onFocus={() => setSuggestionsOpen(true)}
                onChange={(e) => handleSearch(e.target.value)}
                onKeyDown={handleSearchKeyDown}
                placeholder="Search notes, subjects, PYQs..."
                aria-label="Search resources"
                className="bg-canvas pl-9 pr-14 h-9 text-sm"
              />
              {inputValue ? (
                <button
                  type="button"
                  onClick={clearSearch}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-textMuted hover:text-foreground p-0.5 rounded"
                  aria-label="Clear search"
                >
                  <X size={14} />
                </button>
              ) : (
                <kbd className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 inline-flex h-5 select-none items-center rounded border border-border bg-card px-1.5 font-mono text-[10px] font-medium text-textMuted">
                  ⌘K
                </kbd>
              )}
              {renderSuggestionsDropdown()}
            </div>
          </div>

          {/* Right: Mobile Search Toggle + Theme + Notifications + Account */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <Button
              type="button"
              variant={mobileSearchOpen ? 'secondary' : 'ghost'}
              size="icon-sm"
              className="md:hidden text-textMuted hover:text-foreground"
              onClick={() => {
                setMobileSearchOpen((prev) => {
                  const next = !prev;
                  if (next) {
                    window.setTimeout(() => mobileInputRef.current?.focus(), 0);
                  } else {
                    setSuggestionsOpen(false);
                  }
                  return next;
                });
              }}
              aria-label="Toggle search bar"
              aria-expanded={mobileSearchOpen}
            >
              <Search size={18} />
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

            <NotificationBell />

            {isSignedIn ? (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button
                    type="button"
                    aria-label="Open account menu"
                    className="flex items-center gap-2 rounded-md bg-canvas border border-border pl-1.5 pr-2 py-1 text-xs font-semibold text-foreground transition-colors hover:bg-accent"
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
                      <Badge variant="secondary" className="hidden md:inline-flex px-1.5 py-0 text-[10px]">
                        {studentData.currentSemester}
                      </Badge>
                    )}
                    <ChevronDown size={13} className="text-textMuted" />
                  </button>
                </DropdownMenuTrigger>

                <DropdownMenuContent align="end" className="w-60">
                  <DropdownMenuLabel className="font-normal">
                    <div className="flex flex-col space-y-1">
                      <div className="flex items-center gap-1.5">
                        <p className="text-sm font-semibold text-foreground truncate">{accountName}</p>
                        {isAdmin && <Badge variant="secondary" className="text-[10px] px-1.5 py-0">Admin</Badge>}
                      </div>
                      <p className="text-xs text-textMuted truncate">{accountEmail}</p>
                      {emailVerified && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-medium text-emerald-700 dark:text-emerald-400">
                          <ShieldCheck size={11} /> Verified account
                        </span>
                      )}
                    </div>
                  </DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onClick={() => navigate('/account')}>
                    <Settings size={14} className="mr-2 text-primaryText" />
                    Account Settings
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => navigate('/library')}>
                    <FolderHeart size={14} className="mr-2 text-primaryText" />
                    My Library
                  </DropdownMenuItem>
                  {firebaseUser && (
                    <DropdownMenuItem onClick={() => navigate('/account?tab=contributions')}>
                      <UploadCloud size={14} className="mr-2 text-primaryText" />
                      My Contributions
                    </DropdownMenuItem>
                  )}
                  {isAdmin && (
                    <DropdownMenuItem onClick={() => navigate('/admin')}>
                      <ShieldCheck size={14} className="mr-2 text-primaryText" />
                      Admin Control Center
                    </DropdownMenuItem>
                  )}
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    onClick={logout}
                    className="text-destructive focus:text-destructive"
                  >
                    <LogOut size={14} className="mr-2" />
                    Sign Out
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            ) : !isFirebaseConfigured ? (
              <Badge variant="brass" className="hidden sm:inline-flex gap-1.5 py-1">
                <ShieldAlert size={13} />
                Auth unavailable
              </Badge>
            ) : (
              <Button
                type="button"
                size="sm"
                onClick={handleSignIn}
                disabled={firebaseLoading}
                className="gap-1.5 text-xs font-semibold"
              >
                <LogIn size={14} />
                Sign In
              </Button>
            )}
          </div>
        </nav>

        {/* Mobile Inline Search Bar (expandable) */}
        {mobileSearchOpen && (
          <div className="px-3 pb-3 md:hidden" ref={mobileSearchRef}>
            <div className="relative">
              <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-textMuted pointer-events-none" />
              <Input
                ref={mobileInputRef}
                type="text"
                value={inputValue}
                onFocus={() => setSuggestionsOpen(true)}
                onChange={(e) => handleSearch(e.target.value)}
                onKeyDown={handleSearchKeyDown}
                placeholder="Search notes, subjects, PYQs..."
                aria-label="Search PDFs"
                className="bg-canvas pl-9 pr-9 h-9 text-sm"
              />
              {inputValue && (
                <button
                  type="button"
                  onClick={clearSearch}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-textMuted hover:text-foreground p-0.5 rounded"
                  aria-label="Clear search"
                >
                  <X size={14} />
                </button>
              )}
              {renderSuggestionsDropdown()}
            </div>
          </div>
        )}
      </header>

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
    </>
  );
}
