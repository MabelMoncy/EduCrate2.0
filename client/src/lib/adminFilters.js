/**
 * Shared filtering and sorting helpers for Admin ResourceManagement and PYQManagement.
 */

const toStartOfDayMs = (dateStr) => {
  if (!dateStr) return null;
  const [y, m, d] = dateStr.split('-').map(Number);
  if (!y || !m || !d) return null;
  return new Date(y, m - 1, d, 0, 0, 0, 0).getTime();
};

const toEndOfDayMs = (dateStr) => {
  if (!dateStr) return null;
  const [y, m, d] = dateStr.split('-').map(Number);
  if (!y || !m || !d) return null;
  return new Date(y, m - 1, d, 23, 59, 59, 999).getTime();
};

/**
 * Filters a list of resources or PYQs by search query, semester, subject,
 * exam/upload year, upload date range, pin status, uploader role, and resource type.
 */
export function filterAdminItems(items = [], filters = {}) {
  const {
    search = '',
    semester = 'all',
    subject = 'all',
    year = 'all',
    dateFrom = '',
    dateTo = '',
    pinned = 'all',
    uploadedByRole = 'all',
    type = 'all',
    sortBy = 'newest',
  } = filters;

  const term = search.trim().toLowerCase();
  const fromMs = toStartOfDayMs(dateFrom);
  const toMs = toEndOfDayMs(dateTo);

  const filtered = items.filter((item) => {
    if (term) {
      const haystack = [
        item.title,
        item.subject,
        item.semester,
        item.description,
        item.type,
        item.year ? String(item.year) : '',
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(term)) return false;
    }

    if (semester !== 'all' && item.semester !== semester) {
      return false;
    }

    if (subject !== 'all' && item.subject !== subject) {
      return false;
    }

    if (year !== 'all') {
      const itemYear = item.year
        ? String(item.year)
        : item.createdAt
          ? String(new Date(item.createdAt).getFullYear())
          : '';
      if (itemYear !== String(year)) return false;
    }

    if (fromMs !== null || toMs !== null) {
      if (!item.createdAt) return false;
      const createdMs = new Date(item.createdAt).getTime();
      if (Number.isNaN(createdMs)) return false;
      if (fromMs !== null && createdMs < fromMs) return false;
      if (toMs !== null && createdMs > toMs) return false;
    }

    if (pinned === 'pinned' && !item.isPinned) return false;
    if (pinned === 'unpinned' && item.isPinned) return false;

    if (uploadedByRole !== 'all' && item.uploadedByRole !== uploadedByRole) {
      return false;
    }

    if (type !== 'all' && item.type !== type) {
      return false;
    }

    return true;
  });

  const sorted = [...filtered];
  sorted.sort((a, b) => {
    if (sortBy === 'oldest') {
      return new Date(a.createdAt || 0).getTime() - new Date(b.createdAt || 0).getTime();
    }
    if (sortBy === 'title-asc') {
      return (a.title || '').localeCompare(b.title || '');
    }
    if (sortBy === 'year-desc') {
      const yearDiff = (Number(b.year) || 0) - (Number(a.year) || 0);
      if (yearDiff !== 0) return yearDiff;
      return new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime();
    }
    if (sortBy === 'pinned-first') {
      const pinDiff = (b.isPinned ? 1 : 0) - (a.isPinned ? 1 : 0);
      if (pinDiff !== 0) return pinDiff;
    }
    // Default: newest first
    return new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime();
  });

  return sorted;
}

/**
 * Extracts sorted unique subjects for the given items and optional semester filter.
 */
export function getAvailableSubjects(items = [], semester = 'all') {
  const set = new Set();
  for (const item of items) {
    if (semester !== 'all' && item.semester !== semester) continue;
    if (item.subject) set.add(item.subject);
  }
  return Array.from(set).sort((a, b) => a.localeCompare(b));
}

/**
 * Extracts sorted unique years (descending) from item.year or createdAt year.
 */
export function getAvailableYears(items = []) {
  const set = new Set();
  for (const item of items) {
    if (item.year) {
      set.add(Number(item.year));
    } else if (item.createdAt) {
      const y = new Date(item.createdAt).getFullYear();
      if (!Number.isNaN(y)) set.add(y);
    }
  }
  return Array.from(set).sort((a, b) => b - a);
}

