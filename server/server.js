import express from 'express';
import dotenv from 'dotenv';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import rateLimit from 'express-rate-limit';
import cookieParser from 'cookie-parser';
import connectDB from './config/db.js';
import apiRoutes from './routes/apiRoutes.js';
import { notFound, errorHandler } from './middlewares/errorMiddleware.js';
import { csrfMiddleware } from './middlewares/csrfMiddleware.js';
import { requireJsonContentType } from './middlewares/contentTypeMiddleware.js';
import { mongoSanitize } from './middlewares/mongoSanitizeMiddleware.js';
import { initFirebaseAdmin, isFirebaseAdminReady } from './lib/firebaseAdmin.js';
import { initCronJobs } from './cron/cleanup.js';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.resolve(__dirname, '.env') });

const isVercel = process.env.VERCEL === '1' || Boolean(process.env.VERCEL_ENV);

// Initialize Firebase Admin
initFirebaseAdmin();

// In persistent non-serverless environments, connect immediately and start node-cron
if (!isVercel && process.env.NODE_ENV !== 'test') {
  connectDB().catch((err) => {
    console.error('[db] Initial startup connection error:', err.message);
  });
  initCronJobs();
}

const app = express();

// If behind a reverse proxy (Vercel/Render/Heroku/Nginx), trust the first proxy hop
if (process.env.TRUST_PROXY === 'true' || isVercel) {
  app.set('trust proxy', 1);
}

// Security Middlewares
// M17 — explicit Helmet config with Content-Security-Policy for defence-in-depth
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'", 'https://apis.google.com'],
      styleSrc: ["'self'", "'unsafe-inline'"],
      fontSrc: ["'self'"],
      imgSrc: ["'self'", 'data:', 'https://*.backblazeb2.com', 'https://*.googleusercontent.com'],
      connectSrc: ["'self'", 'https://*.googleapis.com', 'https://*.firebaseio.com', 'https://*.backblazeb2.com'],
      workerSrc: ["'self'", 'blob:'],
      frameSrc: ["'self'", 'blob:', 'https://*.firebaseapp.com', 'https://accounts.google.com'],
      objectSrc: ["'none'"],
      upgradeInsecureRequests: process.env.NODE_ENV === 'production' ? [] : null,
    },
  },
  // Explicit HSTS — eligible for browser preload list
  strictTransportSecurity: {
    maxAge: 63072000,        // 2 years
    includeSubDomains: true,
    preload: true,
  },
  crossOriginOpenerPolicy: { policy: 'same-origin-allow-popups' },
  crossOriginResourcePolicy: { policy: 'same-site' },
}));
app.use(cookieParser());
const parseAllowedOrigins = (value = '') =>
  value
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

const defaultDevOrigins = [
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  'http://localhost:3000',
  'http://127.0.0.1:3000',
];

const allowedOrigins = [
  ...parseAllowedOrigins(process.env.CORS_ORIGINS),
  ...(process.env.NODE_ENV === 'development' ? defaultDevOrigins : []),
];

app.use(
  cors((req, callback) => {
    const origin = req.header('Origin');
    // Allow non-browser clients (curl/Postman/cron) that don't send an Origin header
    if (!origin) return callback(null, { origin: true, credentials: true });

    if (allowedOrigins.includes(origin)) {
      return callback(null, { origin: true, credentials: true });
    }

    // Allow same-origin requests on Vercel / reverse-proxied deployments (e.g. educrate.vercel.app, *.vercel.app, educrate.live)
    const host = (req.get('host') || '').trim();
    const proto = req.protocol || 'https';
    if (host && (origin === `${proto}://${host}` || origin === `https://${host}`)) {
      return callback(null, { origin: true, credentials: true });
    }

    return callback(new Error('Not allowed by CORS'));
  })
);
// M19 — 100kb is plenty for any JSON API payload (login body is <1kb; no endpoint needs 10mb JSON)
app.use(express.json({ limit: '100kb' }));
app.use(express.urlencoded({ extended: true }));

// Prevent NoSQL injection
app.use(mongoSanitize());

