import React, { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { Loader2, ServerCrash, FileText, Database, Pin, FileQuestion, Clock, ArrowRight } from 'lucide-react';
import { getResources, getPYQs, getPendingPYQs } from '../../lib/api';
import { VALID_SEMESTERS } from '../../lib/semesterData';
import { useAuth } from '../../context/AuthContext';

const parseFileSizeMb = (fileSize = '') => {
  const value = Number.parseFloat(fileSize);
  return Number.isFinite(value) ? value : 0;
};

export default function AdminOverview() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [resources, setResources] = useState([]);
  const [pyqCount, setPyqCount] = useState(0);
  const [pendingPyqCount, setPendingPyqCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const fetchAllData = async () => {
      try {
        setLoading(true);
        setError('');
        
        // Fetch resources, published PYQs, and pending PYQs in parallel
        const [resData, pyqs, pendingPyqs] = await Promise.all([
          getResources(),
          getPYQs(),
          getPendingPYQs(),
        ]);
        setResources(resData || []);
        setPyqCount(Array.isArray(pyqs) ? pyqs.length : 0);
        setPendingPyqCount(Array.isArray(pendingPyqs) ? pendingPyqs.length : 0);

      } catch (err) {
        setError(err.message || 'Failed to load admin overview.');
      } finally {
        setLoading(false);
      }
    };

    if (user) {
      fetchAllData();
    }
  }, [user]);

  const stats = useMemo(() => {
    const totalStorageMb = resources.reduce((sum, resource) => sum + parseFileSizeMb(resource.fileSize), 0);
    const pinnedCount = resources.filter(resource => resource.isPinned).length;
    const semesterCounts = VALID_SEMESTERS.map(semester => ({
      semester,
      count: resources.filter(resource => resource.semester === semester).length,
    }));
    const maxCount = Math.max(1, ...semesterCounts.map(item => item.count));

    return {
      totalDocuments: resources.length,
      totalStorageMb,
      pinnedCount,
      semesterCounts,
      maxCount,
    };
  }, [resources]);

  if (loading) {
    return (
      <div className="flex items-center gap-3 rounded-xl bg-surface border border-border p-5 text-textMuted">
        <Loader2 className="animate-spin text-primary" size={20} />
        Loading admin overview...
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex items-center gap-3 rounded-xl border border-red-500/25 bg-red-500/10 p-5 text-red-700 dark:text-red-300">
        <ServerCrash size={20} />
        {error}
      </div>
    );
  }

  return (
    <div className="space-y-8">
      {pendingPyqCount > 0 && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-5">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-500/20 text-amber-700 dark:text-amber-300 shrink-0">
              <Clock size={20} />
            </div>
            <div>
              <h3 className="text-base font-bold text-foreground">
                {pendingPyqCount} Pending PYQ Upload{pendingPyqCount !== 1 ? 's' : ''} Awaiting Review
              </h3>
              <p className="text-xs text-amber-800 dark:text-amber-200/80 mt-0.5">
                Students have uploaded question papers that need admin approval before appearing in the student portal.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => navigate('/admin/pyqs?tab=pending')}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-amber-500 px-4 py-2.5 text-sm font-semibold text-slate-950 transition-colors hover:bg-amber-400 shrink-0"
          >
            Review Pending PYQs
            <ArrowRight size={16} />
          </button>
        </div>
      )}

      <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 sm:gap-4">
        <StatCard
          label="Total Notes"
          value={stats.totalDocuments}
          helper="Study materials in MongoDB"
          Icon={FileText}
        />
        <StatCard
          label="Total Storage"
          value={`${stats.totalStorageMb.toFixed(2)} MB`}
          helper="Estimated Notes storage"
          Icon={Database}
        />
        <StatCard
          label="Pinned Notes"
          value={stats.pinnedCount}
          helper="Shown in Department Papers"
          Icon={Pin}
        />
        <StatCard
          label="Total Published PYQs"
          value={pyqCount}
          helper="Total live question papers"
          Icon={FileQuestion}
        />
        <StatCard
          label="Pending PYQ Approvals"
          value={pendingPyqCount}
          helper="Student uploads awaiting review"
          Icon={Clock}
        />
      </section>

      <section className="rounded-2xl bg-surface border border-border shadow-card p-4 sm:p-6">
        <div className="mb-4 sm:mb-6">
          <h2 className="text-lg sm:text-xl font-bold text-foreground">Uploads by Semester</h2>
          <p className="text-xs sm:text-sm text-textMuted">A quick distribution view across S1-S8.</p>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
          {stats.semesterCounts.map(({ semester, count }) => (
            <div key={semester} className="rounded-xl bg-canvas border border-border p-4">
              <div className="mb-3 flex items-center justify-between">
                <span className="font-semibold text-foreground">{semester}</span>
                <span className="text-sm text-textMuted">{count} file{count !== 1 ? 's' : ''}</span>
              </div>
              <div className="h-2 rounded-full bg-border">
                <div
                  className="h-full rounded-full bg-primary"
                  style={{ width: `${(count / stats.maxCount) * 100}%` }}
                />
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

function StatCard({ label, value, helper, Icon }) {
  return (
    <div className="rounded-2xl bg-surface border border-border shadow-card p-6">
      <div className="mb-5 flex h-11 w-11 items-center justify-center rounded-xl bg-primary/10 text-primaryText">
        <Icon size={22} />
      </div>
      <p className="text-sm font-medium text-textMuted">{label}</p>
      <p className="mt-1 text-3xl font-bold text-foreground">{value}</p>
      <p className="mt-2 text-xs text-textMuted">{helper}</p>
    </div>
  );
}
