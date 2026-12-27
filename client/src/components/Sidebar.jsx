import React, { lazy, Suspense, useEffect, useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { LayoutDashboard, BookOpen, Info, X, MessageSquarePlus, FileText, ScrollText, LogIn, ShieldCheck, Files, User, Upload, PlusCircle, FileUp } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import Avatar from './Avatar';
import FeedbackModal from './FeedbackModal';

const PYQUploadModal = lazy(() => import('./PYQUploadModal'));
const SemesterUploadModal = lazy(() => import('./SemesterUploadModal'));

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
  const isAccount = location.pathname.startsWith('/account') && !isContributions;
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

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setIsOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, setIsOpen]);

  const handleNav = (path) => {
    navigate(path);
    setIsOpen(false); // Close sidebar on mobile after navigation
  };

  const handleNotesNav = () => {
    setIsOpen(false);
    if (location.pathname === '/') {
      document.getElementById('semesters')?.scrollIntoView({ behavior: 'smooth' });
      return;
    }
    navigate('/#semesters');
  };

  const handleOpenUpload = (openModal) => {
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

  return (
    <>
      <aside className={`w-64 bg-canvas h-screen supports-[height:100dvh]:h-[100dvh] border-r border-border flex flex-col fixed top-0 left-0 bottom-0 z-40 transition-transform duration-200 ease-out ${isOpen ? 'translate-x-0' : '-translate-x-full'} md:translate-x-0`}>
        <div className="p-6 border-b border-border flex items-center justify-between">
          <button
            type="button"
            onClick={() => handleNav('/')}
            className="flex items-center gap-3 cursor-pointer group text-left"
            title="Go to Home"
          >
            <img
              src="/logo-80.webp"
              alt="EduCrate logo"
              width="40"
              height="40"
              decoding="async"
              className="w-10 h-10 rounded-lg object-contain flex-shrink-0 transition-transform group-hover:scale-105"
            />
            <div>
              <h3 className="text-sm font-bold text-foreground group-hover:text-primaryText transition-colors">EduCrate</h3>
              <p className="text-xs text-textMuted">KTU 2024 Scheme</p>
            </div>
          </button>
          <button
            type="button"
            className="md:hidden p-1.5 rounded-lg text-textMuted hover:text-foreground hover:bg-surfaceElevated"
            onClick={() => setIsOpen(false)}
            aria-label="Close navigation menu"
          >
            <X size={20} />
          </button>
        </div>

        <nav className="flex-1 py-5 px-3 space-y-1.5 overflow-y-auto" aria-label="Main navigation">
          <button
            type="button"
            onClick={() => handleNav('/')}
            className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors ${isHome
              ? 'bg-primary/10 text-primaryText border-l-2 border-primary font-semibold'
              : 'text-textMuted hover:bg-surfaceElevated hover:text-foreground'
              }`}
          >
            <LayoutDashboard size={18} className={isHome ? 'text-primaryText' : ''} />
            Dashboard
          </button>

          <button
            type="button"
            className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors ${isLibrary
              ? 'bg-primary/10 text-primaryText border-l-2 border-primary font-semibold'
              : 'text-textMuted hover:bg-surfaceElevated hover:text-foreground'
              }`}
            onClick={() => handleNav('/library')}
          >
            <BookOpen size={18} className={isLibrary ? 'text-primaryText' : ''} />
            Library
          </button>

          <button
            type="button"
            onClick={handleNotesNav}
            className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors ${isNotes
              ? 'bg-primary/10 text-primaryText border-l-2 border-primary font-semibold'
              : 'text-textMuted hover:bg-surfaceElevated hover:text-foreground'
              }`}
          >
            <Files size={18} className={isNotes ? 'text-primaryText' : ''} />
            Notes
          </button>

          <button
            type="button"
            onClick={() => handleNav('/pyqs')}
            className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors ${isPYQs
              ? 'bg-primary/10 text-primaryText border-l-2 border-primary font-semibold'
              : 'text-textMuted hover:bg-surfaceElevated hover:text-foreground'
              }`}
          >
            <FileText size={18} className={isPYQs ? 'text-primaryText' : ''} />
            PYQ
          </button>

          <button
            type="button"
            onClick={() => handleNav('/syllabus')}
            className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors ${isSyllabus
              ? 'bg-primary/10 text-primaryText border-l-2 border-primary font-semibold'
              : 'text-textMuted hover:bg-surfaceElevated hover:text-foreground'
              }`}
          >
            <ScrollText size={18} className={isSyllabus ? 'text-primaryText' : ''} />
            Syllabus
          </button>

          <button
            type="button"
            onClick={() => handleNav('/about')}
            className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors ${isAbout
              ? 'bg-primary/10 text-primaryText border-l-2 border-primary font-semibold'
              : 'text-textMuted hover:bg-surfaceElevated hover:text-foreground'
              }`}
          >
            <Info size={18} className={isAbout ? 'text-primaryText' : ''} />
            About
          </button>

          <button
            type="button"
            onClick={() => handleNav('/account?tab=contributions')}
            className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors ${isContributions
              ? 'bg-primary/10 text-primaryText border-l-2 border-primary font-semibold'
              : 'text-textMuted hover:bg-surfaceElevated hover:text-foreground'
              }`}
          >
            <Upload size={18} className={isContributions ? 'text-primaryText' : ''} />
            My Contributions
          </button>

          <button
            type="button"
            onClick={() => handleNav('/account')}
            className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors ${isAccount
              ? 'bg-primary/10 text-primaryText border-l-2 border-primary font-semibold'
              : 'text-textMuted hover:bg-surfaceElevated hover:text-foreground'
              }`}
          >
            <User size={18} className={isAccount ? 'text-primaryText' : ''} />
            Account
          </button>
        </nav>

        {/* Quick Actions: Upload Notes, Upload PYQ, Support & Feedback */}
        <div className="px-3 pb-4 space-y-2">
          <button
            type="button"
            onClick={() => handleOpenUpload(setNotesUploadOpen)}
            className="w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg bg-primary/10 border border-primary/20 text-primaryText hover:bg-primary/15 transition-colors text-sm font-semibold"
          >
            <FileUp size={18} />
            Upload Notes
          </button>
          <button
            type="button"
            onClick={() => handleOpenUpload(setPyqUploadOpen)}
            className="w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg bg-primary/10 border border-primary/20 text-primaryText hover:bg-primary/15 transition-colors text-sm font-semibold"
          >
            <PlusCircle size={18} />
            Upload PYQ
          </button>
          <button
            type="button"
            onClick={() => { setIsOpen(false); setFeedbackOpen(true); }}
            className="w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg bg-surface border border-border text-foreground hover:bg-surfaceElevated hover:border-borderStrong transition-colors text-sm font-medium shadow-card"
          >
            <MessageSquarePlus size={18} className="text-primaryText" />
            Support & Feedback
          </button>
        </div>

        <div className="p-4 border-t border-border">
          {isSignedIn ? (
            <button
              type="button"
              onClick={() => handleNav('/account')}
              className="w-full flex items-center gap-3 p-2.5 rounded-xl bg-surface border border-border hover:bg-surfaceElevated hover:border-borderStrong transition-colors text-left"
            >
              <Avatar
                src={accountPhoto}
                name={accountName}
                email={accountEmail}
                usePhoto={useAvatarPhoto}
                size="md"
              />
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold text-foreground truncate flex items-center gap-1.5">
                  <span className="truncate">{accountName}</span>
                  {isAdmin && <ShieldCheck size={12} className="text-primaryText shrink-0" />}
                </p>
                <p className="text-[11px] text-textMuted truncate">{accountEmail || 'Manage Account'}</p>
              </div>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                setIsOpen(false);
                openSignInPrompt({ reason: 'welcome' });
              }}
              className="w-full flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-xl bg-primary hover:bg-primaryHover text-white text-xs font-semibold transition-colors shadow-sm"
            >
              <LogIn size={15} />
              Sign in to EduCrate
            </button>
          )}
        </div>
      </aside>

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
