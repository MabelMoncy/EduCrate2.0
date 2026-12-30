import {
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { s3, B2_BUCKET } from '../config/s3.js';
import { createCanvas } from '@napi-rs/canvas';

/**
 * Extracts Page 1 of a PDF buffer and renders a compressed WebP thumbnail (~30-50 KB).
 * Gracefully returns null if rendering fails (e.g., malformed or encrypted PDF).
 *
 * @param {Buffer} pdfBuffer - Raw PDF file buffer
 * @param {number} [maxWidth=400] - Target max width for responsive cards
 * @returns {Promise<Buffer|null>} - WebP image buffer or null
 */
export async function generatePdfThumbnail(pdfBuffer, maxWidth = 400) {
  try {
    // Pre-load the worker in-process so pdfjs-dist does not rely on a dynamic
    // relative ./pdf.worker.mjs import that serverless bundlers (Vercel nft) miss.
    await import('pdfjs-dist/legacy/build/pdf.worker.mjs');
    const pdfjsLib = await import('pdfjs-dist/legacy/build/pdf.mjs');
    const loadingTask = pdfjsLib.getDocument({
      data: new Uint8Array(pdfBuffer),
      useSystemFonts: true,
      disableFontFace: true,
      isEvalSupported: false,
    });

    const pdfDoc = await loadingTask.promise;
    if (pdfDoc.numPages < 1) return null;

    const page = await pdfDoc.getPage(1);
    const unscaledViewport = page.getViewport({ scale: 1.0 });
    if (unscaledViewport.width <= 0 || unscaledViewport.height <= 0) return null;

    const maxHeight = 1200;
    const scale = Math.min(
      maxWidth / unscaledViewport.width,
      maxHeight / unscaledViewport.height,
      1.5
    );
    const viewport = page.getViewport({ scale });

    const canvasWidth = Math.max(1, Math.min(1200, Math.floor(viewport.width)));
    const canvasHeight = Math.max(1, Math.min(1600, Math.floor(viewport.height)));

    const canvas = createCanvas(canvasWidth, canvasHeight);
    const context = canvas.getContext('2d');

    // Fill white background for transparent PDF pages
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, canvasWidth, canvasHeight);

    await page.render({
      canvasContext: context,
      viewport,
    }).promise;

    return canvas.toBuffer('image/webp');
  } catch (err) {
    console.warn('[storageService] Thumbnail generation failed, using fallback:', err.message);
    return null;
  }
}

/**
 * Uploads a PDF and its generated Page-1 WebP thumbnail to Backblaze B2.
 *
 * @param {Buffer} buffer - Raw PDF buffer
 * @param {string} folder - Destination folder (e.g. 'resources', 'pyqs')
 * @param {string} fileId - Unique identifier (e.g. timestamp-random)
 * @returns {Promise<{ storageKey: string, fileUrl: string, thumbnailKey: string|null, thumbnailUrl: string|null }>}
 */
export async function uploadPdfWithThumbnail(buffer, folder, fileId) {
  const sanitizedFolder = folder.split('/').filter(Boolean).join('/');
  const storageKey = `${sanitizedFolder}/${fileId}.pdf`;
  const thumbnailKey = `${sanitizedFolder}/thumbnails/${fileId}.webp`;

  // 1. Upload original PDF
  await s3.send(
    new PutObjectCommand({
      Bucket: B2_BUCKET,
      Key: storageKey,
      Body: buffer,
      ContentType: 'application/pdf',
    })
  );

  // 2. Generate and upload Page-1 thumbnail
  let hasThumbnail = false;
  const thumbnailBuffer = await generatePdfThumbnail(buffer);

  if (thumbnailBuffer) {
    try {
      await s3.send(
        new PutObjectCommand({
          Bucket: B2_BUCKET,
          Key: thumbnailKey,
          Body: thumbnailBuffer,
          ContentType: 'image/webp',
          CacheControl: 'public, max-age=31536000, immutable',
        })
      );
      hasThumbnail = true;
    } catch (thumbErr) {
      console.warn('[storageService] Failed to upload thumbnail to B2:', thumbErr.message);
    }
  }

  const endpoint = process.env.B2_ENDPOINT || 'https://s3.eu-central-003.backblazeb2.com';
  const fileUrl = `${endpoint}/${B2_BUCKET}/${storageKey}`;
  const thumbnailUrl = hasThumbnail ? `/api/storage/thumbnail?key=${encodeURIComponent(thumbnailKey)}` : null;

  return {
    storageKey,
    fileUrl,
    thumbnailKey: hasThumbnail ? thumbnailKey : null,
    thumbnailUrl,
  };
}

