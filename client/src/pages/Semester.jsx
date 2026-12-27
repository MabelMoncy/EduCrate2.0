import React, { memo, useState, useEffect, useCallback, useMemo } from 'react';
import { Navigate, useParams, useNavigate } from 'react-router-dom';
import Layout from '../components/Layout';
import NotFound from './NotFound';
import PDFPreviewModal from '../components/PDFPreviewModal';
import SemesterUploadModal from '../components/SemesterUploadModal';
import {
  FileText,
  ArrowLeft,
  Download,
  Eye,
  Loader2,
  Upload,
  BookOpen,
  Folder,
  FolderOpen,
  FolderHeart,
  ChevronRight,
  ChevronDown,
  Trash2,
  Pin,
  ScrollText,
} from 'lucide-react';
import {
  deleteResource,
  getAllResources,
  getMyBookmarks,
  getResourceFileUrl,
  getSyllabi,
  toggleBookmark,
} from '../lib/api';
import { getSubjectsForSemester, VALID_SEMESTERS } from '../lib/semesterData';
import { useAuth } from '../context/AuthContext';
import usePageMeta from '../hooks/usePageMeta';

// ── Tab constants ──────────────────────────────────────────────────────────────
const TAB_NOTES = 'notes';

export default function Semester() {
  const { id } = useParams();           // e.g. 'S4'
  const normalizedId = typeof id === 'string' ? id.toUpperCase() : '';
  const isValidSem = VALID_SEMESTERS.includes(normalizedId);
  const navigate = useNavigate();
  const { isSignedIn, openSignInPrompt, firebaseUser } = useAuth();

  const semesterNumber = normalizedId ? normalizedId.replace('S', '') : '';
  const semesterSchema = useMemo(
    () => ({
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Home', item: 'https://educrate.live/' },
        { '@type': 'ListItem', position: 2, name: `Semester ${semesterNumber}`, item: `https://educrate.live/semester/${id}` },
      ],
    }),
    [id, semesterNumber]
  );

  usePageMeta({
    title: `KTU S${semesterNumber} Notes & Study Materials (2024 Scheme) | EduCrate`,
    description: `Browse KTU B.Tech 2024 Scheme Semester ${semesterNumber} (${id}) subject-wise lecture notes, study guides, and academic resources on EduCrate.`,
    path: `/semester/${id}`,
    schema: semesterSchema,
  });
  const subjects = useMemo(() => getSubjectsForSemester(normalizedId), [normalizedId]);
  const hasSubjects = subjects.length > 0;

  // ── State ──────────────────────────────────────────────────────────────────
  const [notes, setNotes] = useState({});   // { [subject]: Resource[] }
  const [loadingNotes, setLoadingNotes] = useState(false);
  const [openFolders, setOpenFolders] = useState({});   // { [subject]: bool }
  const [previewResource, setPreviewResource] = useState(null);
  const [hasSyllabus, setHasSyllabus] = useState(false);
  const [uploadModal, setUploadModal] = useState({
    isOpen: false,
    type: TAB_NOTES,
    subject: '',   // pre-selected subject when opened from a specific folder
  });

  // ── Data fetching ──────────────────────────────────────────────────────────

  const fetchAllNotes = useCallback(async () => {
    if (!isValidSem) return;
    setLoadingNotes(true);
    try {
      const data = await getAllResources({ semester: normalizedId, type: TAB_NOTES });
      const grouped = {};
      subjects.forEach(subject => { grouped[subject] = []; });
      data.forEach(r => {
        if (grouped[r.subject] !== undefined) {
          grouped[r.subject].push(r);
        } else if (!hasSubjects) {
          if (!grouped[r.subject]) grouped[r.subject] = [];
          grouped[r.subject].push(r);
        } else {
          if (!grouped['Other']) grouped['Other'] = [];
          grouped['Other'].push(r);
        }
      });
      // Sort pinned notes to the top of each subject
      Object.keys(grouped).forEach(subj => {
        grouped[subj].sort((a, b) => (b.isPinned ? 1 : 0) - (a.isPinned ? 1 : 0));
      });
      setNotes(grouped);
    } catch {
      setNotes({});
    } finally {
      setLoadingNotes(false);
    }
  }, [normalizedId, isValidSem, hasSubjects, subjects]);

  // Fetch on mount and whenever semester changes
  useEffect(() => {
    fetchAllNotes();
  }, [fetchAllNotes]);

  useEffect(() => {
    if (!isValidSem) return;
    const controller = new AbortController();
    setHasSyllabus(false);
    getSyllabi({ semester: normalizedId }, { signal: controller.signal })
      .then((list) => {
        if (!controller.signal.aborted) {
          setHasSyllabus(Array.isArray(list) && list.length > 0);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setHasSyllabus(false);
      });
    return () => controller.abort();
  }, [normalizedId, isValidSem]);

  const handleViewSyllabus = useCallback(() => {
    if (!hasSyllabus) return;
    navigate(`/syllabus/${normalizedId}`);
  }, [hasSyllabus, navigate, normalizedId]);

  // ── Folder toggle ──────────────────────────────────────────────────────────
  const toggleFolder = useCallback((subject) => {
    setOpenFolders(prev => ({ ...prev, [subject]: !prev[subject] }));
  }, []);

  const handlePreview = useCallback((resource) => {
    if (!isSignedIn) {
      openSignInPrompt({
        reason: 'preview',
        afterSignIn: () => setPreviewResource(resource),
      });
      return;
    }
    setPreviewResource(resource);
  }, [isSignedIn, openSignInPrompt]);

  const handleDownload = useCallback(async (resource) => {
    if (!isSignedIn) {
      openSignInPrompt({ reason: 'download' });
      return;
    }

    const nextTab = window.open('', '_blank');
    if (nextTab) nextTab.opener = null;

    try {
      const { url } = await getResourceFileUrl(resource._id, { attachment: true });
      if (nextTab) {
        nextTab.location.href = url;
      } else {
        window.location.href = url;
      }
    } catch {
      if (nextTab) nextTab.close();
      alert('Could not open file. Please try again.');
    }
  }, [isSignedIn, openSignInPrompt]);

  // subject is optional — passed when clicking upload from inside a specific subject folder
  const handleUploadClick = useCallback((type, subject = '') => {
    if (!isSignedIn) {
      openSignInPrompt({
        reason: 'upload',
        afterSignIn: () => setUploadModal({ isOpen: true, type, subject }),
      });
    } else {
      setUploadModal({ isOpen: true, type, subject });
    }
  }, [isSignedIn, openSignInPrompt]);

  // ── Upload success ─────────────────────────────────────────────────────────
  const handleUploadSuccess = useCallback(() => {
    if (uploadModal.type === TAB_NOTES) {
      fetchAllNotes();
    }
  }, [uploadModal.type, fetchAllNotes]);

  // ── Total counts ──────────────────────────────────────────────────────────
  const totalNotes = useMemo(
    () => Object.values(notes).reduce((sum, arr) => sum + arr.length, 0),
    [notes]
  );

  // ── Bookmarks & Delete ─────────────────────────────────────────────────────
  const [savedResourceIds, setSavedResourceIds] = useState(new Set());

  useEffect(() => {
    if (!isSignedIn || !firebaseUser) {
      setSavedResourceIds(new Set());
      return;
    }
    let active = true;
    getMyBookmarks()
      .then((list) => {
        if (!active || !Array.isArray(list)) return;
        setSavedResourceIds(new Set(list.filter(Boolean).map(r => r._id)));
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [isSignedIn, firebaseUser]);

  const handleToggleBookmark = useCallback(async (resource) => {
    if (!isSignedIn) {
      openSignInPrompt({ reason: 'bookmark' });
      return;
    }
    const wasBookmarked = savedResourceIds.has(resource._id);
    // Optimistic update
    setSavedResourceIds(prev => {
      const next = new Set(prev);
      if (wasBookmarked) next.delete(resource._id);
      else next.add(resource._id);
      return next;
    });
    try {
      const res = await toggleBookmark(resource._id);
      setSavedResourceIds(prev => {
        const next = new Set(prev);
        if (res.isBookmarked) next.add(resource._id);
        else next.delete(resource._id);
        return next;
      });
    } catch {
      // Revert on failure
      setSavedResourceIds(prev => {
        const next = new Set(prev);
        if (wasBookmarked) next.add(resource._id);
        else next.delete(resource._id);
        return next;
      });
    }
  }, [isSignedIn, openSignInPrompt, savedResourceIds]);

  const handleDelete = useCallback(async (resource) => {
    if (!window.confirm(`Delete "${resource.title}"? This cannot be undone.`)) return;
    try {
      await deleteResource(resource._id);
      setNotes(prev => {
        const updated = {};
        for (const [subject, items] of Object.entries(prev)) {
          updated[subject] = items.filter(r => r._id !== resource._id);
        }
        return updated;
      });
    } catch (err) {
      alert(err.message || 'Failed to delete. Please try again.');
    }
  }, []);

  if (isValidSem && id !== normalizedId) {
    return <Navigate to={`/semester/${normalizedId}`} replace />;
  }

  if (!isValidSem) {
    return <NotFound />;
  }

  // ── Render ─────────────────────────────────────────────────────────────────
  return (
    <Layout>
      {/* Back navigation */}
      <button
        onClick={() => navigate('/')}
        className="flex items-center gap-2 text-textMuted hover:text-foreground transition-colors mb-6 text-sm"
      >
        <ArrowLeft size={18} />
        Back to Dashboard
      </button>

      {/* Page header */}
      <header className="mb-8 flex flex-col sm:flex-row justify-between items-start gap-3">
        <div>
          <h2 className="text-3xl md:text-4xl font-bold text-foreground mb-1">
            Semester {semesterNumber}
          </h2>
          <p className="text-textMuted text-sm">
            Browse and upload notes and question papers for each subject.
          </p>
        </div>
        {/* Summary badges */}
        <div className="flex items-center gap-2 flex-wrap">
          {hasSyllabus && (
            <button
              type="button"
              onClick={handleViewSyllabus}
              className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-full border transition-colors bg-primary/10 text-primaryText border-primary/25 hover:bg-primary/20 cursor-pointer"
              title={`Open SEM ${semesterNumber} Syllabus folder`}
            >
              <ScrollText size={14} />
              View Syllabus
            </button>
          )}
          <span className="bg-primary/10 text-primaryText text-xs font-semibold px-3 py-1.5 rounded-full border border-primary/20">
            {totalNotes} note{totalNotes !== 1 ? 's' : ''}
          </span>
        </div>
      </header>

      {/* Notes View */}
      <section>
        {/* Tab toolbar */}
        <div className="flex items-center justify-between mb-5">
          <h3 className="text-lg font-semibold text-foreground">
            {hasSubjects ? 'Subject Folders' : 'All Notes'}
          </h3>
          <button
            onClick={() => handleUploadClick(TAB_NOTES)}
            className="flex items-center gap-2 bg-primary hover:bg-primaryHover text-white text-sm font-semibold px-4 py-2 rounded-xl transition-colors"
            id="upload-notes-btn"
          >
            <Upload size={16} />
            Upload Notes
          </button>
        </div>

        {loadingNotes ? (
          <div className="flex flex-col items-center gap-3 py-20 text-textMuted">
            <Loader2 className="animate-spin" size={32} />
            <p className="text-sm">Loading notes…</p>
          </div>
        ) : hasSubjects ? (
          /* Subject folder grid */
          <div className="space-y-3">
            {subjects.map(subject => (
              <SubjectFolder
                key={subject}
                subject={subject}
                isOpen={!!openFolders[subject]}
                items={notes[subject] ?? []}
                onToggle={toggleFolder}
                onUploadClick={handleUploadClick}
                savedResourceIds={savedResourceIds}
                currentUid={isSignedIn ? firebaseUser?.uid : null}
                onToggleBookmark={handleToggleBookmark}
                onPreview={handlePreview}
                onDownload={handleDownload}
                onDelete={handleDelete}
              />
            ))}
            {notes['Other']?.length > 0 && (
              <SubjectFolder
                key="Other"
                subject="Other"
                isOpen={!!openFolders['Other']}
                items={notes['Other']}
                onToggle={toggleFolder}
                onUploadClick={handleUploadClick}
                savedResourceIds={savedResourceIds}
                currentUid={isSignedIn ? firebaseUser?.uid : null}
                onToggleBookmark={handleToggleBookmark}
                onPreview={handlePreview}
                onDownload={handleDownload}
                onDelete={handleDelete}
              />
            )}
          </div>
        ) : (
          /* Fallback flat list for semesters without subject config */
          <FlatNotesList
            items={Object.values(notes).flat()}
            savedResourceIds={savedResourceIds}
            isSignedIn={isSignedIn}
            firebaseUser={firebaseUser}
            onToggleBookmark={handleToggleBookmark}
            onPreview={handlePreview}
            onDownload={handleDownload}
            onDelete={handleDelete}
            onUpload={() => handleUploadClick(TAB_NOTES)}
          />
        )}
      </section>

      {/* ── Modals ── */}
      <SemesterUploadModal
        isOpen={uploadModal.isOpen}
        onClose={() => setUploadModal(prev => ({ ...prev, isOpen: false }))}
        onSuccess={handleUploadSuccess}
        semester={id}
        uploadType={uploadModal.type}
        defaultSubject={uploadModal.subject}
      />

      {previewResource && (
        <PDFPreviewModal
          resource={previewResource}
          onClose={() => setPreviewResource(null)}
        />
      )}
    </Layout>
  );
}

// ── Pure presentational sub-components (outside main component for perf) ────

const ResourceRow = memo(function ResourceRow({
  item,
  isBookmarked,
  isOwner,
  onToggleBookmark,
  onPreview,
  onDownload,
  onDelete,
}) {
  return (
    <div className="flex items-center gap-3 p-3 rounded-xl bg-surface border border-border shadow-card hover:bg-surfaceElevated transition-colors group">
      <div className="w-9 h-9 rounded-lg bg-primary/10 flex items-center justify-center flex-shrink-0">
        <FileText className="text-primaryText" size={16} />
      </div>
      <div className="flex-1 min-w-0">
        <p className="font-medium text-foreground text-sm truncate flex items-center gap-1.5">
          {item.isPinned && (
            <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-amber-700 dark:text-amber-300 bg-amber-500/12 px-1.5 py-0.5 rounded border border-amber-500/25 flex-shrink-0">
              <Pin size={10} /> Pinned
            </span>
          )}
          <span className="truncate">{item.title}</span>
        </p>
        <p className="text-xs text-textMuted truncate">{item.description}</p>
        <p className="text-xs text-textMuted/80 mt-0.5">
          {item.fileSize || '—'} &bull; {item.createdAt ? new Date(item.createdAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : 'Unknown date'}
        </p>
      </div>
      <div className="flex items-center gap-1.5 opacity-100 [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100 focus-within:opacity-100 transition-opacity flex-shrink-0">
        <button
          type="button"
          onClick={() => onToggleBookmark(item)}
          className={`p-2 rounded-lg transition-colors ${isBookmarked ? 'bg-primary/15 text-primaryText hover:bg-primary/25' : 'bg-canvas border border-border text-textMuted hover:bg-surfaceElevated hover:text-foreground'}`}
          title={isBookmarked ? 'Remove Bookmark' : 'Save to Library'}
          aria-label={isBookmarked ? `Remove bookmark for ${item.title}` : `Save ${item.title} to Library`}
        >
          <FolderHeart size={15} className={isBookmarked ? 'fill-current' : ''} />
        </button>
        <button
          type="button"
          onClick={() => onPreview(item)}
          className="p-2 rounded-lg bg-primary/10 text-primaryText hover:bg-primary/20 transition-colors"
          title="Preview PDF"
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
        {isOwner && (
          <button
            type="button"
            onClick={() => onDelete(item)}
            className="p-2 rounded-lg bg-red-500/10 text-red-600 dark:text-red-400 hover:bg-red-500/20 transition-colors"
            title="Delete my upload"
            aria-label={`Delete ${item.title}`}
          >
            <Trash2 size={15} />
          </button>
        )}
      </div>
    </div>
  );
});

const SubjectFolder = memo(function SubjectFolder({
  subject,
  isOpen,
  items,
  onToggle,
  onUploadClick,
  savedResourceIds,
  currentUid,
  onToggleBookmark,
  onPreview,
  onDownload,
  onDelete,
}) {
  const count = items.length;

  return (
    <div className="rounded-xl bg-surface border border-border shadow-card overflow-hidden transition-colors">
      <button
        type="button"
        onClick={() => onToggle(subject)}
        className="w-full flex items-center gap-3 px-4 py-3.5 bg-surface hover:bg-surfaceElevated transition-colors text-left"
      >
        {isOpen
          ? <FolderOpen size={20} className="text-primaryText flex-shrink-0" />
          : <Folder size={20} className="text-textMuted flex-shrink-0" />
        }
        <span className="flex-1 font-medium text-foreground text-sm truncate">{subject}</span>
        <span className={`text-xs font-semibold px-2 py-0.5 rounded-full mr-2 flex-shrink-0 ${count > 0
            ? 'bg-primary/10 text-primaryText'
            : 'bg-canvas border border-border text-textMuted'
          }`}>
          {count} file{count !== 1 ? 's' : ''}
        </span>
        {isOpen
          ? <ChevronDown size={16} className="text-textMuted flex-shrink-0" />
          : <ChevronRight size={16} className="text-textMuted flex-shrink-0" />
        }
      </button>

      {isOpen && (
        <div className="border-t border-border bg-canvas p-3 space-y-2">
          {count > 0 ? (
            items.map((item, i) => (
              <ResourceRow
                key={item._id || i}
                item={item}
                isBookmarked={savedResourceIds.has(item._id)}
                isOwner={Boolean(currentUid && item.uploadedBy === currentUid)}
                onToggleBookmark={onToggleBookmark}
                onPreview={onPreview}
                onDownload={onDownload}
                onDelete={onDelete}
              />
            ))
          ) : (
            <div className="py-8 flex flex-col items-center gap-2 text-center">
              <FileText className="text-textMuted opacity-35" size={36} />
              <p className="text-sm text-textMuted">No notes uploaded yet for this subject.</p>
              <button
                type="button"
                onClick={() => onUploadClick(TAB_NOTES, subject)}
                className="mt-1 text-xs text-primaryText font-medium hover:underline"
              >
                Upload the first one →
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
});

function FlatNotesList({
  items,
  savedResourceIds,
  isSignedIn,
  firebaseUser,
  onToggleBookmark,
  onPreview,
  onDownload,
  onDelete,
  onUpload,
}) {
  if (items.length === 0) {
    return (
      <EmptyState
        icon={BookOpen}
        message="No notes uploaded yet."
        sub="Upload notes to get started."
        onUpload={onUpload}
        uploadLabel="Upload Notes"
      />
    );
  }
  return (
    <div className="space-y-2.5">
      {items.map((item, i) => {
        const isBookmarked = savedResourceIds?.has(item._id);
        const isOwner = isSignedIn && firebaseUser && item.uploadedBy === firebaseUser.uid;
        return (
          <div
            key={item._id || i}
            className="flex items-center gap-3 p-4 rounded-xl bg-surface border border-border shadow-card hover:bg-surfaceElevated transition-colors group"
          >
            <div className="w-10 h-10 rounded-lg bg-primary/10 flex items-center justify-center flex-shrink-0">
              <FileText className="text-primaryText" size={18} />
            </div>
            <div className="flex-1 min-w-0">
              <p className="font-semibold text-foreground text-sm truncate flex items-center gap-1.5">
                {item.isPinned && (
                  <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-amber-700 dark:text-amber-300 bg-amber-500/12 px-1.5 py-0.5 rounded border border-amber-500/25 flex-shrink-0">
                    <Pin size={10} /> Pinned
                  </span>
                )}
                <span className="truncate">{item.title}</span>
              </p>
              <p className="text-xs text-textMuted truncate">{item.description}</p>
              <p className="text-xs text-textMuted/80 mt-0.5">
                {item.subject && <span className="text-primaryText mr-2">{item.subject}</span>}
                {item.fileSize || '—'} &bull; {item.createdAt ? new Date(item.createdAt).toLocaleDateString('en-IN') : ''}
              </p>
            </div>
            <div className="flex items-center gap-1.5 opacity-100 [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100 focus-within:opacity-100 transition-opacity flex-shrink-0">
              <button
                type="button"
                onClick={() => onToggleBookmark(item)}
                className={`p-2 rounded-lg transition-colors ${isBookmarked ? 'bg-primary/15 text-primaryText hover:bg-primary/25' : 'bg-canvas border border-border text-textMuted hover:bg-surfaceElevated hover:text-foreground'}`}
                title={isBookmarked ? 'Remove Bookmark' : 'Save to Library'}
              >
                <FolderHeart size={15} className={isBookmarked ? 'fill-current' : ''} />
              </button>
              <button onClick={() => onPreview(item)} className="p-2 rounded-lg bg-primary/10 text-primaryText hover:bg-primary/20 transition-colors" title="Preview"><Eye size={15} /></button>
              <button type="button" onClick={() => onDownload(item)} className="p-2 rounded-lg bg-primary/10 text-primaryText hover:bg-primary/20 transition-colors" title="Download"><Download size={15} /></button>
              {isOwner && (
                <button
                  type="button"
                  onClick={() => onDelete(item)}
                  className="p-2 rounded-lg bg-red-500/10 text-red-600 dark:text-red-400 hover:bg-red-500/20 transition-colors"
                  title="Delete my upload"
                >
                  <Trash2 size={15} />
                </button>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function EmptyState({ icon: Icon, message, sub, onUpload, uploadLabel }) {
  return (
    <div className="flex flex-col items-center gap-3 py-20 text-center">
      <Icon className="text-textMuted opacity-30" size={52} />
      <p className="text-foreground font-medium">{message}</p>
      <p className="text-textMuted text-sm">{sub}</p>
      <button
        onClick={onUpload}
        className="mt-3 flex items-center gap-2 bg-primary hover:bg-primaryHover text-white text-sm font-semibold px-5 py-2.5 rounded-xl transition-colors"
      >
        <Upload size={16} />
        {uploadLabel}
      </button>
    </div>
  );
}
