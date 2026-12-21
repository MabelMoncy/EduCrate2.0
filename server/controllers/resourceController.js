import { pipeline } from 'node:stream';
import Resource from '../models/Resource.js';
import AuditLog from '../models/AuditLog.js';
import Student from '../models/Student.js';
import { validatePdfMagicBytes } from '../middlewares/uploadMiddleware.js';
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
  MAX_DIRECT_UPLOAD_BYTES,
} from '../lib/storageService.js';
const require = createRequire(import.meta.url);
const pdfParse = require('pdf-parse');
import { clearCache } from '../lib/cache.js';
import { stripHtml } from '../lib/sanitizer.js';

// ── Allowlist constants (mirrors client/src/lib/semesterData.js) ──────────────
const VALID_SEMESTERS = ['S1', 'S2', 'S3', 'S4', 'S5', 'S6', 'S7', 'S8'];
const VALID_TYPES = ['notes', 'pyq'];

const SEMESTER_SUBJECTS = {
  S1: [
    'Mathematics for Information Science-1',
    'Physics for Information Science',
    'Chemistry for Information Science',
    'Engineering Graphics and Computer Aided Drawing',
    'Introduction to Electrical & Electronics Engineering',
    'Algorithmic Thinking with Python',
    'Health and Wellness',
    'Life Skills and Professional Communication',
    'Skill Enhancement Course: Digital 101 (NASSCOM)',
    'Basic Electrical and Electronics Engineering Workshop',
  ],
  S2: [
    'Mathematics for Information Science-2',
    'Physics for Information Science',
    'Chemistry for Information Science',
    'Foundations of Computing',
    'Programming in C',
    'Discrete Mathematics',
    'Engineering Entrepreneurship & IPR',
    'Health and Wellness',
    'Life Skills and Professional Communication',
    'Skill Enhancement Course: Digital 101 (NASSCOM)',
    'IT Workshop',
  ],
  S3: [
    'GAMAT301 - Mathematics for Computer and Information Science 3 (BSC)',
    'PCCST302 - Theory of Computation (PCC)',
    'PCCST303 - Data Structures and Algorithms (PCC)',
    'PBCST304 - Object Oriented Programming (ESC)',
    'GAEST305 - Digital Electronics and Logic Design (ESC)',
    'UCHUT346 - Economics for Engineers (HSC)',
    'UCHUT347 - Engineering Ethics and Sustainable Development (HSC)',
    'PCCSL307 - Data Structures Lab (PCC)',
    'PCCSL308 - Digital Lab (PCC)',
  ],
  S4: [
    'GAMAT401 - Mathematics for Computer and Information Science 4 (BSC)',
    'PCCST402 - Database Management Systems (PCC)',
    'PCCST403 - Operating Systems (PCC)',
    'PBCST404 - Computer Organization and Architecture (ESC)',
    'PECST411 - Software Engineering (PEC)',
    'PECST412 - Pattern Recognition (PEC)',
    'PECST413 - Functional Programming (PEC)',
    'PECST414 - Coding Theory (PEC)',
    'PECST415 - VLSI Design (PEC)',
    'PECST416 - Signals and Systems (PEC)',
    'PECST417 - Soft Computing (PEC)',
    'PECST418 - Computational Geometry (PEC)',
    'PECST419 - Cyber Ethics, Privacy and Legal Issues (PEC)',
    'PECST495 - Advanced Data Structures (PEC)',
    'UCHUT347 - Engineering Ethics and Sustainable Development (HSC)',
    'PCCSL407 - Operating Systems Lab (PCC)',
    'PCCSL408 - DBMS Lab (PCC)',
  ],
  S5: [
    'PCCST501 - Computer Networks (PCC)',
    'PCCST502 - Design and Analysis of Algorithms (PCC)',
    'PCCST503 - Machine Learning (PCC)',
    'PBCST504 - Microcontrollers (ESC)',
    'PECST521 - Software Project Management (PEC)',
    'PECST522 - Artificial Intelligence (PEC)',
    'PECST523 - Data Analytics (PEC)',
    'PECST524 - Data Compression (PEC)',
    'PECST525 - Data Mining (PEC)',
    'PECST526 - Digital Signal Processing (PEC)',
    'PECST527 - Computer Graphics and Multimedia (PEC)',
    'PECST528 - Advanced Computer Architecture (PEC)',
    'PECST595 - Advanced Graph Algorithms (PEC)',
    'PCCSL507 - Networks Lab (PCC)',
    'PCCSL508 - Machine Learning Lab (PCC)',
  ],
  S6: [
    'PCCST601 - Compiler Design (PCC)',
    'PCCST602 - Advanced Computing Systems (PCC)',
    'PBCST604 - Fundamentals of Cyber Security (ESC)',
    'PECST631 - Software Testing (PEC)',
    'PECST632 - Deep Learning (PEC)',
    'PECST633 - Wireless and Mobile Computing (PEC)',
    'PECST634 - Advanced Database Systems (PEC)',
    'PECST635 - Cloud Computing (PEC)',
    'PECST636 - Digital Image Processing (PEC)',
    'PECST637 - Fundamentals of Cryptography (PEC)',
    'PECST638 - Quantum Computing (PEC)',
    'PECST639 - Randomized Algorithms (PEC)',
    'PECST695 - Mobile Application Development (PEC)',
    'OECST611 - Data Structures (OEC)',
    'OECST612 - Data Communication (OEC)',
    'OECST613 - Foundations of Cryptography (OEC)',
    'OECST614 - Machine Learning for Engineers (OEC)',
    'OECST615 - Object Oriented Programming (OEC)',
    'PCCSL607 - Systems Lab (PCC)',
  ],
  S7: [
    'PECST741 - Formal Methods in Software Engineering (PEC)',
    'PECST742 - Web Programming (PEC)',
    'PECST743 - Bioinformatics (PEC)',
    'PECST744 - Information Security (PEC)',
    'PECST745 - Computer Vision (PEC)',
    'PECST746 - Embedded Systems (PEC)',
    'PECST747 - Blockchain and Cryptocurrencies (PEC)',
    'PECST748 - Real Time Systems (PEC)',
    'PECST749 - Approximation Algorithms (PEC)',
    'PECST751 - Advanced Computer Networks (PEC)',
    'PECST752 - Responsible Artificial Intelligence (PEC)',
    'PECST753 - Fuzzy Systems (PEC)',
    'PECST753 - Game Theory and Mechanism Design (PEC)',
    'PECST754 - Digital Forensics (PEC)',
    'PECST755 - Internet of Things (PEC)',
    'PECST757 - High Performance Computing (PEC)',
    'PECST758 - Programming Languages (PEC)',
    'PECST759 - Parallel Algorithms (PEC)',
    'PECST785 - Algorithms for Data Science (PEC)',
    'PECST795 - Topics in Theoretical Computer Science (PEC)',
    'OECST721 - Cyber Security (OEC)',
    'OECST722 - Cloud Computing (OEC)',
    'OECST723 - Software Engineering (OEC)',
    'OECST724 - Computer Networks (OEC)',
    'OECST725 - Mobile Application Development (OEC)',
  ],
  S8: [
    'PECST861 - Software Architectures (PEC)',
    'PECST862 - Natural Language Processing (PEC)',
    'PECST863 - Topics in Security (PEC)',
    'PECST864 - Computational Complexity (PEC)',
    'PECST865 - Next Generation Interaction Design (PEC)',
    'PECST866 - Speech and Audio Processing (PEC)',
    'PECST867 - Storage Systems (PEC)',
    'PECST868 - Prompt Engineering (PEC)',
    'PECST869 - Computational Number Theory (PEC)',
    'OECST831 - Introduction to Algorithms (OEC)',
    'OECST832 - Web Programming (OEC)',
    'OECST833 - Software Testing (OEC)',
    'OECST834 - Internet of Things (OEC)',
    'OECST835 - Computer Graphics (OEC)',
  ],
};

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const SEARCH_MAX_LENGTH = 200; // M13 — prevent catastrophic-backtracking regex via long inputs
const LIMIT_MAX = 100;         // M14 — prevent full-table dumps via ?limit=1000000


