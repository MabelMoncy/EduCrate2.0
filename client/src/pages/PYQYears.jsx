import React, { useState, useEffect, useCallback } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import Layout from '../components/Layout';
import NotFound from './NotFound';
import { ArrowRight, Calendar, Plus } from 'lucide-react';
import { getAllPYQs } from '../lib/api';
import { VALID_SEMESTERS } from '../lib/semesterData';
import { useAuth } from '../context/AuthContext';
import PYQUploadModal from '../components/PYQUploadModal';
import usePageMeta from '../hooks/usePageMeta';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from '@/components/ui/breadcrumb';

export default function PYQYears() {
  const { semId } = useParams();
  const normalizedSemId = typeof semId === 'string' ? semId.toUpperCase() : '';
  const isValidSem = VALID_SEMESTERS.includes(normalizedSemId);
  const navigate = useNavigate();
  const { isSignedIn, openSignInPrompt } = useAuth();

  usePageMeta({
    title: `KTU ${semId} Previous Year Question Papers by Year | EduCrate`,
    description: `Select an exam year to view KTU B.Tech 2024 Scheme ${semId} previous year question papers (PYQs) on EduCrate.`,
    path: `/pyqs/${semId}`,
  });
  const [years, setYears] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showUploadModal, setShowUploadModal] = useState(false);

  const fetchYears = useCallback(async (signal) => {
    if (!isValidSem) {
      setLoading(false);
      return;
    }
    try {
      setLoading(true);
      const data = await getAllPYQs({ semester: normalizedSemId }, signal ? { signal } : undefined);
      if (signal?.aborted) return;
      const list = Array.isArray(data) ? data : (data?.pyqs || []);
      const uniqueYears = [...new Set(list.map((p) => p.year))].sort((a, b) => b - a);
      setYears(uniqueYears);
    } catch (err) {
      if (err?.name !== 'AbortError') {
        setYears([]);
      }
    } finally {
      if (!signal?.aborted) {
        setLoading(false);
      }
    }
  }, [normalizedSemId, isValidSem]);

  useEffect(() => {
    const controller = new AbortController();
    fetchYears(controller.signal);
    return () => controller.abort();
  }, [fetchYears]);

  if (isValidSem && semId !== normalizedSemId) {
    return <Navigate to={`/pyqs/${normalizedSemId}`} replace />;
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
              <Link to="/pyqs">PYQ Hub</Link>
            </BreadcrumbLink>
          </BreadcrumbItem>
          <BreadcrumbSeparator />
          <BreadcrumbItem>
            <BreadcrumbPage>{semId}</BreadcrumbPage>
          </BreadcrumbItem>
        </BreadcrumbList>
      </Breadcrumb>

      <header className="mb-8 pb-5 border-b border-border flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-foreground tracking-tight mb-1.5">
            Select Year for {semId}
          </h1>
          <p className="text-textMuted max-w-2xl text-sm">
            Choose an examination year to view available question papers.
          </p>
        </div>
        <Button
          type="button"
          onClick={() =>
            isSignedIn
              ? setShowUploadModal(true)
              : openSignInPrompt({ reason: 'upload', afterSignIn: () => setShowUploadModal(true) })
          }
          className="gap-1.5 shrink-0 self-start sm:self-auto"
        >
          <Plus size={15} />
          Upload PYQ
        </Button>
      </header>

      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[0, 1, 2, 3].map((idx) => (
            <Card key={idx} className="p-5 flex items-center gap-4">
              <Skeleton className="w-11 h-11 rounded-lg shrink-0" />
              <div className="space-y-2 flex-1">
                <Skeleton className="h-6 w-20" />
                <Skeleton className="h-3 w-16" />
              </div>
            </Card>
          ))}
        </div>
      ) : years.length > 0 ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {years.map((year) => (
            <button
              key={year}
              type="button"
              onClick={() => navigate(`/pyqs/${semId}/${year}`)}
              className="w-full text-left p-5 rounded-xl bg-card border border-border shadow-card hover:bg-accent/50 hover:border-brass-border cursor-pointer transition-all flex items-center justify-between group"
            >
              <div className="flex items-center gap-4">
                <div className="w-11 h-11 rounded-lg bg-brass-muted text-brass-foreground flex items-center justify-center shrink-0">
                  <Calendar size={20} />
                </div>
                <div>
                  <h2 className="text-2xl font-bold text-foreground tabular-nums leading-none">{year}</h2>
                  <p className="text-xs text-textMuted uppercase tracking-wider mt-1.5">Exam Series</p>
                </div>
              </div>
              <ArrowRight className="text-textMuted group-hover:text-primaryText group-hover:translate-x-0.5 transition-all" size={18} />
            </button>
          ))}
        </div>
      ) : (
        <Card className="py-16 px-4 flex flex-col items-center justify-center text-center">
          <div className="w-12 h-12 rounded-xl bg-canvas border border-border flex items-center justify-center mb-3">
            <Calendar size={24} className="text-textMuted opacity-60" />
          </div>
          <p className="text-foreground font-semibold text-base">No PYQs Available</p>
          <p className="text-textMuted text-sm mt-1">
            There are no question papers uploaded for {semId} yet.
          </p>
          <Button
            type="button"
            onClick={() =>
              isSignedIn
                ? setShowUploadModal(true)
                : openSignInPrompt({ reason: 'upload', afterSignIn: () => setShowUploadModal(true) })
            }
            className="mt-5 gap-1.5"
          >
            <Plus size={15} />
            Upload PYQ
          </Button>
        </Card>
      )}

      {showUploadModal && (
        <PYQUploadModal
          defaultSemester={semId}
          onSuccess={() => fetchYears()}
          onClose={() => setShowUploadModal(false)}
        />
      )}
    </Layout>
  );
}
