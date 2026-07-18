import { and, eq, inArray, lte, sql } from 'drizzle-orm';
import type { Db } from '../client';
import { reminders } from '../schema';

export type ReminderStatus =
  | 'pending'
  | 'claimed'
  | 'sent'
  | 'delivered'
  | 'failed'
  | 'failed_expired'
  | 'skipped'
  | 'cancelled';

export type ReminderRow = {
  id: string;
  orgId: string;
  policyId: string;
  scheduledFor: string;
  offsetDays: number;
  expirySnapshot: string;
  status: ReminderStatus;
  skipReason: string | null;
  claimedAt: Date | null;
  attempts: number;
  channelUsed: string | null;
  providerMessageId: string | null;
  error: string | null;
  sentAt: Date | null;
};

export async function createReminders(
  orgId: string,
  db: Db,
  drafts: {
    policyId: string;
    scheduledFor: string;
    offsetDays: number;
    expirySnapshot: string;
  }[],
): Promise<ReminderRow[]> {
  if (drafts.length === 0) return [];
  return db
    .insert(reminders)
    .values(drafts.map((d) => ({ orgId, ...d })))
    .returning();
}

export async function listPendingByPolicy(
  orgId: string,
  db: Db,
  policyId: string,
): Promise<ReminderRow[]> {
  return db
    .select()
    .from(reminders)
    .where(
      and(
        eq(reminders.orgId, orgId),
        eq(reminders.policyId, policyId),
        eq(reminders.status, 'pending'),
      ),
    );
}

// Read-only due query. The cron's atomic claim (FOR UPDATE SKIP LOCKED) is
// slice D raw SQL — this function must NOT be used to claim.
export async function listDueOn(orgId: string, db: Db, isoDate: string): Promise<ReminderRow[]> {
  return db
    .select()
    .from(reminders)
    .where(
      and(
        eq(reminders.orgId, orgId),
        eq(reminders.status, 'pending'),
        lte(reminders.scheduledFor, isoDate),
      ),
    );
}

export async function cancelPendingForPolicy(
  orgId: string,
  db: Db,
  policyId: string,
): Promise<number> {
  const rows = await db
    .update(reminders)
    .set({ status: 'cancelled' })
    .where(
      and(
        eq(reminders.orgId, orgId),
        eq(reminders.policyId, policyId),
        eq(reminders.status, 'pending'),
      ),
    )
    .returning({ id: reminders.id });
  return rows.length;
}

// Plain scoped update. Monotonic status-rank enforcement
// (pending<claimed<sent<delivered) is slice E's job per the contract.
export async function updateReminderStatus(
  orgId: string,
  db: Db,
  reminderId: string,
  patch: {
    status: ReminderStatus;
    skipReason?: string | null;
    providerMessageId?: string | null;
    error?: string | null;
    channelUsed?: string | null;
    sentAt?: Date | null;
    attempts?: number;
    claimedAt?: Date | null;
  },
): Promise<number> {
  const rows = await db
    .update(reminders)
    .set(patch)
    .where(and(eq(reminders.orgId, orgId), eq(reminders.id, reminderId)))
    .returning({ id: reminders.id });
  return rows.length;
}


export type ClaimedReminder = {
reminderId: string; policyId: string; offsetDays: number; expiryIso: string;
policyType: string; policyStatus: string; plate: string | null; vin: string | null;
clientId: string; salutationName: string | null; isCompany: boolean; fullName: string;
phone: string | null; phoneStatus: 'valid' | 'suspect' | 'missing'; optedOut: boolean;
};

export async function claimDueReminders(
orgId: string, db: Db, todayIso: string, limit = 500,
): Promise<ClaimedReminder[]> {
const rows = await db.execute(sql`
  with claimed as (
    update reminders set status = 'claimed', claimed_at = now()
    where id in (
      select id from reminders
      where org_id = ${orgId} and status = 'pending' and scheduled_for <= ${todayIso}
      order by scheduled_for
      limit ${limit}
      for update skip locked
    )
    returning id, policy_id, offset_days, expiry_snapshot
  )
  select c.id as reminder_id, c.policy_id, c.offset_days, c.expiry_snapshot as expiry_iso,
         p.type as policy_type, p.status as policy_status,
         v.plate, v.vin,
         cl.id as client_id, cl.salutation_name, cl.is_company, cl.full_name,
         ph.e164 as phone, coalesce(ph.status, 'missing') as phone_status, coalesce(ph.opted_out, false) as opted_out
  from claimed c
  join policies p on p.id = c.policy_id
  left join vehicles v on v.id = p.vehicle_id
  join clients cl on cl.id = p.client_id
  left join lateral (
    select cp.e164, cp.status, cp.opted_out
    from client_phones l join contact_phones cp on cp.id = l.phone_id
    where l.client_id = cl.id
    order by (cp.status = 'valid') desc
    limit 1
  ) ph on true
`);
return (rows as unknown as Record<string, unknown>[]).map(r => ({
  reminderId: r.reminder_id as string, policyId: r.policy_id as string,
  offsetDays: r.offset_days as number, expiryIso: r.expiry_iso as string,
  policyType: r.policy_type as string, policyStatus: r.policy_status as string,
  plate: (r.plate as string) ?? null, vin: (r.vin as string) ?? null,
  clientId: r.client_id as string, salutationName: (r.salutation_name as string) ?? null,
  isCompany: r.is_company as boolean, fullName: r.full_name as string,
  phone: (r.phone as string) ?? null,
  phoneStatus: (r.phone_status as 'valid' | 'suspect' | 'missing'),
  optedOut: r.opted_out as boolean,
}));
}

