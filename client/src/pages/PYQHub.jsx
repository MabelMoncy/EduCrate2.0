import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import Layout from '../components/Layout';
import { Lock, Plus } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import PYQUploadModal from '../components/PYQUploadModal';
import usePageMeta from '../hooks/usePageMeta';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from '@/components/ui/breadcrumb';

export default function PYQHub() {
  usePageMeta({
    title: 'KTU B.Tech 2024 Scheme PYQ Hub — Previous Year Question Papers | EduCrate',
    description:
      'Browse and download KTU B.Tech 2024 Scheme Previous Year Question Papers (PYQs) organized by semester (S1–S8), exam year, and subject.',
    path: '/pyqs',
  });
  const navigate = useNavigate();
  const { isSignedIn, openSignInPrompt } = useAuth();
  const [showUploadModal, setShowUploadModal] = useState(false);

  const semesters = [
    { id: 'S1', title: 'Semester 1', status: 'active' },
    { id: 'S2', title: 'Semester 2', status: 'active' },
    { id: 'S3', title: 'Semester 3', status: 'active' },
    { id: 'S4', title: 'Semester 4', status: 'active' },
    { id: 'S5', title: 'Semester 5', status: 'active' },
    { id: 'S6', title: 'Semester 6', status: 'active' },
    { id: 'S7', title: 'Semester 7', status: 'active' },
    { id: 'S8', title: 'Semester 8', status: 'active' },
  ];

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
            <BreadcrumbPage>PYQ Hub (2024 Scheme)</BreadcrumbPage>
          </BreadcrumbItem>
        </BreadcrumbList>
      </Breadcrumb>

      <header className="mb-8 pb-5 border-b border-border flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-foreground tracking-tight mb-1.5">
            2024 Scheme PYQs
          </h1>
          <p className="text-textMuted max-w-2xl text-sm">
            Access previous year question papers curated for the 2024 academic scheme. Select your semester to view available examination cycles.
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

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4">
        {semesters.map((s) => {
          const isActive = s.status === 'active';

          return (
            <button
              key={s.id}
              type="button"
              disabled={!isActive}
              onClick={() => isActive && navigate(`/pyqs/${s.id}`)}
              className={`text-left relative p-4 rounded-xl border transition-all h-28 flex flex-col justify-between group ${
                isActive
                  ? 'bg-card border-border shadow-card hover:bg-accent/50 hover:border-brass-border cursor-pointer'
                  : 'bg-canvas border-border opacity-60 cursor-not-allowed'
              }`}
            >
              <div className="flex items-center justify-between w-full">
                <span className="text-xs font-semibold px-2 py-0.5 rounded-md bg-canvas border border-border text-textSecondary tabular-nums">
                  {s.id}
                </span>

                <div className="flex items-center gap-1.5">
                  {!isActive && <Lock size={13} className="text-textMuted" aria-label="Locked" />}
                  <Badge variant="brass" className="text-[10px] px-2 py-0">
                    PYQs
                  </Badge>
                </div>
              </div>

              <div>
                <h2 className={`text-base font-semibold ${isActive ? 'text-foreground group-hover:text-primaryText transition-colors' : 'text-textMuted'}`}>
                  {s.title}
                </h2>
                <p className="text-xs text-textMuted mt-0.5">
                  {isActive ? 'View Exam Years' : 'Not Available'}
                </p>
              </div>
            </button>
          );
        })}
      </div>

      {showUploadModal && (
        <PYQUploadModal onClose={() => setShowUploadModal(false)} />
      )}
    </Layout>
  );
}
