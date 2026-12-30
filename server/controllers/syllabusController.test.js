import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import Syllabus from '../models/Syllabus.js';
import AuditLog from '../models/AuditLog.js';
import { s3 } from '../config/s3.js';
import { signUploadToken } from '../lib/uploadToken.js';
import {
  MAX_BULK_SYLLABUS_COUNT,
  listSyllabi,
  uploadSyllabus,
  createSyllabusPresignedUpload,
  createSyllabusPresignedUploadBatch,
  registerDirectSyllabus,
  registerDirectSyllabusBatch,
  deleteSyllabus,
  getSyllabusFileUrl,
} from './syllabusController.js';

const createMockRes = () => {
  const res = {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
  return res;
};

describe('syllabusController', () => {
  let originalFind;
  let originalFindById;
  let originalCreate;
  let originalUpdateMany;
  let originalExists;
  let originalAuditCreate;
  let originalS3Send;
  let originalJwtSecret;

  beforeEach(() => {
    originalFind = Syllabus.find;
    originalFindById = Syllabus.findById;
    originalCreate = Syllabus.create;
    originalUpdateMany = Syllabus.updateMany;
    originalExists = Syllabus.exists;
    originalAuditCreate = AuditLog.create;
    originalS3Send = s3.send;
    originalJwtSecret = process.env.JWT_SECRET;
    process.env.JWT_SECRET = 'test-jwt-secret-minimum-32-characters-long';

    AuditLog.create = async () => ({});
    Syllabus.updateMany = async () => {
      throw new Error('updateMany should not be called — old syllabus files must not be replaced');
    };
    Syllabus.exists = async () => null;
    s3.send = async () => ({});
  });

  afterEach(() => {
    Syllabus.find = originalFind;
    Syllabus.findById = originalFindById;
    Syllabus.create = originalCreate;
    Syllabus.updateMany = originalUpdateMany;
    Syllabus.exists = originalExists;
    AuditLog.create = originalAuditCreate;
    s3.send = originalS3Send;
    if (originalJwtSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = originalJwtSecret;
  });

  describe('listSyllabi', () => {
    it('omits fileUrl and returns active syllabi', async () => {
      let capturedQuery = null;
      let capturedSelect = null;

      Syllabus.find = (q) => {
        capturedQuery = q;
        return {
          select(sel) {
            capturedSelect = sel;
            return this;
          },
          sort() {
            return this;
          },
          async lean() {
            return [
              { _id: 's1a', semester: 'S1', title: 'Maths' },
              { _id: 's1b', semester: 'S1', title: 'Chemistry' },
            ];
          },
        };
      };

      const req = { query: { semester: 's1' } };
      const res = createMockRes();
      let nextErr = null;

      await listSyllabi(req, res, (err) => { nextErr = err; });

      assert.equal(nextErr, null);
      assert.deepEqual(capturedQuery, { isDeleted: false, semester: 'S1' });
      assert.equal(capturedSelect, '-fileUrl -storageKey -thumbnailKey');
      assert.equal(res.body.length, 2);
    });

    it('rejects invalid semester filter with 400', async () => {
      const req = { query: { semester: 'S99' } };
      const res = createMockRes();
      let nextErr = null;

      await listSyllabi(req, res, (err) => { nextErr = err; });

      assert.equal(res.statusCode, 400);
      assert.match(nextErr.message, /Invalid semester/i);
    });
  });

  describe('uploadSyllabus', () => {
    it('strips HTML, saves PDF without replacing existing files, and logs audit event', async () => {
      let savedDoc = null;
      let auditDoc = null;

      Syllabus.create = async (doc) => {
        savedDoc = doc;
        return { ...doc, _id: 'new-syl-id' };
      };
      AuditLog.create = async (entry) => {
        auditDoc = entry;
        return entry;
      };

      const pdfBuffer = Buffer.from('%PDF-1.4\n%test syllabus content');
      const req = {
        user: { _id: 'admin-id' },
        body: {
          semester: 's1',
          title: '<script>alert(1)</script>Maths <b>Syllabus</b>',
          description: '<p>2024 Scheme CSE</p>',
        },
        file: {
          originalname: 'maths.pdf',
          mimetype: 'application/pdf',
          size: pdfBuffer.length,
          buffer: pdfBuffer,
        },
      };
      const res = createMockRes();
      let nextErr = null;

      await uploadSyllabus(req, res, (err) => { nextErr = err; });

      assert.equal(nextErr, null);
      assert.equal(res.statusCode, 201);
      assert.equal(savedDoc.semester, 'S1');
      assert.equal(savedDoc.title, 'alert(1)Maths Syllabus');
      assert.equal(savedDoc.description, '2024 Scheme CSE');
      assert.equal(savedDoc.uploadedBy, 'admin');
      assert.ok(savedDoc.storageKey.startsWith('educrate/syllabus/S1/'));
      assert.equal(auditDoc.action, 'CREATE');
      assert.equal(auditDoc.performedBy, 'admin-id');
    });

    it('rejects files with spoofed MIME type (invalid magic bytes)', async () => {
      const req = {
        user: { _id: 'admin-id' },
        body: { semester: 'S2', title: 'COA' },
        file: {
          originalname: 'fake.pdf',
          mimetype: 'application/pdf',
          size: 20,
          buffer: Buffer.from('not-a-real-pdf-file!'),
        },
      };
      const res = createMockRes();
      let nextErr = null;

      await uploadSyllabus(req, res, (err) => { nextErr = err; });

      assert.equal(res.statusCode, 400);
      assert.match(nextErr.message, /PDF format/i);
    });

    it('rejects missing file with 400', async () => {
      const req = { user: { _id: 'admin-id' }, body: { semester: 'S1' }, file: null };
      const res = createMockRes();
      let nextErr = null;

      await uploadSyllabus(req, res, (err) => { nextErr = err; });

      assert.equal(res.statusCode, 400);
      assert.match(nextErr.message, /Please upload a PDF file/i);
    });
  });

  describe('createSyllabusPresignedUpload & batch', () => {
    it('returns a presigned URL under educrate/syllabus/<sem>/', async () => {
      const req = {
        user: { _id: 'admin-id' },
        body: {
          semester: 'S3',
          fileName: 'coa.pdf',
          fileSize: 5 * 1024 * 1024,
          contentType: 'application/pdf',
        },
      };
      const res = createMockRes();
      let nextErr = null;

      await createSyllabusPresignedUpload(req, res, (err) => { nextErr = err; });

      assert.equal(nextErr, null);
      assert.ok(res.body.storageKey.startsWith('educrate/syllabus/S3/'));
      assert.ok(res.body.storageKey.endsWith('.pdf'));
    });

    it('allows presigning up to 10 PDFs in a single semester batch', async () => {
      assert.equal(MAX_BULK_SYLLABUS_COUNT, 10);

      const files = Array.from({ length: 10 }, (_, idx) => ({
        fileName: `subject_${idx + 1}.pdf`,
        fileSize: 4 * 1024 * 1024,
        contentType: 'application/pdf',
      }));

      const req = {
        user: { _id: 'admin-id' },
        body: { semester: 'S1', files },
      };
      const res = createMockRes();
      let nextErr = null;

      await createSyllabusPresignedUploadBatch(req, res, (err) => { nextErr = err; });

      assert.equal(nextErr, null);
      assert.equal(res.body.uploads.length, 10);
      assert.ok(res.body.uploads.every((u) => u.storageKey.startsWith('educrate/syllabus/S1/')));
    });

    it('rejects presign batch with more than 10 PDFs', async () => {
      const files = Array.from({ length: 11 }, (_, idx) => ({
        fileName: `subject_${idx + 1}.pdf`,
        fileSize: 4 * 1024 * 1024,
        contentType: 'application/pdf',
      }));

      const req = {
        user: { _id: 'admin-id' },
        body: { semester: 'S1', files },
      };
      const res = createMockRes();
      let nextErr = null;

      await createSyllabusPresignedUploadBatch(req, res, (err) => { nextErr = err; });

      assert.equal(res.statusCode, 400);
      assert.match(nextErr.message, /1 and 10/);
    });

    it('rejects non-PDF contentType', async () => {
      const req = {
        user: { _id: 'admin-id' },
        body: {
          semester: 'S3',
          fileName: 'bad.exe',
          fileSize: 1024,
          contentType: 'application/octet-stream',
        },
      };
      const res = createMockRes();
      let nextErr = null;

      await createSyllabusPresignedUpload(req, res, (err) => { nextErr = err; });

      assert.equal(res.statusCode, 400);
      assert.match(nextErr.message, /Only PDF/i);
    });
  });

  describe('registerDirectSyllabus & batch', () => {
    it('rejects storageKey outside selected semester syllabus prefix', async () => {
      const req = {
        user: { _id: 'admin-id' },
        body: {
          semester: 'S1',
          title: 'Maths',
          storageKey: 'educrate/syllabus/S2/123_wrong.pdf',
        },
      };
      const res = createMockRes();
      let nextErr = null;

      await registerDirectSyllabus(req, res, (err) => { nextErr = err; });

      assert.equal(res.statusCode, 400);
      assert.match(nextErr.message, /Invalid storage key/i);
    });

    it('registers verified direct PDF without replacing old files', async () => {
      s3.send = async (cmd) => {
        if (cmd.constructor.name === 'HeadObjectCommand') {
          return { ContentLength: 4 * 1024 * 1024 };
        }
        return { Body: Readable.from([Buffer.from('%PDF-')]) };
      };

      let savedDoc = null;
      Syllabus.create = async (doc) => {
        savedDoc = doc;
        return { ...doc, _id: 'direct-syl-id' };
      };

      const key = 'educrate/syllabus/S2/123456_coa.pdf';
      const req = {
        user: { _id: 'admin-id' },
        body: {
          semester: 'S2',
          title: 'COA',
          description: 'Computer Organization',
          storageKey: key,
          uploadToken: signUploadToken({ storageKey: key, actorId: 'admin:admin-id' }),
        },
      };
      const res = createMockRes();
      let nextErr = null;

      await registerDirectSyllabus(req, res, (err) => { nextErr = err; });

      assert.equal(nextErr, null);
      assert.equal(res.statusCode, 201);
      assert.equal(savedDoc.semester, 'S2');
      assert.equal(savedDoc.title, 'COA');
      assert.equal(savedDoc.fileSize, '4.00 MB');
    });

    it('registers up to 10 direct PDFs in a batch and rejects duplicate keys', async () => {
      s3.send = async (cmd) => {
        if (cmd.constructor.name === 'HeadObjectCommand') {
          return { ContentLength: 4 * 1024 * 1024 };
        }
        return { Body: Readable.from([Buffer.from('%PDF-')]) };
      };

      const createdDocs = [];
      Syllabus.create = async (doc) => {
        const created = { ...doc, _id: `syl-${createdDocs.length + 1}` };
        createdDocs.push(created);
        return created;
      };

      const items = Array.from({ length: 10 }, (_, idx) => {
        const key = `educrate/syllabus/S1/12345_${idx}_subj.pdf`;
        return {
          title: `Subject ${idx + 1}`,
          description: '',
          storageKey: key,
          uploadToken: signUploadToken({ storageKey: key, actorId: 'admin:admin-id' }),
        };
      });

      const req = {
        user: { _id: 'admin-id' },
        body: { semester: 'S1', items },
      };
      const res = createMockRes();
      let nextErr = null;

      await registerDirectSyllabusBatch(req, res, (err) => { nextErr = err; });

      assert.equal(nextErr, null);
      assert.equal(res.statusCode, 201);
      assert.equal(res.body.uploadedCount, 10);
      assert.equal(res.body.failedCount, 0);
      assert.equal(createdDocs.length, 10);

      // Duplicate key rejection
      const dupReq = {
        user: { _id: 'admin-id' },
        body: {
          semester: 'S1',
          items: [
            { title: 'A', storageKey: 'educrate/syllabus/S1/dup.pdf' },
            { title: 'B', storageKey: 'educrate/syllabus/S1/dup.pdf' },
          ],
        },
      };
      const dupRes = createMockRes();
      let dupErr = null;

      await registerDirectSyllabusBatch(dupReq, dupRes, (err) => { dupErr = err; });

      assert.equal(dupRes.statusCode, 400);
      assert.match(dupErr.message, /Duplicate storage keys/i);
    });
  });

  describe('deleteSyllabus', () => {
    it('soft-deletes existing syllabus and creates DELETE audit entry', async () => {
      let saved = false;
      let auditDoc = null;

      Syllabus.findById = async () => ({
        _id: 'syl-1',
        title: 'Maths',
        isDeleted: false,
        async save() {
          saved = true;
          this.isDeleted = true;
        },
      });
      AuditLog.create = async (entry) => {
        auditDoc = entry;
        return entry;
      };

      const req = { params: { id: 'syl-1' }, user: { _id: 'admin-id' } };
      const res = createMockRes();
      let nextErr = null;

      await deleteSyllabus(req, res, (err) => { nextErr = err; });

      assert.equal(nextErr, null);
      assert.equal(saved, true);
      assert.equal(auditDoc.action, 'DELETE');
      assert.match(res.body.message, /trash/i);
    });

    it('returns 404 when syllabus does not exist or is already deleted', async () => {
      Syllabus.findById = async () => null;

      const req = { params: { id: 'missing' }, user: { _id: 'admin-id' } };
      const res = createMockRes();
      let nextErr = null;

      await deleteSyllabus(req, res, (err) => { nextErr = err; });

      assert.equal(res.statusCode, 404);
      assert.match(nextErr.message, /not found/i);
    });
  });

  describe('getSyllabusFileUrl', () => {
    it('returns 404 for deleted syllabus', async () => {
      Syllabus.findById = async () => ({ _id: 'syl-1', isDeleted: true });

      const req = { params: { id: 'syl-1' }, query: {} };
      const res = createMockRes();
      let nextErr = null;

      await getSyllabusFileUrl(req, res, (err) => { nextErr = err; });

      assert.equal(res.statusCode, 404);
      assert.match(nextErr.message, /not found/i);
    });
  });
});
