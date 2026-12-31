import {
  MAX_BULK_NOTES_FILES,
  MAX_BULK_PYQ_FILES,
  MAX_BULK_SYLLABUS_FILES,
  MIN_PYQ_YEAR,
  MAX_PYQ_YEAR,
  runWithConcurrency,
} from './bulkNotesUtils';

export { MAX_BULK_NOTES_FILES, MAX_BULK_PYQ_FILES, MAX_BULK_SYLLABUS_FILES };

const API_URL = import.meta.env.VITE_API_URL || '/api';

// ── Lightweight Client GET Cache + In-Flight Deduplication ─────────────────
const CACHE_TTL_MS = 30 * 1000;
const responseCache = new Map(); // key -> { data, timestamp }
const inflightRequests = new Map(); // key -> Promise

const getCached = (key) => {
  const entry = responseCache.get(key);
  if (!entry) return null;
  if (Date.now() - entry.timestamp > CACHE_TTL_MS) {
    responseCache.delete(key);
    return null;
  }
  return entry.data;
};

const setCached = (key, data) => {
  if (responseCache.size > 100) {
    const oldestKey = responseCache.keys().next().value;
    responseCache.delete(oldestKey);
  }
  responseCache.set(key, { data, timestamp: Date.now() });
};

export const invalidateCacheByPrefix = (prefix) => {
  for (const key of responseCache.keys()) {
    if (key.startsWith(prefix)) {
      responseCache.delete(key);
    }
  }
};

const cachedGetJson = async (url, { headers, signal, cachePrefix } = {}) => {
  const cached = getCached(url);
  if (cached !== null) {
    return cached;
  }

  if (!signal && inflightRequests.has(url)) {
    return inflightRequests.get(url);
  }

  const requestPromise = (async () => {
    const response = await fetch(url, {
      method: 'GET',
      headers,
      credentials: 'include',
      signal,
    });

    if (!response.ok) {
      const err = new Error(
        cachePrefix === 'pyq'
          ? 'Unable to load question papers. Please try again.'
          : cachePrefix === 'syllabus'
            ? 'Unable to load syllabus. Please try again.'
            : 'Unable to load resources. Please try again.'
      );
      err.status = response.status;
      throw err;
    }

    const data = await response.json();
    setCached(url, data);
    return data;
  })();

  if (!signal) {
    inflightRequests.set(url, requestPromise);
  }

  try {
    return await requestPromise;
  } finally {
    if (!signal) {
      inflightRequests.delete(url);
    }
  }
};

let authTokenProvider = null;
let adminUnauthorizedHandler = null;

export const setAuthTokenProvider = (provider) => {
  authTokenProvider = provider;
};

export const setAdminUnauthorizedHandler = (handler) => {
  adminUnauthorizedHandler = handler;
};

const notifyIfAdminUnauthorized = (response) => {
  if (response?.status === 401 && typeof adminUnauthorizedHandler === 'function') {
    adminUnauthorizedHandler();
  }
};

const authHeaders = async () => {
  if (!authTokenProvider) return {};
  const token = await authTokenProvider();
  return token ? { Authorization: `Bearer ${token}` } : {};
};

/**
 * Reads the csrf_token from document.cookie so JavaScript can echo it as X-CSRF-Token.
 */
const getCsrfToken = () => {
  const match = document.cookie.match(/(?:^|;\s*)csrf_token=([^;]+)/);
  return match ? decodeURIComponent(match[1]) : '';
};

const jsonHeaders = async ({ csrf = false, auth = true } = {}) => {
  const headers = { 'Content-Type': 'application/json' };
  if (csrf) headers['X-CSRF-Token'] = getCsrfToken();
  if (auth) Object.assign(headers, await authHeaders());
  return headers;
};

const readErrorDetail = async (response, fallback) => {
  let message = fallback;
  try {
    const errorData = await response.json();
    message = errorData.message || errorData.error || message;
  } catch {
    // Keep the default message when the server does not return JSON.
  }
  return `${message} (status: ${response.status})`;
};

const extractErrorMessage = async (response, fallback) => {
  try {
    const errorData = await response.clone().json();
    if (errorData?.message) return errorData.message;
    if (errorData?.error) return errorData.error;
  } catch {
    // Keep fallback when response body is not JSON
  }
  return fallback;
};

export const getResources = async (params = {}, { signal } = {}) => {
  const queryParams = new URLSearchParams(params).toString();
  const url = `${API_URL}/resources${queryParams ? `?${queryParams}` : ''}`;

  const data = await cachedGetJson(url, {
    headers: await jsonHeaders(),
    signal,
    cachePrefix: 'resources',
  });

  if (data && Array.isArray(data.resources)) {
    return data.resources;
  }
  return Array.isArray(data) ? data : [];
};

export const getResourcesPaginated = async (params = {}, { signal } = {}) => {
  const queryParams = new URLSearchParams({ page: 1, ...params }).toString();
  const url = `${API_URL}/resources?${queryParams}`;

  const data = await cachedGetJson(url, {
    headers: await jsonHeaders(),
    signal,
    cachePrefix: 'resources',
  });

  if (Array.isArray(data)) {
    return { resources: data, total: data.length, page: 1, pages: 1 };
  }
  return {
    resources: Array.isArray(data?.resources) ? data.resources : [],
    total: typeof data?.total === 'number' ? data.total : 0,
    page: data?.page || 1,
    pages: data?.pages || 1,
  };
};

const MAX_AUTO_PAGES = 25; // Up to 2,500 records while keeping 100/request server DoS cap

export const getAllResources = async (params = {}, { signal } = {}) => {
  const first = await getResourcesPaginated({ ...params, page: 1, limit: 100 }, { signal });
  const totalPages = Math.min(first.pages || 1, MAX_AUTO_PAGES);
  if (totalPages <= 1) return first.resources;

  const restPromises = [];
  for (let p = 2; p <= totalPages; p += 1) {
    restPromises.push(getResourcesPaginated({ ...params, page: p, limit: 100 }, { signal }));
  }
  const rest = await Promise.all(restPromises);
  return [first.resources, ...rest.map((r) => r.resources)].flat();
};
// Route PDFs > 3.2 MB directly to Backblaze B2 via presigned PUT URLs so files > 3.4 MB
// (up to 50 MB) bypass Vercel's serverless body payload limit in production.
const DIRECT_UPLOAD_THRESHOLD_BYTES = 3.2 * 1024 * 1024;
const MAX_UPLOAD_SIZE_BYTES = (Number(import.meta.env.VITE_MAX_UPLOAD_MB) || 50) * 1024 * 1024;
const BULK_UPLOAD_CONCURRENCY = 2;
const DIRECT_NOTES_REGISTER_CHUNK_SIZE = 3;