// L32 — reject non-JSON Content-Type on state-changing endpoints (multipart uploads are exempt)
app.use('/api', requireJsonContentType);

// CSRF double-submit cookie protection (H6)
app.use(csrfMiddleware);

// Rate limiting
// Global limiter — generous in dev (hot-reloads + double-fetch on every page)
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: process.env.NODE_ENV === 'development' ? 1000 : 300,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: 'Too many requests, please try again later.' },
});
app.use('/api', limiter);

// Stricter limiter for uploads only
const uploadLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: 'Too many uploads, please wait before trying again.' },
});
app.use('/api/resources', (req, res, next) => {
  if (req.method === 'POST') return uploadLimiter(req, res, next);
  next();
});

if (process.env.NODE_ENV === 'development') {
  app.use(morgan('dev'));
}

// Database readiness guard for data-dependent routes in serverless & persistent environments
app.use(async (req, res, next) => {
  // Routes exempt from database connection: health probes and non-API paths
  if (req.path === '/api/health' || !req.path.startsWith('/api')) {
    return next();
  }

  try {
    await connectDB();
    next();
  } catch (err) {
    console.error('[db] Service unavailable for %s %s: %s', req.method, JSON.stringify(req.originalUrl), err.message);
    res.status(503).json({
      error: 'Database service is temporarily unavailable. Please try again shortly.',
    });
  }
});

// API Routes
app.use('/api', apiRoutes);

// SPA fallback — serves the React build for any non-API route.
// Only active in persistent non-Vercel production builds where client/dist is co-located.
// On Vercel, static assets and SPA routing are handled directly by vercel.json.
if (process.env.NODE_ENV === 'production' && !isVercel) {
  const { default: path } = await import('path');
  const { fileURLToPath } = await import('url');
  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  const clientBuild = path.resolve(__dirname, '../client/dist');

  // Rate limiter for serving static files / SPA fallback
  const spaLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 1000,
    standardHeaders: true,
    legacyHeaders: false,
    message: { message: 'Too many requests, please try again later.' },
  });

  app.use(spaLimiter);
  app.use(express.static(clientBuild));

  app.get('*', (req, res) => {
    res.sendFile(path.join(clientBuild, 'index.html'));
  });
}

// Error Handling
app.use(notFound);
app.use(errorHandler);

const PORT = process.env.PORT || 5000;

let server;
// Only start persistent TCP listener when running locally/dev/container, NEVER in Vercel or test runner
if (process.env.NODE_ENV !== 'test' && !isVercel) {
  server = app.listen(PORT, () => {
    const env = process.env.NODE_ENV || 'development';
    const isProd = env === 'production';

    if (!isProd) {
      const firebase = isFirebaseAdminReady() ? '✓ ready' : '✗ not configured (student auth disabled)';
      console.log('');
      console.log('  ┌─────────────────────────────────────────────┐');
      console.log('  │          EduCrate API  ·  DEV               │');
      console.log('  ├─────────────────────────────────────────────┤');
      console.log(`  │  port      ${String(PORT).padEnd(33)} │`);
      console.log(`  │  env       ${env.padEnd(33)} │`);
      console.log(`  │  firebase  ${firebase.padEnd(33)} │`);
      console.log('  ├─────────────────────────────────────────────┤');
      console.log(`  │  http://localhost:${PORT}/api/health             │`);
      console.log('  └─────────────────────────────────────────────┘');
      console.log('');
    } else {
      // Production: structured JSON line — compatible with log aggregators (Datadog, CloudWatch, etc.)
      console.log(JSON.stringify({
        level: 'info',
        msg: 'server_started',
        env,
        pid: process.pid,
        ts: new Date().toISOString(),
      }));
    }
  });

  // Slowloris / connection exhaustion protection
  server.headersTimeout = 20000;  // 20s to receive full headers
  server.requestTimeout = 30000;  // 30s total request timeout
  server.keepAliveTimeout = 65000; // Slightly above typical ALB/proxy 60s idle timeout
}

export { app, server };
export default app;