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
  Loader2,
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

const SavedItemRow = memo(function SavedItemRow({
  item,
  isPyq,
  onPreview,
  onDownload,
  onRemoveBookmark,
}) {
  return (
    <div className="flex items-center gap-3 p-4 rounded-xl bg-surface border border-border shadow-card hover:bg-surfaceElevated transition-colors group">
      <div
        className={`w-10 h-10 rounded-lg flex items-center justify-center flex-shrink-0 ${
          isPyq
            ? 'bg-amber-500/12 text-amber-700 dark:text-amber-300'
            : 'bg-primary/10 text-primaryText'
        }`}
      >
        {isPyq ? <FileQuestion size={18} /> : <FileText size={18} />}
      </div>
      <div className="flex-1 min-w-0">
        <p className="font-semibold text-foreground text-sm truncate">{item.title}</p>
        {item.description && (
          <p className="text-xs text-textMuted truncate">{item.description}</p>
        )}
        <div className="flex flex-wrap items-center gap-1.5 text-xs text-textMuted mt-1 tabular-nums">
          {item.semester && (
            <span className="px-1.5 py-0.2 rounded bg-canvas border border-border text-textSecondary font-medium text-[10px]">
              {item.semester}
            </span>
          )}
          {item.subject && (
            <span className="text-primaryText font-medium truncate max-w-[200px]">
              {item.subject}
            </span>
          )}
          {isPyq && item.year && <span>&bull; {item.year}</span>}
          <span>&bull; {item.fileSize || 'PDF'}</span>
        </div>
      </div>
      <div className="flex items-center gap-2 flex-shrink-0">
        <button
          type="button"
          onClick={() => onPreview(item)}
          className="p-2 rounded-lg bg-primary/10 text-primaryText hover:bg-primary/20 transition-colors"
          title="Preview"
          aria-label={`Preview ${item.title}`}
        >
          <Eye size={15} />
        </button>
        <button
          type="button"
          onClick={() => onDownload(item)}
          className="p-2 rounded-lg bg-primary/10 text-primaryText hover:bg-primary/20 transition-colors"
          title="Download"
          aria-label={`Download ${item.title}`}
        >
          <Download size={15} />
        </button>
        <button
          type="button"
          onClick={() => onRemoveBookmark(item._id)}
          className="p-2 rounded-lg bg-canvas border border-border text-primaryText hover:bg-surfaceElevated transition-colors"
          title="Remove Bookmark"
          aria-label={`Remove bookmark for ${item.title}`}
        >
          <Bookmark size={15} className="fill-current" />
        </button>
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
  const [activeTab, setActiveTab] = useState('notes'); // 'notes' | 'pyqs'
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
        // Non-fatal: leave current state empty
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
      <div className="max-w-4xl mx-auto">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-8">
          <div>
            <h1 className="text-3xl font-bold text-foreground mb-1">My Library</h1>
            <p className="text-textMuted text-sm">
              Your personal study workspace for saved notes and question papers.
            </p>
          </div>
          {isSignedIn && firebaseUser && (
            <button
              type="button"
              onClick={() => navigate('/account?tab=contributions')}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-surface border border-border hover:bg-surfaceElevated text-xs font-semibold text-foreground transition-colors self-start sm:self-auto"
            >
              <UploadCloud size={15} className="text-primaryText" />
              Manage My Uploads
              <ArrowRight size={14} className="text-textMuted" />
            </button>
          )}
        </div>

        {!isSignedIn ? (
          <div className="bg-surface border border-border shadow-card p-8 rounded-2xl text-center flex flex-col items-center justify-center py-16">
            <div className="w-16 h-16 bg-canvas border border-border flex items-center justify-center rounded-2xl mb-4">
              <BookOpen className="h-8 w-8 text-primaryText" />
            </div>
            <h2 className="text-xl font-semibold text-foreground mb-2">Sign In Required</h2>
            <p className="text-textMuted mb-6 max-w-sm text-sm">
              Sign in to access your saved study notes and bookmarked question papers across devices.
            </p>
            <button
              type="button"
              onClick={() => openSignInPrompt({ reason: 'library' })}
              className="px-6 py-2.5 bg-primary hover:bg-primaryHover text-white rounded-xl font-semibold text-sm transition-colors"
            >
              Sign in to EduCrate
            </button>
          </div>
        ) : (
          <>
            <div className="flex space-x-2 border-b border-border mb-6 pb-2 overflow-x-auto hide-scrollbar">
              <button
                type="button"
                onClick={() => setActiveTab('notes')}
                className={`flex items-center gap-2 px-4 py-2.5 rounded-xl font-medium transition-colors whitespace-nowrap text-sm ${
                  activeTab === 'notes'
                    ? 'bg-primary/10 text-primaryText border border-primary/25'
                    : 'text-textMuted hover:text-foreground hover:bg-surfaceElevated border border-transparent'
                }`}
              >
                <FolderHeart size={16} />
                Saved Notes
                <span className="px-1.5 py-0.2 rounded-full bg-canvas border border-border text-[11px] tabular-nums">
                  {savedNotes.length}
                </span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('pyqs')}
                className={`flex items-center gap-2 px-4 py-2.5 rounded-xl font-medium transition-colors whitespace-nowrap text-sm ${
                  activeTab === 'pyqs'
                    ? 'bg-amber-500/12 text-amber-700 dark:text-amber-300 border border-amber-500/25'
                    : 'text-textMuted hover:text-foreground hover:bg-surfaceElevated border border-transparent'
                }`}
              >
                <FileQuestion size={16} />
                Saved PYQs
                <span className="px-1.5 py-0.2 rounded-full bg-canvas border border-border text-[11px] tabular-nums">
                  {savedPyqs.length}
                </span>
              </button>
            </div>

            {loading ? (
              <div className="flex flex-col items-center justify-center py-20 text-textMuted gap-3">
                <Loader2 className="animate-spin text-primary" size={28} />
                <p className="text-sm">Loading your library...</p>
              </div>
            ) : (
              <div className="space-y-3">
                {activeTab === 'notes' && (
                  savedNotes.length === 0 ? (
                    <div className="text-center text-textMuted py-16 bg-surface border border-border rounded-2xl">
                      <FolderHeart className="mx-auto h-10 w-10 opacity-30 mb-3" />
                      <p className="font-medium text-foreground text-sm">No saved notes yet</p>
                      <p className="text-xs mt-1 mb-4">
                        Bookmark any lecture note in a semester to access it quickly here.
                      </p>
                      <button
                        type="button"
                        onClick={() => navigate('/')}
                        className="px-4 py-2 rounded-xl bg-primary/10 text-primaryText text-xs font-semibold hover:bg-primary/20 transition-colors"
                      >
                        Browse Semesters
                      </button>
                    </div>
                  ) : (
                    savedNotes.map((resource) => (
                      <SavedItemRow
                        key={resource._id}
                        item={resource}
                        isPyq={false}
                        onPreview={setPreviewResource}
                        onDownload={handleDownloadNote}
                        onRemoveBookmark={handleRemoveNoteBookmark}
                      />
                    ))
                  )
                )}

                {activeTab === 'pyqs' && (
                  savedPyqs.length === 0 ? (
                    <div className="text-center text-textMuted py-16 bg-surface border border-border rounded-2xl">
                      <FileQuestion className="mx-auto h-10 w-10 opacity-30 mb-3" />
                      <p className="font-medium text-foreground text-sm">No saved PYQs yet</p>
                      <p className="text-xs mt-1 mb-4">
                        Bookmark question papers in the PYQ Hub for quick exam revision.
                      </p>
                      <button
                        type="button"
                        onClick={() => navigate('/pyqs')}
                        className="px-4 py-2 rounded-xl bg-amber-500/12 text-amber-700 dark:text-amber-300 text-xs font-semibold hover:bg-amber-500/20 transition-colors"
                      >
                        Open PYQ Hub
                      </button>
                    </div>
                  ) : (
                    savedPyqs.map((pyq) => (
                      <SavedItemRow
                        key={pyq._id}
                        item={pyq}
                        isPyq={true}
                        onPreview={setPreviewPyq}
                        onDownload={handleDownloadPyq}
                        onRemoveBookmark={handleRemovePyqBookmark}
                      />
                    ))
                  )
                )}
              </div>
            )}
          </>
        )}
      </div>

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
