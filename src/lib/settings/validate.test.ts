import { describe, it, expect } from 'vitest';
import { validateSettings } from './validate';

describe('validateSettings', () => {
it('accepts presets and custom offsets, sorted desc, deduped', () => {
  const out = validateSettings({ offsets: [1, 7, 7, 30], sendWindow: { startHour: 9, endHour: 20 } });
  expect(out).toEqual({ ok: true, value: { offsets: [30, 7, 1], sendWindow: { startHour: 9, endHour: 20 } } });
});
it('rejects empty offsets, offsets outside 0..60, and inverted windows', () => {
  expect(validateSettings({ offsets: [], sendWindow: { startHour: 9, endHour: 20 } }).ok).toBe(false);
  expect(validateSettings({ offsets: [90], sendWindow: { startHour: 9, endHour: 20 } }).ok).toBe(false);
  const inv = validateSettings({ offsets: [7], sendWindow: { startHour: 20, endHour: 9 } });
  expect(inv.ok).toBe(false);
  if (!inv.ok) expect(inv.errors.join(' ')).toMatch(/fereastr/);
});
it('rejects windows narrower than 4h (deferred reminders would starve)', () => {
  expect(validateSettings({ offsets: [7], sendWindow: { startHour: 9, endHour: 11 } }).ok).toBe(false);
});
});