const buildResourceQuery = ({ semester, isPinned, subject, type, search } = {}) => {
  const query = {};
  if (typeof semester === 'string' && semester.trim()) query.semester = semester.trim();
  if (typeof subject === 'string' && subject.trim()) query.subject = { $eq: subject.trim() };
  if (typeof type === 'string' && type.trim()) query.type = type.trim();
  // M15 — only accept the exact string 'true' or boolean true; ignore operator-injection attempts
  if (isPinned === 'true' || isPinned === true) query.isPinned = true;

  if (typeof search === 'string' && search.trim()) {
    // M13 — enforce length cap before constructing any RegExp object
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
    const { limit, page } = req.query;
    const query = buildResourceQuery(req.query);

    const parsedLimit = Math.min(parseInt(limit, 10) || LIMIT_MAX, LIMIT_MAX);
    const parsedPage = Math.max(parseInt(page, 10) || 1, 1);
    const skip = (parsedPage - 1) * parsedLimit;

    const [resources, total] = await Promise.all([
      Resource.find(query)
        .sort({ isPinned: -1, createdAt: -1 })
        .skip(skip)
        .limit(parsedLimit),
      Resource.countDocuments(query)
    ]);

    // Strip internal storage fields from public metadata responses.
    // Authenticated file access goes through /resources/:id/file-url which generates signed URLs.
    const sanitizedResources = resources.map(doc => {
      const obj = doc.toObject();
      delete obj.fileUrl;
      return obj;
    });

    // If pagination params are explicitly passed, return paginated format, else flat array for backward compatibility
    if (page || limit) {
      res.json({
        resources: sanitizedResources,
        total,
        page: parsedPage,
        pages: Math.ceil(total / parsedLimit),
      });
    } else {
      res.json(sanitizedResources);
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
      if (resource.fileUrl) {
        return res.redirect(resource.fileUrl);
      }
      res.status(400);
      throw new Error('Missing file reference');
    }

    const { stream, contentType, contentLength } = await getFileObject(resource.storageKey);

    if (res.destroyed || res.writableEnded) {
      if (typeof stream?.destroy === 'function') stream.destroy();
      return;
    }

    res.setHeader('Content-Type', contentType || 'application/pdf');
    res.setHeader('Content-Disposition', 'inline');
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
  const type = (rawType || 'notes').toLowerCase().trim();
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

  if (!semester || typeof semester !== 'string' || !VALID_SEMESTERS.includes(semester)) {
    const err = new Error(`Invalid semester. Must be one of: ${VALID_SEMESTERS.join(', ')}`);
    err.statusCode = 400;
    throw err;
  }
  if (!VALID_TYPES.includes(type)) {
    const err = new Error(`Invalid type. Must be one of: ${VALID_TYPES.join(', ')}`);
    err.statusCode = 400;
    throw err;
  }
  if (!subject || typeof subject !== 'string' || !subject.trim()) {
    const err = new Error('Subject is required');
    err.statusCode = 400;
    throw err;
  }
  if (SEMESTER_SUBJECTS[semester]?.length > 0 && !SEMESTER_SUBJECTS[semester].includes(subject)) {
    const err = new Error(`Invalid subject for ${semester}. Must be one of the predefined subjects.`);
    err.statusCode = 400;
    throw err;
  }

  return { cleanTitle, cleanDescription, semester, subject, type };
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

    // ── 5b. Magic byte check — prevents MIME type spoofing (H7) ──────────────
    if (!validatePdfMagicBytes(file.buffer)) {
      res.status(400);
      throw new Error('File content does not match PDF format');
    }

    // ── 5c. Malware scan (H9) ─────────────────────────────────────────────────
    try {
      await scanBuffer(file.buffer);
    } catch (scanErr) {
      res.status(400);
      throw new Error(scanErr.message);
    }

    // ── 5d. Prevent Student PYQ uploads via NLP check ─────────────────────────
    await assertNotStudentPYQ(file.buffer, !!req.user);

    // ── 6. File size guard ────────────────────────────────────────────────────
    const isVercel = process.env.VERCEL === '1' || Boolean(process.env.VERCEL_ENV);
    const MAX_BYTES = isVercel ? 4 * 1024 * 1024 : 10 * 1024 * 1024; // 4 MB on Vercel serverless, 10 MB elsewhere
    if (file.size > MAX_BYTES) {
      res.status(400);
      throw new Error(`File size must not exceed ${isVercel ? 4 : 10} MB`);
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
      console.error('[Backblaze B2] Upload error:', b2Err);
      res.status(500);
      throw new Error('File upload to storage failed. Please try again.');
    }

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
      uploadedBy: req.firebaseUser?.uid || req.user?._id?.toString() || 'authenticated',
    });

    // Clear cache to reflect new upload
    clearCache('/resources');

    res.status(201).json(resource);
  } catch (error) {
    next(error);
  }
};

