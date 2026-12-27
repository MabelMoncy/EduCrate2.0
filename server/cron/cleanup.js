/**
 * cron/cleanup.js
 *
 * Scheduled background job that permanently removes soft-deleted Resources and PYQs
 * from Backblaze B2 (physical file & thumbnail) and MongoDB (database record).
 *
 * Runs every day at 3:00 AM. Only processes records where:
 *  - isDeleted === true
 *  - updatedAt is older than 24 hours (grace period for accidental-delete recovery)
 */

import cron from 'node-cron';
import Resource from '../models/Resource.js';
import PYQ from '../models/PYQ.js';
import Syllabus from '../models/Syllabus.js';
import Student from '../models/Student.js';
import { deleteStorageAsset } from '../lib/storageService.js';

export const cleanupSoftDeletedRecords = async () => {
  const cutoff = new Date(Date.now() - 24 * 60 * 60 * 1000); // 24 hours ago

  try {
    // ── Resources ────────────────────────────────────────────────────────────
    const deletedResources = await Resource.find({
      isDeleted: true,
      updatedAt: { $lte: cutoff },
    });

    let resourceCount = 0;
    const purgedResourceIds = [];
    for (const resource of deletedResources) {
      if (resource.storageKey) {
        await deleteStorageAsset(resource.storageKey, resource.thumbnailKey);
      }
      await Resource.deleteOne({ _id: resource._id });
      purgedResourceIds.push(resource._id);
      resourceCount++;
    }

    if (purgedResourceIds.length > 0) {
      await Student.updateMany(
        { savedResources: { $in: purgedResourceIds } },
        { $pull: { savedResources: { $in: purgedResourceIds } } }
      );
    }

    // ── PYQs ─────────────────────────────────────────────────────────────────
    const deletedPYQs = await PYQ.find({
      isDeleted: true,
      updatedAt: { $lte: cutoff },
    });

    let pyqCount = 0;
    const purgedPyqIds = [];
    for (const pyq of deletedPYQs) {
      if (pyq.storageKey) {
        await deleteStorageAsset(pyq.storageKey, pyq.thumbnailKey);
      }
      await PYQ.deleteOne({ _id: pyq._id });
      purgedPyqIds.push(pyq._id);
      pyqCount++;
    }

    if (purgedPyqIds.length > 0) {
      await Student.updateMany(
        { savedPYQs: { $in: purgedPyqIds } },
        { $pull: { savedPYQs: { $in: purgedPyqIds } } }
      );
    }

    // ── Syllabi ──────────────────────────────────────────────────────────────
    const deletedSyllabi = await Syllabus.find({
      isDeleted: true,
      updatedAt: { $lte: cutoff },
    });

    let syllabusCount = 0;
    for (const syllabus of deletedSyllabi) {
      if (syllabus.storageKey) {
        await deleteStorageAsset(syllabus.storageKey, syllabus.thumbnailKey);
      }
      await Syllabus.deleteOne({ _id: syllabus._id });
      syllabusCount++;
    }

    return { success: true, resourceCount, pyqCount, syllabusCount };

  } catch (error) {
    console.error('[CRON] Cleanup job error:', error.message);
    return { success: false, error: error.message };
  }
};

/**
 * Initialises the scheduled cleanup job.
 * Schedule: every day at 3:00 AM ('0 3 * * *')
 */
export const initCronJobs = () => {
  cron.schedule('0 3 * * *', cleanupSoftDeletedRecords, {
    timezone: 'Asia/Kolkata', // IST
  });
};
