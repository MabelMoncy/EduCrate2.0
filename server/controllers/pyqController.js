import { pipeline } from 'node:stream';
import mongoose from 'mongoose';
import PYQ from '../models/PYQ.js';
import Student from '../models/Student.js';
import Notification from '../models/Notification.js';
import AuditLog from '../models/AuditLog.js';
import { validatePdfMagicBytes, MAX_UPLOAD_BYTES } from '../middlewares/uploadMiddleware.js';
import { SEMESTER_SUBJECTS, VALID_SEMESTERS } from '../lib/semesterData.js';
import { scanBuffer } from '../lib/virusScanner.js';
import {
  uploadPdfWithThumbnail,
  getSignedDownloadUrl,
  getFileObject,
  getFileBuffer,
  deleteStorageAsset,
  verifyUploadedPdfObject,
  isAllowedStorageRedirectUrl,
  MAX_DIRECT_UPLOAD_BYTES,
} from '../lib/storageService.js';
import {
  getUploadActorId,
  verifyUploadToken,
  toSafeClientDocument,
  SAFE_FIELDS_OMISSION,
} from '../lib/uploadToken.js';
import { clearCache } from '../lib/cache.js';
import { stripHtml } from '../lib/sanitizer.js';

const sanitise = (str) => str.replace(/[^a-zA-Z0-9\-_]/g, '_');
const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const SEARCH_MAX_LENGTH = 200;

export const MAX_BULK_PYQ_COUNT = 5;
const MIN_PYQ_YEAR = 2000;
const MAX_PYQ_YEAR = 2100;
const MAX_BOOKMARKS_PER_USER = 500;

const makeBadRequestError = (message) => {
  const err = new Error(message);
  err.statusCode = 400;
  return err;
};

const parseValidatedPyqYear = (rawYear) => {
  const str = String(rawYear ?? '').trim();
  const parsed = /^\d+$/.test(str) ? Number.parseInt(str, 10) : NaN;
  if (!Number.isInteger(parsed) || parsed < MIN_PYQ_YEAR || parsed > MAX_PYQ_YEAR) {
    throw makeBadRequestError(`Valid year is required (${MIN_PYQ_YEAR}–${MAX_PYQ_YEAR})`);
  }
  return parsed;
};

const resolveValidatedPyqTarget = (semester, subject) => {
  const matchedSemester =
    typeof semester === 'string'
      ? VALID_SEMESTERS.find((s) => s === semester)
      : undefined;

  if (!matchedSemester) {
    throw makeBadRequestError(`Invalid semester. Must be one of: ${VALID_SEMESTERS.join(', ')}`);
  }

  if (!subject || typeof subject !== 'string' || !subject.trim()) {
    throw makeBadRequestError('Subject is required');
  }

  const configuredSubjects = SEMESTER_SUBJECTS[matchedSemester];
  if (Array.isArray(configuredSubjects) && configuredSubjects.length > 0) {
    const matchedSubject = configuredSubjects.find((s) => s === subject);
    if (!matchedSubject) {
      throw makeBadRequestError(
        `Invalid subject for ${matchedSemester}. Must be one of the predefined subjects.`
      );
    }
    return { matchedSemester, matchedSubject };
  }

  return { matchedSemester, matchedSubject: subject.trim() };
};



const softDeleteReplacedRejectedPYQ = async (replacesId, ownerUid) => {
  if (!replacesId || !ownerUid || ownerUid === 'admin') return;
  if (typeof replacesId !== 'string' || !mongoose.isValidObjectId(replacesId)) return;
  try {
    await PYQ.updateOne(
      { _id: replacesId, uploadedBy: ownerUid, status: 'rejected', isDeleted: false },
      { $set: { isDeleted: true } }
    );
  } catch {
    // Non-fatal: new submission is already saved
  }
};

