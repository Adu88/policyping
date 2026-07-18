import { randomUUID } from 'node:crypto';
import { afterAll, describe, expect, it } from 'vitest';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import { eq } from 'drizzle-orm';
import * as schema from '@/db/schema';
import { GET } from '@/app/api/callbacks/sms/[token]/route';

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

function callDlr(token: string, qs: string): Promise<Response> {
const req = new Request(`http://localhost/api/callbacks/sms/${token}?${qs}`);
return GET(req, { params: Promise.resolve({ token }) });
}

async function reminderStatus(reminderId: string): Promise<string> {
const rows = await db
  .select({ status: schema.reminders.status })
  .from(schema.reminders)
  .where(eq(schema.reminders.id, reminderId));
return rows[0].status as string;
}

describe('DLR callback auth and validation', () => {
it('returns 404 for an unknown token', async () => {
  const res = await callDlr(`tok-${randomUUID()}`, `ref=${randomUUID()}&status=1`);
  expect(res.status).toBe(404);
  expect(await res.json()).toEqual({ error: 'not found' });
});

it('returns 400 when ref or status is missing or non-numeric', async () => {
  const { token } = await seedOrg('validation');
  expect((await callDlr(token, 'status=1')).status).toBe(400);
  expect((await callDlr(token, `ref=${randomUUID()}`)).status).toBe(400);
  // provider failed to substitute %d
  expect((await callDlr(token, `ref=${randomUUID()}&status=%d`)).status).toBe(400);
});
});

describe('DLR application', () => {
it('applies a delivered DLR to all reminders sharing the ref', async () => {
  const { orgId, token } = await seedOrg('happy');
  const ref = randomUUID();
  const a = await seedReminder(orgId, ref, 'sent');
  const b = await seedReminder(orgId, ref, 'sent'); // coalesced SMS
  const res = await callDlr(token, `ref=${ref}&status=1`);
  expect(res.status).toBe(200);
  expect(await res.json()).toEqual({ ok: true, applied: 2 });
  expect(await reminderStatus(a.reminderId)).toBe('delivered');
  expect(await reminderStatus(b.reminderId)).toBe('delivered');
});

it('is idempotent for duplicate DLR calls (same ref, same status)', async () => {
  const { orgId, token } = await seedOrg('dup');
  const ref = randomUUID();
  const { reminderId } = await seedReminder(orgId, ref, 'sent');
  await callDlr(token, `ref=${ref}&status=1`);
  const res2 = await callDlr(token, `ref=${ref}&status=1`);
  expect(res2.status).toBe(200);
  expect(await res2.json()).toEqual({ ok: true, duplicate: true, applied: 0 });
  const events = await db
    .select()
    .from(schema.messageEvents)
    .where(eq(schema.messageEvents.providerMessageId, ref));
  expect(events).toHaveLength(1);
  expect(await reminderStatus(reminderId)).toBe('delivered');
});

it('never downgrades delivered on an out-of-order sent-to-network DLR', async () => {
  const { orgId, token } = await seedOrg('ooo');
  const ref = randomUUID();
  const { reminderId } = await seedReminder(orgId, ref, 'delivered');
  const res = await callDlr(token, `ref=${ref}&status=8`);
  expect(res.status).toBe(200);
  expect(await res.json()).toEqual({ ok: true, applied: 0 });
  expect(await reminderStatus(reminderId)).toBe('delivered');
});

it('never applies failed on top of delivered', async () => {
  const { orgId, token } = await seedOrg('failed-late');
  const ref = randomUUID();
  const { reminderId } = await seedReminder(orgId, ref, 'delivered');
  const res = await callDlr(token, `ref=${ref}&status=16`);
  expect(res.status).toBe(200);
  expect(await res.json()).toEqual({ ok: true, applied: 0 });
  expect(await reminderStatus(reminderId)).toBe('delivered');
});

it('marks a sent reminder failed on an undelivered DLR', async () => {
  const { orgId, token } = await seedOrg('undelivered');
  const ref = randomUUID();
  const { reminderId } = await seedReminder(orgId, ref, 'sent');
  const res = await callDlr(token, `ref=${ref}&status=2`);
  expect(res.status).toBe(200);
  expect(await res.json()).toEqual({ ok: true, applied: 1 });
  expect(await reminderStatus(reminderId)).toBe('failed');
});

it('stores unknown status codes for forensics without touching reminders', async () => {
  const { orgId, token } = await seedOrg('unknown-code');
  const ref = randomUUID();
  const { reminderId } = await seedReminder(orgId, ref, 'sent');
  const res = await callDlr(token, `ref=${ref}&status=999`);
  expect(res.status).toBe(200);
  expect(await res.json()).toEqual({ ok: true, applied: 0 });
  const events = await db
    .select()
    .from(schema.messageEvents)
    .where(eq(schema.messageEvents.providerMessageId, ref));
  expect(events).toHaveLength(1);
  expect(events[0].statusRaw).toBe('999');
  expect(await reminderStatus(reminderId)).toBe('sent');
});

it('never applies a DLR across org boundaries (token org != reminder org)', async () => {
  const orgA = await seedOrg('cross-A');
  const orgB = await seedOrg('cross-B');
  const ref = randomUUID();
  const { reminderId } = await seedReminder(orgB.orgId, ref, 'sent');
  const res = await callDlr(orgA.token, `ref=${ref}&status=1`);
  expect(res.status).toBe(200);
  expect(await res.json()).toEqual({ ok: true, applied: 0 });
  expect(await reminderStatus(reminderId)).toBe('sent');
});
});