const directUploadToB2 = async (file, meta, { adminUpload = false } = {}) => {
  const presignHeaders = await jsonHeaders({ csrf: true, auth: !adminUpload });
  if (adminUpload) presignHeaders['X-Admin-Upload'] = 'true';

  const presignRes = await fetch(`${API_URL}/storage/presign-upload`, {
    method: 'POST',
    headers: presignHeaders,
    credentials: 'include',
    body: JSON.stringify({
      ...meta,
      fileName: file.name,
      fileSize: file.size,
      contentType: file.type || 'application/pdf',
    }),
  });

  if (!presignRes.ok) {
    const detail = await readErrorDetail(presignRes, 'Failed to prepare upload');
    throw new Error(detail);
  }

  const { uploadUrl, storageKey, uploadToken } = await presignRes.json();

  const putRes = await fetch(uploadUrl, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/pdf' },
    body: file,
  });

  if (!putRes.ok) {
    throw new Error('Direct file upload to storage failed. Please try again.');
  }

  return { storageKey, uploadToken };
};

export const uploadResource = async (formData, { adminUpload = false } = {}) => {
  const rawFile = formData.get('file');
  let file = rawFile;
  if (rawFile) {
    const { watermarkPdfFile } = await import('./pdfWatermark');
    file = await watermarkPdfFile(rawFile);
    if (file.size > MAX_UPLOAD_SIZE_BYTES) {
      throw new Error(
        `Processed PDF exceeds the ${Math.round(MAX_UPLOAD_SIZE_BYTES / (1024 * 1024))} MB size limit.`
      );
    }
    formData.set('file', file);
  }

  if (file && file.size > DIRECT_UPLOAD_THRESHOLD_BYTES) {
    const { storageKey, uploadToken } = await directUploadToB2(
      file,
      {
        kind: 'resource',
        semester: formData.get('semester'),
        subject: formData.get('subject'),
        type: formData.get('type') || 'notes',
      },
      { adminUpload }
    );

    const directHeaders = await jsonHeaders({ csrf: true, auth: !adminUpload });
    if (adminUpload) directHeaders['X-Admin-Upload'] = 'true';

    const response = await fetch(`${API_URL}/resources/direct`, {
      method: 'POST',
      headers: directHeaders,
      credentials: 'include',
      body: JSON.stringify({
        title: formData.get('title'),
        description: formData.get('description'),
        semester: formData.get('semester'),
        subject: formData.get('subject'),
        type: formData.get('type') || 'notes',
        storageKey,
        uploadToken,
      }),
    });

    if (!response.ok) {
      if (adminUpload) notifyIfAdminUnauthorized(response);
      const detail = await readErrorDetail(response, 'Failed to upload resource');
      throw new Error(detail || 'Upload failed. Please try again.');
    }

    invalidateCacheByPrefix(`${API_URL}/resources`);
    return response.json();
  }

  const multipartHeaders = {
    'X-CSRF-Token': getCsrfToken(),
    ...(adminUpload ? {} : await authHeaders()),
    ...(adminUpload ? { 'X-Admin-Upload': 'true' } : {}),
  };

  const response = await fetch(`${API_URL}/resources`, {
    method: 'POST',
    // Do NOT set Content-Type — let browser set multipart/form-data with boundary
    headers: multipartHeaders,
    credentials: 'include',
    body: formData,
  });

  if (!response.ok) {
    if (adminUpload) notifyIfAdminUnauthorized(response);
    const message = await extractErrorMessage(response, 'Upload failed. Please try again.');
    throw new Error(message);
  }

  invalidateCacheByPrefix(`${API_URL}/resources`);
  return response.json();
};

/**
 * Uploads a batch of 1–10 PDF study notes for a single semester and subject.
 * Automatically watermarks each PDF, routes files <= 3.5 MB through multipart
 * upload (preserving server thumbnail generation), and batches files > 3.5 MB
 * through presigned direct-to-B2 upload + batch registration.
 *
 * @param {object} params
 * @param {string} params.semester - Selected semester (e.g. 'S4')
 * @param {string} params.subject - Selected subject name
 * @param {Array<{ id: string, file: File, title: string, description?: string }>} params.items
 * @param {(id: string, state: { status: string, error?: string|null, resource?: object }) => void} [params.onItemStatus]
 */
