import Student from '../models/Student.js';
import Resource from '../models/Resource.js';
import PYQ from '../models/PYQ.js';
import Notification from '../models/Notification.js';
import AuditLog from '../models/AuditLog.js';
import { admin, isFirebaseAdminReady } from '../lib/firebaseAdmin.js';
import { clearCache } from '../lib/cache.js';
import { stripHtml } from '../lib/sanitizer.js';

const VALID_SEMESTERS = new Set(['', 'S1', 'S2', 'S3', 'S4', 'S5', 'S6', 'S7', 'S8']);
const VALID_BRANCHES = new Set([
  '',
  'Computer Science & Engineering (CSE)',
  'Computer Science & Engineering',
  'Computer Science',
  'CSE',
]);
const RECENT_AUTH_WINDOW_SECONDS = 5 * 60; // 5 minutes

const isSafeHttpsUrl = (value) => {
  if (typeof value !== 'string' || !value.trim()) return false;
  try {
    const parsed = new URL(value.trim());
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
};

const formatStudentProfile = (student, firebaseUser = null) => ({
  _id: student._id,
  firebaseUid: student.firebaseUid,
  email: student.email,
  displayName: student.displayName,
  institution: student.institution || '',
  branch: student.branch || '',
  currentSemester: student.currentSemester || '',
  photoURL: student.photoURL || '',
  useAvatarPhoto: student.useAvatarPhoto !== false,
  preferences: {
    showPublicAttribution: Boolean(student.preferences?.showPublicAttribution),
  },
  lastLoginAt: student.lastLoginAt || student.updatedAt || student.createdAt,
  createdAt: student.createdAt,
  ...(firebaseUser
    ? {
        sessionInfo: {
          emailVerified: firebaseUser.email_verified === true,
          provider: firebaseUser.firebase?.sign_in_provider || 'google.com',
          authTime: firebaseUser.auth_time ? Number(firebaseUser.auth_time) : null,
        },
      }
    : {}),
});

export const getMyProfile = async (req, res, next) => {
  try {
    if (!req.student) {
      res.status(401);
      throw new Error('Not authorized');
    }

    const updates = {};
    const tokenPicture = req.firebaseUser?.picture;
    if (isSafeHttpsUrl(tokenPicture) && tokenPicture !== req.student.photoURL) {
      updates.photoURL = tokenPicture;
    }

    const lastLoginMs = req.student.lastLoginAt ? new Date(req.student.lastLoginAt).getTime() : 0;
    if (!lastLoginMs || Date.now() - lastLoginMs > 5 * 60 * 1000) {
      updates.lastLoginAt = new Date();
    }

    let student = req.student;
    if (Object.keys(updates).length > 0 && req.student._id) {
      try {
        const synced = await Student.findByIdAndUpdate(
          req.student._id,
          updates,
          { new: true }
        );
        if (synced) student = synced;
      } catch {
        // Non-fatal: return current student document if sync fails
      }
    }

    res.json(formatStudentProfile(student, req.firebaseUser));
  } catch (error) {
    next(error);
  }
};

export const updateMyProfile = async (req, res, next) => {
  try {
    const {
      displayName,
      institution,
      branch,
      currentSemester,
      useAvatarPhoto,
      preferences,
    } = req.body || {};

    // We expect the student to be attached by the protectStudent middleware
    if (!req.student) {
      res.status(401);
      throw new Error('Not authorized');
    }

    const updates = {};

    if (displayName !== undefined) {
      if (typeof displayName !== 'string') {
        res.status(400);
        throw new Error('Invalid display name');
      }
      const cleanName = stripHtml(displayName.trim()).substring(0, 100);
      if (!cleanName.trim()) {
        res.status(400);
        throw new Error('Display name cannot be empty');
      }
      updates.displayName = cleanName.trim();
    }

    if (institution !== undefined) {
      if (typeof institution !== 'string') {
        res.status(400);
        throw new Error('Invalid institution name');
      }
      updates.institution = stripHtml(institution.trim()).substring(0, 150);
    }

    if (branch !== undefined) {
      if (typeof branch !== 'string') {
        res.status(400);
        throw new Error('Invalid branch name');
      }
      const cleanBranch = stripHtml(branch.trim()).substring(0, 60);
      if (!VALID_BRANCHES.has(cleanBranch)) {
        res.status(400);
        throw new Error('Only Computer Science & Engineering (CSE) is available right now');
      }
      updates.branch = cleanBranch ? 'Computer Science & Engineering (CSE)' : '';
    }

    if (currentSemester !== undefined) {
      if (typeof currentSemester !== 'string' || !VALID_SEMESTERS.has(currentSemester)) {
        res.status(400);
        throw new Error('Invalid semester selection');
      }
      updates.currentSemester = currentSemester;
    }

    if (useAvatarPhoto !== undefined) {
      if (typeof useAvatarPhoto !== 'boolean') {
        res.status(400);
        throw new Error('Invalid avatar preference');
      }
      updates.useAvatarPhoto = useAvatarPhoto;
    }

    if (preferences !== undefined) {
      if (!preferences || typeof preferences !== 'object' || Array.isArray(preferences)) {
        res.status(400);
        throw new Error('Invalid preferences object');
      }
      if (preferences.showPublicAttribution !== undefined) {
        if (typeof preferences.showPublicAttribution !== 'boolean') {
          res.status(400);
          throw new Error('Invalid attribution preference');
        }
        updates['preferences.showPublicAttribution'] = preferences.showPublicAttribution;
      }
    }

    const updatedStudent = await Student.findByIdAndUpdate(
      req.student._id,
      updates,
      { new: true, runValidators: true }
    );

    if (!updatedStudent) {
      res.status(404);
      throw new Error('Student not found');
    }

    res.json(formatStudentProfile(updatedStudent));
  } catch (error) {
    next(error);
  }
};

export const revokeMySessions = async (req, res, next) => {
  try {
    if (!req.student || !req.firebaseUser) {
      res.status(401);
      throw new Error('Not authorized');
    }

    if (!isFirebaseAdminReady()) {
      res.status(503);
      throw new Error('Authentication service is unavailable');
    }

    await admin.auth().revokeRefreshTokens(req.student.firebaseUid);

    try {
      await AuditLog.create({
        action: 'REVOKE_SESSIONS',
        resourceId: req.student._id,
        resourceTitle: 'Student Session Revocation',
        performedBy: req.student.firebaseUid,
      });
    } catch {
      // Non-fatal: token revocation already succeeded
    }

    res.json({
      message: 'All active sessions have been signed out. Please sign in again.',
      revokedAt: new Date().toISOString(),
    });
  } catch (error) {
    next(error);
  }
};

export const deleteMyAccount = async (req, res, next) => {
  try {
    if (!req.student || !req.firebaseUser) {
      res.status(401);
      throw new Error('Not authorized');
    }

    const { uploadAction = 'anonymize', confirmation } = req.body || {};

    if (confirmation !== 'DELETE') {
      res.status(400);
      throw new Error('Please type DELETE to confirm permanent account deletion.');
    }

    if (uploadAction !== 'anonymize' && uploadAction !== 'delete') {
      res.status(400);
      throw new Error('Invalid upload handling option.');
    }

    const authTime = Number(req.firebaseUser.auth_time || 0);
    const authAgeSeconds = Math.floor(Date.now() / 1000) - authTime;
    if (!authTime || authAgeSeconds > RECENT_AUTH_WINDOW_SECONDS) {
      res.status(403);
      return res.json({
        message: 'For your security, please re-authenticate with Google before deleting your account.',
        code: 'RECENT_AUTH_REQUIRED',
      });
    }

    const uid = req.student.firebaseUid;
    const studentId = req.student._id;

    if (uploadAction === 'delete') {
      await Promise.all([
        Resource.updateMany({ uploadedBy: uid, isDeleted: false }, { $set: { isDeleted: true } }),
        PYQ.updateMany({ uploadedBy: uid, isDeleted: false }, { $set: { isDeleted: true } }),
      ]);
    } else {
      await Promise.all([
        Resource.updateMany({ uploadedBy: uid, isDeleted: false }, { $set: { uploadedBy: 'deleted-user' } }),
        PYQ.updateMany(
          { uploadedBy: uid, status: { $ne: 'published' }, isDeleted: false },
          { $set: { isDeleted: true } }
        ),
        PYQ.updateMany(
          { uploadedBy: uid, status: 'published', isDeleted: false },
          { $set: { uploadedBy: 'deleted-user' } }
        ),
      ]);
    }

    clearCache('/resources');
    clearCache('/pyq');

    await Promise.all([
      Notification.deleteMany({ studentFirebaseUid: uid }),
      Student.deleteOne({ _id: studentId }),
    ]);

    try {
      await AuditLog.create({
        action: 'ACCOUNT_DELETE',
        resourceId: studentId,
        resourceTitle: `Student account deleted (${uploadAction})`,
        performedBy: 'deleted-user',
      });
    } catch {
      // Non-fatal
    }

    if (isFirebaseAdminReady()) {
      try {
        await admin.auth().deleteUser(uid);
      } catch (firebaseErr) {
        if (firebaseErr?.code !== 'auth/user-not-found') {
          throw firebaseErr;
        }
      }
    }

    res.json({ message: 'Your EduCrate account has been permanently deleted.' });
  } catch (error) {
    next(error);
  }
};
