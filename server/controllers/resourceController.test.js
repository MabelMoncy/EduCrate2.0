import assert from 'node:assert/strict';
import test, { describe, it, beforeEach, afterEach } from 'node:test';
import Resource from '../models/Resource.js';
import Student from '../models/Student.js';
import {
  MAX_BULK_NOTES_COUNT,
  buildResourceQuery,
  getResourceFileUrl,
  streamResourceFile,
  uploadResource,
  updateResourcePin,
  toggleBookmark,
  getMyBookmarks,
  getMyUploads,
  createPresignedUploadBatch,
  registerDirectResource,
  registerDirectResourcesBatch,
} from './resourceController.js';

test('buildResourceQuery applies exact filters', () => {
  const query = buildResourceQuery({
    semester: 'S4',
    subject: 'Operating Systems',
    type: 'notes',
    isPinned: 'true',
  });

  assert.equal(query.semester, 'S4');
  assert.deepEqual(query.subject, { $eq: 'Operating Systems' });
  assert.equal(query.type, 'notes');
  assert.equal(query.isPinned, true);
});

test('buildResourceQuery escapes search regex input', () => {
  const query = buildResourceQuery({ search: 'OS (unit 1).' });

  assert.ok(query.$or);
  assert.equal(query.$or.length, 5);
  assert.match('OS (unit 1). notes', query.$or[0].title);
  assert.doesNotMatch('OS unit 1x notes', query.$or[0].title);
});

test('buildResourceQuery ignores non-string query operator objects', () => {
  const query = buildResourceQuery({
    subject: { $ne: null },
    search: { $regex: '.*' },
  });

  assert.equal(query.subject, undefined);
  assert.equal(query.$or, undefined);
});

