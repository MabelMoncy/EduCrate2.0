import { watermarkPdfFile } from './pdfWatermark';

const API_URL = import.meta.env.VITE_API_URL || '/api';

/**
 * Resolves a server-returned `/api/...` asset URL against `VITE_API_URL`
 * so thumbnails and other assets work both with Vite's dev proxy and when
 * `VITE_API_URL` points to a separate backend origin.
 */
export const resolveApiAssetUrl = (assetPath) => {
  if (!assetPath || typeof assetPath !== 'string') return '';
  if (/^https?:\/\//i.test(assetPath)) return assetPath;
  if (assetPath.startsWith('/api/') && /^https?:\/\//i.test(API_URL)) {
    const base = API_URL.replace(/\/api\/?$/, '');
    return `${base}${assetPath}`;
  }
  return assetPath;
};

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
    throw new Error('Upload failed. Please try again.');
  }

  return response.json();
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
