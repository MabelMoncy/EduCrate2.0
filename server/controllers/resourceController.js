import crypto from 'node:crypto';
import { pipeline } from 'node:stream';
import Resource from '../models/Resource.js';
import AuditLog from '../models/AuditLog.js';
import Student from '../models/Student.js';
import { validatePdfMagicBytes, MAX_UPLOAD_BYTES } from '../middlewares/uploadMiddleware.js';
import { SEMESTER_SUBJECTS, VALID_SEMESTERS, VALID_TYPES } from '../lib/semesterData.js';
import { scanBuffer } from '../lib/virusScanner.js';
import { createRequire } from 'node:module';
import {
  uploadPdfWithThumbnail,
  getSignedDownloadUrl,
  getThumbnailObject,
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
const require = createRequire(import.meta.url);
const pdfParse = require('pdf-parse');
import { clearCache } from '../lib/cache.js';
import { stripHtml } from '../lib/sanitizer.js';

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const SEARCH_MAX_LENGTH = 200; // Prevent catastrophic-backtracking regex via long inputs
const LIMIT_MAX = 100;         // Prevent full-table dumps via large limits
const MAX_BULK_NOTES_COUNT = 10; // Maximum PDFs allowed in a single bulk notes upload
const MAX_BOOKMARKS_PER_USER = 500; // Prevent unbounded Student document array growth

const buildResourceQuery = ({ semester, isPinned, subject, type, search } = {}) => {
  const query = {};
  if (typeof semester === 'string' && semester.trim()) query.semester = semester.trim();
  if (typeof subject === 'string' && subject.trim()) query.subject = { $eq: subject.trim() };
  if (typeof type === 'string' && type.trim()) query.type = type.trim();
  if (isPinned === 'true' || isPinned === true) query.isPinned = true;

  if (typeof search === 'string' && search.trim()) {
    const raw = search.trim().substring(0, SEARCH_MAX_LENGTH);
    const term = escapeRegex(raw);
    // eslint-disable-next-line security/detect-non-literal-regexp
    const regex = new RegExp(term, 'i');
    query.$or = [
      { title: regex },
      { description: regex },
      { semester: regex },
      { subject: regex },
      { type: regex },
    ];
  }

  query.isDeleted = false;

  return query;
};

/**
 * Sanitises a string so it is safe to use as a storage key segment.
 * Replaces any character that isn't alphanumeric, dash, or underscore with an underscore.
 * This prevents path-traversal and injection attacks.
 */
const sanitise = (str) => str.replace(/[^a-zA-Z0-9\-_]/g, '_');



// ── @desc    Get resources (supports filtering by semester, type, subject) ────
// ── @route   GET /api/resources                                            ────
// ── @access  Public metadata                                                ────
const getResources = async (req, res, next) => {
  try {
    const { limit, page, sort } = req.query;
    const query = buildResourceQuery(req.query);
    const sortOrder = sort === 'recent'
      ? { createdAt: -1 }
      : { isPinned: -1, createdAt: -1 };

    const parsedLimit = Math.min(parseInt(limit, 10) || LIMIT_MAX, LIMIT_MAX);
    const parsedPage = Math.max(parseInt(page, 10) || 1, 1);
    const skip = (parsedPage - 1) * parsedLimit;

    const [resources, total] = await Promise.all([
      Resource.find(query)
        .select(SAFE_FIELDS_OMISSION)
        .sort(sortOrder)
        .skip(skip)
        .limit(parsedLimit)
        .lean(),
      Resource.countDocuments(query)
    ]);

    // If pagination params are explicitly passed, return paginated format, else flat array for backward compatibility
    if (page || limit) {
      res.json({
        resources,
        total,
        page: parsedPage,
        pages: Math.ceil(total / parsedLimit),
      });
    } else {
      res.json(resources);
    }
  } catch (error) {
    next(error);
  }
};

// ── @desc    Get a signed Backblaze B2 URL for a PDF resource                ────
// ── @route   GET /api/resources/:id/file-url                                ────
// ── @access  Authenticated admin or Firebase user                           ────
const getResourceFileUrl = async (req, res, next) => {
  try {
    const resource = await Resource.findById(req.params.id);

    if (!resource || resource.isDeleted) {
      res.status(404);
      throw new Error('Resource not found');
    }

    if (!resource.storageKey && !resource.fileUrl) {
      res.status(400);
      throw new Error('Missing file reference');
    }

    const attachment = req.query.attachment === 'true';
    const expiresAt = Math.floor(Date.now() / 1000) + (10 * 60);

    const url = resource.storageKey
      ? await getSignedDownloadUrl(resource.storageKey, 10 * 60, { attachment })
      : resource.fileUrl;

    res.json({ url, expiresAt });
  } catch (error) {
    next(error);
  }
};

// ── @desc    Stream a resource PDF file directly                              ────
// ── @route   GET /api/resources/:id/stream                                  ────
// ── @access  Authenticated admin or Firebase user                           ────
const streamResourceFile = async (req, res, next) => {
  try {
    const resource = await Resource.findById(req.params.id);

    if (!resource || resource.isDeleted) {
      res.status(404);
      throw new Error('Resource not found');
    }

    if (!resource.storageKey) {
      if (resource.fileUrl && isAllowedStorageRedirectUrl(resource.fileUrl)) {
        return res.redirect(resource.fileUrl);
      }
      res.status(400);
      throw new Error('Missing file reference');
    }

    const { stream, contentLength } = await getFileObject(resource.storageKey);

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

const validateResourceMetadata = ({ title, description, semester, subject, rawType }) => {
  const rawTypeNormalized = (rawType || 'notes').toLowerCase().trim();
  if (!title || typeof title !== 'string' || !title.trim()) {
    const err = new Error('Title is required');
    err.statusCode = 400;
    throw err;
  }
  const cleanTitle = stripHtml(title.trim()).substring(0, 200);
  if (!cleanTitle.trim()) {
    const err = new Error('Title is required');
    err.statusCode = 400;
    throw err;
  }
  const cleanDescription = typeof description === 'string' && description.trim()
    ? stripHtml(description.trim()).substring(0, 1000)
    : '';

  const matchedSemester =
    typeof semester === 'string'
      ? VALID_SEMESTERS.find((s) => s === semester)
      : undefined;
  if (!matchedSemester) {
    const err = new Error(`Invalid semester. Must be one of: ${VALID_SEMESTERS.join(', ')}`);
    err.statusCode = 400;
    throw err;
  }
  const matchedType = VALID_TYPES.find((t) => t === rawTypeNormalized);
  if (!matchedType) {
    const err = new Error(`Invalid type. Must be one of: ${VALID_TYPES.join(', ')}`);
    err.statusCode = 400;
    throw err;
  }
  if (!subject || typeof subject !== 'string' || !subject.trim()) {
    const err = new Error('Subject is required');
    err.statusCode = 400;
    throw err;
  }
  const configuredSubjects = SEMESTER_SUBJECTS[matchedSemester];
  let matchedSubject = subject.trim();
  if (Array.isArray(configuredSubjects) && configuredSubjects.length > 0) {
    const foundSubject = configuredSubjects.find((s) => s === subject);
    if (!foundSubject) {
      const err = new Error(`Invalid subject for ${matchedSemester}. Must be one of the predefined subjects.`);
      err.statusCode = 400;
      throw err;
    }
    matchedSubject = foundSubject;
  }

  return {
    cleanTitle,
    cleanDescription,
    semester: matchedSemester,
    subject: matchedSubject,
    type: matchedType,
  };
};

const assertNotStudentPYQ = async (buffer, isAdmin) => {
  if (isAdmin) return;
  try {
    const pdfData = await pdfParse(buffer, { max: 2 });
    const text = pdfData.text.toLowerCase();
    const pyqPatterns = [
      /question paper/,
      /pyq/,
      /previous year/,
      /maximum marks:/,
      /max marks:/,
      /time:\s*3\s*hours/,
      /end semester examination/,
      /b\.tech degree examination/,
    ];
    if (pyqPatterns.some(pattern => pattern.test(text))) {
      const err = new Error('Question papers cannot be uploaded as notes. Please upload only study notes.');
      err.statusCode = 400;
      throw err;
    }
  } catch (parseErr) {
    if (parseErr.message.includes('Question papers cannot be uploaded')) {
      throw parseErr;
    }
    console.warn('PDF parse warning:', parseErr.message);
  }
};

// ── @desc    Upload a new resource (multipart <= 4 MB on Vercel / 10 MB local) ──
// ── @route   POST /api/resources                                           ────
// ── @access  Authenticated admin or Firebase user                           ────
const uploadResource = async (req, res, next) => {
  try {
    const { title, description, semester, subject } = req.body;
    const type = (req.body.type || 'notes').toLowerCase().trim();
    const file = req.file;

    // ── 1. Required field validation ─────────────────────────────────────────
    if (!file) {
      res.status(400);
      throw new Error('Please upload a PDF file');
    }
    if (!title || typeof title !== 'string' || !title.trim()) {
      res.status(400);
      throw new Error('Title is required');
    }
    const cleanTitle = stripHtml(title.trim()).substring(0, 200);
    if (!cleanTitle.trim()) {
      res.status(400);
      throw new Error('Title is required');
    }
    const cleanDescription = typeof description === 'string' && description.trim()
      ? stripHtml(description.trim()).substring(0, 1000)
      : '';

    // ── 2. Semester allowlist validation ─────────────────────────────────────
    if (!semester || typeof semester !== 'string' || !VALID_SEMESTERS.includes(semester)) {
      res.status(400);
      throw new Error(`Invalid semester. Must be one of: ${VALID_SEMESTERS.join(', ')}`);
    }

    // ── 3. Type allowlist validation ─────────────────────────────────────────
    if (!VALID_TYPES.includes(type)) {
      res.status(400);
      throw new Error(`Invalid type. Must be one of: ${VALID_TYPES.join(', ')}`);
    }

    // ── 4. Subject allowlist validation (only for configured semesters) ───────
    if (!subject || typeof subject !== 'string' || !subject.trim()) {
      res.status(400);
      throw new Error('Subject is required');
    }
    if (SEMESTER_SUBJECTS[semester]?.length > 0 && !SEMESTER_SUBJECTS[semester].includes(subject)) {
      res.status(400);
      throw new Error(`Invalid subject for ${semester}. Must be one of the predefined subjects.`);
    }

    // ── 5. MIME type double-check (multer already filters, belt & braces) ─────
    if (file.mimetype !== 'application/pdf') {
      res.status(400);
      throw new Error('Only PDF files are allowed');
    }

    // ── 5b. Magic byte check — prevents MIME type spoofing ───────────────────
    if (!validatePdfMagicBytes(file.buffer)) {
      res.status(400);
      throw new Error('File content does not match PDF format');
    }

    // ── 5c. Malware scan ────────────────────────────────────────────────────
    try {
      await scanBuffer(file.buffer);
    } catch (scanErr) {
      res.status(400);
      throw new Error(scanErr.message);
    }

    // ── 5d. Prevent Student PYQ uploads via NLP check ─────────────────────────
    await assertNotStudentPYQ(file.buffer, Boolean(req.user));

    // ── 6. File size guard ────────────────────────────────────────────────────
    if (file.size > MAX_UPLOAD_BYTES) {
      res.status(400);
      throw new Error(`File size must not exceed ${Math.round(MAX_UPLOAD_BYTES / (1024 * 1024))} MB`);
    }

    // ── 7. Build a structured storage folder & key ───────────────────────────
    const safeSubject = sanitise(subject);
    const safeName = sanitise(file.originalname.replace(/\.pdf$/i, '')).substring(0, 100);
    const folder = `educrate/${semester}/${type}/${safeSubject}`;
    const publicId = `${Date.now()}_${safeName}`;

    // ── 8. Upload buffer to Backblaze B2 ─────────────────────────────────────
    let b2;
    try {
      b2 = await uploadPdfWithThumbnail(file.buffer, folder, publicId);
    } catch (b2Err) {
      console.error('[Backblaze B2] Upload error:', b2Err.message);
      res.status(500);
      throw new Error('File upload to storage failed. Please try again.');
    }

    const requestedAdminMode = req.headers?.['x-admin-upload'] === 'true' || !req.firebaseUser;
    const isAdminUpload = Boolean(req.user) && requestedAdminMode;

    // ── 9. Persist metadata in MongoDB ───────────────────────────────────────
    const resource = await Resource.create({
      title: cleanTitle,
      description: cleanDescription,
      semester,
      subject,
      type,
      fileUrl: b2.fileUrl,
      storageKey: b2.storageKey,
      thumbnailKey: b2.thumbnailKey,
      thumbnailUrl: b2.thumbnailUrl,
      fileType: 'pdf',
      fileSize: `${(file.size / (1024 * 1024)).toFixed(2)} MB`,
      uploadedBy: isAdminUpload
        ? 'admin'
        : (req.firebaseUser?.uid || req.user?._id?.toString() || 'authenticated'),
    });

    // Clear cache to reflect new upload
    clearCache('/resources');

    res.status(201).json(toSafeClientDocument(resource));
  } catch (error) {
    next(error);
  }
};

const assertValidDirectResourceKey = (storageKey, { semester, type, subject }) => {
  const safeSubject = sanitise(subject);
  const expectedPrefix = `educrate/${semester}/${type}/${safeSubject}/`;
  const isValid =
    typeof storageKey === 'string' &&
    !storageKey.includes('..') &&
    storageKey.startsWith(expectedPrefix) &&
    storageKey.endsWith('.pdf');
  if (!isValid) {
    const err = new Error('Invalid storage key for selected semester, type, and subject');
    err.statusCode = 400;
    throw err;
  }
};

// ── @desc    Register a direct-to-B2 uploaded resource (up to 50 MB) ───────
// ── @route   POST /api/resources/direct                                    ────
// ── @access  Authenticated admin or Firebase user                           ────
const registerDirectResource = async (req, res, next) => {
  try {
    const { title, description, semester, subject, type: rawType, storageKey, uploadToken } = req.body;
    const meta = validateResourceMetadata({ title, description, semester, subject, rawType });

    assertValidDirectResourceKey(storageKey, meta);

    const actorId = getUploadActorId(req);
    verifyUploadToken(uploadToken, { storageKey, actorId });

    const existing = await Resource.exists({ storageKey: { $eq: String(storageKey) } });
    if (existing) {
      const err = new Error('This file has already been registered');
      err.statusCode = 409;
      err.preserveStorage = true;
      throw err;
    }

    const verified = await verifyUploadedPdfObject(storageKey, MAX_DIRECT_UPLOAD_BYTES);

    const isVerifiedAdmin = Boolean(req.user);
    const needsBufferCheck = process.env.NODE_CLAMSCAN_ENABLED === 'true' || !isVerifiedAdmin;
    if (needsBufferCheck) {
      try {
        const buffer = await getFileBuffer(storageKey);
        await scanBuffer(buffer);
        await assertNotStudentPYQ(buffer, isVerifiedAdmin);
      } catch (checkErr) {
        if (!(await Resource.exists({ storageKey: { $eq: String(storageKey) } }))) {
          await deleteStorageAsset(storageKey, null);
        }
        res.status(checkErr.statusCode || 400);
        throw new Error(checkErr.message);
      }
    }

    const requestedAdminMode = req.headers?.['x-admin-upload'] === 'true' || !req.firebaseUser;
    const isAdminUpload = isVerifiedAdmin && requestedAdminMode;

    const resource = await Resource.create({
      title: meta.cleanTitle,
      description: meta.cleanDescription,
      semester: meta.semester,
      subject: meta.subject,
      type: meta.type,
      fileUrl: verified.fileUrl,
      storageKey,
      thumbnailKey: null,
      thumbnailUrl: null,
      fileType: 'pdf',
      fileSize: `${(verified.contentLength / (1024 * 1024)).toFixed(2)} MB`,
      uploadedBy: isAdminUpload
        ? 'admin'
        : (req.firebaseUser?.uid || req.user?._id?.toString() || 'authenticated'),
    });

    clearCache('/resources');
    res.status(201).json(toSafeClientDocument(resource));
  } catch (error) {
    if (error.statusCode && (!res.statusCode || res.statusCode === 200)) {
      res.status(error.statusCode);
    }
    next(error);
  }
};

// ── @desc    Delete a resource                                              ────
// ── @route   DELETE /api/resources/:id                                     ────
// ── @access  Admin                                                         ────
const deleteResource = async (req, res, next) => {
  try {
    const resource = await Resource.findById(req.params.id);

    if (!resource || resource.isDeleted) {
      res.status(404);
      throw new Error('Resource not found');
    }

    const isAdmin = !!req.user;
    const isOwner = req.firebaseUser && resource.uploadedBy === req.firebaseUser.uid;

    if (!isAdmin && !isOwner) {
      res.status(403);
      throw new Error('Not authorized to delete this resource');
    }

    // ── Audit log — record deletion before it executes ─────────────────────────
    await AuditLog.create({
      action: 'DELETE',
      resourceId: resource._id,
      resourceTitle: resource.title,
      performedBy: isAdmin ? req.user._id : req.firebaseUser.uid,
    });

    // ── Soft delete: mark as deleted so it disappears from the frontend instantly.
    // Physical storage + MongoDB removal is handled by the daily CRON job
    // in cron/cleanup.js after a 24-hour grace period (allows accidental-delete recovery).
    resource.isDeleted = true;
    await resource.save();

    // Clear cache so the deleted resource disappears from all frontend views immediately
    clearCache('/resources');

    res.json({ message: 'Resource moved to trash successfully' });
  } catch (error) {
    next(error);
  }
};

// ── @desc    Pin or unpin a resource                                       ────
// ── @route   PATCH /api/resources/:id/pin                                  ────
// ── @access  Admin                                                         ────
const updateResourcePin = async (req, res, next) => {
  try {
    const { isPinned } = req.body;

    if (typeof isPinned !== 'boolean') {
      res.status(400);
      throw new Error('isPinned must be a boolean');
    }

    const existing = await Resource.findById(req.params.id);
    if (!existing || existing.isDeleted) {
      res.status(404);
      throw new Error('Resource not found');
    }

    const resource = await Resource.findByIdAndUpdate(
      req.params.id,
      { isPinned },
      { new: true, runValidators: true }
    );

    if (!resource || resource.isDeleted) {
      res.status(404);
      throw new Error('Resource not found');
    }

    // Clear cache so pinned/unpinned changes reflect on the frontend instantly
    clearCache('/resources');

    res.json(resource);
  } catch (error) {
    next(error);
  }
};

// ── @desc    Toggle bookmark                                               ────
// ── @route   POST /api/resources/:id/bookmark                              ────
// ── @access  Student                                                       ────
const toggleBookmark = async (req, res, next) => {
  try {
    const resource = await Resource.findById(req.params.id);
    if (!resource || resource.isDeleted) {
      res.status(404);
      throw new Error('Resource not found');
    }

    const student = await Student.findOne({ firebaseUid: req.student.firebaseUid }).select('savedResources').lean();
    if (!student) {
      res.status(404);
      throw new Error('Student not found');
    }

    const savedList = Array.isArray(student.savedResources) ? student.savedResources : [];
    const isBookmarked = savedList.some(id => id.toString() === resource._id.toString());

    if (isBookmarked) {
      await Student.updateOne(
        { firebaseUid: req.student.firebaseUid },
        { $pull: { savedResources: resource._id } }
      );
    } else {
      if (savedList.length >= MAX_BOOKMARKS_PER_USER) {
        res.status(400);
        throw new Error(`Bookmark limit reached (${MAX_BOOKMARKS_PER_USER}). Please remove some bookmarks first.`);
      }
      await Student.updateOne(
        { firebaseUid: req.student.firebaseUid },
        { $addToSet: { savedResources: resource._id } }
      );
    }

    res.json({ isBookmarked: !isBookmarked });
  } catch (error) {
    next(error);
  }
};

// ── @desc    Get My Bookmarks                                              ────
// ── @route   GET /api/students/me/bookmarks                                ────
// ── @access  Student                                                       ────
const getMyBookmarks = async (req, res, next) => {
  try {
    const student = await Student.findOne({ firebaseUid: req.student.firebaseUid })
      .populate({
        path: 'savedResources',
        match: { isDeleted: false },
        select: SAFE_FIELDS_OMISSION,
      });
    if (!student) {
      res.status(404);
      throw new Error('Student not found');
    }
    res.json((student.savedResources || []).filter(Boolean));
  } catch (error) {
    next(error);
  }
};

// ── @desc    Get My Uploads                                                ────
// ── @route   GET /api/resources/me/uploads                                 ────
// ── @access  Firebase User                                                 ────
const getMyUploads = async (req, res, next) => {
  try {
    const resources = await Resource.find({
      uploadedBy: req.firebaseUser.uid,
      isDeleted: false,
    })
      .select(SAFE_FIELDS_OMISSION)
      .sort({ createdAt: -1 });
    res.json(resources);
  } catch (error) {
    next(error);
  }
};

// ── @desc    Stream cached WebP thumbnail for a resource                     ────
// ── @route   GET /api/storage/thumbnail?key=...                             ────
// ── @access  Public                                                         ────
const getThumbnail = async (req, res, next) => {
  try {
    const key = req.query.key;

    // Strict validation: must be a string, no directory traversal, and match
    // the exact storage path pattern  educrate/<path segments>/<file>.webp
    if (
      !key ||
      typeof key !== 'string' ||
      key.includes('..') ||
      !/^educrate\/[a-zA-Z0-9_\-/]+\.webp$/.test(key)
    ) {
      res.status(400);
      throw new Error('Invalid thumbnail key');
    }

    const { stream } = await getThumbnailObject(key);

    // Client may have disconnected while we fetched from storage
    if (res.destroyed || res.writableEnded) {
      if (typeof stream?.destroy === 'function') stream.destroy();
      return;
    }

    res.setHeader('Content-Type', 'image/webp');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'public, max-age=86400, stale-while-revalidate=604800');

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
    if (error.name === 'NoSuchKey' || error.$metadata?.httpStatusCode === 404) {
      return res.status(404).json({ message: 'Thumbnail not found' });
    }
    next(error);
  }
};

// ── @desc    Generate a presigned Backblaze B2 upload URL (up to 50 MB) ──────
// ── @route   POST /api/storage/presign-upload                              ────
// ── @access  Authenticated admin or Firebase user                           ────
const createPresignedUpload = async (req, res, next) => {
  try {
    const {
      kind = 'resource',
      fileName,
      fileSize,
      contentType,
      semester,
      subject,
      type = 'notes',
      year,
    } = req.body;

    if (contentType !== 'application/pdf') {
      res.status(400);
      throw new Error('Only PDF files are allowed');
    }

    const sizeNum = Number(fileSize);
    if (!Number.isFinite(sizeNum) || sizeNum <= 0 || sizeNum > MAX_DIRECT_UPLOAD_BYTES) {
      res.status(400);
      throw new Error('File size must be between 1 byte and 50 MB');
    }

    if (!semester || typeof semester !== 'string' || !VALID_SEMESTERS.includes(semester)) {
      res.status(400);
      throw new Error(`Invalid semester. Must be one of: ${VALID_SEMESTERS.join(', ')}`);
    }

    if (!subject || typeof subject !== 'string' || !subject.trim()) {
      res.status(400);
      throw new Error('Subject is required');
    }

    if (!fileName || typeof fileName !== 'string') {
      res.status(400);
      throw new Error('File name is required');
    }

    const safeSubject = sanitise(subject);
    const safeName = sanitise(fileName.replace(/\.pdf$/i, '')).substring(0, 100) || 'document';
    let folder;

    if (kind === 'pyq') {
      const parsedYear = parseValidatedPyqYear(year);
      if (SEMESTER_SUBJECTS[semester]?.length > 0 && !SEMESTER_SUBJECTS[semester].includes(subject)) {
        res.status(400);
        throw new Error(`Invalid subject for ${semester}. Must be one of the predefined subjects.`);
      }
      folder = `educrate/pyq/${semester}/${parsedYear}/${safeSubject}`;
    } else {
      const normalizedType = String(type || 'notes').toLowerCase().trim();
      if (!VALID_TYPES.includes(normalizedType)) {
        res.status(400);
        throw new Error(`Invalid type. Must be one of: ${VALID_TYPES.join(', ')}`);
      }
      if (SEMESTER_SUBJECTS[semester]?.length > 0 && !SEMESTER_SUBJECTS[semester].includes(subject)) {
        res.status(400);
        throw new Error(`Invalid subject for ${semester}. Must be one of the predefined subjects.`);
      }
      folder = `educrate/${semester}/${normalizedType}/${safeSubject}`;
    }

    const storageKey = `${folder}/${Date.now()}_${safeName}.pdf`;
    const actorId = getUploadActorId(req);
    if (!actorId) {
      res.status(401);
      throw new Error('Authentication required');
    }
    const presigned = await getPresignedUploadUrl(storageKey, 'application/pdf', 300);
    const uploadToken = signUploadToken({ storageKey, actorId });

    res.json({ ...presigned, uploadToken });
  } catch (error) {
    next(error);
  }
};

const makeBadRequestError = (message) => {
  const err = new Error(message);
  err.statusCode = 400;
  return err;
};

const resolveValidatedNotesTarget = (semester, subject) => {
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

const MIN_PYQ_YEAR = 2000;
const MAX_PYQ_YEAR = 2100;

const parseValidatedPyqYear = (rawYear) => {
  const parsed = Number.parseInt(String(rawYear ?? ''), 10);
  if (!Number.isInteger(parsed) || parsed < MIN_PYQ_YEAR || parsed > MAX_PYQ_YEAR) {
    throw makeBadRequestError(`Valid year (${MIN_PYQ_YEAR}–${MAX_PYQ_YEAR}) is required`);
  }
  return parsed;
};

const validatePresignBatchPayload = (body) => {
  const {
    kind = 'resource',
    type = 'notes',
    semester,
    subject,
    year: batchYear,
    files,
  } = body || {};

  if (kind !== 'resource' && kind !== 'pyq') {
    throw makeBadRequestError('Invalid upload kind');
  }

  const isPyq = kind === 'pyq';
  if (!isPyq) {
    const normalizedType = String(type || 'notes').toLowerCase().trim();
    if (normalizedType !== 'notes') {
      throw makeBadRequestError('Bulk upload is only supported for study notes');
    }
  }

  const { matchedSemester, matchedSubject } = resolveValidatedNotesTarget(semester, subject);

  if (!Array.isArray(files) || files.length < 1 || files.length > MAX_BULK_NOTES_COUNT) {
    throw makeBadRequestError(
      isPyq
        ? `You can bulk upload between 1 and ${MAX_BULK_NOTES_COUNT} PYQ PDFs at a time`
        : `You can bulk upload between 1 and ${MAX_BULK_NOTES_COUNT} PDF notes at a time`
    );
  }

  const safeSubject = sanitise(matchedSubject);
  const timestamp = Date.now();
  const batchNonce = crypto.randomBytes(6).toString('hex');
  const fileCount = Math.min(files.length, MAX_BULK_NOTES_COUNT);
  const storageKeys = [];

  for (let idx = 0; idx < fileCount; idx += 1) {
    const entry = files[idx];
    if (!entry || typeof entry !== 'object') {
      throw makeBadRequestError(`Invalid file metadata at position ${idx + 1}`);
    }
    const { fileName, fileSize, contentType, year: itemYear } = entry;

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

    const folder = isPyq
      ? `educrate/pyq/${matchedSemester}/${parseValidatedPyqYear(itemYear ?? batchYear)}/${safeSubject}`
      : `educrate/${matchedSemester}/notes/${safeSubject}`;

    const safeName = sanitise(fileName.trim().replace(/\.pdf$/i, '')).substring(0, 100) || 'document';
    storageKeys.push(`${folder}/${timestamp}_${batchNonce}_${idx}_${safeName}.pdf`);
  }

  return storageKeys;
};

// ── @desc    Generate presigned B2 upload URLs for a bulk notes batch (1–10 PDFs)
// ── @route   POST /api/storage/presign-upload-batch                         ────
// ── @access  Authenticated admin or Firebase user                           ────
const createPresignedUploadBatch = async (req, res, next) => {
  try {
    const actorId = getUploadActorId(req);
    if (!actorId) {
      res.status(401);
      throw new Error('Authentication required');
    }
    const storageKeys = validatePresignBatchPayload(req.body);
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
    if (error.statusCode) res.status(error.statusCode);
    next(error);
  }
};

const validateDirectBatchPayload = (body) => {
  const { semester, subject, type: rawType, items } = body || {};

  if (rawType !== undefined && String(rawType).toLowerCase().trim() !== 'notes') {
    throw makeBadRequestError('Bulk upload is only supported for study notes');
  }

  const { matchedSemester, matchedSubject } = resolveValidatedNotesTarget(semester, subject);

  if (!Array.isArray(items) || items.length < 1 || items.length > MAX_BULK_NOTES_COUNT) {
    throw makeBadRequestError(
      `You can bulk upload between 1 and ${MAX_BULK_NOTES_COUNT} PDF notes at a time`
    );
  }

  const safeSubject = sanitise(matchedSubject);
  const expectedPrefix = `educrate/${matchedSemester}/notes/${safeSubject}/`;
  const seenKeys = new Set();
  const itemCount = Math.min(items.length, MAX_BULK_NOTES_COUNT);
  const normalizedItems = [];

  for (let idx = 0; idx < itemCount; idx += 1) {
    const entry = items[idx];
    if (!entry || typeof entry !== 'object') {
      throw makeBadRequestError(`Invalid note item at position ${idx + 1}`);
    }
    const key = entry.storageKey;
    if (
      !key ||
      typeof key !== 'string' ||
      key.includes('..') ||
      !key.startsWith(expectedPrefix) ||
      !key.endsWith('.pdf')
    ) {
      throw makeBadRequestError('Invalid storage key for selected semester and subject');
    }
    if (seenKeys.has(key)) {
      throw makeBadRequestError('Duplicate storage keys are not allowed in a batch');
    }
    seenKeys.add(key);
    normalizedItems.push({
      title: entry.title,
      description: entry.description,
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

const saveDirectBatchNote = async ({ item, semester, subject, isAdmin, actorId, uploadedBy }) => {
  verifyUploadToken(item.uploadToken, { storageKey: item.storageKey, actorId });
  item.tokenVerified = true;

  const existing = await Resource.exists({ storageKey: { $eq: String(item.storageKey) } });
  if (existing) {
    const err = new Error('This file has already been registered');
    err.statusCode = 409;
    err.preserveStorage = true;
    throw err;
  }

  const meta = validateResourceMetadata({
    title: item.title,
    description: item.description,
    semester,
    subject,
    rawType: 'notes',
  });

  const verified = await verifyUploadedPdfObject(item.storageKey, MAX_DIRECT_UPLOAD_BYTES);

  const needsBufferCheck = process.env.NODE_CLAMSCAN_ENABLED === 'true' || !isAdmin;
  if (needsBufferCheck) {
    const buffer = await getFileBuffer(item.storageKey);
    await scanBuffer(buffer);
    await assertNotStudentPYQ(buffer, isAdmin);
  }

  return Resource.create({
    title: meta.cleanTitle,
    description: meta.cleanDescription,
    semester: meta.semester,
    subject: meta.subject,
    type: 'notes',
    fileUrl: verified.fileUrl,
    storageKey: item.storageKey,
    thumbnailKey: null,
    thumbnailUrl: null,
    fileType: 'pdf',
    fileSize: `${(verified.contentLength / (1024 * 1024)).toFixed(2)} MB`,
    uploadedBy,
  });
};

// ── @desc    Register a bulk batch of direct-to-B2 uploaded notes (1–10 PDFs)
// ── @route   POST /api/resources/direct-batch                               ────
// ── @access  Authenticated admin or Firebase user                           ────
const registerDirectResourcesBatch = async (req, res, next) => {
  try {
    const { semester, subject, normalizedItems } = validateDirectBatchPayload(req.body);
    const isVerifiedAdmin = Boolean(req.user);
    const actorId = getUploadActorId(req);
    const requestedAdminMode = req.headers?.['x-admin-upload'] === 'true' || !req.firebaseUser;
    const uploadedBy = isVerifiedAdmin && requestedAdminMode
      ? 'admin'
      : (req.firebaseUser?.uid || req.user?._id?.toString() || 'authenticated');

    const resources = [];
    const results = [];
    const batchSize = Math.min(normalizedItems.length, MAX_BULK_NOTES_COUNT);

    for (let idx = 0; idx < batchSize; idx += 1) {
      const item = normalizedItems[idx];
      try {
        const resource = await saveDirectBatchNote({
          item,
          semester,
          subject,
          isAdmin: isVerifiedAdmin,
          actorId,
          uploadedBy,
        });
        const safeResource = toSafeClientDocument(resource);
        resources.push(safeResource);
        results.push({ index: idx, status: 'fulfilled', resource: safeResource });
      } catch (itemErr) {
        if (
          item.tokenVerified &&
          !itemErr.preserveStorage &&
          itemErr.statusCode !== 409 &&
          !(await Resource.exists({ storageKey: { $eq: String(item.storageKey) } }))
        ) {
          await deleteStorageAsset(item.storageKey, null);
        }
        results.push({
          index: idx,
          status: 'rejected',
          message: itemErr.message || 'Failed to register uploaded note',
        });
      }
    }

    if (resources.length > 0) {
      clearCache('/resources');
    }

    const failedCount = results.length - resources.length;
    if (resources.length === 0) {
      return res.status(400).json({
        message: results[0]?.message || 'Bulk upload failed',
        resources: [],
        results,
        uploadedCount: 0,
        failedCount,
      });
    }

    return res.status(failedCount > 0 ? 207 : 201).json({
      resources,
      results,
      uploadedCount: resources.length,
      failedCount,
    });
  } catch (error) {
    if (error.statusCode) res.status(error.statusCode);
    next(error);
  }
};

export {
  MAX_BULK_NOTES_COUNT,
  buildResourceQuery,
  getResources,
  getResourceFileUrl,
  uploadResource,
  deleteResource,
  updateResourcePin,
  toggleBookmark,
  getMyBookmarks,
  getMyUploads,
  getThumbnail,
  streamResourceFile,
  createPresignedUpload,
  createPresignedUploadBatch,
  registerDirectResource,
  registerDirectResourcesBatch,
};
