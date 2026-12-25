import React, { useState, useId } from 'react';
import {
  Loader2,
  X,
  CheckCircle,
  Upload,
  FileQuestion,
  ChevronDown,
  FileText,
  Trash2,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';
import { getSubjectsForSemester, VALID_SEMESTERS } from '../lib/semesterData';
import { uploadPYQ, uploadPYQBatch, MAX_BULK_PYQ_FILES } from '../lib/api';
import {
  deriveTitleFromFilename,
  extractYearFromFilename,
  getFileFingerprint,
  MIN_PYQ_YEAR,
  MAX_PYQ_YEAR,
} from '../lib/bulkNotesUtils';

const MAX_FILE_SIZE_MB = Number(import.meta.env.VITE_MAX_UPLOAD_MB) || 50;
const MAX_FILE_SIZE_BYTES = MAX_FILE_SIZE_MB * 1024 * 1024;

let nextLocalPyqFileId = 1;
const createLocalPyqFileId = () => `pyq-file-${Date.now()}-${nextLocalPyqFileId++}`;

export default function PYQUploadModal({
  onClose,
  onSuccess,
  isAdmin = false,
  defaultSemester = 'S1',
  defaultYear = '',
  defaultSubject = '',
  initialData = null,
}) {
  const formId = useId();
  const isResubmit = Boolean(initialData);
  const maxFiles = isResubmit ? 1 : MAX_BULK_PYQ_FILES;

  const resolvedInitialSemester = VALID_SEMESTERS.includes(
    initialData?.semester || defaultSemester
  )
    ? initialData?.semester || defaultSemester
    : VALID_SEMESTERS[0];

  const [semester, setSemester] = useState(resolvedInitialSemester);
  const [subject, setSubject] = useState(
    () => initialData?.subject || defaultSubject || ''
  );
  const [defaultBatchYear, setDefaultBatchYear] = useState(() =>
    String(initialData?.year || defaultYear || new Date().getFullYear())
  );
  const [fileItems, setFileItems] = useState([]);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState(null);
  const [dragOver, setDragOver] = useState(false);
  const [showSuccess, setShowSuccess] = useState(false);
  const [completedCount, setCompletedCount] = useState(0);

  const configuredSubjects = getSubjectsForSemester(semester);
  const subjectsForSemester =
    isResubmit && initialData?.subject && !configuredSubjects.includes(initialData.subject)
      ? [initialData.subject, ...configuredSubjects]
      : configuredSubjects;

  const hasUploadedAny = fileItems.some((it) => it.status === 'done');
  const pendingItems = fileItems.filter((it) => it.status !== 'done');
  const failedItems = fileItems.filter((it) => it.status === 'error');
  const isContextLocked = uploading || hasUploadedAny;
  const canAddMoreFiles = !uploading && fileItems.length < maxFiles;

  const semesterLabel = `Semester ${semester.replace('S', '')}`;

  const handleSemesterChange = (e) => {
    const nextSem = e.target.value;
    setSemester(nextSem);
    const nextList = getSubjectsForSemester(nextSem);
    setSubject((prev) => (nextList.includes(prev) ? prev : ''));
    setError(null);
  };

  const handleSubjectChange = (e) => {
    setSubject(e.target.value);
    setError(null);
  };

  const handleDefaultYearChange = (e) => {
    setDefaultBatchYear(e.target.value);
    setError(null);
  };

  const applyFiles = (incomingList) => {
    if (!incomingList || incomingList.length === 0 || uploading) return;

    const incoming = Array.from(incomingList);
    const warnings = [];
    const existingFingerprints = new Set(
      fileItems.map((it) => getFileFingerprint(it.file))
    );

    const validNewItems = [];
    const fallbackYear =
      defaultBatchYear.trim() || String(new Date().getFullYear());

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
      if (!isResubmit && existingFingerprints.has(fp)) {
        continue;
      }

      existingFingerprints.add(fp);

      const autoTitle = deriveTitleFromFilename(file.name, 'Untitled PYQ');
      const autoYear = extractYearFromFilename(file.name, fallbackYear);

      validNewItems.push({
        id: createLocalPyqFileId(),
        file,
        title:
          isResubmit && initialData?.title?.trim()
            ? initialData.title.trim()
            : autoTitle,
        year:
          isResubmit && initialData?.year
            ? String(initialData.year)
            : autoYear,
        description:
          isResubmit && typeof initialData?.description === 'string'
            ? initialData.description
            : '',
        status: 'idle',
        error: null,
      });
    }

    if (isResubmit) {
      if (validNewItems.length > 0) {
        setFileItems([validNewItems[0]]);
      }
      setError(warnings[0] || null);
      return;
    }

    const remainingSlots = maxFiles - fileItems.length;
    if (remainingSlots <= 0) {
      setError(`You can upload at most ${maxFiles} PYQ PDFs at a time.`);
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
      if (!uploading && fileItems.length >= maxFiles) {
        setError(`You can upload at most ${maxFiles} PYQ PDFs at a time.`);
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
    if (uploading) return;
    setFileItems((prev) => prev.filter((it) => it.id !== id));
    setError(null);
  };

  const handleUpload = async (e) => {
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

    const invalidYearItem = pendingItems.find((it) => {
      const parsed = Number.parseInt(String(it.year ?? ''), 10);
      return !Number.isInteger(parsed) || parsed < MIN_PYQ_YEAR || parsed > MAX_PYQ_YEAR;
    });
    if (invalidYearItem) {
      setError(
        `Valid exam year (${MIN_PYQ_YEAR}–${MAX_PYQ_YEAR}) is required for "${invalidYearItem.file.name}".`
      );
      return;
    }

    setUploading(true);
    setError(null);

    if (isResubmit) {
      const single = pendingItems[0];
      setFileItems((prev) =>
        prev.map((it) =>
          it.id === single.id ? { ...it, status: 'uploading', error: null } : it
        )
      );
      try {
        const data = new FormData();
        data.append('semester', semester);
        data.append('subject', subject);
        data.append('year', String(Number.parseInt(String(single.year), 10)));
        data.append('title', single.title.trim());
        data.append('description', (single.description || '').trim());
        if (initialData?._id) {
          data.append('replacesId', initialData._id);
        }
        data.append('file', single.file);

        await uploadPYQ(data, { adminUpload: isAdmin });
        setFileItems((prev) =>
          prev.map((it) =>
            it.id === single.id ? { ...it, status: 'done', error: null } : it
          )
        );
        setCompletedCount(1);
        if (onSuccess) onSuccess();
        setShowSuccess(true);
      } catch (err) {
        const msg = err.message || 'Failed to upload PYQ.';
        setFileItems((prev) =>
          prev.map((it) =>
            it.id === single.id ? { ...it, status: 'error', error: msg } : it
          )
        );
        setError(msg);
      } finally {
        setUploading(false);
      }
      return;
    }

    try {
      const previouslyDoneCount = fileItems.filter((it) => it.status === 'done').length;
      const batchResult = await uploadPYQBatch({
        semester,
        subject,
        items: pendingItems,
        adminUpload: isAdmin,
        onItemStatus: (itemId, patch) => {
          setFileItems((prev) =>
            prev.map((it) => (it.id === itemId ? { ...it, ...patch } : it))
          );
        },
      });

      if (batchResult.uploadedCount > 0 && onSuccess) {
        onSuccess();
      }

      if (batchResult.failedCount === 0) {
        setCompletedCount(previouslyDoneCount + batchResult.uploadedCount);
        setShowSuccess(true);
      } else {
        const firstErr =
          batchResult.results.find((r) => r.status === 'error')?.error ||
          'One or more files failed to upload.';

        if (batchResult.uploadedCount > 0) {
          setError(
            `${batchResult.uploadedCount} PYQ${batchResult.uploadedCount > 1 ? 's' : ''} uploaded, ${batchResult.failedCount} failed. Fix or remove failed files below, or retry.`
          );
        } else {
          setError(firstErr);
        }
      }
    } catch (err) {
      setError(err.message || 'Bulk PYQ upload failed. Please try again.');
    } finally {
      setUploading(false);
    }
  };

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
    if (uploading) {
      return pendingItems.length > 1
        ? `Uploading ${pendingItems.length} PYQs…`
        : 'Uploading…';
    }
    if (failedItems.length > 0 && hasUploadedAny) {
      return `Retry Failed (${failedItems.length})`;
    }
    if (isResubmit) {
      return 'Resubmit PYQ';
    }
    if (pendingItems.length > 1) {
      return `Upload ${pendingItems.length} PYQs`;
    }
    return 'Upload PYQ';
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 dark:bg-black/70 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pyq-upload-modal-title"
    >
      <div className="bg-surface border border-border rounded-2xl w-full max-w-xl shadow-2xl flex flex-col max-h-[90vh]">
        {showSuccess ? (
          <div className="p-6 relative">
            <button
              type="button"
              onClick={onClose}
              className="absolute top-4 right-4 text-textMuted hover:text-foreground p-1 rounded-lg hover:bg-surfaceElevated"
              aria-label="Close modal"
            >
              <X size={20} />
            </button>
            <div className="text-center py-8">
              <CheckCircle
                className="text-emerald-600 dark:text-emerald-400 mx-auto mb-4"
                size={48}
              />
              <h3
                id="pyq-upload-modal-title"
                className="text-2xl font-bold text-foreground mb-2"
              >
                Submission Received!
              </h3>
              {isAdmin ? (
                <p className="text-textMuted mb-6">
                  {completedCount > 1
                    ? `${completedCount} PYQs have been uploaded and are now live.`
                    : 'Your PYQ has been uploaded and is now live.'}
                </p>
              ) : (
                <p className="text-textMuted mb-6">
                  Thank you for sharing your study material. To ensure high quality, the
                  system will review your{' '}
                  {completedCount > 1 ? `${completedCount} question papers` : 'file'}{' '}
                  shortly. You will get a notification as soon as{' '}
                  {completedCount > 1 ? 'they are' : 'it is'} approved.
                </p>
              )}
              <button
                type="button"
                onClick={onClose}
                className="bg-primary hover:bg-primaryHover text-white px-6 py-2.5 rounded-xl font-semibold transition-colors"
              >
                OK
              </button>
            </div>
          </div>
        ) : (
          <>
            {/* ── Header ── */}
            <div className="flex items-start justify-between p-6 border-b border-border flex-shrink-0">
              <div>
                <h2
                  id="pyq-upload-modal-title"
                  className="text-xl font-bold text-foreground mb-1"
                >
                  {isResubmit
                    ? 'Resubmit PYQ'
                    : `Upload ${isAdmin ? 'New ' : ''}PYQs`}
                </h2>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-xs font-medium px-2.5 py-1 rounded-full bg-primary/10 text-primaryText border border-primary/25">
                    {semesterLabel}
                  </span>
                  <span className="text-xs font-medium px-2.5 py-1 rounded-full border flex items-center gap-1.5 bg-amber-500/12 text-amber-700 dark:text-amber-300 border-amber-500/25">
                    <FileQuestion size={11} />
                    {isResubmit ? 'Resubmit PYQ' : 'PYQ'}
                  </span>
                  {!isResubmit && (
                    <span className="text-xs font-medium px-2.5 py-1 rounded-full bg-canvas border border-border text-textSecondary">
                      Up to {MAX_BULK_PYQ_FILES} PDFs
                    </span>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                disabled={uploading}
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
                  <AlertCircle
                    size={16}
                    className="text-red-500 mt-0.5 flex-shrink-0"
                  />
                  <span>{error}</span>
                </div>
              )}

              <form
                id={formId}
                onSubmit={handleUpload}
                noValidate
                className="space-y-5"
              >
                {/* Semester + Default Year */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label
                      htmlFor="pyq-sem-select"
                      className="block text-sm font-medium text-textSecondary mb-1.5"
                    >
                      Semester <span className="text-red-500">*</span>
                    </label>
                    <div className="relative">
                      <select
                        id="pyq-sem-select"
                        value={semester}
                        onChange={handleSemesterChange}
                        disabled={isContextLocked}
                        className="w-full bg-canvas border border-border rounded-xl px-4 py-2.5 text-foreground focus:outline-none focus:border-primary focus:bg-surface focus:ring-1 focus:ring-primary/30 transition-colors appearance-none pr-10 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
                      >
                        {VALID_SEMESTERS.map((s) => (
                          <option key={s} value={s}>
                            Semester {s.replace('S', '')} ({s})
                          </option>
                        ))}
                      </select>
                      <ChevronDown
                        size={16}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-textMuted pointer-events-none"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="pyq-default-year"
                      className="block text-sm font-medium text-textSecondary mb-1.5"
                    >
                      {isResubmit ? 'Exam Year' : 'Default Year'}{' '}
                      {!isResubmit && (
                        <span className="text-xs text-textMuted font-normal">
                          (editable per file)
                        </span>
                      )}
                    </label>
                    <input
                      id="pyq-default-year"
                      type="number"
                      min={MIN_PYQ_YEAR}
                      max={MAX_PYQ_YEAR}
                      value={defaultBatchYear}
                      disabled={uploading}
                      onChange={handleDefaultYearChange}
                      className="w-full bg-canvas border border-border rounded-xl px-4 py-2.5 text-foreground focus:outline-none focus:border-primary focus:bg-surface focus:ring-1 focus:ring-primary/30 transition-colors disabled:opacity-60"
                    />
                  </div>
                </div>

                {/* Single Subject for the entire batch */}
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label
                      htmlFor="pyq-subject"
                      className="block text-sm font-medium text-textSecondary"
                    >
                      Subject <span className="text-red-500">*</span>
                    </label>
                    {!isResubmit && (
                      <span className="text-xs text-textMuted">
                        Applies to all files in this upload
                      </span>
                    )}
                  </div>
                  <div className="relative">
                    <select
                      id="pyq-subject"
                      value={subject}
                      onChange={handleSubjectChange}
                      disabled={isContextLocked}
                      required
                      className="w-full bg-canvas border border-border rounded-xl px-4 py-2.5 text-foreground focus:outline-none focus:border-primary focus:bg-surface focus:ring-1 focus:ring-primary/30 transition-colors appearance-none pr-10 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
                    >
                      <option value="">Select subject...</option>
                      {subjectsForSemester.map((s) => (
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
                </div>

                {/* File dropzone */}
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="block text-sm font-medium text-textSecondary">
                      PDF {isResubmit ? 'File' : 'Files'}{' '}
                      <span className="text-red-500">*</span>
                      <span className="ml-2 text-xs text-textMuted font-normal">
                        (PDF only, max {MAX_FILE_SIZE_MB} MB each)
                      </span>
                    </label>
                    {!isResubmit && (
                      <span
                        className={`text-xs font-semibold ${
                          fileItems.length >= maxFiles
                            ? 'text-primaryText'
                            : 'text-textMuted'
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
                        id="pyq-file-input"
                        type="file"
                        accept=".pdf,application/pdf"
                        multiple={!isResubmit}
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
                        {isResubmit
                          ? 'Select the updated PDF question paper to resubmit'
                          : fileItems.length > 0
                            ? `You can add ${maxFiles - fileItems.length} more PDF${maxFiles - fileItems.length > 1 ? 's' : ''}`
                            : `Select 1 to ${maxFiles} PYQ PDFs for this subject`}
                      </p>
                    </div>
                  )}
                </div>

                {/* Queued files list with per-file auto-extracted Title, per-file Year, Description, and Status */}
                {fileItems.length > 0 && (
                  <div className="space-y-3">
                    {fileItems.map((item, idx) => {
                      const isItemLocked =
                        uploading ||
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
                                  {!isResubmit ? `${idx + 1}. ` : ''}
                                  {item.file.name}
                                </p>
                                <p className="text-[11px] text-textMuted">
                                  {(item.file.size / (1024 * 1024)).toFixed(2)} MB
                                </p>
                              </div>
                            </div>

                            <div className="flex items-center gap-2 flex-shrink-0">
                              {renderStatusBadge(item)}
                              {!uploading && item.status !== 'done' && (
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

                          {/* Per-file editable Title + Per-file Exam Year */}
                          <div className="space-y-2">
                            <div className="flex flex-col sm:flex-row gap-2">
                              <div className="flex-1">
                                <label
                                  htmlFor={`pyq-title-${item.id}`}
                                  className="sr-only"
                                >
                                  Title for {item.file.name}
                                </label>
                                <input
                                  id={`pyq-title-${item.id}`}
                                  type="text"
                                  required
                                  maxLength={200}
                                  disabled={isItemLocked}
                                  value={item.title}
                                  onChange={(e) =>
                                    handleItemFieldChange(
                                      item.id,
                                      'title',
                                      e.target.value
                                    )
                                  }
                                  placeholder="Paper title (e.g. OS May 2024 Regular) *"
                                  className="w-full bg-surface border border-border rounded-lg px-3 py-2 text-sm text-foreground placeholder:text-textMuted focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary/30 transition-colors disabled:opacity-60"
                                />
                              </div>

                              <div className="sm:w-28">
                                <label
                                  htmlFor={`pyq-year-${item.id}`}
                                  className="sr-only"
                                >
                                  Exam year for {item.file.name}
                                </label>
                                <input
                                  id={`pyq-year-${item.id}`}
                                  type="number"
                                  required
                                  min={MIN_PYQ_YEAR}
                                  max={MAX_PYQ_YEAR}
                                  disabled={isItemLocked}
                                  value={item.year}
                                  onChange={(e) =>
                                    handleItemFieldChange(
                                      item.id,
                                      'year',
                                      e.target.value
                                    )
                                  }
                                  placeholder="Year *"
                                  title="Exam Year"
                                  className="w-full bg-surface border border-border rounded-lg px-3 py-2 text-sm text-foreground placeholder:text-textMuted focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary/30 transition-colors disabled:opacity-60 tabular-nums"
                                />
                              </div>
                            </div>

                            <div>
                              <label
                                htmlFor={`pyq-desc-${item.id}`}
                                className="sr-only"
                              >
                                Description for {item.file.name}
                              </label>
                              <input
                                id={`pyq-desc-${item.id}`}
                                type="text"
                                maxLength={1000}
                                disabled={isItemLocked}
                                value={item.description}
                                onChange={(e) =>
                                  handleItemFieldChange(
                                    item.id,
                                    'description',
                                    e.target.value
                                  )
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
              {hasUploadedAny && !uploading ? (
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-3 rounded-xl border border-border text-sm font-semibold text-foreground hover:bg-surfaceElevated transition-colors"
                >
                  Done
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onClose}
                  disabled={uploading}
                  className="px-4 py-3 rounded-xl border border-border text-sm font-semibold text-foreground hover:bg-surfaceElevated transition-colors disabled:opacity-40"
                >
                  Cancel
                </button>
              )}
              <button
                type="submit"
                form={formId}
                disabled={uploading || pendingItems.length === 0}
                className="flex-1 bg-primary text-white font-semibold py-3 rounded-xl hover:bg-primaryHover transition-all shadow-lg shadow-primary/25 disabled:opacity-50 disabled:cursor-not-allowed flex justify-center items-center gap-2"
              >
                {uploading ? (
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
          </>
        )}
      </div>
    </div>
  );
}
