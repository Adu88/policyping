import { and, eq, lte } from 'drizzle-orm';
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
