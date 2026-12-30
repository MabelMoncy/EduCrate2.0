import crypto from 'node:crypto';

const DEFAULT_UPLOAD_TOKEN_TTL_MS = 15 * 60 * 1000; // 15 minutes (exceeds 5-min presign + upload)
const SAFE_FIELDS_OMISSION = '-fileUrl -storageKey -thumbnailKey';

const getUploadTokenSecret = () => {
  const secret = process.env.UPLOAD_TOKEN_SECRET || process.env.JWT_SECRET;
  if (!secret) {
    const err = new Error('Server upload signing secret is not configured');
    err.statusCode = 500;
    throw err;
  }
  return secret;
};

/**
 * Resolves the canonical uploader actor identifier from the authenticated request.
 * Must match between presign generation and direct-upload registration.
 */
export const getUploadActorId = (req) => {
  const requestedAdminMode = req?.headers?.['x-admin-upload'] === 'true' || !req?.firebaseUser;
  if (req?.user && requestedAdminMode) {
    return `admin:${String(req.user._id || req.user.id || 'admin')}`;
  }
  if (req?.firebaseUser?.uid) {
    return `student:${String(req.firebaseUser.uid)}`;
  }
  if (req?.user) {
    return `admin:${String(req.user._id || req.user.id || 'admin')}`;
  }
  return '';
};

/**
 * Signs an HMAC-SHA256 token binding a presigned storageKey to the uploader actorId and expiry.
 */
export const signUploadToken = ({ storageKey, actorId, ttlMs = DEFAULT_UPLOAD_TOKEN_TTL_MS }) => {
  if (!storageKey || !actorId) {
    throw new Error('storageKey and actorId are required to sign upload token');
  }
  const secret = getUploadTokenSecret();
  const exp = Date.now() + ttlMs;
  const payload = Buffer.from(JSON.stringify({ k: storageKey, a: actorId, e: exp })).toString('base64url');
  const sig = crypto.createHmac('sha256', secret).update(payload).digest('base64url');
  return `${payload}.${sig}`;
};

/**
 * Verifies an uploadToken against the expected storageKey and actorId.
 * Throws a 403 error with preserveStorage=true on failure so storage cleanup is never triggered.
 */
export const verifyUploadToken = (token, { storageKey, actorId }) => {
  const reject = (message = 'Invalid or expired upload authorization token') => {
    const err = new Error(message);
    err.statusCode = 403;
    err.preserveStorage = true;
    throw err;
  };

  if (!token || typeof token !== 'string' || !storageKey || !actorId) {
    reject();
  }

  const dotIdx = token.indexOf('.');
  if (dotIdx <= 0 || dotIdx !== token.lastIndexOf('.')) {
    reject();
  }

  const payload = token.slice(0, dotIdx);
  const sig = token.slice(dotIdx + 1);
  if (!payload || !sig) {
    reject();
  }

  const secret = getUploadTokenSecret();
  const expectedSig = crypto.createHmac('sha256', secret).update(payload).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);

  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    reject();
  }

  let parsed;
  try {
    parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
  } catch {
    reject();
  }

  if (
    !parsed ||
    parsed.k !== storageKey ||
    parsed.a !== actorId ||
    typeof parsed.e !== 'number' ||
    Date.now() > parsed.e
  ) {
    reject();
  }

  return true;
};

/**
 * Strips internal Backblaze B2 object keys/URLs from API responses.
 */
export const toSafeClientDocument = (doc) => {
  if (!doc || typeof doc !== 'object') return doc;
  const plain = typeof doc.toObject === 'function' ? doc.toObject() : { ...doc };
  delete plain.fileUrl;
  delete plain.storageKey;
  delete plain.thumbnailKey;
  return plain;
};

export { SAFE_FIELDS_OMISSION };

