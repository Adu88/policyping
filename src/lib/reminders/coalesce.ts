import type { CalDate } from '@/lib/dates';
import { toIsoDate } from '@/lib/dates';

export type DueReminder = {
reminderId: string; phone: string; plate: string | null; vinTail: string | null;
expiry: CalDate; policyType: string; vehicleKey: string | null; isConexeBundled: boolean;
};

export function coalesceByPhone(
due: DueReminder[],
): { phone: string; reminderIds: string[]; lines: { label: string; expiry: CalDate }[] }[] {
const byPhone = new Map<string, DueReminder[]>();
for (const d of due) (byPhone.get(d.phone) ?? byPhone.set(d.phone, []).get(d.phone)!).push(d);

const out: { phone: string; reminderIds: string[]; lines: { label: string; expiry: CalDate }[] }[] = [];
for (const [phone, items] of byPhone) {
  const rcaKeys = new Set(items.filter(i => i.policyType === 'RCA' && i.vehicleKey)
    .map(i => `${i.vehicleKey} ${toIsoDate(i.expiry)}`));
  const lines: { label: string; expiry: CalDate }[] = [];
  const reminderIds: string[] = [];
  for (const i of items) {
    reminderIds.push(i.reminderId);
    const bundled = i.policyType === 'PRODUSE CONEXE' && i.vehicleKey != null &&
      rcaKeys.has(`${i.vehicleKey} ${toIsoDate(i.expiry)}`);
    if (bundled) continue;
    const label = i.plate ?? (i.vinTail ? `șasiu …${i.vinTail}` : i.policyType);
    lines.push({ label, expiry: i.expiry });
  }
  out.push({ phone, reminderIds, lines });
}
return out;
}
