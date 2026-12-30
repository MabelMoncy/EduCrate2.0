import crypto from 'node:crypto';
import { pipeline } from 'node:stream';
import Syllabus from '../models/Syllabus.js';
import AuditLog from '../models/AuditLog.js';
import { validatePdfMagicBytes, MAX_UPLOAD_BYTES } from '../middlewares/uploadMiddleware.js';
import { VALID_SEMESTERS } from '../lib/semesterData.js';
import { scanBuffer } from '../lib/virusScanner.js';
import {
  uploadPdfWithThumbnail,
  getSignedDownloadUrl,
  getFileObject,
  getFileBuffer,
  deleteStorageAsset,
  getPresignedUploadUrl,
  verifyUploadedPdfObject,
  isAllowedStorageRedirectUrl,
  MAX_DIRECT_UPLOAD_BYTES,
} from '../lib/storageService.js';
import {
  getUploadActorId,
  signUploadToken,
  verifyUploadToken,
  toSafeClientDocument,
  SAFE_FIELDS_OMISSION,
} from '../lib/uploadToken.js';
import { clearCache } from '../lib/cache.js';
import { stripHtml } from '../lib/sanitizer.js';

export const MAX_BULK_SYLLABUS_COUNT = 10;

const sanitise = (str) => str.replace(/[^a-zA-Z0-9\-_]/g, '_');

const makeBadRequestError = (message) => {
  const err = new Error(message);
  err.statusCode = 400;
  return err;
};

const resolveValidatedSemester = (semester) => {
  const matchedSemester =
    typeof semester === 'string'
      ? VALID_SEMESTERS.find((s) => s === semester.trim().toUpperCase())
      : undefined;

  if (!matchedSemester) {
    throw makeBadRequestError(`Invalid semester. Must be one of: ${VALID_SEMESTERS.join(', ')}`);
  }

  return matchedSemester;
};

const validateSyllabusMetadata = ({ semester, title, description }) => {
  const matchedSemester = resolveValidatedSemester(semester);

  const defaultTitle = `SEM ${matchedSemester.replace('S', '')} Syllabus`;
  const rawTitle = typeof title === 'string' && title.trim() ? title.trim() : defaultTitle;
  const cleanTitle = stripHtml(rawTitle).substring(0, 200).trim();
  if (!cleanTitle) {
    throw makeBadRequestError('Title is required');
  }

  const cleanDescription =
    typeof description === 'string' && description.trim()
      ? stripHtml(description.trim()).substring(0, 1000)
      : '';

  return {
    semester: matchedSemester,
    cleanTitle,
    cleanDescription,
  };
};

const assertValidSyllabusStorageKey = (storageKey, semester) => {
  const expectedPrefix = `educrate/syllabus/${semester}/`;
  const isValid =
    typeof storageKey === 'string' &&
    !storageKey.includes('..') &&
    storageKey.startsWith(expectedPrefix) &&
    storageKey.endsWith('.pdf');

  if (!isValid) {
    throw makeBadRequestError('Invalid storage key for selected semester');
  }
};

// ── @desc    List active syllabi (optionally filtered by semester) ───────────
// ── @route   GET /api/syllabus                                              ────
// ── @access  Public metadata                                                ────
const listSyllabi = async (req, res, next) => {
  try {
    const query = { isDeleted: false };

    if (typeof req.query.semester === 'string' && req.query.semester.trim()) {
      query.semester = resolveValidatedSemester(req.query.semester);
    }

    const syllabi = await Syllabus.find(query)
      .select(SAFE_FIELDS_OMISSION)
      .sort({ semester: 1, title: 1, createdAt: 1 })
      .lean();

    res.json(syllabi);
  } catch (error) {
    if (error.statusCode && (!res.statusCode || res.statusCode === 200)) {
      res.status(error.statusCode);
    }
    next(error);
  }
};