export const uploadNotesBatch = async ({ semester, subject, items, adminUpload = false, onItemStatus }) => {
  if (!semester || !subject) {
    throw new Error('Semester and subject are required.');
  }
  if (!Array.isArray(items) || items.length < 1 || items.length > MAX_BULK_NOTES_FILES) {
    throw new Error(`You can upload between 1 and ${MAX_BULK_NOTES_FILES} PDF notes at a time.`);
  }

  const summaryById = new Map();
  const updateItem = (id, patch) => {
    const next = { id, ...(summaryById.get(id) || {}), ...patch };
    summaryById.set(id, next);
    if (typeof onItemStatus === 'function') {
      onItemStatus(id, patch);
    }
  };

  // 1. Watermark PDFs with bounded concurrency to keep browser memory low
  const { watermarkPdfFile } = await import('./pdfWatermark');
  const watermarkedItems = [];
  await runWithConcurrency(items, BULK_UPLOAD_CONCURRENCY, async (item) => {
    updateItem(item.id, { status: 'watermarking', error: null });
    try {
      const watermarkedFile = await watermarkPdfFile(item.file);
      if (watermarkedFile.size > MAX_UPLOAD_SIZE_BYTES) {
        updateItem(item.id, {
          status: 'error',
          error: `File exceeds the ${Math.round(MAX_UPLOAD_SIZE_BYTES / (1024 * 1024))} MB size limit.`,
        });
        return;
      }
      watermarkedItems.push({ ...item, watermarkedFile });
    } catch {
      updateItem(item.id, {
        status: 'error',
        error: 'Could not process PDF file. Please ensure it is a valid PDF.',
      });
    }
  });

  const smallItems = watermarkedItems.filter(
    (it) => it.watermarkedFile.size <= DIRECT_UPLOAD_THRESHOLD_BYTES
  );
  const largeItems = watermarkedItems.filter(
    (it) => it.watermarkedFile.size > DIRECT_UPLOAD_THRESHOLD_BYTES
  );

  // 2a. Upload small PDFs (<= 3.5 MB) with bounded concurrency
  if (smallItems.length > 0) {
    await runWithConcurrency(smallItems, BULK_UPLOAD_CONCURRENCY, async (item) => {
      updateItem(item.id, { status: 'uploading', error: null });
      try {
        const formData = new FormData();
        formData.append('title', item.title.trim());
        formData.append('description', (item.description || '').trim());
        formData.append('semester', semester);
        formData.append('subject', subject);
        formData.append('type', 'notes');
        formData.append('file', item.watermarkedFile);

        const response = await fetch(`${API_URL}/resources`, {
          method: 'POST',
          headers: {
            'X-CSRF-Token': getCsrfToken(),
            ...(adminUpload ? {} : await authHeaders()),
            ...(adminUpload ? { 'X-Admin-Upload': 'true' } : {}),
          },
          credentials: 'include',
          body: formData,
        });

        if (!response.ok) {
          if (adminUpload) notifyIfAdminUnauthorized(response);
          const message = await extractErrorMessage(response, 'Upload failed. Please try again.');
          throw new Error(message);
        }

        const resource = await response.json();
        updateItem(item.id, { status: 'done', resource, error: null });
      } catch (err) {
        updateItem(item.id, {
          status: 'error',
          error: err.message || 'Upload failed. Please try again.',
        });
      }
    });
  }

  // 2b. Batch-presign, direct-PUT to B2, and batch-register large PDFs (> 3.5 MB)
  if (largeItems.length > 0) {
    let presignedUploads = null;
    try {
      const presignBatchHeaders = await jsonHeaders({ csrf: true, auth: !adminUpload });
      if (adminUpload) presignBatchHeaders['X-Admin-Upload'] = 'true';

      const presignRes = await fetch(`${API_URL}/storage/presign-upload-batch`, {
        method: 'POST',
        headers: presignBatchHeaders,
        credentials: 'include',
        body: JSON.stringify({
          kind: 'resource',
          type: 'notes',
          semester,
          subject,
          files: largeItems.map((it) => ({
            fileName: it.watermarkedFile.name,
            fileSize: it.watermarkedFile.size,
            contentType: 'application/pdf',
          })),
        }),
      });

      if (!presignRes.ok) {
        const message = await extractErrorMessage(presignRes, 'Failed to prepare bulk upload.');
        throw new Error(message);
      }

      const presignData = await presignRes.json();
      if (!Array.isArray(presignData?.uploads) || presignData.uploads.length !== largeItems.length) {
        throw new Error('Unexpected storage response while preparing upload.');
      }
      presignedUploads = presignData.uploads;
    } catch (err) {
      const message = err.message || 'Failed to prepare bulk upload.';
      largeItems.forEach((it) => {
        updateItem(it.id, { status: 'error', error: message });
      });
    }

    if (presignedUploads) {
      const uploadedLargeItems = [];

      await runWithConcurrency(largeItems, BULK_UPLOAD_CONCURRENCY, async (item, idx) => {
        const { uploadUrl, storageKey, uploadToken } = presignedUploads[idx];
        updateItem(item.id, { status: 'uploading', error: null });
        try {
          const putRes = await fetch(uploadUrl, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/pdf' },
            body: item.watermarkedFile,
          });
          if (!putRes.ok) {
            throw new Error('Direct file upload to storage failed. Please try again.');
          }
          uploadedLargeItems.push({ ...item, storageKey, uploadToken });
        } catch (err) {
          updateItem(item.id, {
            status: 'error',
            error: err.message || 'Direct file upload to storage failed.',
          });
        }
      });

      if (uploadedLargeItems.length > 0) {
        const batchHeaders = await jsonHeaders({ csrf: true, auth: !adminUpload });
        if (adminUpload) batchHeaders['X-Admin-Upload'] = 'true';

        // Register large notes in small chunks so student full-PDF verification
        // stays well within Vercel serverless timeout and memory limits.
        for (let start = 0; start < uploadedLargeItems.length; start += DIRECT_NOTES_REGISTER_CHUNK_SIZE) {
          const chunk = uploadedLargeItems.slice(start, start + DIRECT_NOTES_REGISTER_CHUNK_SIZE);
          try {
            const regRes = await fetch(`${API_URL}/resources/direct-batch`, {
              method: 'POST',
              headers: batchHeaders,
              credentials: 'include',
              body: JSON.stringify({
                semester,
                subject,
                type: 'notes',
                items: chunk.map((it) => ({
                  title: it.title.trim(),
                  description: (it.description || '').trim(),
                  storageKey: it.storageKey,
                  uploadToken: it.uploadToken,
                })),
              }),
            });
            if (!regRes.ok && adminUpload) notifyIfAdminUnauthorized(regRes);

            let regData = null;
            try {
              regData = await regRes.json();
            } catch {
              regData = null;
            }

            if (Array.isArray(regData?.results) && regData.results.length === chunk.length) {
              regData.results.forEach((resEntry, idx) => {
                const targetItem = chunk[idx];
                if (resEntry.status === 'fulfilled') {
                  updateItem(targetItem.id, {
                    status: 'done',
                    resource: resEntry.resource,
                    error: null,
                  });
                } else {
                  updateItem(targetItem.id, {
                    status: 'error',
                    error: resEntry.message || 'Failed to save uploaded note.',
                  });
                }
              });
            } else if (!regRes.ok) {
              const fallbackMsg = regData?.message || regData?.error || 'Failed to save uploaded notes.';
              chunk.forEach((it) => {
                updateItem(it.id, { status: 'error', error: fallbackMsg });
              });
            }
          } catch (err) {
            const message = err.message || 'Failed to save uploaded notes.';
            chunk.forEach((it) => {
              updateItem(it.id, { status: 'error', error: message });
            });
          }
        }
      }
    }
  }

  const results = items.map((it) => summaryById.get(it.id) || { id: it.id, status: 'error', error: 'Unknown error' });
  const uploadedCount = results.filter((r) => r.status === 'done').length;
  const failedCount = results.length - uploadedCount;

  if (uploadedCount > 0) {
    invalidateCacheByPrefix(`${API_URL}/resources`);
  }

  return { results, uploadedCount, failedCount };
};

export const deleteResource = async (id) => {
  const response = await fetch(`${API_URL}/resources/${id}`, {
    method: 'DELETE',
    headers: await jsonHeaders({ csrf: true, auth: true }),
    credentials: 'include',
  });

  if (!response.ok) {
    const message = await extractErrorMessage(response, 'Could not delete resource. Please try again.');
    throw new Error(message);
  }

  invalidateCacheByPrefix(`${API_URL}/resources`);
  return response.json();
};

export const updateResourcePin = async (id, isPinned) => {
  const response = await fetch(`${API_URL}/resources/${id}/pin`, {
    method: 'PATCH',
    headers: await jsonHeaders({ csrf: true, auth: false }),
    credentials: 'include',
    body: JSON.stringify({ isPinned }),
  });

  if (!response.ok) {
    notifyIfAdminUnauthorized(response);
    throw new Error('Could not update resource. Please try again.');
  }

  invalidateCacheByPrefix(`${API_URL}/resources`);
  return response.json();
};

export const updatePYQPin = async (id, isPinned) => {
  const response = await fetch(`${API_URL}/pyq/${id}/pin`, {
    method: 'PATCH',
    headers: await jsonHeaders({ csrf: true, auth: false }),
    credentials: 'include',
    body: JSON.stringify({ isPinned }),
  });

  if (!response.ok) {
    notifyIfAdminUnauthorized(response);
    throw new Error('Could not update PYQ. Please try again.');
  }

  invalidateCacheByPrefix(`${API_URL}/pyq`);
  return response.json();
};

