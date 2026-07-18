import type { CalDate } from '@/lib/dates';
import { toIsoDate } from '@/lib/dates';

export type DueReminder = {
  reminderId: string; phone: string; plate: string | null; vinTail: string | null;
  expiry: CalDate; policyType: string; vehicleKey: string | null; isConexeBundled: boolean;
};

export type CoalescedGroup = {
  phone: string;
  reminderIds: string[];
  /** A non-bundled member — safe source for per-policy template vars (review HIGH-3). */
  primaryReminderId: string;
  lines: { label: string; expiry: CalDate }[];
};

export function coalesceByPhone(due: DueReminder[]): CoalescedGroup[] {
  const byPhone = new Map<string, DueReminder[]>();
  for (const d of due) (byPhone.get(d.phone) ?? byPhone.set(d.phone, []).get(d.phone)!).push(d);

  const out: CoalescedGroup[] = [];
  for (const [phone, items] of byPhone) {
    const rcaKeys = new Set(items.filter(i => i.policyType === 'RCA' && i.vehicleKey)
      .map(i => `${i.vehicleKey} ${toIsoDate(i.expiry)}`));
    const lines: { label: string; expiry: CalDate }[] = [];
    const reminderIds: string[] = [];
    let primaryReminderId: string | null = null;
    for (const i of items) {
      reminderIds.push(i.reminderId);
      const bundled = i.policyType === 'PRODUSE CONEXE' && i.vehicleKey != null &&
        rcaKeys.has(`${i.vehicleKey} ${toIsoDate(i.expiry)}`);
      if (bundled) continue;
      if (primaryReminderId === null) primaryReminderId = i.reminderId;
      const label = i.plate ?? (i.vinTail ? `șasiu …${i.vinTail}` : i.policyType);
      lines.push({ label, expiry: i.expiry });
    }
    out.push({ phone, reminderIds, primaryReminderId: primaryReminderId ?? reminderIds[0], lines });
  }
  return out;
}
