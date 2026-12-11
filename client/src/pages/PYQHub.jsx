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
    { id: 'S6', title: 'Semester 6', status: 'locked' },
    { id: 'S7', title: 'Semester 7', status: 'locked' },
    { id: 'S8', title: 'Semester 8', status: 'locked' },
  ];

  return (
    <Layout>
      <header className="mb-10">
        <div className="flex items-center gap-2 text-sm text-textMuted mb-4">
          <span>Resources</span>
          <ArrowRight size={14} />
          <span>PYQ Hub</span>
          <ArrowRight size={14} />
          <span className="text-white font-medium">2024 Scheme</span>
        </div>
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 mb-3">
          <div>
            <h2 className="text-3xl md:text-4xl font-bold text-white mb-3">2024 Scheme PYQs</h2>
            <p className="text-textMuted max-w-2xl text-sm md:text-base">
              Access previous year question papers specifically curated for the 2024 academic scheme. Select your current semester to view available examination cycles.
            </p>
          </div>
          <button 
            onClick={() => isSignedIn ? setShowUploadModal(true) : openSignInPrompt({ reason: 'upload', afterSignIn: () => setShowUploadModal(true) })}
            className="flex items-center justify-center gap-2 bg-indigo-500 hover:bg-indigo-400 text-white px-4 py-2.5 rounded-xl text-sm font-semibold transition-colors shadow-lg shadow-indigo-500/20 shrink-0 self-start"
          >
            <Plus size={16} />
            Upload PYQ
          </button>
        </div>
      </header>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
        {semesters.map((s, index) => {
          const isActive = s.status === 'active';

          return (
            <div
              key={s.id}
              onClick={() => isActive && navigate(`/pyqs/${s.id}`)}
              className={`relative p-3 rounded-2xl border transition-all h-40 flex flex-col justify-between group
                ${isActive
                  ? 'bg-surface border-white/10 hover:border-white/20 hover:bg-[#252c3e] cursor-pointer'
                  : 'bg-[#151a28] border-white/5 opacity-70 cursor-not-allowed'
                }`}
            >
              <div className="flex justify-between items-start">
                <div className={`w-10 h-10 rounded-xl flex items-center justify-center font-bold text-lg
                  ${isActive ? 'bg-white/10 text-white' : 'bg-white/5 text-textMuted'}`}>
                  {index + 1}
                </div>

                <span className={`px-3 py-1 rounded-full text-xs font-bold tracking-wider
                  ${isActive
                    ? 'bg-green-500/10 text-green-400 border border-green-500/20'
                    : 'bg-white/5 text-textMuted border border-white/10'
                  }`}>
                  {isActive ? 'ACTIVE' : 'LOCKED'}
                </span>
              </div>

              <div>
                <h4 className={`text-xl font-bold mb-1 ${isActive ? 'text-white' : 'text-textMuted'}`}>
                  {s.title} PYQ
                </h4>
              </div>

              <div className="flex justify-between items-center mt-4">
                <span className={`text-sm font-semibold transition-colors
                  ${isActive ? 'text-primary group-hover:text-white' : 'text-textMuted'}`}>
                  {isActive ? 'View Years' : 'Not Available'}
                </span>

                {isActive ? (
                  <ArrowRight size={18} className="text-primary group-hover:text-white transition-colors" />
                ) : (
                  <Lock size={18} className="text-textMuted" />
                )}
              </div>
            </div>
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