export const getResourceFileUrl = async (id, { attachment = false } = {}) => {
  const queryParams = new URLSearchParams();
  if (attachment) queryParams.set('attachment', 'true');

  const response = await fetch(`${API_URL}/resources/${id}/file-url?${queryParams.toString()}`, {
    method: 'GET',
    headers: await jsonHeaders(),
    credentials: 'include',
  });

  if (!response.ok) {
    throw new Error('Could not open file. Please try again.');
  }

  return response.json();
};

export const getPYQFileUrl = async (id, { attachment = false } = {}) => {
  const queryParams = new URLSearchParams();
  if (attachment) queryParams.set('attachment', 'true');

  const response = await fetch(`${API_URL}/pyq/${id}/view-url?${queryParams.toString()}`, {
    method: 'GET',
    headers: await jsonHeaders(),
    credentials: 'include',
  });

  if (!response.ok) {
    throw new Error('Could not open file. Please try again.');
  }

  return response.json();
};

export const fetchPDFBlob = async (id, kindOrIsPYQ = false) => {
  const endpoint =
    kindOrIsPYQ === 'syllabus'
      ? `${API_URL}/syllabus/${id}/stream`
      : kindOrIsPYQ === true || kindOrIsPYQ === 'pyq'
        ? `${API_URL}/pyq/${id}/stream`
        : `${API_URL}/resources/${id}/stream`;
  const response = await fetch(endpoint, {
    method: 'GET',
    headers: await jsonHeaders(),
    credentials: 'include',
  });

  if (!response.ok) {
    throw new Error('Could not load PDF document.');
  }

  const blob = await response.blob();
  return URL.createObjectURL(blob);
};

export const loginAdmin = async (email, password) => {
  const response = await fetch(`${API_URL}/auth/login`, {
    method: 'POST',
    headers: await jsonHeaders({ auth: false }),
    credentials: 'include',
    body: JSON.stringify({ email, password }),
  });

  if (!response.ok) {
    let message = 'Unable to sign in. Please check your credentials.';
    try {
      const errorData = await response.json();
      if (errorData.message) message = errorData.message;
    } catch { /* keep default */ }
    throw new Error(message);
  }

  return response.json();
};

export const loginAdminWithGoogle = async (idToken) => {
  const response = await fetch(`${API_URL}/auth/google-admin`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    credentials: 'include',
  });

  if (!response.ok) {
    const detail = await readErrorDetail(response, 'Access denied. This Google account is not authorized as an admin.');
    const error = new Error(detail);
    error.status = response.status;
    throw error;
  }

  return response.json();
};

export const logoutAdmin = async () => {
  await fetch(`${API_URL}/auth/logout`, {
    method: 'POST',
    headers: await jsonHeaders({ csrf: true, auth: false }),
    credentials: 'include',
  });
};

export const getAdminSession = async () => {
  const response = await fetch(`${API_URL}/auth/me`, {
    method: 'GET',
    credentials: 'include',
  });
  if (!response.ok) {
    notifyIfAdminUnauthorized(response);
    throw new Error('Admin session expired');
  }
  return response.json();
};

export const getPYQs = async (params = {}, { signal } = {}) => {
  const queryParams = new URLSearchParams(params).toString();
  const url = `${API_URL}/pyq${queryParams ? `?${queryParams}` : ''}`;

  return cachedGetJson(url, {
    headers: await jsonHeaders(),
    signal,
    cachePrefix: 'pyq',
  });
};

export const getAllPYQs = async (params = {}, { signal } = {}) => {
  const first = await getPYQs({ ...params, page: 1, limit: 100 }, { signal });
  if (Array.isArray(first)) return first;
  const firstItems = Array.isArray(first?.pyqs) ? first.pyqs : [];
  const totalPages = Math.min(first?.pages || 1, MAX_AUTO_PAGES);
  if (totalPages <= 1) return firstItems;

  const restPromises = [];
  for (let p = 2; p <= totalPages; p += 1) {
    restPromises.push(getPYQs({ ...params, page: p, limit: 100 }, { signal }));
  }
  const rest = await Promise.all(restPromises);
  return [firstItems, ...rest.map((r) => (Array.isArray(r?.pyqs) ? r.pyqs : []))].flat();
};

export const getPendingPYQs = async () => {
  const response = await fetch(`${API_URL}/pyq/pending`, {
    method: 'GET',
    headers: await jsonHeaders({ auth: false }),
    credentials: 'include',
  });

  if (!response.ok) {
    notifyIfAdminUnauthorized(response);
    throw new Error('Unable to load pending PYQs. Please try again.');
  }

  return response.json();
};

export const approvePYQ = async (id) => {
  const response = await fetch(`${API_URL}/pyq/${id}/approve`, {
    method: 'PATCH',
    headers: await jsonHeaders({ csrf: true, auth: false }),
    credentials: 'include',
  });

  if (!response.ok) {
    notifyIfAdminUnauthorized(response);
    throw new Error('Could not approve PYQ. Please try again.');
  }

  invalidateCacheByPrefix(`${API_URL}/pyq`);
  return response.json();
};

export const rejectPYQ = async (id, reason = '') => {
  const response = await fetch(`${API_URL}/pyq/${id}/reject`, {
    method: 'PATCH',
    headers: await jsonHeaders({ csrf: true, auth: false }),
    credentials: 'include',
    body: JSON.stringify(reason ? { reason } : {}),
  });

  if (!response.ok) {
    notifyIfAdminUnauthorized(response);
    throw new Error('Could not reject PYQ. Please try again.');
  }

  invalidateCacheByPrefix(`${API_URL}/pyq`);
  return response.json();
};

export const deletePYQ = async (id) => {
  const response = await fetch(`${API_URL}/pyq/${id}`, {
    method: 'DELETE',
    headers: await jsonHeaders({ csrf: true, auth: true }),
    credentials: 'include',
  });

  if (!response.ok) {
    const message = await extractErrorMessage(response, 'Could not delete PYQ. Please try again.');
    throw new Error(message);
  }

  invalidateCacheByPrefix(`${API_URL}/pyq`);
  return response.json();
};

