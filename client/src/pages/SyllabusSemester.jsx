import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';
import Layout from '../components/Layout';
import NotFound from './NotFound';
import PDFViewerModal from '../components/PDFViewerModal';
import {
  AlertCircle,
  Download,
  Eye,
  FileText,
  ScrollText,
  Search,
  X,
} from 'lucide-react';
import { getSyllabi, getSyllabusFileUrl } from '../lib/api';
import { VALID_SEMESTERS } from '../lib/semesterData';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import usePageMeta from '../hooks/usePageMeta';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Alert, AlertDescription } from '@/components/ui/alert';
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from '@/components/ui/breadcrumb';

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

  const { isSignedIn, openSignInPrompt } = useAuth();
  const toast = useToast();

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
        toast.error('Could not download syllabus. Please try again.');
      }
    },
    [isSignedIn, openSignInPrompt, toast]
  );

  if (isValidSem && semId !== normalizedSemId) {
    return <Navigate to={`/syllabus/${normalizedSemId}`} replace />;
  }

  if (!isValidSem) {
    return <NotFound />;
  }

  return (
    <Layout>
      <Breadcrumb className="mb-4">
        <BreadcrumbList>
          <BreadcrumbItem>
            <BreadcrumbLink asChild>
              <Link to="/">Dashboard</Link>
            </BreadcrumbLink>
          </BreadcrumbItem>
          <BreadcrumbSeparator />
          <BreadcrumbItem>
            <BreadcrumbLink asChild>
              <Link to="/syllabus">Syllabus</Link>
            </BreadcrumbLink>
          </BreadcrumbItem>
          <BreadcrumbSeparator />
          <BreadcrumbItem>
            <BreadcrumbPage>SEM {semNumber}</BreadcrumbPage>
          </BreadcrumbItem>
        </BreadcrumbList>
      </Breadcrumb>

      <header className="mb-6 pb-5 border-b border-border space-y-5">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-foreground tracking-tight mb-1.5">
            SEM {semNumber} Syllabus
          </h1>
          <p className="text-textMuted max-w-2xl text-sm">
            Official KTU 2024 Scheme syllabus PDFs for Semester {semNumber} ({normalizedSemId}).
          </p>
        </div>

        {/* Search Input */}
        <div className="w-full max-w-md relative">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-textMuted" />
          <Input
            type="text"
            placeholder="Search syllabus files..."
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

      {error && (
        <Alert variant="destructive" className="mb-6">
          <AlertCircle className="h-4 w-4" />
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {[0, 1, 2, 3, 4, 5].map((idx) => (
            <Card key={idx} className="p-5 space-y-4">
              <div className="flex items-start gap-3">
                <Skeleton className="w-10 h-10 rounded-lg shrink-0" />
                <div className="flex-1 space-y-2">
                  <Skeleton className="h-4 w-3/4" />
                  <Skeleton className="h-3 w-1/3" />
                </div>
              </div>
              <Skeleton className="h-9 w-full rounded-md" />
            </Card>
          ))}
        </div>
      ) : filteredFiles.length > 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredFiles.map((item) => (
            <Card key={item._id} className="flex flex-col justify-between hover:border-primary/40 transition-colors group">
              <CardHeader className="p-5 pb-3">
                <div className="flex items-start gap-3">
                  <div className="w-9 h-9 rounded-lg bg-canvas border border-border text-textSecondary flex items-center justify-center shrink-0">
                    <FileText size={18} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <CardTitle className="text-sm font-semibold text-foreground line-clamp-2 leading-snug">
                      {item.title}
                    </CardTitle>
                    <span className="inline-block text-[11px] font-medium text-primaryText mt-1 tabular-nums">
                      {normalizedSemId} &bull; {item.fileSize || 'PDF'}
                    </span>
                  </div>
                </div>
              </CardHeader>

              <CardContent className="p-5 pt-0 flex-1 flex flex-col justify-between gap-4">
                <p className="text-xs text-textMuted line-clamp-2">
                  {item.description || `SEM ${semNumber} syllabus document (${item.title}).`}
                </p>

                <div className="flex gap-2">
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => handleViewSyllabus(item)}
                    className="flex-1 gap-2"
                  >
                    <Eye size={15} />
                    View Syllabus
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="icon-sm"
                    onClick={() => handleDownloadSyllabus(item)}
                    title={`Download ${item.title}`}
                    aria-label={`Download ${item.title}`}
                  >
                    <Download size={15} />
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      ) : (
        <Card className="py-16 px-4 flex flex-col items-center justify-center text-center">
          <div className="w-12 h-12 rounded-xl bg-canvas border border-border flex items-center justify-center mb-3">
            <ScrollText size={24} className="text-textMuted opacity-60" />
          </div>
          <p className="text-foreground font-semibold text-base">No Syllabus Found</p>
          <p className="text-textMuted text-sm mt-1">
            {searchQuery
              ? `No syllabus files match "${searchQuery}".`
              : `No syllabus files have been uploaded for SEM ${semNumber} yet.`}
          </p>
        </Card>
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
