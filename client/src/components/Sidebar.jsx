import React, { useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { LayoutDashboard, BookOpen, Info, X, MessageSquarePlus, FileText } from 'lucide-react';
import FeedbackModal from './FeedbackModal';

export default function Sidebar({ isOpen, setIsOpen }) {
  const navigate = useNavigate();
  const location = useLocation();
  const isHome = location.pathname === '/';
  const isPYQs = location.pathname.startsWith('/pyqs');
  const isAbout = location.pathname === '/about';
  const [feedbackOpen, setFeedbackOpen] = useState(false);

  const handleNav = (path) => {
    navigate(path);
    setIsOpen(false); // Close sidebar on mobile after navigation
  };

  return (
    <>
      <aside className={`w-64 bg-canvas h-screen border-r border-white/8 flex flex-col fixed top-0 left-0 bottom-0 z-40 transition-transform duration-200 ease-out ${isOpen ? 'translate-x-0' : '-translate-x-full'} md:translate-x-0`}>
        <div className="p-6 border-b border-white/8 flex items-center justify-between">
          <button
            type="button"
            onClick={() => handleNav('/')}
            className="flex items-center gap-3 cursor-pointer group text-left"
            title="Go to Home"
          >
            <img
              src="/logo.png"
              alt="EduCrate logo"
              className="w-10 h-10 rounded-lg object-contain flex-shrink-0 transition-transform group-hover:scale-105"
            />
            <div>
              <h3 className="text-sm font-bold text-white group-hover:text-primary transition-colors">EduCrate</h3>
              <p className="text-xs text-textMuted">KTU 2024 Scheme</p>
            </div>
          </button>
          <button
            type="button"
            className="md:hidden p-1.5 rounded-lg text-textMuted hover:text-white hover:bg-white/5"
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
              ? 'bg-surfaceElevated text-white border-l-2 border-primary'
              : 'text-textMuted hover:bg-white/5 hover:text-white'
              }`}
          >
            <LayoutDashboard size={18} className={isHome ? 'text-primary' : ''} />
            Dashboard
          </button>

          <button
            type="button"
            className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors ${location.pathname.startsWith('/library')
              ? 'bg-surfaceElevated text-white border-l-2 border-primary'
              : 'text-textMuted hover:bg-white/5 hover:text-white'
              }`}
            onClick={() => handleNav('/library')}
          >
            <BookOpen size={18} className={location.pathname.startsWith('/library') ? 'text-primary' : ''} />
            Library
          </button>

          <button
            type="button"
            onClick={() => handleNav('/pyqs')}
            className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors ${isPYQs
              ? 'bg-surfaceElevated text-white border-l-2 border-primary'
              : 'text-textMuted hover:bg-white/5 hover:text-white'
              }`}
          >
            <FileText size={18} className={isPYQs ? 'text-primary' : ''} />
            PYQ Hub
          </button>

          <button
            type="button"
            onClick={() => handleNav('/about')}
            className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors ${isAbout
              ? 'bg-surfaceElevated text-white border-l-2 border-primary'
              : 'text-textMuted hover:bg-white/5 hover:text-white'
              }`}
          >
            <Info size={18} className={isAbout ? 'text-primary' : ''} />
            About
          </button>
        </nav>

        {/* Support & Feedback */}
        <div className="px-3 pb-4">
          <button
            type="button"
            onClick={() => { setIsOpen(false); setFeedbackOpen(true); }}
            className="w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg bg-surface border border-white/8 text-gray-200 hover:bg-surfaceElevated hover:border-white/15 transition-colors text-sm font-medium"
          >
            <MessageSquarePlus size={18} className="text-primary" />
            Support & Feedback
          </button>
        </div>

        <div className="p-6 border-t border-white/5">
          <p className="text-xs text-textMuted text-center leading-relaxed">
            Open-access CS resource hub.<br />Upload freely. Learn together.
          </p>
        </div>
      </aside>

      <FeedbackModal isOpen={feedbackOpen} onClose={() => setFeedbackOpen(false)} />
    </>
  );
}
