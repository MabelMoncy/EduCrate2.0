import assert from 'node:assert/strict';
import test from 'node:test';
import {
  MAX_BULK_NOTES_FILES,
  deriveTitleFromFilename,
  getFileFingerprint,
  runWithConcurrency,
} from './bulkNotesUtils.js';

test('MAX_BULK_NOTES_FILES is capped at 5', () => {
  assert.equal(MAX_BULK_NOTES_FILES, 5);
});

test('deriveTitleFromFilename formats PDF filenames cleanly', () => {
  assert.equal(
    deriveTitleFromFilename('Module_1_-_CPU_Scheduling.pdf'),
    'Module 1 - CPU Scheduling'
  );
  assert.equal(
    deriveTitleFromFilename('  OS__Unit_2_Deadlocks.PDF '),
    'OS Unit 2 Deadlocks'
  );
  assert.equal(deriveTitleFromFilename('.pdf'), 'Untitled Note');
  assert.equal(deriveTitleFromFilename(''), 'Untitled Note');
});

test('getFileFingerprint distinguishes different files', () => {
  const f1 = getFileFingerprint({ name: 'a.pdf', size: 100, lastModified: 1000 });
  const f2 = getFileFingerprint({ name: 'a.pdf', size: 200, lastModified: 1000 });
  assert.notEqual(f1, f2);
});

test('runWithConcurrency respects concurrency limit and preserves item order', async () => {
  let active = 0;
  let peakActive = 0;
  const items = [10, 20, 30, 40, 50];

  const results = await runWithConcurrency(items, 2, async (value) => {
    active += 1;
    peakActive = Math.max(peakActive, active);
    await new Promise((resolve) => setTimeout(resolve, 10));
    active -= 1;
    return value * 2;
  });

  assert.ok(peakActive <= 2, `Expected peak concurrency <= 2, got ${peakActive}`);
  assert.deepEqual(results, [20, 40, 60, 80, 100]);
});

