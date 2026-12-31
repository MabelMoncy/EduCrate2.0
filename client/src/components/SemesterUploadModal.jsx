import React, { useState, useEffect, useId } from 'react';
import {
  X,
  Upload,
  Loader2,
  BookOpen,
  FileQuestion,
  ChevronDown,
  FileText,
  Trash2,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';
import { uploadResource, uploadNotesBatch, MAX_BULK_NOTES_FILES } from '../lib/api';
import { deriveTitleFromFilename, getFileFingerprint } from '../lib/bulkNotesUtils';
import { getSubjectsForSemester, VALID_SEMESTERS } from '../lib/semesterData';

const MAX_FILE_SIZE_MB = Number(import.meta.env.VITE_MAX_UPLOAD_MB) || 50;
const MAX_FILE_SIZE_BYTES = MAX_FILE_SIZE_MB * 1024 * 1024;

let nextLocalFileId = 1;
const createLocalFileId = () => `note-file-${Date.now()}-${nextLocalFileId++}`;

/**
 * SemesterUploadModal
 *
 * Context-aware upload modal supporting bulk upload (up to 10 PDFs at a time)
 * for study notes into a single selected semester and subject.
 *
 * Props:
 *  isOpen              — boolean
 *  onClose             — () => void
 *  onSuccess           — () => void   called after one or more files succeed
 *  semester            — string  e.g. 'S4'  — locked unless allowSemesterSelect is true
 *  uploadType          — 'notes' | 'pyq'   — bulk upload active only for 'notes'
 *  defaultSubject      — string  pre-selected subject passed from folder context
 *  allowSemesterSelect — boolean allows choosing semester (used in Admin panel)
 */
export default function SemesterUploadModal({
  isOpen,
  onClose,
  onSuccess,
  semester = 'S4',
  uploadType = 'notes',
  defaultSubject = '',
  allowSemesterSelect = false,
  isAdmin = false,
}) {
  const formId = useId();
  const isNotes = uploadType === 'notes';
  const maxFiles = isNotes ? MAX_BULK_NOTES_FILES : 1;

  const resolveInitialSemester = () =>
    VALID_SEMESTERS.includes(semester) ? semester : VALID_SEMESTERS[0];

  const resolveInitialSubject = (sem, preferredSubject = '') => {
    const list = getSubjectsForSemester(sem);
    return preferredSubject && list.includes(preferredSubject)
      ? preferredSubject
      : (list[0] ?? '');
  };

  const [selectedSemester, setSelectedSemester] = useState(resolveInitialSemester);
  const [subject, setSubject] = useState(() =>
    resolveInitialSubject(resolveInitialSemester(), defaultSubject)
  );
  const [fileItems, setFileItems] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [dragOver, setDragOver] = useState(false);

  const activeSemester = allowSemesterSelect ? selectedSemester : semester;
  const subjects = getSubjectsForSemester(activeSemester);

  // Reset form whenever the modal opens or external semester/subject context changes
  useEffect(() => {
    if (isOpen) {
      const initSem = VALID_SEMESTERS.includes(semester) ? semester : VALID_SEMESTERS[0];
      setSelectedSemester(initSem);
      setSubject(resolveInitialSubject(initSem, defaultSubject));
      setFileItems([]);
      setError(null);
      setLoading(false);
      setDragOver(false);
    }
  }, [isOpen, semester, defaultSubject]);

  if (!isOpen) return null;

  // ── Derived state & labels ─────────────────────────────────────────────────

  const semesterLabel = `Semester ${activeSemester.replace('S', '')}`;
  const typeLabel = isNotes ? 'Notes' : 'PYQ';
  const TypeIcon = isNotes ? BookOpen : FileQuestion;
  const typeBadgeCls = isNotes
    ? 'bg-primary/10 text-primaryText border-primary/25'
    : 'bg-amber-500/12 text-amber-700 dark:text-amber-300 border-amber-500/25';

  const hasUploadedAny = fileItems.some((it) => it.status === 'done');
  const pendingItems = fileItems.filter((it) => it.status !== 'done');
  const failedItems = fileItems.filter((it) => it.status === 'error');
  const isContextLocked = loading || hasUploadedAny;
  const canAddMoreFiles = !loading && fileItems.length < maxFiles;

  // ── Event handlers ─────────────────────────────────────────────────────────

  const handleSemesterChange = (e) => {
    const nextSem = e.target.value;
    setSelectedSemester(nextSem);
    setSubject(resolveInitialSubject(nextSem));
    setError(null);
  };

  const handleSubjectChange = (e) => {
    setSubject(e.target.value);
    setError(null);
  };

  const applyFiles = (incomingList) => {
    if (!incomingList || incomingList.length === 0 || loading) return;

    const incoming = Array.from(incomingList);
    const warnings = [];
    const existingFingerprints = new Set(
      fileItems.map((it) => getFileFingerprint(it.file))
    );

    const validNewItems = [];

    for (const file of incoming) {
      const isPdf =
        file.type === 'application/pdf' ||
        (!file.type && file.name.toLowerCase().endsWith('.pdf'));

      if (!isPdf) {
        warnings.push(`"${file.name}" was skipped (only PDF files are allowed).`);
        continue;
      }

      if (file.size > MAX_FILE_SIZE_BYTES) {
        warnings.push(
          `"${file.name}" exceeds the ${MAX_FILE_SIZE_MB} MB limit and was skipped.`
        );
        continue;
      }

      const fp = getFileFingerprint(file);
      if (isNotes && existingFingerprints.has(fp)) {
        continue;
      }

      existingFingerprints.add(fp);
      validNewItems.push({
        id: createLocalFileId(),
        file,
        title: deriveTitleFromFilename(file.name),
        description: '',
        status: 'idle',
        error: null,
      });
    }

    if (!isNotes) {
      if (validNewItems.length > 0) {
        setFileItems([validNewItems[0]]);
      }
      setError(warnings[0] || null);
      return;
    }

    const remainingSlots = maxFiles - fileItems.length;
    if (remainingSlots <= 0) {
      setError(`You can upload at most ${maxFiles} PDF notes at a time.`);
      return;
    }

    const accepted = validNewItems.slice(0, remainingSlots);
    if (validNewItems.length > remainingSlots) {
      warnings.push(
        `Maximum ${maxFiles} PDFs allowed per upload. Extra files were skipped.`
      );
    }

    if (accepted.length > 0) {
      setFileItems((prev) => [...prev, ...accepted]);
    }

    setError(warnings.length > 0 ? warnings.join(' ') : null);
  };

  const handleFileInput = (e) => {
    applyFiles(e.target.files);
    e.target.value = '';
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setDragOver(false);
    if (!canAddMoreFiles) {
      if (!loading && fileItems.length >= maxFiles) {
        setError(`You can upload at most ${maxFiles} PDF notes at a time.`);
      }
      return;
    }
    applyFiles(e.dataTransfer.files);
  };

  const handleItemFieldChange = (id, field, value) => {
    setFileItems((prev) =>
      prev.map((it) => (it.id === id ? { ...it, [field]: value } : it))
    );
    setError(null);
  };

  const handleRemoveItem = (id) => {
    if (loading) return;
    setFileItems((prev) => prev.filter((it) => it.id !== id));
    setError(null);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (fileItems.length === 0 || pendingItems.length === 0) {
      setError('Please select at least one PDF file to upload.');
      return;
    }
    if (!subject || !subject.trim()) {
      setError('Please select a subject.');
      return;
    }

    const missingTitleItem = pendingItems.find((it) => !it.title.trim());
    if (missingTitleItem) {
      setError(`Title is required for "${missingTitleItem.file.name}".`);
      return;
    }

    setLoading(true);
    setError(null);

    if (!isNotes) {
      const single = pendingItems[0];
      try {
        const data = new FormData();
        data.append('title', single.title.trim());
        data.append('description', single.description.trim());
        data.append('semester', activeSemester);
        data.append('subject', subject);
        data.append('type', uploadType);
        data.append('file', single.file);

        await uploadResource(data, { adminUpload: isAdmin });
        onSuccess();
        onClose();
      } catch (err) {
        setError(err.message || 'Upload failed. Please try again.');
      } finally {
        setLoading(false);
      }
      return;
    }

    try {
      const batchResult = await uploadNotesBatch({
        semester: activeSemester,
        subject,
        items: pendingItems,
        adminUpload: isAdmin,
        onItemStatus: (itemId, patch) => {
          setFileItems((prev) =>
            prev.map((it) => (it.id === itemId ? { ...it, ...patch } : it))
          );
        },
      });

      if (batchResult.uploadedCount > 0) {
        onSuccess();
      }

      if (batchResult.failedCount === 0) {
        onClose();
      } else {
        const firstErr =
          batchResult.results.find((r) => r.status === 'error')?.error ||
          'One or more files failed to upload.';

        if (batchResult.uploadedCount > 0) {
          setError(
            `${batchResult.uploadedCount} note${batchResult.uploadedCount > 1 ? 's' : ''} uploaded, ${batchResult.failedCount} failed. Fix or remove failed files below, or retry.`
          );
        } else {
          setError(firstErr);
        }
      }
    } catch (err) {
      setError(err.message || 'Bulk upload failed. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  // ── Render ─────────────────────────────────────────────────────────────────

  const renderStatusBadge = (item) => {
    switch (item.status) {
      case 'watermarking':
        return (
          <span className="inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-full bg-primary/10 text-primaryText">
            <Loader2 size={11} className="animate-spin" />
            Preparing…
          </span>
        );
      case 'uploading':
        return (
          <span className="inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-full bg-primary/10 text-primaryText">
            <Loader2 size={11} className="animate-spin" />
            Uploading…
          </span>
        );
      case 'done':
        return (
          <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full bg-emerald-500/12 text-emerald-700 dark:text-emerald-300">
            <CheckCircle2 size={11} />
            Uploaded
          </span>
        );
      case 'error':
        return (
          <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full bg-red-500/12 text-red-700 dark:text-red-300">
            <AlertCircle size={11} />
            Failed
          </span>
        );
      default:
        return (
          <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-canvas border border-border text-textMuted">
            Ready
          </span>
        );
    }
  };

  const submitLabel = () => {
    if (loading) {
      return pendingItems.length > 1
        ? `Uploading ${pendingItems.length} Notes…`
        : 'Uploading…';
    }
    if (failedItems.length > 0 && hasUploadedAny) {
      return `Retry Failed (${failedItems.length})`;
    }
    if (isNotes && pendingItems.length > 1) {
      return `Upload ${pendingItems.length} Notes`;
    }
    return `Upload ${typeLabel}`;
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 dark:bg-black/70 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="sem-upload-modal-title"
    >
      <div className="bg-surface border border-border rounded-2xl w-full max-w-xl shadow-2xl flex flex-col max-h-[90vh]">
        {/* ── Header ── */}
        <div className="flex items-start justify-between p-6 border-b border-border flex-shrink-0">
          <div>
            <h2
              id="sem-upload-modal-title"
              className="text-xl font-bold text-foreground mb-1"
            >
              Upload {typeLabel}
            </h2>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-xs font-medium px-2.5 py-1 rounded-full bg-primary/10 text-primaryText border border-primary/25">
                {semesterLabel}
              </span>
              <span
                className={`text-xs font-medium px-2.5 py-1 rounded-full border flex items-center gap-1.5 ${typeBadgeCls}`}
              >
                <TypeIcon size={11} />
                {typeLabel}
              </span>
              {isNotes && (
                <span className="text-xs font-medium px-2.5 py-1 rounded-full bg-canvas border border-border text-textSecondary">
                  Up to {MAX_BULK_NOTES_FILES} PDFs
                </span>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={loading}
            className="text-textMuted hover:text-foreground transition-colors p-1 -mt-1 -mr-1 rounded-lg hover:bg-surfaceElevated disabled:opacity-40"
            aria-label="Close modal"
          >
            <X size={20} />
          </button>
        </div>

        {/* ── Scrollable body ── */}
        <div className="overflow-y-auto flex-1 p-6">
          {error && (
            <div
              role="alert"
              className="mb-5 p-3.5 bg-red-500/10 border border-red-500/25 text-red-700 dark:text-red-400 text-sm rounded-xl flex items-start gap-2"
            >
              <AlertCircle size={16} className="text-red-500 mt-0.5 flex-shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <form id={formId} onSubmit={handleSubmit} noValidate className="space-y-5">
            {/* Optional Semester selector (Admin Manage Resources view) */}
            {allowSemesterSelect && (
              <div>
                <label
                  htmlFor="sem-select"
                  className="block text-sm font-medium text-textSecondary mb-1.5"
                >
                  Semester <span className="text-red-500">*</span>
                </label>
                <div className="relative">
                  <select
                    id="sem-select"
                    value={selectedSemester}
                    onChange={handleSemesterChange}
                    disabled={isContextLocked}
                    className="w-full bg-canvas border border-border rounded-xl px-4 py-2.5 text-foreground focus:outline-none focus:border-primary focus:bg-surface focus:ring-1 focus:ring-primary/30 transition-colors appearance-none pr-10 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
                  >
                    {VALID_SEMESTERS.map((sem) => (
                      <option key={sem} value={sem}>
                        Semester {sem.replace('S', '')} ({sem})
                      </option>
                    ))}
                  </select>
                  <ChevronDown
                    size={16}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-textMuted pointer-events-none"
                  />
                </div>
              </div>
            )}

            {/* Single Target Subject for this batch */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label
                  htmlFor="sem-subject"
                  className="block text-sm font-medium text-textSecondary"
                >
                  Subject <span className="text-red-500">*</span>
                </label>
                {isNotes && (
                  <span className="text-xs text-textMuted">
                    Applies to all files in this upload
                  </span>
                )}
              </div>
              {subjects.length > 0 ? (
                <div className="relative">
                  <select
                    id="sem-subject"
                    name="subject"
                    value={subject}
                    onChange={handleSubjectChange}
                    disabled={isContextLocked}
                    required
                    className="w-full bg-canvas border border-border rounded-xl px-4 py-2.5 text-foreground focus:outline-none focus:border-primary focus:bg-surface focus:ring-1 focus:ring-primary/30 transition-colors appearance-none pr-10 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
                  >
                    {subjects.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                  <ChevronDown
                    size={16}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-textMuted pointer-events-none"
                  />
                </div>
              ) : (
                <input
                  id="sem-subject"
                  type="text"
                  name="subject"
                  required
                  maxLength={120}
                  value={subject}
                  disabled={isContextLocked}
                  onChange={handleSubjectChange}
                  placeholder="Enter subject name"
                  className="w-full bg-canvas border border-border rounded-xl px-4 py-2.5 text-foreground placeholder:text-textMuted focus:outline-none focus:border-primary focus:bg-surface focus:ring-1 focus:ring-primary/30 transition-colors disabled:opacity-60"
                />
              )}
            </div>

            {/* File drop zone */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-sm font-medium text-textSecondary">
                  PDF {isNotes ? 'Files' : 'File'} <span className="text-red-500">*</span>
                  <span className="ml-2 text-xs text-textMuted font-normal">
                    (PDF only, max {MAX_FILE_SIZE_MB} MB each)
                  </span>
                </label>
                {isNotes && (
                  <span
                    className={`text-xs font-semibold ${
                      fileItems.length >= maxFiles ? 'text-primaryText' : 'text-textMuted'
                    }`}
                  >
                    {fileItems.length} / {maxFiles} selected
                  </span>
                )}
              </div>

              {canAddMoreFiles && (
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragOver(true);
                  }}
                  onDragLeave={() => setDragOver(false)}
                  onDrop={handleDrop}
                  className={`relative border-2 border-dashed rounded-xl p-5 text-center transition-all ${
                    dragOver
                      ? 'border-primary bg-primary/5'
                      : 'border-borderStrong bg-canvas hover:border-primary/50 hover:bg-surfaceElevated'
                  }`}
                >
                  <input
                    id="sem-file"
                    type="file"
                    name="file"
                    accept=".pdf,application/pdf"
                    multiple={isNotes}
                    onChange={handleFileInput}
                    className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                  />
                  <Upload className="mx-auto mb-2 text-textMuted" size={26} />
                  <p className="text-sm text-textSecondary">
                    <span className="text-primaryText font-medium">
                      {fileItems.length > 0 ? 'Add more PDFs' : 'Click to browse'}
                    </span>{' '}
                    or drag & drop
                  </p>
                  <p className="text-xs text-textMuted mt-1">
                    {isNotes
                      ? fileItems.length > 0
                        ? `You can add ${maxFiles - fileItems.length} more PDF${maxFiles - fileItems.length > 1 ? 's' : ''}`
                        : `Select 1 to ${maxFiles} PDF study notes for this subject`
                      : 'PDF file only'}
                  </p>
                </div>
              )}
            </div>

            {/* Queued files list with per-file Title, optional Description, and Status */}
            {fileItems.length > 0 && (
              <div className="space-y-3">
                {fileItems.map((item, idx) => {
                  const isItemLocked =
                    loading ||
                    item.status === 'done' ||
                    item.status === 'watermarking' ||
                    item.status === 'uploading';

                  return (
                    <div
                      key={item.id}
                      className={`rounded-xl border p-3.5 space-y-2.5 transition-colors ${
                        item.status === 'done'
                          ? 'border-emerald-500/35 bg-emerald-500/5'
                          : item.status === 'error'
                            ? 'border-red-500/35 bg-red-500/5'
                            : 'border-border bg-canvas'
                      }`}
                    >
                      {/* File header row */}
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <div className="w-7 h-7 rounded-lg bg-primary/10 flex items-center justify-center flex-shrink-0">
                            <FileText size={14} className="text-primaryText" />
                          </div>
                          <div className="min-w-0">
                            <p className="text-xs font-medium text-foreground truncate">
                              {isNotes ? `${idx + 1}. ` : ''}
                              {item.file.name}
                            </p>
                            <p className="text-[11px] text-textMuted">
                              {(item.file.size / (1024 * 1024)).toFixed(2)} MB
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 flex-shrink-0">
                          {renderStatusBadge(item)}
                          {!loading && item.status !== 'done' && (
                            <button
                              type="button"
                              onClick={() => handleRemoveItem(item.id)}
                              className="p-1.5 rounded-lg text-textMuted hover:text-red-600 dark:hover:text-red-400 hover:bg-red-500/10 transition-colors"
                              aria-label={`Remove ${item.file.name}`}
                              title="Remove file"
                            >
                              <Trash2 size={14} />
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Per-file editable Title & optional Description */}
                      <div className="space-y-2">
                        <div>
                          <label
                            htmlFor={`title-${item.id}`}
                            className="sr-only"
                          >
                            Title for {item.file.name}
                          </label>
                          <input
                            id={`title-${item.id}`}
                            type="text"
                            required
                            maxLength={200}
                            disabled={isItemLocked}
                            value={item.title}
                            onChange={(e) =>
                              handleItemFieldChange(item.id, 'title', e.target.value)
                            }
                            placeholder="Note title (e.g. Module 1 — CPU Scheduling) *"
                            className="w-full bg-surface border border-border rounded-lg px-3 py-2 text-sm text-foreground placeholder:text-textMuted focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary/30 transition-colors disabled:opacity-60"
                          />
                        </div>
                        <div>
                          <label
                            htmlFor={`desc-${item.id}`}
                            className="sr-only"
                          >
                            Description for {item.file.name}
                          </label>
                          <input
                            id={`desc-${item.id}`}
                            type="text"
                            maxLength={1000}
                            disabled={isItemLocked}
                            value={item.description}
                            onChange={(e) =>
                              handleItemFieldChange(item.id, 'description', e.target.value)
                            }
                            placeholder="Short description (optional)"
                            className="w-full bg-surface border border-border rounded-lg px-3 py-1.5 text-xs text-foreground placeholder:text-textMuted focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary/30 transition-colors disabled:opacity-60"
                          />
                        </div>
                      </div>

                      {item.status === 'error' && item.error && (
                        <p className="text-xs text-red-600 dark:text-red-400 flex items-start gap-1.5 pt-0.5">
                          <AlertCircle size={13} className="mt-0.5 flex-shrink-0" />
                          <span>{item.error}</span>
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </form>
        </div>

        {/* ── Footer ── */}
        <div className="p-6 border-t border-border flex-shrink-0 flex items-center gap-3">
          {hasUploadedAny && !loading && (
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-3 rounded-xl border border-border text-sm font-semibold text-foreground hover:bg-surfaceElevated transition-colors"
            >
              Done
            </button>
          )}
          <button
            type="submit"
            form={formId}
            disabled={loading || pendingItems.length === 0}
            className="flex-1 bg-primary text-white font-semibold py-3 rounded-xl hover:bg-primaryHover transition-all shadow-lg shadow-primary/25 disabled:opacity-50 disabled:cursor-not-allowed flex justify-center items-center gap-2"
          >
            {loading ? (
              <>
                <Loader2 className="animate-spin" size={18} />
                {submitLabel()}
              </>
            ) : (
              <>
                <Upload size={18} />
                {submitLabel()}
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
