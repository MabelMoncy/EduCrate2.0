import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import {
  S3Client,
  GetBucketCorsCommand,
  PutBucketCorsCommand,
} from '@aws-sdk/client-s3';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.resolve(__dirname, '../.env') });

const DEFAULT_ALLOWED_ORIGINS = [
  'https://educrate.live',
  'https://www.educrate.live',
  'http://localhost:5173',
  'http://127.0.0.1:5173',
];

const parseArgs = (argv) => {
  const bucketIndex = argv.indexOf('--bucket');
  const bucket =
    bucketIndex !== -1 && argv[bucketIndex + 1]
      ? argv[bucketIndex + 1].trim()
      : '';

  return {
    checkOnly: argv.includes('--check'),
    bucket,
  };
};

const resolveAllowedOrigins = () => {
  const extra = (process.env.B2_CORS_ORIGINS || process.env.CORS_ORIGINS || '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  return [...new Set([...DEFAULT_ALLOWED_ORIGINS, ...extra])];
};

const main = async () => {
  const { checkOnly, bucket: cliBucket } = parseArgs(process.argv.slice(2));
  const endpoint = process.env.B2_ENDPOINT || 'https://s3.eu-central-003.backblazeb2.com';
  const region = process.env.B2_REGION || 'eu-central-003';
  const bucket = cliBucket || process.env.B2_BUCKET_NAME;
  const accessKeyId = process.env.B2_KEY_ID;
  const secretAccessKey = process.env.B2_APPLICATION_KEY;

  if (!bucket) {
    throw new Error('Bucket name is required (set B2_BUCKET_NAME or pass --bucket <name>).');
  }
  if (!accessKeyId || !secretAccessKey) {
    throw new Error('B2_KEY_ID and B2_APPLICATION_KEY are required in server/.env.');
  }

  const client = new S3Client({
    endpoint,
    region,
    forcePathStyle: true,
    requestChecksumCalculation: 'WHEN_REQUIRED',
    responseChecksumValidation: 'WHEN_REQUIRED',
    credentials: { accessKeyId, secretAccessKey },
  });

  if (checkOnly) {
    try {
      const current = await client.send(new GetBucketCorsCommand({ Bucket: bucket }));
      console.log(`Current CORS rules for "${bucket}":`);
      console.log(JSON.stringify(current.CORSRules || [], null, 2));
    } catch (err) {
      if (err?.name === 'NoSuchCORSConfiguration' || err?.$metadata?.httpStatusCode === 404) {
        console.log(`No CORS rules configured on bucket "${bucket}".`);
      } else {
        throw err;
      }
    }
    return;
  }

  const allowedOrigins = resolveAllowedOrigins();
  const corsRules = [
    {
      ID: 'EduCrateDirectBrowserUploads',
      AllowedOrigins: allowedOrigins,
      AllowedMethods: ['PUT', 'GET', 'HEAD'],
      AllowedHeaders: [
        'content-type',
        'authorization',
        'x-amz-content-sha256',
        'x-amz-date',
        'x-amz-security-token',
        'x-id',
      ],
      ExposeHeaders: ['ETag', 'x-amz-request-id'],
      MaxAgeSeconds: 3600,
    },
  ];

  await client.send(
    new PutBucketCorsCommand({
      Bucket: bucket,
      CORSConfiguration: { CORSRules: corsRules },
    })
  );

  const verified = await client.send(new GetBucketCorsCommand({ Bucket: bucket }));
  console.log(`Applied CORS rules to bucket "${bucket}" (${endpoint}):`);
  console.log(JSON.stringify(verified.CORSRules || [], null, 2));
};

main().catch((err) => {
  console.error('Failed to configure Backblaze B2 CORS:', err.message);
  process.exit(1);
});