// @desc    Upload a new PYQ (Admin or Student)
// @route   POST /api/pyq
// @access  Admin or Student
export const uploadPYQ = async (req, res, next) => {
  try {
    const { title, description, semester, subject, year, replacesId } = req.body || {};
    const file = req.file;

    if (!file) {
      res.status(400);
      throw new Error('Please upload a PDF file');
    }
    if (
      !title ||
      typeof title !== 'string' ||
      !title.trim() ||
      !subject ||
      typeof subject !== 'string' ||
      !subject.trim() ||
      !semester ||
      !year
    ) {
      res.status(400);
      throw new Error('Title, semester, subject, and year are required');
    }
    const parsedYear = parseValidatedPyqYear(year);
    const { matchedSemester, matchedSubject } = resolveValidatedPyqTarget(semester, subject);
    const cleanTitle = stripHtml(title.trim()).substring(0, 200);
    const cleanDescription = typeof description === 'string' && description.trim()
      ? stripHtml(description.trim()).substring(0, 1000)
      : '';

    if (!cleanTitle.trim()) {
      res.status(400);
      throw new Error('Title is required');
    }

    if (file.mimetype !== 'application/pdf' || !validatePdfMagicBytes(file.buffer)) {
      res.status(400);
      throw new Error('Only valid PDF files are allowed');
    }

    if (file.size > MAX_UPLOAD_BYTES) {
      res.status(400);
      throw new Error(`File size must not exceed ${Math.round(MAX_UPLOAD_BYTES / (1024 * 1024))} MB`);
    }

    // Malware scan — same ClamAV check that uploadResource performs
    try {
      await scanBuffer(file.buffer);
    } catch (scanErr) {
      res.status(400);
      throw new Error(scanErr.message);
    }

    const safeSubject = sanitise(matchedSubject);
    const safeName = sanitise(file.originalname.replace(/\.pdf$/i, '')).substring(0, 100);
    const folder = `educrate/pyq/${matchedSemester}/${parsedYear}/${safeSubject}`;
    const publicId = `${Date.now()}_${safeName}`;

    let b2;
    try {
      b2 = await uploadPdfWithThumbnail(file.buffer, folder, publicId);
    } catch (b2Err) {
      console.error('[Backblaze B2] PYQ upload error:', b2Err.message);
      res.status(500);
      throw new Error('File upload to storage failed. Please try again.');
    }

    const requestedAdminMode = req.headers?.['x-admin-upload'] === 'true' || !req.firebaseUser;
    const isAdmin = !!req.user && requestedAdminMode;
    const uid = isAdmin ? 'admin' : req.firebaseUser.uid;
    const role = isAdmin ? 'admin' : 'student';
    const status = isAdmin ? 'published' : 'pending';

    const pyq = await PYQ.create({
      title: cleanTitle,
      description: cleanDescription,
      semester: matchedSemester,
      subject: matchedSubject,
      year: parsedYear,
      storageKey: b2.storageKey,
      thumbnailKey: b2.thumbnailKey,
      thumbnailUrl: b2.thumbnailUrl,
      fileUrl: b2.fileUrl,
      fileSize: `${(file.size / (1024 * 1024)).toFixed(2)} MB`,
      uploadedBy: uid,
      uploadedByRole: role,
      status,
    });

    await softDeleteReplacedRejectedPYQ(replacesId, uid);

    if (isAdmin) {
      clearCache('/pyq');
    }

    res.status(201).json(toSafeClientDocument(pyq));
  } catch (error) {
    if (error.statusCode && (!res.statusCode || res.statusCode === 200)) {
      res.status(error.statusCode);
    }
    next(error);
  }
};

