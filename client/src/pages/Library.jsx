import React, { memo, useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import Layout from '../components/Layout';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import {
  BookOpen,
  FolderHeart,
  FileText,
  FileQuestion,
  Eye,
  Download,
  Bookmark,
  ArrowRight,
  UploadCloud,
} from 'lucide-react';
import {
  getMyBookmarks,
  getMyPYQBookmarks,
  getPYQFileUrl,
  getResourceFileUrl,
  toggleBookmark,
  togglePYQBookmark,
} from '../lib/api';
import PDFPreviewModal from '../components/PDFPreviewModal';
import PYQViewerModal from '../components/PYQViewerModal';
import usePageMeta from '../hooks/usePageMeta';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';

const SavedItemRow = memo(function SavedItemRow({
  item,
  isPyq,
  onPreview,
  onDownload,
  onRemoveBookmark,
}) {
  return (
    <div className="flex items-center gap-3 p-4 bg-card hover:bg-accent/40 transition-colors">
      <div
        className={`w-9 h-9 rounded-lg flex items-center justify-center flex-shrink-0 ${
          isPyq
            ? 'bg-brass-muted text-brass-foreground'
            : 'bg-secondary text-primaryText'
        }`}
      >
        {isPyq ? <FileQuestion size={17} /> : <FileText size={17} />}
      </div>

      <button
        type="button"
        onClick={() => onPreview(item)}
        className="flex-1 min-w-0 text-left"
      >
        <p className="font-semibold text-foreground text-sm truncate">{item.title}</p>
        {item.description && (
          <p className="text-xs text-textMuted truncate">{item.description}</p>
        )}
        <div className="flex flex-wrap items-center gap-1.5 text-xs text-textMuted mt-1 tabular-nums">
          {item.semester && (
            <Badge variant="outline" className="px-1.5 py-0 text-[10px]">
              {item.semester}
            </Badge>
          )}
          {item.subject && (
            <span className="text-primaryText font-medium truncate max-w-[220px]">
              {item.subject}
            </span>
          )}
          {isPyq && item.year && <span>&bull; {item.year}</span>}
          <span>&bull; {item.fileSize || 'PDF'}</span>
        </div>
      </button>

      <div className="flex items-center gap-1 flex-shrink-0">
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              onClick={() => onPreview(item)}
              className="text-textMuted hover:text-primaryText"
              aria-label={`Preview ${item.title}`}
            >
              <Eye size={15} />
            </Button>
          </TooltipTrigger>
          <TooltipContent>Preview</TooltipContent>
        </Tooltip>

        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              onClick={() => onDownload(item)}
              className="text-textMuted hover:text-primaryText"
              aria-label={`Download ${item.title}`}
            >
              <Download size={15} />
            </Button>
          </TooltipTrigger>
          <TooltipContent>Download</TooltipContent>
        </Tooltip>

        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              onClick={() => onRemoveBookmark(item._id)}
              className="text-primaryText bg-secondary/70 hover:bg-secondary"
              aria-label={`Remove bookmark for ${item.title}`}
            >
              <Bookmark size={15} className="fill-current" />
            </Button>
          </TooltipTrigger>
          <TooltipContent>Remove Bookmark</TooltipContent>
        </Tooltip>
      </div>
    </div>
  );
});

export default function Library() {
  usePageMeta({
    title: 'My Library — Saved Notes & PYQs | EduCrate',
    description:
      'Access your bookmarked KTU B.Tech 2024 Scheme notes and previous year question papers in your EduCrate Library.',
    path: '/library',
  });

  const navigate = useNavigate();
  const toast = useToast();
  const [activeTab, setActiveTab] = useState('notes');
  const { isSignedIn, firebaseUser, openSignInPrompt } = useAuth();

  const [savedNotes, setSavedNotes] = useState([]);
  const [savedPyqs, setSavedPyqs] = useState([]);
  const [loading, setLoading] = useState(true);

  const [previewResource, setPreviewResource] = useState(null);
  const [previewPyq, setPreviewPyq] = useState(null);

  useEffect(() => {
    if (!isSignedIn || !firebaseUser) {
      setLoading(false);
      return;
    }

    let active = true;
    const fetchBookmarks = async () => {
      setLoading(true);
      try {
        const [notesRes, pyqsRes] = await Promise.all([
          getMyBookmarks(),
          getMyPYQBookmarks().catch(() => []),
        ]);
        if (!active) return;

        const rawNotes = Array.isArray(notesRes) ? notesRes.filter(Boolean) : [];
        const uniqueNotes = rawNotes.filter((v, i, a) => a.findIndex((t) => t._id === v._id) === i);
        setSavedNotes(uniqueNotes);

        const rawPyqs = Array.isArray(pyqsRes) ? pyqsRes.filter(Boolean) : [];
        const uniquePyqs = rawPyqs.filter((v, i, a) => a.findIndex((t) => t._id === v._id) === i);
        setSavedPyqs(uniquePyqs);
      } catch {
        // Non-fatal
      } finally {
        if (active) setLoading(false);
      }
    };

    fetchBookmarks();
    return () => {
      active = false;
    };
  }, [isSignedIn, firebaseUser]);

  const handleRemoveNoteBookmark = useCallback(
    async (id) => {
      const previous = savedNotes;
      setSavedNotes((prev) => prev.filter((r) => r._id !== id));
      try {
        await toggleBookmark(id);
        toast.info('Removed from Saved Notes.');
      } catch {
        setSavedNotes(previous);
        toast.error('Could not remove bookmark. Please try again.');
      }
    },
    [savedNotes, toast]
  );

  const handleRemovePyqBookmark = useCallback(
    async (id) => {
      const previous = savedPyqs;
      setSavedPyqs((prev) => prev.filter((p) => p._id !== id));
      try {
        await togglePYQBookmark(id);
        toast.info('Removed from Saved PYQs.');
      } catch {
        setSavedPyqs(previous);
        toast.error('Could not remove PYQ bookmark. Please try again.');
      }
    },
    [savedPyqs, toast]
  );

  const handleDownloadNote = useCallback(
    async (resource) => {
      const nextTab = window.open('', '_blank');
      if (nextTab) nextTab.opener = null;
      try {
        const { url } = await getResourceFileUrl(resource._id, { attachment: true });
        if (nextTab) nextTab.location.href = url;
        else window.location.href = url;
      } catch {
        if (nextTab) nextTab.close();
        toast.error('Could not download file. Please try again.');
      }
    },
    [toast]
  );

  const handleDownloadPyq = useCallback(
    async (pyq) => {
      const nextTab = window.open('', '_blank');
      if (nextTab) nextTab.opener = null;
      try {
        const { url } = await getPYQFileUrl(pyq._id, { attachment: true });
        if (nextTab) nextTab.location.href = url;
        else window.location.href = url;
      } catch {
        if (nextTab) nextTab.close();
        toast.error('Could not download PYQ. Please try again.');
      }
    },
    [toast]
  );

  return (
    <Layout>
      <TooltipProvider delayDuration={200}>
        <div className="max-w-5xl mx-auto">
          <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-6 pb-5 border-b border-border">
            <div>
              <h1 className="text-2xl sm:text-3xl font-bold text-foreground tracking-tight mb-1">
                My Library
              </h1>
              <p className="text-textMuted text-sm">
                Your personal study workspace for saved notes and question papers.
              </p>
            </div>
            {isSignedIn && firebaseUser && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => navigate('/account?tab=contributions')}
                className="gap-2 self-start sm:self-auto"
              >
                <UploadCloud size={14} className="text-primaryText" />
                Manage My Uploads
                <ArrowRight size={13} className="text-textMuted" />
              </Button>
            )}
          </header>

          {!isSignedIn ? (
            <Card className="p-10 sm:p-14 text-center flex flex-col items-center justify-center">
              <div className="w-12 h-12 bg-secondary text-primaryText flex items-center justify-center rounded-xl mb-4">
                <BookOpen size={22} />
              </div>
              <h2 className="text-lg font-semibold text-foreground mb-1.5">Sign In Required</h2>
              <p className="text-textMuted mb-6 max-w-sm text-sm">
                Sign in to access your saved study notes and bookmarked question papers across devices.
              </p>
              <Button type="button" onClick={() => openSignInPrompt({ reason: 'library' })}>
                Sign in to EduCrate
              </Button>
            </Card>
          ) : (
            <>
              <Tabs value={activeTab} onValueChange={setActiveTab} className="mb-5">
                <TabsList>
                  <TabsTrigger value="notes" className="gap-2">
                    <FolderHeart size={14} />
                    Saved Notes
                    <Badge variant="outline" className="px-1.5 py-0 text-[10px] tabular-nums">
                      {savedNotes.length}
                    </Badge>
                  </TabsTrigger>
                  <TabsTrigger value="pyqs" className="gap-2">
                    <FileQuestion size={14} />
                    Saved PYQs
                    <Badge variant="outline" className="px-1.5 py-0 text-[10px] tabular-nums">
                      {savedPyqs.length}
                    </Badge>
                  </TabsTrigger>
                </TabsList>
              </Tabs>

              {loading ? (
                <Card className="divide-y divide-border overflow-hidden">
                  {[0, 1, 2, 3].map((idx) => (
                    <div key={idx} className="flex items-center gap-3 p-4">
                      <Skeleton className="w-9 h-9 rounded-lg shrink-0" />
                      <div className="flex-1 space-y-2">
                        <Skeleton className="h-4 w-2/3" />
                        <Skeleton className="h-3 w-1/3" />
                      </div>
                    </div>
                  ))}
                </Card>
              ) : (
                <>
                  {activeTab === 'notes' && (
                    savedNotes.length === 0 ? (
                      <Card className="text-center text-textMuted py-16 px-4">
                        <FolderHeart className="mx-auto h-9 w-9 opacity-30 mb-3" />
                        <p className="font-semibold text-foreground text-sm">No saved notes yet</p>
                        <p className="text-xs mt-1 mb-4">
                          Bookmark any lecture note in a semester to access it quickly here.
                        </p>
                        <Button type="button" variant="secondary" size="sm" onClick={() => navigate('/')}>
                          Browse Semesters
                        </Button>
                      </Card>
                    ) : (
                      <Card className="divide-y divide-border overflow-hidden">
                        {savedNotes.map((resource) => (
                          <SavedItemRow
                            key={resource._id}
                            item={resource}
                            isPyq={false}
                            onPreview={setPreviewResource}
                            onDownload={handleDownloadNote}
                            onRemoveBookmark={handleRemoveNoteBookmark}
                          />
                        ))}
                      </Card>
                    )
                  )}

                  {activeTab === 'pyqs' && (
                    savedPyqs.length === 0 ? (
                      <Card className="text-center text-textMuted py-16 px-4">
                        <FileQuestion className="mx-auto h-9 w-9 opacity-30 mb-3" />
                        <p className="font-semibold text-foreground text-sm">No saved PYQs yet</p>
                        <p className="text-xs mt-1 mb-4">
                          Bookmark question papers in the PYQ Hub for quick exam revision.
                        </p>
                        <Button type="button" variant="brass" size="sm" onClick={() => navigate('/pyqs')}>
                          Open PYQ Hub
                        </Button>
                      </Card>
                    ) : (
                      <Card className="divide-y divide-border overflow-hidden">
                        {savedPyqs.map((pyq) => (
                          <SavedItemRow
                            key={pyq._id}
                            item={pyq}
                            isPyq={true}
                            onPreview={setPreviewPyq}
                            onDownload={handleDownloadPyq}
                            onRemoveBookmark={handleRemovePyqBookmark}
                          />
                        ))}
                      </Card>
                    )
                  )}
                </>
              )}
            </>
          )}
        </div>
      </TooltipProvider>

      {previewResource && (
        <PDFPreviewModal
          resource={previewResource}
          onClose={() => setPreviewResource(null)}
        />
      )}

      {previewPyq && (
        <PYQViewerModal
          pyq={previewPyq}
          onClose={() => setPreviewPyq(null)}
        />
      )}
    </Layout>
  );
}
