import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ServerCrash,
  FileText,
  Database,
  Pin,
  FileQuestion,
  Clock,
  ArrowRight,
  HardDrive,
  Flame,
  RefreshCw,
} from 'lucide-react';
import { getAllResources, getAllPYQs, getPendingPYQs, getAdminStorageStats } from '../../lib/api';
import { VALID_SEMESTERS } from '../../lib/semesterData';
import { useAuth } from '../../context/AuthContext';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { Skeleton } from '@/components/ui/skeleton';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';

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

        const [resData, pyqs, pendingPyqs, storageData] = await Promise.all([
          getAllResources(),
          getAllPYQs(),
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
      // Non-fatal
    } finally {
      setRefreshingStorage(false);
    }
  }, []);

  const stats = useMemo(() => {
    const pinnedCount = resources.filter((resource) => resource.isPinned).length;
    const semesterCounts = VALID_SEMESTERS.map((semester) => ({
      semester,
      count: resources.filter((resource) => resource.semester === semester).length,
    }));
    const maxCount = Math.max(1, ...semesterCounts.map((item) => item.count));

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
      <div className="space-y-6">
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 sm:gap-4">
          {[0, 1, 2, 3, 4].map((idx) => (
            <Card key={idx} className="p-4 space-y-3">
              <Skeleton className="h-4 w-24" />
              <Skeleton className="h-7 w-16" />
              <Skeleton className="h-3 w-28" />
            </Card>
          ))}
        </div>
        <Card className="p-6 space-y-4">
          <Skeleton className="h-5 w-44" />
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <Skeleton className="h-36 rounded-lg" />
            <Skeleton className="h-36 rounded-lg" />
            <Skeleton className="h-36 rounded-lg" />
          </div>
        </Card>
      </div>
    );
  }

  if (error) {
    return (
      <Alert variant="destructive">
        <ServerCrash className="h-4 w-4" />
        <AlertDescription>{error}</AlertDescription>
      </Alert>
    );
  }

  return (
    <div className="space-y-6">
      {pendingPyqCount > 0 && (
        <Alert className="border-brass-border bg-brass-muted text-brass-foreground flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <Clock size={18} className="mt-0.5 shrink-0" />
            <div>
              <AlertTitle className="text-foreground">
                {pendingPyqCount} Pending PYQ Upload{pendingPyqCount !== 1 ? 's' : ''} Awaiting Review
              </AlertTitle>
              <AlertDescription className="text-xs text-brass-foreground/90">
                Students have uploaded question papers that need admin approval before appearing in the student portal.
              </AlertDescription>
            </div>
          </div>
          <Button
            type="button"
            variant="brass"
            size="sm"
            onClick={() => navigate('/admin/pyqs?tab=pending')}
            className="gap-1.5 shrink-0 self-start sm:self-center"
          >
            Review Pending
            <ArrowRight size={14} />
          </Button>
        </Alert>
      )}

      {/* Compact 5-Card KPI Grid */}
      <section className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 sm:gap-4">
        <StatCard
          label="Total Notes"
          value={stats.totalDocuments}
          helper="Materials in MongoDB"
          Icon={FileText}
        />
        <StatCard
          label="Storage Used"
          value={storageStats ? formatBytes(stats.totalStorageBytes) : 'Unavailable'}
          helper="B2 + MongoDB Atlas"
          Icon={Database}
        />
        <StatCard
          label="Pinned Notes"
          value={stats.pinnedCount}
          helper="Department highlights"
          Icon={Pin}
        />
        <StatCard
          label="Published PYQs"
          value={pyqCount}
          helper="Live question papers"
          Icon={FileQuestion}
        />
        <StatCard
          label="Pending PYQs"
          value={pendingPyqCount}
          helper="Awaiting moderation"
          Icon={Clock}
          accentBrass={pendingPyqCount > 0}
        />
      </section>

      {/* Storage Breakdown */}
      <Card>
        <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4">
          <div>
            <CardTitle className="text-base sm:text-lg">Storage Breakdown</CardTitle>
            <CardDescription className="text-xs sm:text-sm">
              Live usage across Backblaze B2, MongoDB Atlas, and Firebase against free-tier limits.
            </CardDescription>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleRefreshStorage}
            disabled={refreshingStorage}
            className="gap-1.5 self-start sm:self-auto"
          >
            <RefreshCw size={13} className={refreshingStorage ? 'animate-spin' : ''} />
            Refresh Usage
          </Button>
        </CardHeader>

        <CardContent className="grid grid-cols-1 gap-4 lg:grid-cols-3">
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
            subtitle="Authentication Only"
            Icon={Flame}
            usedLabel="0 B"
            limitLabel="1 GiB Firestore"
            percent={0}
            error={storageStats?.firebase?.error}
            details={[
              `Auth users: ${storageStats?.firebase?.authUsersCount ?? 0} / ${(storageStats?.firebase?.authLimitMau ?? 50000).toLocaleString()} MAUs`,
              'Firestore / Firebase Storage: Not used (0 B)',
              'Student files are stored on Backblaze B2',
            ]}
          />
        </CardContent>
      </Card>

      {/* Semester Distribution */}
      <Card>
        <CardHeader className="pb-4">
          <CardTitle className="text-base sm:text-lg">Uploads by Semester</CardTitle>
          <CardDescription className="text-xs sm:text-sm">
            Distribution of study notes across S1–S8.
          </CardDescription>
        </CardHeader>

        <CardContent className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
          {stats.semesterCounts.map(({ semester, count }) => (
            <div key={semester} className="rounded-lg bg-canvas border border-border p-3.5">
              <div className="mb-2.5 flex items-center justify-between">
                <span className="text-sm font-semibold text-foreground">{semester}</span>
                <span className="text-xs text-textMuted tabular-nums">
                  {count} file{count !== 1 ? 's' : ''}
                </span>
              </div>
              <Progress value={(count / stats.maxCount) * 100} className="h-1.5" />
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}

function StatCard({ label, value, helper, Icon, accentBrass = false }) {
  return (
    <Card className="p-4 flex flex-col justify-between gap-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-textMuted truncate">{label}</span>
        <div
          className={`p-1.5 rounded-md shrink-0 ${
            accentBrass
              ? 'bg-brass-muted text-brass-foreground'
              : 'bg-secondary text-primaryText'
          }`}
        >
          <Icon size={14} />
        </div>
      </div>
      <div>
        <p className="text-2xl font-bold text-foreground tabular-nums leading-tight">{value}</p>
        <p className="text-[11px] text-textMuted mt-0.5 truncate">{helper}</p>
      </div>
    </Card>
  );
}

function StorageSplitCard({ title, subtitle, Icon, usedLabel, limitLabel, percent, details = [], error }) {
  const clampedPercent = Math.min(100, Math.max(0, percent || 0));

  return (
    <div className="rounded-lg bg-canvas border border-border p-4 flex flex-col justify-between gap-3">
      <div>
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-8 w-8 items-center justify-center rounded-md bg-secondary text-primaryText shrink-0">
              <Icon size={16} />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-semibold text-foreground truncate">{title}</h3>
              <p className="text-[11px] text-textMuted truncate">{subtitle}</p>
            </div>
          </div>
          <span className="text-xs font-semibold text-textMuted tabular-nums shrink-0">
            {clampedPercent.toFixed(1)}%
          </span>
        </div>

        <div className="mt-3 flex items-baseline justify-between gap-2">
          <span className="text-lg font-bold text-foreground tabular-nums">{usedLabel}</span>
          <span className="text-xs text-textMuted tabular-nums">of {limitLabel}</span>
        </div>

        <Progress value={clampedPercent} className="mt-2 h-1.5" />
      </div>

      {error ? (
        <p className="text-[11px] text-destructive">{error}</p>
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