const validateAndVerifyDirectPYQ = async (body, { actorId }) => {
  const { title, description, semester, subject, year, storageKey, uploadToken } = body || {};

  if (
    !title ||
    typeof title !== 'string' ||
    !title.trim() ||
    !subject ||
    typeof subject !== 'string' ||
    !subject.trim() ||
    !semester ||
    !year
  ) {
    const err = new Error('Title, semester, subject, and year are required');
    err.statusCode = 400;
    throw err;
  }
  const parsedYear = parseValidatedPyqYear(year);
  const { matchedSemester, matchedSubject } = resolveValidatedPyqTarget(semester, subject);

  const cleanTitle = stripHtml(title.trim()).substring(0, 200);
  const cleanDescription = typeof description === 'string' && description.trim()
    ? stripHtml(description.trim()).substring(0, 1000)
    : '';
  if (!cleanTitle.trim()) {
    const err = new Error('Title is required');
    err.statusCode = 400;
    throw err;
  }

  const safeSubject = sanitise(matchedSubject);
  const expectedPrefix = `educrate/pyq/${matchedSemester}/${parsedYear}/${safeSubject}/`;
  if (
    !storageKey ||
    typeof storageKey !== 'string' ||
    storageKey.includes('..') ||
    !storageKey.startsWith(expectedPrefix) ||
    !storageKey.endsWith('.pdf')
  ) {
    const err = new Error('Invalid storage key for selected semester, subject, and year');
    err.statusCode = 400;
    throw err;
  }

  verifyUploadToken(uploadToken, { storageKey, actorId });

  const existing = await PYQ.exists({ storageKey: { $eq: String(storageKey) } });
  if (existing) {
    const err = new Error('This file has already been registered');
    err.statusCode = 409;
    err.preserveStorage = true;
    throw err;
  }

  const verified = await verifyUploadedPdfObject(storageKey, MAX_DIRECT_UPLOAD_BYTES);

  if (process.env.NODE_CLAMSCAN_ENABLED === 'true') {
    try {
      const buffer = await getFileBuffer(storageKey);
      await scanBuffer(buffer);
    } catch (scanErr) {
      if (!(await PYQ.exists({ storageKey: { $eq: String(storageKey) } }))) {
        await deleteStorageAsset(storageKey, null);
      }
      const err = new Error(scanErr.message);
      err.statusCode = 400;
      throw err;
    }
  }

  return {
    cleanTitle,
    cleanDescription,
    semester: matchedSemester,
    subject: matchedSubject,
    parsedYear,
    storageKey,
    fileUrl: verified.fileUrl,
    fileSize: `${(verified.contentLength / (1024 * 1024)).toFixed(2)} MB`,
  };
};

// @desc    Register a direct-to-B2 uploaded PYQ as a student (up to 50 MB)
// @route   POST /api/pyq/direct
// @access  Authenticated Student (protectUser)
export const registerStudentDirectPYQ = async (req, res, next) => {
  try {
    const data = await validateAndVerifyDirectPYQ(req.body, { actorId: getUploadActorId(req) });
    const pyq = await PYQ.create({
      title: data.cleanTitle,
      description: data.cleanDescription,
      semester: data.semester,
      subject: data.subject,
      year: data.parsedYear,
      storageKey: data.storageKey,
      thumbnailKey: null,
      thumbnailUrl: null,
      fileUrl: data.fileUrl,
      fileSize: data.fileSize,
      uploadedBy: req.firebaseUser.uid,
      uploadedByRole: 'student',
      status: 'pending',
    });
    await softDeleteReplacedRejectedPYQ(req.body?.replacesId, req.firebaseUser.uid);
    res.status(201).json(toSafeClientDocument(pyq));
  } catch (error) {
    if (error.statusCode) res.status(error.statusCode);
    next(error);
  }
};

// @desc    Register a direct-to-B2 uploaded PYQ as an admin (up to 50 MB)
// @route   POST /api/pyq/admin/direct
// @access  Authenticated Admin (protectAdmin)
export const registerAdminDirectPYQ = async (req, res, next) => {
  try {
    const data = await validateAndVerifyDirectPYQ(req.body, { actorId: getUploadActorId(req) });
    const pyq = await PYQ.create({
      title: data.cleanTitle,
      description: data.cleanDescription,
      semester: data.semester,
      subject: data.subject,
      year: data.parsedYear,
      storageKey: data.storageKey,
      thumbnailKey: null,
      thumbnailUrl: null,
      fileUrl: data.fileUrl,
      fileSize: data.fileSize,
      uploadedBy: 'admin',
      uploadedByRole: 'admin',
      status: 'published',
    });
    clearCache('/pyq');
    res.status(201).json(toSafeClientDocument(pyq));
  } catch (error) {
    if (error.statusCode) res.status(error.statusCode);
    next(error);
  }
};

