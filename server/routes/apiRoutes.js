import express from 'express';
import mongoose from 'mongoose';
import rateLimit from 'express-rate-limit';
import {
  getResources,
  getResourceFileUrl,
  streamResourceFile,
  uploadResource,
  deleteResource,
  updateResourcePin,
  getThumbnail,
  createPresignedUpload,
  createPresignedUploadBatch,
  registerDirectResource,
  registerDirectResourcesBatch,
  toggleBookmark,
  getMyBookmarks,
  getMyUploads,
} from '../controllers/resourceController.js';
import { loginAdmin, loginAdminWithGoogle, logoutAdmin, getAdminSession } from '../controllers/authController.js';
import { protectAdmin } from '../middlewares/authMiddleware.js';
import { protectAdminOrUser, protectUser } from '../middlewares/protectUser.js';
import { protectStudent } from '../middlewares/protectStudent.js';
import upload from '../middlewares/uploadMiddleware.js';
import { cacheMiddleware } from '../lib/cache.js';

import {
  uploadPYQ,
  registerStudentDirectPYQ,
  registerAdminDirectPYQ,
  registerStudentDirectPYQBatch,
  registerAdminDirectPYQBatch,
  listPYQs,
  deletePYQ,
  getPYQViewUrl,
  streamPYQFile,
  getPendingPYQs,
  getMyPYQUploads,
  approvePYQ,
  rejectPYQ,
  updatePYQPin,
  togglePYQBookmark,
  getMyPYQBookmarks,
} from '../controllers/pyqController.js';
import { getMyNotifications, markNotificationRead } from '../controllers/notificationController.js';
import { triggerCleanup } from '../controllers/cronController.js';
import { submitFeedback } from '../controllers/feedbackController.js';
import {
  getMyProfile,
  updateMyProfile,
  revokeMySessions,
  deleteMyAccount,
} from '../controllers/studentController.js';
import { getAdminStorageStats } from '../controllers/adminController.js';
import {
  listSyllabi,
  getSyllabusFileUrl,
  streamSyllabusFile,
  uploadSyllabus,
  createSyllabusPresignedUpload,
  createSyllabusPresignedUploadBatch,
  registerDirectSyllabus,
  registerDirectSyllabusBatch,
  deleteSyllabus,
} from '../controllers/syllabusController.js';

const router = express.Router();

// Validate MongoDB ObjectId parameters early to avoid CastError 500s
router.param('id', (req, res, next, id) => {
  if (!mongoose.isValidObjectId(id)) {
    res.status(400);
    return next(new Error('Invalid ID format'));
  }
  return next();
});

const accountActionLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 10,
  message: { message: 'Too many account requests. Please try again later.' },
  standardHeaders: true,
  legacyHeaders: false,
});

// ── Student Auth & Account Settings Routes ─────────────────────────────────
router.get('/students/me', protectStudent, getMyProfile);
router.patch('/students/me', accountActionLimiter, protectStudent, updateMyProfile);
router.post('/students/me/revoke-sessions', accountActionLimiter, protectStudent, revokeMySessions);
router.delete('/students/me', accountActionLimiter, protectStudent, deleteMyAccount);

const loginLimiter = rateLimit({
  windowMs: 10 * 60 * 1000, // 10 minutes
  max: 5,
  message: 'Too many login attempts. Please try again later.',
  standardHeaders: true,
  legacyHeaders: false,
});

const uploadRateLimit = rateLimit({
  windowMs: 10 * 60 * 1000, // 10 minutes
  max: 50,                   // Supports multi-file bulk notes/PYQ batches (up to 10 PDFs/batch) while preventing abuse
  message: { message: 'Too many upload attempts from this IP. Please try again in 10 minutes.' },
  standardHeaders: true,
  legacyHeaders: false,
});

const perUserUploadLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 60,
  skip: (req) => !req.firebaseUser?.uid || Boolean(req.user && req.headers?.['x-admin-upload'] === 'true'),
  keyGenerator: (req) => `uid:${req.firebaseUser?.uid || 'anon'}`,
  message: { message: 'Too many uploads for your account. Please try again later.' },
  standardHeaders: true,
  legacyHeaders: false,
});

const syllabusUploadRateLimit = rateLimit({
  windowMs: 10 * 60 * 1000, // 10 minutes
  max: 60,                   // Supports admin bulk syllabus uploads (up to 10 PDFs/batch)
  message: { message: 'Too many syllabus upload attempts. Please try again in 10 minutes.' },
  standardHeaders: true,
  legacyHeaders: false,
});

const feedbackLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 5,                    // 5 feedback submissions per 15 min per IP
  message: 'Too many feedback submissions. Please try again later.',
  standardHeaders: true,
  legacyHeaders: false,
});

router.post('/auth/login', loginLimiter, loginAdmin);
router.post('/auth/google-admin', loginLimiter, loginAdminWithGoogle);
router.post('/auth/logout', logoutAdmin);
router.get('/auth/me', protectAdmin, getAdminSession);
router.post('/feedback', feedbackLimiter, submitFeedback);

const resourcesCache = cacheMiddleware(300);

router.route('/resources')
  .get(resourcesCache, getResources)                                                          // public catalogue metadata; files still require auth
  .post(uploadRateLimit, protectAdminOrUser, perUserUploadLimiter, upload.single('file'), uploadResource);

