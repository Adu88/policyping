import { describe, expect, it } from 'vitest';
import {
addDays,
calDate,
cmpCalDate,
diffDays,
excelSerialToCalDate,
expiryWithinBounds,
parseValabilitate,
todayInBucharest,
toIsoDate,
} from './dates';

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

describe('todayInBucharest', () => {
it('returns the Bucharest calendar date for a winter (EET, UTC+2) instant', () => {
  expect(todayInBucharest(new Date('2026-01-15T10:00:00Z'))).toEqual({ y: 2026, m: 1, d: 15 });
});

it('rolls to the next local day while UTC is still the previous day (EET, UTC+2)', () => {
  // 22:30Z on 28 Mar = 00:30 on 29 Mar in Bucharest
  expect(todayInBucharest(new Date('2026-03-28T22:30:00Z'))).toEqual({ y: 2026, m: 3, d: 29 });
});

it('handles the spring-forward day (29 Mar 2026, EET → EEST, UTC+3 after 01:00Z)', () => {
  // 21:30Z on 29 Mar = 00:30 on 30 Mar in Bucharest (offset is +3 now)
  expect(todayInBucharest(new Date('2026-03-29T21:30:00Z'))).toEqual({ y: 2026, m: 3, d: 30 });
});

it('handles the fall-back day (25 Oct 2026, EEST → EET at 01:00Z)', () => {
  // Still EEST (+3) before the switch: 21:30Z on 24 Oct = 00:30 on 25 Oct
  expect(todayInBucharest(new Date('2026-10-24T21:30:00Z'))).toEqual({ y: 2026, m: 10, d: 25 });
  // After the switch (+2): 22:30Z on 25 Oct = 00:30 on 26 Oct
  expect(todayInBucharest(new Date('2026-10-25T22:30:00Z'))).toEqual({ y: 2026, m: 10, d: 26 });
});
});

describe('excelSerialToCalDate', () => {
it('converts a known 1900-system serial (45489 = 2024-07-16)', () => {
  expect(excelSerialToCalDate(45489)).toEqual({ y: 2024, m: 7, d: 16 });
});

it('truncates the time fraction of a datetime cell', () => {
  expect(excelSerialToCalDate(45489.4271)).toEqual({ y: 2024, m: 7, d: 16 });
});

it('hits the Unix epoch anchor (25569 = 1970-01-01)', () => {
  expect(excelSerialToCalDate(25569)).toEqual({ y: 1970, m: 1, d: 1 });
});

it('converts a current-era serial (46213 = 2026-07-10)', () => {
  expect(excelSerialToCalDate(46213)).toEqual({ y: 2026, m: 7, d: 10 });
});

it('is exact on an EU DST-switch day (45746 = 2025-03-30) — pure arithmetic, no UTC round trip', () => {
  expect(excelSerialToCalDate(45746)).toEqual({ y: 2025, m: 3, d: 30 });
});

it('throws RangeError for the 1900 leap-bug zone and non-finite input', () => {
  expect(() => excelSerialToCalDate(60)).toThrow(RangeError);
  expect(() => excelSerialToCalDate(0)).toThrow(RangeError);
  expect(() => excelSerialToCalDate(Number.NaN)).toThrow(RangeError);
});
});

describe('expiryWithinBounds', () => {
const today = calDate(2026, 7, 18);

it('accepts an expiry in the near future', () => {
  expect(expiryWithinBounds(calDate(2026, 8, 1), today)).toBe(true);
});

it('accepts exactly today − 365 and rejects one day earlier', () => {
  expect(expiryWithinBounds(calDate(2025, 7, 18), today)).toBe(true);  // −365
  expect(expiryWithinBounds(calDate(2025, 7, 17), today)).toBe(false); // −366
});

it('accepts exactly today + 730 and rejects one day later', () => {
  expect(expiryWithinBounds(calDate(2028, 7, 17), today)).toBe(true);  // +730 (2028 is leap)
  expect(expiryWithinBounds(calDate(2028, 7, 18), today)).toBe(false); // +731
});

it('accepts today itself', () => {
  expect(expiryWithinBounds(today, today)).toBe(true);
});
});

describe('parseValabilitate', () => {
it('parses the canonical 24Broker form', () => {
  expect(parseValabilitate('01/08/2026-31/07/2027')).toEqual({
    start: { y: 2026, m: 8, d: 1 },
    end: { y: 2027, m: 7, d: 31 },
  });
});

it('tolerates spaces around the dash', () => {
  expect(parseValabilitate('01/08/2026 - 31/07/2027')).toEqual({
    start: { y: 2026, m: 8, d: 1 },
    end: { y: 2027, m: 7, d: 31 },
  });
});

it('tolerates leading/trailing whitespace', () => {
  expect(parseValabilitate('  16/07/2026-15/07/2027 ')).toEqual({
    start: { y: 2026, m: 7, d: 16 },
    end: { y: 2027, m: 7, d: 15 },
  });
});

it('accepts 29 February in a leap year', () => {
  expect(parseValabilitate('29/02/2028-28/02/2029')).toEqual({
    start: { y: 2028, m: 2, d: 29 },
    end: { y: 2029, m: 2, d: 28 },
  });
});

it('rejects a non-existent calendar day', () => {
  expect(parseValabilitate('31/02/2026-01/03/2026')).toBeNull();
  expect(parseValabilitate('29/02/2026-01/03/2026')).toBeNull(); // 2026 is not leap
});

it('rejects zero day or month', () => {
  expect(parseValabilitate('00/08/2026-31/07/2027')).toBeNull();
  expect(parseValabilitate('01/00/2026-31/07/2027')).toBeNull();
});

it('rejects ISO-formatted and single-date inputs', () => {
  expect(parseValabilitate('2026-08-01-2027-07-31')).toBeNull();
  expect(parseValabilitate('01/08/2026')).toBeNull();
});

it('rejects empty string and junk', () => {
  expect(parseValabilitate('')).toBeNull();
  expect(parseValabilitate('-')).toBeNull();
});
});
