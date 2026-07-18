import { describe, it, expect } from 'vitest';
import { stalenessFromLastImport, STALE_AFTER_DAYS } from './staleness';

describe('stalenessFromLastImport', () => {
  const now = new Date('2026-07-18T09:00:00Z'); // 12:00 Europe/Bucharest

  it('returns level none when no import exists', () => {
    const s = stalenessFromLastImport(null, now);
    expect(s.level).toBe('none');
    expect(s.days).toBeNull();
  });

  it('counts calendar days in Europe/Bucharest, not 24h blocks', () => {
    // 2026-07-17 23:30 Bucharest == 2026-07-17T20:30:00Z -> exactly 1 calendar day ago
    const s = stalenessFromLastImport(new Date('2026-07-17T20:30:00Z'), now);
    expect(s.days).toBe(1);
    expect(s.level).toBe('ok');
  });

  it('treats exactly 9 days as still ok (threshold is strictly greater)', () => {
    const s = stalenessFromLastImport(new Date('2026-07-09T09:00:00Z'), now);
    expect(s.days).toBe(STALE_AFTER_DAYS);
    expect(s.level).toBe('ok');
  });

  it('flags more than 9 days as stale', () => {
    const s = stalenessFromLastImport(new Date('2026-07-08T09:00:00Z'), now);
    expect(s.days).toBe(10);
    expect(s.level).toBe('stale');
  });
});
