import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import Layout from '../components/Layout';
import PDFPreviewModal from '../components/PDFPreviewModal';
import { FileText, Eye, Loader2, ArrowRight, Pin } from 'lucide-react';
import { getResources, getResourcesPaginated } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import usePageMeta from '../hooks/usePageMeta';

export default function Dashboard() {
  usePageMeta({
    title: 'EduCrate — KTU B.Tech 2024 Scheme Notes, PYQs & Study Repository',
    description:
      'Access centralized KTU B.Tech 2024 Scheme lecture notes, previous year question papers (PYQs), and study materials organized across Semesters S1–S8.',
    path: '/',
  });
  const navigate = useNavigate();
  const { isSignedIn, openSignInPrompt } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const searchTerm = searchParams.get('q') || '';
  const showAll = searchParams.get('view') === 'all' || !!searchTerm;

  const [recentResources, setRecentResources] = useState([]);
  const [totalResourceCount, setTotalResourceCount] = useState(0);
  const [pinnedNotes, setPinnedNotes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [previewResource, setPreviewResource] = useState(null);

  const semesters = [
    { id: 'S1', title: 'Semester 1', desc: 'FOUNDATIONS', status: 'completed' },
    { id: 'S2', title: 'Semester 2', desc: 'ALGORITHMS', status: 'completed' },
    { id: 'S3', title: 'Semester 3', desc: 'SYSTEMS', status: 'completed' },
    { id: 'S4', title: 'Semester 4', desc: 'NETWORKS', status: 'completed' },
    { id: 'S5', title: 'Semester 5', desc: 'ADVANCED', status: 'completed' },
    { id: 'S6', title: 'Semester 6', desc: 'UPCOMING', status: 'upcoming' },
    { id: 'S7', title: 'Semester 7', desc: 'UPCOMING', status: 'upcoming' },
    { id: 'S8', title: 'Semester 8', desc: 'UPCOMING', status: 'upcoming' },
  ];

  const fetchDashboardData = useCallback(async () => {
    try {
      setLoading(true);
      const [recentsData, pinned] = await Promise.all([
        getResourcesPaginated({
          ...(showAll ? { limit: 100 } : { limit: 3 }),
          ...(searchTerm ? { search: searchTerm } : {}),
        }),
        getResources({ isPinned: 'true', limit: 4 }),
      ]);
      setRecentResources(recentsData.resources);
      setTotalResourceCount(recentsData.total);
      setPinnedNotes(Array.isArray(pinned) ? pinned : (pinned?.resources || []));
    } catch (error) {
      console.error('Failed to fetch dashboard data:', error);
    } finally {
      setLoading(false);
    }
  }, [searchTerm, showAll]);

  useEffect(() => {
    fetchDashboardData();
  }, [fetchDashboardData]);

  const handleSemesterClick = (s) => {
    navigate(`/semester/${s.id}`);
  };

  const handleViewAll = () => {
    const nextParams = new URLSearchParams(searchParams);
    nextParams.set('view', 'all');
    setSearchParams(nextParams);
  };

  const handleShowLess = () => {
    const nextParams = new URLSearchParams(searchParams);
    nextParams.delete('view');
    nextParams.delete('q');
    setSearchParams(nextParams);
  };

  const handlePreviewResource = (resource) => {
    if (!isSignedIn) {
      openSignInPrompt({ reason: 'preview' });
      return;
    }
    setPreviewResource(resource);
  };



  return (
    <Layout>
      <header className="mb-6 md:mb-10 flex flex-col md:flex-row justify-between items-start md:items-center gap-4 md:gap-6 pb-5 md:pb-6 border-b border-gray-800">
        <div className="space-y-2.5 md:space-y-3 max-w-2xl">
          {/* Pill Badge */}
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-blue-500/10 border border-blue-500/20 text-blue-400 text-xs font-semibold uppercase tracking-wider">
            <span className="w-2 h-2 rounded-full bg-blue-400 animate-pulse" />
            KTU 2024 Scheme
          </div>

          {/* Main Title */}
          <h1 className="text-2xl sm:text-4xl md:text-5xl font-extrabold text-white tracking-tight">
            Welcome to <span className="bg-gradient-to-r from-blue-400 to-indigo-400 bg-clip-text text-transparent">EduCrate</span> 📚
          </h1>

          {/* Subtitle / Description */}
          <p className="text-gray-400 text-sm sm:text-base md:text-lg leading-relaxed">
            Browse, upload, and share Computer Science resources freely — no account needed.
          </p>
        </div>

        {/* Right Side Stat Badge */}
        <div className="flex items-center gap-3 px-4 py-3 rounded-xl bg-gray-900/60 border border-gray-800 backdrop-blur-sm w-full sm:w-auto shrink-0">
          <div className="p-2.5 bg-blue-500/10 rounded-lg text-blue-400">
            <svg className="w-5 h-5 sm:w-6 sm:h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253" />
            </svg>
          </div>
          <div>
            <div className="text-lg sm:text-xl font-bold text-white">
              {totalResourceCount}
            </div>
            <div className="text-xs text-gray-400">
              Community Resource{totalResourceCount !== 1 ? 's' : ''}
            </div>
          </div>
        </div>
      </header>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 md:gap-8 mb-8 md:mb-12">

        <div className="col-span-1 lg:col-span-2">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between mb-4 md:mb-6 gap-1.5 sm:gap-2">
            <h3 className="text-xl sm:text-2xl font-semibold text-white">Select Semester</h3>
            <span className="text-[11px] sm:text-xs font-medium text-primary uppercase tracking-wider">Academic Year 2023-24</span>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            {semesters.map((s) => (
              <div
                key={s.id}
                onClick={() => handleSemesterClick(s)}
                className="relative p-3.5 sm:p-5 rounded-xl border transition-all h-28 sm:h-32 flex flex-col justify-between group bg-surface border-white/5 hover:border-white/20 hover:bg-[#252c3e] active:scale-[0.98] cursor-pointer"
              >
                <span className="text-xs sm:text-sm font-bold text-textMuted">
                  {s.id}
                </span>

                <div>
                  <h4 className="text-base sm:text-lg font-bold text-white">
                    {s.title}
                  </h4>
                  {s.desc && (
                    <p className="text-[10px] tracking-widest uppercase mt-0.5 sm:mt-1 text-textMuted truncate">
                      {s.desc}
                    </p>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="col-span-1">
          <div className="flex items-center justify-between mb-4 md:mb-6">
            <h3 className="text-xl sm:text-2xl font-semibold text-white">
              {searchTerm ? 'Search Results' : showAll ? 'All Resources' : 'Recents'}
            </h3>
            {showAll ? (
              <button type="button" onClick={handleShowLess} className="text-xs font-medium text-primary hover:text-white uppercase tracking-wider transition-colors">
                Show Less
              </button>
            ) : (
              <button type="button" onClick={handleViewAll} className="text-xs font-medium text-primary hover:text-white uppercase tracking-wider transition-colors">
                View All
              </button>
            )}
          </div>
          {searchTerm && (
            <p className="text-xs text-textMuted mb-3">
              Showing matches for <span className="text-white">&quot;{searchTerm}&quot;</span>
            </p>
          )}

          <div className="space-y-2.5 sm:space-y-3">
            {loading ? (
              <div className="flex items-center gap-2 text-textMuted text-sm"><Loader2 className="animate-spin" size={16} /> Loading...</div>
            ) : recentResources.length > 0 ? (
              recentResources.map((item, i) => (
                <div key={item._id || i} className="flex items-center gap-3 p-3 rounded-xl bg-surface border border-white/5 hover:border-white/20 transition-all group">
                  <div className={`w-9 h-9 rounded-lg flex items-center justify-center flex-shrink-0 ${i % 3 === 0 ? 'bg-red-400/10 text-red-400' : i % 3 === 1 ? 'bg-blue-400/10 text-blue-400' : 'bg-green-400/10 text-green-400'}`}>
                    <FileText size={18} />
                  </div>
                  <div className="flex-1 min-w-0 cursor-pointer" onClick={() => handlePreviewResource(item)}>
                    <h4 className="text-sm font-medium text-white truncate flex items-center gap-1.5">
                      {item.isPinned && <Pin size={13} className="text-amber-400 flex-shrink-0" />}
                      <span className="truncate">{item.title}</span>
                    </h4>
                    <p className="text-xs text-textMuted truncate">{item.subject} • {item.createdAt ? new Date(item.createdAt).toLocaleDateString() : 'Recently'}</p>
                  </div>
                  <div className="flex items-center gap-1 opacity-100 md:opacity-0 md:group-hover:opacity-100 transition-opacity shrink-0">
                    <button onClick={() => handlePreviewResource(item)} className="p-2 rounded-lg bg-indigo-500/10 text-indigo-400 hover:bg-indigo-500/20 transition-colors" title="Preview" aria-label={`Preview ${item.title}`}>
                      <Eye size={15} />
                    </button>
                  </div>
                </div>
              ))
            ) : (
              <p className="text-textMuted text-sm">{searchTerm ? 'No resources matched your search.' : 'No resources found.'}</p>
            )}
          </div>
        </div>

      </div>

      {/* Pinned Department Notes */}
      {pinnedNotes.length > 0 && !searchTerm && (
        <section className="mb-8 md:mb-12">
          <div className="flex items-center gap-3 mb-4">
            <div className="p-2 bg-amber-500/10 text-amber-400 rounded-lg shrink-0">
              <Pin size={18} />
            </div>
            <div className="min-w-0">
              <h2 className="text-lg sm:text-xl font-bold text-white">Department Pinned Notes</h2>
              <p className="text-xs text-textMuted">Official reference materials curated by faculty & admins</p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            {pinnedNotes.map((note) => (
              <div
                key={note._id}
                onClick={() => handlePreviewResource(note)}
                className="group relative p-4 rounded-xl bg-surface border border-white/8 hover:border-amber-500/40 hover:bg-[#1f2638] transition-all cursor-pointer flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-start justify-between gap-2 mb-2.5">
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-500/15 text-amber-400 border border-amber-500/25 inline-flex items-center gap-1 shrink-0">
                      <Pin size={10} /> {note.semester}
                    </span>
                    <span className="text-[11px] text-textMuted truncate max-w-[140px]">{note.subject}</span>
                  </div>

                  <h4 className="text-sm font-semibold text-white group-hover:text-amber-300 transition-colors line-clamp-2">
                    {note.title}
                  </h4>
                  {note.description && (
                    <p className="text-xs text-textMuted line-clamp-1 mt-1">{note.description}</p>
                  )}
                </div>

                <div className="flex items-center justify-between pt-3 mt-3 border-t border-white/5 text-xs text-textMuted">
                  <span>{note.fileSize || 'PDF'}</span>
                  <span className="text-amber-400 flex items-center gap-1 text-[11px] font-medium group-hover:underline">
                    <Eye size={13} /> View
                  </span>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {previewResource && (
        <PDFPreviewModal
          resource={previewResource}
          onClose={() => setPreviewResource(null)}
        />
      )}

      {/* 2024 Scheme PYQ Promotion Section */}
      <section className="mt-8 md:mt-12 mb-6 md:mb-8">
        <div className="mb-4">
          <h2 className="text-xl sm:text-2xl font-bold text-white mb-1">2024 scheme Computer Science PYQs</h2>
          <p className="text-xs sm:text-sm text-textMuted">Access previous year questions for the latest academic scheme</p>
        </div>

        <div
          onClick={() => navigate('/pyqs')}
          className="group relative p-5 sm:p-6 md:p-8 rounded-2xl overflow-hidden cursor-pointer bg-gradient-to-r from-[#1c2235] to-[#151a28] border border-white/10 hover:border-indigo-500/50 transition-all flex flex-col sm:flex-row items-center gap-4 sm:gap-6"
        >
          {/* Subtle background glow */}
          <div className="absolute -inset-full bg-gradient-to-r from-transparent via-indigo-500/10 to-transparent group-hover:animate-[shimmer_2s_infinite] pointer-events-none" />

          <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl bg-indigo-500 flex items-center justify-center flex-shrink-0 shadow-[0_0_20px_rgba(99,102,241,0.4)]">
            <span className="text-white text-2xl">📄</span>
          </div>

          <div className="flex-1 text-center sm:text-left z-10">
            <h3 className="text-lg sm:text-xl font-bold text-white mb-1">Explore 2024 Scheme Repository</h3>
            <p className="text-textMuted text-xs sm:text-sm">Browse curated previous year questions, solutions, and study guides for all semesters.</p>
          </div>

          <div className="flex items-center gap-2 text-white font-semibold text-xs sm:text-sm tracking-wider uppercase z-10">
            VIEW PYQS <ArrowRight size={16} className="group-hover:translate-x-1 transition-transform" />
          </div>
        </div>
      </section>

      {/* Footer / Copyright */}
      <footer className="mt-16 mb-8 text-center text-xs text-textMuted">
        &copy; 2024 EduCrate Resources. Designed for excellence in Computer Science education.
      </footer>
    </Layout>
  );
}