export async function recoverStaleClaims(orgId: string, db: Db, olderThanMinutes: number): Promise<number> {
const rows = await db.execute(sql`
  update reminders set status = 'pending', claimed_at = null
  where org_id = ${orgId} and status = 'claimed'
    and claimed_at < now() - make_interval(mins => ${olderThanMinutes})
  returning id
`);
return (rows as unknown as unknown[]).length;
}

export async function markSent(orgId: string, db: Db, reminderIds: string[], providerMessageId: string, parts: number): Promise<void> {
  await db
    .update(reminders)
    .set({
      status: 'sent',
      sentAt: new Date(),
      providerMessageId,
      channelUsed: 'sms',
      attempts: sql`${reminders.attempts} + 1`,
      error: null,
    })
    .where(and(eq(reminders.orgId, orgId), inArray(reminders.id, reminderIds)));
  void parts; // parts recorded via provider logs; kept in signature for the digest
}

export async function markSkipped(orgId: string, db: Db, reminderIds: string[], reason: string): Promise<void> {
  await db
    .update(reminders)
    .set({ status: 'skipped', skipReason: reason })
    .where(and(eq(reminders.orgId, orgId), inArray(reminders.id, reminderIds)));
}

export async function markFailedOrRetry(orgId: string, db: Db, reminderIds: string[], error: string, retryable: boolean, todayIso: string): Promise<void> {
  await db
    .update(reminders)
    .set({
      attempts: sql`${reminders.attempts} + 1`,
      error,
      status: sql`case
        when ${reminders.expirySnapshot} < ${todayIso} then 'failed_expired'
        when ${retryable} and ${reminders.attempts} + 1 < 3 and ${reminders.expirySnapshot} >= ${todayIso} then 'pending'
        else 'failed' end`,
    })
    .where(and(eq(reminders.orgId, orgId), inArray(reminders.id, reminderIds)));
}

export async function countDueToday(orgId: string, db: Db, todayIso: string): Promise<number> {
const rows = await db.execute(sql`
  select count(*)::int as n from reminders
  where org_id=${orgId} and status='pending' and scheduled_for <= ${todayIso}`);
return (rows as unknown as { n: number }[])[0]?.n ?? 0;
}

export type FailedReminderRow = {
  reminderId: string;
  clientName: string;
  label: string;
  expiryIso: string;
  status: string;
  error: string | null;
};

export async function listFailedReminders(orgId: string, db: Db): Promise<FailedReminderRow[]> {
  const rows = await db.execute(sql`
    select r.id as reminder_id, c.full_name as client_name,
           coalesce(v.plate, p.type) as label, r.expiry_snapshot::text as expiry_iso,
           r.status, r.error
    from reminders r
    join policies p on p.id = r.policy_id
    join clients c on c.id = p.client_id
    left join vehicles v on v.id = p.vehicle_id
    where r.org_id = ${orgId} and r.status in ('failed', 'failed_expired')
    order by r.expiry_snapshot`);
  return (rows as unknown as Record<string, unknown>[]).map((x) => ({
    reminderId: x.reminder_id as string,
    clientName: x.client_name as string,
    label: x.label as string,
    expiryIso: x.expiry_iso as string,
    status: x.status as string,
    error: (x.error as string) ?? null,
  }));
}

import { computeReminders } from '@/lib/reminders/schedule';
import type { CalDate } from '@/lib/dates';
import { toIsoDate } from '@/lib/dates';

export async function regeneratePendingReminders(orgId: string, db: Db, offsets: number[], today: CalDate): Promise<{ cancelled: number; created: number }> {
return db.transaction(async (tx) => {
  const affected = await tx.execute(sql`
    update reminders set status='cancelled'
    where org_id=${orgId} and status='pending'
    returning policy_id, expiry_snapshot`);
  const policies = new Map<string, string>();
  for (const r of affected as unknown as { policy_id: string; expiry_snapshot: string }[]) {
    policies.set(r.policy_id, r.expiry_snapshot);
  }
  let created = 0;
  for (const [policyId, expiryIso] of policies) {
    const [y, m, d] = expiryIso.split('-').map(Number);
    const drafts = computeReminders({ y, m, d }, offsets, today);
    for (const dft of drafts) {
      await tx.execute(sql`
        insert into reminders (org_id, policy_id, scheduled_for, offset_days, expiry_snapshot, status)
        values (${orgId}, ${policyId}, ${toIsoDate(dft.scheduledFor)}, ${dft.offsetDays}, ${expiryIso}, 'pending')`);
      created++;
    }
  }
  return { cancelled: (affected as unknown as unknown[]).length, created };
});
}