describe('resourceController — Soft-delete guards, bookmarks & upload validation', () => {
  let originalFindById;
  let originalFindByIdAndUpdate;
  let originalFind;
  let originalStudentFindOne;

  beforeEach(() => {
    originalFindById = Resource.findById;
    originalFindByIdAndUpdate = Resource.findByIdAndUpdate;
    originalFind = Resource.find;
    originalStudentFindOne = Student.findOne;
  });

  afterEach(() => {
    Resource.findById = originalFindById;
    Resource.findByIdAndUpdate = originalFindByIdAndUpdate;
    Resource.find = originalFind;
    Student.findOne = originalStudentFindOne;
  });

  const makeRes = () => {
    let statusCode = 200;
    let jsonData = null;
    return {
      get statusCode() { return statusCode; },
      status(code) { statusCode = code; return this; },
      json(data) { jsonData = data; return this; },
      get jsonData() { return jsonData; },
    };
  };

  it('getResourceFileUrl rejects soft-deleted resource with 404', async () => {
    Resource.findById = async () => ({ _id: 'r1', isDeleted: true, storageKey: 'k' });
    const res = makeRes();
    let err;
    await getResourceFileUrl({ params: { id: 'r1' }, query: {} }, res, (e) => { err = e; });
    assert.equal(res.statusCode, 404);
    assert.match(err.message, /Resource not found/);
  });

  it('streamResourceFile rejects soft-deleted resource with 404', async () => {
    Resource.findById = async () => ({ _id: 'r1', isDeleted: true, storageKey: 'k' });
    const res = makeRes();
    let err;
    await streamResourceFile({ params: { id: 'r1' } }, res, (e) => { err = e; });
    assert.equal(res.statusCode, 404);
    assert.match(err.message, /Resource not found/);
  });

  it('toggleBookmark rejects soft-deleted resource with 404', async () => {
    Resource.findById = async () => ({ _id: 'r1', isDeleted: true });
    const res = makeRes();
    let err;
    await toggleBookmark({ params: { id: 'r1' }, student: { firebaseUid: 'u1' } }, res, (e) => { err = e; });
    assert.equal(res.statusCode, 404);
    assert.match(err.message, /Resource not found/);
  });

  it('updateResourcePin rejects soft-deleted resource with 404 without updating', async () => {
    let updateCalled = false;
    Resource.findById = async () => ({ _id: 'r1', isDeleted: true });
    Resource.findByIdAndUpdate = async () => {
      updateCalled = true;
      return null;
    };
    const res = makeRes();
    let err;
    await updateResourcePin({ params: { id: 'r1' }, body: { isPinned: true } }, res, (e) => { err = e; });
    assert.equal(updateCalled, false);
    assert.equal(res.statusCode, 404);
    assert.match(err.message, /Resource not found/);
  });

  it('getMyBookmarks filters isDeleted: false via populate match and drops null entries', async () => {
    let capturedPopulate = null;
    Student.findOne = () => ({
      populate: async (opts) => {
        capturedPopulate = opts;
        return {
          savedResources: [{ _id: 'r1', title: 'Valid Note' }, null],
        };
      },
    });
    const res = makeRes();
    await getMyBookmarks({ student: { firebaseUid: 'u1' } }, res, (e) => { if (e) throw e; });

    assert.equal(capturedPopulate.path, 'savedResources');
    assert.deepEqual(capturedPopulate.match, { isDeleted: false });
    assert.equal(capturedPopulate.select, '-fileUrl');
    assert.deepEqual(res.jsonData, [{ _id: 'r1', title: 'Valid Note' }]);
  });

  it('getMyUploads filters isDeleted: false and omits fileUrl', async () => {
    let capturedQuery = null;
    let capturedSelect = null;
    Resource.find = (query) => {
      capturedQuery = query;
      return {
        select(sel) {
          capturedSelect = sel;
          return {
            sort: async () => [{ _id: 'r1', title: 'Active Upload' }],
          };
        },
      };
    };
    const res = makeRes();
    await getMyUploads({ firebaseUser: { uid: 'u1' } }, res, (e) => { if (e) throw e; });

    assert.deepEqual(capturedQuery, { uploadedBy: 'u1', isDeleted: false });
    assert.equal(capturedSelect, '-fileUrl');
    assert.deepEqual(res.jsonData, [{ _id: 'r1', title: 'Active Upload' }]);
  });

  it('uploadResource rejects non-string title or blank HTML-only title with 400', async () => {
    const file = {
      originalname: 'notes.pdf',
      mimetype: 'application/pdf',
      size: 100,
      buffer: Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF'),
    };

    // Non-string title
    const res1 = makeRes();
    let err1;
    await uploadResource(
      { body: { title: 123, semester: 'S1', subject: 'Programming in C' }, file },
      res1,
      (e) => { err1 = e; }
    );
    assert.equal(res1.statusCode, 400);
    assert.match(err1.message, /Title is required/);

    // HTML-only title
    const res2 = makeRes();
    let err2;
    await uploadResource(
      { body: { title: '<script></script>', semester: 'S2', subject: 'Programming in C' }, file },
      res2,
      (e) => { err2 = e; }
    );
    assert.equal(res2.statusCode, 400);
    assert.match(err2.message, /Title is required/);
  });

  it('MAX_BULK_NOTES_COUNT enforces 5 PDFs per batch', () => {
    assert.equal(MAX_BULK_NOTES_COUNT, 5);
  });

  it('createPresignedUploadBatch rejects PYQ requests and enforces 1..5 PDF limit and single semester/subject validation', async () => {
    const validFileMeta = { fileName: 'module1.pdf', fileSize: 1024, contentType: 'application/pdf' };

    // Rejects PYQ type
    const resPyq = makeRes();
    let errPyq;
    await createPresignedUploadBatch(
      { body: { type: 'pyq', semester: 'S4', subject: 'PCCST403 - Operating Systems (PCC)', files: [validFileMeta] } },
      resPyq,
      (e) => { errPyq = e; }
    );
    assert.equal(resPyq.statusCode, 400);
    assert.match(errPyq.message, /only supported for study notes/);

    // Rejects > 5 files
    const resTooMany = makeRes();
    let errTooMany;
    await createPresignedUploadBatch(
      {
        body: {
          type: 'notes',
          semester: 'S4',
          subject: 'PCCST403 - Operating Systems (PCC)',
          files: Array.from({ length: 6 }, () => validFileMeta),
        },
      },
      resTooMany,
      (e) => { errTooMany = e; }
    );
    assert.equal(resTooMany.statusCode, 400);
    assert.match(errTooMany.message, /between 1 and 5 PDF notes/);

    // Rejects invalid subject for selected semester
    const resBadSubj = makeRes();
    let errBadSubj;
    await createPresignedUploadBatch(
      {
        body: {
          type: 'notes',
          semester: 'S4',
          subject: 'Programming in C',
          files: [validFileMeta],
        },
      },
      resBadSubj,
      (e) => { errBadSubj = e; }
    );
    assert.equal(resBadSubj.statusCode, 400);
    assert.match(errBadSubj.message, /Invalid subject for S4/);

    // Rejects non-PDF contentType inside batch
    const resBadMime = makeRes();
    let errBadMime;
    await createPresignedUploadBatch(
      {
        body: {
          type: 'notes',
          semester: 'S4',
          subject: 'PCCST403 - Operating Systems (PCC)',
          files: [validFileMeta, { fileName: 'image.png', fileSize: 512, contentType: 'image/png' }],
        },
      },
      resBadMime,
      (e) => { errBadMime = e; }
    );
    assert.equal(resBadMime.statusCode, 400);
    assert.match(errBadMime.message, /Only PDF files are allowed/);

    // Generates unique storage keys across concurrent requests with identical filenames
    const resBatchA = makeRes();
    const resBatchB = makeRes();
    await Promise.all([
      createPresignedUploadBatch(
        {
          body: {
            type: 'notes',
            semester: 'S4',
            subject: 'PCCST403 - Operating Systems (PCC)',
            files: [validFileMeta],
          },
        },
        resBatchA,
        (e) => { if (e) throw e; }
      ),
      createPresignedUploadBatch(
        {
          body: {
            type: 'notes',
            semester: 'S4',
            subject: 'PCCST403 - Operating Systems (PCC)',
            files: [validFileMeta],
          },
        },
        resBatchB,
        (e) => { if (e) throw e; }
      ),
    ]);
    assert.equal(resBatchA.jsonData.uploads.length, 1);
    assert.equal(resBatchB.jsonData.uploads.length, 1);
    assert.notEqual(
      resBatchA.jsonData.uploads[0].storageKey,
      resBatchB.jsonData.uploads[0].storageKey
    );
  });

  it('createPresignedUploadBatch supports kind=pyq with per-file years and large (>3.4 MB up to 30 MB) PDFs', async () => {
    const validSubject = 'PCCST403 - Operating Systems (PCC)';
    const resPyqBatch = makeRes();
    await createPresignedUploadBatch(
      {
        body: {
          kind: 'pyq',
          semester: 'S4',
          subject: validSubject,
          files: [
            {
              fileName: 'OS_May_2023.pdf',
              fileSize: 8 * 1024 * 1024, // 8 MB (> 3.4 MB)
              contentType: 'application/pdf',
              year: 2023,
            },
            {
              fileName: 'OS_May_2024.pdf',
              fileSize: 25 * 1024 * 1024, // 25 MB (up to 30 MB)
              contentType: 'application/pdf',
              year: 2024,
            },
          ],
        },
      },
      resPyqBatch,
      (e) => { if (e) throw e; }
    );

    assert.equal(resPyqBatch.jsonData.uploads.length, 2);
    assert.match(
      resPyqBatch.jsonData.uploads[0].storageKey,
      /^educrate\/pyq\/S4\/2023\/PCCST403_-_Operating_Systems__PCC_\//
    );
    assert.match(
      resPyqBatch.jsonData.uploads[1].storageKey,
      /^educrate\/pyq\/S4\/2024\/PCCST403_-_Operating_Systems__PCC_\//
    );

    // Rejects > 5 PYQ files
    const resTooMany = makeRes();
    let errTooMany;
    await createPresignedUploadBatch(
      {
        body: {
          kind: 'pyq',
          semester: 'S4',
          subject: validSubject,
          files: Array.from({ length: 6 }, () => ({
            fileName: 'OS_2024.pdf',
            fileSize: 1024,
            contentType: 'application/pdf',
            year: 2024,
          })),
        },
      },
      resTooMany,
      (e) => { errTooMany = e; }
    );
    assert.equal(resTooMany.statusCode, 400);
    assert.match(errTooMany.message, /between 1 and 5 PYQ PDFs/);

    // Rejects invalid year in PYQ batch
    const resBadYear = makeRes();
    let errBadYear;
    await createPresignedUploadBatch(
      {
        body: {
          kind: 'pyq',
          semester: 'S4',
          subject: validSubject,
          files: [
            {
              fileName: 'OS.pdf',
              fileSize: 1024,
              contentType: 'application/pdf',
              year: 'not-a-year',
            },
          ],
        },
      },
      resBadYear,
      (e) => { errBadYear = e; }
    );
    assert.equal(resBadYear.statusCode, 400);
    assert.match(errBadYear.message, /Valid year/);

    // Rejects file > 30 MB
    const resOver30 = makeRes();
    let errOver30;
    await createPresignedUploadBatch(
      {
        body: {
          kind: 'pyq',
          semester: 'S4',
          subject: validSubject,
          files: [
            {
              fileName: 'OS_2024.pdf',
              fileSize: 31 * 1024 * 1024,
              contentType: 'application/pdf',
              year: 2024,
            },
          ],
        },
      },
      resOver30,
      (e) => { errOver30 = e; }
    );
    assert.equal(resOver30.statusCode, 400);
    assert.match(errOver30.message, /between 1 byte and 30 MB/);
  });

  it('registerDirectResourcesBatch rejects PYQ type, > 5 items, cross-subject storageKeys, and duplicate keys', async () => {
    const validSubject = 'PCCST403 - Operating Systems (PCC)';
    const validPrefix = 'educrate/S4/notes/PCCST403_-_Operating_Systems__PCC_/';

    // Rejects PYQ type
    const resPyq = makeRes();
    let errPyq;
    await registerDirectResourcesBatch(
      {
        body: {
          type: 'pyq',
          semester: 'S4',
          subject: validSubject,
          items: [{ title: 'Mod 1', storageKey: `${validPrefix}1_mod1.pdf` }],
        },
      },
      resPyq,
      (e) => { errPyq = e; }
    );
    assert.equal(resPyq.statusCode, 400);
    assert.match(errPyq.message, /only supported for study notes/);

    // Rejects > 5 items
    const resTooMany = makeRes();
    let errTooMany;
    await registerDirectResourcesBatch(
      {
        body: {
          semester: 'S4',
          subject: validSubject,
          items: Array.from({ length: 6 }, (_, i) => ({
            title: `Mod ${i + 1}`,
            storageKey: `${validPrefix}${i}_mod.pdf`,
          })),
        },
      },
      resTooMany,
      (e) => { errTooMany = e; }
    );
    assert.equal(resTooMany.statusCode, 400);
    assert.match(errTooMany.message, /between 1 and 5 PDF notes/);

    // Rejects storageKey belonging to a different semester/subject
    const resCrossFolder = makeRes();
    let errCrossFolder;
    await registerDirectResourcesBatch(
      {
        body: {
          semester: 'S4',
          subject: validSubject,
          items: [{ title: 'Mod 1', storageKey: 'educrate/S2/notes/Programming_in_C/1_mod1.pdf' }],
        },
      },
      resCrossFolder,
      (e) => { errCrossFolder = e; }
    );
    assert.equal(resCrossFolder.statusCode, 400);
    assert.match(errCrossFolder.message, /Invalid storage key for selected semester and subject/);

    // Rejects duplicate storageKeys in the same batch
    const resDup = makeRes();
    let errDup;
    await registerDirectResourcesBatch(
      {
        body: {
          semester: 'S4',
          subject: validSubject,
          items: [
            { title: 'Mod 1', storageKey: `${validPrefix}1_mod1.pdf` },
            { title: 'Mod 2', storageKey: `${validPrefix}1_mod1.pdf` },
          ],
        },
      },
      resDup,
      (e) => { errDup = e; }
    );
    assert.equal(resDup.statusCode, 400);
    assert.match(errDup.message, /Duplicate storage keys/);
  });

  it('registerDirectResource rejects storageKey whose prefix does not match semester/type/subject', async () => {
    const res = makeRes();
    let err;
    await registerDirectResource(
      {
        body: {
          title: 'OS Module 1',
          semester: 'S4',
          subject: 'PCCST403 - Operating Systems (PCC)',
          type: 'notes',
          storageKey: 'educrate/S2/notes/Programming_in_C/wrong_folder.pdf',
        },
        firebaseUser: { uid: 'u1' },
      },
      res,
      (e) => { err = e; }
    );
    assert.equal(res.statusCode, 400);
    assert.match(err.message, /Invalid storage key/);
  });
});
