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
import { loginAdmin, loginAdminWithGoogle, logoutAdmin } from '../controllers/authController.js';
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
} from '../controllers/pyqController.js';
import { getMyNotifications, markNotificationRead } from '../controllers/notificationController.js';
import { triggerCleanup } from '../controllers/cronController.js';
import { submitFeedback } from '../controllers/feedbackController.js';
import { updateMyProfile } from '../controllers/studentController.js';
import { getAdminStorageStats } from '../controllers/adminController.js';

const router = express.Router();

// Validate MongoDB ObjectId parameters early to avoid CastError 500s
router.param('id', (req, res, next, id) => {
  if (!mongoose.isValidObjectId(id)) {
    res.status(400);
    return next(new Error('Invalid ID format'));
  }
  return next();
});

// ── Student Auth Route ─────────────────────────────────────────────────────
router.get('/students/me', protectStudent, (req, res) => {
  const s = req.student;
  res.json({
    _id: s._id,
    firebaseUid: s.firebaseUid,
    email: s.email,
    displayName: s.displayName,
    institution: s.institution,
    photoURL: s.photoURL,
    createdAt: s.createdAt,
  });
});

router.patch('/students/me', protectStudent, updateMyProfile);

const loginLimiter = rateLimit({
  windowMs: 10 * 60 * 1000, // 10 minutes
  max: 5,
  message: 'Too many login attempts. Please try again later.',
  standardHeaders: true,
  legacyHeaders: false,
});

const uploadRateLimit = rateLimit({
  windowMs: 10 * 60 * 1000, // 10 minutes
  max: 25,                   // Supports multi-file bulk notes batches (up to 5 PDFs/batch) while preventing abuse
  message: { message: 'Too many upload attempts from this IP. Please try again in 10 minutes.' },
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
router.post('/feedback', feedbackLimiter, submitFeedback);

const resourcesCache = cacheMiddleware(300);

router.route('/resources')
  .get(resourcesCache, getResources)                                                          // public catalogue metadata; files still require auth
  .post(uploadRateLimit, protectAdminOrUser, upload.single('file'), uploadResource);

router.post('/resources/direct', uploadRateLimit, protectAdminOrUser, registerDirectResource);
router.post('/resources/direct-batch', uploadRateLimit, protectAdminOrUser, registerDirectResourcesBatch);

router.route('/resources/:id')
  .delete(protectAdminOrUser, deleteResource);

router.patch('/resources/:id/pin', protectAdmin, updateResourcePin);
router.get('/resources/:id/file-url', protectAdminOrUser, getResourceFileUrl); // signed file URLs require authentication
router.get('/resources/:id/stream', protectAdminOrUser, streamResourceFile);
router.post('/storage/presign-upload', uploadRateLimit, protectAdminOrUser, createPresignedUpload);
router.post('/storage/presign-upload-batch', uploadRateLimit, protectAdminOrUser, createPresignedUploadBatch);
router.get('/storage/thumbnail', getThumbnail); // cached public thumbnails

const pyqCache = cacheMiddleware(300);

// ── PYQ Routes ─────────────────────────────────────────────────────────────
router.route('/pyq')
  .get(pyqCache, listPYQs)
  .post(uploadRateLimit, protectAdminOrUser, upload.single('file'), uploadPYQ);

router.post('/pyq/direct', uploadRateLimit, protectUser, registerStudentDirectPYQ);
router.post('/pyq/admin/direct', uploadRateLimit, protectAdmin, registerAdminDirectPYQ);
router.post('/pyq/direct-batch', uploadRateLimit, protectUser, registerStudentDirectPYQBatch);
router.post('/pyq/admin/direct-batch', uploadRateLimit, protectAdmin, registerAdminDirectPYQBatch);

router.get('/pyq/pending', protectAdmin, getPendingPYQs);
router.patch('/pyq/:id/approve', protectAdmin, approvePYQ);
router.patch('/pyq/:id/reject', protectAdmin, rejectPYQ);
router.patch('/pyq/:id/pin', protectAdmin, updatePYQPin);
router.delete('/pyq/:id', protectAdminOrUser, deletePYQ);
router.get('/pyq/:id/view-url', protectAdminOrUser, getPYQViewUrl);
router.get('/pyq/:id/stream', protectAdminOrUser, streamPYQFile);

// ── Library Routes (Bookmarks / Uploads / PYQs) ────────────────────────────
router.post('/resources/:id/bookmark', protectStudent, toggleBookmark);
router.get('/students/me/bookmarks', protectStudent, getMyBookmarks);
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
