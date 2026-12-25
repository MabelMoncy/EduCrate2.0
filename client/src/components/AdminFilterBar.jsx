import React from 'react';
import { Filter, Search, X } from 'lucide-react';
import { VALID_SEMESTERS } from '../lib/semesterData';

export const DEFAULT_ADMIN_FILTERS = {
  search: '',
  semester: 'all',
  subject: 'all',
  year: 'all',
  dateFrom: '',
  dateTo: '',
  pinned: 'all',
  uploadedByRole: 'all',
  type: 'all',
  sortBy: 'newest',
};

export default function AdminFilterBar({
  filters,
  onChange,
  onReset,
  availableSubjects = [],
  availableYears = [],
  totalCount = 0,
  filteredCount = 0,
  searchPlaceholder = 'Search by name, subject...',
  yearLabel = 'Year',
  showPinFilter = true,
  showUploaderFilter = false,
  showYearSort = false,
}) {
  const hasActiveFilters =
    filters.search.trim() !== '' ||
    filters.semester !== 'all' ||
    filters.subject !== 'all' ||
    filters.year !== 'all' ||
    filters.dateFrom !== '' ||
    filters.dateTo !== '' ||
    filters.pinned !== 'all' ||
    filters.uploadedByRole !== 'all' ||
    filters.type !== 'all' ||
    filters.sortBy !== 'newest';

  const updateField = (field, value) => {
    const next = { ...filters, [field]: value };
    if (field === 'semester') {
      next.subject = 'all';
    }
    onChange(next);
  };

  const controlClass =
    'w-full rounded-xl bg-canvas border border-border px-3 py-2 text-xs sm:text-sm text-foreground outline-none transition-colors focus:border-primary focus:ring-2 focus:ring-primary/20';

  return (
    <div className="rounded-2xl bg-surface border border-border shadow-card p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-textMuted">
          <Filter size={14} className="text-primaryText" />
          Filters
          <span className="ml-1 rounded-full bg-canvas border border-border px-2 py-0.5 text-[11px] font-medium normal-case text-textSecondary tabular-nums">
            Showing {filteredCount} of {totalCount}
          </span>
        </div>

        {hasActiveFilters && (
          <button
            type="button"
            onClick={onReset}
            className="inline-flex items-center gap-1 rounded-lg bg-canvas border border-border px-2.5 py-1 text-xs font-semibold text-textMuted hover:text-foreground hover:bg-surfaceElevated transition-colors"
          >
            <X size={13} />
            Clear Filters
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {/* 1. Search by Name */}
        <div className="relative sm:col-span-2 lg:col-span-2">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-textMuted" />
          <input
            type="search"
            value={filters.search}
            onChange={(e) => updateField('search', e.target.value)}
            placeholder={searchPlaceholder}
            aria-label={searchPlaceholder}
            className="w-full rounded-xl bg-canvas border border-border py-2 pl-9 pr-3 text-xs sm:text-sm text-foreground outline-none transition-colors placeholder:text-textMuted focus:border-primary focus:ring-2 focus:ring-primary/20"
          />
        </div>

        {/* 2. Semester */}
        <div>
          <select
            value={filters.semester}
            onChange={(e) => updateField('semester', e.target.value)}
            aria-label="Filter by semester"
            className={controlClass}
          >
            <option value="all">All Semesters</option>
            {VALID_SEMESTERS.map((sem) => (
              <option key={sem} value={sem}>
                {sem}
              </option>
            ))}
          </select>
        </div>

        {/* 3. Year */}
        <div>
          <select
            value={filters.year}
            onChange={(e) => updateField('year', e.target.value)}
            aria-label={`Filter by ${yearLabel}`}
            className={controlClass}
          >
            <option value="all">All {yearLabel}s</option>
            {availableYears.map((yr) => (
              <option key={yr} value={String(yr)}>
                {yr}
              </option>
            ))}
          </select>
        </div>

        {/* 4. Subject */}
        <div>
          <select
            value={filters.subject}
            onChange={(e) => updateField('subject', e.target.value)}
            aria-label="Filter by subject"
            className={controlClass}
          >
            <option value="all">All Subjects</option>
            {availableSubjects.map((subj) => (
              <option key={subj} value={subj}>
                {subj}
              </option>
            ))}
          </select>
        </div>

        {/* 5. Date Uploaded (From) */}
        <div className="flex items-center gap-2">
          <span className="text-[11px] font-medium text-textMuted shrink-0">From</span>
          <input
            type="date"
            value={filters.dateFrom}
            onChange={(e) => updateField('dateFrom', e.target.value)}
            aria-label="Uploaded from date"
            className={controlClass}
          />
        </div>

        {/* 6. Date Uploaded (To) */}
        <div className="flex items-center gap-2">
          <span className="text-[11px] font-medium text-textMuted shrink-0">To</span>
          <input
            type="date"
            value={filters.dateTo}
            onChange={(e) => updateField('dateTo', e.target.value)}
            aria-label="Uploaded to date"
            className={controlClass}
          />
        </div>

        {/* 7. Additional Filters & Sort */}
        <div className="flex items-center gap-2">
          {showPinFilter && (
            <select
              value={filters.pinned}
              onChange={(e) => updateField('pinned', e.target.value)}
              aria-label="Filter by pin status"
              className={controlClass}
            >
              <option value="all">All Pin Status</option>
              <option value="pinned">Pinned Only</option>
              <option value="unpinned">Unpinned Only</option>
            </select>
          )}

          {showUploaderFilter && (
            <select
              value={filters.uploadedByRole}
              onChange={(e) => updateField('uploadedByRole', e.target.value)}
              aria-label="Filter by uploader"
              className={controlClass}
            >
              <option value="all">All Uploaders</option>
              <option value="admin">Admin</option>
              <option value="student">Student</option>
            </select>
          )}

          <select
            value={filters.sortBy}
            onChange={(e) => updateField('sortBy', e.target.value)}
            aria-label="Sort results"
            className={controlClass}
          >
            <option value="newest">Newest First</option>
            <option value="oldest">Oldest First</option>
            {showPinFilter && <option value="pinned-first">Pinned First</option>}
            {showYearSort && <option value="year-desc">Exam Year (Newest)</option>}
            <option value="title-asc">Name (A–Z)</option>
          </select>
        </div>
      </div>
    </div>
  );
}

