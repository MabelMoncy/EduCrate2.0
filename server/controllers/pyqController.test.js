import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import PYQ from '../models/PYQ.js';
import Notification from '../models/Notification.js';
import AuditLog from '../models/AuditLog.js';
import { s3 } from '../config/s3.js';
import { signUploadToken } from '../lib/uploadToken.js';
import {
  MAX_BULK_PYQ_COUNT,
  uploadPYQ,
  registerStudentDirectPYQ,
  registerStudentDirectPYQBatch,
  registerAdminDirectPYQBatch,
  approvePYQ,
  rejectPYQ,
  deletePYQ,
  getPYQViewUrl,
  streamPYQFile,
} from './pyqController.js';

describe('pyqController — Content Sanitization & Stored XSS Prevention', () => {
  let originalPYQCreate;
  let originalPYQFindById;
  let originalNotificationCreate;
  let originalAuditLogCreate;
  let originalS3Send;

  beforeEach(() => {
    originalPYQCreate = PYQ.create;
    originalPYQFindById = PYQ.findById;
    originalNotificationCreate = Notification.create;
    originalAuditLogCreate = AuditLog.create;
    originalS3Send = s3.send;
    Notification.create = async () => ({});
    AuditLog.create = async () => ({});
  });

  afterEach(() => {
    PYQ.create = originalPYQCreate;
    PYQ.findById = originalPYQFindById;
    Notification.create = originalNotificationCreate;
    AuditLog.create = originalAuditLogCreate;
    s3.send = originalS3Send;
  });

  describe('uploadPYQ', () => {
    it('should strip HTML tags from title and description before saving to MongoDB', async () => {
      s3.send = async () => ({});

      let savedDoc = null;
      PYQ.create = async (doc) => {
        savedDoc = doc;
        return { ...doc, _id: 'mock-pyq-id' };
      };

      const req = {
        body: {
          title: '<script>alert("XSS")</script>KTU S4 OS Solved <b>2023</b>',
          description: '<p>Previous year question paper</p><iframe src="javascript:alert(1)"></iframe>',
          semester: 'S4',
          subject: 'PCCST403 - Operating Systems (PCC)',
          year: '2023',
        },
        file: {
          originalname: 'os-2023.pdf',
          mimetype: 'application/pdf',
          size: 1024,
          buffer: Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF'),
        },
        user: null,
        firebaseUser: { uid: 'student-123' },
      };

      let statusCode = 200;
      let jsonResult = null;
      const res = {
        status(code) { statusCode = code; return this; },
        json(data) { jsonResult = data; return this; },
      };

      await uploadPYQ(req, res, (err) => {
        if (err) throw err;
      });

      assert.equal(statusCode, 201);
      assert.ok(savedDoc);
      // Ensure HTML tags are completely removed
      assert.equal(savedDoc.title, 'alert("XSS")KTU S4 OS Solved 2023');
      assert.equal(savedDoc.description, 'Previous year question paper');
      assert.equal(jsonResult._id, 'mock-pyq-id');
    });

    it('should strip nested and overlapping tags designed to bypass single regex', async () => {
      s3.send = async () => ({});

      let savedDoc = null;
      PYQ.create = async (doc) => {
        savedDoc = doc;
        return { ...doc, _id: 'mock-pyq-id-2' };
      };

      const req = {
        body: {
          title: '<<script>script>alert(1)<</script>/script>Maths 2024',
          description: '<<img src=>img src=x onerror=alert(1)>Description',
          semester: 'S1',
          subject: 'Mathematics for Information Science-1',
          year: '2024',
        },
        file: {
          originalname: 'maths.pdf',
          mimetype: 'application/pdf',
          size: 1024,
          buffer: Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF'),
        },
        user: { _id: 'admin-id', role: 'admin' },
      };

      let statusCode = 200;
      const res = {
        status(code) { statusCode = code; return this; },
        json() { return this; },
      };

      await uploadPYQ(req, res, (err) => {
        if (err) throw err;
      });

      assert.equal(statusCode, 201);
      assert.ok(savedDoc);
      assert.equal(savedDoc.title, 'alert(1)Maths 2024');
      assert.equal(savedDoc.description, 'Description');
    });

    it('regression: should not persist complete event-handler tags even when nested attacks exceed pass limit', async () => {
      s3.send = async () => ({});

      let savedDoc = null;
      PYQ.create = async (doc) => {
        savedDoc = doc;
        return { ...doc, _id: 'mock-pyq-id-deep' };
      };

      // 15 layers of nested tags surrounding an event-handler tag with legitimate title text
      let deepTitle = '<img src=x onerror=alert(1)>Operating Systems 2024';
      for (let i = 0; i < 15; i++) {
        deepTitle = '<div>' + deepTitle + '</div>';
      }

      const req = {
        body: {
          title: deepTitle,
          description: 'Valid description',
          semester: 'S4',
          subject: 'PCCST403 - Operating Systems (PCC)',
          year: '2024',
        },
        file: {
          originalname: 'os.pdf',
          mimetype: 'application/pdf',
          size: 1024,
          buffer: Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF'),
        },
        user: { _id: 'admin-id', role: 'admin' },
      };

      let statusCode = 200;
      const res = {
        status(code) { statusCode = code; return this; },
        json() { return this; },
      };

      await uploadPYQ(req, res, (err) => {
        if (err) throw err;
      });

      assert.equal(statusCode, 201);
      assert.ok(savedDoc);
      assert.ok(!/<[^><]+>/.test(savedDoc.title), 'Must not contain any complete HTML tags');
      assert.ok(!savedDoc.title.includes('<img'), 'Must not contain complete img tag');
      assert.ok(!savedDoc.title.includes('<'), 'Must not contain angle brackets');
      assert.ok(savedDoc.title.includes('Operating Systems 2024'), 'Must preserve legitimate text');
    });

    it('should reject with HTTP 400 if title consists only of HTML tags', async () => {
      const req = {
        body: {
          title: '<script></script>   <img src=x onerror=alert(1)>  ',
          description: 'Valid description',
          semester: 'S4',
          subject: 'PCCST403 - Operating Systems (PCC)',
          year: '2023',
        },
        file: {
          originalname: 'paper.pdf',
          mimetype: 'application/pdf',
          size: 1024,
          buffer: Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF'),
        },
        user: null,
        firebaseUser: { uid: 'student-123' },
      };

      let statusCode = 200;
      let nextError = null;
      const res = {
        status(code) { statusCode = code; return this; },
        json() { return this; },
      };

      await uploadPYQ(req, res, (err) => {
        nextError = err;
      });

      assert.equal(statusCode, 400);
      assert.ok(nextError instanceof Error);
      assert.match(nextError.message, /title is required/i);
    });

    it('regression: should reject with HTTP 400 when title is a non-string without throwing a TypeError', async () => {
      const req = {
        body: {
          title: 12345, // non-string number
          description: 'Valid description',
          semester: 'S4',
          subject: 'PCCST403 - Operating Systems (PCC)',
          year: '2023',
        },
        file: {
          originalname: 'paper.pdf',
          mimetype: 'application/pdf',
          size: 1024,
          buffer: Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF'),
        },
        user: null,
        firebaseUser: { uid: 'student-123' },
      };

      let statusCode = 200;
      let nextError = null;
      const res = {
        status(code) { statusCode = code; return this; },
        json() { return this; },
      };

      await uploadPYQ(req, res, (err) => {
        nextError = err;
      });

      assert.equal(statusCode, 400);
      assert.ok(nextError instanceof Error);
      assert.match(nextError.message, /Title, semester, subject, and year are required/i);
    });

    it('should reject with HTTP 400 when year is invalid', async () => {
      const req = {
        body: {
          title: 'Valid Title',
          description: 'Valid description',
          semester: 'S4',
          subject: 'Operating Systems',
          year: 'invalid-year',
        },
        file: {
          originalname: 'paper.pdf',
          mimetype: 'application/pdf',
          size: 1024,
          buffer: Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF'),
        },
        user: null,
        firebaseUser: { uid: 'student-123' },
      };

      let statusCode = 200;
      let nextError = null;
      const res = {
        status(code) { statusCode = code; return this; },
        json() { return this; },
      };

      await uploadPYQ(req, res, (err) => {
        nextError = err;
      });

      assert.equal(statusCode, 400);
      assert.ok(nextError instanceof Error);
      assert.match(nextError.message, /Valid year is required/i);
    });

    it('should safely default to empty string when description is a non-string', async () => {
      s3.send = async () => ({});

      let savedDoc = null;
      PYQ.create = async (doc) => {
        savedDoc = doc;
        return { ...doc, _id: 'mock-pyq-id-nonstr-desc' };
      };

      const req = {
        body: {
          title: 'Valid Title',
          description: { malicious: 'object' }, // non-string object
          semester: 'S4',
          subject: 'PCCST403 - Operating Systems (PCC)',
          year: '2023',
        },
        file: {
          originalname: 'paper.pdf',
          mimetype: 'application/pdf',
          size: 1024,
          buffer: Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF'),
        },
        user: null,
        firebaseUser: { uid: 'student-123' },
      };

      let statusCode = 200;
      const res = {
        status(code) { statusCode = code; return this; },
        json() { return this; },
      };

      await uploadPYQ(req, res, (err) => {
        if (err) throw err;
      });

      assert.equal(statusCode, 201);
      assert.ok(savedDoc);
      assert.equal(savedDoc.description, '');
    });
  });

  describe('approvePYQ', () => {
    it('should strip HTML tags when creating notification for approved PYQ', async () => {
      let createdNotification = null;
      Notification.create = async (doc) => {
        createdNotification = doc;
        return doc;
      };

      let saved = false;
      const mockPYQ = {
        _id: 'mock-pyq-id',
        title: '<script>alert(1)</script>KTU S3 DSA 2022 <img src=x>',
        uploadedBy: 'student-firebase-uid',
        uploadedByRole: 'student',
        status: 'pending',
        save: async () => { saved = true; },
      };

      PYQ.findById = async () => mockPYQ;

      const req = { params: { id: 'mock-pyq-id' } };
      let jsonResult = null;
      const res = {
        json(data) { jsonResult = data; return this; },
      };

      await approvePYQ(req, res, (err) => {
        if (err) throw err;
      });

      assert.equal(saved, true);
      assert.equal(mockPYQ.status, 'published');
      assert.ok(createdNotification);
      assert.equal(createdNotification.studentFirebaseUid, 'student-firebase-uid');
      assert.equal(createdNotification.type, 'approved');
      assert.equal(createdNotification.contentType, 'pyq');
      assert.equal(createdNotification.contentTitle, 'alert(1)KTU S3 DSA 2022');
      assert.equal(jsonResult.message, 'PYQ approved successfully');
    });

    it('regression: should use fallback contentTitle and not fail approval if title becomes blank after sanitization', async () => {
      let createdNotification = null;
      Notification.create = async (doc) => {
        if (!doc.contentTitle || !doc.contentTitle.trim()) {
          throw new Error('ValidationError: Path `contentTitle` is required.');
        }
        createdNotification = doc;
        return doc;
      };

      let saved = false;
      const mockPYQ = {
        _id: 'mock-blank-id',
        title: '<script></script><img src=x>',
        subject: 'Database Management',
        uploadedBy: 'student-firebase-uid',
        uploadedByRole: 'student',
        status: 'pending',
        save: async () => { saved = true; },
      };

      PYQ.findById = async () => mockPYQ;

      const req = { params: { id: 'mock-blank-id' } };
      let jsonResult = null;
      const res = {
        json(data) { jsonResult = data; return this; },
      };

      await approvePYQ(req, res, (err) => {
        if (err) throw err;
      });

      assert.equal(saved, true);
      assert.equal(mockPYQ.status, 'published');
      assert.ok(createdNotification);
      assert.equal(createdNotification.contentTitle, 'Database Management PYQ');
      assert.equal(jsonResult.message, 'PYQ approved successfully');
    });

    it('should not fail approval if notification dispatch throws an unexpected error', async () => {
      Notification.create = async () => {
        throw new Error('Database connection glitch on notification collection');
      };

      let saved = false;
      const mockPYQ = {
        _id: 'mock-pyq-id-failnotif',
        title: 'Network Systems 2023',
        uploadedBy: 'student-firebase-uid',
        uploadedByRole: 'student',
        status: 'pending',
        save: async () => { saved = true; },
      };

      PYQ.findById = async () => mockPYQ;

      const req = { params: { id: 'mock-pyq-id-failnotif' } };
      let jsonResult = null;
      const res = {
        json(data) { jsonResult = data; return this; },
      };

      await approvePYQ(req, res, (err) => {
        if (err) throw err;
      });

      assert.equal(saved, true);
      assert.equal(mockPYQ.status, 'published');
      assert.equal(jsonResult.message, 'PYQ approved successfully');
    });
  });

  describe('rejectPYQ', () => {
    it('should strip HTML tags when creating notification for rejected PYQ', async () => {
      let createdNotification = null;
      Notification.create = async (doc) => {
        createdNotification = doc;
        return doc;
      };

      let saved = false;
      const mockPYQ = {
        _id: 'mock-pyq-id-rej',
        title: '<iframe src="javascript:alert(1)"></iframe>KTU S5 OS 2021',
        uploadedBy: 'student-firebase-uid-2',
        uploadedByRole: 'student',
        status: 'pending',
        save: async () => { saved = true; },
      };

      PYQ.findById = async () => mockPYQ;

      const req = { params: { id: 'mock-pyq-id-rej' } };
      let jsonResult = null;
      const res = {
        json(data) { jsonResult = data; return this; },
      };

      await rejectPYQ(req, res, (err) => {
        if (err) throw err;
      });

      assert.equal(saved, true);
      assert.equal(mockPYQ.status, 'rejected');
      assert.ok(createdNotification);
      assert.equal(createdNotification.studentFirebaseUid, 'student-firebase-uid-2');
      assert.equal(createdNotification.type, 'rejected');
      assert.equal(createdNotification.contentType, 'pyq');
      assert.equal(createdNotification.contentTitle, 'KTU S5 OS 2021');
      assert.equal(jsonResult.message, 'PYQ rejected successfully');
    });

    it('regression: should use fallback contentTitle and not fail rejection if title becomes blank after sanitization', async () => {
      let createdNotification = null;
      Notification.create = async (doc) => {
        if (!doc.contentTitle || !doc.contentTitle.trim()) {
          throw new Error('ValidationError: Path `contentTitle` is required.');
        }
        createdNotification = doc;
        return doc;
      };

      let saved = false;
      const mockPYQ = {
        _id: 'mock-blank-rej-id',
        title: '   <script></script>  ',
        subject: '',
        uploadedBy: 'student-firebase-uid-3',
        uploadedByRole: 'student',
        status: 'pending',
        save: async () => { saved = true; },
      };

      PYQ.findById = async () => mockPYQ;

      const req = { params: { id: 'mock-blank-rej-id' } };
      let jsonResult = null;
      const res = {
        json(data) { jsonResult = data; return this; },
      };

      await rejectPYQ(req, res, (err) => {
        if (err) throw err;
      });

      assert.equal(saved, true);
      assert.equal(mockPYQ.status, 'rejected');
      assert.ok(createdNotification);
      assert.equal(createdNotification.contentTitle, 'Untitled PYQ');
      assert.equal(jsonResult.message, 'PYQ rejected successfully');
    });
  });

  describe('pyqController — Audit Logging for Administrative Actions (Issue #146)', () => {
    describe('deletePYQ', () => {
      it('should create an AuditLog entry when an admin deletes a PYQ', async () => {
        let createdAuditLog = null;
        AuditLog.create = async (doc) => {
          createdAuditLog = doc;
          return doc;
        };

        let saved = false;
        const mockPYQ = {
          _id: '507f1f77bcf86cd799439011',
          title: 'KTU S4 OS 2023 Solved',
          uploadedBy: 'student-firebase-1',
          isDeleted: false,
          save: async () => { saved = true; },
        };
        PYQ.findById = async () => mockPYQ;

        const req = {
          params: { id: '507f1f77bcf86cd799439011' },
          user: { _id: 'admin-mongo-id-123' },
        };
        let jsonResult = null;
        const res = {
          json(data) { jsonResult = data; return this; },
        };

        await deletePYQ(req, res, (err) => {
          if (err) throw err;
        });

        assert.equal(saved, true);
        assert.equal(mockPYQ.isDeleted, true);
        assert.ok(createdAuditLog);
        assert.equal(createdAuditLog.action, 'DELETE');
        assert.equal(createdAuditLog.resourceId, '507f1f77bcf86cd799439011');
        assert.equal(createdAuditLog.resourceTitle, 'KTU S4 OS 2023 Solved');
        assert.equal(createdAuditLog.performedBy, 'admin-mongo-id-123');
        assert.equal(jsonResult.message, 'PYQ moved to trash successfully');
      });

      it('should create an AuditLog entry when the owning student deletes their own PYQ', async () => {
        let createdAuditLog = null;
        AuditLog.create = async (doc) => {
          createdAuditLog = doc;
          return doc;
        };

        let saved = false;
        const mockPYQ = {
          _id: '507f1f77bcf86cd799439012',
          title: 'KTU S3 DSA 2022',
          uploadedBy: 'student-firebase-owner',
          isDeleted: false,
          save: async () => { saved = true; },
        };
        PYQ.findById = async () => mockPYQ;

        const req = {
          params: { id: '507f1f77bcf86cd799439012' },
          user: null,
          firebaseUser: { uid: 'student-firebase-owner' },
        };
        let jsonResult = null;
        const res = {
          json(data) { jsonResult = data; return this; },
        };

        await deletePYQ(req, res, (err) => {
          if (err) throw err;
        });

        assert.equal(saved, true);
        assert.equal(mockPYQ.isDeleted, true);
        assert.ok(createdAuditLog);
        assert.equal(createdAuditLog.action, 'DELETE');
        assert.equal(createdAuditLog.resourceId, '507f1f77bcf86cd799439012');
        assert.equal(createdAuditLog.resourceTitle, 'KTU S3 DSA 2022');
        assert.equal(createdAuditLog.performedBy, 'student-firebase-owner');
        assert.equal(jsonResult.message, 'PYQ moved to trash successfully');
      });

      it('should NOT create an AuditLog entry and reject with 403 when a non-owner student attempts deletion', async () => {
        let auditLogCalled = false;
        AuditLog.create = async () => {
          auditLogCalled = true;
        };

        const mockPYQ = {
          _id: '507f1f77bcf86cd799439013',
          title: 'KTU S5 DBMS 2021',
          uploadedBy: 'student-firebase-owner',
          isDeleted: false,
          save: async () => {},
        };
        PYQ.findById = async () => mockPYQ;

        const req = {
          params: { id: '507f1f77bcf86cd799439013' },
          user: null,
          firebaseUser: { uid: 'student-firebase-intruder' },
        };
        let statusCode = 200;
        let caughtErr = null;
        const res = {
          status(code) { statusCode = code; return this; },
          json() { return this; },
        };

        await deletePYQ(req, res, (err) => {
          caughtErr = err;
        });

        assert.equal(statusCode, 403);
        assert.match(caughtErr.message, /Not authorized/);
        assert.equal(auditLogCalled, false);
      });

      it('should NOT create an AuditLog entry and return 404 if PYQ is not found or already deleted', async () => {
        let auditLogCalled = false;
        AuditLog.create = async () => {
          auditLogCalled = true;
        };

        PYQ.findById = async () => null;

        const req = {
          params: { id: '507f1f77bcf86cd799439014' },
          user: { _id: 'admin-123' },
        };
        let statusCode = 200;
        let caughtErr = null;
        const res = {
          status(code) { statusCode = code; return this; },
          json() { return this; },
        };

        await deletePYQ(req, res, (err) => {
          caughtErr = err;
        });

        assert.equal(statusCode, 404);
        assert.match(caughtErr.message, /PYQ not found/);
        assert.equal(auditLogCalled, false);
      });
    });

    describe('approvePYQ', () => {
      it('should create an AuditLog entry with APPROVE action when admin approves a PYQ', async () => {
        let createdAuditLog = null;
        AuditLog.create = async (doc) => {
          createdAuditLog = doc;
          return doc;
        };

        const mockPYQ = {
          _id: '507f1f77bcf86cd799439020',
          title: 'KTU S6 Compiler Design 2023',
          uploadedBy: 'student-firebase-1',
          uploadedByRole: 'student',
          status: 'pending',
          save: async () => {},
        };
        PYQ.findById = async () => mockPYQ;

        const req = {
          params: { id: '507f1f77bcf86cd799439020' },
          user: { _id: 'admin-user-id-999' },
        };
        let jsonResult = null;
        const res = {
          json(data) { jsonResult = data; return this; },
        };

        await approvePYQ(req, res, (err) => {
          if (err) throw err;
        });

        assert.ok(createdAuditLog);
        assert.equal(createdAuditLog.action, 'APPROVE');
        assert.equal(createdAuditLog.resourceId, '507f1f77bcf86cd799439020');
        assert.equal(createdAuditLog.resourceTitle, 'KTU S6 Compiler Design 2023');
        assert.equal(createdAuditLog.performedBy, 'admin-user-id-999');
        assert.equal(jsonResult.message, 'PYQ approved successfully');
      });
    });

    describe('rejectPYQ', () => {
      it('should create an AuditLog entry with REJECT action when admin rejects a PYQ', async () => {
        let createdAuditLog = null;
        AuditLog.create = async (doc) => {
          createdAuditLog = doc;
          return doc;
        };

        const mockPYQ = {
          _id: '507f1f77bcf86cd799439030',
          title: 'KTU S1 Calculus 2021',
          uploadedBy: 'student-firebase-1',
          uploadedByRole: 'student',
          status: 'pending',
          save: async () => {},
        };
        PYQ.findById = async () => mockPYQ;

        const req = {
          params: { id: '507f1f77bcf86cd799439030' },
          user: { _id: 'admin-user-id-888' },
        };
        let jsonResult = null;
        const res = {
          json(data) { jsonResult = data; return this; },
        };

        await rejectPYQ(req, res, (err) => {
          if (err) throw err;
        });

        assert.ok(createdAuditLog);
        assert.equal(createdAuditLog.action, 'REJECT');
        assert.equal(createdAuditLog.resourceId, '507f1f77bcf86cd799439030');
        assert.equal(createdAuditLog.resourceTitle, 'KTU S1 Calculus 2021');
        assert.equal(createdAuditLog.performedBy, 'admin-user-id-888');
        assert.equal(jsonResult.message, 'PYQ rejected successfully');
      });
    });

    describe('soft-deleted PYQ guards', () => {
      it('getPYQViewUrl, streamPYQFile, approvePYQ, and rejectPYQ return 404 when isDeleted is true', async () => {
        PYQ.findById = async () => ({
          _id: '507f1f77bcf86cd799439099',
          isDeleted: true,
          storageKey: 'educrate/pyq/S1/2023/test/doc.pdf',
        });

        const runCheck = async (handler) => {
          let statusCode = 200;
          let caught = null;
          const res = { status(c) { statusCode = c; return this; } };
          await handler({ params: { id: '507f1f77bcf86cd799439099' }, query: {}, user: { _id: 'admin' } }, res, (e) => {
            caught = e;
          });
          assert.equal(statusCode, 404);
          assert.match(caught.message, /PYQ not found/);
        };

        await runCheck(getPYQViewUrl);
        await runCheck(streamPYQFile);
        await runCheck(approvePYQ);
        await runCheck(rejectPYQ);
      });
    });

    describe('PYQ moderation status isolation (student vs admin upload)', () => {
      const pdfFile = {
        originalname: 'paper.pdf',
        mimetype: 'application/pdf',
        size: 512,
        buffer: Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF'),
      };

      it('marks student portal upload as pending even if browser also has an admin cookie session', async () => {
        s3.send = async () => ({});
        let savedDoc = null;
        PYQ.create = async (doc) => {
          savedDoc = doc;
          return { ...doc, _id: 'dual-session-pyq' };
        };

        const req = {
          body: { title: 'Dual Session PYQ', semester: 'S4', subject: 'PCCST403 - Operating Systems (PCC)', year: '2024' },
          headers: {}, // No x-admin-upload header (student portal)
          file: pdfFile,
          user: { _id: 'admin-cookie-user', role: 'admin' },
          firebaseUser: { uid: 'student-firebase-uid' },
        };
        const res = { status() { return this; }, json(d) { return d; } };

        await uploadPYQ(req, res, (e) => { if (e) throw e; });

        assert.equal(savedDoc.status, 'pending');
        assert.equal(savedDoc.uploadedByRole, 'student');
        assert.equal(savedDoc.uploadedBy, 'student-firebase-uid');
      });

      it('publishes immediately only when verified admin sends x-admin-upload: true', async () => {
        s3.send = async () => ({});
        let savedDoc = null;
        PYQ.create = async (doc) => {
          savedDoc = doc;
          return { ...doc, _id: 'admin-panel-pyq' };
        };

        const req = {
          body: { title: 'Admin Panel PYQ', semester: 'S4', subject: 'PCCST403 - Operating Systems (PCC)', year: '2024' },
          headers: { 'x-admin-upload': 'true' },
          file: pdfFile,
          user: { _id: 'admin-cookie-user', role: 'admin' },
          firebaseUser: { uid: 'student-firebase-uid' },
        };
        const res = { status() { return this; }, json(d) { return d; } };

        await uploadPYQ(req, res, (e) => { if (e) throw e; });

        assert.equal(savedDoc.status, 'published');
        assert.equal(savedDoc.uploadedByRole, 'admin');
        assert.equal(savedDoc.uploadedBy, 'admin');
      });

      it('ignores forged x-admin-upload header when req.user is absent (student remains pending)', async () => {
        s3.send = async () => ({});
        let savedDoc = null;
        PYQ.create = async (doc) => {
          savedDoc = doc;
          return { ...doc, _id: 'forged-header-pyq' };
        };

        const req = {
          body: { title: 'Forged Admin Upload', semester: 'S4', subject: 'PCCST403 - Operating Systems (PCC)', year: '2024' },
          headers: { 'x-admin-upload': 'true' },
          file: pdfFile,
          user: null,
          firebaseUser: { uid: 'student-attacker-uid' },
        };
        const res = { status() { return this; }, json(d) { return d; } };

        await uploadPYQ(req, res, (e) => { if (e) throw e; });

        assert.equal(savedDoc.status, 'pending');
        assert.equal(savedDoc.uploadedByRole, 'student');
        assert.equal(savedDoc.uploadedBy, 'student-attacker-uid');
      });
    });

    describe('Bulk Direct PYQ Batch Registration (Student & Admin, >3.4 MB up to 30 MB)', () => {
      let originalPYQExists;
      let originalJwtSecret;
      const validSubject = 'PCCST403 - Operating Systems (PCC)';
      const safeSubj = 'PCCST403_-_Operating_Systems__PCC_';

      beforeEach(() => {
        originalPYQExists = PYQ.exists;
        originalJwtSecret = process.env.JWT_SECRET;
        process.env.JWT_SECRET = 'test-jwt-secret-minimum-32-characters-long';
      });

      afterEach(() => {
        PYQ.exists = originalPYQExists;
        if (originalJwtSecret === undefined) delete process.env.JWT_SECRET;
        else process.env.JWT_SECRET = originalJwtSecret;
      });

      const makeRes = () => {
        let statusCode = 200;
        let jsonData = null;
        return {
          get statusCode() { return statusCode; },
          get jsonData() { return jsonData; },
          status(code) { statusCode = code; return this; },
          json(data) { jsonData = data; return this; },
        };
      };

      const mockB2VerifiedLargePdf = (sizeBytes = 12 * 1024 * 1024) => {
        s3.send = async (command) => {
          const cmdName = command?.constructor?.name;
          if (cmdName === 'HeadObjectCommand') {
            return { ContentLength: sizeBytes };
          }
          if (cmdName === 'GetObjectCommand') {
            async function* streamGen() {
              yield Buffer.from('%PDF-');
            }
            return { Body: streamGen() };
          }
          return {};
        };
      };

      it('MAX_BULK_PYQ_COUNT is capped at 10', () => {
        assert.equal(MAX_BULK_PYQ_COUNT, 10);
      });

      it('registerStudentDirectPYQBatch registers multi-year large PDFs as pending student uploads and strips HTML', async () => {
        mockB2VerifiedLargePdf(15 * 1024 * 1024); // 15 MB (> 3.4 MB)
        PYQ.exists = async () => null;

        const createdDocs = [];
        PYQ.create = async (doc) => {
          const created = { ...doc, _id: `pyq-${createdDocs.length + 1}` };
          createdDocs.push(created);
          return created;
        };

        const res = makeRes();
        await registerStudentDirectPYQBatch(
          {
            firebaseUser: { uid: 'student-uid-42' },
            body: {
              semester: 'S4',
              subject: validSubject,
              items: [
                {
                  title: '<b>OS May 2023</b>',
                  description: '<script>x</script>Regular exam',
                  year: 2023,
                  storageKey: `educrate/pyq/S4/2023/${safeSubj}/1_os_2023.pdf`,
                  uploadToken: signUploadToken({
                    storageKey: `educrate/pyq/S4/2023/${safeSubj}/1_os_2023.pdf`,
                    actorId: 'student:student-uid-42',
                  }),
                },
                {
                  title: 'OS May 2024',
                  description: '',
                  year: 2024,
                  storageKey: `educrate/pyq/S4/2024/${safeSubj}/2_os_2024.pdf`,
                  uploadToken: signUploadToken({
                    storageKey: `educrate/pyq/S4/2024/${safeSubj}/2_os_2024.pdf`,
                    actorId: 'student:student-uid-42',
                  }),
                },
              ],
            },
          },
          res,
          (e) => { if (e) throw e; }
        );

        assert.equal(res.statusCode, 201);
        assert.equal(res.jsonData.uploadedCount, 2);
        assert.equal(res.jsonData.failedCount, 0);
        assert.equal(createdDocs.length, 2);
        assert.equal(createdDocs[0].title, 'OS May 2023');
        assert.equal(createdDocs[0].description, 'xRegular exam');
        assert.equal(createdDocs[0].year, 2023);
        assert.equal(createdDocs[0].status, 'pending');
        assert.equal(createdDocs[0].uploadedByRole, 'student');
        assert.equal(createdDocs[0].uploadedBy, 'student-uid-42');
        assert.equal(createdDocs[0].fileSize, '15.00 MB');
        assert.equal(createdDocs[1].year, 2024);
        assert.equal(createdDocs[1].status, 'pending');
      });

      it('registerAdminDirectPYQBatch publishes large PYQ PDFs immediately as admin', async () => {
        mockB2VerifiedLargePdf(20 * 1024 * 1024); // 20 MB
        PYQ.exists = async () => null;

        const createdDocs = [];
        PYQ.create = async (doc) => {
          const created = { ...doc, _id: `admin-pyq-${createdDocs.length + 1}` };
          createdDocs.push(created);
          return created;
        };

        const res = makeRes();
        await registerAdminDirectPYQBatch(
          {
            user: { _id: 'admin-1', role: 'admin' },
            body: {
              semester: 'S4',
              subject: validSubject,
              items: [
                {
                  title: 'OS Supply 2024',
                  year: 2024,
                  storageKey: `educrate/pyq/S4/2024/${safeSubj}/1_os_supply.pdf`,
                  uploadToken: signUploadToken({
                    storageKey: `educrate/pyq/S4/2024/${safeSubj}/1_os_supply.pdf`,
                    actorId: 'admin:admin-1',
                  }),
                },
              ],
            },
          },
          res,
          (e) => { if (e) throw e; }
        );

        assert.equal(res.statusCode, 201);
        assert.equal(res.jsonData.uploadedCount, 1);
        assert.equal(createdDocs[0].status, 'published');
        assert.equal(createdDocs[0].uploadedByRole, 'admin');
        assert.equal(createdDocs[0].uploadedBy, 'admin');
        assert.equal(createdDocs[0].fileSize, '20.00 MB');
      });

      it('rejects > 10 items, cross-folder/year storageKeys, and duplicate storageKeys', async () => {
        // > 10 items
        const resTooMany = makeRes();
        let errTooMany;
        await registerStudentDirectPYQBatch(
          {
            firebaseUser: { uid: 'u1' },
            body: {
              semester: 'S4',
              subject: validSubject,
              items: Array.from({ length: 11 }, (_, i) => ({
                title: `Paper ${i}`,
                year: 2024,
                storageKey: `educrate/pyq/S4/2024/${safeSubj}/${i}_p.pdf`,
              })),
            },
          },
          resTooMany,
          (e) => { errTooMany = e; }
        );
        assert.equal(resTooMany.statusCode, 400);
        assert.match(errTooMany.message, /between 1 and 10 PYQ PDFs/);

        // Mismatched year in storageKey
        const resWrongYear = makeRes();
        let errWrongYear;
        await registerStudentDirectPYQBatch(
          {
            firebaseUser: { uid: 'u1' },
            body: {
              semester: 'S4',
              subject: validSubject,
              items: [
                {
                  title: 'Paper 1',
                  year: 2024,
                  storageKey: `educrate/pyq/S4/2023/${safeSubj}/1_p.pdf`,
                },
              ],
            },
          },
          resWrongYear,
          (e) => { errWrongYear = e; }
        );
        assert.equal(resWrongYear.statusCode, 400);
        assert.match(errWrongYear.message, /Invalid storage key/);

        // Duplicate storageKey in batch
        const resDup = makeRes();
        let errDup;
        await registerStudentDirectPYQBatch(
          {
            firebaseUser: { uid: 'u1' },
            body: {
              semester: 'S4',
              subject: validSubject,
              items: [
                {
                  title: 'Paper 1',
                  year: 2024,
                  storageKey: `educrate/pyq/S4/2024/${safeSubj}/dup.pdf`,
                },
                {
                  title: 'Paper 2',
                  year: 2024,
                  storageKey: `educrate/pyq/S4/2024/${safeSubj}/dup.pdf`,
                },
              ],
            },
          },
          resDup,
          (e) => { errDup = e; }
        );
        assert.equal(resDup.statusCode, 400);
        assert.match(errDup.message, /Duplicate storage keys/);
      });

      it('does not delete B2 object on 409 duplicate registration', async () => {
        let deletedKeys = [];
        s3.send = async (command) => {
          const cmdName = command?.constructor?.name;
          if (cmdName === 'HeadObjectCommand') return { ContentLength: 5 * 1024 * 1024 };
          if (cmdName === 'GetObjectCommand') {
            async function* streamGen() { yield Buffer.from('%PDF-'); }
            return { Body: streamGen() };
          }
          if (cmdName === 'DeleteObjectCommand') {
            deletedKeys.push(command.input?.Key);
          }
          return {};
        };
        PYQ.exists = async () => ({ _id: 'existing-pyq' });

        const existingKey = `educrate/pyq/S4/2024/${safeSubj}/existing.pdf`;
        const res = makeRes();
        await registerStudentDirectPYQBatch(
          {
            firebaseUser: { uid: 'u1' },
            body: {
              semester: 'S4',
              subject: validSubject,
              items: [
                {
                  title: '',
                  year: 2024,
                  storageKey: existingKey,
                  uploadToken: signUploadToken({ storageKey: existingKey, actorId: 'student:u1' }),
                },
              ],
            },
          },
          res,
          (e) => { if (e) throw e; }
        );

        assert.equal(res.statusCode, 400);
        assert.equal(deletedKeys.length, 0);
      });
    });

    describe('PYQ moderation access guard, resubmit cleanup, and single-upload validation', () => {
      let origUpdateOne;
      beforeEach(() => {
        origUpdateOne = PYQ.updateOne;
      });
      afterEach(() => {
        PYQ.updateOne = origUpdateOne;
      });

      it('blocks non-owner students from viewing or streaming pending/rejected PYQs with 403', async () => {
        PYQ.findById = async () => ({
          _id: '507f1f77bcf86cd799439088',
          isDeleted: false,
          status: 'pending',
          uploadedBy: 'owner-uid',
          fileUrl: 'https://example.com/pyq.pdf',
        });

        for (const handler of [getPYQViewUrl, streamPYQFile]) {
          let statusCode = 200;
          let caught = null;
          const res = {
            status(c) { statusCode = c; return this; },
            json() { return this; },
            redirect() { return this; },
          };
          await handler(
            {
              params: { id: '507f1f77bcf86cd799439088' },
              query: {},
              user: null,
              firebaseUser: { uid: 'other-student-uid' },
            },
            res,
            (e) => { caught = e; }
          );
          assert.equal(statusCode, 403);
          assert.match(caught.message, /Not authorized to view this PYQ/);
        }
      });

      it('allows owner and admin to view pending PYQs', async () => {
        PYQ.findById = async () => ({
          _id: '507f1f77bcf86cd799439088',
          isDeleted: false,
          status: 'pending',
          uploadedBy: 'owner-uid',
          fileUrl: 'https://example.com/pyq.pdf',
        });

        let ownerJson = null;
        await getPYQViewUrl(
          { params: { id: '507f1f77bcf86cd799439088' }, query: {}, firebaseUser: { uid: 'owner-uid' } },
          { status() { return this; }, json(d) { ownerJson = d; } },
          (e) => { if (e) throw e; }
        );
        assert.ok(ownerJson?.url);

        let adminJson = null;
        await getPYQViewUrl(
          { params: { id: '507f1f77bcf86cd799439088' }, query: {}, user: { _id: 'admin-1' } },
          { status() { return this; }, json(d) { adminJson = d; } },
          (e) => { if (e) throw e; }
        );
        assert.ok(adminJson?.url);
      });

      it('soft-deletes replaced rejected PYQ when student resubmits with replacesId', async () => {
        s3.send = async () => ({});
        PYQ.create = async (doc) => ({ ...doc, _id: 'new-pending-id' });
        let updateFilter = null;
        let updatePatch = null;
        PYQ.updateOne = async (filter, patch) => {
          updateFilter = filter;
          updatePatch = patch;
        };

        const oldRejectedId = '507f1f77bcf86cd799439077';
        const req = {
          body: {
            title: 'Resubmitted OS 2024',
            semester: 'S4',
            subject: 'PCCST403 - Operating Systems (PCC)',
            year: '2024',
            replacesId: oldRejectedId,
          },
          file: {
            originalname: 'os.pdf',
            mimetype: 'application/pdf',
            size: 512,
            buffer: Buffer.from('%PDF-1.4\n%%EOF'),
          },
          firebaseUser: { uid: 'student-1' },
        };

        await uploadPYQ(
          req,
          { status() { return this; }, json() { return this; } },
          (e) => { if (e) throw e; }
        );

        assert.deepEqual(updateFilter, {
          _id: oldRejectedId,
          uploadedBy: 'student-1',
          status: 'rejected',
          isDeleted: false,
        });
        assert.deepEqual(updatePatch, { $set: { isDeleted: true } });
      });

      it('rejects out-of-range year, invalid subject, and mismatched direct storageKey prefix', async () => {
        const pdfFile = {
          originalname: 'os.pdf',
          mimetype: 'application/pdf',
          size: 512,
          buffer: Buffer.from('%PDF-1.4\n%%EOF'),
        };

        // Out-of-range year
        let status1 = 200;
        let err1;
        await uploadPYQ(
          {
            body: { title: 'OS', semester: 'S4', subject: 'PCCST403 - Operating Systems (PCC)', year: '99999' },
            file: pdfFile,
            firebaseUser: { uid: 'u1' },
          },
          { get statusCode() { return status1; }, status(c) { status1 = c; return this; } },
          (e) => { err1 = e; }
        );
        assert.equal(status1, 400);
        assert.match(err1.message, /Valid year is required/);

        // Invalid subject for S4
        let status2 = 200;
        let err2;
        await uploadPYQ(
          {
            body: { title: 'OS', semester: 'S4', subject: 'Fake Subject', year: '2024' },
            file: pdfFile,
            firebaseUser: { uid: 'u1' },
          },
          { get statusCode() { return status2; }, status(c) { status2 = c; return this; } },
          (e) => { err2 = e; }
        );
        assert.equal(status2, 400);
        assert.match(err2.message, /Invalid subject for S4/);

        // Mismatched direct storageKey prefix
        let status3 = 200;
        let err3;
        await registerStudentDirectPYQ(
          {
            firebaseUser: { uid: 'u1' },
            body: {
              title: 'OS 2024',
              semester: 'S4',
              subject: 'PCCST403 - Operating Systems (PCC)',
              year: '2024',
              storageKey: 'educrate/S4/notes/PCCST403_-_Operating_Systems__PCC_/wrong.pdf',
            },
          },
          { status(c) { status3 = c; return this; }, json() { return this; } },
          (e) => { err3 = e; }
        );
        assert.equal(status3, 400);
        assert.match(err3.message, /Invalid storage key/);
      });
    });
  });
});

