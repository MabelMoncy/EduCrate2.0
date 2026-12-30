import jwt from 'jsonwebtoken';

const DEFAULT_UPLOAD_TOKEN_TTL_MS = 15 * 60 * 1000; // 15 minutes (exceeds 5-min presign + upload)
const UPLOAD_TOKEN_PURPOSE = 'direct-upload';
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
 * Signs an HS256 JWT binding a presigned storageKey to the uploader actorId and expiry.
 */
export const signUploadToken = ({ storageKey, actorId, ttlMs = DEFAULT_UPLOAD_TOKEN_TTL_MS }) => {
  if (!storageKey || !actorId) {
    throw new Error('storageKey and actorId are required to sign upload token');
  }
  const secret = getUploadTokenSecret();
  const exp = Math.floor((Date.now() + ttlMs) / 1000);
  return jwt.sign(
    { k: storageKey, a: actorId, p: UPLOAD_TOKEN_PURPOSE, exp },
    secret,
    { algorithm: 'HS256' }
  );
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

  const secret = getUploadTokenSecret();
  let parsed;
  try {
    parsed = jwt.verify(token, secret, { algorithms: ['HS256'] });
  } catch {
    reject();
  }

  if (
    !parsed ||
    parsed.p !== UPLOAD_TOKEN_PURPOSE ||
    parsed.k !== storageKey ||
    parsed.a !== actorId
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
