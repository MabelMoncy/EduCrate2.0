import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { initializeApp, getApps, deleteApp } from 'firebase-admin/app';
import { loginAdmin, loginAdminWithGoogle } from './authController.js';
import { admin } from '../lib/firebaseAdmin.js';
import User from '../models/User.js';

describe('authController — Google-only admin authentication & security', () => {
  const originalJwtSecret = process.env.JWT_SECRET;
  const LoginAttempt = mongoose.models.LoginAttempt;
  let testApp = null;
  let originalAuth = admin.auth;
  let originalFindOne = User.findOne;
  let originalAttemptFindOne = LoginAttempt.findOne;
  let originalAttemptFindOneAndUpdate = LoginAttempt.findOneAndUpdate;
  let originalAttemptDeleteOne = LoginAttempt.deleteOne;

  beforeEach(() => {
    process.env.JWT_SECRET = 'test-jwt-secret-minimum-32-characters-long';
    originalAuth = admin.auth;
    originalFindOne = User.findOne;
    originalAttemptFindOne = LoginAttempt.findOne;
    originalAttemptFindOneAndUpdate = LoginAttempt.findOneAndUpdate;
    originalAttemptDeleteOne = LoginAttempt.deleteOne;
    LoginAttempt.findOne = async () => null;
    LoginAttempt.findOneAndUpdate = async () => ({ attempts: 1 });
    LoginAttempt.deleteOne = async () => ({ deletedCount: 0 });
    if (getApps().length === 0) {
      testApp = initializeApp({ projectId: 'educrate-auth-tests' });
    }
  });

  afterEach(async () => {
    if (originalJwtSecret === undefined) {
      delete process.env.JWT_SECRET;
    } else {
      process.env.JWT_SECRET = originalJwtSecret;
    }
    admin.auth = originalAuth;
    User.findOne = originalFindOne;
    LoginAttempt.findOne = originalAttemptFindOne;
    LoginAttempt.findOneAndUpdate = originalAttemptFindOneAndUpdate;
    LoginAttempt.deleteOne = originalAttemptDeleteOne;
    if (testApp) {
      await deleteApp(testApp);
      testApp = null;
    }
  });

  const makeRes = () => {
    const cookies = {};
    let statusCode = 200;
    let jsonData = null;
    return {
      get statusCode() { return statusCode; },
      get jsonData() { return jsonData; },
      get cookies() { return cookies; },
      status(code) { statusCode = code; return this; },
      json(data) { jsonData = data; return this; },
      cookie(name, val, opts) { cookies[name] = { val, opts }; return this; },
    };
  };

  it('rejects missing Bearer token with 401', async () => {
    admin.auth = () => ({
      verifyIdToken: async (token) => {
        assert.equal(token, '');
        throw new Error('Missing token');
      },
    });
    const req = { headers: {}, ip: '127.0.0.10' };
    const res = makeRes();
    let err;
    await loginAdminWithGoogle(req, res, (e) => { err = e; });
    assert.equal(res.statusCode, 401);
    assert.match(err.message, /Invalid or expired Google sign-in token/i);
  });

  it('rejects non-Google sign-in provider with 403', async () => {
    admin.auth = () => ({
      verifyIdToken: async () => ({
        email: 'admin@example.com',
        email_verified: true,
        firebase: { sign_in_provider: 'password' },
      }),
    });

    const req = { headers: { authorization: 'Bearer valid-token' }, ip: '127.0.0.11' };
    const res = makeRes();
    let err;
    await loginAdminWithGoogle(req, res, (e) => { err = e; });
    assert.equal(res.statusCode, 403);
    assert.match(err.message, /Only Google sign-in/i);
  });

  it('rejects unverified Google email with 403', async () => {
    admin.auth = () => ({
      verifyIdToken: async () => ({
        email: 'admin@example.com',
        email_verified: false,
        firebase: { sign_in_provider: 'google.com' },
      }),
    });

    const req = { headers: { authorization: 'Bearer valid-token' }, ip: '127.0.0.12' };
    const res = makeRes();
    let err;
    await loginAdminWithGoogle(req, res, (e) => { err = e; });
    assert.equal(res.statusCode, 403);
    assert.match(err.message, /verified Google email/i);
  });

  it('rejects any Google account not registered as admin in MongoDB with 403', async () => {
    admin.auth = () => ({
      verifyIdToken: async () => ({
        email: 'student@example.com',
        email_verified: true,
        firebase: { sign_in_provider: 'google.com' },
      }),
    });
    let queriedFilter = null;
    User.findOne = async (filter) => {
      queriedFilter = filter;
      return null;
    };

    const req = { headers: { authorization: 'Bearer valid-token' }, ip: '127.0.0.13' };
    const res = makeRes();
    let err;
    await loginAdminWithGoogle(req, res, (e) => { err = e; });
    assert.deepEqual(queriedFilter, { email: 'student@example.com', role: 'admin' });
    assert.equal(res.statusCode, 403);
    assert.match(err.message, /not authorized as an admin/i);
  });

  it('issues httpOnly JWT and CSRF cookies without exposing token in body for authorized admin', async () => {
    admin.auth = () => ({
      verifyIdToken: async (token, checkRevoked) => {
        assert.equal(token, 'valid-google-token');
        assert.equal(checkRevoked, true);
        return {
          email: 'Educrate2026@gmail.com',
          email_verified: true,
          firebase: { sign_in_provider: 'google.com' },
        };
      },
    });
    User.findOne = async ({ email, role }) => {
      assert.equal(email, 'educrate2026@gmail.com');
      assert.equal(role, 'admin');
      return { _id: 'admin-id-1', email: 'educrate2026@gmail.com', role: 'admin' };
    };

    const req = { headers: { authorization: 'Bearer valid-google-token' }, ip: '127.0.0.14' };
    const res = makeRes();
    let err;
    await loginAdminWithGoogle(req, res, (e) => { err = e; });

    assert.equal(err, undefined);
    assert.ok(res.cookies.educrate_token, 'educrate_token cookie must be set');
    assert.equal(res.cookies.educrate_token.opts.httpOnly, true);
    assert.equal(res.cookies.educrate_token.opts.sameSite, 'strict');
    assert.ok(res.cookies.csrf_token, 'csrf_token cookie must be set');
    assert.equal(res.cookies.csrf_token.opts.httpOnly, false);
    assert.equal(res.jsonData.token, undefined, 'JWT must not appear in JSON response body');
    assert.deepEqual(res.jsonData.user, {
      id: 'admin-id-1',
      email: 'educrate2026@gmail.com',
      role: 'admin',
    });
  });

  it('rejects password login for a Google-only admin account with no password field', async () => {
    User.findOne = async () => ({
      _id: 'admin-id-1',
      email: 'educrate2026@gmail.com',
      role: 'admin',
    });

    const req = {
      body: { email: 'educrate2026@gmail.com', password: 'any-password' },
      ip: '127.0.0.15',
    };
    const res = makeRes();
    let err;
    await loginAdmin(req, res, (e) => { err = e; });
    assert.equal(res.statusCode, 401);
    assert.equal(err.message, 'Invalid credentials');
  });
});

