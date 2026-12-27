import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useSearchParams, useOutletContext } from 'react-router-dom';
import { Loader2, Trash2, FileQuestion, Plus, CheckCircle2, XCircle, Eye, AlertCircle, Pin, PinOff } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { getAllPYQs, getPendingPYQs, approvePYQ, rejectPYQ, deletePYQ, updatePYQPin } from '../../lib/api';
import { filterAdminItems, getAvailableSubjects, getAvailableYears } from '../../lib/adminFilters';
import AdminFilterBar, { DEFAULT_ADMIN_FILTERS } from '../../components/AdminFilterBar';
import PYQUploadModal from '../../components/PYQUploadModal';
import PYQViewerModal from '../../components/PYQViewerModal';

export default function PYQManagement() {
  const { user } = useAuth();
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

  const handleDelete = async (id) => {
    if (!window.confirm('Are you sure you want to delete this PYQ?')) return;
    try {
      setBusyId(id);
      await deletePYQ(id);
      setPyqs(prev => prev.filter(p => p._id !== id));
      setPendingPyqs(prev => prev.filter(p => p._id !== id));
      if (refreshPendingCount) refreshPendingCount();
    } catch (err) {
      alert(err.message || 'Failed to delete PYQ');
    } finally {
      setBusyId(null);
    }
  };

  const handleApprove = async (id) => {
    try {
      setBusyId(id);
      await approvePYQ(id);
      await fetchData();
    } catch (err) {
      alert(err.message || 'Failed to approve PYQ');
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
      await fetchData();
    } catch (err) {
      alert(err.message || 'Failed to reject PYQ');
    } finally {
      setBusyId(null);
    }
  };

  const handlePinToggle = async (pyq) => {
    try {
      setBusyId(pyq._id);
      const updated = await updatePYQPin(pyq._id, !pyq.isPinned);
      setPyqs(prev =>
        prev
          .map(item => (item._id === updated._id ? updated : item))
          .sort((a, b) => (b.isPinned ? 1 : 0) - (a.isPinned ? 1 : 0))
      );
    } catch (err) {
      alert(err.message || 'Could not update PYQ. Please try again.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl sm:text-2xl font-bold text-foreground">PYQ Management</h2>
          <p className="text-textMuted text-xs sm:text-sm mt-1">Manage question papers and upload new ones.</p>
        </div>
        <button
          onClick={() => setShowUploadModal(true)}
          className="inline-flex items-center justify-center gap-2 bg-primary hover:bg-primaryHover text-white px-4 py-2.5 rounded-xl text-sm font-semibold transition-colors shadow-lg shadow-primary/20 w-full sm:w-auto shrink-0"
        >
          <Plus size={16} />
          Upload PYQ
        </button>
      </div>

      <div className="flex items-center gap-4 border-b border-border mb-6 pb-2 overflow-x-auto">
        <button
          onClick={() => { setActiveTab('published'); setSearchParams({}); }}
          className={`whitespace-nowrap pb-2 px-2 text-sm font-semibold transition-colors border-b-2 ${activeTab === 'published' ? 'border-primary text-primaryText' : 'border-transparent text-textMuted hover:text-foreground'}`}
        >
          Published ({pyqs.length})
        </button>
        <button
          onClick={() => { setActiveTab('pending'); setSearchParams({ tab: 'pending' }); }}
          className={`whitespace-nowrap pb-2 px-2 text-sm font-semibold transition-colors border-b-2 flex items-center gap-2 ${activeTab === 'pending' ? 'border-primary text-primaryText' : 'border-transparent text-textMuted hover:text-foreground'}`}
        >
          Pending Approval 
          {pendingPyqs.length > 0 && (
            <span className="bg-red-500 text-white text-[10px] px-1.5 py-0.5 rounded-full">{pendingPyqs.length}</span>
          )}
        </button>
      </div>

      {error && (
        <div className="flex items-center gap-3 rounded-xl border border-red-500/25 bg-red-500/10 p-4 text-sm text-red-700 dark:text-red-300">
          <AlertCircle size={18} />
          {error}
        </div>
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

      <div className="bg-surface border border-border shadow-card rounded-2xl overflow-hidden">
        {loading ? (
          <div className="p-12 flex justify-center"><Loader2 className="animate-spin text-primary" /></div>
        ) : filteredPyqs.length === 0 ? (
          <div className="p-12 text-center text-textMuted">No PYQs found matching your filters.</div>
        ) : (
          <>
            {/* Mobile Card View */}
            <div className="divide-y divide-border md:hidden">
              {filteredPyqs.map(p => (
                <div key={p._id} className="p-4 space-y-3">
                  <div className="flex items-start gap-3">
                    <div className="p-2 rounded-lg bg-amber-500/12 text-amber-700 dark:text-amber-300 shrink-0">
                      <FileQuestion size={16} />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-foreground line-clamp-2">{p.title}</p>
                      <p className="text-xs text-textMuted mt-0.5 truncate">{p.subject}</p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 text-xs text-textMuted">
                    <span className="bg-canvas border border-border px-2 py-0.5 rounded text-textSecondary">{p.semester}</span>
                    <span className="bg-canvas border border-border px-2 py-0.5 rounded text-textSecondary">{p.year}</span>
                    <span>• {p.fileSize}</span>
                    <span className="capitalize">• {p.uploadedByRole}</span>
                  </div>

                  <div className="flex items-center justify-end gap-2 pt-1">
                    {activeTab === 'pending' ? (
                      <>
                        <button
                          onClick={() => setPreviewPyq(p)}
                          className="p-2 rounded-lg bg-primary/10 text-primaryText hover:bg-primary/20 transition-colors"
                          title="Preview PDF"
                        >
                          <Eye size={17} />
                        </button>
                        <button
                          disabled={busyId === p._id}
                          onClick={() => handleApprove(p._id)}
                          className="p-2 rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/20 transition-colors disabled:opacity-50"
                          title="Approve"
                        >
                          <CheckCircle2 size={17} />
                        </button>
                        <button
                          disabled={busyId === p._id}
                          onClick={() => handleReject(p)}
                          className="p-2 rounded-lg bg-red-500/10 text-red-600 dark:text-red-400 hover:bg-red-500/20 transition-colors disabled:opacity-50"
                          title="Reject"
                        >
                          <XCircle size={17} />
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          onClick={() => setPreviewPyq(p)}
                          className="p-2 rounded-lg bg-primary/10 text-primaryText hover:bg-primary/20 transition-colors"
                          title="Preview PDF"
                        >
                          <Eye size={16} />
                        </button>
                        <button
                          type="button"
                          disabled={busyId === p._id}
                          onClick={() => handlePinToggle(p)}
                          className="p-2 rounded-lg bg-amber-500/10 text-amber-700 dark:text-amber-300 hover:bg-amber-500/20 transition-colors disabled:opacity-50"
                          title={p.isPinned ? 'Unpin' : 'Pin'}
                        >
                          {busyId === p._id ? <Loader2 className="animate-spin" size={16} /> : p.isPinned ? <PinOff size={16} /> : <Pin size={16} />}
                        </button>
                        <button
                          disabled={busyId === p._id}
                          onClick={() => handleDelete(p._id)}
                          className="p-2 rounded-lg bg-red-500/10 text-red-600 dark:text-red-400 hover:bg-red-500/20 transition-colors disabled:opacity-50"
                          title="Delete"
                        >
                          <Trash2 size={16} />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>

            {/* Desktop Table View */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-canvas border-b border-border text-sm text-textMuted">
                    <th className="p-4 font-medium">Title</th>
                    <th className="p-4 font-medium">Subject</th>
                    <th className="p-4 font-medium">Sem/Year</th>
                    <th className="p-4 font-medium">Uploaded By</th>
                    <th className="p-4 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {filteredPyqs.map(p => (
                    <tr key={p._id} className="hover:bg-surfaceElevated/60 transition-colors">
                      <td className="p-4">
                        <div className="flex items-center gap-3">
                          <div className="p-2 rounded bg-primary/10 text-primaryText"><FileQuestion size={16} /></div>
                          <div>
                            <p className="text-sm font-medium text-foreground line-clamp-1">{p.title}</p>
                            <p className="text-xs text-textMuted">{p.fileSize}</p>
                          </div>
                        </div>
                      </td>
                      <td className="p-4 text-sm text-textSecondary">{p.subject}</td>
                      <td className="p-4 text-sm text-textSecondary">
                        <span className="bg-canvas border border-border px-2 py-1 rounded text-xs">{p.semester}</span>
                        <span className="ml-2 bg-canvas border border-border px-2 py-1 rounded text-xs">{p.year}</span>
                      </td>
                      <td className="p-4 text-sm text-textMuted capitalize">{p.uploadedByRole}</td>
                      <td className="p-4 text-right">
                        {activeTab === 'pending' ? (
                          <div className="flex items-center justify-end gap-2">
                            <button
                              onClick={() => setPreviewPyq(p)}
                              className="p-2 rounded-lg text-primaryText hover:bg-primary/10 transition-colors"
                              title="Preview PDF"
                            >
                              <Eye size={18} />
                            </button>
                            <button
                              disabled={busyId === p._id}
                              onClick={() => handleApprove(p._id)}
                              className="p-2 rounded-lg text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/10 transition-colors disabled:opacity-50"
                              title="Approve"
                            >
                              <CheckCircle2 size={18} />
                            </button>
                            <button
                              disabled={busyId === p._id}
                              onClick={() => handleReject(p)}
                              className="p-2 rounded-lg text-red-600 dark:text-red-400 hover:bg-red-500/10 transition-colors disabled:opacity-50"
                              title="Reject"
                            >
                              <XCircle size={18} />
                            </button>
                          </div>
                        ) : (
                          <div className="flex items-center justify-end gap-2">
                            <button
                              onClick={() => setPreviewPyq(p)}
                              className="p-2 rounded-lg text-primaryText hover:bg-primary/10 transition-colors"
                              title="Preview PDF"
                            >
                              <Eye size={16} />
                            </button>
                            <button
                              type="button"
                              disabled={busyId === p._id}
                              onClick={() => handlePinToggle(p)}
                              className="p-2 rounded-lg bg-amber-500/10 text-amber-700 dark:text-amber-300 hover:bg-amber-500/20 transition-colors disabled:opacity-50"
                              title={p.isPinned ? 'Unpin' : 'Pin'}
                            >
                              {busyId === p._id ? <Loader2 className="animate-spin" size={16} /> : p.isPinned ? <PinOff size={16} /> : <Pin size={16} />}
                            </button>
                            <button
                              disabled={busyId === p._id}
                              onClick={() => handleDelete(p._id)}
                              className="p-2 rounded-lg text-red-600 dark:text-red-400 hover:bg-red-500/10 transition-colors disabled:opacity-50"
                              title="Delete"
                            >
                              <Trash2 size={16} />
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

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

      {rejectTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 dark:bg-black/60 backdrop-blur-sm p-4">
          <form onSubmit={confirmReject} className="w-full max-w-md rounded-2xl border border-border bg-surface p-6 shadow-2xl space-y-4">
            <h3 className="text-lg font-bold text-foreground">Reject PYQ Submission</h3>
            <p className="text-xs text-textMuted">
              Provide an optional reason for rejecting <span className="font-semibold text-foreground">&quot;{rejectTarget.title}&quot;</span> so the student knows what to fix before resubmitting.
            </p>
            <textarea
              rows={3}
              maxLength={500}
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              placeholder="e.g. Pages are blurry/illegible, or wrong exam year selected (optional)"
              className="w-full rounded-xl border border-border bg-canvas px-3.5 py-2.5 text-sm text-foreground placeholder:text-textMuted focus:border-primary focus:bg-surface focus:outline-none"
            />
            <div className="flex justify-end gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setRejectTarget(null)}
                className="px-4 py-2 rounded-xl border border-border text-sm font-medium text-foreground hover:bg-surfaceElevated transition-colors"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busyId === rejectTarget._id}
                className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-sm font-semibold transition-colors disabled:opacity-50"
              >
                {busyId === rejectTarget._id ? 'Rejecting...' : 'Reject PYQ'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
