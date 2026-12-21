import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import Layout from '../components/Layout';
import { ArrowRight, Lock, Plus } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import PYQUploadModal from '../components/PYQUploadModal';
import usePageMeta from '../hooks/usePageMeta';

export default function PYQHub() {
  usePageMeta({
    title: 'KTU B.Tech 2024 Scheme PYQ Hub — Previous Year Question Papers | EduCrate',
    description:
      'Browse and download KTU B.Tech 2024 Scheme Previous Year Question Papers (PYQs) organized by semester (S1–S8), exam year, and subject.',
    path: '/pyqs',
  });
  const navigate = useNavigate();
  const { isSignedIn, openSignInPrompt } = useAuth();
  const [showUploadModal, setShowUploadModal] = useState(false);

  const semesters = [
    { id: 'S1', title: 'Semester 1', status: 'active' },
    { id: 'S2', title: 'Semester 2', status: 'active' },
    { id: 'S3', title: 'Semester 3', status: 'active' },
    { id: 'S4', title: 'Semester 4', status: 'active' },
    { id: 'S5', title: 'Semester 5', status: 'active' },
    { id: 'S6', title: 'Semester 6', status: 'active' },
    { id: 'S7', title: 'Semester 7', status: 'active' },
    { id: 'S8', title: 'Semester 8', status: 'active' },
  ];

  return (
    <Layout>
      <header className="mb-10">
        <div className="flex items-center gap-2 text-sm text-textMuted mb-4">
          <span>Resources</span>
          <ArrowRight size={14} />
          <span>PYQ Hub</span>
          <ArrowRight size={14} />
          <span className="text-foreground font-medium">2024 Scheme</span>
        </div>
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 mb-3">
          <div>
            <h2 className="text-3xl md:text-4xl font-bold text-foreground mb-3">2024 Scheme PYQs</h2>
            <p className="text-textMuted max-w-2xl text-sm md:text-base">
              Access previous year question papers specifically curated for the 2024 academic scheme. Select your current semester to view available examination cycles.
            </p>
          </div>
          <button
            type="button"
            onClick={() => isSignedIn ? setShowUploadModal(true) : openSignInPrompt({ reason: 'upload', afterSignIn: () => setShowUploadModal(true) })}
            className="flex items-center justify-center gap-2 bg-primary hover:bg-primaryHover text-white px-4 py-2.5 rounded-xl text-sm font-semibold transition-colors shrink-0 self-start shadow-sm"
          >
            <Plus size={16} />
            Upload PYQ
          </button>
        </div>
      </header>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        {semesters.map((s) => {
          const isActive = s.status === 'active';

          return (
            <button
              key={s.id}
              type="button"
              disabled={!isActive}
              onClick={() => isActive && navigate(`/pyqs/${s.id}`)}
              className={`text-left relative p-3.5 sm:p-4 rounded-xl border transition-all h-28 sm:h-32 flex flex-col justify-between group
                ${isActive
                  ? 'bg-surface border-border shadow-card hover:bg-surfaceElevated hover:border-primary/40 hover:shadow-card-hover active:scale-[0.99] cursor-pointer'
                  : 'bg-canvas border-border opacity-60 cursor-not-allowed'
                }`}
            >
              <div className="flex items-center justify-between w-full">
                <span className="text-xs font-semibold px-2 py-0.5 rounded bg-canvas border border-border text-textSecondary tabular-nums">
                  {s.id}
                </span>

                <div className="flex items-center gap-1.5">
                  {!isActive && (
                    <Lock size={13} className="text-textMuted" aria-label="Locked" />
                  )}
                  <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-amber-500/12 text-amber-700 dark:text-amber-300">
                    PYQs
                  </span>
                </div>
              </div>

              <div>
                <h3 className={`text-base font-semibold ${isActive ? 'text-foreground' : 'text-textMuted'}`}>
                  {s.title}
                </h3>
                <p className={`text-xs mt-0.5 flex items-center gap-1 ${isActive ? 'text-textMuted group-hover:text-primaryText transition-colors' : 'text-textMuted'}`}>
                  {isActive ? 'View Years' : 'Not Available'}
                </p>
              </div>
            </button>
          );
        })}
      </div>

      {showUploadModal && (
        <PYQUploadModal
          onClose={() => setShowUploadModal(false)}
        />
      )}
    </Layout>
  );
}