const validateDirectPYQBatchPayload = (body) => {
  const { semester, subject, year: batchYear, items } = body || {};
  const { matchedSemester, matchedSubject } = resolveValidatedPyqTarget(semester, subject);

  if (!Array.isArray(items) || items.length < 1 || items.length > MAX_BULK_PYQ_COUNT) {
    throw makeBadRequestError(
      `You can bulk upload between 1 and ${MAX_BULK_PYQ_COUNT} PYQ PDFs at a time`
    );
  }

  const safeSubject = sanitise(matchedSubject);
  const seenKeys = new Set();
  const itemCount = Math.min(items.length, MAX_BULK_PYQ_COUNT);
  const normalizedItems = [];

  for (let idx = 0; idx < itemCount; idx += 1) {
    const entry = items[idx];
    if (!entry || typeof entry !== 'object') {
      throw makeBadRequestError(`Invalid PYQ item at position ${idx + 1}`);
    }

    const parsedYear = parseValidatedPyqYear(entry.year ?? batchYear);
    const expectedPrefix = `educrate/pyq/${matchedSemester}/${parsedYear}/${safeSubject}/`;
    const key = entry.storageKey;

    if (
      !key ||
      typeof key !== 'string' ||
      key.includes('..') ||
      !key.startsWith(expectedPrefix) ||
      !key.endsWith('.pdf')
    ) {
      throw makeBadRequestError(
        'Invalid storage key for selected semester, subject, and year'
      );
    }

    if (seenKeys.has(key)) {
      throw makeBadRequestError('Duplicate storage keys are not allowed in a batch');
    }
    seenKeys.add(key);

    normalizedItems.push({
      title: entry.title,
      description: entry.description,
      year: parsedYear,
      storageKey: key,
      uploadToken: entry.uploadToken,
      tokenVerified: false,
    });
  }

  return {
    semester: matchedSemester,
    subject: matchedSubject,
    normalizedItems,
  };
};

const saveDirectBatchPYQ = async ({
  item,
  semester,
  subject,
  actorId,
  uploadedBy,
  uploadedByRole,
  status,
}) => {
  verifyUploadToken(item.uploadToken, { storageKey: item.storageKey, actorId });
  item.tokenVerified = true;

  const existing = await PYQ.exists({ storageKey: { $eq: String(item.storageKey) } });
  if (existing) {
    const err = new Error('This file has already been registered');
    err.statusCode = 409;
    err.preserveStorage = true;
    throw err;
  }

  if (!item.title || typeof item.title !== 'string' || !item.title.trim()) {
    throw makeBadRequestError('Title is required');
  }
  const cleanTitle = stripHtml(item.title.trim()).substring(0, 200);
  if (!cleanTitle.trim()) {
    throw makeBadRequestError('Title is required');
  }
  const cleanDescription =
    typeof item.description === 'string' && item.description.trim()
      ? stripHtml(item.description.trim()).substring(0, 1000)
      : '';

  const verified = await verifyUploadedPdfObject(item.storageKey, MAX_DIRECT_UPLOAD_BYTES);

  if (process.env.NODE_CLAMSCAN_ENABLED === 'true') {
    const buffer = await getFileBuffer(item.storageKey);
    await scanBuffer(buffer);
  }

  return PYQ.create({
    title: cleanTitle,
    description: cleanDescription,
    semester,
    subject,
    year: item.year,
    storageKey: item.storageKey,
    thumbnailKey: null,
    thumbnailUrl: null,
    fileUrl: verified.fileUrl,
    fileSize: `${(verified.contentLength / (1024 * 1024)).toFixed(2)} MB`,
    uploadedBy,
    uploadedByRole,
    status,
  });
};