export const uploadPYQ = async (formData, { adminUpload = false } = {}) => {
  const rawFile = formData.get('file');
  let file = rawFile;
  if (rawFile) {
    const { watermarkPdfFile } = await import('./pdfWatermark');
    file = await watermarkPdfFile(rawFile);
    if (file.size > MAX_UPLOAD_SIZE_BYTES) {
      throw new Error(
        `Processed PDF exceeds the ${Math.round(MAX_UPLOAD_SIZE_BYTES / (1024 * 1024))} MB size limit.`
      );
    }
    formData.set('file', file);
  }

  if (file && file.size > DIRECT_UPLOAD_THRESHOLD_BYTES) {
    const { storageKey, uploadToken } = await directUploadToB2(
      file,
      {
        kind: 'pyq',
        semester: formData.get('semester'),
        subject: formData.get('subject'),
        year: formData.get('year'),
      },
      { adminUpload }
    );

    const headers = await jsonHeaders({ csrf: true, auth: !adminUpload });
    const endpoint = adminUpload ? `${API_URL}/pyq/admin/direct` : `${API_URL}/pyq/direct`;

    const response = await fetch(endpoint, {
      method: 'POST',
      headers,
      credentials: 'include',
      body: JSON.stringify({
        title: formData.get('title'),
        description: formData.get('description'),
        semester: formData.get('semester'),
        subject: formData.get('subject'),
        year: formData.get('year'),
        ...(formData.get('replacesId') ? { replacesId: formData.get('replacesId') } : {}),
        storageKey,
        uploadToken,
      }),
    });

    if (!response.ok) {
      const detail = await readErrorDetail(response, 'Failed to upload PYQ');
      throw new Error(detail || 'Upload failed. Please try again.');
    }

    invalidateCacheByPrefix(`${API_URL}/pyq`);
    return response.json();
  }

  const headers = {
    'X-CSRF-Token': getCsrfToken(),
    ...(await authHeaders()),
  };
  if (adminUpload) {
    headers['X-Admin-Upload'] = 'true';
  }

  const response = await fetch(`${API_URL}/pyq`, {
    method: 'POST',
    // Do NOT set Content-Type header so browser adds boundary
    headers,
    credentials: 'include',
    body: formData,
  });

  if (!response.ok) {
    let message = 'Upload failed. Please try again.';
    try {
      const errorData = await response.json();
      if (errorData.message) message = errorData.message;
    } catch { /* keep default */ }
    throw new Error(message);
  }

  invalidateCacheByPrefix(`${API_URL}/pyq`);
  return response.json();
};

/**
 * Uploads a batch of 1–10 PYQ PDFs for a single semester and subject, allowing a
 * per-file exam year. Watermarks each PDF, routes files <= 3.2 MB through
 * multipart upload (preserving server thumbnail generation), and batches files
 * > 3.2 MB (up to 50 MB) through presigned direct-to-B2 upload + batch registration.
 *
 * @param {object} params
 * @param {string} params.semester - Selected semester (e.g. 'S4')
 * @param {string} params.subject - Selected subject name
 * @param {Array<{ id: string, file: File, title: string, year: string|number, description?: string }>} params.items
 * @param {boolean} [params.adminUpload=false]
 * @param {(id: string, state: { status: string, error?: string|null, pyq?: object }) => void} [params.onItemStatus]
 */
