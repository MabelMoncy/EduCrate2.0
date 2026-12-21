import assert from 'node:assert/strict';
import test, { describe, it, beforeEach, afterEach } from 'node:test';
import Resource from '../models/Resource.js';
import Student from '../models/Student.js';
import {
  buildResourceQuery,
  getResourceFileUrl,
  streamResourceFile,
  uploadResource,
  updateResourcePin,
  toggleBookmark,
  getMyBookmarks,
  getMyUploads,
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
});
