import { describe, expect, it } from 'vitest';
import { addDays, calDate, cmpCalDate, diffDays, toIsoDate } from './dates';

describe('calDate / toIsoDate', () => {
it('builds a CalDate literal', () => {
  expect(calDate(2026, 7, 18)).toEqual({ y: 2026, m: 7, d: 18 });
});

it('formats ISO with zero padding', () => {
  expect(toIsoDate(calDate(2026, 8, 1))).toBe('2026-08-01');
  expect(toIsoDate(calDate(2026, 11, 30))).toBe('2026-11-30');
});
});

describe('cmpCalDate', () => {
it('returns 0 for equal dates', () => {
  expect(cmpCalDate(calDate(2026, 7, 18), calDate(2026, 7, 18))).toBe(0);
});

it('returns -1 when a < b (year, month and day levels)', () => {
  expect(cmpCalDate(calDate(2025, 12, 31), calDate(2026, 1, 1))).toBe(-1);
  expect(cmpCalDate(calDate(2026, 6, 30), calDate(2026, 7, 1))).toBe(-1);
  expect(cmpCalDate(calDate(2026, 7, 17), calDate(2026, 7, 18))).toBe(-1);
});

it('returns 1 when a > b', () => {
  expect(cmpCalDate(calDate(2026, 7, 19), calDate(2026, 7, 18))).toBe(1);
});
});

describe('addDays', () => {
it('crosses a month boundary', () => {
  expect(addDays(calDate(2026, 7, 28), 7)).toEqual({ y: 2026, m: 8, d: 4 });
});

it('crosses a year boundary', () => {
  expect(addDays(calDate(2026, 12, 30), 5)).toEqual({ y: 2027, m: 1, d: 4 });
});

it('handles leap and non-leap February', () => {
  expect(addDays(calDate(2028, 2, 28), 1)).toEqual({ y: 2028, m: 2, d: 29 });
  expect(addDays(calDate(2026, 2, 28), 1)).toEqual({ y: 2026, m: 3, d: 1 });
});

it('subtracts with negative day counts', () => {
  expect(addDays(calDate(2026, 1, 1), -1)).toEqual({ y: 2025, m: 12, d: 31 });
});

it('is DST-immune: adding 2 days across the 29 Mar 2026 EU switch is exactly 2 calendar days', () => {
  expect(addDays(calDate(2026, 3, 28), 2)).toEqual({ y: 2026, m: 3, d: 30 });
});
});

describe('diffDays', () => {
it('returns b - a in days', () => {
  expect(diffDays(calDate(2026, 7, 10), calDate(2026, 7, 17))).toBe(7);
});

it('is negative when b is before a', () => {
  expect(diffDays(calDate(2026, 7, 17), calDate(2026, 7, 10))).toBe(-7);
});

it('counts exact calendar days across the DST week (27 Mar → 3 Apr 2026)', () => {
  expect(diffDays(calDate(2026, 3, 27), calDate(2026, 4, 3))).toBe(7);
});
});