// ── @desc    Get a signed Backblaze B2 URL for a syllabus PDF ────────────────
// ── @route   GET /api/syllabus/:id/file-url                                 ────
// ── @access  Authenticated admin or Firebase user                           ────
const getSyllabusFileUrl = async (req, res, next) => {
  try {
    const syllabus = await Syllabus.findById(req.params.id);

    if (!syllabus || syllabus.isDeleted) {
      res.status(404);
      throw new Error('Syllabus not found');
    }

    if (!syllabus.storageKey && !syllabus.fileUrl) {
      res.status(400);
      throw new Error('Missing file reference');
    }

    const attachment = req.query.attachment === 'true';
    const expiresAt = Math.floor(Date.now() / 1000) + 10 * 60;

    const url = syllabus.storageKey
      ? await getSignedDownloadUrl(syllabus.storageKey, 10 * 60, { attachment })
      : syllabus.fileUrl;

    res.json({ url, expiresAt });
  } catch (error) {
    next(error);
  }
};

// ── @desc    Stream a syllabus PDF file directly ─────────────────────────────
// ── @route   GET /api/syllabus/:id/stream                                   ────
// ── @access  Authenticated admin or Firebase user                           ────
const streamSyllabusFile = async (req, res, next) => {
  try {
    const syllabus = await Syllabus.findById(req.params.id);

    if (!syllabus || syllabus.isDeleted) {
      res.status(404);
      throw new Error('Syllabus not found');
    }

    if (!syllabus.storageKey) {
      if (syllabus.fileUrl && isAllowedStorageRedirectUrl(syllabus.fileUrl)) {
        return res.redirect(syllabus.fileUrl);
      }
      res.status(400);
      throw new Error('Missing file reference');
    }

    const { stream, contentLength } = await getFileObject(syllabus.storageKey);

    if (res.destroyed || res.writableEnded) {
      if (typeof stream?.destroy === 'function') stream.destroy();
      return;
    }

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', 'inline');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "sandbox; default-src 'none'");
    if (contentLength) res.setHeader('Content-Length', contentLength);

    pipeline(stream, res, (err) => {
      if (err) {
        if (!res.headersSent) {
          next(err);
        } else {
          res.destroy();
        }
      }
    });
  } catch (error) {
    next(error);
  }
};

// ── @desc    Upload a syllabus PDF into a semester folder (multipart) ────────
// ── @route   POST /api/syllabus                                             ────
// ── @access  Admin only                                                     ────
const uploadSyllabus = async (req, res, next) => {
  try {
    const file = req.file;
    if (!file) {
      res.status(400);
      throw new Error('Please upload a PDF file');
    }

    const { semester, cleanTitle, cleanDescription } = validateSyllabusMetadata({
      semester: req.body?.semester,
      title: req.body?.title,
      description: req.body?.description,
    });

    if (file.mimetype !== 'application/pdf') {
      res.status(400);
      throw new Error('Only PDF files are allowed');
    }

    if (!validatePdfMagicBytes(file.buffer)) {
      res.status(400);
      throw new Error('File content does not match PDF format');
    }

    try {
      await scanBuffer(file.buffer);
    } catch (scanErr) {
      res.status(400);
      throw new Error(scanErr.message);
    }

    if (file.size > MAX_UPLOAD_BYTES) {
      res.status(400);
      throw new Error(`File size must not exceed ${Math.round(MAX_UPLOAD_BYTES / (1024 * 1024))} MB`);
    }

    const safeName = sanitise(file.originalname.replace(/\.pdf$/i, '')).substring(0, 100) || 'syllabus';
    const folder = `educrate/syllabus/${semester}`;
    const publicId = `${Date.now()}_${safeName}`;

    let b2;
    try {
      b2 = await uploadPdfWithThumbnail(file.buffer, folder, publicId);
    } catch (b2Err) {
      console.error('[Backblaze B2] Syllabus upload error:', b2Err.message);
      res.status(500);
      throw new Error('File upload to storage failed. Please try again.');
    }

    const syllabus = await Syllabus.create({
      semester,
      title: cleanTitle,
      description: cleanDescription,
      fileUrl: b2.fileUrl,
      storageKey: b2.storageKey,
      thumbnailKey: b2.thumbnailKey,
      thumbnailUrl: b2.thumbnailUrl,
      fileSize: `${(file.size / (1024 * 1024)).toFixed(2)} MB`,
      uploadedBy: 'admin',
    });

    await AuditLog.create({
      action: 'CREATE',
      resourceId: syllabus._id,
      resourceTitle: syllabus.title,
      performedBy: req.user._id,
    });

    clearCache('/syllabus');
    res.status(201).json(toSafeClientDocument(syllabus));
  } catch (error) {
    if (error.statusCode && (!res.statusCode || res.statusCode === 200)) {
      res.status(error.statusCode);
    }
    next(error);
  }
};

