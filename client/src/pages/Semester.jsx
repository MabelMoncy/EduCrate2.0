import React, { memo, useState, useEffect, useCallback, useMemo } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';
import Layout from '../components/Layout';
import NotFound from './NotFound';
import PDFPreviewModal from '../components/PDFPreviewModal';
import SemesterUploadModal from '../components/SemesterUploadModal';
import ConfirmModal from '../components/ConfirmModal';
import {
  FileText,
  Download,
  Eye,
  Upload,
  BookOpen,
  Folder,
  FolderHeart,
  Trash2,
  Pin,
  ScrollText,
  MoreVertical,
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
import { useToast } from '../context/ToastContext';
import usePageMeta from '../hooks/usePageMeta';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@/components/ui/accordion';
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from '@/components/ui/breadcrumb';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';

const TAB_NOTES = 'notes';

export default function Semester() {
  const { id } = useParams();
  const normalizedId = typeof id === 'string' ? id.toUpperCase() : '';
  const isValidSem = VALID_SEMESTERS.includes(normalizedId);
  const { isSignedIn, openSignInPrompt, firebaseUser } = useAuth();
  const toast = useToast();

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

  const [notes, setNotes] = useState({});
  const [loadingNotes, setLoadingNotes] = useState(false);
  const [previewResource, setPreviewResource] = useState(null);
  const [hasSyllabus, setHasSyllabus] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [uploadModal, setUploadModal] = useState({
    isOpen: false,
    type: TAB_NOTES,
    subject: '',
  });

  const fetchAllNotes = useCallback(async () => {
    if (!isValidSem) return;
    setLoadingNotes(true);
    try {
      const data = await getAllResources({ semester: normalizedId, type: TAB_NOTES });
      const grouped = {};
      subjects.forEach((subject) => { grouped[subject] = []; });
      data.forEach((r) => {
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
      Object.keys(grouped).forEach((subj) => {
        grouped[subj].sort((a, b) => (b.isPinned ? 1 : 0) - (a.isPinned ? 1 : 0));
      });
      setNotes(grouped);
    } catch {
      setNotes({});
    } finally {
      setLoadingNotes(false);
    }
  }, [normalizedId, isValidSem, hasSubjects, subjects]);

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
      toast.error('Could not open file. Please try again.');
    }
  }, [isSignedIn, openSignInPrompt, toast]);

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

  const handleUploadSuccess = useCallback(() => {
    if (uploadModal.type === TAB_NOTES) {
      fetchAllNotes();
    }
  }, [uploadModal.type, fetchAllNotes]);

  const totalNotes = useMemo(
    () => Object.values(notes).reduce((sum, arr) => sum + arr.length, 0),
    [notes]
  );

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
        setSavedResourceIds(new Set(list.filter(Boolean).map((r) => r._id)));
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
    setSavedResourceIds((prev) => {
      const next = new Set(prev);
      if (wasBookmarked) next.delete(resource._id);
      else next.add(resource._id);
      return next;
    });
    try {
      const res = await toggleBookmark(resource._id);
      setSavedResourceIds((prev) => {
        const next = new Set(prev);
        if (res.isBookmarked) next.add(resource._id);
        else next.delete(resource._id);
        return next;
      });
    } catch {
      setSavedResourceIds((prev) => {
        const next = new Set(prev);
        if (wasBookmarked) next.add(resource._id);
        else next.delete(resource._id);
        return next;
      });
    }
  }, [isSignedIn, openSignInPrompt, savedResourceIds]);

  const confirmDelete = useCallback(async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteResource(deleteTarget._id);
      setNotes((prev) => {
        const updated = {};
        for (const [subject, items] of Object.entries(prev)) {
          updated[subject] = items.filter((r) => r._id !== deleteTarget._id);
        }
        return updated;
      });
      toast.success('Note deleted.');
      setDeleteTarget(null);
    } catch (err) {
      toast.error(err.message || 'Failed to delete. Please try again.');
    } finally {
      setDeleting(false);
    }
  }, [deleteTarget, toast]);

  if (isValidSem && id !== normalizedId) {
    return <Navigate to={`/semester/${normalizedId}`} replace />;
  }

  if (!isValidSem) {
    return <NotFound />;
  }

  const allSubjectKeys = [...subjects, ...(notes['Other']?.length > 0 ? ['Other'] : [])];

  return (
    <Layout>
      <TooltipProvider delayDuration={200}>
        {/* Breadcrumb */}
        <Breadcrumb className="mb-4">
          <BreadcrumbList>
            <BreadcrumbItem>
              <BreadcrumbLink asChild>
                <Link to="/">Dashboard</Link>
              </BreadcrumbLink>
            </BreadcrumbItem>
            <BreadcrumbSeparator />
            <BreadcrumbItem>
              <BreadcrumbPage>Semester {semesterNumber}</BreadcrumbPage>
            </BreadcrumbItem>
          </BreadcrumbList>
        </Breadcrumb>

        {/* Page header */}
        <header className="mb-6 pb-5 border-b border-border flex flex-col sm:flex-row justify-between items-start sm:items-end gap-4">
          <div>
            <div className="flex items-center gap-2.5 mb-1">
              <h1 className="text-2xl sm:text-3xl font-bold text-foreground tracking-tight">
                Semester {semesterNumber}
              </h1>
              <Badge variant="outline" className="tabular-nums">
                {totalNotes} note{totalNotes !== 1 ? 's' : ''}
              </Badge>
            </div>
            <p className="text-textMuted text-sm">
              Browse and upload subject-wise lecture notes and study guides.
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {hasSyllabus && (
              <Button asChild variant="secondary" size="sm" className="gap-1.5">
                <Link to={`/syllabus/${normalizedId}`}>
                  <ScrollText size={14} />
                  View Syllabus
                </Link>
              </Button>
            )}
            <Button
              type="button"
              size="sm"
              onClick={() => handleUploadClick(TAB_NOTES)}
              className="gap-1.5"
              id="upload-notes-btn"
            >
              <Upload size={14} />
              Upload Notes
            </Button>
          </div>
        </header>

        {/* Notes View */}
        <section>
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-semibold text-foreground">
              {hasSubjects ? 'Subject Folders' : 'All Notes'}
            </h2>
          </div>

          {loadingNotes ? (
            <div className="space-y-3">
              {[0, 1, 2, 3, 4].map((idx) => (
                <Card key={idx} className="p-4 flex items-center justify-between">
                  <div className="flex items-center gap-3 flex-1">
                    <Skeleton className="h-5 w-5 rounded" />
                    <Skeleton className="h-4 w-56" />
                  </div>
                  <Skeleton className="h-5 w-16 rounded-full" />
                </Card>
              ))}
            </div>
          ) : hasSubjects ? (
            <Accordion type="multiple" className="space-y-2.5">
              {allSubjectKeys.map((subject) => {
                const items = notes[subject] ?? [];
                const count = items.length;
                return (
                  <AccordionItem
                    key={subject}
                    value={subject}
                    className="rounded-xl bg-card border border-border shadow-card overflow-hidden px-0"
                  >
                    <AccordionTrigger className="px-4 py-3.5 hover:no-underline hover:bg-accent/50 transition-colors">
                      <div className="flex items-center gap-3 flex-1 min-w-0 pr-3 text-left">
                        <Folder size={18} className="text-primaryText flex-shrink-0" />
                        <span className="font-medium text-foreground text-sm truncate flex-1">
                          {subject}
                        </span>
                        <Badge
                          variant={count > 0 ? 'secondary' : 'outline'}
                          className="text-[11px] tabular-nums shrink-0"
                        >
                          {count} file{count !== 1 ? 's' : ''}
                        </Badge>
                      </div>
                    </AccordionTrigger>

                    <AccordionContent className="pb-0 border-t border-border bg-canvas/50">
                      {count > 0 ? (
                        <div className="divide-y divide-border">
                          {items.map((item, i) => (
                            <ResourceRow
                              key={item._id || i}
                              item={item}
                              isBookmarked={savedResourceIds.has(item._id)}
                              isOwner={Boolean(isSignedIn && firebaseUser?.uid && item.uploadedBy === firebaseUser.uid)}
                              onToggleBookmark={handleToggleBookmark}
                              onPreview={handlePreview}
                              onDownload={handleDownload}
                              onDelete={setDeleteTarget}
                            />
                          ))}
                        </div>
                      ) : (
                        <div className="py-8 px-4 flex flex-col items-center gap-2 text-center">
                          <FileText className="text-textMuted opacity-35" size={32} />
                          <p className="text-sm text-textMuted">No notes uploaded yet for this subject.</p>
                          <Button
                            type="button"
                            variant="link"
                            size="sm"
                            onClick={() => handleUploadClick(TAB_NOTES, subject)}
                            className="h-auto p-0 text-xs"
                          >
                            Upload the first one →
                          </Button>
                        </div>
                      )}
                    </AccordionContent>
                  </AccordionItem>
                );
              })}
            </Accordion>
          ) : (
            <FlatNotesList
              items={Object.values(notes).flat()}
              savedResourceIds={savedResourceIds}
              isSignedIn={isSignedIn}
              firebaseUser={firebaseUser}
              onToggleBookmark={handleToggleBookmark}
              onPreview={handlePreview}
              onDownload={handleDownload}
              onDelete={setDeleteTarget}
              onUpload={() => handleUploadClick(TAB_NOTES)}
            />
          )}
        </section>
      </TooltipProvider>

      <SemesterUploadModal
        isOpen={uploadModal.isOpen}
        onClose={() => setUploadModal((prev) => ({ ...prev, isOpen: false }))}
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

      <ConfirmModal
        isOpen={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={confirmDelete}
        title="Delete Note?"
        description={
          deleteTarget
            ? `Delete "${deleteTarget.title}"? This action cannot be undone.`
            : ''
        }
        confirmLabel="Delete"
        variant="danger"
        busy={deleting}
      />
    </Layout>
  );
}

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
    <div className="flex items-center gap-3 px-4 py-3 bg-card hover:bg-accent/40 transition-colors group">
      <div className="w-8 h-8 rounded-md bg-secondary flex items-center justify-center flex-shrink-0">
        <FileText className="text-primaryText" size={15} />
      </div>
      <button
        type="button"
        onClick={() => onPreview(item)}
        className="flex-1 min-w-0 text-left"
      >
        <p className="font-medium text-foreground text-sm truncate flex items-center gap-1.5">
          {item.isPinned && (
            <Badge variant="brass" className="gap-1 text-[10px] px-1.5 py-0 shrink-0">
              <Pin size={9} /> Pinned
            </Badge>
          )}
          <span className="truncate">{item.title}</span>
        </p>
        {item.description && (
          <p className="text-xs text-textMuted truncate">{item.description}</p>
        )}
        <p className="text-[11px] text-textMuted mt-0.5 tabular-nums">
          {item.fileSize || '—'} &bull;{' '}
          {item.createdAt
            ? new Date(item.createdAt).toLocaleDateString('en-IN', {
                day: '2-digit',
                month: 'short',
                year: 'numeric',
              })
            : 'Unknown date'}
        </p>
      </button>

      {/* Desktop Action Buttons */}
      <div className="hidden sm:flex items-center gap-1 flex-shrink-0">
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              onClick={() => onToggleBookmark(item)}
              className={isBookmarked ? 'text-primaryText bg-secondary' : 'text-textMuted'}
              aria-label={isBookmarked ? `Remove bookmark for ${item.title}` : `Save ${item.title} to Library`}
            >
              <FolderHeart size={15} className={isBookmarked ? 'fill-current' : ''} />
            </Button>
          </TooltipTrigger>
          <TooltipContent>{isBookmarked ? 'Remove Bookmark' : 'Save to Library'}</TooltipContent>
        </Tooltip>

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
          <TooltipContent>Preview PDF</TooltipContent>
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

        {isOwner && (
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                onClick={() => onDelete(item)}
                className="text-textMuted hover:text-destructive hover:bg-destructive/10"
                aria-label={`Delete ${item.title}`}
              >
                <Trash2 size={15} />
              </Button>
            </TooltipTrigger>
            <TooltipContent>Delete Upload</TooltipContent>
          </Tooltip>
        )}
      </div>

      {/* Mobile Overflow Menu */}
      <div className="sm:hidden shrink-0">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button type="button" variant="ghost" size="icon-sm" aria-label={`Actions for ${item.title}`}>
              <MoreVertical size={16} />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onClick={() => onPreview(item)}>
              <Eye size={14} className="mr-2" /> Preview PDF
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => onDownload(item)}>
              <Download size={14} className="mr-2" /> Download
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => onToggleBookmark(item)}>
              <FolderHeart size={14} className="mr-2" />
              {isBookmarked ? 'Remove Bookmark' : 'Save to Library'}
            </DropdownMenuItem>
            {isOwner && (
              <DropdownMenuItem
                onClick={() => onDelete(item)}
                className="text-destructive focus:text-destructive"
              >
                <Trash2 size={14} className="mr-2" /> Delete
              </DropdownMenuItem>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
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
      <Card className="py-16 px-4 flex flex-col items-center gap-3 text-center">
        <BookOpen className="text-textMuted opacity-30" size={44} />
        <p className="text-foreground font-semibold">No notes uploaded yet.</p>
        <p className="text-textMuted text-sm">Upload notes to get started.</p>
        <Button type="button" onClick={onUpload} className="mt-2 gap-2">
          <Upload size={15} />
          Upload Notes
        </Button>
      </Card>
    );
  }
  return (
    <Card className="divide-y divide-border overflow-hidden">
      {items.map((item, i) => (
        <ResourceRow
          key={item._id || i}
          item={item}
          isBookmarked={savedResourceIds?.has(item._id)}
          isOwner={Boolean(isSignedIn && firebaseUser && item.uploadedBy === firebaseUser.uid)}
          onToggleBookmark={onToggleBookmark}
          onPreview={onPreview}
          onDownload={onDownload}
          onDelete={onDelete}
        />
      ))}
    </Card>
  );
}
