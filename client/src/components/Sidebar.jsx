import React, { lazy, Suspense, useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import {
  LayoutDashboard,
  BookOpen,
  Info,
  MessageSquarePlus,
  FileText,
  ScrollText,
  LogIn,
  ShieldCheck,
  Files,
  Upload,
  PlusCircle,
  FileUp,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import Avatar from './Avatar';
import FeedbackModal from './FeedbackModal';
import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet';

const PYQUploadModal = lazy(() => import('./PYQUploadModal'));
const SemesterUploadModal = lazy(() => import('./SemesterUploadModal'));

function SidebarContent({
  onNav,
  onNotesNav,
  onOpenUpload,
  onOpenFeedback,
  isHome,
  isLibrary,
  isNotes,
  isPYQs,
  isSyllabus,
  isAbout,
  isContributions,
  isSignedIn,
  isAdmin,
  accountName,
  accountEmail,
  accountPhoto,
  useAvatarPhoto,
  onSignIn,
}) {
  const navItemClass = (active) =>
    `w-full flex items-center gap-3 px-3 py-2 rounded-md text-sm transition-colors ${
      active
        ? 'bg-secondary text-secondary-foreground font-semibold'
        : 'text-textMuted font-medium hover:bg-accent hover:text-foreground'
    }`;

  return (
    <div className="flex h-full flex-col bg-canvas">
      {/* Brand Header */}
      <div className="h-14 px-4 border-b border-border flex items-center shrink-0">
        <button
          type="button"
          onClick={() => onNav('/')}
          className="flex items-center gap-2.5 group text-left rounded-md focus-visible:ring-offset-canvas"
          title="Go to Home"
        >
          <img
            src="/logo-80.webp"
            alt="EduCrate logo"
            width="32"
            height="32"
            decoding="async"
            className="w-8 h-8 rounded-md object-contain flex-shrink-0"
          />
          <div className="leading-tight">
            <span className="block text-sm font-bold text-foreground tracking-tight group-hover:text-primaryText transition-colors">
              EduCrate
            </span>
            <span className="block text-[11px] text-textMuted">KTU 2024 Scheme</span>
          </div>
        </button>
      </div>

      {/* Navigation */}
      <nav className="flex-1 px-3 py-4 space-y-5 overflow-y-auto" aria-label="Main navigation">
        <div className="space-y-1">
          <p className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-wider text-textMuted/80">
            Browse
          </p>
          <button type="button" onClick={() => onNav('/')} className={navItemClass(isHome)}>
            <LayoutDashboard size={17} className={isHome ? 'text-primaryText' : ''} />
            Dashboard
          </button>
          <button type="button" onClick={onNotesNav} className={navItemClass(isNotes)}>
            <Files size={17} className={isNotes ? 'text-primaryText' : ''} />
            Notes
          </button>
          <button type="button" onClick={() => onNav('/pyqs')} className={navItemClass(isPYQs)}>
            <FileText size={17} className={isPYQs ? 'text-primaryText' : ''} />
            PYQ Hub
          </button>
          <button type="button" onClick={() => onNav('/syllabus')} className={navItemClass(isSyllabus)}>
            <ScrollText size={17} className={isSyllabus ? 'text-primaryText' : ''} />
            Syllabus
          </button>
        </div>

        <Separator />

        <div className="space-y-1">
          <p className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-wider text-textMuted/80">
            Workspace
          </p>
          <button type="button" onClick={() => onNav('/library')} className={navItemClass(isLibrary)}>
            <BookOpen size={17} className={isLibrary ? 'text-primaryText' : ''} />
            My Library
          </button>
          <button
            type="button"
            onClick={() => onNav('/account?tab=contributions')}
            className={navItemClass(isContributions)}
          >
            <Upload size={17} className={isContributions ? 'text-primaryText' : ''} />
            My Contributions
          </button>
          <button type="button" onClick={() => onNav('/about')} className={navItemClass(isAbout)}>
            <Info size={17} className={isAbout ? 'text-primaryText' : ''} />
            About &amp; FAQ
          </button>
        </div>
      </nav>

      {/* Quick Actions */}
      <div className="px-3 pb-3 space-y-1.5">
        <p className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-wider text-textMuted/80">
          Contribute
        </p>
        <Button
          type="button"
          variant="secondary"
          className="w-full justify-start gap-2.5 h-9 px-3 text-xs font-semibold"
          onClick={() => onOpenUpload('notes')}
        >
          <FileUp size={15} />
          Upload Notes
        </Button>
        <Button
          type="button"
          variant="brass"
          className="w-full justify-start gap-2.5 h-9 px-3 text-xs font-semibold"
          onClick={() => onOpenUpload('pyq')}
        >
          <PlusCircle size={15} />
          Upload PYQ
        </Button>
        <Button
          type="button"
          variant="outline"
          className="w-full justify-start gap-2.5 h-9 px-3 text-xs font-medium"
          onClick={onOpenFeedback}
        >
          <MessageSquarePlus size={15} className="text-primaryText" />
          Support &amp; Feedback
        </Button>
      </div>

      {/* Account Footer */}
      <div className="p-3 border-t border-border">
        {isSignedIn ? (
          <button
            type="button"
            onClick={() => onNav('/account')}
            className="w-full flex items-center gap-2.5 p-2 rounded-lg bg-card border border-border hover:bg-accent transition-colors text-left"
          >
            <Avatar
              src={accountPhoto}
              name={accountName}
              email={accountEmail}
              usePhoto={useAvatarPhoto}
              size="sm"
            />
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold text-foreground truncate flex items-center gap-1">
                <span className="truncate">{accountName}</span>
                {isAdmin && <ShieldCheck size={12} className="text-primaryText shrink-0" />}
              </p>
              <p className="text-[11px] text-textMuted truncate">{accountEmail || 'Manage Account'}</p>
            </div>
          </button>
        ) : (
          <Button
            type="button"
            className="w-full justify-center gap-2 h-9 text-xs font-semibold"
            onClick={onSignIn}
          >
            <LogIn size={14} />
            Sign in to EduCrate
          </Button>
        )}
      </div>
    </div>
  );
}

export default function Sidebar({ isOpen, setIsOpen }) {
  const navigate = useNavigate();
  const location = useLocation();
  const isHome = location.pathname === '/' && location.hash !== '#semesters';
  const isLibrary = location.pathname.startsWith('/library');
  const isNotes = location.pathname.startsWith('/semester') || (location.pathname === '/' && location.hash === '#semesters');
  const isPYQs = location.pathname.startsWith('/pyqs');
  const isSyllabus = location.pathname.startsWith('/syllabus');
  const isAbout = location.pathname === '/about';
  const isContributions =
    location.pathname === '/account' &&
    new URLSearchParams(location.search).get('tab') === 'contributions';
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [pyqUploadOpen, setPyqUploadOpen] = useState(false);
  const [notesUploadOpen, setNotesUploadOpen] = useState(false);
  const { isSignedIn, isAdmin, firebaseUser, studentData, user, openSignInPrompt } = useAuth();

  const accountName =
    studentData?.displayName ||
    firebaseUser?.displayName ||
    user?.email?.split('@')[0] ||
    'Account';
  const accountEmail = studentData?.email || firebaseUser?.email || user?.email || '';
  const accountPhoto = studentData?.photoURL || firebaseUser?.photoURL || '';
  const useAvatarPhoto = studentData?.useAvatarPhoto !== false;

  const handleNav = (path) => {
    navigate(path);
    setIsOpen(false);
  };

  const handleNotesNav = () => {
    setIsOpen(false);
    if (location.pathname === '/') {
      document.getElementById('semesters')?.scrollIntoView({ behavior: 'smooth' });
      return;
    }
    navigate('/#semesters');
  };

  const handleOpenUpload = (kind) => {
    const openModal = kind === 'notes' ? setNotesUploadOpen : setPyqUploadOpen;
    setIsOpen(false);
    if (!isSignedIn) {
      openSignInPrompt({
        reason: 'upload',
        afterSignIn: () => openModal(true),
      });
      return;
    }
    openModal(true);
  };

  const sharedProps = {
    onNav: handleNav,
    onNotesNav: handleNotesNav,
    onOpenUpload: handleOpenUpload,
    onOpenFeedback: () => {
      setIsOpen(false);
      setFeedbackOpen(true);
    },
    isHome,
    isLibrary,
    isNotes,
    isPYQs,
    isSyllabus,
    isAbout,
    isContributions,
    isSignedIn,
    isAdmin,
    accountName,
    accountEmail,
    accountPhoto,
    useAvatarPhoto,
    onSignIn: () => {
      setIsOpen(false);
      openSignInPrompt({ reason: 'welcome' });
    },
  };

  return (
    <>
      {/* Desktop Fixed Sidebar */}
      <aside className="hidden md:flex md:w-60 md:flex-col md:fixed md:inset-y-0 md:left-0 z-30 border-r border-border bg-canvas">
        <SidebarContent {...sharedProps} />
      </aside>

      {/* Mobile Sheet Drawer */}
      <Sheet open={isOpen} onOpenChange={setIsOpen}>
        <SheetContent side="left" className="w-64 p-0 bg-canvas border-r border-border">
          <SheetTitle className="sr-only">Navigation Menu</SheetTitle>
          <SidebarContent {...sharedProps} />
        </SheetContent>
      </Sheet>

      <FeedbackModal isOpen={feedbackOpen} onClose={() => setFeedbackOpen(false)} />
      {notesUploadOpen && (
        <Suspense fallback={null}>
          <SemesterUploadModal
            isOpen={notesUploadOpen}
            semester={studentData?.currentSemester || 'S1'}
            uploadType="notes"
            allowSemesterSelect={true}
            isAdmin={isAdmin}
            onClose={() => setNotesUploadOpen(false)}
          />
        </Suspense>
      )}
      {pyqUploadOpen && (
        <Suspense fallback={null}>
          <PYQUploadModal onClose={() => setPyqUploadOpen(false)} />
        </Suspense>
      )}
    </>
  );
}
