import type { Db } from '@/db/client';
import { nowInBucharest, toIsoDate } from '@/lib/dates';
import type { MessageSender } from '@/lib/messaging/types';
import { listOrgs, getSuppressedSet, type OrgForSend } from '@/db/repo/orgs';
import { claimDueReminders, recoverStaleClaims, markSent, markSkipped, markFailedOrRetry, countDueToday, type ClaimedReminder } from '@/db/repo/reminders';
import { sendGate } from './gate';
import { coalesceByPhone, type DueReminder } from './coalesce';
import { composeSms } from './compose';

export type SendJobDeps = { db: Db; sender: MessageSender; now?: Date };
export type OrgSendStat = { orgId: string; due: number; sent: number; failed: number; skipped: number; deferred: number };
export type SendJobResult = {
  orgs: OrgSendStat[];
  totalDue: number;
  totalProcessed: number;
};

function withinSendWindow(hour: number, w: { startHour: number; endHour: number }): boolean {
  return hour >= w.startHour && hour < w.endHour;
}
export const __testables = { withinSendWindow };

const isoToCal = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number);
  return { y, m, d };
};

export async function runSendJob(deps: SendJobDeps): Promise<SendJobResult> {
  const { db, sender } = deps;
  const { date: today, hour } = nowInBucharest(deps.now);
  const todayIso = toIsoDate(today);
  const result: SendJobResult = { orgs: [], totalDue: 0, totalProcessed: 0 };

  for (const org of await listOrgs(db)) {
    const stat: OrgSendStat = { orgId: org.id, due: 0, sent: 0, failed: 0, skipped: 0, deferred: 0 };
    try {
      await runOrg(org, stat, { db, sender, hour, todayIso });
    } catch (e) {
      // One tenant's blow-up must never starve the others (review HIGH-2).
      console.error(`send-job: org ${org.id} failed`, e);
    }
    result.orgs.push(stat);
    result.totalDue += stat.due;
    result.totalProcessed += stat.sent + stat.failed + stat.skipped;
  }
  return result;
}

async function runOrg(
  org: OrgForSend,
  stat: OrgSendStat,
  ctx: { db: Db; sender: MessageSender; hour: number; todayIso: string },
): Promise<void> {
  const { db, sender, hour, todayIso } = ctx;
  await recoverStaleClaims(org.id, db, 60);

  if (!withinSendWindow(hour, org.settings.sendWindow)) {
    stat.deferred = await countDueToday(org.id, db, todayIso);
    stat.due = stat.deferred;
    return;
  }

  const suppressed = await getSuppressedSet(org.id, db);
  const claimed = await claimDueReminders(org.id, db, todayIso);
  stat.due = claimed.length;

  const allowed: ClaimedReminder[] = [];
  for (const c of claimed) {
    const gate = sendGate({
      phoneStatus: c.phone ? c.phoneStatus : 'missing',
      optedOut: c.optedOut,
      suppressed: c.phone != null && suppressed.has(c.phone),
      policyStatus: c.policyStatus,
      withinWindow: true,
    });
    if (gate.allowed) allowed.push(c);
    else {
      await markSkipped(org.id, db, [c.reminderId], gate.skipReason);
      stat.skipped++;
    }
  }

  const due: DueReminder[] = allowed.map((c) => ({
    reminderId: c.reminderId,
    phone: c.phone!,
    plate: c.plate,
    vinTail: c.vin ? c.vin.slice(-6) : null,
    expiry: isoToCal(c.expiryIso),
    policyType: c.policyType,
    vehicleKey: c.vin ?? c.plate ?? null,
    isConexeBundled: false,
  }));
  const byId = new Map(allowed.map((c) => [c.reminderId, c]));

  for (const group of coalesceByPhone(due)) {
    // Representative row must be a NON-bundled member (review HIGH-3): a bundled
    // CONEXE id sorted first would otherwise leak "PRODUSE CONEXE" into the text.
    const first = byId.get(group.primaryReminderId)!;
    const composed = composeSms(group, {
      templates: org.templates,
      vars: {
        // spec §9: persons with a known given name get a personal greeting;
        // companies and unknown names get the generic one — never the raw legal name.
        salut: first.isCompany || !first.salutationName ? 'Buna ziua!' : `Buna ziua, ${first.salutationName}!`,
        nume: first.isCompany ? first.fullName : (first.salutationName ?? 'client'),
        tip_polita: first.policyType,
        nr_inmatriculare: null,
        data_expirare: null,
        lista: null,
        agent_nume: org.agentDisplayName,
        agent_telefon: org.agentPhone,
      },
      policyIsAuto: first.plate != null || first.vin != null,
    });
    if (!composed.ok) {
      await markFailedOrRetry(org.id, db, group.reminderIds, `variabile lipsă: ${composed.missing.join(',')}`, false, todayIso);
      stat.failed += group.reminderIds.length;
      continue;
    }
    const sent = await sender.send({ to: group.phone, text: composed.text, orgId: org.id, reminderIds: group.reminderIds });
    if (sent.ok) {
      await markSent(org.id, db, group.reminderIds, sent.providerMessageId, sent.parts);
      stat.sent += group.reminderIds.length;
    } else {
      await markFailedOrRetry(org.id, db, group.reminderIds, sent.error, sent.retryable, todayIso);
      stat.failed += group.reminderIds.length;
    }
  }
}
