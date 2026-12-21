export const MAX_BULK_NOTES_FILES = 5;

/**
 * Derives a clean, human-readable note title from a PDF filename.
 * Example: "Module_1_-_CPU_Scheduling.pdf" -> "Module 1 - CPU Scheduling"
 *
 * @param {string} fileName
 * @returns {string}
 */
export const deriveTitleFromFilename = (fileName) => {
  if (typeof fileName !== 'string') return 'Untitled Note';

  const withoutExt = fileName.trim().replace(/\.pdf$/i, '');
  const cleaned = withoutExt
    .replace(/_+/g, ' ')
    .replace(/\s*-\s*/g, ' - ')
    .replace(/\s+/g, ' ')
    .trim()
    .substring(0, 200);

  return cleaned || 'Untitled Note';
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
