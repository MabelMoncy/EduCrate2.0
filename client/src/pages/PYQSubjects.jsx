import React, { useState, useEffect, useCallback, useMemo, useDeferredValue } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';
import Layout from '../components/Layout';
import NotFound from './NotFound';
import { FileText, Plus, Eye, X, Pin, Bookmark, Search } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import PYQViewerModal from '../components/PYQViewerModal';
import PYQUploadModal from '../components/PYQUploadModal';
import { getAllPYQs, getMyPYQBookmarks, togglePYQBookmark } from '../lib/api';
import { VALID_SEMESTERS } from '../lib/semesterData';
import usePageMeta from '../hooks/usePageMeta';
import Fuse from 'fuse.js';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from '@/components/ui/breadcrumb';

export default function PYQSubjects() {
  const { semId, year } = useParams();
  const normalizedSemId = typeof semId === 'string' ? semId.toUpperCase() : '';
  const isValidSem = VALID_SEMESTERS.includes(normalizedSemId);
  const parsedYear = /^\d+$/.test(String(year || '')) ? Number.parseInt(year, 10) : NaN;
  const isValidYear = Number.isInteger(parsedYear) && parsedYear >= 2000 && parsedYear <= 2100;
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
    () => (filter === 'All Subjects' ? pyqs : pyqs.filter((p) => p.subject === filter)),
    [pyqs, filter]
  );

  const fuse = useMemo(
    () => new Fuse(categoryFilteredPYQs, { keys: ['title', 'subject'], threshold: 0.4 }),
    [categoryFilteredPYQs]
  );

  const filteredPYQs = useMemo(() => {
    const q = deferredSearch.trim();
    if (!q) return categoryFilteredPYQs;
    return fuse.search(q).map((result) => result.item);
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
      <Breadcrumb className="mb-4">
        <BreadcrumbList>
          <BreadcrumbItem>
            <BreadcrumbLink asChild>
              <Link to="/pyqs">PYQ Hub</Link>
            </BreadcrumbLink>
          </BreadcrumbItem>
          <BreadcrumbSeparator />
          <BreadcrumbItem>
            <BreadcrumbLink asChild>
              <Link to={`/pyqs/${semId}`}>{semId}</Link>
            </BreadcrumbLink>
          </BreadcrumbItem>
          <BreadcrumbSeparator />
          <BreadcrumbItem>
            <BreadcrumbPage>{year}</BreadcrumbPage>
          </BreadcrumbItem>
        </BreadcrumbList>
      </Breadcrumb>

      <header className="mb-6 pb-5 border-b border-border space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold text-foreground tracking-tight mb-1.5">
              {semId} Question Papers ({year})
            </h1>
            <p className="text-textMuted max-w-2xl text-sm">
              Verified PDF scans of previous year question papers for the 2024 Scheme.
            </p>
          </div>
          <Button
            type="button"
            onClick={() =>
              isSignedIn
                ? setShowUploadModal(true)
                : openSignInPrompt({ reason: 'upload', afterSignIn: () => setShowUploadModal(true) })
            }
            className="gap-1.5 shrink-0 self-start sm:self-auto"
          >
            <Plus size={15} />
            Upload PYQ
          </Button>
        </div>

        {/* Search Input */}
        <div className="w-full max-w-md relative">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-textMuted" />
          <Input
            type="text"
            placeholder="Search for a subject or paper..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-9 pr-9 bg-card"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="Clear search"
              className="absolute right-3 top-1/2 -translate-y-1/2 text-textMuted hover:text-foreground"
            >
              <X size={16} />
            </button>
          )}
        </div>
      </header>

      {/* Categories Filter */}
      {categories.length > 1 && (
        <div className="flex flex-wrap items-center gap-2 mb-6">
          {categories.map((cat) => (
            <Button
              key={cat}
              type="button"
              size="sm"
              variant={filter === cat ? 'default' : 'outline'}
              onClick={() => setFilter(cat)}
              className="rounded-full h-8 text-xs"
            >
              {cat}
            </Button>
          ))}
        </div>
      )}

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {[0, 1, 2, 3, 4, 5].map((idx) => (
            <Card key={idx} className="p-5 space-y-4">
              <div className="flex items-start gap-3">
                <Skeleton className="w-10 h-10 rounded-lg shrink-0" />
                <div className="flex-1 space-y-2">
                  <Skeleton className="h-4 w-3/4" />
                  <Skeleton className="h-3 w-1/2" />
                </div>
              </div>
              <Skeleton className="h-9 w-full rounded-md" />
            </Card>
          ))}
        </div>
      ) : filteredPYQs.length > 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredPYQs.map((pyq) => {
            const bookmarked = savedPyqIds.has(pyq._id);
            return (
              <Card key={pyq._id} className="flex flex-col justify-between hover:border-brass-border transition-colors group">
                <CardHeader className="p-5 pb-3">
                  <div className="flex items-start gap-3">
                    <div className="w-9 h-9 rounded-lg bg-brass-muted text-brass-foreground flex items-center justify-center shrink-0">
                      <FileText size={18} />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <CardTitle className="text-sm font-semibold text-foreground line-clamp-2 leading-snug">
                          {pyq.title}
                        </CardTitle>
                        {pyq.isPinned && (
                          <Badge variant="brass" className="gap-1 text-[10px] px-1.5 py-0 shrink-0">
                            <Pin size={9} /> Pinned
                          </Badge>
                        )}
                      </div>
                      <p className="text-xs font-medium text-primaryText mt-1 truncate">
                        {pyq.subject}
                      </p>
                    </div>
                  </div>
                </CardHeader>

                <CardContent className="p-5 pt-0 flex-1 flex flex-col justify-between gap-4">
                  <p className="text-xs text-textMuted line-clamp-2">
                    {pyq.description || `Question paper for ${pyq.subject}.`}
                  </p>

                  <div className="flex gap-2">
                    <Button
                      type="button"
                      onClick={() => handleView(pyq)}
                      className="flex-1 gap-2"
                      size="sm"
                    >
                      <Eye size={15} />
                      View Paper
                    </Button>
                    <Button
                      type="button"
                      variant={bookmarked ? 'brass' : 'outline'}
                      size="icon-sm"
                      onClick={() => handleTogglePYQBookmark(pyq)}
                      title={bookmarked ? 'Remove from Saved PYQs' : 'Save PYQ'}
                      aria-label={bookmarked ? `Remove bookmark for ${pyq.title}` : `Save ${pyq.title}`}
                    >
                      <Bookmark size={15} className={bookmarked ? 'fill-current' : ''} />
                    </Button>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      ) : (
        <Card className="py-16 text-center text-textMuted text-sm">
          No question papers found matching your filter.
        </Card>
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
