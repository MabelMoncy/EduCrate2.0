import React, { useEffect, useMemo, useState } from 'react';
import { Eye, Loader2, Pin, PinOff, Plus, RefreshCw, ServerCrash, Trash2 } from 'lucide-react';
import { deleteResource, getAllResources, updateResourcePin } from '../../lib/api';
import { filterAdminItems, getAvailableSubjects, getAvailableYears } from '../../lib/adminFilters';
import AdminFilterBar, { DEFAULT_ADMIN_FILTERS } from '../../components/AdminFilterBar';
import ConfirmModal from '../../components/ConfirmModal';
import PDFPreviewModal from '../../components/PDFPreviewModal';
import SemesterUploadModal from '../../components/SemesterUploadModal';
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

export default function ResourceManagement() {
  const toast = useToast();
  const [resources, setResources] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [filters, setFilters] = useState(DEFAULT_ADMIN_FILTERS);
  const [busyId, setBusyId] = useState(null);
  const [previewResource, setPreviewResource] = useState(null);
  const [showUploadModal, setShowUploadModal] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);

  const fetchResources = async () => {
    try {
      setLoading(true);
      setError('');
      setResources(await getAllResources());
    } catch (err) {
      setError(err.message || 'Failed to load resources.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchResources();
  }, []);

  const availableSubjects = useMemo(
    () => getAvailableSubjects(resources, filters.semester),
    [resources, filters.semester]
  );

  const availableYears = useMemo(
    () => getAvailableYears(resources),
    [resources]
  );

  const filteredResources = useMemo(
    () => filterAdminItems(resources, filters),
    [resources, filters]
  );

  const handlePinToggle = async (resource) => {
    try {
      setBusyId(resource._id);
      const updated = await updateResourcePin(resource._id, !resource.isPinned);
      setResources((prev) => prev.map((item) => (item._id === updated._id ? updated : item)));
      toast.success(updated.isPinned ? 'Resource pinned.' : 'Resource unpinned.');
    } catch {
      toast.error('Could not update resource. Please try again.');
    } finally {
      setBusyId(null);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      setBusyId(deleteTarget._id);
      await deleteResource(deleteTarget._id);
      setResources((prev) => prev.filter((item) => item._id !== deleteTarget._id));
      toast.success('Resource moved to trash.');
      setDeleteTarget(null);
    } catch {
      toast.error('Could not delete resource. Please try again.');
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
              Manage Resources
            </h2>
            <p className="text-xs sm:text-sm text-textMuted mt-0.5">
              Upload study notes in bulk, pin department papers, or remove unsafe uploads.
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={fetchResources}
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
              Upload Notes
            </Button>
          </div>
        </div>

        <AdminFilterBar
          filters={filters}
          onChange={setFilters}
          onReset={() => setFilters(DEFAULT_ADMIN_FILTERS)}
          availableSubjects={availableSubjects}
          availableYears={availableYears}
          totalCount={resources.length}
          filteredCount={filteredResources.length}
          searchPlaceholder="Search notes by name, subject..."
          yearLabel="Upload Year"
          showPinFilter={true}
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
              {[0, 1, 2, 3, 4].map((idx) => (
                <div key={idx} className="p-4 flex items-center justify-between gap-4">
                  <div className="space-y-2 flex-1">
                    <Skeleton className="h-4 w-1/3" />
                    <Skeleton className="h-3 w-1/2" />
                  </div>
                  <Skeleton className="h-8 w-24" />
                </div>
              ))}
            </div>
          ) : (
            <>
              {/* Mobile Card View */}
              <div className="divide-y divide-border md:hidden">
                {filteredResources.length > 0 ? (
                  filteredResources.map((resource) => (
                    <div key={resource._id} className="p-4 space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <p className="font-semibold text-foreground text-sm truncate">{resource.title}</p>
                          {resource.description && (
                            <p className="text-xs text-textMuted truncate mt-0.5">{resource.description}</p>
                          )}
                        </div>
                        <Badge variant={resource.type === 'pyq' ? 'brass' : 'secondary'} className="shrink-0 text-[10px]">
                          {resource.type === 'pyq' ? 'PYQ' : 'Notes'}
                        </Badge>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 text-xs text-textMuted tabular-nums">
                        <Badge variant="outline" className="text-[10px] px-1.5 py-0">
                          {resource.semester}
                        </Badge>
                        <span className="truncate max-w-[180px] text-textSecondary">{resource.subject}</span>
                        <span>&bull; {resource.fileSize || '-'}</span>
                      </div>

                      <div className="flex items-center justify-between pt-1">
                        <span className="text-[11px] text-textMuted tabular-nums">
                          {resource.createdAt ? new Date(resource.createdAt).toLocaleDateString('en-IN') : '-'}
                        </span>
                        <div className="flex items-center gap-1">
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-sm"
                            onClick={() => setPreviewResource(resource)}
                            title="Preview"
                          >
                            <Eye size={15} />
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-sm"
                            onClick={() => handlePinToggle(resource)}
                            disabled={busyId === resource._id}
                            className={resource.isPinned ? 'text-brass-foreground bg-brass-muted' : 'text-textMuted'}
                            title={resource.isPinned ? 'Unpin' : 'Pin'}
                          >
                            {busyId === resource._id ? <Loader2 className="animate-spin" size={15} /> : resource.isPinned ? <PinOff size={15} /> : <Pin size={15} />}
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-sm"
                            onClick={() => setDeleteTarget(resource)}
                            disabled={busyId === resource._id}
                            className="text-textMuted hover:text-destructive hover:bg-destructive/10"
                            title="Delete"
                          >
                            <Trash2 size={15} />
                          </Button>
                        </div>
                      </div>
                    </div>
                  ))
                ) : (
                  <div className="px-4 py-12 text-center text-sm text-textMuted">
                    No resources found.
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
                      <TableHead>Subject</TableHead>
                      <TableHead>Type</TableHead>
                      <TableHead>Size</TableHead>
                      <TableHead>Date</TableHead>
                      <TableHead className="text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredResources.length > 0 ? (
                      filteredResources.map((resource) => (
                        <TableRow key={resource._id}>
                          <TableCell className="max-w-xs">
                            <p className="truncate font-medium text-foreground">{resource.title}</p>
                            {resource.description && (
                              <p className="truncate text-xs text-textMuted">{resource.description}</p>
                            )}
                          </TableCell>
                          <TableCell>
                            <Badge variant="outline" className="text-[11px] tabular-nums">
                              {resource.semester}
                            </Badge>
                          </TableCell>
                          <TableCell className="max-w-xs text-textSecondary">
                            <span className="line-clamp-1">{resource.subject}</span>
                          </TableCell>
                          <TableCell>
                            <Badge variant={resource.type === 'pyq' ? 'brass' : 'secondary'} className="text-[11px]">
                              {resource.type === 'pyq' ? 'PYQ' : 'Notes'}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-textSecondary tabular-nums text-xs">
                            {resource.fileSize || '-'}
                          </TableCell>
                          <TableCell className="text-textSecondary tabular-nums text-xs">
                            {resource.createdAt ? new Date(resource.createdAt).toLocaleDateString('en-IN') : '-'}
                          </TableCell>
                          <TableCell className="text-right">
                            <div className="flex items-center justify-end gap-1">
                              <Tooltip>
                                <TooltipTrigger asChild>
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="icon-sm"
                                    onClick={() => setPreviewResource(resource)}
                                    className="text-textMuted hover:text-primaryText"
                                  >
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
                                    onClick={() => handlePinToggle(resource)}
                                    disabled={busyId === resource._id}
                                    className={resource.isPinned ? 'text-brass-foreground bg-brass-muted' : 'text-textMuted hover:text-brass-foreground'}
                                  >
                                    {busyId === resource._id ? (
                                      <Loader2 className="animate-spin" size={15} />
                                    ) : resource.isPinned ? (
                                      <PinOff size={15} />
                                    ) : (
                                      <Pin size={15} />
                                    )}
                                  </Button>
                                </TooltipTrigger>
                                <TooltipContent>{resource.isPinned ? 'Unpin' : 'Pin'}</TooltipContent>
                              </Tooltip>

                              <Tooltip>
                                <TooltipTrigger asChild>
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="icon-sm"
                                    onClick={() => setDeleteTarget(resource)}
                                    disabled={busyId === resource._id}
                                    className="text-textMuted hover:text-destructive hover:bg-destructive/10"
                                  >
                                    <Trash2 size={15} />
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
                        <TableCell colSpan={7} className="h-24 text-center text-textMuted">
                          No resources found.
                        </TableCell>
                      </TableRow>
                    )}
                  </TableBody>
                </Table>
              </div>
            </>
          )}
        </Card>

        {previewResource && (
          <PDFPreviewModal
            resource={previewResource}
            onClose={() => setPreviewResource(null)}
          />
        )}

        <SemesterUploadModal
          isOpen={showUploadModal}
          onClose={() => setShowUploadModal(false)}
          onSuccess={fetchResources}
          semester="S1"
          uploadType="notes"
          allowSemesterSelect={true}
          isAdmin={true}
        />

        <ConfirmModal
          isOpen={Boolean(deleteTarget)}
          onClose={() => setDeleteTarget(null)}
          onConfirm={confirmDelete}
          busy={Boolean(deleteTarget && busyId === deleteTarget._id)}
          title="Delete Resource?"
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
