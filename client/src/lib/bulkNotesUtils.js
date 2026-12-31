export const MAX_BULK_NOTES_FILES = 10;
export const MAX_BULK_PYQ_FILES = 10;
export const MAX_BULK_SYLLABUS_FILES = 10;
export const MIN_PYQ_YEAR = 2000;
export const MAX_PYQ_YEAR = 2100;

/**
 * Derives a clean, human-readable title from a PDF filename.
 * Example: "Module_1_-_CPU_Scheduling.pdf" -> "Module 1 - CPU Scheduling"
 *
 * @param {string} fileName
 * @param {string} [fallback='Untitled Note']
 * @returns {string}
 */
export const deriveTitleFromFilename = (fileName, fallback = 'Untitled Note') => {
  if (typeof fileName !== 'string') return fallback;

  const withoutExt = fileName.trim().replace(/\.pdf$/i, '');
  const cleaned = withoutExt
    .replace(/_+/g, ' ')
    .replace(/\s*-\s*/g, ' - ')
    .replace(/\s+/g, ' ')
    .trim()
    .substring(0, 200);

  return cleaned || fallback;
};

/**
 * Extracts a standalone 4-digit exam year (e.g. 2024) from a PYQ PDF filename,
 * falling back to fallbackYear when no valid exam year is present.
 * Ignores digits attached to course codes (e.g. PCCST403, CS2024X).
 *
 * @param {string} fileName
 * @param {string|number} [fallbackYear]
 * @param {number} [maxAllowedYear]
 * @returns {string}
 */
export const extractYearFromFilename = (
  fileName,
  fallbackYear = new Date().getFullYear(),
  maxAllowedYear = Math.min(MAX_PYQ_YEAR, new Date().getFullYear() + 1)
) => {
  const defaultStr = String(fallbackYear ?? new Date().getFullYear());
  if (typeof fileName !== 'string') return defaultStr;

  const withoutExt = fileName.trim().replace(/\.pdf$/i, '');
  const yearPattern = /(?:^|[^a-zA-Z0-9])(20\d{2})(?=$|[^a-zA-Z0-9])/g;
  let match;
  let detected = null;

  while ((match = yearPattern.exec(withoutExt)) !== null) {
    const num = Number.parseInt(match[1], 10);
    if (num >= MIN_PYQ_YEAR && num <= maxAllowedYear) {
      detected = String(num);
    }
  }

  return detected || defaultStr;
};

/**
 * Builds a deterministic fingerprint for deduplicating selected browser File objects.
 *
 * @param {{ name?: string, size?: number, lastModified?: number }} file
 * @returns {string}
 */
export const getFileFingerprint = (file) =>
  `${file?.name || ''}:${file?.size ?? 0}:${file?.lastModified ?? 0}`;

/**
 * Runs an async worker over items with a bounded concurrency limit, preserving result order.
 *
 * @template T, R
 * @param {T[]} items
 * @param {number} concurrency
 * @param {(item: T, index: number) => Promise<R>} worker
 * @returns {Promise<R[]>}
 */
export const runWithConcurrency = async (items, concurrency, worker) => {
  if (!Array.isArray(items) || items.length === 0) return [];
  const limit = Math.max(1, Math.min(concurrency || 1, items.length));
  const results = new Array(items.length);
  let cursor = 0;

  const runners = Array.from({ length: limit }, async () => {
    while (cursor < items.length) {
      const index = cursor;
      cursor += 1;
      results[index] = await worker(items[index], index);
    }
  });

  await Promise.all(runners);
  return results;
};
