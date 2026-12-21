import { watermarkPdfFile } from './pdfWatermark';
import { MAX_BULK_NOTES_FILES, runWithConcurrency } from './bulkNotesUtils';

export { MAX_BULK_NOTES_FILES };

const API_URL = import.meta.env.VITE_API_URL || '/api';

let authTokenProvider = null;

export const setAuthTokenProvider = (provider) => {
  authTokenProvider = provider;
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

export const getResources = async (params = {}) => {
  const queryParams = new URLSearchParams(params).toString();
  const url = `${API_URL}/resources${queryParams ? `?${queryParams}` : ''}`;

  const response = await fetch(url, {
    method: 'GET',
    headers: await jsonHeaders(),
    credentials: 'include',
  });

  if (!response.ok) {
    throw new Error('Unable to load resources. Please try again.');
  }

  const data = await response.json();
  if (data && Array.isArray(data.resources)) {
    return data.resources;
  }
  return Array.isArray(data) ? data : [];
};

export const getResourcesPaginated = async (params = {}) => {
  const queryParams = new URLSearchParams({ page: 1, ...params }).toString();
  const url = `${API_URL}/resources?${queryParams}`;

  const response = await fetch(url, {
    method: 'GET',
    headers: await jsonHeaders(),
    credentials: 'include',
  });

  if (!response.ok) {
    throw new Error('Unable to load resources. Please try again.');
  }

  const data = await response.json();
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

const DIRECT_UPLOAD_THRESHOLD_BYTES = 3.5 * 1024 * 1024;
const MAX_UPLOAD_SIZE_BYTES = (Number(import.meta.env.VITE_MAX_UPLOAD_MB) || 30) * 1024 * 1024;
const BULK_UPLOAD_CONCURRENCY = 2;

const directUploadToB2 = async (file, meta) => {
  const presignRes = await fetch(`${API_URL}/storage/presign-upload`, {
    method: 'POST',
    headers: await jsonHeaders({ csrf: true, auth: true }),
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

  const { uploadUrl, storageKey } = await presignRes.json();

  const putRes = await fetch(uploadUrl, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/pdf' },
    body: file,
  });

  if (!putRes.ok) {
    throw new Error('Direct file upload to storage failed. Please try again.');
  }

  return storageKey;
};

export const uploadResource = async (formData) => {
  const rawFile = formData.get('file');
  const file = rawFile ? await watermarkPdfFile(rawFile) : null;
  if (file) {
    formData.set('file', file);
  }

  if (file && file.size > DIRECT_UPLOAD_THRESHOLD_BYTES) {
    const storageKey = await directUploadToB2(file, {
      kind: 'resource',
      semester: formData.get('semester'),
      subject: formData.get('subject'),
      type: formData.get('type') || 'notes',
    });

    const response = await fetch(`${API_URL}/resources/direct`, {
      method: 'POST',
      headers: await jsonHeaders({ csrf: true, auth: true }),
      credentials: 'include',
      body: JSON.stringify({
        title: formData.get('title'),
        description: formData.get('description'),
        semester: formData.get('semester'),
        subject: formData.get('subject'),
        type: formData.get('type') || 'notes',
        storageKey,
      }),
    });

    if (!response.ok) {
      const detail = await readErrorDetail(response, 'Failed to upload resource');
      throw new Error(detail || 'Upload failed. Please try again.');
    }

    return response.json();
  }

  const response = await fetch(`${API_URL}/resources`, {
    method: 'POST',
    // Do NOT set Content-Type — let browser set multipart/form-data with boundary
    headers: {
      'X-CSRF-Token': getCsrfToken(),
      ...(await authHeaders()),
    },
    credentials: 'include',
    body: formData,
  });

  if (!response.ok) {
    const message = await extractErrorMessage(response, 'Upload failed. Please try again.');
    throw new Error(message);
  }

  return response.json();
};

/**
 * Uploads a batch of 1–5 PDF study notes for a single semester and subject.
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
export const uploadNotesBatch = async ({ semester, subject, items, onItemStatus }) => {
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
            ...(await authHeaders()),
          },
          credentials: 'include',
          body: formData,
        });

        if (!response.ok) {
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
      const presignRes = await fetch(`${API_URL}/storage/presign-upload-batch`, {
        method: 'POST',
        headers: await jsonHeaders({ csrf: true, auth: true }),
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
        const { uploadUrl, storageKey } = presignedUploads[idx];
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
          uploadedLargeItems.push({ ...item, storageKey });
        } catch (err) {
          updateItem(item.id, {
            status: 'error',
            error: err.message || 'Direct file upload to storage failed.',
          });
        }
      });

      if (uploadedLargeItems.length > 0) {
        try {
          const regRes = await fetch(`${API_URL}/resources/direct-batch`, {
            method: 'POST',
            headers: await jsonHeaders({ csrf: true, auth: true }),
            credentials: 'include',
            body: JSON.stringify({
              semester,
              subject,
              type: 'notes',
              items: uploadedLargeItems.map((it) => ({
                title: it.title.trim(),
                description: (it.description || '').trim(),
                storageKey: it.storageKey,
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
            uploadedLargeItems.forEach((it) => {
              updateItem(it.id, { status: 'error', error: fallbackMsg });
            });
          }
        } catch (err) {
          const message = err.message || 'Failed to save uploaded notes.';
          uploadedLargeItems.forEach((it) => {
            updateItem(it.id, { status: 'error', error: message });
          });
        }
      }
    }
  }

  const results = items.map((it) => summaryById.get(it.id) || { id: it.id, status: 'error', error: 'Unknown error' });
  const uploadedCount = results.filter((r) => r.status === 'done').length;
  const failedCount = results.length - uploadedCount;

  return { results, uploadedCount, failedCount };
};

export const deleteResource = async (id) => {
  const response = await fetch(`${API_URL}/resources/${id}`, {
    method: 'DELETE',
    headers: await jsonHeaders({ csrf: true, auth: false }),
    credentials: 'include',
  });

  if (!response.ok) {
    throw new Error('Could not delete resource. Please try again.');
  }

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
    throw new Error('Could not update resource. Please try again.');
  }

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

export const fetchPDFBlob = async (id, isPYQ = false) => {
  const endpoint = isPYQ ? `${API_URL}/pyq/${id}/stream` : `${API_URL}/resources/${id}/stream`;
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

export const getPYQs = async (params = {}) => {
  const queryParams = new URLSearchParams(params).toString();
  const url = `${API_URL}/pyq${queryParams ? `?${queryParams}` : ''}`;

  const response = await fetch(url, {
    method: 'GET',
    headers: await jsonHeaders(),
    credentials: 'include',
  });

  if (!response.ok) {
    throw new Error('Unable to load question papers. Please try again.');
  }

  return response.json();
};

export const getPendingPYQs = async () => {
  const response = await fetch(`${API_URL}/pyq/pending`, {
    method: 'GET',
    headers: await jsonHeaders({ auth: false }),
    credentials: 'include',
  });

  if (!response.ok) {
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
    throw new Error('Could not approve PYQ. Please try again.');
  }

  return response.json();
};

export const rejectPYQ = async (id) => {
  const response = await fetch(`${API_URL}/pyq/${id}/reject`, {
    method: 'PATCH',
    headers: await jsonHeaders({ csrf: true, auth: false }),
    credentials: 'include',
  });

  if (!response.ok) {
    throw new Error('Could not reject PYQ. Please try again.');
  }

  return response.json();
};

export const deletePYQ = async (id) => {
  const response = await fetch(`${API_URL}/pyq/${id}`, {
    method: 'DELETE',
    headers: await jsonHeaders({ csrf: true, auth: false }),
    credentials: 'include',
  });

  if (!response.ok) {
    throw new Error('Could not delete PYQ. Please try again.');
  }

  return response.json();
};

export const uploadPYQ = async (formData, { adminUpload = false } = {}) => {
  const rawFile = formData.get('file');
  const file = rawFile ? await watermarkPdfFile(rawFile) : null;
  if (file) {
    formData.set('file', file);
  }

  if (file && file.size > DIRECT_UPLOAD_THRESHOLD_BYTES) {
    const storageKey = await directUploadToB2(file, {
      kind: 'pyq',
      semester: formData.get('semester'),
      subject: formData.get('subject'),
      year: formData.get('year'),
    });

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
        storageKey,
      }),
    });

    if (!response.ok) {
      const detail = await readErrorDetail(response, 'Failed to upload PYQ');
      throw new Error(detail || 'Upload failed. Please try again.');
    }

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

  return response.json();
};
