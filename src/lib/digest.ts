// src/lib/digest.ts
import type { Db } from '@/db/client';
import type { MessageSender } from '@/lib/messaging/types';
import type { SendJobResult } from '@/lib/reminders/send-job';
import { listOrgs } from '@/db/repo/orgs';
import { countExpiringTomorrowWithoutPhone } from '@/db/repo/policies';  // org-first count query — add in this step
import { transliterateForSms } from '@/lib/sms-encoding';

type OrgStat = SendJobResult['orgs'][number];

export function composeDigest(s: OrgStat, extra: { expiringTomorrowNoPhone: number }): string | null {
if (s.due === 0 && s.deferred === 0 && extra.expiringTomorrowNoPhone === 0) return null;
const parts: string[] = [`Azi: ${s.sent} trimise`];
if (s.failed > 0) parts.push(`${s.failed} esuata${s.failed === 1 ? '' : '(e)'}`);
if (s.skipped > 0) parts.push(`${s.skipped} sarite`);
if (s.deferred > 0) parts.push(`${s.deferred} amanate (fereastra orara)`);
if (extra.expiringTomorrowNoPhone > 0) parts.push(`${extra.expiringTomorrowNoPhone} expira maine fara telefon valid`);
const processed = s.sent + s.failed + s.skipped;
if (s.deferred === 0 && processed !== s.due) {
  parts.push(`VERIFICATI: ${s.due} programate, doar ${processed} procesate`);
}
return transliterateForSms(parts.join(', ') + '. Detalii in dashboard.');
}

export async function sendDigests(db: Db, sender: MessageSender, result: SendJobResult): Promise<number> {
const orgs = await listOrgs(db);
let sent = 0;
for (const stat of result.orgs) {
  const org = orgs.find(o => o.id === stat.orgId);
  if (!org?.agentPhone) continue;
  const noPhone = await countExpiringTomorrowWithoutPhone(org.id, db);
  const text = composeDigest(stat, { expiringTomorrowNoPhone: noPhone });
  if (!text) continue;
  const r = await sender.send({ to: org.agentPhone, text, orgId: org.id, reminderIds: [] });
  if (r.ok) sent++;
}
return sent;
}
