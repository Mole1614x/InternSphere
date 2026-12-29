import assert from 'node:assert/strict';
import { test } from 'node:test';
import { internshipProgress, percentage } from '../src/features/workspace/progress.js';

test('daily goal uses the eight-hour target and clamps overtime', () => {
  assert.equal(percentage(4.5, 8), 56.25);
  assert.equal(percentage(9, 8), 100);
});

test('progress handles invalid or zero totals', () => {
  assert.equal(percentage(5, 0), 0);
  assert.equal(percentage(-1, 8), 0);
  assert.equal(percentage(Infinity, 8), 0);
});

test('day count and completed calendar days are deliberately distinct', () => {
  const result = internshipProgress({ currentDay: 21, totalDays: 60, completedDays: 20 });
  assert.deepEqual(result, {
    currentDay: 21, totalDays: 60, completedDays: 20, remainingDays: 40,
    progress: 20 / 60 * 100,
  });
});

test('progress input is clamped and supports completed internships', () => {
  assert.deepEqual(internshipProgress({ currentDay: 65, totalDays: 60, completedDays: 65 }), {
    currentDay: 60, totalDays: 60, completedDays: 60, remainingDays: 0, progress: 100,
  });
  assert.equal(internshipProgress({ currentDay: 2, totalDays: 0, completedDays: 1 }).progress, 0);
});
