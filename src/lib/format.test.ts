import { describe, it, expect } from 'vitest';
import { formatRoDate, formatRoDateTime, formatEur } from './format';

describe('format helpers', () => {
  it('formats ISO dates as DD.MM.YYYY', () => {
    expect(formatRoDate('2026-07-25')).toBe('25.07.2026');
    expect(formatRoDate('2026-01-02')).toBe('02.01.2026');
  });

  it('formats timestamps in Europe/Bucharest', () => {
    // July: Bucharest is UTC+3
    expect(formatRoDateTime(new Date('2026-07-18T11:30:00Z'))).toBe('18.07.2026 14:30');
    // January: Bucharest is UTC+2
    expect(formatRoDateTime(new Date('2026-01-18T11:30:00Z'))).toBe('18.01.2026 13:30');
  });

  it('formats euro amounts with Romanian decimal comma', () => {
    expect(formatEur(0.04)).toBe('0,04 EUR');
    expect(formatEur(1.5)).toBe('1,50 EUR');
  });
});
