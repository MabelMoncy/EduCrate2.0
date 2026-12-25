import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { initializeApp, getApps, deleteApp } from 'firebase-admin/app';
import Student from '../models/Student.js';
import Resource from '../models/Resource.js';
import PYQ from '../models/PYQ.js';
import Notification from '../models/Notification.js';
import AuditLog from '../models/AuditLog.js';
import { admin } from '../lib/firebaseAdmin.js';
import {
  getMyProfile,
  updateMyProfile,
  revokeMySessions,
  deleteMyAccount,
} from './studentController.js';

const makeRes = () => {
  let statusCode = 200;
  let jsonData = null;
  let sentData = null;
  const headers = {};
  return {
    get statusCode() { return statusCode; },
    status(code) { statusCode = code; return this; },
    json(data) { jsonData = data; return this; },
    send(data) { sentData = data; return this; },
    setHeader(k, v) { headers[k.toLowerCase()] = v; },
    get headers() { return headers; },
    get jsonData() { return jsonData; },
    get sentData() { return sentData; },
  };
};

describe('studentController — profile, security & data lifecycle', () => {
  let testApp = null;
  let origStudentFindByIdAndUpdate;
  let origStudentFindById;
  let origStudentDeleteOne;
  let origResourceFind;
  let origResourceUpdateMany;
  let origPyqFind;
  let origPyqUpdateMany;
  let origNotifFind;
  let origNotifDeleteMany;
  let origAuditCreate;
  let origAdminAuth;

  beforeEach(() => {
    origStudentFindByIdAndUpdate = Student.findByIdAndUpdate;
    origStudentFindById = Student.findById;
    origStudentDeleteOne = Student.deleteOne;
    origResourceFind = Resource.find;
    origResourceUpdateMany = Resource.updateMany;
    origPyqFind = PYQ.find;
    origPyqUpdateMany = PYQ.updateMany;
    origNotifFind = Notification.find;
    origNotifDeleteMany = Notification.deleteMany;
    origAuditCreate = AuditLog.create;
    origAdminAuth = admin.auth;

    if (getApps().length === 0) {
      testApp = initializeApp({ projectId: 'educrate-student-tests' });
    }
  });

  afterEach(async () => {
    Student.findByIdAndUpdate = origStudentFindByIdAndUpdate;
    Student.findById = origStudentFindById;
    Student.deleteOne = origStudentDeleteOne;
    Resource.find = origResourceFind;
    Resource.updateMany = origResourceUpdateMany;
    PYQ.find = origPyqFind;
    PYQ.updateMany = origPyqUpdateMany;
    Notification.find = origNotifFind;
    Notification.deleteMany = origNotifDeleteMany;
    AuditLog.create = origAuditCreate;
    admin.auth = origAdminAuth;

    if (testApp) {
      await deleteApp(testApp);
      testApp = null;
    }
  });

  it('rejects non-string or blank displayName with 400', async () => {
    const res1 = makeRes();
    let err1;
    await updateMyProfile({ student: { _id: 's1' }, body: { displayName: 123 } }, res1, (e) => { err1 = e; });
    assert.equal(res1.statusCode, 400);
    assert.match(err1.message, /Invalid display name/);

    const res2 = makeRes();
    let err2;
    await updateMyProfile({ student: { _id: 's1' }, body: { displayName: '<b></b>' } }, res2, (e) => { err2 = e; });
    assert.equal(res2.statusCode, 400);
    assert.match(err2.message, /Display name cannot be empty/);
  });

  it('rejects non-string institution with 400', async () => {
    const res = makeRes();
    let err;
    await updateMyProfile({ student: { _id: 's1' }, body: { institution: { $ne: '' } } }, res, (e) => { err = e; });
    assert.equal(res.statusCode, 400);
    assert.match(err.message, /Invalid institution name/);
  });

  it('rejects invalid currentSemester, unsupported branch, and non-boolean preferences with 400', async () => {
    const res1 = makeRes();
    let err1;
    await updateMyProfile({ student: { _id: 's1' }, body: { currentSemester: 'S9' } }, res1, (e) => { err1 = e; });
    assert.equal(res1.statusCode, 400);
    assert.match(err1.message, /Invalid semester/);

    const resBranch = makeRes();
    let errBranch;
    await updateMyProfile({ student: { _id: 's1' }, body: { branch: 'Mechanical Engineering' } }, resBranch, (e) => { errBranch = e; });
    assert.equal(resBranch.statusCode, 400);
    assert.match(errBranch.message, /Only Computer Science/);

    const res2 = makeRes();
    let err2;
    await updateMyProfile(
      { student: { _id: 's1' }, body: { preferences: { showPublicAttribution: 'yes' } } },
      res2,
      (e) => { err2 = e; }
    );
    assert.equal(res2.statusCode, 400);
    assert.match(err2.message, /Invalid attribution preference/);
  });

  it('strips HTML tags and updates academic profile and preferences cleanly', async () => {
    let capturedUpdates = null;
    Student.findByIdAndUpdate = async (_id, updates) => {
      capturedUpdates = updates;
      return {
        _id: 's1',
        firebaseUid: 'uid-1',
        email: 's@example.com',
        displayName: updates.displayName,
        institution: updates.institution,
        branch: updates.branch,
        currentSemester: updates.currentSemester,
        useAvatarPhoto: updates.useAvatarPhoto,
        preferences: { showPublicAttribution: updates['preferences.showPublicAttribution'] },
      };
    };

    const res = makeRes();
    await updateMyProfile(
      {
        student: { _id: 's1' },
        body: {
          displayName: '  <script>alert(1)</script>Alice  ',
          institution: '<i>MEC</i> Kochi',
          branch: '<b>CSE</b>',
          currentSemester: 'S4',
          useAvatarPhoto: false,
          preferences: { showPublicAttribution: true },
        },
      },
      res,
      (e) => { if (e) throw e; }
    );

    assert.equal(capturedUpdates.displayName, 'alert(1)Alice');
    assert.equal(capturedUpdates.institution, 'MEC Kochi');
    assert.equal(capturedUpdates.branch, 'Computer Science & Engineering (CSE)');
    assert.equal(capturedUpdates.currentSemester, 'S4');
    assert.equal(capturedUpdates.useAvatarPhoto, false);
    assert.equal(capturedUpdates['preferences.showPublicAttribution'], true);
    assert.equal(res.jsonData.currentSemester, 'S4');
    assert.equal(res.jsonData.preferences.showPublicAttribution, true);
  });

  it('getMyProfile returns sessionInfo and syncs HTTPS photoURL', async () => {
    let capturedUpdates = null;
    Student.findByIdAndUpdate = async (_id, updates) => {
      capturedUpdates = updates;
      return {
        _id: 's1',
        firebaseUid: 'uid-1',
        email: 's@example.com',
        displayName: 'Alice',
        photoURL: updates.photoURL,
        lastLoginAt: updates.lastLoginAt,
      };
    };

    const res = makeRes();
    await getMyProfile(
      {
        student: { _id: 's1', firebaseUid: 'uid-1', email: 's@example.com', displayName: 'Alice', photoURL: '' },
        firebaseUser: {
          uid: 'uid-1',
          email_verified: true,
          picture: 'https://lh3.googleusercontent.com/avatar.png',
          auth_time: 1700000000,
          firebase: { sign_in_provider: 'google.com' },
        },
      },
      res,
      (e) => { if (e) throw e; }
    );

    assert.equal(capturedUpdates.photoURL, 'https://lh3.googleusercontent.com/avatar.png');
    assert.equal(res.jsonData.sessionInfo.emailVerified, true);
    assert.equal(res.jsonData.sessionInfo.provider, 'google.com');
  });

  it('revokeMySessions revokes Firebase refresh tokens and logs audit event', async () => {
    let revokedUid = null;
    let auditEntry = null;
    admin.auth = () => ({
      revokeRefreshTokens: async (uid) => { revokedUid = uid; },
    });
    AuditLog.create = async (entry) => { auditEntry = entry; };

    const res = makeRes();
    await revokeMySessions(
      {
        student: { _id: 's1', firebaseUid: 'uid-123' },
        firebaseUser: { uid: 'uid-123' },
      },
      res,
      (e) => { if (e) throw e; }
    );

    assert.equal(revokedUid, 'uid-123');
    assert.equal(auditEntry.action, 'REVOKE_SESSIONS');
    assert.match(res.jsonData.message, /signed out/i);
  });

  it('deleteMyAccount rejects invalid uploadAction and stale auth_time', async () => {
    const res1 = makeRes();
    let err1;
    await deleteMyAccount(
      {
        student: { _id: 's1', firebaseUid: 'uid-1' },
        firebaseUser: { uid: 'uid-1', auth_time: Math.floor(Date.now() / 1000) },
        body: { uploadAction: 'invalid-action' },
      },
      res1,
      (e) => { err1 = e; }
    );
    assert.equal(res1.statusCode, 400);
    assert.match(err1.message, /Invalid upload handling option/);

    const res2 = makeRes();
    await deleteMyAccount(
      {
        student: { _id: 's1', firebaseUid: 'uid-1' },
        firebaseUser: { uid: 'uid-1', auth_time: Math.floor(Date.now() / 1000) - 600 },
        body: { uploadAction: 'anonymize' },
      },
      res2,
      (e) => { if (e) throw e; }
    );
    assert.equal(res2.statusCode, 403);
    assert.equal(res2.jsonData.code, 'RECENT_AUTH_REQUIRED');
  });

  it('deleteMyAccount anonymizes published uploads, deletes student & notifications, and deletes Firebase user', async () => {
    const resourceUpdates = [];
    const pyqUpdates = [];
    let deletedNotifQuery = null;
    let deletedStudentQuery = null;
    let deletedFirebaseUid = null;

    Resource.updateMany = async (q, u) => { resourceUpdates.push({ q, u }); };
    PYQ.updateMany = async (q, u) => { pyqUpdates.push({ q, u }); };
    Notification.deleteMany = async (q) => { deletedNotifQuery = q; };
    Student.deleteOne = async (q) => { deletedStudentQuery = q; };
    AuditLog.create = async () => {};
    admin.auth = () => ({
      deleteUser: async (uid) => { deletedFirebaseUid = uid; },
    });

    const res = makeRes();
    await deleteMyAccount(
      {
        student: { _id: 's1', firebaseUid: 'uid-1' },
        firebaseUser: { uid: 'uid-1', auth_time: Math.floor(Date.now() / 1000) - 10 },
        body: { confirmation: 'DELETE', uploadAction: 'anonymize' },
      },
      res,
      (e) => { if (e) throw e; }
    );

    assert.equal(res.statusCode, 200);
    assert.equal(resourceUpdates[0].u.$set.uploadedBy, 'deleted-user');
    assert.equal(pyqUpdates.length, 2);
    assert.equal(deletedNotifQuery.studentFirebaseUid, 'uid-1');
    assert.equal(deletedStudentQuery._id, 's1');
    assert.equal(deletedFirebaseUid, 'uid-1');
    assert.match(res.jsonData.message, /permanently deleted/i);
  });
});