// ── @desc    Generate presigned B2 upload URL for syllabus PDF (up to 50 MB) ─
// ── @route   POST /api/syllabus/presign-upload                              ────
// ── @access  Admin only                                                     ────
const createSyllabusPresignedUpload = async (req, res, next) => {
  try {
    const { semester, fileName, fileSize, contentType } = req.body || {};

    if (contentType !== 'application/pdf') {
      res.status(400);
      throw new Error('Only PDF files are allowed');
    }

    const sizeNum = Number(fileSize);
    if (!Number.isFinite(sizeNum) || sizeNum <= 0 || sizeNum > MAX_DIRECT_UPLOAD_BYTES) {
      res.status(400);
      throw new Error('File size must be between 1 byte and 50 MB');
    }

    const matchedSemester = resolveValidatedSemester(semester);

    if (!fileName || typeof fileName !== 'string' || !fileName.trim()) {
      res.status(400);
      throw new Error('File name is required');
    }

    const safeName = sanitise(fileName.trim().replace(/\.pdf$/i, '')).substring(0, 100) || 'syllabus';
    const storageKey = `educrate/syllabus/${matchedSemester}/${Date.now()}_${safeName}.pdf`;
    const presigned = await getPresignedUploadUrl(storageKey, 'application/pdf', 300);
    const actorId = getUploadActorId(req);
    const uploadToken = signUploadToken({ storageKey, actorId });

    res.json({ ...presigned, uploadToken });
  } catch (error) {
    if (error.statusCode && (!res.statusCode || res.statusCode === 200)) {
      res.status(error.statusCode);
    }
    next(error);
  }
};

// ── @desc    Generate presigned B2 upload URLs for bulk syllabus (1–10 PDFs) ─
// ── @route   POST /api/syllabus/presign-upload-batch                        ────
// ── @access  Admin only                                                     ────
const createSyllabusPresignedUploadBatch = async (req, res, next) => {
  try {
    const { semester, files } = req.body || {};
    const matchedSemester = resolveValidatedSemester(semester);

    if (!Array.isArray(files) || files.length < 1 || files.length > MAX_BULK_SYLLABUS_COUNT) {
      throw makeBadRequestError(
        `You can bulk upload between 1 and ${MAX_BULK_SYLLABUS_COUNT} syllabus PDFs at a time`
      );
    }

    const timestamp = Date.now();
    const batchNonce = crypto.randomBytes(6).toString('hex');
    const storageKeys = [];

    for (let idx = 0; idx < files.length; idx += 1) {
      const entry = files[idx];
      if (!entry || typeof entry !== 'object') {
        throw makeBadRequestError(`Invalid file metadata at position ${idx + 1}`);
      }
      const { fileName, fileSize, contentType } = entry;

      if (contentType !== 'application/pdf') {
        throw makeBadRequestError('Only PDF files are allowed');
      }

      const sizeNum = Number(fileSize);
      if (!Number.isFinite(sizeNum) || sizeNum <= 0 || sizeNum > MAX_DIRECT_UPLOAD_BYTES) {
        throw makeBadRequestError('File size must be between 1 byte and 50 MB');
      }

      if (!fileName || typeof fileName !== 'string' || !fileName.trim()) {
        throw makeBadRequestError('File name is required');
      }

      const safeName = sanitise(fileName.trim().replace(/\.pdf$/i, '')).substring(0, 100) || 'syllabus';
      storageKeys.push(
        `educrate/syllabus/${matchedSemester}/${timestamp}_${batchNonce}_${idx}_${safeName}.pdf`
      );
    }

    const actorId = getUploadActorId(req);
    const uploads = await Promise.all(
      storageKeys.map(async (key) => {
        const presigned = await getPresignedUploadUrl(key, 'application/pdf', 300);
        return {
          ...presigned,
          uploadToken: signUploadToken({ storageKey: key, actorId }),
        };
      })
    );

    res.json({ uploads });
  } catch (error) {
    if (error.statusCode && (!res.statusCode || res.statusCode === 200)) {
      res.status(error.statusCode);
    }
    next(error);
  }
};

