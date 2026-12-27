import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import {
  X,
  Download,
  ExternalLink,
  FileText,
  FileQuestion,
  ScrollText,
  Loader2,
  AlertTriangle,
  Lock,
} from 'lucide-react';

import { getResourceFileUrl, getPYQFileUrl, getSyllabusFileUrl, fetchPDFBlob } from '../lib/api';
import { useAuth } from '../context/AuthContext';

const googlePdfViewerUrl = (fileUrl) =>
  `https://docs.google.com/viewer?url=${encodeURIComponent(fileUrl)}`;

const supportsInlinePdfEmbed = () => {
  if (typeof navigator === 'undefined') return true;
  if (navigator.pdfViewerEnabled === false) return false;
  const ua = navigator.userAgent || '';
  const isIOS = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isAndroid = /Android/i.test(ua);
  // iOS Safari & most Android browsers render PDFs blank/clipped inside iframes
  if (isIOS || isAndroid) return false;
  return true;
};

export default function PDFViewerModal({ resource, pyq, syllabus, item, onClose }) {
  const { isSignedIn, openSignInPrompt } = useAuth();
  const targetItem = item || syllabus || resource || pyq;

  const isSyllabus = Boolean(syllabus || targetItem?._kind === 'syllabus');
  const isPYQ = !isSyllabus && Boolean(
    pyq ||
    targetItem?.year ||
    targetItem?.uploadedByRole ||
    targetItem?.exam
  );

  const itemId = targetItem?._id;
  const title = targetItem?.title || (isSyllabus ? 'Syllabus' : isPYQ ? 'Question Paper' : 'Study Resource');
  const subject = targetItem?.subject || '';
  const semester = targetItem?.semester || '';
  const year = targetItem?.year || '';
  const fileSize = targetItem?.fileSize || '';

  const [blobUrl, setBlobUrl] = useState(null);
  const [externalUrl, setExternalUrl] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [iframeFailed, setIframeFailed] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const canEmbedInline = supportsInlinePdfEmbed();

  // Lock background page scroll while modal is open
  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, []);

  // Fetch signed URL first for progressive HTTP Range streaming; fall back to blob only if needed
  useEffect(() => {
    let isMounted = true;
    let createdBlobUrl = null;

    const loadDocument = async () => {
      if (!isSignedIn) {
        setBlobUrl(null);
        setExternalUrl(null);
        setLoading(false);
        return;
      }

      setBlobUrl(null);
      setExternalUrl(null);
      setLoading(true);
      setError('');
      setIframeFailed(false);

      try {
        if (!itemId) {
          throw new Error('No document reference provided.');
        }

        const urlResult = await (isSyllabus
          ? getSyllabusFileUrl(itemId, { attachment: false })
          : isPYQ
            ? getPYQFileUrl(itemId, { attachment: false })
            : getResourceFileUrl(itemId, { attachment: false })
        ).catch(() => null);

        if (isMounted && urlResult?.url) {
          setExternalUrl(urlResult.url);
          return;
        }

        // Fallback to streamed blob when signed URL is unavailable
        const blobKind = isSyllabus ? 'syllabus' : isPYQ ? 'pyq' : 'resource';
        const nextBlobUrl = await fetchPDFBlob(itemId, blobKind);
        if (isMounted) {
          createdBlobUrl = nextBlobUrl;
          setBlobUrl(createdBlobUrl);
        } else {
          URL.revokeObjectURL(nextBlobUrl);
        }
      } catch (err) {
        if (isMounted) {
          setError(err.message || 'Could not load PDF document.');
        }
      } finally {
        if (isMounted) {
          setLoading(false);
        }
      }
    };

    loadDocument();

    return () => {
      isMounted = false;
      if (createdBlobUrl) {
        URL.revokeObjectURL(createdBlobUrl);
      }
    };
  }, [itemId, isPYQ, isSyllabus, isSignedIn]);

  // Escape to close
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  // Google Drive fallback
  const handleOpenInDrive = () => {
    if (loading) return;
    const url = externalUrl;
    if (!url) return;
    const nextTab = window.open('', '_blank');
    if (nextTab) nextTab.opener = null;
    if (nextTab) {
      nextTab.location.href = googlePdfViewerUrl(url);
    }
  };

  // Download
  const handleDownload = async () => {
    if (loading) return;
    if (!isSignedIn) {
      openSignInPrompt({ reason: 'download' });
      return;
    }

    try {
      setDownloading(true);

      // If we have the blob, download directly
      if (blobUrl) {
        const a = document.createElement('a');
        a.href = blobUrl;
        a.download = `${title.replace(/[^a-zA-Z0-9_\- ]/g, '') || 'document'}.pdf`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        return;
      }

      // Otherwise request a signed download URL
      if (itemId) {
        const nextTab = window.open('', '_blank');
        if (nextTab) nextTab.opener = null;

        try {
          const res = isSyllabus
            ? await getSyllabusFileUrl(itemId, { attachment: true })
            : isPYQ
              ? await getPYQFileUrl(itemId, { attachment: true })
              : await getResourceFileUrl(itemId, { attachment: true });
          if (res?.url && nextTab) {
            nextTab.location.href = res.url;
          } else if (nextTab) {
            nextTab.close();
          }
        } catch (downloadErr) {
          if (nextTab) nextTab.close();
          throw downloadErr;
        }
      }
    } catch {
      alert('Could not download file. Please try again.');
    } finally {
      setDownloading(false);
    }
  };

  if (!targetItem) return null;

  const embedUrl = externalUrl || blobUrl;
  // Should we show the native iframe viewer?
  const showViewer = !loading && !error && embedUrl && canEmbedInline && !iframeFailed;
  // Should we show the mobile / fallback card?
  const showFallback = !loading && !error && (!canEmbedInline || iframeFailed);

  const handleOpenDirect = () => {
    if (!externalUrl) return;
    const nextTab = window.open('', '_blank');
    if (nextTab) {
      nextTab.opener = null;
      nextTab.location.href = externalUrl;
    } else {
      window.location.href = externalUrl;
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex flex-col h-dvh w-full max-w-full overflow-hidden bg-slate-950/70 dark:bg-black/90 backdrop-blur-md text-foreground"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      {/* ── Top Bar ── */}
      <header className="flex items-center justify-between gap-3 px-4 py-3 bg-surface border-b border-border shrink-0 z-10 shadow-sm">
        {/* Document info */}
        <div className="flex items-center gap-3 min-w-0 flex-1">
          <div className={`p-2 rounded-xl shrink-0 ${
            isSyllabus
              ? 'bg-canvas border border-border text-textSecondary'
              : isPYQ
                ? 'bg-amber-500/12 text-amber-700 dark:text-amber-300'
                : 'bg-primary/10 text-primaryText'
          }`}>
            {isSyllabus ? <ScrollText size={20} /> : isPYQ ? <FileQuestion size={20} /> : <FileText size={20} />}
          </div>
          <div className="min-w-0">
            <h2 className="text-sm md:text-base font-semibold text-foreground truncate" title={title}>
              {title}
            </h2>
            <p className="text-xs text-textMuted truncate">
              {subject && <span>{subject} &bull; </span>}
              {semester && <span>{semester} </span>}
              {year && <span>({year}) </span>}
              {fileSize && <span>&bull; {fileSize}</span>}
            </p>
          </div>
        </div>

        {/* Action buttons */}
        <div className="flex items-center gap-2 shrink-0">
          {/* Google Drive — always visible when we have external URL */}
          {externalUrl && (
            <button
              type="button"
              onClick={handleOpenInDrive}
              disabled={loading || !externalUrl}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-canvas hover:bg-surfaceElevated border border-border text-xs sm:text-sm font-medium text-foreground transition-colors disabled:opacity-50"
              title="Open in Google Drive"
            >
              <ExternalLink size={15} />
              <span className="hidden sm:inline">Google Drive</span>
            </button>
          )}

          {/* Download */}
          <button
            type="button"
            onClick={handleDownload}
            disabled={downloading || loading || (!blobUrl && !itemId)}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-primary hover:bg-primaryHover text-white text-xs sm:text-sm font-medium transition-colors disabled:opacity-50"
            title="Download PDF"
          >
            {downloading ? <Loader2 size={15} className="animate-spin" /> : <Download size={15} />}
            <span className="hidden sm:inline">Download</span>
          </button>

          {/* Close */}
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl text-textMuted hover:text-foreground hover:bg-surfaceElevated transition-colors ml-1"
            title="Close (Esc)"
          >
            <X size={20} />
          </button>
        </div>
      </header>

      {/* ── Main Viewport ── */}
      <main className="flex-1 min-h-0 overflow-hidden bg-slate-100 dark:bg-[#0b0e17] relative">
        {/* Sign in required */}
        {!isSignedIn ? (
          <div className="absolute inset-0 flex items-center justify-center p-4">
            <div className="max-w-md w-full bg-surface border border-border rounded-2xl p-8 text-center shadow-2xl">
              <div className="w-14 h-14 rounded-2xl bg-primary/10 text-primaryText flex items-center justify-center mx-auto mb-4">
                <Lock size={28} />
              </div>
              <h3 className="text-xl font-bold text-foreground mb-2">Sign in to view</h3>
              <p className="text-sm text-textMuted mb-6">
                Sign in to your EduCrate account to read this document.
              </p>
              <button
                onClick={() => openSignInPrompt({ reason: 'preview' })}
                className="w-full py-3 rounded-xl bg-primary hover:bg-primaryHover text-white font-semibold text-sm transition-colors"
              >
                Sign In
              </button>
            </div>
          </div>
        ) : loading ? (
          /* Loading */
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <Loader2 className="animate-spin text-primary mb-4" size={42} />
            <p className="text-foreground font-medium">Loading document...</p>
          </div>
        ) : error ? (
          /* Error */
          <div className="absolute inset-0 flex items-center justify-center p-4">
            <div className="max-w-md w-full bg-surface border border-border rounded-2xl p-8 text-center shadow-2xl">
              <div className="w-14 h-14 rounded-2xl bg-red-500/10 text-red-600 dark:text-red-400 flex items-center justify-center mx-auto mb-4">
                <AlertTriangle size={28} />
              </div>
              <h3 className="text-lg font-bold text-foreground mb-2">Unable to open document</h3>
              <p className="text-sm text-textMuted mb-6">{error}</p>
              <button onClick={onClose} className="px-6 py-2.5 rounded-xl bg-canvas border border-border hover:bg-surfaceElevated text-foreground font-medium text-sm transition-colors">
                Close
              </button>
            </div>
          </div>
        ) : showFallback ? (
          /* Mobile-friendly or fallback viewer card */
          <div className="absolute inset-0 flex items-center justify-center p-4">
            <div className="max-w-lg w-full bg-surface border border-border rounded-2xl p-6 sm:p-8 text-center shadow-2xl">
              <div className={`w-14 h-14 rounded-2xl flex items-center justify-center mx-auto mb-4 ${
                isSyllabus
                  ? 'bg-canvas border border-border text-textSecondary'
                  : isPYQ
                    ? 'bg-amber-500/12 text-amber-700 dark:text-amber-300'
                    : 'bg-primary/10 text-primaryText'
              }`}>
                {isSyllabus ? <ScrollText size={28} /> : isPYQ ? <FileQuestion size={28} /> : <FileText size={28} />}
              </div>
              <h3 className="text-xl font-bold text-foreground mb-2">
                {canEmbedInline ? 'Preview Unavailable' : 'Open PDF Document'}
              </h3>
              <p className="text-sm text-textMuted mb-6">
                {canEmbedInline
                  ? 'Your browser could not embed this PDF inline. You can open it directly or in Google Drive.'
                  : 'Mobile browsers display PDFs best in their native viewer or Google Drive.'}
              </p>
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-3">
                {externalUrl && (
                  <button
                    type="button"
                    onClick={handleOpenDirect}
                    className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-primary hover:bg-primaryHover text-white font-semibold text-sm transition-all shadow-lg shadow-primary/20"
                  >
                    <ExternalLink size={18} />
                    Open PDF
                  </button>
                )}
                {externalUrl && (
                  <button
                    type="button"
                    onClick={handleOpenInDrive}
                    className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-canvas hover:bg-surfaceElevated border border-border text-foreground font-semibold text-sm transition-colors"
                  >
                    <ExternalLink size={18} />
                    Google Drive
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleDownload}
                  disabled={downloading}
                  className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-canvas hover:bg-surfaceElevated border border-border text-foreground font-semibold text-sm transition-colors disabled:opacity-50"
                >
                  {downloading ? <Loader2 size={18} className="animate-spin" /> : <Download size={18} />}
                  Download
                </button>
              </div>
            </div>
          </div>
        ) : showViewer ? (
          /* Native browser PDF viewer via iframe + mobile helper banner */
          <div className="flex flex-col w-full h-full min-h-0">
            <iframe
              src={embedUrl}
              title={title}
              className="w-full flex-1 min-h-0 border-0"
              onError={() => setIframeFailed(true)}
            />
          </div>
        ) : null}
      </main>
    </div>,
    document.body
  );
}
