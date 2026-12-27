import React, { useState, useEffect, useCallback, useMemo, useDeferredValue } from 'react';
import { Navigate, useNavigate, useParams } from 'react-router-dom';
import Layout from '../components/Layout';
import NotFound from './NotFound';
import { ArrowRight, Loader2, FileText, Plus, Eye, X, Pin, Bookmark } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import PYQViewerModal from '../components/PYQViewerModal';
import PYQUploadModal from '../components/PYQUploadModal';
import { getAllPYQs, getMyPYQBookmarks, togglePYQBookmark } from '../lib/api';
import { VALID_SEMESTERS } from '../lib/semesterData';
import usePageMeta from '../hooks/usePageMeta';
import Fuse from 'fuse.js';

export default function PYQSubjects() {
  const { semId, year } = useParams();
  const normalizedSemId = typeof semId === 'string' ? semId.toUpperCase() : '';
  const isValidSem = VALID_SEMESTERS.includes(normalizedSemId);
  const parsedYear = /^\d+$/.test(String(year || '')) ? Number.parseInt(year, 10) : NaN;
  const isValidYear = Number.isInteger(parsedYear) && parsedYear >= 2000 && parsedYear <= 2100;
  const navigate = useNavigate();
  const { isSignedIn, firebaseUser, openSignInPrompt } = useAuth();

  const breadcrumbSchema = useMemo(
    () => ({
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'PYQ Hub', item: 'https://educrate.live/pyqs' },
        { '@type': 'ListItem', position: 2, name: semId, item: `https://educrate.live/pyqs/${semId}` },
        { '@type': 'ListItem', position: 3, name: String(year), item: `https://educrate.live/pyqs/${semId}/${year}` },
      ],
    }),
    [semId, year]
  );

  usePageMeta({
    title: `KTU ${semId} (${year}) Question Papers (PYQs) | EduCrate`,
    description: `View and download KTU B.Tech 2024 Scheme ${semId} ${year} previous year question papers by subject on EduCrate.`,
    path: `/pyqs/${semId}/${year}`,
    schema: breadcrumbSchema,
  });
  const [showUploadModal, setShowUploadModal] = useState(false);
  
  const [pyqs, setPyqs] = useState([]);
  const [savedPyqIds, setSavedPyqIds] = useState(new Set());
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('All Subjects');
  const [searchQuery, setSearchQuery] = useState('');
  const [previewPYQ, setPreviewPYQ] = useState(null);

  const fetchPYQs = useCallback(async () => {
    if (!isValidSem || !isValidYear) {
      setLoading(false);
      return;
    }
    try {
      setLoading(true);
      const data = await getAllPYQs({ semester: normalizedSemId, year: parsedYear });
      setPyqs(Array.isArray(data) ? data : (data?.pyqs || []));
    } catch {
      setPyqs([]);
    } finally {
      setLoading(false);
    }
  }, [normalizedSemId, parsedYear, isValidSem, isValidYear]);

  useEffect(() => {
    fetchPYQs();
  }, [fetchPYQs]);

  useEffect(() => {
    if (!isSignedIn || !firebaseUser) {
      setSavedPyqIds(new Set());
      return;
    }
    let active = true;
    getMyPYQBookmarks()
      .then((list) => {
        if (!active) return;
        setSavedPyqIds(new Set((Array.isArray(list) ? list : []).map((p) => p._id)));
      })
      .catch(() => {});
    return () => { active = false; };
  }, [isSignedIn, firebaseUser]);

  const handleTogglePYQBookmark = useCallback(async (pyq) => {
    if (!isSignedIn) {
      openSignInPrompt({ reason: 'bookmark' });
      return;
    }
    const wasBookmarked = savedPyqIds.has(pyq._id);
    setSavedPyqIds((prev) => {
      const next = new Set(prev);
      if (wasBookmarked) next.delete(pyq._id);
      else next.add(pyq._id);
      return next;
    });
    try {
      const res = await togglePYQBookmark(pyq._id);
      setSavedPyqIds((prev) => {
        const next = new Set(prev);
        if (res.isBookmarked) next.add(pyq._id);
        else next.delete(pyq._id);
        return next;
      });
    } catch {
      setSavedPyqIds((prev) => {
        const next = new Set(prev);
        if (wasBookmarked) next.add(pyq._id);
        else next.delete(pyq._id);
        return next;
      });
    }
  }, [isSignedIn, openSignInPrompt, savedPyqIds]);

  const categories = useMemo(
    () => ['All Subjects', ...new Set(pyqs.map((p) => p.subject).filter(Boolean))],
    [pyqs]
  );

  const deferredSearch = useDeferredValue(searchQuery);

  const categoryFilteredPYQs = useMemo(
    () => (filter === 'All Subjects' ? pyqs : pyqs.filter(p => p.subject === filter)),
    [pyqs, filter]
  );

  const fuse = useMemo(
    () => new Fuse(categoryFilteredPYQs, { keys: ['title', 'subject'], threshold: 0.4 }),
    [categoryFilteredPYQs]
  );

  const filteredPYQs = useMemo(() => {
    const q = deferredSearch.trim();
    if (!q) return categoryFilteredPYQs;
    return fuse.search(q).map(result => result.item);
  }, [categoryFilteredPYQs, deferredSearch, fuse]);

  const handleView = (pyq) => {
    if (!isSignedIn) {
      openSignInPrompt({ reason: 'view', afterSignIn: () => setPreviewPYQ(pyq) });
      return;
    }
    setPreviewPYQ(pyq);
  };

  if (isValidSem && semId !== normalizedSemId) {
    return <Navigate to={`/pyqs/${normalizedSemId}/${year}`} replace />;
  }

  if (!isValidSem || !isValidYear) {
    return <NotFound />;
  }

  return (
    <Layout>
      <header className="mb-8">
        <div className="flex items-center gap-2 text-sm text-textMuted mb-4">
          <button type="button" className="hover:text-foreground transition-colors" onClick={() => navigate('/pyqs')}>RESOURCES</button>
          <ArrowRight size={12} />
          <button type="button" className="hover:text-foreground transition-colors" onClick={() => navigate(`/pyqs/${semId}`)}>QUESTION PAPERS</button>
          <ArrowRight size={12} />
          <span className="text-foreground font-medium tracking-wider">{year} SERIES</span>
        </div>
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 mb-6">
          <div>
            <h2 className="text-3xl md:text-4xl font-bold text-foreground mb-3">University PYQs: {year}</h2>
            <p className="text-textMuted max-w-2xl text-sm md:text-base">
              High-quality PDF scans of previous year question papers. Curated for the CS department with full marking schemes and verified answer keys.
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

        {/* Search Input */}
        <div className="w-full max-w-md relative mb-8">
          <input
            type="text"
            placeholder="Search for a subject..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-4 pr-10 py-3 rounded-xl bg-surface border border-border text-base sm:text-sm text-foreground placeholder:text-textMuted focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/20 transition-all"
          />
          {searchQuery && (
            <button 
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="Clear search"
              className="absolute right-3 top-1/2 -translate-y-1/2 text-textMuted hover:text-foreground"
            >
              <X size={18} />
            </button>
          )}
        </div>
      </header>

      {/* Categories Tab */}
      <div className="flex flex-wrap items-center gap-2 mb-8">
        {categories.map(cat => (
          <button
            key={cat}
            type="button"
            onClick={() => setFilter(cat)}
            className={`px-4 py-1.5 rounded-full text-sm font-medium transition-colors border ${
              filter === cat 
                ? 'bg-primary text-white border-primary' 
                : 'bg-surface text-textMuted border-border hover:bg-surfaceElevated hover:text-foreground'
            }`}
          >
            {cat}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="flex flex-col items-center justify-center py-20 text-textMuted">
          <Loader2 className="animate-spin mb-4 text-primary" size={32} />
          <p>Loading subjects...</p>
        </div>
      ) : filteredPYQs.length > 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
          {filteredPYQs.map(pyq => {
            return (
              <div key={pyq._id} className="rounded-2xl bg-surface border border-border shadow-card hover:shadow-card-hover hover:border-primary/40 transition-all p-5 flex flex-col group">
                <div className="flex items-start gap-3 mb-3">
                  <div className="w-10 h-10 rounded-xl bg-amber-500/12 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
                    <FileText size={20} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <h4 className="font-semibold text-foreground text-sm line-clamp-2 leading-snug">
                        {pyq.title}
                      </h4>
                      {pyq.isPinned && (
                        <span className="shrink-0 inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-500/12 text-amber-700 dark:text-amber-300 text-[10px] font-semibold border border-amber-500/20">
                          <Pin size={10} /> Pinned
                        </span>
                      )}
                    </div>
                    <span className="inline-block text-[11px] font-medium text-primaryText mt-1 truncate max-w-full">
                      {pyq.subject}
                    </span>
                  </div>
                </div>
                <p className="text-xs text-textMuted line-clamp-2 flex-1">
                  {pyq.description || `Complete set of question papers for ${pyq.subject}.`}
                </p>

                <div className="mt-4 flex gap-2">
                  <button
                    type="button"
                    onClick={() => handleView(pyq)}
                    className="flex-1 flex items-center justify-center gap-2 py-2 rounded-xl bg-primary hover:bg-primaryHover text-white font-semibold text-sm transition-colors"
                  >
                    <Eye size={16} />
                    View Paper
                  </button>
                  <button
                    type="button"
                    onClick={() => handleTogglePYQBookmark(pyq)}
                    title={savedPyqIds.has(pyq._id) ? 'Remove from Saved PYQs' : 'Save PYQ'}
                    aria-label={savedPyqIds.has(pyq._id) ? `Remove bookmark for ${pyq.title}` : `Save ${pyq.title}`}
                    className={`p-2 rounded-xl border transition-colors ${
                      savedPyqIds.has(pyq._id)
                        ? 'bg-amber-500/15 border-amber-500/30 text-amber-700 dark:text-amber-300'
                        : 'bg-canvas border-border text-textMuted hover:text-foreground hover:bg-surfaceElevated'
                    }`}
                  >
                    <Bookmark size={16} className={savedPyqIds.has(pyq._id) ? 'fill-current' : ''} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="py-20 text-center text-textMuted">
          <p>No subjects found for this year.</p>
        </div>
      )}

      {previewPYQ && (
        <PYQViewerModal pyq={previewPYQ} onClose={() => setPreviewPYQ(null)} />
      )}

      {showUploadModal && (
        <PYQUploadModal 
          defaultSemester={semId}
          defaultYear={year}
          onSuccess={fetchPYQs}
          onClose={() => setShowUploadModal(false)}
        />
      )}
    </Layout>
  );
}