/**
 * Generates an authenticated S3 Presigned URL for viewing/downloading a PDF.
 * Enforces a strict 10-minute expiry (600 seconds) to prevent permanent link leakage.
 *
 * @param {string} storageKey - S3 object key
 * @param {number} [expiresIn=600] - Time to live in seconds (default 10 minutes)
 * @returns {Promise<string>} - Presigned HTTPS URL
 */
export async function getSignedDownloadUrl(storageKey, expiresIn = 600, options = {}) {
  const disposition = options?.attachment ? 'attachment' : 'inline';
  const command = new GetObjectCommand({
    Bucket: B2_BUCKET,
    Key: storageKey,
    ResponseContentType: 'application/pdf',
    ResponseContentDisposition: disposition,
  });

  return getSignedUrl(s3, command, { expiresIn });
}

export const MAX_DIRECT_UPLOAD_BYTES = 50 * 1024 * 1024; // 50 MB
const VALID_STORAGE_KEY_REGEX = /^educrate\/[a-zA-Z0-9/_-]+\.pdf$/;

/**
 * Generates a presigned S3 PutObject URL for direct browser-to-Backblaze B2 uploads.
 * Bypasses Vercel's 4.5 MB serverless request body limit for larger PDFs (up to 50 MB).
 */
export async function getPresignedUploadUrl(storageKey, contentType = 'application/pdf', expiresIn = 300) {
  if (!storageKey || !VALID_STORAGE_KEY_REGEX.test(storageKey) || storageKey.includes('..')) {
    throw new Error('Invalid storage key');
  }

  const command = new PutObjectCommand({
    Bucket: B2_BUCKET,
    Key: storageKey,
    ContentType: contentType,
  });

  const uploadUrl = await getSignedUrl(s3, command, { expiresIn });
  const endpoint = process.env.B2_ENDPOINT || 'https://s3.eu-central-003.backblazeb2.com';
  const fileUrl = `${endpoint}/${B2_BUCKET}/${storageKey}`;

  return { uploadUrl, storageKey, fileUrl };
}

/**
 * Verifies a directly-uploaded PDF in Backblaze B2 exists, is within maxBytes,
 * and starts with the %PDF- magic header.
 */
export async function verifyUploadedPdfObject(storageKey, maxBytes = MAX_DIRECT_UPLOAD_BYTES) {
  if (!storageKey || typeof storageKey !== 'string' || !VALID_STORAGE_KEY_REGEX.test(storageKey) || storageKey.includes('..')) {
    const err = new Error('Invalid storage key');
    err.statusCode = 400;
    throw err;
  }

  const head = await s3.send(
    new HeadObjectCommand({
      Bucket: B2_BUCKET,
      Key: storageKey,
    })
  );

  const contentType = String(head.ContentType || '').toLowerCase();
  if (contentType && !contentType.startsWith('application/pdf')) {
    const err = new Error('Uploaded file Content-Type must be application/pdf');
    err.statusCode = 400;
    throw err;
  }

  const contentLength = Number(head.ContentLength || 0);
  if (contentLength <= 0) {
    const err = new Error('Uploaded file is empty');
    err.statusCode = 400;
    throw err;
  }
  if (contentLength > maxBytes) {
    const err = new Error(`File size must not exceed ${Math.round(maxBytes / (1024 * 1024))} MB`);
    err.statusCode = 400;
    throw err;
  }

  const rangeRes = await s3.send(
    new GetObjectCommand({
      Bucket: B2_BUCKET,
      Key: storageKey,
      Range: 'bytes=0-4',
    })
  );

  const chunks = [];
  for await (const chunk of rangeRes.Body) {
    chunks.push(chunk);
  }
  const headerBuf = Buffer.concat(chunks);
  if (headerBuf.length < 5 || headerBuf.subarray(0, 5).toString('ascii') !== '%PDF-') {
    const err = new Error('File content does not match PDF format');
    err.statusCode = 400;
    throw err;
  }

  const endpoint = process.env.B2_ENDPOINT || 'https://s3.eu-central-003.backblazeb2.com';
  const fileUrl = `${endpoint}/${B2_BUCKET}/${storageKey}`;

  return { contentLength, fileUrl };
}

/**
 * Validates that a legacy fallback fileUrl uses HTTPS and points to the configured
 * Backblaze B2 host (or *.backblazeb2.com) before issuing a redirect.
 */