// ── @desc    Register a direct-to-B2 uploaded resource (up to 30 MB) ───────
// ── @route   POST /api/resources/direct                                    ────
// ── @access  Authenticated admin or Firebase user                           ────
const registerDirectResource = async (req, res, next) => {
  try {
    const { title, description, semester, subject, type: rawType, storageKey } = req.body;
    const meta = validateResourceMetadata({ title, description, semester, subject, rawType });

    const verified = await verifyUploadedPdfObject(storageKey, MAX_DIRECT_UPLOAD_BYTES);

    const needsBufferCheck = process.env.NODE_CLAMSCAN_ENABLED === 'true' || !req.user;
    if (needsBufferCheck) {
      try {
        const buffer = await getFileBuffer(storageKey);
        await scanBuffer(buffer);
        await assertNotStudentPYQ(buffer, !!req.user);
      } catch (checkErr) {
        await deleteStorageAsset(storageKey, null);
        res.status(checkErr.statusCode || 400);
        throw new Error(checkErr.message);
      }
    }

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
      uploadedBy: req.firebaseUser?.uid || req.user?._id?.toString() || 'authenticated',
    });

    clearCache('/resources');
    res.status(201).json(resource);
  } catch (error) {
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

    // ── Audit log — record deletion before it executes (H5) ─────────────────────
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

    const student = await Student.findOne({ firebaseUid: req.student.firebaseUid });
    if (!student) {
      res.status(404);
      throw new Error('Student not found');
    }

    if (!Array.isArray(student.savedResources)) {
      student.savedResources = [];
    }

    const isBookmarked = student.savedResources.some(id => id.toString() === resource._id.toString());

    if (isBookmarked) {
      student.savedResources = student.savedResources.filter(id => id.toString() !== resource._id.toString());
    } else {
      student.savedResources.push(resource._id);
    }

    await student.save();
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
        select: '-fileUrl',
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
      .select('-fileUrl')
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

    const { stream, contentType } = await getThumbnailObject(key);

    // Client may have disconnected while we fetched from storage
    if (res.destroyed || res.writableEnded) {
      if (typeof stream?.destroy === 'function') stream.destroy();
      return;
    }

    res.setHeader('Content-Type', contentType);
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

// ── @desc    Generate a presigned Backblaze B2 upload URL (up to 30 MB) ──────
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
      throw new Error('File size must be between 1 byte and 30 MB');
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
      const parsedYear = parseInt(year, 10);
      if (isNaN(parsedYear)) {
        res.status(400);
        throw new Error('Valid year is required');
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
    const presigned = await getPresignedUploadUrl(storageKey, 'application/pdf', 300);

    res.json(presigned);
  } catch (error) {
    next(error);
  }
};

export {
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
  registerDirectResource,
};
