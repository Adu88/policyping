import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import { testDb, seedOrg, seedClient, seedPolicyFor, seedReminderFor } from './helpers/db';
import { setRenewalOutcome, getRenewalStats, listExpiringPolicies } from '@/db/repo/policies';
import { policies, reminders } from '@/db/schema';
import { calDate, toIsoDate } from '@/lib/dates';
import type { Db } from '@/db/types';

const today = calDate(2026, 7, 18);
const todayIso = toIsoDate(today);

describe('setRenewalOutcome — manual outcome capture', () => {
  let db: Db;
  let end: () => Promise<void>;
  let orgId: string;

  beforeAll(async () => {
    ({ db, end } = testDb());
    orgId = await seedOrg(db, 'Org Outcome');
  });

  afterAll(async () => {
    await end();
  });

  it('renewed → status=renewed, outcome recorded, pending reminders cancelled', async () => {
    const c = await seedClient(db, orgId, 'RENEWED CLIENT', {
      phone: { e164: '+40721000010', status: 'valid' },
    });
    const p = await seedPolicyFor(db, orgId, c, { serie: 'OUT-1', expiry: '2026-08-01', plate: 'AG1OUT' });
    await seedReminderFor(db, orgId, p, { scheduledFor: '2026-07-25', expirySnapshot: '2026-08-01', status: 'pending' });

    await setRenewalOutcome(orgId, db, p, 'renewed');

    const [row] = await db.select().from(policies).where(eq(policies.id, p));
    expect(row.status).toBe('renewed');
    expect(row.renewalOutcome).toBe('renewed');
    expect(row.outcomeRecordedAt).not.toBeNull();

    const rems = await db.select().from(reminders).where(eq(reminders.policyId, p));
    expect(rems).toHaveLength(1);
    expect(rems[0].status).toBe('cancelled');
  });

  it('lost → outcome recorded, status stays active, pending reminders cancelled', async () => {
    const c = await seedClient(db, orgId, 'LOST CLIENT', {
      phone: { e164: '+40721000011', status: 'valid' },
    });
    const p = await seedPolicyFor(db, orgId, c, { serie: 'OUT-2', expiry: '2026-08-02', plate: 'AG2OUT' });
    await seedReminderFor(db, orgId, p, { scheduledFor: '2026-07-26', expirySnapshot: '2026-08-02', status: 'pending' });

    await setRenewalOutcome(orgId, db, p, 'lost');

    const [row] = await db.select().from(policies).where(eq(policies.id, p));
    expect(row.status).toBe('active');
    expect(row.renewalOutcome).toBe('lost');
    expect(row.outcomeRecordedAt).not.toBeNull();

    const rems = await db.select().from(reminders).where(eq(reminders.policyId, p));
    expect(rems[0].status).toBe('cancelled');
  });

  it('keeps status and outcome consistent when the mark is changed (renewed → lost)', async () => {
    const c = await seedClient(db, orgId, 'FLIP CLIENT');
    const p = await seedPolicyFor(db, orgId, c, { serie: 'OUT-4', expiry: '2026-08-04', plate: 'AG4OUT' });

    await setRenewalOutcome(orgId, db, p, 'renewed');
    await setRenewalOutcome(orgId, db, p, 'lost');

    const [row] = await db.select().from(policies).where(eq(policies.id, p));
    // status must not be left stranded on 'renewed' — the two fields agree.
    expect(row.status).toBe('active');
    expect(row.renewalOutcome).toBe('lost');
  });

  it('null clears a mistaken mark → status active, outcome null (undo)', async () => {
    const c = await seedClient(db, orgId, 'UNDO CLIENT');
    const p = await seedPolicyFor(db, orgId, c, { serie: 'OUT-5', expiry: '2026-08-05', plate: 'AG5OUT' });

    await setRenewalOutcome(orgId, db, p, 'renewed');
    await setRenewalOutcome(orgId, db, p, null);

    const [row] = await db.select().from(policies).where(eq(policies.id, p));
    expect(row.status).toBe('active');
    expect(row.renewalOutcome).toBeNull();
    expect(row.outcomeRecordedAt).toBeNull();
  });

  it('surfaces renewalOutcome through listExpiringPolicies (the field the UI reads)', async () => {
    const c = await seedClient(db, orgId, 'LIST CLIENT', {
      phone: { e164: '+40721000012', status: 'valid' },
    });
    const p = await seedPolicyFor(db, orgId, c, { serie: 'OUT-6', expiry: '2026-08-06', plate: 'AG6OUT' });
    await setRenewalOutcome(orgId, db, p, 'lost');

    // 'lost' keeps the policy active → it still appears in the list, with the mark.
    const { rows } = await listExpiringPolicies(orgId, today, { withinDays: 400 }, db);
    const listed = rows.find((r) => r.policyId === p);
    expect(listed?.renewalOutcome).toBe('lost');
  });

  it('is org-scoped: never touches another org\'s policy', async () => {
    const otherOrg = await seedOrg(db, 'Other Org');
    const c = await seedClient(db, otherOrg, 'FOREIGN CLIENT');
    const p = await seedPolicyFor(db, otherOrg, c, { serie: 'OUT-3', expiry: '2026-08-03', plate: 'AG3OUT' });

    // Call with the WRONG org id — must be a no-op, not a cross-tenant write.
    await setRenewalOutcome(orgId, db, p, 'renewed');

    const [row] = await db.select().from(policies).where(eq(policies.id, p));
    expect(row.status).toBe('active');
    expect(row.renewalOutcome).toBeNull();
  });
});

describe('getRenewalStats — counts manual outcomes + pending', () => {
  let db: Db;
  let end: () => Promise<void>;
  let orgId: string;

  beforeAll(async () => {
    ({ db, end } = testDb());
    orgId = await seedOrg(db, 'Org Renewal Stats');

    // A: renewed via the manual button (future expiry).
    const a = await seedClient(db, orgId, 'STATS ANA');
    const pa = await seedPolicyFor(db, orgId, a, { serie: 'RS-1', expiry: '2026-08-01', plate: 'AGRS1' });
    await setRenewalOutcome(orgId, db, pa, 'renewed');

    // B: lost via the manual button (already expired).
    const b = await seedClient(db, orgId, 'STATS ION');
    const pb = await seedPolicyFor(db, orgId, b, { serie: 'RS-2', expiry: '2026-07-10', plate: 'AGRS2' });
    await setRenewalOutcome(orgId, db, pb, 'lost');

    // C: expired, no outcome recorded yet → pending resolution.
    const c = await seedClient(db, orgId, 'STATS VASILE');
    await seedPolicyFor(db, orgId, c, { serie: 'RS-3', expiry: '2026-07-05', plate: 'AGRS3' });
  });

  afterAll(async () => {
    await end();
  });

  it('recurring counts manual renewals; lost and pending are tracked', async () => {
    const stats = await getRenewalStats(orgId, db, todayIso);
    expect(stats.totalClients).toBe(3);
    expect(stats.recurringClients).toBe(1); // ANA (manual renewed)
    expect(stats.lostClients).toBe(1); // ION (manual lost)
    expect(stats.pendingOutcome).toBe(1); // VASILE (expired, no outcome)
    expect(stats.pct).toBe(33); // round(1/3 * 100)
    expect(stats.recent.map((r) => r.clientName)).toContain('STATS ANA');
  });
});