export function isAllowedStorageRedirectUrl(rawUrl) {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) return false;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:') return false;
    const configuredEndpoint = process.env.B2_ENDPOINT || 'https://s3.eu-central-003.backblazeb2.com';
    const configuredHost = new URL(configuredEndpoint).hostname.toLowerCase();
    const host = parsed.hostname.toLowerCase();
    return host === configuredHost || host.endsWith('.backblazeb2.com');
  } catch {
    return false;
  }
}

/**
 * Fetches file object from B2 for streaming to client.
 *
 * @param {string} storageKey - S3 object key
 * @returns {Promise<{ stream: any, contentType: string, contentLength: number }>}
 */
export async function getFileObject(storageKey) {
  const command = new GetObjectCommand({
    Bucket: B2_BUCKET,
    Key: storageKey,
  });

  const response = await s3.send(command);
  return {
    stream: response.Body,
    contentType: response.ContentType || 'application/pdf',
    contentLength: response.ContentLength,
  };
}

/**
 * Downloads a B2 object into a Buffer (used for malware scan / PDF inspection on direct uploads).
 */
export async function getFileBuffer(storageKey) {
  const { stream } = await getFileObject(storageKey);
  const chunks = [];
  for await (const chunk of stream) {
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

/**
 * Fetches thumbnail object from B2 for streaming to client with caching headers.
 *
 * @param {string} thumbnailKey - S3 thumbnail object key
 * @returns {Promise<{ stream: any, contentType: string }>}
 */
export async function getThumbnailObject(thumbnailKey) {
  const command = new GetObjectCommand({
    Bucket: B2_BUCKET,
    Key: thumbnailKey,
  });

  const response = await s3.send(command);
  return {
    stream: response.Body,
    contentType: response.ContentType || 'image/webp',
  };
}

/**
 * Deletes an asset (and its associated thumbnail if present) from Backblaze B2.
 *
 * @param {string} storageKey - S3 object key
 * @param {string} [thumbnailKey] - Optional S3 thumbnail key
 * @returns {Promise<void>}
 */
export async function deleteStorageAsset(storageKey, thumbnailKey) {
  if (storageKey) {
    try {
      await s3.send(
        new DeleteObjectCommand({
          Bucket: B2_BUCKET,
          Key: storageKey,
        })
      );
    } catch (err) {
      console.error('[storageService] Failed to delete object from B2:', err.message);
    }
  }

  if (thumbnailKey) {
    try {
      await s3.send(
        new DeleteObjectCommand({
          Bucket: B2_BUCKET,
          Key: thumbnailKey,
        })
      );
    } catch (err) {
      console.error('[storageService] Failed to delete thumbnail from B2:', err.message);
    }
  }
}

/**
 * Lists all objects in the Backblaze B2 bucket to compute exact storage usage.
 *
 * @returns {Promise<{
 *   totalBytes: number,
 *   totalObjects: number,
 *   pdfCount: number,
 *   pdfBytes: number,
 *   thumbnailCount: number,
 *   thumbnailBytes: number,
 *   otherCount: number,
 *   otherBytes: number,
 * }>}
 */
export async function getBucketStorageStats() {
  let continuationToken;
  let totalBytes = 0;
  let totalObjects = 0;
  let pdfCount = 0;
  let pdfBytes = 0;
  let thumbnailCount = 0;
  let thumbnailBytes = 0;
  let otherCount = 0;
  let otherBytes = 0;

  do {
    const response = await s3.send(
      new ListObjectsV2Command({
        Bucket: B2_BUCKET,
        ContinuationToken: continuationToken,
      })
    );

    const contents = response.Contents || [];
    for (const obj of contents) {
      const size = Number(obj.Size) || 0;
      const key = obj.Key || '';
      totalBytes += size;
      totalObjects += 1;

      if (key.endsWith('.pdf')) {
        pdfCount += 1;
        pdfBytes += size;
      } else if (key.endsWith('.webp')) {
        thumbnailCount += 1;
        thumbnailBytes += size;
      } else {
        otherCount += 1;
        otherBytes += size;
      }
    }

    continuationToken = response.IsTruncated ? response.NextContinuationToken : undefined;
  } while (continuationToken);

  return {
    totalBytes,
    totalObjects,
    pdfCount,
    pdfBytes,
    thumbnailCount,
    thumbnailBytes,
    otherCount,
    otherBytes,
  };
}

