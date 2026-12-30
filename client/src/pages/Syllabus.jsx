import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import Layout from '../components/Layout';
import { AlertCircle, ScrollText } from 'lucide-react';
import { getSyllabi } from '../lib/api';
import { VALID_SEMESTERS } from '../lib/semesterData';
import usePageMeta from '../hooks/usePageMeta';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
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

export default function Syllabus() {
  const syllabusSchema = useMemo(
    () => ({
      '@context': 'https://schema.org',
      '@graph': [
        {
          '@type': 'BreadcrumbList',
          itemListElement: [
            { '@type': 'ListItem', position: 1, name: 'Home', item: 'https://educrate.live/' },
            { '@type': 'ListItem', position: 2, name: 'Syllabus', item: 'https://educrate.live/syllabus' },
          ],
        },
        {
          '@type': 'CollectionPage',
          name: 'KTU B.Tech 2024 Scheme Syllabus (S1–S8)',
          url: 'https://educrate.live/syllabus',
          description:
            'Semester-wise KTU B.Tech 2024 Scheme Computer Science syllabus folders from SEM 1 to SEM 8 on EduCrate.',
          isPartOf: { '@id': 'https://educrate.live/#website' },
        },
      ],
    }),
    []
  );

  usePageMeta({
    title: 'KTU B.Tech 2024 Scheme Syllabus (S1–S8) | EduCrate',
    description:
      'Browse semester-wise KTU B.Tech 2024 Scheme Computer Science syllabus folders from SEM 1 to SEM 8 on EduCrate.',
    path: '/syllabus',
    schema: syllabusSchema,
  });

  const navigate = useNavigate();
  const [syllabi, setSyllabi] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');

    getSyllabi({}, { signal: controller.signal })
      .then((data) => {
        if (!controller.signal.aborted) {
          setSyllabi(data);
        }
      })
      .catch((err) => {
        if (err?.name !== 'AbortError') {
          setError(err.message || 'Unable to load syllabus right now.');
          setSyllabi([]);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      });

    return () => controller.abort();
  }, []);

  const semesterFolders = useMemo(() => {
    const grouped = new Map();
    for (const item of syllabi) {
      if (!item?.semester || !VALID_SEMESTERS.includes(item.semester)) continue;
      if (!grouped.has(item.semester)) grouped.set(item.semester, []);
      grouped.get(item.semester).push(item);
    }
    return VALID_SEMESTERS
      .filter((semId) => grouped.has(semId))
      .map((semId) => ({
        semId,
        semNumber: semId.replace('S', ''),
        files: grouped.get(semId),
      }));
  }, [syllabi]);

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
            <BreadcrumbPage>Syllabus (2024 Scheme)</BreadcrumbPage>
          </BreadcrumbItem>
        </BreadcrumbList>
      </Breadcrumb>

      <header className="mb-8 pb-5 border-b border-border">
        <h1 className="text-2xl sm:text-3xl font-bold text-foreground tracking-tight mb-1.5">
          2024 Scheme Syllabus
        </h1>
        <p className="text-textMuted max-w-2xl text-sm">
          Access semester-wise syllabus PDFs for the 2024 academic scheme. Select your semester to view available subject files.
        </p>
      </header>

      {error && (
        <Alert variant="destructive" className="mb-6">
          <AlertCircle className="h-4 w-4" />
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {loading ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4">
          {[0, 1, 2, 3].map((idx) => (
            <Card key={idx} className="p-4 h-28 flex flex-col justify-between">
              <div className="flex justify-between">
                <Skeleton className="h-5 w-10" />
                <Skeleton className="h-5 w-14 rounded-full" />
              </div>
              <div className="space-y-1.5">
                <Skeleton className="h-4 w-28" />
                <Skeleton className="h-3 w-16" />
              </div>
            </Card>
          ))}
        </div>
      ) : semesterFolders.length === 0 ? (
        <Card className="py-16 px-4 flex flex-col items-center justify-center text-center">
          <div className="w-12 h-12 rounded-xl bg-canvas border border-border flex items-center justify-center mb-3">
            <ScrollText size={24} className="text-textMuted opacity-60" />
          </div>
          <p className="text-foreground font-semibold text-base">No Syllabus Available</p>
          <p className="text-textMuted text-sm mt-1">
            Semester syllabus folders will appear here once uploaded by the admin.
          </p>
        </Card>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4">
          {semesterFolders.map(({ semId, semNumber, files }) => (
            <button
              key={semId}
              type="button"
              onClick={() => navigate(`/syllabus/${semId}`)}
              className="text-left relative p-4 rounded-xl border transition-all h-28 flex flex-col justify-between group bg-card border-border shadow-card hover:bg-accent/50 hover:border-primary/40 cursor-pointer"
            >
              <div className="flex items-center justify-between w-full">
                <span className="text-xs font-semibold px-2 py-0.5 rounded-md bg-canvas border border-border text-textSecondary tabular-nums">
                  {semId}
                </span>
                <Badge variant="outline" className="text-[10px] px-2 py-0">
                  Syllabus
                </Badge>
              </div>

              <div>
                <h2 className="text-base font-semibold text-foreground group-hover:text-primaryText transition-colors">
                  SEM {semNumber} Syllabus
                </h2>
                <p className="text-xs text-textMuted mt-0.5 tabular-nums">
                  {files.length} {files.length === 1 ? 'file' : 'files'}
                </p>
              </div>
            </button>
          ))}
        </div>
      )}
    </Layout>
  );
}
