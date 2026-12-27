import { coveredOnPage, firstPosition, nearestPage, nextCovered, pageOf } from './splitQueue';

const covered = [2, 7, 49, 50, 120].map((position) => ({
  transaction_id: 1000 - position,
  position,
}));
const next = (from: number, skipped: number[] = []) =>
  nextCovered(covered, new Set(skipped.map((p) => 1000 - p)), from)?.position;

it('maps positions to pages of 50', () => {
  expect([0, 49, 50, 120].map(pageOf)).toEqual([1, 1, 2, 3]);
  expect(firstPosition(3)).toBe(100);
  expect(coveredOnPage(covered, 1).map((c) => c.position)).toEqual([2, 7, 49]);
});

it('takes the next one in list order, passing skipped ones (O1, O2)', () => {
  expect(next(0)).toBe(2);
  expect(next(7)).toBe(7);
  expect(next(8)).toBe(49);
  expect(next(8, [49])).toBe(50);
});

it('returns to earlier ones after the last, and ends when all are skipped (O2, O3)', () => {
  expect(next(121)).toBe(2);
  expect(next(121, [2])).toBe(7);
  expect(next(0, [2, 7, 49, 50, 120])).toBeUndefined();
  expect(nextCovered([], new Set(), 0)).toBeUndefined();
});

it('finds the nearest page, later first (M4)', () => {
  expect(nearestPage(covered, 2)).toBe(2);
  expect(nearestPage(covered, 9)).toBe(3);
  expect(nearestPage([covered[0]!, covered[4]!], 2)).toBe(3);
  expect(nearestPage([], 1)).toBeUndefined();
});
