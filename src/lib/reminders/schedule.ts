import type { CalDate } from '@/lib/dates';
import { addDays, cmpCalDate } from '@/lib/dates';

export type ReminderDraft = { policyId: string; scheduledFor: CalDate; offsetDays: number; expirySnapshot: CalDate };

export function computeReminders(
expiry: CalDate, offsets: number[], today: CalDate,
): Omit<ReminderDraft, 'policyId'>[] {
if (cmpCalDate(expiry, today) < 0) return [];                 // never post-expiry
const uniq = [...new Set(offsets)].sort((a, b) => b - a);
const out: Omit<ReminderDraft, 'policyId'>[] = [];
for (const off of uniq) {
  const slot = addDays(expiry, -off);
  if (cmpCalDate(slot, today) >= 0) out.push({ scheduledFor: slot, offsetDays: off, expirySnapshot: expiry });
}
if (out.length === 0) {
  // all slots in the past but expiry is today-or-later → one last-chance draft today
  const off = Math.min(...uniq.map(o => o));
  const effective = Math.min(off, Math.max(0, dayGap(today, expiry)));
  out.push({ scheduledFor: today, offsetDays: effective, expirySnapshot: expiry });
}
return out;
}

function dayGap(a: CalDate, b: CalDate): number {
// local helper: days from a to b using addDays-compatible arithmetic
let d = a, n = 0;
while (cmpCalDate(d, b) < 0 && n < 40000) { d = addDays(d, 1); n++; }
return n;
}

export function regenerateForExpiryChange(
oldPending: ReminderDraft[], newExpiry: CalDate, offsets: number[], today: CalDate,
): { cancel: ReminderDraft[]; create: Omit<ReminderDraft, 'policyId'>[] } {
return {
  cancel: [...oldPending],
  create: cmpCalDate(newExpiry, today) < 0 ? [] : computeReminders(newExpiry, offsets, today),
};
}
