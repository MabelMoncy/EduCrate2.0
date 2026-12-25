import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { s3 } from '../config/s3.js';
import { getBucketStorageStats } from '../lib/storageService.js';
import { getAdminStorageStats } from './adminController.js';
import Student from '../models/Student.js';

describe('getBucketStorageStats & getAdminStorageStats', () => {
  it('sums paginated Backblaze B2 objects accurately by PDF, thumbnail, and other', async () => {
    const originalSend = s3.send.bind(s3);
    let callCount = 0;

    s3.send = async (command) => {
      callCount += 1;
      if (callCount === 1) {
        assert.equal(command.input.ContinuationToken, undefined);
        return {
          Contents: [
            { Key: 'educrate/S1/notes/a.pdf', Size: 1024 * 1024 },
            { Key: 'educrate/S1/notes/thumbnails/a.webp', Size: 40 * 1024 },
          ],
          IsTruncated: true,
          NextContinuationToken: 'page-2',
        };
      }
      assert.equal(command.input.ContinuationToken, 'page-2');
      return {
        Contents: [
          { Key: 'educrate/pyq/S2/2024/b.pdf', Size: 2 * 1024 * 1024 },
          { Key: 'educrate/misc/readme.txt', Size: 512 },
        ],
        IsTruncated: false,
      };
    };

    try {
      const stats = await getBucketStorageStats();
      assert.equal(stats.totalObjects, 4);
      assert.equal(stats.pdfCount, 2);
      assert.equal(stats.pdfBytes, 3 * 1024 * 1024);
      assert.equal(stats.thumbnailCount, 1);
      assert.equal(stats.thumbnailBytes, 40 * 1024);
      assert.equal(stats.otherCount, 1);
      assert.equal(stats.otherBytes, 512);
      assert.equal(stats.totalBytes, 3 * 1024 * 1024 + 40 * 1024 + 512);
    } finally {
      s3.send = originalSend;
    }
  });

  it('computes split storage stats for Backblaze B2, MongoDB Atlas, and Firebase', async () => {
    const originalSend = s3.send.bind(s3);
    const originalCount = Student.countDocuments;
    const originalReadyStateDescriptor = Object.getOwnPropertyDescriptor(mongoose.connection, 'readyState');
    const originalDbDescriptor = Object.getOwnPropertyDescriptor(mongoose.connection, 'db');

    s3.send = async () => ({
      Contents: [{ Key: 'educrate/S1/notes/doc.pdf', Size: 5000 }],
      IsTruncated: false,
    });
    Student.countDocuments = async () => 12;

    Object.defineProperty(mongoose.connection, 'readyState', {
      configurable: true,
      get: () => 1,
    });
    Object.defineProperty(mongoose.connection, 'db', {
      configurable: true,
      value: {
        command: async () => ({
          dataSize: 10000,
          indexSize: 4096,
          storageSize: 8192,
          collections: 6,
          objects: 120,
        }),
      },
    });

    const req = { query: { refresh: 'true' } };
    let jsonPayload = null;
    const res = {
      json: (payload) => {
        jsonPayload = payload;
        return payload;
      },
    };

    try {
      await getAdminStorageStats(req, res, (err) => {
        throw err;
      });

      assert.equal(jsonPayload.backblaze.totalBytes, 5000);
      assert.equal(jsonPayload.backblaze.limitBytes, 10 * 1024 * 1024 * 1024);
      assert.equal(jsonPayload.mongodb.usedBytes, 14096);
      assert.equal(jsonPayload.mongodb.dataSizeBytes, 10000);
      assert.equal(jsonPayload.mongodb.indexSizeBytes, 4096);
      assert.equal(jsonPayload.mongodb.storageSizeBytes, 8192);
      assert.equal(jsonPayload.mongodb.limitBytes, 512 * 1024 * 1024);
      assert.equal(jsonPayload.firebase.storageUsedBytes, 0);
      assert.equal(jsonPayload.firebase.authLimitMau, 50000);
    } finally {
      s3.send = originalSend;
      Student.countDocuments = originalCount;
      if (originalReadyStateDescriptor) {
        Object.defineProperty(mongoose.connection, 'readyState', originalReadyStateDescriptor);
      }
      if (originalDbDescriptor) {
        Object.defineProperty(mongoose.connection, 'db', originalDbDescriptor);
      }
    }
  });
});

