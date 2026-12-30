import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Eye, Loader2, Plus, RefreshCw, ServerCrash, Trash2 } from 'lucide-react';
import { deleteSyllabus, getSyllabi } from '../../lib/api';
import { filterAdminItems, getAvailableYears } from '../../lib/adminFilters';
import AdminFilterBar, { DEFAULT_ADMIN_FILTERS } from '../../components/AdminFilterBar';
import ConfirmModal from '../../components/ConfirmModal';
import PDFViewerModal from '../../components/PDFViewerModal';
import SyllabusUploadModal from '../../components/SyllabusUploadModal';
import { useToast } from '../../context/ToastContext';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Alert, AlertDescription } from '@/components/ui/alert';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';

export default function SyllabusManagement() {
  const toast = useToast();
  const [syllabi, setSyllabi] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [filters, setFilters] = useState(DEFAULT_ADMIN_FILTERS);
  const [busyId, setBusyId] = useState(null);
  const [previewTarget, setPreviewTarget] = useState(null);
  const [showUploadModal, setShowUploadModal] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);

  const fetchSyllabi = useCallback(async () => {
    try {
      setLoading(true);
      setError('');
      setSyllabi(await getSyllabi());
    } catch (err) {
      setError(err.message || 'Failed to load syllabi.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchSyllabi();
  }, [fetchSyllabi]);

  const availableYears = useMemo(() => getAvailableYears(syllabi), [syllabi]);

  const filteredSyllabi = useMemo(
    () => filterAdminItems(syllabi, filters),
    [syllabi, filters]
  );

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      setBusyId(deleteTarget._id);
      await deleteSyllabus(deleteTarget._id);
      setSyllabi((prev) => prev.filter((s) => s._id !== deleteTarget._id));
      toast.success('Syllabus deleted.');
      setDeleteTarget(null);
    } catch (err) {
      toast.error(err.message || 'Could not delete syllabus. Please try again.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <TooltipProvider delayDuration={200}>
      <div className="space-y-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-xl sm:text-2xl font-bold text-foreground tracking-tight">
              Manage Syllabus
            </h2>
            <p className="text-xs sm:text-sm text-textMuted mt-0.5">
              Bulk-upload up to 10 syllabus PDFs per semester or remove outdated files.
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={fetchSyllabi}
              disabled={loading}
              className="gap-1.5"
            >
              <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
              Refresh
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={() => setShowUploadModal(true)}
              className="gap-1.5"
            >
              <Plus size={14} />
              Upload Syllabus
            </Button>
          </div>
        </div>

        <AdminFilterBar
          filters={filters}
          onChange={setFilters}
          onReset={() => setFilters(DEFAULT_ADMIN_FILTERS)}
          availableSubjects={[]}
          availableYears={availableYears}
          totalCount={syllabi.length}
          filteredCount={filteredSyllabi.length}
          searchPlaceholder="Search syllabus by title, semester..."
          yearLabel="Upload Year"
        />

        {error && (
          <Alert variant="destructive">
            <ServerCrash className="h-4 w-4" />
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        <Card className="overflow-hidden">
          {loading ? (
            <div className="divide-y divide-border">
              {[0, 1, 2, 3].map((idx) => (
                <div key={idx} className="p-4 flex items-center justify-between gap-4">
                  <div className="space-y-2 flex-1">
                    <Skeleton className="h-4 w-1/3" />
                    <Skeleton className="h-3 w-1/2" />
                  </div>
                  <Skeleton className="h-8 w-20" />
                </div>
              ))}
            </div>
          ) : (
            <>
              {/* Mobile Card View */}
              <div className="divide-y divide-border md:hidden">
                {filteredSyllabi.length > 0 ? (
                  filteredSyllabi.map((item) => (
                    <div key={item._id} className="p-4 space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <p className="font-semibold text-foreground text-sm truncate">{item.title}</p>
                          {item.description && (
                            <p className="text-xs text-textMuted truncate mt-0.5">{item.description}</p>
                          )}
                        </div>
                        <Badge variant="outline" className="shrink-0 text-[10px]">
                          Syllabus
                        </Badge>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 text-xs text-textMuted tabular-nums">
                        <Badge variant="outline" className="text-[10px] px-1.5 py-0">
                          {item.semester}
                        </Badge>
                        <span>&bull; {item.fileSize || '-'}</span>
                      </div>

                      <div className="flex items-center justify-between pt-1">
                        <span className="text-[11px] text-textMuted tabular-nums">
                          {item.createdAt ? new Date(item.createdAt).toLocaleDateString('en-IN') : '-'}
                        </span>
                        <div className="flex items-center gap-1">
                          <Button type="button" variant="ghost" size="icon-sm" onClick={() => setPreviewTarget(item)} title="Preview">
                            <Eye size={15} />
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-sm"
                            onClick={() => setDeleteTarget(item)}
                            disabled={busyId === item._id}
                            className="text-textMuted hover:text-destructive hover:bg-destructive/10"
                            title="Delete"
                          >
                            {busyId === item._id ? <Loader2 className="animate-spin" size={15} /> : <Trash2 size={15} />}
                          </Button>
                        </div>
                      </div>
                    </div>
                  ))
                ) : (
                  <div className="px-4 py-12 text-center text-sm text-textMuted">
                    No syllabi found.
                  </div>
                )}
              </div>

              {/* Desktop Table View */}
              <div className="hidden md:block">
                <Table>
                  <TableHeader className="bg-canvas">
                    <TableRow>
                      <TableHead>Title</TableHead>
                      <TableHead>Semester</TableHead>
                      <TableHead>Type</TableHead>
                      <TableHead>Size</TableHead>
                      <TableHead>Date</TableHead>
                      <TableHead className="text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredSyllabi.length > 0 ? (
                      filteredSyllabi.map((item) => (
                        <TableRow key={item._id}>
                          <TableCell className="max-w-xs">
                            <p className="truncate font-medium text-foreground">{item.title}</p>
                            {item.description && (
                              <p className="truncate text-xs text-textMuted">{item.description}</p>
                            )}
                          </TableCell>
                          <TableCell>
                            <Badge variant="outline" className="text-[11px] tabular-nums">
                              {item.semester}
                            </Badge>
                          </TableCell>
                          <TableCell>
                            <Badge variant="outline" className="text-[11px]">Syllabus</Badge>
                          </TableCell>
                          <TableCell className="text-textSecondary tabular-nums text-xs">
                            {item.fileSize || '-'}
                          </TableCell>
                          <TableCell className="text-textSecondary tabular-nums text-xs">
                            {item.createdAt ? new Date(item.createdAt).toLocaleDateString('en-IN') : '-'}
                          </TableCell>
                          <TableCell className="text-right">
                            <div className="flex items-center justify-end gap-1">
                              <Tooltip>
                                <TooltipTrigger asChild>
                                  <Button type="button" variant="ghost" size="icon-sm" onClick={() => setPreviewTarget(item)}>
                                    <Eye size={15} />
                                  </Button>
                                </TooltipTrigger>
                                <TooltipContent>Preview</TooltipContent>
                              </Tooltip>
                              <Tooltip>
                                <TooltipTrigger asChild>
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="icon-sm"
                                    onClick={() => setDeleteTarget(item)}
                                    disabled={busyId === item._id}
                                    className="text-textMuted hover:text-destructive hover:bg-destructive/10"
                                  >
                                    {busyId === item._id ? <Loader2 className="animate-spin" size={15} /> : <Trash2 size={15} />}
                                  </Button>
                                </TooltipTrigger>
                                <TooltipContent>Delete</TooltipContent>
                              </Tooltip>
                            </div>
                          </TableCell>
                        </TableRow>
                      ))
                    ) : (
                      <TableRow>
                        <TableCell colSpan={6} className="h-24 text-center text-textMuted">
                          No syllabi found.
                        </TableCell>
                      </TableRow>
                    )}
                  </TableBody>
                </Table>
              </div>
            </>
          )}
        </Card>

        {previewTarget && (
          <PDFViewerModal
            syllabus={previewTarget}
            onClose={() => setPreviewTarget(null)}
          />
        )}

        <SyllabusUploadModal
          isOpen={showUploadModal}
          onClose={() => setShowUploadModal(false)}
          onSuccess={fetchSyllabi}
          semester={filters.semester !== 'all' ? filters.semester : 'S1'}
        />

        <ConfirmModal
          isOpen={Boolean(deleteTarget)}
          onClose={() => setDeleteTarget(null)}
          onConfirm={confirmDelete}
          busy={Boolean(deleteTarget && busyId === deleteTarget._id)}
          title="Delete Syllabus?"
          description={
            deleteTarget
              ? `Delete "${deleteTarget.title}"? This permanently moves it to trash.`
              : ''
          }
          confirmLabel="Delete"
        />
      </div>
    </TooltipProvider>
  );
}