export const uploadPYQBatch = async ({
  semester,
  subject,
  items,
  adminUpload = false,
  onItemStatus,
}) => {
  if (!semester || !subject) {
    throw new Error('Semester and subject are required.');
  }
  if (!Array.isArray(items) || items.length < 1 || items.length > MAX_BULK_PYQ_FILES) {
    throw new Error(`You can upload between 1 and ${MAX_BULK_PYQ_FILES} PYQ PDFs at a time.`);
  }

  const summaryById = new Map();
  const updateItem = (id, patch) => {
    const next = { id, ...(summaryById.get(id) || {}), ...patch };
    summaryById.set(id, next);
    if (typeof onItemStatus === 'function') {
      onItemStatus(id, patch);
    }
  };

  // 1. Validate per-item year & watermark PDFs with bounded concurrency
  const { watermarkPdfFile } = await import('./pdfWatermark');
  const watermarkedItems = [];
  await runWithConcurrency(items, BULK_UPLOAD_CONCURRENCY, async (item) => {
    const parsedYear = Number.parseInt(String(item.year ?? ''), 10);
    if (!Number.isInteger(parsedYear) || parsedYear < MIN_PYQ_YEAR || parsedYear > MAX_PYQ_YEAR) {
      updateItem(item.id, {
        status: 'error',
        error: `Please enter a valid exam year (${MIN_PYQ_YEAR}–${MAX_PYQ_YEAR}).`,
      });
      return;
    }

    updateItem(item.id, { status: 'watermarking', error: null });
    try {
      const watermarkedFile = await watermarkPdfFile(item.file);
      if (watermarkedFile.size > MAX_UPLOAD_SIZE_BYTES) {
        updateItem(item.id, {
          status: 'error',
          error: `File exceeds the ${Math.round(MAX_UPLOAD_SIZE_BYTES / (1024 * 1024))} MB size limit.`,
        });
        return;
      }
      watermarkedItems.push({ ...item, parsedYear, watermarkedFile });
    } catch {
      updateItem(item.id, {
        status: 'error',
        error: 'Could not process PDF file. Please ensure it is a valid PDF.',
      });
    }
  });

  const smallItems = watermarkedItems.filter(
    (it) => it.watermarkedFile.size <= DIRECT_UPLOAD_THRESHOLD_BYTES
  );
  const largeItems = watermarkedItems.filter(
    (it) => it.watermarkedFile.size > DIRECT_UPLOAD_THRESHOLD_BYTES
  );

  // 2a. Upload small PDFs (<= 3.2 MB) via multipart with bounded concurrency
  if (smallItems.length > 0) {
    await runWithConcurrency(smallItems, BULK_UPLOAD_CONCURRENCY, async (item) => {
      updateItem(item.id, { status: 'uploading', error: null });
      try {
        const formData = new FormData();
        formData.append('title', item.title.trim());
        formData.append('description', (item.description || '').trim());
        formData.append('semester', semester);
        formData.append('subject', subject);
        formData.append('year', String(item.parsedYear));
        formData.append('file', item.watermarkedFile);

        const headers = {
          'X-CSRF-Token': getCsrfToken(),
          ...(await authHeaders()),
        };
        if (adminUpload) {
          headers['X-Admin-Upload'] = 'true';
        }

        const response = await fetch(`${API_URL}/pyq`, {
          method: 'POST',
          headers,
          credentials: 'include',
          body: formData,
        });

        if (!response.ok) {
          const message = await extractErrorMessage(response, 'Upload failed. Please try again.');
          throw new Error(message);
        }

        const pyq = await response.json();
        updateItem(item.id, { status: 'done', pyq, error: null });
      } catch (err) {
        updateItem(item.id, {
          status: 'error',
          error: err.message || 'Upload failed. Please try again.',
        });
      }
    });
  }

  // 2b. Batch-presign, direct-PUT to B2, and batch-register large PDFs (> 3.2 MB up to 50 MB)
  if (largeItems.length > 0) {
    let presignedUploads = null;
    try {
      const presignPyqHeaders = await jsonHeaders({ csrf: true, auth: !adminUpload });
      if (adminUpload) presignPyqHeaders['X-Admin-Upload'] = 'true';

      const presignRes = await fetch(`${API_URL}/storage/presign-upload-batch`, {
        method: 'POST',
        headers: presignPyqHeaders,
        credentials: 'include',
        body: JSON.stringify({
          kind: 'pyq',
          semester,
          subject,
          files: largeItems.map((it) => ({
            fileName: it.watermarkedFile.name,
            fileSize: it.watermarkedFile.size,
            contentType: 'application/pdf',
            year: it.parsedYear,
          })),
        }),
      });

      if (!presignRes.ok) {
        const message = await extractErrorMessage(presignRes, 'Failed to prepare bulk PYQ upload.');
        throw new Error(message);
      }

      const presignData = await presignRes.json();
      if (!Array.isArray(presignData?.uploads) || presignData.uploads.length !== largeItems.length) {
        throw new Error('Unexpected storage response while preparing upload.');
      }
      presignedUploads = presignData.uploads;
    } catch (err) {
      const message = err.message || 'Failed to prepare bulk PYQ upload.';
      largeItems.forEach((it) => {
        updateItem(it.id, { status: 'error', error: message });
      });
    }

    if (presignedUploads) {
      const uploadedLargeItems = [];

      await runWithConcurrency(largeItems, BULK_UPLOAD_CONCURRENCY, async (item, idx) => {
        const { uploadUrl, storageKey, uploadToken } = presignedUploads[idx];
        updateItem(item.id, { status: 'uploading', error: null });
        try {
          const putRes = await fetch(uploadUrl, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/pdf' },
            body: item.watermarkedFile,
          });
          if (!putRes.ok) {
            throw new Error('Direct file upload to storage failed. Please try again.');
          }
          uploadedLargeItems.push({ ...item, storageKey, uploadToken });
        } catch (err) {
          updateItem(item.id, {
            status: 'error',
            error: err.message || 'Direct file upload to storage failed.',
          });
        }
      });

      if (uploadedLargeItems.length > 0) {
        try {
          const regEndpoint = adminUpload
            ? `${API_URL}/pyq/admin/direct-batch`
            : `${API_URL}/pyq/direct-batch`;

          const regRes = await fetch(regEndpoint, {
            method: 'POST',
            headers: await jsonHeaders({ csrf: true, auth: !adminUpload }),
            credentials: 'include',
            body: JSON.stringify({
              semester,
              subject,
              items: uploadedLargeItems.map((it) => ({
                title: it.title.trim(),
                description: (it.description || '').trim(),
                year: it.parsedYear,
                storageKey: it.storageKey,
                uploadToken: it.uploadToken,
              })),
            }),
          });

          let regData = null;
          try {
            regData = await regRes.json();
          } catch {
            regData = null;
          }

          if (Array.isArray(regData?.results) && regData.results.length === uploadedLargeItems.length) {
            regData.results.forEach((resEntry, idx) => {
              const targetItem = uploadedLargeItems[idx];
              if (resEntry.status === 'fulfilled') {
                updateItem(targetItem.id, {
                  status: 'done',
                  pyq: resEntry.pyq,
                  error: null,
                });
              } else {
                updateItem(targetItem.id, {
                  status: 'error',
                  error: resEntry.message || 'Failed to save uploaded PYQ.',
                });
              }
            });
          } else if (!regRes.ok) {
            const fallbackMsg = regData?.message || regData?.error || 'Failed to save uploaded PYQs.';
            uploadedLargeItems.forEach((it) => {
              updateItem(it.id, { status: 'error', error: fallbackMsg });
            });
          }
        } catch (err) {
          const message = err.message || 'Failed to save uploaded PYQs.';
          uploadedLargeItems.forEach((it) => {
            updateItem(it.id, { status: 'error', error: message });
          });
        }
      }
    }
  }

  const results = items.map(
    (it) => summaryById.get(it.id) || { id: it.id, status: 'error', error: 'Unknown error' }
  );
  const uploadedCount = results.filter((r) => r.status === 'done').length;
  const failedCount = results.length - uploadedCount;

  if (uploadedCount > 0) {
    invalidateCacheByPrefix(`${API_URL}/pyq`);
  }

  return { results, uploadedCount, failedCount };
};

// ── Student Library & Profile Helpers (replaces per-page axios) ──────────────
export const getMyBookmarks = async () => {
  const response = await fetch(`${API_URL}/students/me/bookmarks`, {
    method: 'GET',
    headers: await jsonHeaders(),
    credentials: 'include',
  });
  if (!response.ok) {
    throw new Error('Unable to load bookmarks.');
  }
  return response.json();
};

export const toggleBookmark = async (id) => {
  const response = await fetch(`${API_URL}/resources/${id}/bookmark`, {
    method: 'POST',
    headers: await jsonHeaders({ csrf: true, auth: true }),
    credentials: 'include',
    body: JSON.stringify({}),
  });
  if (!response.ok) {
    throw new Error('Could not update bookmark.');
  }
  return response.json();
};

export const getMyPYQBookmarks = async () => {
  const response = await fetch(`${API_URL}/students/me/pyq-bookmarks`, {
    method: 'GET',
    headers: await jsonHeaders(),
    credentials: 'include',
  });
  if (!response.ok) {
    throw new Error('Unable to load saved PYQs.');
  }
  return response.json();
};

export const togglePYQBookmark = async (id) => {
  const response = await fetch(`${API_URL}/pyq/${id}/bookmark`, {
    method: 'POST',
    headers: await jsonHeaders({ csrf: true, auth: true }),
    credentials: 'include',
    body: JSON.stringify({}),
  });
  if (!response.ok) {
    throw new Error('Could not update PYQ bookmark.');
  }
  return response.json();
};

export const getMyUploads = async () => {
  const response = await fetch(`${API_URL}/resources/me/uploads`, {
    method: 'GET',
    headers: await jsonHeaders(),
    credentials: 'include',
  });
  if (!response.ok) {
    throw new Error('Unable to load your uploads.');
  }
  return response.json();
};

export const getMyPYQUploads = async () => {
  const response = await fetch(`${API_URL}/pyqs/me/uploads`, {
    method: 'GET',
    headers: await jsonHeaders(),
    credentials: 'include',
  });
  if (!response.ok) {
    throw new Error('Unable to load your PYQ uploads.');
  }
  return response.json();
};

