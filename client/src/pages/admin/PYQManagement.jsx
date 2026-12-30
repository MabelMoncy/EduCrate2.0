import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useSearchParams, useOutletContext } from 'react-router-dom';
import { Loader2, Trash2, FileQuestion, Plus, CheckCircle2, XCircle, Eye, AlertCircle, Pin, PinOff } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { getAllPYQs, getPendingPYQs, approvePYQ, rejectPYQ, deletePYQ, updatePYQPin } from '../../lib/api';
import { filterAdminItems, getAvailableSubjects, getAvailableYears } from '../../lib/adminFilters';
import AdminFilterBar, { DEFAULT_ADMIN_FILTERS } from '../../components/AdminFilterBar';
import ConfirmModal from '../../components/ConfirmModal';
import PYQUploadModal from '../../components/PYQUploadModal';
import PYQViewerModal from '../../components/PYQViewerModal';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Alert, AlertDescription } from '@/components/ui/alert';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';

export default function PYQManagement() {
  const { user } = useAuth();
  const toast = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const outletContext = useOutletContext() || {};
  const { refreshPendingCount } = outletContext;
  const [pyqs, setPyqs] = useState([]);
  const [pendingPyqs, setPendingPyqs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState(null);
  const [showUploadModal, setShowUploadModal] = useState(false);
  const [previewPyq, setPreviewPyq] = useState(null);
  const [rejectTarget, setRejectTarget] = useState(null);
  const [rejectReason, setRejectReason] = useState('');
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [filters, setFilters] = useState(DEFAULT_ADMIN_FILTERS);
  const initialTab = searchParams.get('tab') === 'pending' ? 'pending' : 'published';
  const [activeTab, setActiveTab] = useState(initialTab);

  const currentTabItems = activeTab === 'published' ? pyqs : pendingPyqs;

  const availableSubjects = useMemo(
    () => getAvailableSubjects(currentTabItems, filters.semester),
    [currentTabItems, filters.semester]
  );

  const availableYears = useMemo(
    () => getAvailableYears(currentTabItems),
    [currentTabItems]
  );

  const filteredPyqs = useMemo(
    () => filterAdminItems(currentTabItems, filters),
    [currentTabItems, filters]
  );

  useEffect(() => {
    const paramTab = searchParams.get('tab');
    if (paramTab === 'pending' || paramTab === 'published') {
      setActiveTab(paramTab);
    }
  }, [searchParams]);

  const fetchData = useCallback(async () => {
    try {
      setLoading(true);
      setError('');
      const [publishedData, pendingData] = await Promise.all([
        getAllPYQs(),
        getPendingPYQs(),
      ]);
      setPyqs(Array.isArray(publishedData) ? publishedData : []);
      setPendingPyqs(Array.isArray(pendingData) ? pendingData : []);
      if (refreshPendingCount) refreshPendingCount();
    } catch (err) {
      setError(err.message || 'Failed to load PYQs.');
    } finally {
      setLoading(false);
    }
  }, [refreshPendingCount]);

  useEffect(() => {
    if (user) {
      fetchData();
    }
  }, [user, fetchData]);

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    const id = deleteTarget._id;
    try {
      setBusyId(id);
      await deletePYQ(id);
      setPyqs((prev) => prev.filter((p) => p._id !== id));
      setPendingPyqs((prev) => prev.filter((p) => p._id !== id));
      if (refreshPendingCount) refreshPendingCount();
      toast.success('PYQ deleted.');
      setDeleteTarget(null);
    } catch (err) {
      toast.error(err.message || 'Failed to delete PYQ');
    } finally {
      setBusyId(null);
    }
  };

  const handleApprove = async (id) => {
    try {
      setBusyId(id);
      await approvePYQ(id);
      toast.success('PYQ approved and published.');
      await fetchData();
    } catch (err) {
      toast.error(err.message || 'Failed to approve PYQ');
    } finally {
      setBusyId(null);
    }
  };

  const handleReject = (pyq) => {
    setRejectTarget(pyq);
    setRejectReason('');
  };

  const confirmReject = async (e) => {
    e.preventDefault();
    if (!rejectTarget) return;
    try {
      setBusyId(rejectTarget._id);
      await rejectPYQ(rejectTarget._id, rejectReason.trim());
      setRejectTarget(null);
      setRejectReason('');
      toast.info('PYQ submission rejected.');
      await fetchData();
    } catch (err) {
      toast.error(err.message || 'Failed to reject PYQ');
    } finally {
      setBusyId(null);
    }
  };

  const handlePinToggle = async (pyq) => {
    try {
      setBusyId(pyq._id);
      const updated = await updatePYQPin(pyq._id, !pyq.isPinned);
      setPyqs((prev) =>
        prev
          .map((item) => (item._id === updated._id ? updated : item))
          .sort((a, b) => (b.isPinned ? 1 : 0) - (a.isPinned ? 1 : 0))
      );
      toast.success(updated.isPinned ? 'PYQ pinned.' : 'PYQ unpinned.');
    } catch (err) {
      toast.error(err.message || 'Could not update PYQ. Please try again.');
    } finally {
      setBusyId(null);
    }
  };

  const handleTabChange = (tab) => {
    setActiveTab(tab);
    setSearchParams(tab === 'pending' ? { tab: 'pending' } : {});
  };

  return (
    <TooltipProvider delayDuration={200}>
      <div className="space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-xl sm:text-2xl font-bold text-foreground tracking-tight">
              PYQ Management
            </h2>
            <p className="text-textMuted text-xs sm:text-sm mt-0.5">
              Moderate student PYQ submissions and manage published papers.
            </p>
          </div>
          <Button
            type="button"
            size="sm"
            onClick={() => setShowUploadModal(true)}
            className="gap-1.5 self-start sm:self-auto shrink-0"
          >
            <Plus size={14} />
            Upload PYQ
          </Button>
        </div>

        <Tabs value={activeTab} onValueChange={handleTabChange}>
          <TabsList>
            <TabsTrigger value="published" className="gap-2">
              Published
              <Badge variant="outline" className="px-1.5 py-0 text-[10px] tabular-nums">
                {pyqs.length}
              </Badge>
            </TabsTrigger>
            <TabsTrigger value="pending" className="gap-2">
              Pending Approval
              {pendingPyqs.length > 0 && (
                <Badge variant="brass" className="px-1.5 py-0 text-[10px] tabular-nums">
                  {pendingPyqs.length}
                </Badge>
              )}
            </TabsTrigger>
          </TabsList>
        </Tabs>

        {error && (
          <Alert variant="destructive">
            <AlertCircle className="h-4 w-4" />
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        <AdminFilterBar
          filters={filters}
          onChange={setFilters}
          onReset={() => setFilters(DEFAULT_ADMIN_FILTERS)}
          availableSubjects={availableSubjects}
          availableYears={availableYears}
          totalCount={currentTabItems.length}
          filteredCount={filteredPyqs.length}
          searchPlaceholder="Search PYQs by name, subject, year..."
          yearLabel="Exam Year"
          showPinFilter={activeTab === 'published'}
          showUploaderFilter={true}
          showYearSort={true}
        />

        <Card className="overflow-hidden">
          {loading ? (
            <div className="divide-y divide-border">
              {[0, 1, 2, 3].map((idx) => (
                <div key={idx} className="p-4 flex items-center justify-between gap-4">
                  <div className="space-y-2 flex-1">
                    <Skeleton className="h-4 w-1/3" />
                    <Skeleton className="h-3 w-1/2" />
                  </div>
                  <Skeleton className="h-8 w-24" />
                </div>
              ))}
            </div>
          ) : filteredPyqs.length === 0 ? (
            <div className="p-12 text-center text-sm text-textMuted">
              No PYQs found matching your filters.
            </div>
          ) : (
            <>
              {/* Mobile Card View */}
              <div className="divide-y divide-border md:hidden">
                {filteredPyqs.map((p) => (
                  <div key={p._id} className="p-4 space-y-2.5">
                    <div className="flex items-start gap-3">
                      <div className="p-2 rounded-lg bg-brass-muted text-brass-foreground shrink-0">
                        <FileQuestion size={16} />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold text-foreground line-clamp-2">{p.title}</p>
                        <p className="text-xs text-textMuted mt-0.5 truncate">{p.subject}</p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-xs text-textMuted tabular-nums">
                      <Badge variant="outline" className="text-[10px] px-1.5 py-0">{p.semester}</Badge>
                      <Badge variant="outline" className="text-[10px] px-1.5 py-0">{p.year}</Badge>
                      <span>&bull; {p.fileSize}</span>
                      <span className="capitalize">&bull; {p.uploadedByRole}</span>
                    </div>

                    <div className="flex items-center justify-end gap-1 pt-1">
                      {activeTab === 'pending' ? (
                        <>
                          <Button type="button" variant="ghost" size="icon-sm" onClick={() => setPreviewPyq(p)} title="Preview PDF">
                            <Eye size={16} />
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-sm"
                            disabled={busyId === p._id}
                            onClick={() => handleApprove(p._id)}
                            className="text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/10"
                            title="Approve"
                          >
                            <CheckCircle2 size={16} />
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-sm"
                            disabled={busyId === p._id}
                            onClick={() => handleReject(p)}
                            className="text-destructive hover:bg-destructive/10"
                            title="Reject"
                          >
                            <XCircle size={16} />
                          </Button>
                        </>
                      ) : (
                        <>
                          <Button type="button" variant="ghost" size="icon-sm" onClick={() => setPreviewPyq(p)} title="Preview PDF">
                            <Eye size={15} />
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-sm"
                            disabled={busyId === p._id}
                            onClick={() => handlePinToggle(p)}
                            className={p.isPinned ? 'text-brass-foreground bg-brass-muted' : 'text-textMuted'}
                            title={p.isPinned ? 'Unpin' : 'Pin'}
                          >
                            {busyId === p._id ? <Loader2 className="animate-spin" size={15} /> : p.isPinned ? <PinOff size={15} /> : <Pin size={15} />}
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-sm"
                            disabled={busyId === p._id}
                            onClick={() => setDeleteTarget(p)}
                            className="text-textMuted hover:text-destructive hover:bg-destructive/10"
                            title="Delete"
                          >
                            <Trash2 size={15} />
                          </Button>
                        </>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              {/* Desktop Table View */}
              <div className="hidden md:block">
                <Table>
                  <TableHeader className="bg-canvas">
                    <TableRow>
                      <TableHead>Title</TableHead>
                      <TableHead>Subject</TableHead>
                      <TableHead>Sem / Year</TableHead>
                      <TableHead>Uploaded By</TableHead>
                      <TableHead className="text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredPyqs.map((p) => (
                      <TableRow key={p._id}>
                        <TableCell>
                          <div className="flex items-center gap-3">
                            <div className="p-2 rounded-md bg-brass-muted text-brass-foreground shrink-0">
                              <FileQuestion size={15} />
                            </div>
                            <div className="min-w-0">
                              <p className="text-sm font-medium text-foreground line-clamp-1">{p.title}</p>
                              <p className="text-xs text-textMuted tabular-nums">{p.fileSize}</p>
                            </div>
                          </div>
                        </TableCell>
                        <TableCell className="text-sm text-textSecondary">{p.subject}</TableCell>
                        <TableCell>
                          <div className="flex items-center gap-1.5">
                            <Badge variant="outline" className="text-[11px] tabular-nums">{p.semester}</Badge>
                            <Badge variant="outline" className="text-[11px] tabular-nums">{p.year}</Badge>
                          </div>
                        </TableCell>
                        <TableCell className="text-sm text-textMuted capitalize">{p.uploadedByRole}</TableCell>
                        <TableCell className="text-right">
                          {activeTab === 'pending' ? (
                            <div className="flex items-center justify-end gap-1">
                              <Tooltip>
                                <TooltipTrigger asChild>
                                  <Button type="button" variant="ghost" size="icon-sm" onClick={() => setPreviewPyq(p)}>
                                    <Eye size={16} />
                                  </Button>
                                </TooltipTrigger>
                                <TooltipContent>Preview PDF</TooltipContent>
                              </Tooltip>
                              <Tooltip>
                                <TooltipTrigger asChild>
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="icon-sm"
                                    disabled={busyId === p._id}
                                    onClick={() => handleApprove(p._id)}
                                    className="text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/10"
                                  >
                                    <CheckCircle2 size={16} />
                                  </Button>
                                </TooltipTrigger>
                                <TooltipContent>Approve</TooltipContent>
                              </Tooltip>
                              <Tooltip>
                                <TooltipTrigger asChild>
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="icon-sm"
                                    disabled={busyId === p._id}
                                    onClick={() => handleReject(p)}
                                    className="text-destructive hover:bg-destructive/10"
                                  >
                                    <XCircle size={16} />
                                  </Button>
                                </TooltipTrigger>
                                <TooltipContent>Reject</TooltipContent>
                              </Tooltip>
                            </div>
                          ) : (
                            <div className="flex items-center justify-end gap-1">
                              <Tooltip>
                                <TooltipTrigger asChild>
                                  <Button type="button" variant="ghost" size="icon-sm" onClick={() => setPreviewPyq(p)}>
                                    <Eye size={15} />
                                  </Button>
                                </TooltipTrigger>
                                <TooltipContent>Preview PDF</TooltipContent>
                              </Tooltip>
                              <Tooltip>
                                <TooltipTrigger asChild>
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="icon-sm"
                                    disabled={busyId === p._id}
                                    onClick={() => handlePinToggle(p)}
                                    className={p.isPinned ? 'text-brass-foreground bg-brass-muted' : 'text-textMuted hover:text-brass-foreground'}
                                  >
                                    {busyId === p._id ? <Loader2 className="animate-spin" size={15} /> : p.isPinned ? <PinOff size={15} /> : <Pin size={15} />}
                                  </Button>
                                </TooltipTrigger>
                                <TooltipContent>{p.isPinned ? 'Unpin' : 'Pin'}</TooltipContent>
                              </Tooltip>
                              <Tooltip>
                                <TooltipTrigger asChild>
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="icon-sm"
                                    disabled={busyId === p._id}
                                    onClick={() => setDeleteTarget(p)}
                                    className="text-textMuted hover:text-destructive hover:bg-destructive/10"
                                  >
                                    <Trash2 size={15} />
                                  </Button>
                                </TooltipTrigger>
                                <TooltipContent>Delete</TooltipContent>
                              </Tooltip>
                            </div>
                          )}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </>
          )}
        </Card>

        {showUploadModal && (
          <PYQUploadModal
            isAdmin={true}
            onClose={() => setShowUploadModal(false)}
            onSuccess={fetchData}
          />
        )}

        {previewPyq && (
          <PYQViewerModal pyq={previewPyq} onClose={() => setPreviewPyq(null)} />
        )}

        <Dialog open={Boolean(rejectTarget)} onOpenChange={(open) => !open && setRejectTarget(null)}>
          <DialogContent className="sm:max-w-md">
            <form onSubmit={confirmReject} className="space-y-4">
              <DialogHeader>
                <DialogTitle>Reject PYQ Submission</DialogTitle>
                <DialogDescription className="text-xs">
                  Provide an optional reason for rejecting{' '}
                  <span className="font-semibold text-foreground">&quot;{rejectTarget?.title}&quot;</span> so the student knows what to fix before resubmitting.
                </DialogDescription>
              </DialogHeader>
              <Textarea
                rows={3}
                maxLength={500}
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                placeholder="e.g. Pages are blurry/illegible, or wrong exam year selected (optional)"
                className="bg-canvas resize-none"
              />
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setRejectTarget(null)}>
                  Cancel
                </Button>
                <Button type="submit" variant="destructive" disabled={Boolean(rejectTarget && busyId === rejectTarget._id)}>
                  {rejectTarget && busyId === rejectTarget._id ? 'Rejecting...' : 'Reject PYQ'}
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>

        <ConfirmModal
          isOpen={Boolean(deleteTarget)}
          onClose={() => setDeleteTarget(null)}
          onConfirm={confirmDelete}
          busy={Boolean(deleteTarget && busyId === deleteTarget._id)}
          title="Delete PYQ?"
          description={
            deleteTarget
              ? `Are you sure you want to delete "${deleteTarget.title}"?`
              : ''
          }
          confirmLabel="Delete"
        />
      </div>
    </TooltipProvider>
  );
}