const processDirectPYQBatch = async (
  req,
  res,
  next,
  { uploadedBy, uploadedByRole, status, shouldClearCache }
) => {
  try {
    const { semester, subject, normalizedItems } = validateDirectPYQBatchPayload(req.body);
    const actorId = getUploadActorId(req);
    const pyqs = [];
    const results = [];
    const batchSize = Math.min(normalizedItems.length, MAX_BULK_PYQ_COUNT);

    for (let idx = 0; idx < batchSize; idx += 1) {
      const item = normalizedItems[idx];
      try {
        const pyq = await saveDirectBatchPYQ({
          item,
          semester,
          subject,
          actorId,
          uploadedBy,
          uploadedByRole,
          status,
        });
        const safePyq = toSafeClientDocument(pyq);
        pyqs.push(safePyq);
        results.push({ index: idx, status: 'fulfilled', pyq: safePyq });
      } catch (itemErr) {
        if (
          item.tokenVerified &&
          !itemErr.preserveStorage &&
          itemErr.statusCode !== 409 &&
          !(await PYQ.exists({ storageKey: { $eq: String(item.storageKey) } }))
        ) {
          await deleteStorageAsset(item.storageKey, null);
        }
        results.push({
          index: idx,
          status: 'rejected',
          message: itemErr.message || 'Failed to register uploaded PYQ',
        });
      }
    }

    if (pyqs.length > 0 && shouldClearCache) {
      clearCache('/pyq');
    }

    const failedCount = results.length - pyqs.length;
    if (pyqs.length === 0) {
      return res.status(400).json({
        message: results[0]?.message || 'Bulk PYQ upload failed',
        pyqs: [],
        results,
        uploadedCount: 0,
        failedCount,
      });
    }

    return res.status(failedCount > 0 ? 207 : 201).json({
      pyqs,
      results,
      uploadedCount: pyqs.length,
      failedCount,
    });
  } catch (error) {
    if (error.statusCode) res.status(error.statusCode);
    next(error);
  }
};

// @desc    Register a bulk batch of direct-to-B2 uploaded PYQs as a student (1–5 PDFs, up to 50 MB each)
// @route   POST /api/pyq/direct-batch
// @access  Authenticated Student (protectUser)
export const registerStudentDirectPYQBatch = async (req, res, next) =>
  processDirectPYQBatch(req, res, next, {
    uploadedBy: req.firebaseUser.uid,
    uploadedByRole: 'student',
    status: 'pending',
    shouldClearCache: false,
  });

// @desc    Register a bulk batch of direct-to-B2 uploaded PYQs as an admin (1–5 PDFs, up to 50 MB each)
// @route   POST /api/pyq/admin/direct-batch
// @access  Authenticated Admin (protectAdmin)
export const registerAdminDirectPYQBatch = async (req, res, next) =>
  processDirectPYQBatch(req, res, next, {
    uploadedBy: 'admin',
    uploadedByRole: 'admin',
    status: 'published',
    shouldClearCache: true,
  });

// @desc    Get all PYQs
// @route   GET /api/pyq
// @access  Public (Metadata only)
export const listPYQs = async (req, res, next) => {
  try {
    const { semester, year, subject, search, sort, limit, page, isPinned } = req.query;
    const query = { isDeleted: false, status: 'published' }; // Only published PYQs
    if (semester && VALID_SEMESTERS.includes(semester)) query.semester = { $eq: semester };
    const parsedYear = parseInt(year, 10);
    if (year && !isNaN(parsedYear)) query.year = { $eq: parsedYear };
    if (subject) query.subject = { $eq: subject };
    if (isPinned === 'true' || isPinned === true) query.isPinned = true;

    if (typeof search === 'string' && search.trim()) {
      const raw = search.trim().substring(0, SEARCH_MAX_LENGTH);
      const term = escapeRegex(raw);
      // eslint-disable-next-line security/detect-non-literal-regexp
      const regex = new RegExp(term, 'i');
      const orClauses = [
        { title: regex },
        { description: regex },
        { semester: regex },
        { subject: regex },
      ];
      const numericSearch = Number.parseInt(raw, 10);
      if (String(numericSearch) === raw) {
        orClauses.push({ year: numericSearch });
      }
      query.$or = orClauses;
    }

    const sortOrder = sort === 'recent'
      ? { isPinned: -1, createdAt: -1 }
      : { isPinned: -1, year: -1, semester: 1 };

    const parsedLimit = Math.min(parseInt(limit, 10) || 100, 100);
    const parsedPage = Math.max(parseInt(page, 10) || 1, 1);
    const skip = (parsedPage - 1) * parsedLimit;

    const [pyqs, total] = await Promise.all([
      PYQ.find(query).select(SAFE_FIELDS_OMISSION).sort(sortOrder).skip(skip).limit(parsedLimit).lean(),
      PYQ.countDocuments(query)
    ]);

    if (page || limit) {
      res.json({
        pyqs,
        total,
        page: parsedPage,
        pages: Math.ceil(total / parsedLimit),
      });
    } else {
      res.json(pyqs);
    }
  } catch (error) {
    next(error);
  }
};