router.post('/resources/direct', uploadRateLimit, protectAdminOrUser, perUserUploadLimiter, registerDirectResource);
router.post('/resources/direct-batch', uploadRateLimit, protectAdminOrUser, perUserUploadLimiter, registerDirectResourcesBatch);

router.route('/resources/:id')
  .delete(protectAdminOrUser, deleteResource);

router.patch('/resources/:id/pin', protectAdmin, updateResourcePin);
router.get('/resources/:id/file-url', protectAdminOrUser, getResourceFileUrl); // signed file URLs require authentication
router.get('/resources/:id/stream', protectAdminOrUser, streamResourceFile);
router.post('/storage/presign-upload', uploadRateLimit, protectAdminOrUser, perUserUploadLimiter, createPresignedUpload);
router.post('/storage/presign-upload-batch', uploadRateLimit, protectAdminOrUser, perUserUploadLimiter, createPresignedUploadBatch);
router.get('/storage/thumbnail', getThumbnail); // cached public thumbnails

const pyqCache = cacheMiddleware(300);

// ── PYQ Routes ─────────────────────────────────────────────────────────────
router.route('/pyq')
  .get(pyqCache, listPYQs)
  .post(uploadRateLimit, protectAdminOrUser, perUserUploadLimiter, upload.single('file'), uploadPYQ);

router.post('/pyq/direct', uploadRateLimit, protectUser, perUserUploadLimiter, registerStudentDirectPYQ);
router.post('/pyq/admin/direct', uploadRateLimit, protectAdmin, registerAdminDirectPYQ);
router.post('/pyq/direct-batch', uploadRateLimit, protectUser, perUserUploadLimiter, registerStudentDirectPYQBatch);
router.post('/pyq/admin/direct-batch', uploadRateLimit, protectAdmin, registerAdminDirectPYQBatch);

router.get('/pyq/pending', protectAdmin, getPendingPYQs);
router.patch('/pyq/:id/approve', protectAdmin, approvePYQ);
router.patch('/pyq/:id/reject', protectAdmin, rejectPYQ);
router.patch('/pyq/:id/pin', protectAdmin, updatePYQPin);
router.delete('/pyq/:id', protectAdminOrUser, deletePYQ);
router.get('/pyq/:id/view-url', protectAdminOrUser, getPYQViewUrl);
router.get('/pyq/:id/stream', protectAdminOrUser, streamPYQFile);

// ── Syllabus Routes (admin-only uploads, per semester S1–S8) ───────────────
const syllabusCache = cacheMiddleware(300);

router.route('/syllabus')
  .get(syllabusCache, listSyllabi)
  .post(syllabusUploadRateLimit, protectAdmin, upload.single('file'), uploadSyllabus);

router.post('/syllabus/presign-upload', syllabusUploadRateLimit, protectAdmin, createSyllabusPresignedUpload);
router.post('/syllabus/presign-upload-batch', syllabusUploadRateLimit, protectAdmin, createSyllabusPresignedUploadBatch);
router.post('/syllabus/direct', syllabusUploadRateLimit, protectAdmin, registerDirectSyllabus);
router.post('/syllabus/direct-batch', syllabusUploadRateLimit, protectAdmin, registerDirectSyllabusBatch);

router.delete('/syllabus/:id', protectAdmin, deleteSyllabus);
router.get('/syllabus/:id/file-url', protectAdminOrUser, getSyllabusFileUrl);
router.get('/syllabus/:id/stream', protectAdminOrUser, streamSyllabusFile);

// ── Library Routes (Bookmarks / Uploads / PYQs) ────────────────────────────
router.post('/resources/:id/bookmark', protectStudent, toggleBookmark);
router.post('/pyq/:id/bookmark', protectStudent, togglePYQBookmark);
router.get('/students/me/bookmarks', protectStudent, getMyBookmarks);
router.get('/students/me/pyq-bookmarks', protectStudent, getMyPYQBookmarks);
router.get('/resources/me/uploads', protectUser, getMyUploads); // Firebase user only
router.get('/pyqs/me/uploads', protectUser, getMyPYQUploads);

// ── Notification Routes ────────────────────────────────────────────────────
router.get('/students/me/notifications', protectUser, getMyNotifications);
router.patch('/students/me/notifications/:id/read', protectUser, markNotificationRead);

// ── Admin Stats Routes ─────────────────────────────────────────────────────
router.get('/admin/storage-stats', protectAdmin, getAdminStorageStats);

// ── Cron & Automated Maintenance Routes ──────────────────────────────────
router.route('/cron/cleanup')
  .get(triggerCleanup)
  .post(triggerCleanup);

// Health check — standard uptime/readiness probe
router.get('/health', (req, res) => {
  const isProd = process.env.NODE_ENV === 'production';
  res.json({
    status: 'ok',
    message: 'EduCrate API is running',
    timestamp: new Date().toISOString(),
    uptime: Math.floor(process.uptime()),
    // Don't expose version or env in production — useful recon for attackers
    ...(isProd ? {} : {
      env: process.env.NODE_ENV || 'development',
      version: process.env.npm_package_version || '1.0.0',
    }),
  });
});

export default router;
