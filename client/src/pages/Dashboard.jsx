import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import Layout from '../components/Layout';
import PDFPreviewModal from '../components/PDFPreviewModal';
import PYQViewerModal from '../components/PYQViewerModal';
import { FileText, Eye, ArrowRight, Pin, BookOpen, FileQuestion, ScrollText } from 'lucide-react';
import { getResources, getResourcesPaginated, getPYQs } from '../lib/api';
import { getSubjectsForSemester } from '../lib/semesterData';
import { useAuth } from '../context/AuthContext';
import usePageMeta from '../hooks/usePageMeta';

export default function Dashboard() {
  usePageMeta({
    title: 'EduCrate — KTU B.Tech 2024 Scheme Notes, PYQs, Syllabus & Study Repository',
    description:
      'Access centralized KTU B.Tech 2024 Scheme lecture notes, official syllabus PDFs, previous year question papers (PYQs), and study materials organized across Semesters S1–S8.',
    path: '/',
  });
  const navigate = useNavigate();
  const location = useLocation();
  const { isSignedIn, openSignInPrompt } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const searchTerm = searchParams.get('q') || '';
  const showAll = searchParams.get('view') === 'all' || !!searchTerm;

  const [recentResources, setRecentResources] = useState([]);
  const [totalResourceCount, setTotalResourceCount] = useState(0);
  const [totalPyqCount, setTotalPyqCount] = useState(0);
  const [pinnedNotes, setPinnedNotes] = useState([]);
  const [pinnedPyqs, setPinnedPyqs] = useState([]);
  const [pinnedFilter, setPinnedFilter] = useState('all');
  const [loading, setLoading] = useState(true);
  const [previewTarget, setPreviewTarget] = useState(null);
  const [semesterMode, setSemesterMode] = useState('notes');

  useEffect(() => {
    if (location.hash === '#semesters') {
      setSemesterMode('notes');
      document.getElementById('semesters')?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [location.hash]);

  const semesters = [
    { id: 'S1', title: 'Semester 1' },
    { id: 'S2', title: 'Semester 2' },
    { id: 'S3', title: 'Semester 3' },
    { id: 'S4', title: 'Semester 4' },
    { id: 'S5', title: 'Semester 5' },
    { id: 'S6', title: 'Semester 6' },
    { id: 'S7', title: 'Semester 7' },
    { id: 'S8', title: 'Semester 8' },
  ];

  const fetchSummaryData = useCallback(async (signal) => {
    try {
      const [pinnedResData, pinnedPyqData, resSummary, pyqData] = await Promise.all([
        getResources({ isPinned: 'true', limit: 100 }, { signal }),
        getPYQs({ isPinned: 'true', limit: 100 }, { signal }),
        getResourcesPaginated({ limit: 1 }, { signal }),
        getPYQs({ limit: 1 }, { signal }),
      ]);
      if (signal?.aborted) return;
      if (typeof resSummary?.total === 'number') {
        setTotalResourceCount(resSummary.total);
      }
      setTotalPyqCount(
        typeof pyqData?.total === 'number'
          ? pyqData.total
          : (Array.isArray(pyqData) ? pyqData.length : 0)
      );
      setPinnedNotes(Array.isArray(pinnedResData) ? pinnedResData : (pinnedResData?.resources || []));
      setPinnedPyqs(Array.isArray(pinnedPyqData) ? pinnedPyqData : (pinnedPyqData?.pyqs || []));
    } catch (err) {
      if (err?.name === 'AbortError') return;
    }
  }, []);

  const allPinnedItems = useMemo(() => {
    const notesTagged = pinnedNotes.map((item) => ({ ...item, _pinnedKind: 'notes' }));
    const pyqsTagged = pinnedPyqs.map((item) => ({ ...item, _pinnedKind: 'pyq' }));
    return [...notesTagged, ...pyqsTagged].sort(
      (a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime()
    );
  }, [pinnedNotes, pinnedPyqs]);

  const visiblePinnedItems = useMemo(() => {
    if (pinnedFilter === 'notes') return allPinnedItems.filter((item) => item._pinnedKind === 'notes');
    if (pinnedFilter === 'pyqs') return allPinnedItems.filter((item) => item._pinnedKind === 'pyq');
    return allPinnedItems;
  }, [allPinnedItems, pinnedFilter]);

  const fetchDashboardResources = useCallback(async (signal) => {
    try {
      setLoading(true);
      if (semesterMode === 'pyqs') {
        const pyqData = await getPYQs(
          {
            sort: 'recent',
            ...(showAll ? { limit: 100 } : { limit: 3 }),
            ...(searchTerm ? { search: searchTerm } : {}),
          },
          { signal }
        );
        if (signal?.aborted) return;
        const list = Array.isArray(pyqData) ? pyqData : (pyqData?.pyqs || []);
        setRecentResources(list);
      } else {
        const recentsData = await getResourcesPaginated(
          {
            ...(showAll ? { limit: 100 } : { limit: 3 }),
            ...(searchTerm ? { search: searchTerm } : {}),
          },
          { signal }
        );
        if (signal?.aborted) return;
        setRecentResources(recentsData.resources);
        if (!searchTerm) {
          setTotalResourceCount(recentsData.total);
        }
      }
    } catch (err) {
      if (err?.name === 'AbortError') return;
      setRecentResources([]);
    } finally {
      if (!signal?.aborted) {
        setLoading(false);
      }
    }
  }, [searchTerm, showAll, semesterMode]);

  useEffect(() => {
    const controller = new AbortController();
    fetchSummaryData(controller.signal);
    return () => controller.abort();
  }, [fetchSummaryData]);

  useEffect(() => {
    const controller = new AbortController();
    fetchDashboardResources(controller.signal);
    return () => controller.abort();
  }, [fetchDashboardResources]);

  const preloadSemesterRoute = () => {
    if (semesterMode === 'pyqs') {
      import('./PYQYears');
    } else {
      import('./Semester');
    }
  };

  const preloadPYQHub = () => {
    import('./PYQHub');
  };

  const preloadSyllabus = () => {
    import('./Syllabus');
  };

  const handleSemesterClick = (s) => {
    navigate(semesterMode === 'pyqs' ? `/pyqs/${s.id}` : `/semester/${s.id}`);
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

  const handlePreviewResource = (resource, isPyq = false) => {
    if (!isSignedIn) {
      openSignInPrompt({
        reason: 'preview',
        afterSignIn: () => setPreviewTarget({ item: resource, isPyq }),
      });
      return;
    }
    setPreviewTarget({ item: resource, isPyq });
  };



  return (
    <Layout>
      <header className="mb-6 flex flex-col lg:flex-row justify-between items-start lg:items-end gap-5 pb-5 border-b border-border">
        <div className="space-y-3 max-w-2xl w-full">
          <div className="space-y-1.5">
            <p className="text-xs font-semibold uppercase tracking-wider text-primaryText">
              KTU B.Tech 2024 Scheme
            </p>

            <h1 className="text-2xl sm:text-3xl font-bold text-foreground tracking-tight">
              Notes and PYQs in one place!
            </h1>

            <p className="text-textMuted text-sm sm:text-base leading-relaxed">
              Lecture notes, syllabus-aligned materials, and previous year question papers organized by semester.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row sm:flex-wrap items-center justify-center sm:justify-start gap-2.5 pt-1 w-full sm:w-auto">
            <button
              type="button"
              onClick={() => navigate('/pyqs')}
              onMouseEnter={preloadPYQHub}
              onFocus={preloadPYQHub}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-primary hover:bg-primaryHover text-white text-sm font-semibold transition-colors shadow-sm"
            >
              <FileQuestion size={16} />
              Browse PYQ Hub
              <ArrowRight size={15} />
            </button>

            <button
              type="button"
              onClick={() => document.getElementById('semesters')?.scrollIntoView({ behavior: 'smooth' })}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-surface hover:bg-surfaceElevated border border-border text-foreground text-sm font-semibold transition-colors shadow-card"
            >
              <BookOpen size={16} className="text-primaryText" />
              Browse Semesters
            </button>

            <button
              type="button"
              onClick={() => navigate('/syllabus')}
              onMouseEnter={preloadSyllabus}
              onFocus={preloadSyllabus}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-surface hover:bg-surfaceElevated border border-border text-foreground text-sm font-semibold transition-colors shadow-card"
            >
              <ScrollText size={16} className="text-textSecondary" />
              Browse Syllabus
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-3 w-full lg:w-auto shrink-0">
          <button
            type="button"
            onClick={() => {
              setSemesterMode('notes');
              document.getElementById('semesters')?.scrollIntoView({ behavior: 'smooth' });
            }}
            className="text-left flex items-center gap-3 px-3.5 py-2.5 rounded-xl bg-surface border border-border shadow-card hover:bg-surfaceElevated hover:border-primary/40 transition-colors cursor-pointer"
          >
            <div className="p-2 bg-primary/10 rounded-lg text-primaryText shrink-0">
              <BookOpen size={18} />
            </div>
            <div>
              <div className="text-base sm:text-lg font-bold text-foreground tabular-nums leading-tight">
                {totalResourceCount}
              </div>
              <div className="text-xs text-textMuted">
                Notes Available
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => navigate('/pyqs')}
            className="text-left flex items-center gap-3 px-3.5 py-2.5 rounded-xl bg-surface border border-border shadow-card hover:bg-surfaceElevated hover:border-amber-500/40 transition-colors cursor-pointer"
          >
            <div className="p-2 bg-amber-500/12 rounded-lg text-amber-700 dark:text-amber-300 shrink-0">
              <FileQuestion size={18} />
            </div>
            <div>
              <div className="text-base sm:text-lg font-bold text-foreground tabular-nums leading-tight">
                {totalPyqCount}
              </div>
              <div className="text-xs text-textMuted">
                PYQs Available
              </div>
            </div>
          </button>
        </div>
      </header>

      {/* 2024 Scheme PYQ Archive Quick-Access Banner */}
      <section className="mb-6 md:mb-8" aria-label="PYQ Hub Quick Access">
        <button
          type="button"
          onClick={() => navigate('/pyqs')}
          className="w-full text-left group p-4 sm:p-5 rounded-2xl cursor-pointer bg-gradient-to-r from-amber-500/10 via-surface to-surface border border-amber-500/25 shadow-card hover:border-amber-500/45 hover:shadow-card-hover transition-all flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3.5"
        >
          <div className="flex items-center gap-3.5">
            <div className="w-11 h-11 rounded-xl bg-amber-500/15 text-amber-700 dark:text-amber-300 flex items-center justify-center flex-shrink-0">
              <FileQuestion size={20} />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-semibold text-foreground">
                2024 Scheme Previous Year Question Papers
              </h2>
              <p className="text-textMuted text-xs sm:text-sm mt-0.5">
                Browse moderated question papers by semester, exam year, and subject.
              </p>
            </div>
          </div>

          <span className="inline-flex items-center gap-2 text-amber-700 dark:text-amber-300 font-semibold text-sm shrink-0">
            Open PYQ Hub <ArrowRight size={16} className="group-hover:translate-x-0.5 transition-transform" />
          </span>
        </button>
      </section>

      {(() => {
        const semestersSection = (
          <section
            id="semesters"
            className={`${showAll ? 'mb-8 md:mb-10' : 'col-span-1 lg:col-span-2'} scroll-mt-6`}
            aria-labelledby="semesters-heading"
          >
            <div className="flex flex-wrap items-center justify-between mb-4 gap-3">
              <div className="flex items-center gap-2.5">
                <h2 id="semesters-heading" className="text-lg sm:text-xl font-semibold text-foreground">Semesters</h2>
                <span className="text-xs font-medium text-textMuted">S1 – S8</span>
              </div>

              <div className="inline-flex items-center p-1 rounded-xl bg-surface border border-border shadow-card" role="group" aria-label="Semester navigation mode">
                <button
                  type="button"
                  onClick={() => setSemesterMode('notes')}
                  className={`px-3 py-1 rounded-lg text-xs font-semibold transition-colors ${
                    semesterMode === 'notes'
                      ? 'bg-primary text-white shadow-sm'
                      : 'text-textMuted hover:text-foreground'
                  }`}
                >
                  Notes
                </button>
                <button
                  type="button"
                  onClick={() => setSemesterMode('pyqs')}
                  className={`px-3 py-1 rounded-lg text-xs font-semibold transition-colors ${
                    semesterMode === 'pyqs'
                      ? 'bg-amber-600 text-white shadow-sm'
                      : 'text-textMuted hover:text-foreground'
                  }`}
                >
                  PYQs
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
              {semesters.map((s) => {
                const subjectCount = getSubjectsForSemester(s.id).length;
                const isPyqMode = semesterMode === 'pyqs';
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => handleSemesterClick(s)}
                    onMouseEnter={preloadSemesterRoute}
                    onFocus={preloadSemesterRoute}
                    className={`text-left p-3.5 sm:p-4 rounded-xl transition-all h-28 sm:h-32 flex flex-col justify-between bg-surface border border-border shadow-card hover:bg-surfaceElevated hover:shadow-card-hover active:scale-[0.99] cursor-pointer ${
                      isPyqMode ? 'hover:border-amber-500/40' : 'hover:border-primary/40'
                    }`}
                  >
                    <div className="flex items-center justify-between w-full">
                      <span className="text-xs font-semibold px-2 py-0.5 rounded bg-canvas border border-border text-textSecondary tabular-nums">
                        {s.id}
                      </span>
                      <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${
                        isPyqMode
                          ? 'bg-amber-500/12 text-amber-700 dark:text-amber-300'
                          : 'bg-primary/10 text-primaryText'
                      }`}>
                        {isPyqMode ? 'PYQs' : 'Notes'}
                      </span>
                    </div>

                    <div>
                      <h3 className="text-base font-semibold text-foreground">
                        {s.title}
                      </h3>
                      <p className="text-xs text-textMuted mt-0.5 tabular-nums">
                        {isPyqMode
                          ? 'View PYQ Years'
                          : (subjectCount > 0 ? `${subjectCount} Subjects` : 'Open & Electives')}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>
        );

        const recentsSection = (
          <section className={showAll ? 'mb-8 md:mb-10' : 'col-span-1'} aria-labelledby="recents-heading">
            <div className="flex items-center justify-between mb-4">
              <h2 id="recents-heading" className="text-lg sm:text-xl font-semibold text-foreground">
                {searchTerm ? 'Search Results' : showAll ? (semesterMode === 'pyqs' ? 'All PYQs' : 'All Resources') : 'Recent Uploads'}
              </h2>
              {showAll ? (
                <button type="button" onClick={handleShowLess} className="text-xs font-medium text-primaryText hover:underline transition-colors">
                  Show Less
                </button>
              ) : (
                <button type="button" onClick={handleViewAll} className="text-xs font-medium text-primaryText hover:underline transition-colors">
                  View All
                </button>
              )}
            </div>
            {searchTerm && (
              <p className="text-xs text-textMuted mb-3">
                Showing matches for <span className="text-foreground font-medium">&quot;{searchTerm}&quot;</span>
              </p>
            )}

            <div className={showAll ? 'grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5 sm:gap-3' : 'space-y-2.5'}>
              {loading ? (
                <>
                  {[0, 1, 2, 3].map((idx) => (
                    <div key={idx} className="flex items-center gap-3 p-3 rounded-xl bg-surface border border-border animate-pulse">
                      <div className="w-9 h-9 rounded-lg bg-border/60 shrink-0" />
                      <div className="flex-1 space-y-2">
                        <div className="h-3.5 bg-border/70 rounded w-3/4" />
                        <div className="h-3 bg-border/50 rounded w-1/2" />
                      </div>
                    </div>
                  ))}
                </>
              ) : recentResources.length > 0 ? (
                recentResources.map((item, i) => {
                  const isPyqItem = semesterMode === 'pyqs';
                  return (
                    <div
                      key={item._id || i}
                      className={`flex items-center gap-3 p-3 rounded-xl bg-surface border border-border shadow-card hover:bg-surfaceElevated transition-colors group ${
                        isPyqItem ? 'hover:border-amber-500/30' : 'hover:border-primary/30'
                      }`}
                    >
                      <div
                        className={`w-9 h-9 rounded-lg flex items-center justify-center flex-shrink-0 ${
                          isPyqItem
                            ? 'bg-amber-500/12 text-amber-700 dark:text-amber-300'
                            : 'bg-primary/10 text-primaryText'
                        }`}
                      >
                        {isPyqItem ? <FileQuestion size={17} /> : <FileText size={17} />}
                      </div>
                      <button
                        type="button"
                        className="flex-1 min-w-0 text-left cursor-pointer"
                        onClick={() => handlePreviewResource(item, isPyqItem)}
                      >
                        <h3 className="text-sm font-medium text-foreground truncate flex items-center gap-1.5">
                          {item.isPinned && <Pin size={13} className="text-amber-600 dark:text-amber-400 flex-shrink-0" />}
                          <span className="truncate">{item.title}</span>
                        </h3>
                        <div className="flex items-center gap-1.5 mt-0.5 min-w-0">
                          {item.semester && (
                            <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-canvas border border-border text-textSecondary tabular-nums shrink-0">
                              {item.semester}
                            </span>
                          )}
                          <p className="text-xs text-textMuted truncate tabular-nums">
                            {item.subject}{item.year ? ` (${item.year})` : ''} • {item.createdAt ? new Date(item.createdAt).toLocaleDateString() : 'Recently'}
                          </p>
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => handlePreviewResource(item, isPyqItem)}
                        className="p-2 rounded-lg bg-canvas border border-border text-textMuted hover:text-primaryText hover:border-primary/40 transition-colors shrink-0"
                        title="Preview"
                        aria-label={`Preview ${item.title}`}
                      >
                        <Eye size={15} />
                      </button>
                    </div>
                  );
                })
              ) : (
                <div className={`${showAll ? 'col-span-full' : ''} p-6 rounded-xl bg-surface border border-border text-center`}>
                  <p className="text-textMuted text-sm">
                    {searchTerm
                      ? (semesterMode === 'pyqs' ? 'No PYQs matched your search.' : 'No resources matched your search.')
                      : (semesterMode === 'pyqs' ? 'No PYQs uploaded yet.' : 'No resources uploaded yet.')}
                  </p>
                </div>
              )}
            </div>
          </section>
        );

        if (showAll) {
          return (
            <>
              {semestersSection}
              {recentsSection}
            </>
          );
        }

        return (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 md:gap-8 mb-8 md:mb-10">
            {semestersSection}
            {recentsSection}
          </div>
        );
      })()}

      {/* Pinned Department Notes & PYQs */}
      {allPinnedItems.length > 0 && !searchTerm && (
        <section className="mb-8 md:mb-10">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
            <div className="flex items-center gap-3">
              <div className="p-2 bg-amber-500/12 text-amber-700 dark:text-amber-400 rounded-lg shrink-0">
                <Pin size={18} />
              </div>
              <div className="min-w-0">
                <h2 className="text-lg sm:text-xl font-semibold text-foreground">Department Pinned Notes &amp; PYQs</h2>
                <p className="text-xs text-textMuted">Official reference materials &amp; question papers curated by faculty &amp; admins</p>
              </div>
            </div>

            <div className="inline-flex items-center p-1 rounded-xl bg-surface border border-border shadow-card self-start sm:self-auto" role="group" aria-label="Filter pinned items">
              {[
                { key: 'all', label: `All (${allPinnedItems.length})` },
                { key: 'notes', label: `Notes (${pinnedNotes.length})` },
                { key: 'pyqs', label: `PYQs (${pinnedPyqs.length})` },
              ].map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setPinnedFilter(tab.key)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors ${
                    pinnedFilter === tab.key
                      ? 'bg-amber-500 text-slate-950 shadow-sm'
                      : 'text-textMuted hover:text-foreground'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {visiblePinnedItems.length > 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
              {visiblePinnedItems.map((item) => {
                const isPyq = item._pinnedKind === 'pyq';
                return (
                  <button
                    key={`${item._pinnedKind}-${item._id}`}
                    type="button"
                    onClick={() => handlePreviewResource(item, isPyq)}
                    className="text-left group p-4 rounded-xl bg-surface border border-border shadow-card hover:bg-surfaceElevated hover:border-amber-500/40 transition-colors cursor-pointer flex flex-col justify-between"
                  >
                    <div className="w-full">
                      <div className="flex items-center justify-between gap-2 mb-2.5">
                        <div className="flex items-center gap-1.5 shrink-0">
                          <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-amber-500/12 text-amber-700 dark:text-amber-300 border border-amber-500/20 inline-flex items-center gap-1">
                            <Pin size={10} /> {item.semester}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-semibold ${
                              isPyq
                                ? 'bg-amber-500/15 text-amber-800 dark:text-amber-300'
                                : 'bg-primary/10 text-primaryText'
                            }`}
                          >
                            {isPyq ? `PYQ${item.year ? ` ${item.year}` : ''}` : 'Notes'}
                          </span>
                        </div>
                        <span className="text-xs text-textMuted truncate">{item.subject}</span>
                      </div>

                      <h3 className="text-sm font-semibold text-foreground group-hover:text-amber-700 dark:group-hover:text-amber-300 transition-colors line-clamp-2">
                        {item.title}
                      </h3>
                      {item.description && (
                        <p className="text-xs text-textMuted line-clamp-1 mt-1">{item.description}</p>
                      )}
                    </div>

                    <div className="flex items-center justify-between w-full pt-3 mt-3 border-t border-border text-xs text-textMuted tabular-nums">
                      <span>{item.fileSize || 'PDF'}</span>
                      <span className="text-amber-700 dark:text-amber-400 flex items-center gap-1 font-medium">
                        <Eye size={13} /> View
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="p-6 rounded-xl bg-surface border border-border text-center text-sm text-textMuted">
              No pinned {pinnedFilter === 'pyqs' ? 'PYQs' : 'notes'} yet.
            </div>
          )}
        </section>
      )}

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

      {/* Footer / Copyright */}
      <footer className="mt-16 mb-8 text-center text-xs text-textMuted">
        &copy; 2024 EduCrate Resources. Designed for excellence in Computer Science education.
      </footer>
    </Layout>
  );
}
