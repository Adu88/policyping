import { describe, it, expect } from 'vitest';
import { computeReminders, regenerateForExpiryChange } from './schedule';

const T = { y: 2026, m: 7, d: 20 };

describe('computeReminders', () => {
it('normal case: one draft per offset, scheduled_for = expiry - offset, snapshot = expiry', () => {
  const out = computeReminders({ y: 2026, m: 8, d: 15 }, [7, 1], T);
  expect(out).toEqual([
    { scheduledFor: { y: 2026, m: 8, d: 8 }, offsetDays: 7, expirySnapshot: { y: 2026, m: 8, d: 15 } },
    { scheduledFor: { y: 2026, m: 8, d: 14 }, offsetDays: 1, expirySnapshot: { y: 2026, m: 8, d: 15 } },
  ]);
});

it('late upload: 7d slot already past → only the 1d draft survives', () => {
  const out = computeReminders({ y: 2026, m: 7, d: 24 }, [7, 1], T);
  expect(out).toEqual([
    { scheduledFor: { y: 2026, m: 7, d: 23 }, offsetDays: 1, expirySnapshot: { y: 2026, m: 7, d: 24 } },
  ]);
});

it('expiry within the smallest offset → single draft for today', () => {
  const out = computeReminders({ y: 2026, m: 7, d: 21 }, [7, 1], T);
  expect(out).toEqual([
    { scheduledFor: T, offsetDays: 1, expirySnapshot: { y: 2026, m: 7, d: 21 } },
  ]);
});

it('expiry today → still one draft today (last chance, still not post-expiry)', () => {
  const out = computeReminders(T, [7, 1], T);
  expect(out).toEqual([{ scheduledFor: T, offsetDays: 0, expirySnapshot: T }]);
});

it('already expired → NOTHING, never', () => {
  expect(computeReminders({ y: 2026, m: 7, d: 19 }, [7, 1], T)).toEqual([]);
});

it('duplicate offsets are deduped, offsets sorted desc internally', () => {
  const out = computeReminders({ y: 2026, m: 9, d: 1 }, [1, 7, 7], T);
  expect(out.map(o => o.offsetDays)).toEqual([7, 1]);
});
});

describe('regenerateForExpiryChange', () => {
const oldPending = [
  { policyId: 'p1', scheduledFor: { y: 2026, m: 8, d: 8 }, offsetDays: 7, expirySnapshot: { y: 2026, m: 8, d: 15 } },
  { policyId: 'p1', scheduledFor: { y: 2026, m: 8, d: 14 }, offsetDays: 1, expirySnapshot: { y: 2026, m: 8, d: 15 } },
];
it('cancels all old pending and creates drafts from the new expiry', () => {
  const { cancel, create } = regenerateForExpiryChange(oldPending, { y: 2026, m: 9, d: 15 }, [7, 1], T);
  expect(cancel).toEqual(oldPending);
  expect(create).toEqual([
    { scheduledFor: { y: 2026, m: 9, d: 8 }, offsetDays: 7, expirySnapshot: { y: 2026, m: 9, d: 15 } },
    { scheduledFor: { y: 2026, m: 9, d: 14 }, offsetDays: 1, expirySnapshot: { y: 2026, m: 9, d: 15 } },
  ]);
});
it('expiry moved into the past → cancel all, create none', () => {
  const { cancel, create } = regenerateForExpiryChange(oldPending, { y: 2026, m: 7, d: 1 }, [7, 1], T);
  expect(cancel).toHaveLength(2);
  expect(create).toHaveLength(0);
});
});
