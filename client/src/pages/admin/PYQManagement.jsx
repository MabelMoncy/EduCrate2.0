import React, { useState, useEffect, useCallback } from 'react';
import { useSearchParams, useOutletContext } from 'react-router-dom';
import { Loader2, Trash2, FileQuestion, Plus, CheckCircle2, XCircle, Eye, AlertCircle } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { getPYQs, getPendingPYQs, approvePYQ, rejectPYQ, deletePYQ } from '../../lib/api';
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
  const initialTab = searchParams.get('tab') === 'pending' ? 'pending' : 'published';
  const [activeTab, setActiveTab] = useState(initialTab);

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
        getPYQs(),
        getPendingPYQs(),
      ]);
      setPyqs(Array.isArray(publishedData) ? publishedData : []);
      setPendingPyqs(Array.isArray(pendingData) ? pendingData : []);
      if (refreshPendingCount) refreshPendingCount();
    } catch (err) {
      console.error('[PYQManagement] fetch error:', err);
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
      console.error(err);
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
      console.error(err);
      alert(err.message || 'Failed to approve PYQ');
    } finally {
      setBusyId(null);
    }
  };

  const handleReject = async (id) => {
    if (!window.confirm('Are you sure you want to reject this PYQ?')) return;
    try {
      setBusyId(id);
      await rejectPYQ(id);
      await fetchData();
    } catch (err) {
      console.error(err);
      alert(err.message || 'Failed to reject PYQ');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl sm:text-2xl font-bold text-white">PYQ Management</h2>
          <p className="text-textMuted text-xs sm:text-sm mt-1">Manage question papers and upload new ones.</p>
        </div>
        <button
          onClick={() => setShowUploadModal(true)}
          className="inline-flex items-center justify-center gap-2 bg-indigo-500 hover:bg-indigo-400 text-white px-4 py-2.5 rounded-xl text-sm font-semibold transition-colors shadow-lg shadow-indigo-500/20 w-full sm:w-auto shrink-0"
        >
          <Plus size={16} />
          Upload PYQ
        </button>
      </div>

      <div className="flex items-center gap-4 border-b border-white/10 mb-6 pb-2 overflow-x-auto">
        <button
          onClick={() => { setActiveTab('published'); setSearchParams({}); }}
          className={`whitespace-nowrap pb-2 px-2 text-sm font-semibold transition-colors border-b-2 ${activeTab === 'published' ? 'border-indigo-500 text-indigo-400' : 'border-transparent text-textMuted hover:text-white'}`}
        >
          Published ({pyqs.length})
        </button>
        <button
          onClick={() => { setActiveTab('pending'); setSearchParams({ tab: 'pending' }); }}
          className={`whitespace-nowrap pb-2 px-2 text-sm font-semibold transition-colors border-b-2 flex items-center gap-2 ${activeTab === 'pending' ? 'border-indigo-500 text-indigo-400' : 'border-transparent text-textMuted hover:text-white'}`}
        >
          Pending Approval 
          {pendingPyqs.length > 0 && (
            <span className="bg-red-500 text-white text-[10px] px-1.5 py-0.5 rounded-full">{pendingPyqs.length}</span>
          )}
        </button>
      </div>

      {error && (
        <div className="flex items-center gap-3 rounded-xl border border-red-500/20 bg-red-500/10 p-4 text-sm text-red-300">
          <AlertCircle size={18} />
          {error}
        </div>
      )}

      <div className="bg-surface border border-white/5 rounded-2xl overflow-hidden">
        {loading ? (
          <div className="p-12 flex justify-center"><Loader2 className="animate-spin text-textMuted" /></div>
        ) : (activeTab === 'published' ? pyqs : pendingPyqs).length === 0 ? (
          <div className="p-12 text-center text-textMuted">No PYQs found in this category.</div>
        ) : (
          <>
            {/* Mobile Card View */}
            <div className="divide-y divide-white/5 md:hidden">
              {(activeTab === 'published' ? pyqs : pendingPyqs).map(p => (
                <div key={p._id} className="p-4 space-y-3">
                  <div className="flex items-start gap-3">
                    <div className="p-2 rounded-lg bg-indigo-500/10 text-indigo-400 shrink-0">
                      <FileQuestion size={16} />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-white line-clamp-2">{p.title}</p>
                      <p className="text-xs text-textMuted mt-0.5 truncate">{p.subject}</p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 text-xs text-textMuted">
                    <span className="bg-white/10 px-2 py-0.5 rounded text-gray-200">{p.semester}</span>
                    <span className="bg-white/10 px-2 py-0.5 rounded text-gray-200">{p.year}</span>
                    <span>• {p.fileSize}</span>
                    <span className="capitalize">• {p.uploadedByRole}</span>
                  </div>

                  <div className="flex items-center justify-end gap-2 pt-1">
                    {activeTab === 'pending' ? (
                      <>
                        <button
                          onClick={() => setPreviewPyq(p)}
                          className="p-2 rounded-lg bg-indigo-500/10 text-indigo-300 hover:bg-indigo-500/20 transition-colors"
                          title="Preview PDF"
                        >
                          <Eye size={17} />
                        </button>
                        <button
                          disabled={busyId === p._id}
                          onClick={() => handleApprove(p._id)}
                          className="p-2 rounded-lg bg-green-500/10 text-green-400 hover:bg-green-500/20 transition-colors disabled:opacity-50"
                          title="Approve"
                        >
                          <CheckCircle2 size={17} />
                        </button>
                        <button
                          disabled={busyId === p._id}
                          onClick={() => handleReject(p._id)}
                          className="p-2 rounded-lg bg-red-500/10 text-red-400 hover:bg-red-500/20 transition-colors disabled:opacity-50"
                          title="Reject"
                        >
                          <XCircle size={17} />
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          onClick={() => setPreviewPyq(p)}
                          className="p-2 rounded-lg bg-indigo-500/10 text-indigo-300 hover:bg-indigo-500/20 transition-colors"
                          title="Preview PDF"
                        >
                          <Eye size={16} />
                        </button>
                        <button
                          disabled={busyId === p._id}
                          onClick={() => handleDelete(p._id)}
                          className="p-2 rounded-lg bg-red-500/10 text-red-400 hover:bg-red-500/20 transition-colors disabled:opacity-50"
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
                  <tr className="bg-white/5 border-b border-white/5 text-sm text-textMuted">
                    <th className="p-4 font-medium">Title</th>
                    <th className="p-4 font-medium">Subject</th>
                    <th className="p-4 font-medium">Sem/Year</th>
                    <th className="p-4 font-medium">Uploaded By</th>
                    <th className="p-4 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {(activeTab === 'published' ? pyqs : pendingPyqs).map(p => (
                    <tr key={p._id} className="hover:bg-white/5 transition-colors">
                      <td className="p-4">
                        <div className="flex items-center gap-3">
                          <div className="p-2 rounded bg-indigo-500/10 text-indigo-400"><FileQuestion size={16} /></div>
                          <div>
                            <p className="text-sm font-medium text-white line-clamp-1">{p.title}</p>
                            <p className="text-xs text-textMuted">{p.fileSize}</p>
                          </div>
                        </div>
                      </td>
                      <td className="p-4 text-sm text-gray-300">{p.subject}</td>
                      <td className="p-4 text-sm text-gray-300">
                        <span className="bg-white/10 px-2 py-1 rounded text-xs">{p.semester}</span>
                        <span className="ml-2 bg-white/10 px-2 py-1 rounded text-xs">{p.year}</span>
                      </td>
                      <td className="p-4 text-sm text-gray-400 capitalize">{p.uploadedByRole}</td>
                      <td className="p-4 text-right">
                        {activeTab === 'pending' ? (
                          <div className="flex items-center justify-end gap-2">
                            <button
                              onClick={() => setPreviewPyq(p)}
                              className="p-2 rounded-lg text-indigo-300 hover:text-indigo-200 hover:bg-indigo-500/10 transition-colors"
                              title="Preview PDF"
                            >
                              <Eye size={18} />
                            </button>
                            <button
                              disabled={busyId === p._id}
                              onClick={() => handleApprove(p._id)}
                              className="p-2 rounded-lg text-green-400/80 hover:text-green-400 hover:bg-green-500/10 transition-colors disabled:opacity-50"
                              title="Approve"
                            >
                              <CheckCircle2 size={18} />
                            </button>
                            <button
                              disabled={busyId === p._id}
                              onClick={() => handleReject(p._id)}
                              className="p-2 rounded-lg text-red-400/80 hover:text-red-400 hover:bg-red-500/10 transition-colors disabled:opacity-50"
                              title="Reject"
                            >
                              <XCircle size={18} />
                            </button>
                          </div>
                        ) : (
                          <div className="flex items-center justify-end gap-2">
                            <button
                              onClick={() => setPreviewPyq(p)}
                              className="p-2 rounded-lg text-indigo-300/70 hover:text-indigo-300 hover:bg-indigo-500/10 transition-colors"
                              title="Preview PDF"
                            >
                              <Eye size={16} />
                            </button>
                            <button
                              disabled={busyId === p._id}
                              onClick={() => handleDelete(p._id)}
                              className="p-2 rounded-lg text-red-400/50 hover:text-red-400 hover:bg-red-500/10 transition-colors disabled:opacity-50"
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
    </div>
  );
}
