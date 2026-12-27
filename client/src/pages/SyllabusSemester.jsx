import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Navigate, useNavigate, useParams } from 'react-router-dom';
import Layout from '../components/Layout';
import NotFound from './NotFound';
import PDFViewerModal from '../components/PDFViewerModal';
import {
  ArrowRight,
  Download,
  Eye,
  FileText,
  Loader2,
  ScrollText,
  X,
} from 'lucide-react';
import { getSyllabi, getSyllabusFileUrl } from '../lib/api';
import { VALID_SEMESTERS } from '../lib/semesterData';
import { useAuth } from '../context/AuthContext';
import usePageMeta from '../hooks/usePageMeta';

export default function SyllabusSemester() {
  const { semId } = useParams();
  const normalizedSemId = typeof semId === 'string' ? semId.toUpperCase() : '';
  const isValidSem = VALID_SEMESTERS.includes(normalizedSemId);
  const semNumber = normalizedSemId ? normalizedSemId.replace('S', '') : '';

  const [files, setFiles] = useState([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [previewTarget, setPreviewTarget] = useState(null);

  const syllabusSchema = useMemo(() => {
    if (!isValidSem) return null;

    const pageUrl = `https://educrate.live/syllabus/${normalizedSemId}`;
    const graph = [
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Home', item: 'https://educrate.live/' },
          { '@type': 'ListItem', position: 2, name: 'Syllabus', item: 'https://educrate.live/syllabus' },
          {
            '@type': 'ListItem',
            position: 3,
            name: `SEM ${semNumber} Syllabus`,
            item: pageUrl,
          },
        ],
      },
      {
        '@type': 'CollectionPage',
        name: `KTU SEM ${semNumber} Syllabus (2024 Scheme)`,
        url: pageUrl,
        description: `Official KTU B.Tech 2024 Scheme syllabus PDFs for Semester ${semNumber} (${normalizedSemId}).`,
        isPartOf: { '@id': 'https://educrate.live/#website' },
      },
    ];

    if (files.length > 0) {
      graph.push({
        '@type': 'ItemList',
        name: `SEM ${semNumber} Syllabus Files`,
        numberOfItems: files.length,
        itemListElement: files.map((item, idx) => ({
          '@type': 'ListItem',
          position: idx + 1,
          name: item.title,
        })),
      });
    }

    return {
      '@context': 'https://schema.org',
      '@graph': graph,
    };
  }, [isValidSem, normalizedSemId, semNumber, files]);

  usePageMeta({
    title: isValidSem
      ? `KTU SEM ${semNumber} Syllabus (2024 Scheme) | EduCrate`
      : 'Page Not Found | EduCrate',
    description: isValidSem
      ? `View and download all subject syllabus PDFs for KTU B.Tech 2024 Scheme Semester ${semNumber} (${normalizedSemId}).`
      : 'The requested syllabus page could not be found on EduCrate.',
    path: isValidSem ? `/syllabus/${normalizedSemId}` : `/syllabus/${semId}`,
    robots: isValidSem ? 'index, follow' : 'noindex, nofollow',
    schema: syllabusSchema,
  });

  const navigate = useNavigate();
  const { isSignedIn, openSignInPrompt } = useAuth();

  useEffect(() => {
    if (!isValidSem) {
      setLoading(false);
      return;
    }

    const controller = new AbortController();
    setLoading(true);
    setError('');

    getSyllabi({ semester: normalizedSemId }, { signal: controller.signal })
      .then((data) => {
        if (!controller.signal.aborted) {
          setFiles(Array.isArray(data) ? data : []);
        }
      })
      .catch((err) => {
        if (err?.name !== 'AbortError') {
          setError(err.message || 'Unable to load syllabus files.');
          setFiles([]);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      });

    return () => controller.abort();
  }, [normalizedSemId, isValidSem]);

  const filteredFiles = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return files;
    return files.filter(
      (item) =>
        item.title?.toLowerCase().includes(q) ||
        item.description?.toLowerCase().includes(q)
    );
  }, [files, searchQuery]);

  const handleViewSyllabus = useCallback(
    (item) => {
      if (!item) return;
      if (!isSignedIn) {
        openSignInPrompt({
          reason: 'preview',
          afterSignIn: () => setPreviewTarget(item),
        });
        return;
      }
      setPreviewTarget(item);
    },
    [isSignedIn, openSignInPrompt]
  );

  const handleDownloadSyllabus = useCallback(
    async (item) => {
      if (!item) return;
      if (!isSignedIn) {
        openSignInPrompt({ reason: 'download' });
        return;
      }

      const nextTab = window.open('', '_blank');
      if (nextTab) nextTab.opener = null;

      try {
        const { url } = await getSyllabusFileUrl(item._id, { attachment: true });
        if (nextTab) {
          nextTab.location.href = url;
        } else {
          window.location.href = url;
        }
      } catch {
        if (nextTab) nextTab.close();
        alert('Could not download syllabus. Please try again.');
      }
    },
    [isSignedIn, openSignInPrompt]
  );

  if (isValidSem && semId !== normalizedSemId) {
    return <Navigate to={`/syllabus/${normalizedSemId}`} replace />;
  }

  if (!isValidSem) {
    return <NotFound />;
  }

  return (
    <Layout>
      <header className="mb-8">
        <div className="flex items-center gap-2 text-sm text-textMuted mb-4">
          <button
            type="button"
            className="hover:text-foreground transition-colors"
            onClick={() => navigate('/syllabus')}
          >
            RESOURCES
          </button>
          <ArrowRight size={12} />
          <button
            type="button"
            className="hover:text-foreground transition-colors"
            onClick={() => navigate('/syllabus')}
          >
            SYLLABUS
          </button>
          <ArrowRight size={12} />
          <span className="text-foreground font-medium tracking-wider">
            SEM {semNumber}
          </span>
        </div>

        <div className="mb-6">
          <h1 className="text-3xl md:text-4xl font-bold text-foreground mb-3">
            SEM {semNumber} Syllabus
          </h1>
          <p className="text-textMuted max-w-2xl text-sm md:text-base">
            Official KTU 2024 Scheme syllabus PDFs for Semester {semNumber} ({normalizedSemId}). Select any subject file below to view or download.
          </p>
        </div>

        {/* Search Input */}
        <div className="w-full max-w-md relative mb-8">
          <input
            type="text"
            placeholder="Search syllabus files..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-4 pr-10 py-3 rounded-xl bg-surface border border-border text-base sm:text-sm text-foreground placeholder:text-textMuted focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/20 transition-all"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="Clear search"
              className="absolute right-3 top-1/2 -translate-y-1/2 text-textMuted hover:text-foreground"
            >
              <X size={18} />
            </button>
          )}
        </div>
      </header>

      {error && (
        <div className="mb-6 rounded-xl border border-red-500/25 bg-red-500/10 p-4 text-sm text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      {loading ? (
        <div className="flex flex-col items-center justify-center py-20 text-textMuted">
          <Loader2 className="animate-spin mb-4 text-primary" size={32} />
          <p>Loading syllabus files...</p>
        </div>
      ) : filteredFiles.length > 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
          {filteredFiles.map((item) => (
            <div
              key={item._id}
              className="rounded-2xl bg-surface border border-border shadow-card hover:shadow-card-hover hover:border-primary/40 transition-all p-5 flex flex-col group"
            >
              <div className="flex items-start gap-3 mb-3">
                <div className="w-10 h-10 rounded-xl bg-canvas border border-border text-textSecondary flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
                  <FileText size={20} />
                </div>
                <div className="min-w-0 flex-1">
                  <h2 className="font-semibold text-foreground text-sm line-clamp-2 leading-snug">
                    {item.title}
                  </h2>
                  <span className="inline-block text-[11px] font-medium text-primaryText mt-1 tabular-nums">
                    {normalizedSemId} &bull; {item.fileSize || 'PDF'}
                  </span>
                </div>
              </div>

              <p className="text-xs text-textMuted line-clamp-2 flex-1">
                {item.description || `SEM ${semNumber} syllabus document (${item.title}).`}
              </p>

              <div className="mt-4 flex gap-2">
                <button
                  type="button"
                  onClick={() => handleViewSyllabus(item)}
                  className="flex-1 flex items-center justify-center gap-2 py-2 rounded-xl bg-primary hover:bg-primaryHover text-white font-semibold text-sm transition-colors"
                >
                  <Eye size={16} />
                  View Syllabus
                </button>
                <button
                  type="button"
                  onClick={() => handleDownloadSyllabus(item)}
                  title={`Download ${item.title}`}
                  aria-label={`Download ${item.title}`}
                  className="p-2 rounded-xl border bg-canvas border-border text-textMuted hover:text-foreground hover:bg-surfaceElevated transition-colors"
                >
                  <Download size={16} />
                </button>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="flex flex-col items-center justify-center py-20 text-center">
          <div className="w-16 h-16 rounded-2xl bg-canvas border border-border flex items-center justify-center mb-4">
            <ScrollText size={32} className="text-textMuted opacity-50" />
          </div>
          <p className="text-foreground font-medium text-lg">No Syllabus Found</p>
          <p className="text-textMuted text-sm mt-2">
            {searchQuery
              ? `No syllabus files match "${searchQuery}".`
              : `No syllabus files have been uploaded for SEM ${semNumber} yet.`}
          </p>
        </div>
      )}

      {previewTarget && (
        <PDFViewerModal
          syllabus={previewTarget}
          onClose={() => setPreviewTarget(null)}
        />
      )}
    </Layout>
  );
}
