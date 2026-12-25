import React, { useState, useEffect, useCallback } from 'react';
import { Navigate, useNavigate, useParams } from 'react-router-dom';
import Layout from '../components/Layout';
import NotFound from './NotFound';
import { ArrowRight, Calendar, Loader2, Plus } from 'lucide-react';
import { getAllPYQs } from '../lib/api';
import { VALID_SEMESTERS } from '../lib/semesterData';
import { useAuth } from '../context/AuthContext';
import PYQUploadModal from '../components/PYQUploadModal';
import usePageMeta from '../hooks/usePageMeta';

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
      // Extract unique years
      const uniqueYears = [...new Set(list.map(p => p.year))].sort((a, b) => b - a);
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
      <header className="mb-10">
        <div className="flex items-center gap-2 text-sm text-textMuted mb-4">
          <button type="button" className="hover:text-foreground transition-colors" onClick={() => navigate('/pyqs')}>PYQ Hub</button>
          <ArrowRight size={14} />
          <span className="text-foreground font-medium">{semId} Years</span>
        </div>
        <h2 className="text-3xl md:text-4xl font-bold text-foreground mb-3">Select Year for {semId}</h2>
        <p className="text-textMuted max-w-2xl text-sm md:text-base">
          Choose an academic year to view the available question papers.
        </p>
      </header>

      {loading ? (
        <div className="flex flex-col items-center justify-center py-20 text-textMuted">
          <Loader2 className="animate-spin mb-4 text-primary" size={32} />
          <p>Loading available years...</p>
        </div>
      ) : years.length > 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-4 gap-6">
          {years.map(year => (
            <button
              key={year}
              type="button"
              onClick={() => navigate(`/pyqs/${semId}/${year}`)}
              className="w-full text-left p-6 rounded-2xl bg-surface border border-border shadow-card hover:bg-surfaceElevated hover:border-primary/40 hover:shadow-card-hover cursor-pointer transition-all flex items-center justify-between group"
            >
              <div className="flex items-center gap-4">
                <div className="w-12 h-12 rounded-xl bg-primary/10 text-primaryText flex items-center justify-center group-hover:scale-105 transition-transform">
                  <Calendar size={24} />
                </div>
                <div>
                  <h4 className="text-2xl font-bold text-foreground tabular-nums">{year}</h4>
                  <p className="text-xs text-textMuted uppercase tracking-wider mt-1">Series</p>
                </div>
              </div>
              <ArrowRight className="text-primaryText opacity-0 group-hover:opacity-100 group-hover:translate-x-1 transition-all" size={20} />
            </button>
          ))}
        </div>
      ) : (
        <div className="flex flex-col items-center justify-center py-20 text-center">
          <div className="w-16 h-16 rounded-2xl bg-canvas border border-border flex items-center justify-center mb-4">
            <Calendar size={32} className="text-textMuted opacity-50" />
          </div>
          <p className="text-foreground font-medium text-lg">No PYQs Available</p>
          <p className="text-textMuted text-sm mt-2">There are no question papers uploaded for {semId} yet.</p>
          <button
            type="button"
            onClick={() =>
              isSignedIn
                ? setShowUploadModal(true)
                : openSignInPrompt({ reason: 'upload', afterSignIn: () => setShowUploadModal(true) })
            }
            className="mt-5 inline-flex items-center justify-center gap-2 bg-primary hover:bg-primaryHover text-white px-4 py-2.5 rounded-xl text-sm font-semibold transition-colors shadow-sm"
          >
            <Plus size={16} />
            Upload PYQ
          </button>
        </div>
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
