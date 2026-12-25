import mongoose from 'mongoose';
import Student from '../models/Student.js';
import { getBucketStorageStats } from '../lib/storageService.js';
import { admin, isFirebaseAdminReady } from '../lib/firebaseAdmin.js';

const B2_FREE_LIMIT_BYTES = 10 * 1024 * 1024 * 1024; // 10 GB
const MONGO_M0_LIMIT_BYTES = 512 * 1024 * 1024; // 512 MB (dataSize + indexSize)
const FIREBASE_AUTH_FREE_MAU_LIMIT = 50000; // Spark plan 50,000 MAUs
const FIREBASE_FIRESTORE_FREE_LIMIT_BYTES = 1024 * 1024 * 1024; // 1 GiB

const CACHE_TTL_MS = 60 * 1000;
let cachedStats = null;
let cachedAt = 0;

async function countFirebaseAuthUsers() {
  if (!isFirebaseAdminReady()) {
    return null;
  }
  let count = 0;
  let nextPageToken;
  do {
    const result = await admin.auth().listUsers(1000, nextPageToken);
    count += result.users.length;
    nextPageToken = result.pageToken;
  } while (nextPageToken);
  return count;
}

/**
 * @desc    Get accurate split-by-split storage statistics for Backblaze B2, MongoDB Atlas, and Firebase
 * @route   GET /api/admin/storage-stats
 * @access  Admin
 */
export const getAdminStorageStats = async (req, res, next) => {
  try {
    const forceRefresh = req.query.refresh === 'true';
    if (!forceRefresh && cachedStats && Date.now() - cachedAt < CACHE_TTL_MS) {
      return res.json(cachedStats);
    }

    const [b2Result, mongoResult, firebaseUsersResult, studentCountResult] = await Promise.allSettled([
      getBucketStorageStats(),
      mongoose.connection.readyState === 1
        ? mongoose.connection.db.command({ dbStats: 1 })
        : Promise.reject(new Error('MongoDB not connected')),
      countFirebaseAuthUsers(),
      Student.countDocuments(),
    ]);

    const backblaze =
      b2Result.status === 'fulfilled'
        ? {
            ...b2Result.value,
            limitBytes: B2_FREE_LIMIT_BYTES,
            error: null,
          }
        : {
            totalBytes: 0,
            totalObjects: 0,
            pdfCount: 0,
            pdfBytes: 0,
            thumbnailCount: 0,
            thumbnailBytes: 0,
            otherCount: 0,
            otherBytes: 0,
            limitBytes: B2_FREE_LIMIT_BYTES,
            error: b2Result.reason?.message || 'Failed to query Backblaze B2',
          };

    const mongoStats = mongoResult.status === 'fulfilled' ? mongoResult.value : null;
    const mongoDataSize = Number(mongoStats?.dataSize) || 0;
    const mongoIndexSize = Number(mongoStats?.indexSize) || 0;
    const mongoStorageSize = Number(mongoStats?.storageSize) || 0;
    const mongodb =
      mongoResult.status === 'fulfilled'
        ? {
            usedBytes: mongoDataSize + mongoIndexSize,
            dataSizeBytes: mongoDataSize,
            indexSizeBytes: mongoIndexSize,
            storageSizeBytes: mongoStorageSize,
            collections: Number(mongoStats?.collections) || 0,
            documents: Number(mongoStats?.objects) || 0,
            limitBytes: MONGO_M0_LIMIT_BYTES,
            error: null,
          }
        : {
            usedBytes: 0,
            dataSizeBytes: 0,
            indexSizeBytes: 0,
            storageSizeBytes: 0,
            collections: 0,
            documents: 0,
            limitBytes: MONGO_M0_LIMIT_BYTES,
            error: mongoResult.reason?.message || 'Failed to query MongoDB stats',
          };

    const studentDocsCount = studentCountResult.status === 'fulfilled' ? studentCountResult.value : 0;
    const firebaseAuthUsers =
      firebaseUsersResult.status === 'fulfilled' && firebaseUsersResult.value !== null
        ? firebaseUsersResult.value
        : studentDocsCount;

    const firebase = {
      mode: 'auth-only',
      storageUsedBytes: 0,
      firestoreLimitBytes: FIREBASE_FIRESTORE_FREE_LIMIT_BYTES,
      authUsersCount: firebaseAuthUsers,
      authLimitMau: FIREBASE_AUTH_FREE_MAU_LIMIT,
      adminSdkReady: isFirebaseAdminReady(),
      error:
        firebaseUsersResult.status === 'rejected'
          ? firebaseUsersResult.reason?.message || 'Failed to query Firebase Auth'
          : null,
    };

    const payload = {
      generatedAt: new Date().toISOString(),
      backblaze,
      mongodb,
      firebase,
    };

    cachedStats = payload;
    cachedAt = Date.now();

    return res.json(payload);
  } catch (error) {
    return next(error);
  }
};

