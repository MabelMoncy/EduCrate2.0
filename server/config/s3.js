import { S3Client } from '@aws-sdk/client-s3';
import dotenv from 'dotenv';

dotenv.config();

const endpoint = process.env.B2_ENDPOINT || 'https://s3.eu-central-003.backblazeb2.com';
const region = process.env.B2_REGION || 'eu-central-003';
const isTestEnv = process.env.NODE_ENV === 'test' || Boolean(process.env.NODE_TEST_CONTEXT);
const accessKeyId = process.env.B2_KEY_ID || (isTestEnv ? 'mock-b2-key-id' : undefined);
const secretAccessKey = process.env.B2_APPLICATION_KEY || (isTestEnv ? 'mock-b2-application-key' : undefined);

export const s3 = new S3Client({
  endpoint,
  region,
  forcePathStyle: true,
  requestChecksumCalculation: 'WHEN_REQUIRED',
  responseChecksumValidation: 'WHEN_REQUIRED',
  credentials: accessKeyId && secretAccessKey ? {
    accessKeyId,
    secretAccessKey,
  } : undefined,
});

export const B2_BUCKET = process.env.B2_BUCKET_NAME || 'educrate-storage-dev';
