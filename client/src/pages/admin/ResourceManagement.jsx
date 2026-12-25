import React, { useEffect, useMemo, useState } from 'react';
import { Eye, Loader2, Pin, PinOff, Plus, RefreshCw, ServerCrash, Trash2 } from 'lucide-react';
import { deleteResource, getAllResources, updateResourcePin } from '../../lib/api';
import { filterAdminItems, getAvailableSubjects, getAvailableYears } from '../../lib/adminFilters';
import AdminFilterBar, { DEFAULT_ADMIN_FILTERS } from '../../components/AdminFilterBar';
import PDFPreviewModal from '../../components/PDFPreviewModal';
import SemesterUploadModal from '../../components/SemesterUploadModal';

export default function ResourceManagement() {
  const [resources, setResources] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [filters, setFilters] = useState(DEFAULT_ADMIN_FILTERS);
  const [busyId, setBusyId] = useState(null);
  const [previewResource, setPreviewResource] = useState(null);
  const [showUploadModal, setShowUploadModal] = useState(false);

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
      setResources(prev => prev.map(item => item._id === updated._id ? updated : item));
    } catch {
      alert('Could not update resource. Please try again.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (resource) => {
    if (!window.confirm(`Delete "${resource.title}"? This permanently moves it to trash.`)) return;

    try {
      setBusyId(resource._id);
      await deleteResource(resource._id);
      setResources(prev => prev.filter(item => item._id !== resource._id));
    } catch {
      alert('Could not delete resource. Please try again.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h2 className="text-2xl font-bold text-foreground">Manage Resources</h2>
          <p className="text-sm text-textMuted">Upload study notes in bulk, pin department papers, or remove unsafe uploads.</p>
        </div>

        <div className="flex flex-col gap-3 sm:flex-row">
          <button
            type="button"
            onClick={fetchResources}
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
            Upload Notes
          </button>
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
        <div className="flex items-center gap-3 rounded-xl border border-red-500/25 bg-red-500/10 p-4 text-sm text-red-700 dark:text-red-300">
          <ServerCrash size={18} />
          {error}
        </div>
      )}

      <div className="overflow-hidden rounded-2xl bg-surface border border-border shadow-card">
        {loading ? (
          <div className="flex items-center gap-3 p-6 text-textMuted">
            <Loader2 className="animate-spin text-primary" size={20} />
            Loading resources...
          </div>
        ) : (
          <>
            {/* Mobile Card View */}
            <div className="divide-y divide-border md:hidden">
              {filteredResources.length > 0 ? (
                filteredResources.map(resource => (
                  <div key={resource._id} className="p-4 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <p className="font-semibold text-foreground text-sm truncate">{resource.title}</p>
                        {resource.description && (
                          <p className="text-xs text-textMuted truncate mt-0.5">{resource.description}</p>
                        )}
                      </div>
                      <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                        resource.type === 'pyq'
                          ? 'bg-amber-500/12 text-amber-700 dark:text-amber-300'
                          : 'bg-primary/10 text-primaryText'
                      }`}>
                        {resource.type === 'pyq' ? 'PYQ' : 'Notes'}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-xs text-textMuted">
                      <span className="rounded bg-canvas border border-border px-2 py-0.5 text-textSecondary font-medium">{resource.semester}</span>
                      <span className="truncate max-w-[180px] text-textSecondary">{resource.subject}</span>
                      <span>• {resource.fileSize || '-'}</span>
                    </div>

                    <div className="flex items-center justify-between pt-1">
                      <span className="text-[11px] text-textMuted">
                        {resource.createdAt ? new Date(resource.createdAt).toLocaleDateString('en-IN') : '-'}
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setPreviewResource(resource)}
                          className="rounded-lg bg-primary/10 px-2.5 py-2 text-primaryText transition-colors hover:bg-primary/20"
                          title="Preview"
                        >
                          <Eye size={16} />
                        </button>
                        <button
                          type="button"
                          onClick={() => handlePinToggle(resource)}
                          disabled={busyId === resource._id}
                          className="rounded-lg bg-amber-500/10 px-2.5 py-2 text-amber-700 dark:text-amber-300 transition-colors hover:bg-amber-500/20 disabled:opacity-50"
                          title={resource.isPinned ? 'Unpin' : 'Pin'}
                        >
                          {busyId === resource._id ? <Loader2 className="animate-spin" size={16} /> : resource.isPinned ? <PinOff size={16} /> : <Pin size={16} />}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(resource)}
                          disabled={busyId === resource._id}
                          className="rounded-lg bg-red-500/10 px-2.5 py-2 text-red-600 dark:text-red-300 transition-colors hover:bg-red-500/20 disabled:opacity-50"
                          title="Delete"
                        >
                          {busyId === resource._id ? <Loader2 className="animate-spin" size={16} /> : <Trash2 size={16} />}
                        </button>
                      </div>
                    </div>
                  </div>
                ))
              ) : (
                <div className="px-4 py-8 text-center text-sm text-textMuted">
                  No resources found.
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
                    <th className="px-4 py-3 font-semibold">Subject</th>
                    <th className="px-4 py-3 font-semibold">Type</th>
                    <th className="px-4 py-3 font-semibold">Size</th>
                    <th className="px-4 py-3 font-semibold">Date</th>
                    <th className="px-4 py-3 text-right font-semibold">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {filteredResources.length > 0 ? (
                    filteredResources.map(resource => (
                      <tr key={resource._id} className="hover:bg-surfaceElevated/60 transition-colors">
                        <td className="max-w-xs px-4 py-3">
                          <p className="truncate font-medium text-foreground">{resource.title}</p>
                          <p className="truncate text-xs text-textMuted">{resource.description}</p>
                        </td>
                        <td className="px-4 py-3 text-textSecondary">{resource.semester}</td>
                        <td className="max-w-xs px-4 py-3 text-textSecondary">
                          <span className="line-clamp-1">{resource.subject}</span>
                        </td>
                        <td className="px-4 py-3">
                          <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
                            resource.type === 'pyq'
                              ? 'bg-amber-500/12 text-amber-700 dark:text-amber-300'
                              : 'bg-primary/10 text-primaryText'
                          }`}>
                            {resource.type === 'pyq' ? 'PYQ' : 'Notes'}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-textSecondary">{resource.fileSize || '-'}</td>
                        <td className="px-4 py-3 text-textSecondary">
                          {resource.createdAt ? new Date(resource.createdAt).toLocaleDateString('en-IN') : '-'}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => setPreviewResource(resource)}
                              className="rounded-lg bg-primary/10 p-2 text-primaryText transition-colors hover:bg-primary/20"
                              title="Preview"
                            >
                              <Eye size={16} />
                            </button>
                            <button
                              type="button"
                              onClick={() => handlePinToggle(resource)}
                              disabled={busyId === resource._id}
                              className="rounded-lg bg-amber-500/10 p-2 text-amber-700 dark:text-amber-300 transition-colors hover:bg-amber-500/20 disabled:opacity-50"
                              title={resource.isPinned ? 'Unpin' : 'Pin'}
                            >
                              {busyId === resource._id ? <Loader2 className="animate-spin" size={16} /> : resource.isPinned ? <PinOff size={16} /> : <Pin size={16} />}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDelete(resource)}
                              disabled={busyId === resource._id}
                              className="rounded-lg bg-red-500/10 p-2 text-red-600 dark:text-red-300 transition-colors hover:bg-red-500/20 disabled:opacity-50"
                              title="Delete"
                            >
                              {busyId === resource._id ? <Loader2 className="animate-spin" size={16} /> : <Trash2 size={16} />}
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan="7" className="px-4 py-8 text-center text-textMuted">
                        No resources found.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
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
    </div>
  );
}