// @desc    Delete a PYQ
// @route   DELETE /api/pyq/:id
// @access  Admin or User (Creator only)
export const deletePYQ = async (req, res, next) => {
  try {
    const pyq = await PYQ.findById(req.params.id);

    if (!pyq || pyq.isDeleted) {
      res.status(404);
      throw new Error('PYQ not found');
    }

    // Auth check: Admin can delete any, user can only delete their own
    const isAdmin = !!req.user;
    const isOwner = req.firebaseUser && pyq.uploadedBy === req.firebaseUser.uid;

    if (!isAdmin && !isOwner) {
      res.status(403);
      throw new Error('Not authorized to delete this PYQ');
    }

    // ── Audit log — record deletion before it executes ─────────────────────
    await AuditLog.create({
      action: 'DELETE',
      resourceId: pyq._id,
      resourceTitle: pyq.title?.trim() || (pyq.subject ? `${pyq.subject} PYQ` : 'Untitled PYQ'),
      performedBy: isAdmin
        ? String(req.user._id || req.user.id || 'admin')
        : String(req.firebaseUser.uid),
    });

    // Soft delete: mark as deleted so it disappears from the frontend immediately.
    // The CRON job in cron/cleanup.js handles physical storage + MongoDB removal
    // after a 24-hour grace period.
    pyq.isDeleted = true;
    await pyq.save();

    clearCache('/pyq');

    res.json({ message: 'PYQ moved to trash successfully' });
  } catch (error) {
    next(error);
  }
};

const canAccessPYQDocument = (pyq, req) => {
  const status = pyq.status || 'published';
  if (status === 'published') return true;
  if (req.user) return true;
  if (req.firebaseUser && pyq.uploadedBy === req.firebaseUser.uid) return true;
  return false;
};

// @desc    Get a signed Backblaze B2 URL for a PYQ
// @route   GET /api/pyq/:id/view-url
// @access  Authenticated User
export const getPYQViewUrl = async (req, res, next) => {
  try {
    const pyqId = req.params.id;

    const pyq = await PYQ.findById(pyqId);
    if (!pyq || pyq.isDeleted || (!pyq.storageKey && !pyq.fileUrl)) {
      res.status(404);
      throw new Error('PYQ not found or missing file reference');
    }

    if (!canAccessPYQDocument(pyq, req)) {
      res.status(403);
      throw new Error('Not authorized to view this PYQ before approval');
    }

    const attachment = req.query.attachment === 'true';
    const expiresAt = Math.floor(Date.now() / 1000) + (10 * 60); // 10 minutes TTL
    const url = pyq.storageKey
      ? await getSignedDownloadUrl(pyq.storageKey, 10 * 60, { attachment })
      : pyq.fileUrl;

    res.json({ url, expiresAt });
  } catch (error) {
    next(error);
  }
};

