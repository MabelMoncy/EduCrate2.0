import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import User from '../models/User.js';
import { admin, isFirebaseAdminReady } from '../lib/firebaseAdmin.js';
import { tokenBlacklist } from '../lib/tokenBlacklist.js';
import { isLockedOut, recordFailedAttempt, clearFailedAttempts } from '../lib/loginAttempts.js';

const MAX_JWT_TTL_MS = 4 * 60 * 60 * 1000;

const getJwtSecret = () => {
  const secret = process.env.JWT_SECRET;
  if (!secret) {
    throw new Error('JWT_SECRET is not configured on the server');
  }
  if (process.env.NODE_ENV === 'production' && secret.length < 32) {
    throw new Error('JWT_SECRET must be at least 32 characters in production');
  }
  return secret;
};

const signToken = (userId, role) => {
  const secret = getJwtSecret();
  const jti = crypto.randomUUID();
  const token = jwt.sign({ id: userId, role, jti }, secret, { algorithm: 'HS256', expiresIn: '4h' });
  return { token, jti };
};

const COOKIE_OPTIONS = {
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: 'strict',
  maxAge: 4 * 60 * 60 * 1000, // 4 hours in ms
};

const issueAdminCookies = (res, user) => {
  const { token } = signToken(user._id, user.role);
  const csrfToken = crypto.randomUUID();

  // Set JWT as httpOnly cookie — inaccessible to JavaScript
  res.cookie('educrate_token', token, COOKIE_OPTIONS);

  // Set CSRF token as readable cookie — client reads and echoes as X-CSRF-Token header
  res.cookie('csrf_token', csrfToken, {
    ...COOKIE_OPTIONS,
    httpOnly: false, // must be JS-readable for the client to send as a header
  });

  // Token is NOT in the response body — only user metadata is returned
  return {
    user: {
      id: user._id,
      email: user.email,
      role: user.role,
    },
  };
};

const loginAdmin = async (req, res, next) => {
  try {
    if (process.env.NODE_ENV === 'production' && process.env.ENABLE_PASSWORD_ADMIN_LOGIN !== 'true') {
      res.status(403);
      throw new Error('Password login is disabled. Please sign in with Google.');
    }

    const email = req.body.email?.trim().toLowerCase();
    const { password } = req.body;

    if (!email || !password) {
      res.status(400);
      throw new Error('Email and password are required');
    }

    // Progressive lockout check — blocks brute-force after 10 consecutive failures
    const clientIp = req.ip || req.socket?.remoteAddress || 'unknown';
    const lockStatus = await isLockedOut(clientIp);
    if (lockStatus.locked) {
      res.status(429);
      throw new Error(`Too many failed login attempts. Please try again in ${lockStatus.remainingMinutes} minutes.`);
    }

    const user = await User.findOne({ email });
    if (!user) {
      await recordFailedAttempt(clientIp);
      res.status(401);
      throw new Error('Invalid credentials');
    }

    if (user.role !== 'admin' || !user.password) {
      await recordFailedAttempt(clientIp);
      res.status(401);
      throw new Error('Invalid credentials');
    }

    const passwordMatches = await bcrypt.compare(password, user.password);
    if (!passwordMatches) {
      await recordFailedAttempt(clientIp);
      res.status(401);
      throw new Error('Invalid credentials');
    }

    // Successful login — clear any previous failed attempts
    await clearFailedAttempts(clientIp);

    res.json(issueAdminCookies(res, user));
  } catch (error) {
    next(error);
  }
};

const loginAdminWithGoogle = async (req, res, next) => {
  try {
    if (!isFirebaseAdminReady()) {
      res.status(503);
      throw new Error('Google authentication is not configured on the server');
    }

    const clientIp = req.ip || req.socket?.remoteAddress || 'unknown';
    const authHeader = typeof req.headers.authorization === 'string' ? req.headers.authorization.trim() : '';
    const idToken = authHeader.toLowerCase().startsWith('bearer ') ? authHeader.substring(7).trim() : '';

    let decoded;
    try {
      // checkRevoked=true rejects disabled or revoked Firebase accounts.
      // Passing idToken directly ensures empty/missing tokens are also rejected and rate-tracked.
      decoded = await admin.auth().verifyIdToken(idToken, true);
    } catch (_error) {
      const lockStatus = await isLockedOut(clientIp);
      if (lockStatus.locked) {
        res.status(429);
        throw new Error(`Too many failed login attempts. Please try again in ${lockStatus.remainingMinutes} minutes.`);
      }
      await recordFailedAttempt(clientIp);
      res.status(401);
      throw new Error('Invalid or expired Google sign-in token');
    }

    if (decoded.firebase?.sign_in_provider !== 'google.com') {
      const lockStatus = await isLockedOut(clientIp);
      if (lockStatus.locked) {
        res.status(429);
        throw new Error(`Too many failed login attempts. Please try again in ${lockStatus.remainingMinutes} minutes.`);
      }
      await recordFailedAttempt(clientIp);
      res.status(403);
      throw new Error('Only Google sign-in is allowed for admin access');
    }

    const email = typeof decoded.email === 'string' ? decoded.email.trim().toLowerCase() : '';
    if (!email || decoded.email_verified !== true) {
      const lockStatus = await isLockedOut(clientIp);
      if (lockStatus.locked) {
        res.status(429);
        throw new Error(`Too many failed login attempts. Please try again in ${lockStatus.remainingMinutes} minutes.`);
      }
      await recordFailedAttempt(clientIp);
      res.status(403);
      throw new Error('A verified Google email is required for admin access');
    }

    const user = await User.findOne({ email, role: 'admin' });
    if (!user) {
      const lockStatus = await isLockedOut(clientIp);
      if (lockStatus.locked) {
        res.status(429);
        throw new Error(`Too many failed login attempts. Please try again in ${lockStatus.remainingMinutes} minutes.`);
      }
      await recordFailedAttempt(clientIp);
      res.status(403);
      throw new Error('Access denied. This Google account is not authorized as an admin.');
    }

    await clearFailedAttempts(clientIp);
    res.json(issueAdminCookies(res, user));
  } catch (error) {
    next(error);
  }
};

const logoutAdmin = async (req, res, next) => {
  try {
    const token = req.cookies?.educrate_token;
    const secret = process.env.JWT_SECRET;
    if (token && secret) {
      try {
        // Verify signature before adding JTI to prevent unauthenticated blacklist poisoning
        const decoded = jwt.verify(token, secret, { algorithms: ['HS256'] });
        if (decoded?.jti) {
          const maxExpMs = Date.now() + MAX_JWT_TTL_MS;
          const expMs = decoded.exp ? Math.min(decoded.exp * 1000, maxExpMs) : maxExpMs;
          await tokenBlacklist.add(decoded.jti, new Date(expMs));
        }
      } catch (_verifyErr) {
        // Invalid, forged, or already-expired token: do not pollute blacklist, still clear cookies
      }
    }

    const clearOptions = {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'strict',
    };

    res.clearCookie('educrate_token', clearOptions);
    res.clearCookie('csrf_token', {
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'strict',
    });

    res.json({ message: 'Logged out successfully' });
  } catch (error) {
    next(error);
  }
};

const getAdminSession = async (req, res) => {
  res.json({
    user: {
      id: req.user._id,
      email: req.user.email,
      role: req.user.role,
    },
  });
};

export { loginAdmin, loginAdminWithGoogle, logoutAdmin, getAdminSession };
