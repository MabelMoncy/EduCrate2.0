import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Eye, Loader2, Plus, RefreshCw, ServerCrash, Trash2 } from 'lucide-react';
import { deleteSyllabus, getSyllabi } from '../../lib/api';
import { filterAdminItems, getAvailableYears } from '../../lib/adminFilters';
import AdminFilterBar, { DEFAULT_ADMIN_FILTERS } from '../../components/AdminFilterBar';
import PDFViewerModal from '../../components/PDFViewerModal';
import SyllabusUploadModal from '../../components/SyllabusUploadModal';

export default function SyllabusManagement() {
  const [syllabi, setSyllabi] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [filters, setFilters] = useState(DEFAULT_ADMIN_FILTERS);
  const [busyId, setBusyId] = useState(null);
  const [previewTarget, setPreviewTarget] = useState(null);
  const [showUploadModal, setShowUploadModal] = useState(false);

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

  const handleDelete = async (item) => {
    if (!window.confirm(`Delete "${item.title}"? This permanently moves it to trash.`)) return;

    try {
      setBusyId(item._id);
      await deleteSyllabus(item._id);
      setSyllabi((prev) => prev.filter((s) => s._id !== item._id));
    } catch (err) {
      alert(err.message || 'Could not delete syllabus. Please try again.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h2 className="text-2xl font-bold text-foreground">Manage Syllabus</h2>
          <p className="text-sm text-textMuted">
            Bulk-upload up to 10 syllabus PDFs per semester or remove outdated files.
          </p>
        </div>

        <div className="flex flex-col gap-3 sm:flex-row">
          <button
            type="button"
            onClick={fetchSyllabi}
            disabled={loading}
            className="flex items-center justify-center gap-2 rounded-xl bg-surface border border-border px-4 py-2.5 text-sm font-semibold text-foreground transition-colors hover:bg-surfaceElevated disabled:opacity-60"
          >
            <RefreshCw size={16} className={loading ? 'animate-spin' : ''} />
            Refresh
          </button>
          <button
            type="button"
            onClick={() => setShowUploadModal(true)}
            className="flex items-center justify-center gap-2 rounded-xl bg-primary hover:bg-primaryHover px-4 py-2.5 text-sm font-semibold text-white transition-colors shadow-lg shadow-primary/20 shrink-0"
          >
            <Plus size={16} />
            Upload Syllabus
          </button>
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
        <div className="flex items-center gap-3 rounded-xl border border-red-500/25 bg-red-500/10 p-4 text-sm text-red-700 dark:text-red-300">
          <ServerCrash size={18} />
          {error}
        </div>
      )}

      <div className="overflow-hidden rounded-2xl bg-surface border border-border shadow-card">
        {loading ? (
          <div className="flex items-center gap-3 p-6 text-textMuted">
            <Loader2 className="animate-spin text-primary" size={20} />
            Loading syllabi...
          </div>
        ) : (
          <>
            {/* Mobile Card View */}
            <div className="divide-y divide-border md:hidden">
              {filteredSyllabi.length > 0 ? (
                filteredSyllabi.map((item) => (
                  <div key={item._id} className="p-4 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <p className="font-semibold text-foreground text-sm truncate">{item.title}</p>
                        {item.description && (
                          <p className="text-xs text-textMuted truncate mt-0.5">{item.description}</p>
                        )}
                      </div>
                      <span className="shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-semibold bg-canvas border border-border text-textSecondary">
                        Syllabus
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-xs text-textMuted">
                      <span className="rounded bg-canvas border border-border px-2 py-0.5 text-textSecondary font-medium">
                        {item.semester}
                      </span>
                      <span>• {item.fileSize || '-'}</span>
                    </div>

                    <div className="flex items-center justify-between pt-1">
                      <span className="text-[11px] text-textMuted">
                        {item.createdAt ? new Date(item.createdAt).toLocaleDateString('en-IN') : '-'}
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setPreviewTarget(item)}
                          className="rounded-lg bg-primary/10 px-2.5 py-2 text-primaryText transition-colors hover:bg-primary/20"
                          title="Preview"
                        >
                          <Eye size={16} />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(item)}
                          disabled={busyId === item._id}
                          className="rounded-lg bg-red-500/10 px-2.5 py-2 text-red-600 dark:text-red-300 transition-colors hover:bg-red-500/20 disabled:opacity-50"
                          title="Delete"
                        >
                          {busyId === item._id ? <Loader2 className="animate-spin" size={16} /> : <Trash2 size={16} />}
                        </button>
                      </div>
                    </div>
                  </div>
                ))
              ) : (
                <div className="px-4 py-8 text-center text-sm text-textMuted">
                  No syllabi found.
                </div>
              )}
            </div>

            {/* Desktop Table View */}
            <div className="hidden md:block overflow-x-auto">
              <table className="min-w-full divide-y divide-border text-left text-sm">
                <thead className="bg-canvas text-xs uppercase tracking-wider text-textMuted">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Title</th>
                    <th className="px-4 py-3 font-semibold">Semester</th>
                    <th className="px-4 py-3 font-semibold">Type</th>
                    <th className="px-4 py-3 font-semibold">Size</th>
                    <th className="px-4 py-3 font-semibold">Date</th>
                    <th className="px-4 py-3 text-right font-semibold">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {filteredSyllabi.length > 0 ? (
                    filteredSyllabi.map((item) => (
                      <tr key={item._id} className="hover:bg-surfaceElevated/60 transition-colors">
                        <td className="max-w-xs px-4 py-3">
                          <p className="truncate font-medium text-foreground">{item.title}</p>
                          <p className="truncate text-xs text-textMuted">{item.description}</p>
                        </td>
                        <td className="px-4 py-3 text-textSecondary">{item.semester}</td>
                        <td className="px-4 py-3">
                          <span className="rounded-full px-2.5 py-1 text-xs font-semibold bg-canvas border border-border text-textSecondary">
                            Syllabus
                          </span>
                        </td>
                        <td className="px-4 py-3 text-textSecondary">{item.fileSize || '-'}</td>
                        <td className="px-4 py-3 text-textSecondary">
                          {item.createdAt ? new Date(item.createdAt).toLocaleDateString('en-IN') : '-'}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => setPreviewTarget(item)}
                              className="rounded-lg bg-primary/10 p-2 text-primaryText transition-colors hover:bg-primary/20"
                              title="Preview"
                            >
                              <Eye size={16} />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDelete(item)}
                              disabled={busyId === item._id}
                              className="rounded-lg bg-red-500/10 p-2 text-red-600 dark:text-red-300 transition-colors hover:bg-red-500/20 disabled:opacity-50"
                              title="Delete"
                            >
                              {busyId === item._id ? <Loader2 className="animate-spin" size={16} /> : <Trash2 size={16} />}
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan="6" className="px-4 py-8 text-center text-textMuted">
                        No syllabi found.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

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
    </div>
  );
}
