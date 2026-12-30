import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { signUploadToken, verifyUploadToken, getUploadActorId, toSafeClientDocument } from './uploadToken.js';

describe('uploadToken — HMAC Presign Binding & Sanitization', () => {
  const originalJwtSecret = process.env.JWT_SECRET;
  const originalUploadSecret = process.env.UPLOAD_TOKEN_SECRET;

  beforeEach(() => {
    delete process.env.UPLOAD_TOKEN_SECRET;
    process.env.JWT_SECRET = 'test-jwt-secret-minimum-32-characters-long';
  });

  afterEach(() => {
    if (originalJwtSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = originalJwtSecret;

    if (originalUploadSecret === undefined) delete process.env.UPLOAD_TOKEN_SECRET;
    else process.env.UPLOAD_TOKEN_SECRET = originalUploadSecret;
  });

  it('signs and verifies a valid token for matching storageKey and actorId', () => {
    const key = 'educrate/S4/notes/OS/123_mod1.pdf';
    const actorId = 'student:uid-123';
    const token = signUploadToken({ storageKey: key, actorId });
    assert.equal(verifyUploadToken(token, { storageKey: key, actorId }), true);
  });

  it('rejects token bound to a different storageKey or actorId with 403 and preserveStorage=true', () => {
    const token = signUploadToken({
      storageKey: 'educrate/S4/notes/OS/123_mod1.pdf',
      actorId: 'student:uid-123',
    });

    assert.throws(
      () => verifyUploadToken(token, {
        storageKey: 'educrate/S4/notes/OS/existing_other.pdf',
        actorId: 'student:uid-123',
      }),
      (err) => err.statusCode === 403 && err.preserveStorage === true
    );

    assert.throws(
      () => verifyUploadToken(token, {
        storageKey: 'educrate/S4/notes/OS/123_mod1.pdf',
        actorId: 'student:attacker-uid',
      }),
      (err) => err.statusCode === 403 && err.preserveStorage === true
    );
  });

  it('rejects expired or tampered tokens', () => {
    const key = 'educrate/S4/notes/OS/123_mod1.pdf';
    const actorId = 'student:uid-123';
    const expired = signUploadToken({ storageKey: key, actorId, ttlMs: -1000 });

    assert.throws(
      () => verifyUploadToken(expired, { storageKey: key, actorId }),
      (err) => err.statusCode === 403 && err.preserveStorage === true
    );

    const valid = signUploadToken({ storageKey: key, actorId });
    const tampered = `${valid.slice(0, -4)}AAAA`;
    assert.throws(
      () => verifyUploadToken(tampered, { storageKey: key, actorId }),
      (err) => err.statusCode === 403 && err.preserveStorage === true
    );
  });

  it('resolves canonical actorId for admin vs student dual sessions', () => {
    assert.equal(
      getUploadActorId({ user: { _id: 'a1' }, firebaseUser: { uid: 's1' }, headers: {} }),
      'student:s1'
    );
    assert.equal(
      getUploadActorId({ user: { _id: 'a1' }, firebaseUser: { uid: 's1' }, headers: { 'x-admin-upload': 'true' } }),
      'admin:a1'
    );
    assert.equal(
      getUploadActorId({ user: { _id: 'a1' }, headers: {} }),
      'admin:a1'
    );
  });

  it('toSafeClientDocument removes internal storage fields without mutating source', () => {
    const doc = {
      _id: '1',
      title: 'Note',
      fileUrl: 'https://s3.example/bucket/educrate/note.pdf',
      storageKey: 'educrate/note.pdf',
      thumbnailKey: 'educrate/thumbnails/note.webp',
      thumbnailUrl: '/api/storage/thumbnail?key=educrate/thumbnails/note.webp',
    };
    const safe = toSafeClientDocument(doc);
    assert.equal(safe.fileUrl, undefined);
    assert.equal(safe.storageKey, undefined);
    assert.equal(safe.thumbnailKey, undefined);
    assert.equal(safe.title, 'Note');
    assert.equal(safe.thumbnailUrl, '/api/storage/thumbnail?key=educrate/thumbnails/note.webp');
  });
});

