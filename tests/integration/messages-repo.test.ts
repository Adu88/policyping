import { randomUUID } from 'node:crypto';
import { afterAll, describe, expect, it } from 'vitest';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import { eq } from 'drizzle-orm';
import * as schema from '@/db/schema';
import {
applyDlrToReminders,
getOrgIdByCallbackToken,
getCallbackToken,
insertMessageEventIdempotent,
} from '@/db/repo/messages';

const sql = postgres(process.env.TEST_DATABASE_URL!);
const db = drizzle(sql, { schema });
const createdOrgIds: string[] = [];

afterAll(async () => {
for (const orgId of createdOrgIds) {
  await db.delete(schema.messageEvents).where(eq(schema.messageEvents.orgId, orgId));
  await db.delete(schema.reminders).where(eq(schema.reminders.orgId, orgId));
  await db.delete(schema.policies).where(eq(schema.policies.orgId, orgId));
  await db.delete(schema.clients).where(eq(schema.clients.orgId, orgId));
  await db.delete(schema.callbackTokens).where(eq(schema.callbackTokens.orgId, orgId));
  await db.delete(schema.organizations).where(eq(schema.organizations.id, orgId));
}
await sql.end();
});

async function seedOrg(label: string): Promise<{ orgId: string; token: string }> {
const orgId = randomUUID();
await db.insert(schema.organizations).values({
  id: orgId,
  name: `Test Org ${label}`,
  agentDisplayName: 'Cristina Test',
  agentPhone: '+40722000111',
  settings: { offsets: [7, 1], sendWindow: { startHour: 9, endHour: 20 } },
});
const token = `tok-${randomUUID()}`;
await db.insert(schema.callbackTokens).values({ orgId, token });
createdOrgIds.push(orgId);
return { orgId, token };
}

async function seedReminder(
orgId: string,
providerMessageId: string,
status: 'pending' | 'claimed' | 'sent' | 'delivered' = 'sent',
): Promise<{ reminderId: string }> {
const clientId = randomUUID();
await db.insert(schema.clients).values({
  id: clientId,
  orgId,
  fullName: 'POPESCU ION',
  normalizedName: 'POPESCU ION',
  salutationName: 'Ion',
  isCompany: false,
});
const policyId = randomUUID();
await db.insert(schema.policies).values({
  id: policyId,
  orgId,
  clientId,
  serie: `S-${randomUUID().slice(0, 8)}`,
  insurer: 'ALLIANZ',
  type: 'RCA',
  subtype: null,
  issueDate: '2026-06-01',
  startDate: '2026-06-05',
  expiryDate: '2026-09-06',
  status: 'active',
});
const reminderId = randomUUID();
await db.insert(schema.reminders).values({
  id: reminderId,
  orgId,
  policyId,
  scheduledFor: '2026-08-30',
  offsetDays: 7,
  expirySnapshot: '2026-09-06',
  status,
  providerMessageId,
});
return { reminderId };
}

async function reminderStatus(reminderId: string): Promise<string> {
const rows = await db
  .select({ status: schema.reminders.status })
  .from(schema.reminders)
  .where(eq(schema.reminders.id, reminderId));
return rows[0].status as string;
}

describe('getCallbackToken / getOrgIdByCallbackToken (slice A8 functions, exercised here)', () => {
it('round-trips the per-org token', async () => {
  const { orgId, token } = await seedOrg('tokens');
  expect(await getCallbackToken(orgId, db)).toBe(token);
  expect(await getOrgIdByCallbackToken(db, token)).toBe(orgId);
});

it('returns null for an org without a token and for an unknown token', async () => {
  expect(await getCallbackToken(randomUUID(), db)).toBeNull();
  expect(await getOrgIdByCallbackToken(db, `tok-${randomUUID()}`)).toBeNull();
});
});

describe('insertMessageEventIdempotent', () => {
it('inserts once and reports duplicates without throwing', async () => {
  const { orgId } = await seedOrg('events');
  const ref = randomUUID();
  const evt = {
    provider: 'sendsms',
    providerEventId: `${ref}:1`,
    providerMessageId: ref,
    statusRaw: '1',
  };
  const first = await insertMessageEventIdempotent(orgId, db, evt);
  expect(first.inserted).toBe(true);
  const second = await insertMessageEventIdempotent(orgId, db, evt);
  expect(second.inserted).toBe(false);
  const rows = await db
    .select()
    .from(schema.messageEvents)
    .where(eq(schema.messageEvents.providerMessageId, ref));
  expect(rows).toHaveLength(1);
  expect(rows[0].statusRaw).toBe('1');
});
});

describe('applyDlrToReminders', () => {
it('upgrades all sent reminders sharing one provider message id to delivered', async () => {
  const { orgId } = await seedOrg('upgrade');
  const ref = randomUUID();
  const a = await seedReminder(orgId, ref, 'sent');
  const b = await seedReminder(orgId, ref, 'sent'); // coalesced SMS -> 2 reminders
  const applied = await applyDlrToReminders(orgId, db, ref, 'delivered');
  expect(applied).toBe(2);
  expect(await reminderStatus(a.reminderId)).toBe('delivered');
  expect(await reminderStatus(b.reminderId)).toBe('delivered');
});

it('never downgrades delivered (out-of-order sent DLR)', async () => {
  const { orgId } = await seedOrg('downgrade');
  const ref = randomUUID();
  const { reminderId } = await seedReminder(orgId, ref, 'delivered');
  const applied = await applyDlrToReminders(orgId, db, ref, 'sent');
  expect(applied).toBe(0);
  expect(await reminderStatus(reminderId)).toBe('delivered');
});

it('never applies failed on top of delivered', async () => {
  const { orgId } = await seedOrg('failed-over-delivered');
  const ref = randomUUID();
  const { reminderId } = await seedReminder(orgId, ref, 'delivered');
  const applied = await applyDlrToReminders(orgId, db, ref, 'failed');
  expect(applied).toBe(0);
  expect(await reminderStatus(reminderId)).toBe('delivered');
});

it('marks a sent reminder failed on an undelivered DLR', async () => {
  const { orgId } = await seedOrg('failed');
  const ref = randomUUID();
  const { reminderId } = await seedReminder(orgId, ref, 'sent');
  const applied = await applyDlrToReminders(orgId, db, ref, 'failed');
  expect(applied).toBe(1);
  expect(await reminderStatus(reminderId)).toBe('failed');
});

it('never crosses org boundaries even with a matching provider message id', async () => {
  const orgA = await seedOrg('cross-A');
  const orgB = await seedOrg('cross-B');
  const ref = randomUUID();
  const { reminderId } = await seedReminder(orgB.orgId, ref, 'sent');
  const applied = await applyDlrToReminders(orgA.orgId, db, ref, 'delivered');
  expect(applied).toBe(0);
  expect(await reminderStatus(reminderId)).toBe('sent');
});
});
