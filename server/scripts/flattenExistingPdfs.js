import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { PutObjectCommand } from '@aws-sdk/client-s3';
import {
  flattenPdfBuffer,
  inspectExistingWatermark,
  MAX_FLATTEN_PAGES,
} from '../lib/pdfFlattener.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const THUMBNAIL_KEY_REGEX = /^educrate\/[a-zA-Z0-9_\-/]+\.webp$/;

function parseArgs(argv) {
  const getArgValue = (flag) => {
    const idx = argv.indexOf(flag);
    return idx !== -1 && argv[idx + 1] ? argv[idx + 1].trim() : null;
  };

  const limitRaw = getArgValue('--limit');
  const limit = limitRaw ? Number.parseInt(limitRaw, 10) : 0;
  const maxPagesRaw = getArgValue('--max-pages');
  const maxPages = maxPagesRaw ? Number.parseInt(maxPagesRaw, 10) : MAX_FLATTEN_PAGES;
  const collection = (getArgValue('--collection') || 'all').toLowerCase();

  return {
    dryRun: argv.includes('--dry-run'),
    force: argv.includes('--force'),
    skipThumbnails: argv.includes('--skip-thumbnails'),
    envPath: getArgValue('--env'),
    maxPages: Number.isInteger(maxPages) && maxPages > 0 ? maxPages : MAX_FLATTEN_PAGES,
    limit: Number.isInteger(limit) && limit > 0 ? limit : 0,
    collection: ['all', 'resources', 'pyqs'].includes(collection) ? collection : 'all',
  };
}

