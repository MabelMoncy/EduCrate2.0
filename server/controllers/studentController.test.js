import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import Student from '../models/Student.js';
import { updateMyProfile } from './studentController.js';

describe('studentController — updateMyProfile', () => {
  let originalFindByIdAndUpdate;

  beforeEach(() => {
    originalFindByIdAndUpdate = Student.findByIdAndUpdate;
  });

  afterEach(() => {
    Student.findByIdAndUpdate = originalFindByIdAndUpdate;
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

  it('strips HTML tags and enforces lengths before updating', async () => {
    let capturedUpdates = null;
    Student.findByIdAndUpdate = async (_id, updates) => {
      capturedUpdates = updates;
      return {
        _id: 's1',
        email: 's@example.com',
        displayName: updates.displayName,
        institution: updates.institution,
      };
    };

    const res = makeRes();
    await updateMyProfile(
      {
        student: { _id: 's1' },
        body: {
          displayName: '  <script>alert(1)</script>Alice  ',
          institution: '<i>MEC</i> Kochi',
        },
      },
      res,
      (e) => { if (e) throw e; }
    );

    assert.equal(capturedUpdates.displayName, 'alert(1)Alice');
    assert.equal(capturedUpdates.institution, 'MEC Kochi');
    assert.equal(res.jsonData.displayName, 'alert(1)Alice');
    assert.equal(res.jsonData.institution, 'MEC Kochi');
  });
});

