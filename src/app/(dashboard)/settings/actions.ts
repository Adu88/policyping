'use server';
import { revalidatePath } from 'next/cache';
import { getServiceDb } from '@/db/client';
import { getSessionOrg, requireOrg } from '@/lib/auth/session';
import { updateOrgProfile, updateOrgSettings } from '@/db/repo/orgs';   // simple jsonb update, org-first — add alongside listOrgs
import { regeneratePendingReminders } from '@/db/repo/reminders';
import { todayInBucharest } from '@/lib/dates';
import { validateSettings } from '@/lib/settings/validate';
import { normalizePhone } from '@/lib/normalize';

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

export async function saveProfile(formData: FormData): Promise<{ ok: boolean; errors?: string[] }> {
  const session = await requireOrg();
  const agentDisplayName = String(formData.get('agentDisplayName') ?? '').trim();
  const phoneRaw = String(formData.get('agentPhone') ?? '').trim();
  const errors: string[] = [];
  if (agentDisplayName.length === 0) errors.push('numele agentului nu poate fi gol');
  let agentPhone: string | null = null;
  if (phoneRaw.length > 0) {
    const parsed = normalizePhone(phoneRaw);
    if (!parsed.e164) errors.push('număr de mobil invalid (format: 07xxxxxxxx)');
    else agentPhone = parsed.e164;
  } else {
    // Empty phone allowed only reluctantly: templates referencing {{agent_telefon}}
    // will refuse to render and sends will fail visibly rather than silently.
    errors.push('telefonul agentului este obligatoriu — apare în fiecare SMS trimis clienților');
  }
  if (errors.length > 0) return { ok: false, errors };
  await updateOrgProfile(session.orgId, getServiceDb(), { agentDisplayName, agentPhone });
  revalidatePath('/settings');
  return { ok: true };
}
