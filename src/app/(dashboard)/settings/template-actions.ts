'use server';
import { revalidatePath } from 'next/cache';
import { getServiceDb } from '@/db/client';
import { getSessionOrg } from '@/lib/auth/session';
import { getOrg, saveTemplate } from '@/db/repo/orgs';
import { renderTemplate } from '@/lib/templates/render';
import { transliterateForSms } from '@/lib/sms-encoding';
import { getSender } from '@/lib/messaging/types';

const SAMPLE = {
salut: 'Buna ziua, Ion!', nume: 'Ion', tip_polita: 'RCA', nr_inmatriculare: 'AG01ABC',
data_expirare: '06.09.2026', agent_nume: 'Cristina', agent_telefon: '0745 000 001',
lista: 'AG01ABC - 06.09.2026',
};

export async function saveTemplates(formData: FormData): Promise<{ ok: boolean; errors?: string[] }> {
const session = await getSessionOrg();
if (!session) return { ok: false, errors: ['neautentificat'] };
const auto = String(formData.get('auto') ?? '');
const nonAuto = String(formData.get('nonAuto') ?? '');
const errors: string[] = [];
for (const [variant, body] of [['auto', auto], ['non_auto', nonAuto]] as const) {
  const r = renderTemplate(body, SAMPLE);
  if (!r.ok) errors.push(`șablonul ${variant === 'auto' ? 'auto' : 'non-auto'}: variabile necunoscute sau lipsă (${r.missing.join(', ')})`);
}
if (errors.length > 0) return { ok: false, errors };
const db = getServiceDb();
await saveTemplate(session.orgId, db, 'auto', auto);
await saveTemplate(session.orgId, db, 'non_auto', nonAuto);
revalidatePath('/settings');
return { ok: true };
}

export async function sendTestSms(): Promise<{ ok: boolean; error?: string }> {
const session = await getSessionOrg();
if (!session) return { ok: false, error: 'neautentificat' };
const db = getServiceDb();
const org = await getOrg(session.orgId, db);
if (!org.agentPhone) return { ok: false, error: 'setați mai întâi telefonul agentului' };
const r = renderTemplate(org.templates.auto, SAMPLE);
if (!r.ok) return { ok: false, error: `șablon invalid: ${r.missing.join(', ')}` };
const sender = getSender({ APP_ENV: process.env.APP_ENV ?? 'development' });
const sent = await sender.send({ to: org.agentPhone, text: transliterateForSms(`TEST: ${r.text}`), orgId: session.orgId, reminderIds: [] });
return sent.ok ? { ok: true } : { ok: false, error: sent.error };
}
