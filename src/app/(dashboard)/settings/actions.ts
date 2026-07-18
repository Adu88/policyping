'use server';
import { revalidatePath } from 'next/cache';
import { getServiceDb } from '@/db/client';
import { getSessionOrg, requireOrg } from '@/lib/auth/session';
import { updateOrgSettings } from '@/db/repo/orgs';   // simple jsonb update, org-first — add alongside listOrgs
import { regeneratePendingReminders } from '@/db/repo/reminders';
import { todayInBucharest } from '@/lib/dates';
import { validateSettings } from '@/lib/settings/validate';

export async function saveSettings(formData: FormData): Promise<{ ok: boolean; errors?: string[] }> {
const session = await getSessionOrg();
if (!session) return { ok: false, errors: ['neautentificat'] };
const offsets = String(formData.get('offsets') ?? '').split(',').map(s => Number(s.trim())).filter(s => !Number.isNaN(s));
const parsed = validateSettings({
  offsets,
  sendWindow: { startHour: Number(formData.get('startHour')), endHour: Number(formData.get('endHour')) },
});
if (!parsed.ok) return { ok: false, errors: parsed.errors };
const db = getServiceDb();
await updateOrgSettings(session.orgId, db, parsed.value);
await regeneratePendingReminders(session.orgId, db, parsed.value.offsets, todayInBucharest());
revalidatePath('/settings');
return { ok: true };
}
