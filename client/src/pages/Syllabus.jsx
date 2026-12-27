import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import Layout from '../components/Layout';
import { ArrowRight, Loader2, ScrollText } from 'lucide-react';
import { getSyllabi } from '../lib/api';
import { VALID_SEMESTERS } from '../lib/semesterData';
import usePageMeta from '../hooks/usePageMeta';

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
      <header className="mb-10">
        <div className="flex items-center gap-2 text-sm text-textMuted mb-4">
          <span>Resources</span>
          <ArrowRight size={14} />
          <span>Syllabus</span>
          <ArrowRight size={14} />
          <span className="text-foreground font-medium">2024 Scheme</span>
        </div>

        <h1 className="text-3xl md:text-4xl font-bold text-foreground mb-3">
          2024 Scheme Syllabus
        </h1>
        <p className="text-textMuted max-w-2xl text-sm md:text-base">
          Access semester-wise syllabus PDFs for the 2024 academic scheme. Select your semester to view available subject files.
        </p>
      </header>

      {error && (
        <div className="mb-6 rounded-xl border border-red-500/25 bg-red-500/10 p-4 text-sm text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      {loading ? (
        <div className="flex flex-col items-center justify-center py-20 text-textMuted">
          <Loader2 className="animate-spin mb-4 text-primary" size={32} />
          <p className="text-sm">Loading syllabus folders...</p>
        </div>
      ) : semesterFolders.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-20 text-center">
          <div className="w-16 h-16 rounded-2xl bg-canvas border border-border flex items-center justify-center mb-4">
            <ScrollText size={32} className="text-textMuted opacity-50" />
          </div>
          <p className="text-foreground font-medium text-lg">No Syllabus Available</p>
          <p className="text-textMuted text-sm mt-2">
            Semester syllabus folders will appear here once uploaded by the admin.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          {semesterFolders.map(({ semId, semNumber, files }) => (
            <button
              key={semId}
              type="button"
              onClick={() => navigate(`/syllabus/${semId}`)}
              className="text-left relative p-3.5 sm:p-4 rounded-xl border transition-all h-28 sm:h-32 flex flex-col justify-between group bg-surface border-border shadow-card hover:bg-surfaceElevated hover:border-primary/40 hover:shadow-card-hover active:scale-[0.99] cursor-pointer"
            >
              <div className="flex items-center justify-between w-full">
                <span className="text-xs font-semibold px-2 py-0.5 rounded bg-canvas border border-border text-textSecondary tabular-nums">
                  {semId}
                </span>
                <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-canvas border border-border text-textSecondary">
                  Syllabus
                </span>
              </div>

              <div>
                <h3 className="text-base font-semibold text-foreground">
                  SEM {semNumber} Syllabus
                </h3>
                <p className="text-xs text-textMuted mt-0.5 tabular-nums group-hover:text-primaryText transition-colors">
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