// @desc    Stream a PYQ PDF file directly
// @route   GET /api/pyq/:id/stream
// @access  Authenticated User
export const streamPYQFile = async (req, res, next) => {
  try {
    const pyqId = req.params.id;

    const pyq = await PYQ.findById(pyqId);
    if (!pyq || pyq.isDeleted) {
      res.status(404);
      throw new Error('PYQ not found');
    }

    if (!canAccessPYQDocument(pyq, req)) {
      res.status(403);
      throw new Error('Not authorized to view this PYQ before approval');
    }

    if (!pyq.storageKey) {
      if (pyq.fileUrl && isAllowedStorageRedirectUrl(pyq.fileUrl)) {
        return res.redirect(pyq.fileUrl);
      }
      res.status(404);
      throw new Error('Missing file reference');
    }

    const { stream, contentLength } = await getFileObject(pyq.storageKey);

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

// @desc    Get My Uploaded PYQs
// @route   GET /api/pyqs/me/uploads
// @access  User (Student)
export const getMyPYQUploads = async (req, res, next) => {
  try {
    const pyqs = await PYQ.find({
      uploadedBy: req.firebaseUser.uid,
      isDeleted: false,
    })
      .select(SAFE_FIELDS_OMISSION)
      .sort({ createdAt: -1 });

    res.json(pyqs);
  } catch (error) {
    next(error);
  }
};

// @desc    Get Pending PYQs
// @route   GET /api/pyq/pending
// @access  Admin
export const getPendingPYQs = async (req, res, next) => {
  try {
    const pyqs = await PYQ.find({ status: 'pending', isDeleted: false })
      .select(SAFE_FIELDS_OMISSION)
      .sort({ createdAt: -1 });
    res.json(pyqs);
  } catch (error) {
    next(error);
  }
};

// @desc    Approve a Pending PYQ
// @route   PATCH /api/pyq/:id/approve
// @access  Admin
export const approvePYQ = async (req, res, next) => {
  try {
    const pyq = await PYQ.findById(req.params.id);
    if (!pyq || pyq.isDeleted) {
      res.status(404);
      throw new Error('PYQ not found');
    }

    pyq.status = 'published';
    pyq.moderationNote = '';
    await pyq.save();

    await AuditLog.create({
      action: 'APPROVE',
      resourceId: pyq._id,
      resourceTitle: pyq.title?.trim() || (pyq.subject ? `${pyq.subject} PYQ` : 'Untitled PYQ'),
      performedBy: req.user?._id ? String(req.user._id) : (req.user?.id ? String(req.user.id) : 'admin'),
    });

    if (pyq.uploadedByRole === 'student') {
      try {
        const rawCleanTitle = stripHtml(pyq.title).trim().substring(0, 200);
        const contentTitle = rawCleanTitle || (pyq.subject ? `${pyq.subject} PYQ` : 'Untitled PYQ');
        await Notification.create({
          studentFirebaseUid: pyq.uploadedBy,
          type: 'approved',
          contentType: 'pyq',
          contentId: pyq._id,
          contentTitle,
        });
      } catch (notifErr) {
        console.error('[pyqController] Failed to dispatch approval notification:', notifErr.message);
      }
    }

    clearCache('/pyq');
    res.json({ message: 'PYQ approved successfully' });
  } catch (error) {
    next(error);
  }
};

// @desc    Reject a Pending PYQ
// @route   PATCH /api/pyq/:id/reject
// @access  Admin
export const rejectPYQ = async (req, res, next) => {
  try {
    const pyq = await PYQ.findById(req.params.id);
    if (!pyq || pyq.isDeleted) {
      res.status(404);
      throw new Error('PYQ not found');
    }

    const rawReason = typeof req.body?.reason === 'string'
      ? req.body.reason
      : (typeof req.body?.moderationNote === 'string' ? req.body.moderationNote : '');
    const cleanReason = stripHtml(rawReason.trim()).substring(0, 500);

    pyq.status = 'rejected';
    pyq.moderationNote = cleanReason;
    await pyq.save();

    await AuditLog.create({
      action: 'REJECT',
      resourceId: pyq._id,
      resourceTitle: pyq.title?.trim() || (pyq.subject ? `${pyq.subject} PYQ` : 'Untitled PYQ'),
      performedBy: req.user?._id ? String(req.user._id) : (req.user?.id ? String(req.user.id) : 'admin'),
    });

    if (pyq.uploadedByRole === 'student') {
      try {
        const rawCleanTitle = stripHtml(pyq.title).trim().substring(0, 200);
        const contentTitle = rawCleanTitle || (pyq.subject ? `${pyq.subject} PYQ` : 'Untitled PYQ');
        await Notification.create({
          studentFirebaseUid: pyq.uploadedBy,
          type: 'rejected',
          contentType: 'pyq',
          contentId: pyq._id,
          contentTitle,
          message: cleanReason,
        });
      } catch (notifErr) {
        console.error('[pyqController] Failed to dispatch rejection notification:', notifErr.message);
      }
    }

    clearCache('/pyq');
    res.json({ message: 'PYQ rejected successfully' });
  } catch (error) {
    next(error);
  }
};

// @desc    Pin or unpin a published PYQ
// @route   PATCH /api/pyq/:id/pin
// @access  Admin
export const updatePYQPin = async (req, res, next) => {
  try {
    const { isPinned } = req.body;

    if (typeof isPinned !== 'boolean') {
      res.status(400);
      throw new Error('isPinned must be a boolean');
    }

    const existing = await PYQ.findById(req.params.id);
    if (!existing || existing.isDeleted) {
      res.status(404);
      throw new Error('PYQ not found');
    }

    if (existing.status !== 'published') {
      res.status(400);
      throw new Error('Only published PYQs can be pinned');
    }

    const pyq = await PYQ.findByIdAndUpdate(
      req.params.id,
      { isPinned },
      { new: true, runValidators: true }
    );

    if (!pyq || pyq.isDeleted) {
      res.status(404);
      throw new Error('PYQ not found');
    }

    clearCache('/pyq');
    res.json(pyq);
  } catch (error) {
    next(error);
  }
};

// @desc    Toggle PYQ bookmark
// @route   POST /api/pyq/:id/bookmark
// @access  Student
export const togglePYQBookmark = async (req, res, next) => {
  try {
    const pyq = await PYQ.findById(req.params.id);
    if (!pyq || pyq.isDeleted || pyq.status !== 'published') {
      res.status(404);
      throw new Error('PYQ not found');
    }

    const student = await Student.findOne({ firebaseUid: req.student.firebaseUid })
      .select('savedPYQs')
      .lean();
    if (!student) {
      res.status(404);
      throw new Error('Student not found');
    }

    const savedList = Array.isArray(student.savedPYQs) ? student.savedPYQs : [];
    const isBookmarked = savedList.some((id) => id.toString() === pyq._id.toString());

    if (isBookmarked) {
      await Student.updateOne(
        { firebaseUid: req.student.firebaseUid },
        { $pull: { savedPYQs: pyq._id } }
      );
    } else {
      if (savedList.length >= MAX_BOOKMARKS_PER_USER) {
        res.status(400);
        throw new Error(`Bookmark limit reached (${MAX_BOOKMARKS_PER_USER}). Please remove some bookmarks first.`);
      }
      await Student.updateOne(
        { firebaseUid: req.student.firebaseUid },
        { $addToSet: { savedPYQs: pyq._id } }
      );
    }

    res.json({ isBookmarked: !isBookmarked });
  } catch (error) {
    next(error);
  }
};

// @desc    Get My PYQ Bookmarks
// @route   GET /api/students/me/pyq-bookmarks
// @access  Student
export const getMyPYQBookmarks = async (req, res, next) => {
  try {
    const student = await Student.findOne({ firebaseUid: req.student.firebaseUid })
      .populate({
        path: 'savedPYQs',
        match: { isDeleted: false, status: 'published' },
        select: SAFE_FIELDS_OMISSION,
      });
    if (!student) {
      res.status(404);
      throw new Error('Student not found');
    }
    res.json((student.savedPYQs || []).filter(Boolean));
  } catch (error) {
    next(error);
  }
};
