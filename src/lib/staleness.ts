import { diffDays, todayInBucharest } from '@/lib/dates';

export const STALE_AFTER_DAYS = 9;

export type Staleness = { days: number | null; level: 'none' | 'ok' | 'stale' };

export function stalenessFromLastImport(lastImportAt: Date | null, now: Date): Staleness {
  if (lastImportAt === null) return { days: null, level: 'none' };
  const importDay = todayInBucharest(lastImportAt);
  const today = todayInBucharest(now);
  const days = diffDays(importDay, today);
  return { days, level: days > STALE_AFTER_DAYS ? 'stale' : 'ok' };
}