function formatMb(bytes) {
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function resolveThumbnailKey(storageKey, existingThumbnailKey) {
  if (existingThumbnailKey && THUMBNAIL_KEY_REGEX.test(existingThumbnailKey)) {
    return existingThumbnailKey;
  }
  const match = /^(educrate\/.+)\/([^/]+)\.pdf$/.exec(storageKey || '');
  if (!match) return null;
  const candidate = `${match[1]}/thumbnails/${match[2]}.webp`;
  return THUMBNAIL_KEY_REGEX.test(candidate) ? candidate : null;
}

function loadWatermarkLogoBytes() {
  const logoPath = path.resolve(__dirname, '../../client/public/logo-watermark.png');
  if (!fs.existsSync(logoPath)) {
    console.warn(`[migrate] Logo not found at ${logoPath}; continuing with text-only watermark fallback.`);
    return null;
  }
  return fs.readFileSync(logoPath);
}

async function processRecord({
  doc,
  modelName,
  logoBytes,
  options,
  stats,
  s3,
  B2_BUCKET,
  getFileBuffer,
  generatePdfThumbnail,
}) {
  const label = `${modelName}:${doc._id} (${doc.storageKey})`;

  if (!doc.storageKey) {
    stats.skipped += 1;
    console.log(`[SKIP] ${label} — no storageKey`);
    return;
  }

  let originalBuffer;
  try {
    originalBuffer = await getFileBuffer(doc.storageKey);
  } catch (err) {
    stats.failed += 1;
    console.error(`[FAIL] ${label} — B2 download error: ${err.message}`);
    return;
  }

  const originalBytes = originalBuffer.byteLength;
  let info;
  try {
    info = await inspectExistingWatermark(originalBuffer);
  } catch (err) {
    stats.failed += 1;
    console.error(`[FAIL] ${label} — PDF inspect error: ${err.message}`);
    return;
  }

  if (info.isAlreadyFlattened && !options.force) {
    stats.skipped += 1;
    console.log(`[SKIP] ${label} — already flattened`);
    return;
  }

  if (info.pageCount > options.maxPages) {
    stats.skipped += 1;
    console.log(
      `[SKIP] ${label} — ${info.pageCount}p exceeds maxPages=${options.maxPages} (keeping compact vector PDF)`
    );
    return;
  }

  let flattenedBuffer;
  try {
    flattenedBuffer = await flattenPdfBuffer(originalBuffer, logoBytes, {
      drawWatermark: !info.hasEduCrateWatermark,
    });
  } catch (err) {
    stats.failed += 1;
    console.error(`[FAIL] ${label} — flatten error: ${err.message}`);
    return;
  }

  const newBytes = flattenedBuffer.byteLength;
  const deltaPct = originalBytes > 0
    ? (((newBytes - originalBytes) / originalBytes) * 100).toFixed(1)
    : '0.0';
  const sign = newBytes >= originalBytes ? '+' : '';
  const watermarkMode = info.hasEduCrateWatermark ? 'preserved-existing' : 'added-fresh';

  stats.totalOldBytes += originalBytes;
  stats.totalNewBytes += newBytes;

  if (options.dryRun) {
    stats.processed += 1;
    console.log(
      `[DRY-RUN] ${label} | ${info.pageCount}p | ${formatMb(originalBytes)} -> ${formatMb(newBytes)} (${sign}${deltaPct}%) | watermark=${watermarkMode}`
    );
    return;
  }

  try {
    await s3.send(
      new PutObjectCommand({
        Bucket: B2_BUCKET,
        Key: doc.storageKey,
        Body: flattenedBuffer,
        ContentType: 'application/pdf',
      })
    );

    const updateFields = {
      fileSize: formatMb(newBytes),
    };

    if (!options.skipThumbnails) {
      const thumbKey = resolveThumbnailKey(doc.storageKey, doc.thumbnailKey);
      if (thumbKey) {
        const thumbBuffer = await generatePdfThumbnail(flattenedBuffer);
        if (thumbBuffer) {
          await s3.send(
            new PutObjectCommand({
              Bucket: B2_BUCKET,
              Key: thumbKey,
              Body: thumbBuffer,
              ContentType: 'image/webp',
              CacheControl: 'public, max-age=31536000, immutable',
            })
          );
          updateFields.thumbnailKey = thumbKey;
          updateFields.thumbnailUrl = `/api/storage/thumbnail?key=${encodeURIComponent(thumbKey)}`;
        }
      }
    }

    await doc.constructor.updateOne({ _id: doc._id }, { $set: updateFields });
    stats.processed += 1;
    console.log(
      `[MIGRATED] ${label} | ${info.pageCount}p | ${formatMb(originalBytes)} -> ${formatMb(newBytes)} (${sign}${deltaPct}%) | watermark=${watermarkMode}`
    );
  } catch (err) {
    stats.failed += 1;
    console.error(`[FAIL] ${label} — upload/DB update error: ${err.message}`);
  }
}

async function main() {
  const options = parseArgs(process.argv.slice(2));

  // Load requested env file BEFORE importing s3.js / db.js (ESM static imports hoist)
  const resolvedEnvPath = options.envPath
    ? path.resolve(process.cwd(), options.envPath)
    : path.resolve(__dirname, '../.env');

  if (options.envPath && options.envPath.includes('..')) {
    throw new Error('Invalid --env path');
  }

  const dotenvResult = dotenv.config({ path: resolvedEnvPath, override: true });
  if (dotenvResult.error) {
    throw new Error(`Unable to load env file (${resolvedEnvPath}): ${dotenvResult.error.message}`);
  }

  const [
    { default: mongoose },
    { default: connectDB },
    { s3, B2_BUCKET },
    { default: Resource },
    { default: PYQ },
    { generatePdfThumbnail, getFileBuffer },
  ] = await Promise.all([
    import('mongoose'),
    import('../config/db.js'),
    import('../config/s3.js'),
    import('../models/Resource.js'),
    import('../models/PYQ.js'),
    import('../lib/storageService.js'),
  ]);

  if (!B2_BUCKET) {
    throw new Error('B2_BUCKET_NAME is required in the selected env file.');
  }

  const conn = await connectDB();
  const dbName = conn?.connection?.name || mongoose.connection?.name || 'unknown';

  console.log(
    `[migrate] Mode=${options.dryRun ? 'DRY-RUN' : 'LIVE'} | Env=${path.basename(resolvedEnvPath)} | MongoDB=${dbName} | B2_BUCKET=${B2_BUCKET} | collection=${options.collection} | maxPages=${options.maxPages} | force=${options.force} | limit=${options.limit || 'none'}`
  );

  const logoBytes = loadWatermarkLogoBytes();

  const targets = [];
  if (options.collection === 'all' || options.collection === 'resources') {
    targets.push({ model: Resource, name: 'Resource' });
  }
  if (options.collection === 'all' || options.collection === 'pyqs') {
    targets.push({ model: PYQ, name: 'PYQ' });
  }

  const stats = {
    processed: 0,
    skipped: 0,
    failed: 0,
    totalOldBytes: 0,
    totalNewBytes: 0,
  };

  let remaining = options.limit;

  for (const target of targets) {
    if (options.limit > 0 && remaining <= 0) break;

    const query = target.model
      .find({ isDeleted: { $ne: true }, storageKey: { $exists: true, $ne: null } })
      .sort({ createdAt: 1 });

    if (options.limit > 0) {
      query.limit(remaining);
    }

    const docs = await query;
    console.log(`[migrate] Found ${docs.length} active ${target.name} document(s)`);

    for (const doc of docs) {
      await processRecord({
        doc,
        modelName: target.name,
        logoBytes,
        options,
        stats,
        s3,
        B2_BUCKET,
        getFileBuffer,
        generatePdfThumbnail,
      });
      if (options.limit > 0) remaining -= 1;
    }
  }

  const netDeltaMb = ((stats.totalNewBytes - stats.totalOldBytes) / (1024 * 1024)).toFixed(2);
  console.log('\n=== Flattening Summary ===');
  console.log(`Target:    MongoDB=${dbName} | B2_BUCKET=${B2_BUCKET}`);
  console.log(`Mode:      ${options.dryRun ? 'DRY-RUN (no files modified)' : 'LIVE'}`);
  console.log(`Processed: ${stats.processed}`);
  console.log(`Skipped:   ${stats.skipped}`);
  console.log(`Failed:    ${stats.failed}`);
  console.log(`Old Size:  ${formatMb(stats.totalOldBytes)}`);
  console.log(`New Size:  ${formatMb(stats.totalNewBytes)} (net ${Number(netDeltaMb) >= 0 ? '+' : ''}${netDeltaMb} MB)`);

  process.exit(stats.failed > 0 ? 1 : 0);
}

main().catch((err) => {
  console.error('[migrate] Fatal error:', err.message || err);
  process.exit(1);
});