const saveDirectSyllabusItem = async ({ item, semester, actorId, adminUserId }) => {
  verifyUploadToken(item.uploadToken, { storageKey: item.storageKey, actorId });
  item.tokenVerified = true;

  const existing = await Syllabus.exists({ storageKey: { $eq: String(item.storageKey) } });
  if (existing) {
    const err = new Error('This file has already been registered');
    err.statusCode = 409;
    err.preserveStorage = true;
    throw err;
  }

  const meta = validateSyllabusMetadata({
    semester,
    title: item.title,
    description: item.description,
  });

  const verified = await verifyUploadedPdfObject(item.storageKey, MAX_DIRECT_UPLOAD_BYTES);

  if (process.env.NODE_CLAMSCAN_ENABLED === 'true') {
    const buffer = await getFileBuffer(item.storageKey);
    await scanBuffer(buffer);
  }

  const syllabus = await Syllabus.create({
    semester: meta.semester,
    title: meta.cleanTitle,
    description: meta.cleanDescription,
    fileUrl: verified.fileUrl,
    storageKey: item.storageKey,
    thumbnailKey: null,
    thumbnailUrl: null,
    fileSize: `${(verified.contentLength / (1024 * 1024)).toFixed(2)} MB`,
    uploadedBy: 'admin',
  });

  await AuditLog.create({
    action: 'CREATE',
    resourceId: syllabus._id,
    resourceTitle: syllabus.title,
    performedBy: adminUserId,
  });

  return syllabus;
};

// ── @desc    Register a direct-to-B2 uploaded syllabus PDF (up to 50 MB) ─────
// ── @route   POST /api/syllabus/direct                                      ────
// ── @access  Admin only                                                     ────
const registerDirectSyllabus = async (req, res, next) => {
  try {
    const { semester, title, description, storageKey, uploadToken } = req.body || {};
    const matchedSemester = resolveValidatedSemester(semester);
    assertValidSyllabusStorageKey(storageKey, matchedSemester);

    const item = { title, description, storageKey, uploadToken, tokenVerified: false };
    try {
      const syllabus = await saveDirectSyllabusItem({
        item,
        semester: matchedSemester,
        actorId: getUploadActorId(req),
        adminUserId: req.user._id,
      });
      clearCache('/syllabus');
      res.status(201).json(toSafeClientDocument(syllabus));
    } catch (saveErr) {
      if (
        item.tokenVerified &&
        !saveErr.preserveStorage &&
        saveErr.statusCode !== 409 &&
        process.env.NODE_CLAMSCAN_ENABLED === 'true' &&
        !(await Syllabus.exists({ storageKey: { $eq: String(storageKey) } }))
      ) {
        await deleteStorageAsset(storageKey, null);
      }
      throw saveErr;
    }
  } catch (error) {
    if (error.statusCode && (!res.statusCode || res.statusCode === 200)) {
      res.status(error.statusCode);
    }
    next(error);
  }
};

