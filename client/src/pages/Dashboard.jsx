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
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';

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
            ...(showAll ? { limit: 100 } : { limit: 5 }),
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
            sort: 'recent',
            ...(showAll ? { limit: 100 } : { limit: 5 }),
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

  const semestersSection = (
    <section
      id="semesters"
      className={`${showAll ? 'mb-8' : 'lg:col-span-8'} scroll-mt-20`}
      aria-labelledby="semesters-heading"
    >
      <div className="flex flex-wrap items-center justify-between mb-4 gap-3">
        <div className="flex items-center gap-2.5">
          <h2 id="semesters-heading" className="text-lg font-semibold text-foreground tracking-tight">
            Semesters
          </h2>
          <Badge variant="outline" className="text-[11px] font-medium tabular-nums">
            S1 – S8
          </Badge>
        </div>

        <Tabs value={semesterMode} onValueChange={setSemesterMode}>
          <TabsList className="h-8 p-0.5">
            <TabsTrigger value="notes" className="text-xs px-3 py-1">
              Notes
            </TabsTrigger>
            <TabsTrigger value="pyqs" className="text-xs px-3 py-1">
              PYQs
            </TabsTrigger>
          </TabsList>
        </Tabs>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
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
              className={`group text-left p-4 rounded-xl bg-card border border-border shadow-card hover:bg-accent/60 transition-all h-28 flex flex-col justify-between cursor-pointer ${
                isPyqMode ? 'hover:border-brass-border' : 'hover:border-primary/40'
              }`}
            >
              <div className="flex items-center justify-between w-full">
                <span className="text-xs font-semibold px-2 py-0.5 rounded-md bg-canvas border border-border text-textSecondary tabular-nums">
                  {s.id}
                </span>
                <Badge variant={isPyqMode ? 'brass' : 'secondary'} className="text-[10px] px-2 py-0">
                  {isPyqMode ? 'PYQs' : 'Notes'}
                </Badge>
              </div>

              <div>
                <h3 className="text-sm sm:text-base font-semibold text-foreground group-hover:text-primaryText transition-colors">
                  {s.title}
                </h3>
                <p className="text-xs text-textMuted mt-0.5 tabular-nums">
                  {isPyqMode
                    ? 'Browse Exam Years'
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
    <section
      className={showAll ? 'mb-8' : 'lg:col-span-4'}
      aria-labelledby="recents-heading"
    >
      <div className="flex items-center justify-between mb-4">
        <h2 id="recents-heading" className="text-lg font-semibold text-foreground tracking-tight">
          {searchTerm
            ? 'Search Results'
            : showAll
              ? (semesterMode === 'pyqs' ? 'All PYQs' : 'All Resources')
              : 'Recent Uploads'}
        </h2>
        {showAll ? (
          <Button type="button" variant="link" size="sm" onClick={handleShowLess} className="h-auto p-0 text-xs">
            Show Less
          </Button>
        ) : (
          <Button type="button" variant="link" size="sm" onClick={handleViewAll} className="h-auto p-0 text-xs">
            View All
          </Button>
        )}
      </div>

      {searchTerm && (
        <p className="text-xs text-textMuted mb-3">
          Showing matches for <span className="text-foreground font-medium">&quot;{searchTerm}&quot;</span>
        </p>
      )}

      {loading ? (
        <Card className="divide-y divide-border overflow-hidden">
          {[0, 1, 2, 3].map((idx) => (
            <div key={idx} className="flex items-center gap-3 p-3.5">
              <Skeleton className="w-8 h-8 rounded-md shrink-0" />
              <div className="flex-1 space-y-2">
                <Skeleton className="h-3.5 w-3/4" />
                <Skeleton className="h-3 w-1/2" />
              </div>
            </div>
          ))}
        </Card>
      ) : recentResources.length > 0 ? (
        <div
          className={
            showAll
              ? 'grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3'
              : 'rounded-xl border border-border bg-card shadow-card divide-y divide-border overflow-hidden'
          }
        >
          {recentResources.map((item, i) => {
            const isPyqItem = semesterMode === 'pyqs';
            return (
              <div
                key={item._id || i}
                className={
                  showAll
                    ? 'flex items-center gap-3 p-3.5 rounded-xl border border-border bg-card shadow-card hover:bg-accent/50 transition-colors group'
                    : 'flex items-center gap-3 p-3.5 bg-card hover:bg-accent/50 transition-colors group'
                }
              >
                <div
                  className={`w-8 h-8 rounded-md flex items-center justify-center flex-shrink-0 ${
                    isPyqItem
                      ? 'bg-brass-muted text-brass-foreground'
                      : 'bg-secondary text-primaryText'
                  }`}
                >
                  {isPyqItem ? <FileQuestion size={16} /> : <FileText size={16} />}
                </div>
                <button
                  type="button"
                  className="flex-1 min-w-0 text-left cursor-pointer"
                  onClick={() => handlePreviewResource(item, isPyqItem)}
                >
                  <p className="text-sm font-medium text-foreground truncate flex items-center gap-1.5">
                    {item.isPinned && <Pin size={12} className="text-brass-foreground flex-shrink-0" />}
                    <span className="truncate">{item.title}</span>
                  </p>
                  <div className="flex items-center gap-1.5 mt-0.5 min-w-0">
                    {item.semester && (
                      <Badge variant="outline" className="px-1.5 py-0 text-[10px] tabular-nums shrink-0">
                        {item.semester}
                      </Badge>
                    )}
                    <p className="text-xs text-textMuted truncate tabular-nums">
                      {item.subject}{item.year ? ` (${item.year})` : ''} • {item.createdAt ? new Date(item.createdAt).toLocaleDateString() : 'Recently'}
                    </p>
                  </div>
                </button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  onClick={() => handlePreviewResource(item, isPyqItem)}
                  className="text-textMuted hover:text-primaryText shrink-0"
                  title="Preview"
                  aria-label={`Preview ${item.title}`}
                >
                  <Eye size={15} />
                </Button>
              </div>
            );
          })}
        </div>
      ) : (
        <Card className="p-8 text-center">
          <p className="text-textMuted text-sm">
            {searchTerm
              ? (semesterMode === 'pyqs' ? 'No PYQs matched your search.' : 'No resources matched your search.')
              : (semesterMode === 'pyqs' ? 'No PYQs uploaded yet.' : 'No resources uploaded yet.')}
          </p>
        </Card>
      )}
    </section>
  );

  return (
    <Layout>
      {/* Editorial Hero Header */}
      <header className="mb-8 flex flex-col lg:flex-row justify-between items-start lg:items-end gap-6 pb-6 border-b border-border">
        <div className="space-y-3 max-w-2xl w-full">
          <Badge variant="secondary" className="text-[11px] font-semibold uppercase tracking-wider">
            KTU B.Tech 2024 Scheme
          </Badge>

          <h1 className="text-2xl sm:text-3xl font-bold text-foreground tracking-tight">
            Notes, Syllabus, and PYQs in one place.
          </h1>

          <p className="text-textMuted text-sm sm:text-base leading-relaxed">
            Centralized lecture notes, official syllabus PDFs, and moderated previous year question papers organized across Semesters S1–S8.
          </p>

          <div className="flex flex-wrap items-center gap-2.5 pt-1">
            <Button
              type="button"
              onClick={() => navigate('/pyqs')}
              onMouseEnter={preloadPYQHub}
              onFocus={preloadPYQHub}
              className="gap-2"
            >
              <FileQuestion size={16} />
              Browse PYQ Hub
              <ArrowRight size={15} />
            </Button>

            <Button
              type="button"
              variant="outline"
              onClick={() => document.getElementById('semesters')?.scrollIntoView({ behavior: 'smooth' })}
              className="gap-2"
            >
              <BookOpen size={15} className="text-primaryText" />
              Semesters
            </Button>

            <Button
              type="button"
              variant="outline"
              onClick={() => navigate('/syllabus')}
              onMouseEnter={preloadSyllabus}
              onFocus={preloadSyllabus}
              className="gap-2"
            >
              <ScrollText size={15} className="text-textSecondary" />
              Syllabus
            </Button>
          </div>
        </div>

        {/* Inline Repository Stats */}
        <div className="grid grid-cols-2 sm:flex items-center gap-3 w-full lg:w-auto shrink-0">
          <button
            type="button"
            onClick={() => {
              setSemesterMode('notes');
              document.getElementById('semesters')?.scrollIntoView({ behavior: 'smooth' });
            }}
            className="text-left flex items-center gap-3 px-4 py-3 rounded-xl bg-card border border-border shadow-card hover:bg-accent/50 hover:border-primary/40 transition-colors cursor-pointer"
          >
            <div className="p-2 bg-secondary rounded-lg text-primaryText shrink-0">
              <BookOpen size={17} />
            </div>
            <div>
              <div className="text-lg font-bold text-foreground tabular-nums leading-tight">
                {totalResourceCount}
              </div>
              <div className="text-xs text-textMuted">Notes Available</div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => navigate('/pyqs')}
            className="text-left flex items-center gap-3 px-4 py-3 rounded-xl bg-card border border-border shadow-card hover:bg-accent/50 hover:border-brass-border transition-colors cursor-pointer"
          >
            <div className="p-2 bg-brass-muted rounded-lg text-brass-foreground shrink-0">
              <FileQuestion size={17} />
            </div>
            <div>
              <div className="text-lg font-bold text-foreground tabular-nums leading-tight">
                {totalPyqCount}
              </div>
              <div className="text-xs text-textMuted">PYQs Available</div>
            </div>
          </button>
        </div>
      </header>

      {/* Main Workspace Grid */}
      {showAll ? (
        <>
          {semestersSection}
          {recentsSection}
        </>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 mb-10">
          {semestersSection}
          {recentsSection}
        </div>
      )}

      {/* Pinned Department Notes & PYQs */}
      {allPinnedItems.length > 0 && !searchTerm && (
        <section className="mb-10" aria-labelledby="pinned-heading">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
            <div className="flex items-center gap-3">
              <div className="p-2 bg-brass-muted text-brass-foreground border border-brass-border rounded-lg shrink-0">
                <Pin size={17} />
              </div>
              <div className="min-w-0">
                <h2 id="pinned-heading" className="text-lg font-semibold text-foreground tracking-tight">
                  Department Pinned Notes &amp; PYQs
                </h2>
                <p className="text-xs text-textMuted">
                  Official reference materials &amp; question papers curated by faculty &amp; admins
                </p>
              </div>
            </div>

            <Tabs value={pinnedFilter} onValueChange={setPinnedFilter} className="self-start sm:self-auto">
              <TabsList className="h-8 p-0.5">
                <TabsTrigger value="all" className="text-xs px-2.5 py-1">
                  All ({allPinnedItems.length})
                </TabsTrigger>
                <TabsTrigger value="notes" className="text-xs px-2.5 py-1">
                  Notes ({pinnedNotes.length})
                </TabsTrigger>
                <TabsTrigger value="pyqs" className="text-xs px-2.5 py-1">
                  PYQs ({pinnedPyqs.length})
                </TabsTrigger>
              </TabsList>
            </Tabs>
          </div>

          {visiblePinnedItems.length > 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {visiblePinnedItems.map((item) => {
                const isPyq = item._pinnedKind === 'pyq';
                return (
                  <Card
                    key={`${item._pinnedKind}-${item._id}`}
                    className="group hover:border-brass-border hover:bg-accent/30 transition-all cursor-pointer flex flex-col justify-between"
                    onClick={() => handlePreviewResource(item, isPyq)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        handlePreviewResource(item, isPyq);
                      }
                    }}
                  >
                    <CardHeader className="p-4 pb-2 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 shrink-0">
                          <Badge variant="brass" className="gap-1 text-[10px] px-1.5 py-0">
                            <Pin size={10} /> {item.semester}
                          </Badge>
                          <Badge variant={isPyq ? 'brass' : 'secondary'} className="text-[10px] px-1.5 py-0">
                            {isPyq ? `PYQ${item.year ? ` ${item.year}` : ''}` : 'Notes'}
                          </Badge>
                        </div>
                        <span className="text-xs text-textMuted truncate">{item.subject}</span>
                      </div>
                      <CardTitle className="text-sm font-semibold text-foreground group-hover:text-primaryText transition-colors line-clamp-2 leading-snug">
                        {item.title}
                      </CardTitle>
                    </CardHeader>

                    <CardContent className="p-4 pt-0 space-y-3">
                      {item.description && (
                        <p className="text-xs text-textMuted line-clamp-1">{item.description}</p>
                      )}
                      <div className="flex items-center justify-between pt-3 border-t border-border text-xs text-textMuted tabular-nums">
                        <span>{item.fileSize || 'PDF'}</span>
                        <span className="text-primaryText flex items-center gap-1 font-medium">
                          <Eye size={13} /> Preview
                        </span>
                      </div>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          ) : (
            <Card className="p-8 text-center text-sm text-textMuted">
              No pinned {pinnedFilter === 'pyqs' ? 'PYQs' : 'notes'} yet.
            </Card>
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

      <footer className="mt-12 pt-6 border-t border-border text-center text-xs text-textMuted">
        &copy; 2024 EduCrate Resources. Built for KTU Computer Science students.
      </footer>
    </Layout>
  );
}