export const updateMyProfile = async (payload) => {
  const response = await fetch(`${API_URL}/students/me`, {
    method: 'PATCH',
    headers: await jsonHeaders({ csrf: true, auth: true }),
    credentials: 'include',
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    const message = await extractErrorMessage(response, 'Failed to update profile');
    throw new Error(message);
  }
  return response.json();
};

export const revokeMySessions = async () => {
  const response = await fetch(`${API_URL}/students/me/revoke-sessions`, {
    method: 'POST',
    headers: await jsonHeaders({ csrf: true, auth: true }),
    credentials: 'include',
    body: JSON.stringify({}),
  });
  if (!response.ok) {
    const message = await extractErrorMessage(response, 'Failed to sign out of all devices.');
    throw new Error(message);
  }
  return response.json();
};

export const deleteMyAccount = async ({ uploadAction = 'anonymize', confirmation = 'DELETE' }) => {
  const response = await fetch(`${API_URL}/students/me`, {
    method: 'DELETE',
    headers: await jsonHeaders({ csrf: true, auth: true }),
    credentials: 'include',
    body: JSON.stringify({ uploadAction, confirmation }),
  });
  if (!response.ok) {
    const data = await response.clone().json().catch(() => ({}));
    const err = new Error(data?.message || 'Failed to delete account.');
    err.status = response.status;
    err.code = data?.code;
    throw err;
  }
  invalidateCacheByPrefix(`${API_URL}/resources`);
  invalidateCacheByPrefix(`${API_URL}/pyq`);
  return response.json();
};

const FEEDBACK_CATEGORIES = {
  feature: 'Suggest a new feature',
  improve: 'Improve an existing feature',
  bug: 'Report a mistake / bug',
  other: 'General enquiry',
};

export const submitFeedback = async (payload) => {
  const web3formsKey = import.meta.env.VITE_WEB3FORMS_KEY;

  // Web3Forms free tier blocks server-side cloud IPs via Cloudflare; submit
  // directly from the browser when the public VITE_WEB3FORMS_KEY is configured.
  if (web3formsKey) {
    const categoryLabel = FEEDBACK_CATEGORIES[payload?.category] || FEEDBACK_CATEGORIES.other;
    const response = await fetch('https://api.web3forms.com/submit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        access_key: web3formsKey,
        subject: `[EduCrate Feedback] ${categoryLabel}`,
        name: payload?.name || 'Anonymous',
        email: payload?.email || 'no-reply@educrate.live',
        message: payload?.message || '',
        botcheck: false,
      }),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || !data.success) {
      throw new Error(data.message || 'Something went wrong. Please try again later.');
    }
    return data;
  }

  const response = await fetch(`${API_URL}/feedback`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify(payload),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.message || data.error || 'Something went wrong. Please try again later.');
  }
  return data;
};

// ── Syllabus API Helpers (admin-only uploads, per semester S1–S8) ────────────
export const getSyllabi = async (params = {}, { signal } = {}) => {
  const queryParams = new URLSearchParams(params).toString();
  const url = `${API_URL}/syllabus${queryParams ? `?${queryParams}` : ''}`;

  const data = await cachedGetJson(url, {
    headers: await jsonHeaders(),
    signal,
    cachePrefix: 'syllabus',
  });

  return Array.isArray(data) ? data : [];
};

export const getSyllabusFileUrl = async (id, { attachment = false } = {}) => {
  const queryParams = new URLSearchParams();
  if (attachment) queryParams.set('attachment', 'true');

  const response = await fetch(`${API_URL}/syllabus/${id}/file-url?${queryParams.toString()}`, {
    method: 'GET',
    headers: await jsonHeaders(),
    credentials: 'include',
  });

  if (!response.ok) {
    throw new Error('Could not open syllabus file. Please try again.');
  }

  return response.json();
};

export const uploadSyllabus = async (formData) => {
  const file = formData.get('file');
  if (!file) {
    throw new Error('Please select a PDF file.');
  }
  if (file.size > MAX_UPLOAD_SIZE_BYTES) {
    throw new Error(
      `PDF exceeds the ${Math.round(MAX_UPLOAD_SIZE_BYTES / (1024 * 1024))} MB size limit.`
    );
  }

  if (file.size > DIRECT_UPLOAD_THRESHOLD_BYTES) {
    const presignRes = await fetch(`${API_URL}/syllabus/presign-upload`, {
      method: 'POST',
      headers: await jsonHeaders({ csrf: true, auth: false }),
      credentials: 'include',
      body: JSON.stringify({
        semester: formData.get('semester'),
        fileName: file.name,
        fileSize: file.size,
        contentType: file.type || 'application/pdf',
      }),
    });

    if (!presignRes.ok) {
      notifyIfAdminUnauthorized(presignRes);
      const detail = await readErrorDetail(presignRes, 'Failed to prepare syllabus upload');
      throw new Error(detail);
    }

    const { uploadUrl, storageKey, uploadToken } = await presignRes.json();

    const putRes = await fetch(uploadUrl, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/pdf' },
      body: file,
    });

    if (!putRes.ok) {
      throw new Error('Direct file upload to storage failed. Please try again.');
    }

    const regRes = await fetch(`${API_URL}/syllabus/direct`, {
      method: 'POST',
      headers: await jsonHeaders({ csrf: true, auth: false }),
      credentials: 'include',
      body: JSON.stringify({
        semester: formData.get('semester'),
        title: formData.get('title'),
        description: formData.get('description'),
        storageKey,
        uploadToken,
      }),
    });

    if (!regRes.ok) {
      notifyIfAdminUnauthorized(regRes);
      const detail = await readErrorDetail(regRes, 'Failed to save syllabus');
      throw new Error(detail || 'Upload failed. Please try again.');
    }

    invalidateCacheByPrefix(`${API_URL}/syllabus`);
    return regRes.json();
  }

  const response = await fetch(`${API_URL}/syllabus`, {
    method: 'POST',
    headers: {
      'X-CSRF-Token': getCsrfToken(),
    },
    credentials: 'include',
    body: formData,
  });

  if (!response.ok) {
    notifyIfAdminUnauthorized(response);
    const message = await extractErrorMessage(response, 'Syllabus upload failed. Please try again.');
    throw new Error(message);
  }

  invalidateCacheByPrefix(`${API_URL}/syllabus`);
  return response.json();
};

/**
 * Bulk-uploads 1–10 syllabus PDFs into a single semester folder (admin-only).
 */
