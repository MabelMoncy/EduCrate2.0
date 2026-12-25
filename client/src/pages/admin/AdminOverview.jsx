import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { Loader2, ServerCrash, FileText, Database, Pin, FileQuestion, Clock, ArrowRight, HardDrive, Flame, RefreshCw } from 'lucide-react';
import { getResources, getPYQs, getPendingPYQs, getAdminStorageStats } from '../../lib/api';
import { VALID_SEMESTERS } from '../../lib/semesterData';
import { useAuth } from '../../context/AuthContext';

const formatBytes = (bytes = 0) => {
  const value = Number(bytes) || 0;
  if (value === 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const idx = Math.min(Math.floor(Math.log(value) / Math.log(1024)), units.length - 1);
  const scaled = value / (1024 ** idx);
  return `${scaled >= 100 || idx === 0 ? scaled.toFixed(0) : scaled.toFixed(2)} ${units[idx]}`;
};

export default function AdminOverview() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [resources, setResources] = useState([]);
  const [pyqCount, setPyqCount] = useState(0);
  const [pendingPyqCount, setPendingPyqCount] = useState(0);
  const [storageStats, setStorageStats] = useState(null);
  const [refreshingStorage, setRefreshingStorage] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const fetchAllData = async () => {
      try {
        setLoading(true);
        setError('');
        
        // Fetch resources, published PYQs, pending PYQs, and accurate storage stats in parallel
        const [resData, pyqs, pendingPyqs, storageData] = await Promise.all([
          getResources(),
          getPYQs(),
          getPendingPYQs(),
          getAdminStorageStats().catch(() => null),
        ]);
        setResources(resData || []);
        setPyqCount(Array.isArray(pyqs) ? pyqs.length : 0);
        setPendingPyqCount(Array.isArray(pendingPyqs) ? pendingPyqs.length : 0);
        setStorageStats(storageData);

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

  const handleRefreshStorage = useCallback(async () => {
    try {
      setRefreshingStorage(true);
      const fresh = await getAdminStorageStats({ refresh: true });
      setStorageStats(fresh);
    } catch {
      // Non-fatal: keep last known stats
    } finally {
      setRefreshingStorage(false);
    }
  }, []);

  const stats = useMemo(() => {
    const pinnedCount = resources.filter(resource => resource.isPinned).length;
    const semesterCounts = VALID_SEMESTERS.map(semester => ({
      semester,
      count: resources.filter(resource => resource.semester === semester).length,
    }));
    const maxCount = Math.max(1, ...semesterCounts.map(item => item.count));

    const b2Bytes = storageStats?.backblaze?.totalBytes || 0;
    const mongoBytes = storageStats?.mongodb?.usedBytes || 0;

    return {
      totalDocuments: resources.length,
      totalStorageBytes: b2Bytes + mongoBytes,
      pinnedCount,
      semesterCounts,
      maxCount,
    };
  }, [resources, storageStats]);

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
          label="Total Storage Used"
          value={storageStats ? formatBytes(stats.totalStorageBytes) : 'Unavailable'}
          helper="Backblaze B2 + MongoDB Atlas"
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
        <div className="mb-4 sm:mb-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-lg sm:text-xl font-bold text-foreground">Storage Breakdown</h2>
            <p className="text-xs sm:text-sm text-textMuted">
              Live usage across Backblaze B2, MongoDB Atlas, and Firebase against free-tier limits.
            </p>
          </div>
          <button
            type="button"
            onClick={handleRefreshStorage}
            disabled={refreshingStorage}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-canvas border border-border px-3.5 py-2 text-xs font-semibold text-foreground hover:bg-surfaceElevated transition-colors disabled:opacity-60 self-start sm:self-auto"
          >
            <RefreshCw size={14} className={refreshingStorage ? 'animate-spin' : ''} />
            Refresh Usage
          </button>
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          <StorageSplitCard
            title="Backblaze B2"
            subtitle="PDFs & WebP Thumbnails"
            Icon={HardDrive}
            usedLabel={formatBytes(storageStats?.backblaze?.totalBytes || 0)}
            limitLabel="10 GB free"
            percent={
              storageStats?.backblaze?.limitBytes
                ? ((storageStats.backblaze.totalBytes || 0) / storageStats.backblaze.limitBytes) * 100
                : 0
            }
            error={storageStats?.backblaze?.error}
            details={[
              `PDFs: ${storageStats?.backblaze?.pdfCount ?? 0} (${formatBytes(storageStats?.backblaze?.pdfBytes || 0)})`,
              `Thumbnails: ${storageStats?.backblaze?.thumbnailCount ?? 0} (${formatBytes(storageStats?.backblaze?.thumbnailBytes || 0)})`,
              `Total objects: ${storageStats?.backblaze?.totalObjects ?? 0}`,
            ]}
          />

          <StorageSplitCard
            title="MongoDB Atlas (M0)"
            subtitle="Metadata & Indexes"
            Icon={Database}
            usedLabel={formatBytes(storageStats?.mongodb?.usedBytes || 0)}
            limitLabel="512 MB free"
            percent={
              storageStats?.mongodb?.limitBytes
                ? ((storageStats.mongodb.usedBytes || 0) / storageStats.mongodb.limitBytes) * 100
                : 0
            }
            error={storageStats?.mongodb?.error}
            details={[
              `Data: ${formatBytes(storageStats?.mongodb?.dataSizeBytes || 0)} • Indexes: ${formatBytes(storageStats?.mongodb?.indexSizeBytes || 0)}`,
              `On-disk storageSize: ${formatBytes(storageStats?.mongodb?.storageSizeBytes || 0)}`,
              `${storageStats?.mongodb?.collections ?? 0} collections • ${storageStats?.mongodb?.documents ?? 0} docs`,
            ]}
          />

          <StorageSplitCard
            title="Firebase (Spark Plan)"
            subtitle="Authentication Only (No Firestore/Storage)"
            Icon={Flame}
            usedLabel="0 B"
            limitLabel="1 GiB Firestore / 50k MAUs"
            percent={
              storageStats?.firebase?.authLimitMau
                ? ((storageStats.firebase.authUsersCount || 0) / storageStats.firebase.authLimitMau) * 100
                : 0
            }
            error={storageStats?.firebase?.error}
            details={[
              `Auth users: ${storageStats?.firebase?.authUsersCount ?? 0} / ${(storageStats?.firebase?.authLimitMau ?? 50000).toLocaleString()} MAUs`,
              'Firestore / Firebase Storage: Not used (0 B)',
              'Student files are stored on Backblaze B2',
            ]}
          />
        </div>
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

function StorageSplitCard({ title, subtitle, Icon, usedLabel, limitLabel, percent, details = [], error }) {
  const clampedPercent = Math.min(100, Math.max(0, percent || 0));
  const barColor =
    clampedPercent >= 85 ? 'bg-red-500' : clampedPercent >= 65 ? 'bg-amber-500' : 'bg-primary';

  return (
    <div className="rounded-xl bg-canvas border border-border p-4 flex flex-col justify-between gap-3">
      <div>
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10 text-primaryText shrink-0">
              <Icon size={18} />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-foreground truncate">{title}</h3>
              <p className="text-[11px] text-textMuted truncate">{subtitle}</p>
            </div>
          </div>
          <span className="text-xs font-semibold text-textMuted tabular-nums shrink-0">
            {clampedPercent.toFixed(1)}%
          </span>
        </div>

        <div className="mt-3 flex items-baseline justify-between gap-2">
          <span className="text-xl font-bold text-foreground tabular-nums">{usedLabel}</span>
          <span className="text-xs text-textMuted tabular-nums">of {limitLabel}</span>
        </div>

        <div className="mt-2 h-2 rounded-full bg-border overflow-hidden">
          <div
            className={`h-full rounded-full transition-all ${barColor}`}
            style={{ width: `${clampedPercent}%` }}
          />
        </div>
      </div>

      {error ? (
        <p className="text-[11px] text-red-600 dark:text-red-400">{error}</p>
      ) : (
        <ul className="space-y-1 border-t border-border pt-2.5 text-[11px] text-textMuted tabular-nums">
          {details.map((line) => (
            <li key={line} className="truncate">{line}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
