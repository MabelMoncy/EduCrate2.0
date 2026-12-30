import React, { useState } from 'react';
import { Filter, Search, SlidersHorizontal, X } from 'lucide-react';
import { VALID_SEMESTERS } from '../lib/semesterData';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet';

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
  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);

  const activeFilterCount = [
    filters.semester !== 'all',
    filters.subject !== 'all',
    filters.year !== 'all',
    filters.dateFrom !== '',
    filters.dateTo !== '',
    filters.pinned !== 'all',
    filters.uploadedByRole !== 'all',
    filters.type !== 'all',
    filters.sortBy !== 'newest',
  ].filter(Boolean).length;

  const hasActiveFilters = filters.search.trim() !== '' || activeFilterCount > 0;

  const updateField = (field, value) => {
    const next = { ...filters, [field]: value };
    if (field === 'semester') {
      next.subject = 'all';
    }
    onChange(next);
  };

  const renderFilterControls = (isMobile = false) => (
    <>
      <div className={isMobile ? 'space-y-1.5' : ''}>
        {isMobile && <Label className="text-xs text-textSecondary">Semester</Label>}
        <Select value={filters.semester} onValueChange={(v) => updateField('semester', v)}>
          <SelectTrigger className="bg-canvas h-9 text-xs" aria-label="Filter by semester">
            <SelectValue placeholder="All Semesters" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Semesters</SelectItem>
            {VALID_SEMESTERS.map((sem) => (
              <SelectItem key={sem} value={sem}>{sem}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className={isMobile ? 'space-y-1.5' : ''}>
        {isMobile && <Label className="text-xs text-textSecondary">{yearLabel}</Label>}
        <Select value={filters.year} onValueChange={(v) => updateField('year', v)}>
          <SelectTrigger className="bg-canvas h-9 text-xs" aria-label={`Filter by ${yearLabel}`}>
            <SelectValue placeholder={`All ${yearLabel}s`} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All {yearLabel}s</SelectItem>
            {availableYears.map((yr) => (
              <SelectItem key={yr} value={String(yr)}>{yr}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className={isMobile ? 'space-y-1.5' : ''}>
        {isMobile && <Label className="text-xs text-textSecondary">Subject</Label>}
        <Select value={filters.subject} onValueChange={(v) => updateField('subject', v)}>
          <SelectTrigger className="bg-canvas h-9 text-xs" aria-label="Filter by subject">
            <SelectValue placeholder="All Subjects" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Subjects</SelectItem>
            {availableSubjects.map((subj) => (
              <SelectItem key={subj} value={subj}>{subj}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className={isMobile ? 'grid grid-cols-2 gap-2' : 'flex items-center gap-2'}>
        <div className="flex items-center gap-1.5 flex-1">
          <span className="text-[11px] font-medium text-textMuted shrink-0">From</span>
          <Input
            type="date"
            value={filters.dateFrom}
            onChange={(e) => updateField('dateFrom', e.target.value)}
            aria-label="Uploaded from date"
            className="bg-canvas h-9 text-xs"
          />
        </div>
        <div className="flex items-center gap-1.5 flex-1">
          <span className="text-[11px] font-medium text-textMuted shrink-0">To</span>
          <Input
            type="date"
            value={filters.dateTo}
            onChange={(e) => updateField('dateTo', e.target.value)}
            aria-label="Uploaded to date"
            className="bg-canvas h-9 text-xs"
          />
        </div>
      </div>

      {showPinFilter && (
        <div className={isMobile ? 'space-y-1.5' : ''}>
          {isMobile && <Label className="text-xs text-textSecondary">Pin Status</Label>}
          <Select value={filters.pinned} onValueChange={(v) => updateField('pinned', v)}>
            <SelectTrigger className="bg-canvas h-9 text-xs" aria-label="Filter by pin status">
              <SelectValue placeholder="All Pin Status" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Pin Status</SelectItem>
              <SelectItem value="pinned">Pinned Only</SelectItem>
              <SelectItem value="unpinned">Unpinned Only</SelectItem>
            </SelectContent>
          </Select>
        </div>
      )}

      {showUploaderFilter && (
        <div className={isMobile ? 'space-y-1.5' : ''}>
          {isMobile && <Label className="text-xs text-textSecondary">Uploader</Label>}
          <Select value={filters.uploadedByRole} onValueChange={(v) => updateField('uploadedByRole', v)}>
            <SelectTrigger className="bg-canvas h-9 text-xs" aria-label="Filter by uploader">
              <SelectValue placeholder="All Uploaders" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Uploaders</SelectItem>
              <SelectItem value="admin">Admin</SelectItem>
              <SelectItem value="student">Student</SelectItem>
            </SelectContent>
          </Select>
        </div>
      )}

      <div className={isMobile ? 'space-y-1.5' : ''}>
        {isMobile && <Label className="text-xs text-textSecondary">Sort By</Label>}
        <Select value={filters.sortBy} onValueChange={(v) => updateField('sortBy', v)}>
          <SelectTrigger className="bg-canvas h-9 text-xs" aria-label="Sort results">
            <SelectValue placeholder="Newest First" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="newest">Newest First</SelectItem>
            <SelectItem value="oldest">Oldest First</SelectItem>
            {showPinFilter && <SelectItem value="pinned-first">Pinned First</SelectItem>}
            {showYearSort && <SelectItem value="year-desc">Exam Year (Newest)</SelectItem>}
            <SelectItem value="title-asc">Name (A–Z)</SelectItem>
          </SelectContent>
        </Select>
      </div>
    </>
  );

  return (
    <Card className="p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-textMuted">
          <Filter size={13} className="text-primaryText" />
          Filters
          <Badge variant="outline" className="ml-1 font-medium normal-case tabular-nums text-[11px]">
            Showing {filteredCount} of {totalCount}
          </Badge>
        </div>

        {hasActiveFilters && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={onReset}
            className="h-7 px-2 text-xs text-textMuted hover:text-foreground gap-1"
          >
            <X size={13} />
            Clear Filters
          </Button>
        )}
      </div>

      {/* Mobile: Search + Filter Drawer Trigger */}
      <div className="flex items-center gap-2 md:hidden">
        <div className="relative flex-1">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-textMuted" />
          <Input
            type="search"
            value={filters.search}
            onChange={(e) => updateField('search', e.target.value)}
            placeholder={searchPlaceholder}
            aria-label={searchPlaceholder}
            className="pl-9 bg-canvas h-9 text-xs"
          />
        </div>

        <Sheet open={mobileSheetOpen} onOpenChange={setMobileSheetOpen}>
          <SheetTrigger asChild>
            <Button type="button" variant="outline" size="sm" className="h-9 gap-1.5 shrink-0">
              <SlidersHorizontal size={14} />
              Filters
              {activeFilterCount > 0 && (
                <Badge variant="secondary" className="px-1.5 py-0 text-[10px] tabular-nums">
                  {activeFilterCount}
                </Badge>
              )}
            </Button>
          </SheetTrigger>
          <SheetContent side="bottom" className="max-h-[85dvh] overflow-y-auto rounded-t-xl">
            <SheetHeader className="mb-4 text-left">
              <SheetTitle className="text-base">Filter &amp; Sort</SheetTitle>
            </SheetHeader>
            <div className="space-y-4 pb-4">
              {renderFilterControls(true)}
              <div className="flex gap-2 pt-2">
                {hasActiveFilters && (
                  <Button
                    type="button"
                    variant="outline"
                    className="flex-1"
                    onClick={() => {
                      onReset();
                      setMobileSheetOpen(false);
                    }}
                  >
                    Reset
                  </Button>
                )}
                <Button
                  type="button"
                  className="flex-1"
                  onClick={() => setMobileSheetOpen(false)}
                >
                  Apply
                </Button>
              </div>
            </div>
          </SheetContent>
        </Sheet>
      </div>

      {/* Desktop: Compact Grid */}
      <div className="hidden md:grid md:grid-cols-2 lg:grid-cols-4 gap-2.5">
        <div className="relative md:col-span-2">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-textMuted" />
          <Input
            type="search"
            value={filters.search}
            onChange={(e) => updateField('search', e.target.value)}
            placeholder={searchPlaceholder}
            aria-label={searchPlaceholder}
            className="pl-9 bg-canvas h-9 text-xs"
          />
        </div>
        {renderFilterControls(false)}
      </div>
    </Card>
  );
}
