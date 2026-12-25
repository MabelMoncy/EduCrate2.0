import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { filterAdminItems, getAvailableSubjects, getAvailableYears } from './adminFilters.js';

const sampleItems = [
  {
    _id: '1',
    title: 'Module 1 Algorithms',
    semester: 'S3',
    subject: 'Data Structures',
    type: 'notes',
    isPinned: true,
    createdAt: '2026-10-15T10:00:00.000Z',
  },
  {
    _id: '2',
    title: 'DBMS End Sem Paper',
    semester: 'S4',
    subject: 'Database Management',
    year: 2024,
    uploadedByRole: 'student',
    isPinned: false,
    createdAt: '2026-11-05T14:30:00.000Z',
  },
  {
    _id: '3',
    title: 'OS Module 2 Notes',
    semester: 'S4',
    subject: 'Operating Systems',
    type: 'notes',
    isPinned: false,
    createdAt: '2025-12-20T09:00:00.000Z',
  },
];

describe('adminFilters', () => {
  it('filters by semester, name, year, and date range', () => {
    assert.equal(filterAdminItems(sampleItems, { semester: 'S4' }).length, 2);
    assert.equal(filterAdminItems(sampleItems, { search: 'algorithms' }).length, 1);
    assert.equal(filterAdminItems(sampleItems, { year: '2024' }).length, 1);
    assert.equal(filterAdminItems(sampleItems, { year: '2025' }).length, 1);
    assert.equal(
      filterAdminItems(sampleItems, { dateFrom: '2026-10-01', dateTo: '2026-10-31' }).length,
      1
    );
  });

  it('filters by pinned status, uploader role, and type', () => {
    assert.equal(filterAdminItems(sampleItems, { pinned: 'pinned' }).length, 1);
    assert.equal(filterAdminItems(sampleItems, { uploadedByRole: 'student' }).length, 1);
    assert.equal(filterAdminItems(sampleItems, { type: 'notes' }).length, 2);
  });

  it('sorts by oldest, title-asc, and pinned-first', () => {
    const oldest = filterAdminItems(sampleItems, { sortBy: 'oldest' });
    assert.equal(oldest[0]._id, '3');

    const alpha = filterAdminItems(sampleItems, { sortBy: 'title-asc' });
    assert.equal(alpha[0]._id, '2');

    const pinnedFirst = filterAdminItems(sampleItems, { sortBy: 'pinned-first' });
    assert.equal(pinnedFirst[0]._id, '1');
  });

  it('extracts available subjects and years cleanly', () => {
    assert.deepEqual(getAvailableSubjects(sampleItems, 'S4'), [
      'Database Management',
      'Operating Systems',
    ]);
    assert.deepEqual(getAvailableYears(sampleItems), [2026, 2025, 2024]);
  });
});