// ── @desc    Register a bulk batch of direct-to-B2 syllabus PDFs (1–10) ────
// ── @route   POST /api/syllabus/direct-batch                                ────
// ── @access  Admin only                                                     ────
const registerDirectSyllabusBatch = async (req, res, next) => {
  try {
    const { semester, items } = req.body || {};
    const matchedSemester = resolveValidatedSemester(semester);

    if (!Array.isArray(items) || items.length < 1 || items.length > MAX_BULK_SYLLABUS_COUNT) {
      throw makeBadRequestError(
        `You can bulk upload between 1 and ${MAX_BULK_SYLLABUS_COUNT} syllabus PDFs at a time`
      );
    }

    const seenKeys = new Set();
    const normalizedItems = [];

    for (let idx = 0; idx < items.length; idx += 1) {
      const entry = items[idx];
      if (!entry || typeof entry !== 'object') {
        throw makeBadRequestError(`Invalid syllabus item at position ${idx + 1}`);
      }
      assertValidSyllabusStorageKey(entry.storageKey, matchedSemester);
      if (seenKeys.has(entry.storageKey)) {
        throw makeBadRequestError('Duplicate storage keys are not allowed in a batch');
      }
      seenKeys.add(entry.storageKey);
      normalizedItems.push({
        title: entry.title,
        description: entry.description,
        storageKey: entry.storageKey,
        uploadToken: entry.uploadToken,
        tokenVerified: false,
      });
    }

    const actorId = getUploadActorId(req);
    const syllabi = [];
    const results = [];

    for (let idx = 0; idx < normalizedItems.length; idx += 1) {
      const item = normalizedItems[idx];
      try {
        const syllabus = await saveDirectSyllabusItem({
          item,
          semester: matchedSemester,
          actorId,
          adminUserId: req.user._id,
        });
        const safeSyllabus = toSafeClientDocument(syllabus);
        syllabi.push(safeSyllabus);
        results.push({ index: idx, status: 'fulfilled', syllabus: safeSyllabus });
      } catch (itemErr) {
        if (
          item.tokenVerified &&
          !itemErr.preserveStorage &&
          itemErr.statusCode !== 409 &&
          !(await Syllabus.exists({ storageKey: { $eq: String(item.storageKey) } }))
        ) {
          await deleteStorageAsset(item.storageKey, null);
        }
        results.push({
          index: idx,
          status: 'rejected',
          message: itemErr.message || 'Failed to register uploaded syllabus',
        });
      }
    }

    if (syllabi.length > 0) {
      clearCache('/syllabus');
    }

    const failedCount = results.length - syllabi.length;
    if (syllabi.length === 0) {
      return res.status(400).json({
        message: results[0]?.message || 'Bulk syllabus upload failed',
        syllabi: [],
        results,
        uploadedCount: 0,
        failedCount,
      });
    }

    return res.status(failedCount > 0 ? 207 : 201).json({
      syllabi,
      results,
      uploadedCount: syllabi.length,
      failedCount,
    });
  } catch (error) {
    if (error.statusCode && (!res.statusCode || res.statusCode === 200)) {
      res.status(error.statusCode);
    }
    next(error);
  }
};

// ── @desc    Soft-delete a syllabus ──────────────────────────────────────────
// ── @route   DELETE /api/syllabus/:id                                       ────
// ── @access  Admin only                                                     ────
const deleteSyllabus = async (req, res, next) => {
  try {
    const syllabus = await Syllabus.findById(req.params.id);

    if (!syllabus || syllabus.isDeleted) {
      res.status(404);
      throw new Error('Syllabus not found');
    }

    await AuditLog.create({
      action: 'DELETE',
      resourceId: syllabus._id,
      resourceTitle: syllabus.title,
      performedBy: req.user._id,
    });

    syllabus.isDeleted = true;
    await syllabus.save();

    clearCache('/syllabus');
    res.json({ message: 'Syllabus moved to trash successfully' });
  } catch (error) {
    next(error);
  }
};

export {
  listSyllabi,
  getSyllabusFileUrl,
  streamSyllabusFile,
  uploadSyllabus,
  createSyllabusPresignedUpload,
  createSyllabusPresignedUploadBatch,
  registerDirectSyllabus,
  registerDirectSyllabusBatch,
  deleteSyllabus,
};