export const uploadSyllabusBatch = async ({ semester, items, onItemStatus }) => {
  if (!semester) {
    throw new Error('Semester is required.');
  }
  if (!Array.isArray(items) || items.length < 1 || items.length > MAX_BULK_SYLLABUS_FILES) {
    throw new Error(`You can upload between 1 and ${MAX_BULK_SYLLABUS_FILES} syllabus PDFs at a time.`);
  }

  const summaryById = new Map();
  const updateItem = (id, patch) => {
    const next = { id, ...(summaryById.get(id) || {}), ...patch };
    summaryById.set(id, next);
    if (typeof onItemStatus === 'function') {
      onItemStatus(id, patch);
    }
  };

  const validItems = [];
  for (const item of items) {
    if (!item?.file) {
      updateItem(item.id, { status: 'error', error: 'Missing PDF file.' });
      continue;
    }
    if (item.file.size > MAX_UPLOAD_SIZE_BYTES) {
      updateItem(item.id, {
        status: 'error',
        error: `File exceeds the ${Math.round(MAX_UPLOAD_SIZE_BYTES / (1024 * 1024))} MB size limit.`,
      });
      continue;
    }
    validItems.push(item);
  }

  const smallItems = validItems.filter((it) => it.file.size <= DIRECT_UPLOAD_THRESHOLD_BYTES);
  const largeItems = validItems.filter((it) => it.file.size > DIRECT_UPLOAD_THRESHOLD_BYTES);

  if (smallItems.length > 0) {
    await runWithConcurrency(smallItems, BULK_UPLOAD_CONCURRENCY, async (item) => {
      updateItem(item.id, { status: 'uploading', error: null });
      try {
        const formData = new FormData();
        formData.append('semester', semester);
        formData.append('title', item.title.trim());
        formData.append('description', (item.description || '').trim());
        formData.append('file', item.file);

        const response = await fetch(`${API_URL}/syllabus`, {
          method: 'POST',
          headers: {
            'X-CSRF-Token': getCsrfToken(),
          },
          credentials: 'include',
          body: formData,
        });

        if (!response.ok) {
          notifyIfAdminUnauthorized(response);
          const message = await extractErrorMessage(response, 'Syllabus upload failed. Please try again.');
          throw new Error(message);
        }

        const syllabus = await response.json();
        updateItem(item.id, { status: 'done', syllabus, error: null });
      } catch (err) {
        updateItem(item.id, {
          status: 'error',
          error: err.message || 'Syllabus upload failed. Please try again.',
        });
      }
    });
  }

  if (largeItems.length > 0) {
    let presignedUploads = null;
    try {
      const presignRes = await fetch(`${API_URL}/syllabus/presign-upload-batch`, {
        method: 'POST',
        headers: await jsonHeaders({ csrf: true, auth: false }),
        credentials: 'include',
        body: JSON.stringify({
          semester,
          files: largeItems.map((it) => ({
            fileName: it.file.name,
            fileSize: it.file.size,
            contentType: 'application/pdf',
          })),
        }),
      });

      if (!presignRes.ok) {
        notifyIfAdminUnauthorized(presignRes);
        const message = await extractErrorMessage(presignRes, 'Failed to prepare bulk syllabus upload.');
        throw new Error(message);
      }

      const presignData = await presignRes.json();
      if (!Array.isArray(presignData?.uploads) || presignData.uploads.length !== largeItems.length) {
        throw new Error('Unexpected storage response while preparing upload.');
      }
      presignedUploads = presignData.uploads;
    } catch (err) {
      const message = err.message || 'Failed to prepare bulk syllabus upload.';
      largeItems.forEach((it) => {
        updateItem(it.id, { status: 'error', error: message });
      });
    }

    if (presignedUploads) {
      const uploadedLargeItems = [];

      await runWithConcurrency(largeItems, BULK_UPLOAD_CONCURRENCY, async (item, idx) => {
        const { uploadUrl, storageKey, uploadToken } = presignedUploads[idx];
        updateItem(item.id, { status: 'uploading', error: null });
        try {
          const putRes = await fetch(uploadUrl, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/pdf' },
            body: item.file,
          });
          if (!putRes.ok) {
            throw new Error('Direct file upload to storage failed. Please try again.');
          }
          uploadedLargeItems.push({ ...item, storageKey, uploadToken });
        } catch (err) {
          updateItem(item.id, {
            status: 'error',
            error: err.message || 'Direct file upload to storage failed.',
          });
        }
      });

      if (uploadedLargeItems.length > 0) {
        try {
          const regRes = await fetch(`${API_URL}/syllabus/direct-batch`, {
            method: 'POST',
            headers: await jsonHeaders({ csrf: true, auth: false }),
            credentials: 'include',
            body: JSON.stringify({
              semester,
              items: uploadedLargeItems.map((it) => ({
                title: it.title.trim(),
                description: (it.description || '').trim(),
                storageKey: it.storageKey,
                uploadToken: it.uploadToken,
              })),
            }),
          });

          if (!regRes.ok) notifyIfAdminUnauthorized(regRes);

          let regData = null;
          try {
            regData = await regRes.json();
          } catch {
            regData = null;
          }

          if (Array.isArray(regData?.results) && regData.results.length === uploadedLargeItems.length) {
            regData.results.forEach((resEntry, idx) => {
              const targetItem = uploadedLargeItems[idx];
              if (resEntry.status === 'fulfilled') {
                updateItem(targetItem.id, {
                  status: 'done',
                  syllabus: resEntry.syllabus,
                  error: null,
                });
              } else {
                updateItem(targetItem.id, {
                  status: 'error',
                  error: resEntry.message || 'Failed to save uploaded syllabus.',
                });
              }
            });
          } else if (!regRes.ok) {
            const fallbackMsg = regData?.message || regData?.error || 'Failed to save uploaded syllabi.';
            uploadedLargeItems.forEach((it) => {
              updateItem(it.id, { status: 'error', error: fallbackMsg });
            });
          }
        } catch (err) {
          const message = err.message || 'Failed to save uploaded syllabi.';
          uploadedLargeItems.forEach((it) => {
            updateItem(it.id, { status: 'error', error: message });
          });
        }
      }
    }
  }

  const results = items.map(
    (it) => summaryById.get(it.id) || { id: it.id, status: 'error', error: 'Unknown error' }
  );
  const uploadedCount = results.filter((r) => r.status === 'done').length;
  const failedCount = results.length - uploadedCount;

  if (uploadedCount > 0) {
    invalidateCacheByPrefix(`${API_URL}/syllabus`);
  }

  return { results, uploadedCount, failedCount };
};

export const deleteSyllabus = async (id) => {
  const response = await fetch(`${API_URL}/syllabus/${id}`, {
    method: 'DELETE',
    headers: await jsonHeaders({ csrf: true, auth: false }),
    credentials: 'include',
  });

  if (!response.ok) {
    notifyIfAdminUnauthorized(response);
    const message = await extractErrorMessage(response, 'Could not delete syllabus. Please try again.');
    throw new Error(message);
  }

  invalidateCacheByPrefix(`${API_URL}/syllabus`);
  return response.json();
};

export const getAdminStorageStats = async ({ refresh = false } = {}) => {
  const query = refresh ? '?refresh=true' : '';
  const response = await fetch(`${API_URL}/admin/storage-stats${query}`, {
    method: 'GET',
    credentials: 'include',
  });

  if (!response.ok) {
    notifyIfAdminUnauthorized(response);
    const message = await extractErrorMessage(response, 'Failed to load storage statistics.');
    throw new Error(message);
  }

  return response.json();
};
