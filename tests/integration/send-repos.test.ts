import { beforeEach, describe, expect, it } from 'vitest';
import { getServiceDb } from '@/db/client';
import { listOrgs, getSuppressedSet } from '@/db/repo/orgs';
import {
  countDueToday,
  markFailedOrRetry,
  markSent,
  markSkipped,
} from '@/db/repo/reminders';
import { addSuppressedPhoneIdempotent } from '@/db/repo/suppressions';
import { upsertTemplate } from '@/db/repo/messages';
import { seedOrg, seedClientWithPhone, seedPolicy, seedReminder } from './helpers/db';
import { reminders } from '@/db/schema';
import { eq } from 'drizzle-orm';

describe('send-path repo helpers (real Postgres — the send job mocks these)', () => {
  const db = getServiceDb();
  let orgId: string;
  let policyId: string;

  beforeEach(async () => {
    orgId = await seedOrg(db, { agentPhone: '+40745000001' });
    const clientId = await seedClientWithPhone(db, orgId, { fullName: 'POPESCU ION', phone: '+40744111222' });
    policyId = await seedPolicy(db, orgId, { clientId, serie: `S-${Math.random().toString(36).slice(2, 8)}`, insurer: 'G', type: 'RCA', expiry: '2026-09-06', vin: `VIN${Math.random().toString(36).slice(2, 12).toUpperCase()}` });
  });

  it('listOrgs exposes settings defaults and templates; getSuppressedSet is org-scoped', async () => {
    await upsertTemplate(orgId, db, 'auto', 'sablon auto {{salut}}');
    await addSuppressedPhoneIdempotent(orgId, db, '+40745644633', 'sub-broker', 'manual', null);
    const otherOrg = await seedOrg(db, {});
    const orgs = await listOrgs(db);
    const mine = orgs.find((o) => o.id === orgId);
    expect(mine?.settings.sendWindow).toEqual({ startHour: 9, endHour: 20 });
    expect(mine?.templates.auto).toBe('sablon auto {{salut}}');
    const set = await getSuppressedSet(orgId, db);
    expect(set.has('+40745644633')).toBe(true);
    expect((await getSuppressedSet(otherOrg, db)).has('+40745644633')).toBe(false);
  });

  it('markSent stamps provider id, channel and attempts', async () => {
    const rid = await seedReminder(db, orgId, { policyId, scheduledFor: '2026-08-30', offsetDays: 7, expirySnapshot: '2026-09-06', status: 'claimed' });
    await markSent(orgId, db, [rid], 'ref-123', 1);
    const [row] = await db.select().from(reminders).where(eq(reminders.id, rid));
    expect(row.status).toBe('sent');
    expect(row.providerMessageId).toBe('ref-123');
    expect(row.channelUsed).toBe('sms');
    expect(row.attempts).toBe(1);
    expect(row.sentAt).not.toBeNull();
  });

  it('markSkipped records the reason', async () => {
    const rid = await seedReminder(db, orgId, { policyId, scheduledFor: '2026-08-30', offsetDays: 7, expirySnapshot: '2026-09-06', status: 'claimed' });
    await markSkipped(orgId, db, [rid], 'suppressed');
    const [row] = await db.select().from(reminders).where(eq(reminders.id, rid));
    expect(row.status).toBe('skipped');
    expect(row.skipReason).toBe('suppressed');
  });

  it('markFailedOrRetry: retryable before expiry → pending; attempts exhausted → failed; past expiry → failed_expired', async () => {
    const retry = await seedReminder(db, orgId, { policyId, scheduledFor: '2026-08-30', offsetDays: 7, expirySnapshot: '2026-09-06', status: 'claimed' });
    await markFailedOrRetry(orgId, db, [retry], 'timeout', true, '2026-08-30');
    let [row] = await db.select().from(reminders).where(eq(reminders.id, retry));
    expect(row.status).toBe('pending');
    expect(row.attempts).toBe(1);
    expect(row.error).toBe('timeout');

    const exhausted = await seedReminder(db, orgId, { policyId, scheduledFor: '2026-08-30', offsetDays: 7, expirySnapshot: '2026-09-06', status: 'claimed', attempts: 2 } as never);
    await markFailedOrRetry(orgId, db, [exhausted], 'boom', true, '2026-08-30');
    [row] = await db.select().from(reminders).where(eq(reminders.id, exhausted));
    expect(row.status).toBe('failed');

    const expired = await seedReminder(db, orgId, { policyId, scheduledFor: '2026-09-05', offsetDays: 1, expirySnapshot: '2026-09-06', status: 'claimed' });
    await markFailedOrRetry(orgId, db, [expired], 'late', true, '2026-09-07');
    [row] = await db.select().from(reminders).where(eq(reminders.id, expired));
    expect(row.status).toBe('failed_expired');
  });

  it('countDueToday counts only pending rows at-or-before the date, org-scoped', async () => {
    await seedReminder(db, orgId, { policyId, scheduledFor: '2026-08-29', offsetDays: 7, expirySnapshot: '2026-09-06', status: 'pending' });
    await seedReminder(db, orgId, { policyId, scheduledFor: '2026-08-30', offsetDays: 7, expirySnapshot: '2026-09-06', status: 'pending' });
    await seedReminder(db, orgId, { policyId, scheduledFor: '2026-08-31', offsetDays: 6, expirySnapshot: '2026-09-06', status: 'pending' });
    await seedReminder(db, orgId, { policyId, scheduledFor: '2026-08-30', offsetDays: 7, expirySnapshot: '2026-09-06', status: 'sent' });
    expect(await countDueToday(orgId, db, '2026-08-30')).toBe(2);
  });
});
