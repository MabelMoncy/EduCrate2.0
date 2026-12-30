import React, { useEffect, useState } from 'react';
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
import {
  CommandDialog,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from '@/components/ui/command';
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
  const [commandOpen, setCommandOpen] = useState(false);
  const [inputValue, setInputValue] = useState(searchValue);
  const [suggestions, setSuggestions] = useState([]);
  const [suggestionsLoading, setSuggestionsLoading] = useState(false);
  const [previewTarget, setPreviewTarget] = useState(null);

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

  // Global Cmd+K / Ctrl+K shortcut for search
  useEffect(() => {
    const down = (e) => {
      if (e.key === 'k' && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        setCommandOpen((open) => !open);
      }
    };
    document.addEventListener('keydown', down);
    return () => document.removeEventListener('keydown', down);
  }, []);

  useEffect(() => {
    const q = inputValue.trim();
    if (!q || !commandOpen) {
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
  }, [inputValue, commandOpen]);

  const commitSearch = (value) => {
    const nextParams = new URLSearchParams(location.pathname === '/' ? searchParams : '');
    if (value.trim()) {
      nextParams.set('q', value.trim());
      nextParams.set('view', 'all');
    } else {
      nextParams.delete('q');
    }
    setCommandOpen(false);
    if (location.pathname !== '/') {
      const query = nextParams.toString();
      navigate(query ? `/?${query}` : '/');
    } else {
      setSearchParams(nextParams);
    }
  };

  const handleSelectSuggestion = (item) => {
    const isPyq = item._kind === 'pyq';
    setCommandOpen(false);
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

  const notesResults = suggestions.filter((s) => s._kind === 'notes');
  const pyqResults = suggestions.filter((s) => s._kind === 'pyq');

  return (
    <>
      <header className="bg-surface/90 backdrop-blur-md border-b border-border sticky top-0 z-20 w-full">
        <nav className="h-14 flex items-center justify-between px-3 sm:px-6 lg:px-8 max-w-7xl mx-auto gap-3">
          {/* Left: Mobile Menu + Brand + Desktop Search Trigger */}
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

            {/* Desktop Command Search Trigger */}
            <button
              type="button"
              onClick={() => setCommandOpen(true)}
              className="hidden md:flex items-center justify-between gap-3 w-72 lg:w-80 h-9 px-3 rounded-md border border-input bg-canvas text-xs text-textMuted hover:bg-accent hover:text-foreground transition-colors"
            >
              <span className="flex items-center gap-2 truncate">
                <Search size={14} className="shrink-0" />
                <span className="truncate">
                  {searchValue ? `Search: "${searchValue}"` : 'Search notes, subjects, PYQs...'}
                </span>
              </span>
              <kbd className="pointer-events-none inline-flex h-5 select-none items-center gap-1 rounded border border-border bg-card px-1.5 font-mono text-[10px] font-medium text-textMuted">
                ⌘K
              </kbd>
            </button>
          </div>

          {/* Right: Mobile Search Icon + Theme + Notifications + Account */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              className="md:hidden text-textMuted hover:text-foreground"
              onClick={() => setCommandOpen(true)}
              aria-label="Search resources"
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
      </header>

      {/* Unified Command Search Dialog (Desktop Cmd+K & Mobile Search) */}
      <CommandDialog
        open={commandOpen}
        onOpenChange={setCommandOpen}
        commandProps={{ shouldFilter: !inputValue.trim() }}
      >
        <CommandInput
          placeholder="Search notes, subjects, or PYQs..."
          value={inputValue}
          onValueChange={setInputValue}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && inputValue.trim() && suggestions.length === 0) {
              commitSearch(inputValue);
            }
          }}
        />
        <CommandList>
          {suggestionsLoading ? (
            <div className="flex items-center justify-center gap-2 py-8 text-xs text-textMuted">
              <Loader2 size={15} className="animate-spin text-primaryText" />
              Searching repository...
            </div>
          ) : !inputValue.trim() ? (
            <CommandGroup heading="Quick Navigation">
              <CommandItem onSelect={() => { setCommandOpen(false); navigate('/'); }}>
                <FileText size={15} className="mr-2 text-primaryText" />
                Dashboard &amp; Semesters
              </CommandItem>
              <CommandItem onSelect={() => { setCommandOpen(false); navigate('/pyqs'); }}>
                <FileQuestion size={15} className="mr-2 text-brass-foreground" />
                2024 Scheme PYQ Hub
              </CommandItem>
              <CommandItem onSelect={() => { setCommandOpen(false); navigate('/syllabus'); }}>
                <FileText size={15} className="mr-2 text-textMuted" />
                Official Syllabus PDFs
              </CommandItem>
              <CommandItem onSelect={() => { setCommandOpen(false); navigate('/library'); }}>
                <FolderHeart size={15} className="mr-2 text-primaryText" />
                My Saved Library
              </CommandItem>
            </CommandGroup>
          ) : suggestions.length === 0 ? (
            <>
              <div className="py-6 text-center text-xs text-textMuted">
                No PDFs matched &quot;{inputValue.trim()}&quot;.
              </div>
              <CommandSeparator />
              <CommandGroup>
                <CommandItem onSelect={() => commitSearch(inputValue)} className="justify-center text-xs font-semibold text-primaryText">
                  Search all resources for &quot;{inputValue.trim()}&quot;
                </CommandItem>
              </CommandGroup>
            </>
          ) : (
            <>
              {notesResults.length > 0 && (
                <CommandGroup heading="Lecture Notes">
                  {notesResults.map((item) => (
                    <CommandItem
                      key={`notes-${item._id}`}
                      value={`notes ${item.title} ${item.subject} ${item.semester}`}
                      onSelect={() => handleSelectSuggestion(item)}
                      className="flex items-center justify-between gap-2"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <FileText size={15} className="text-primaryText shrink-0" />
                        <div className="min-w-0">
                          <p className="text-xs font-medium text-foreground truncate">{item.title}</p>
                          <p className="text-[11px] text-textMuted truncate">{item.subject}</p>
                        </div>
                      </div>
                      {item.semester && (
                        <Badge variant="outline" className="text-[10px] shrink-0">
                          {item.semester}
                        </Badge>
                      )}
                    </CommandItem>
                  ))}
                </CommandGroup>
              )}

              {pyqResults.length > 0 && (
                <CommandGroup heading="Question Papers (PYQs)">
                  {pyqResults.map((item) => (
                    <CommandItem
                      key={`pyq-${item._id}`}
                      value={`pyq ${item.title} ${item.subject} ${item.semester} ${item.year || ''}`}
                      onSelect={() => handleSelectSuggestion(item)}
                      className="flex items-center justify-between gap-2"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <FileQuestion size={15} className="text-brass-foreground shrink-0" />
                        <div className="min-w-0">
                          <p className="text-xs font-medium text-foreground truncate">{item.title}</p>
                          <p className="text-[11px] text-textMuted truncate">
                            {item.subject}{item.year ? ` • ${item.year}` : ''}
                          </p>
                        </div>
                      </div>
                      {item.semester && (
                        <Badge variant="brass" className="text-[10px] shrink-0">
                          {item.semester}
                        </Badge>
                      )}
                    </CommandItem>
                  ))}
                </CommandGroup>
              )}

              <CommandSeparator />
              <CommandGroup>
                <CommandItem onSelect={() => commitSearch(inputValue)} className="justify-center text-xs font-semibold text-primaryText">
                  View all results for &quot;{inputValue.trim()}&quot;
                </CommandItem>
              </CommandGroup>
            </>
          )}
        </CommandList>
      </CommandDialog>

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
