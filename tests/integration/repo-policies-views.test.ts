import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import {
  testDb,
  seedOrg,
  seedClient,
  seedPolicyFor,
  seedReminderFor,
  seedWorklistItem,
} from './helpers/db';
import { listExpiringPolicies, countExpiringViews, getRenewalStats } from '@/db/repo/policies';
import { calDate } from '@/lib/dates';
import type { Db } from '@/db/types';

const today = calDate(2026, 7, 18);

describe('expiring views + renewal stats', () => {
  let db: Db;
  let end: () => Promise<void>;
  let orgId: string;

  beforeAll(async () => {
    ({ db, end } = testDb());
    orgId = await seedOrg(db, 'Org Views');

    const ana = await seedClient(db, orgId, 'POPESCU ANA', {
      phone: { e164: '+40721000001', status: 'valid' },
    });
    const ion = await seedClient(db, orgId, 'IONESCU ION');
    await seedClient(db, orgId, 'VASILE MARIA'); // 3rd client, never renews

    // Programate: in-window, has a pending reminder.
    const p1 = await seedPolicyFor(db, orgId, ana, { serie: 'RCA-100', expiry: '2026-07-25', plate: 'AG100AA' });
    await seedReminderFor(db, orgId, p1, { scheduledFor: '2026-07-19', expirySnapshot: '2026-07-25', status: 'pending' });

    // Contactate: in-window, reminder already delivered (nothing pending).
    const p2 = await seedPolicyFor(db, orgId, ana, { serie: 'RCA-101', expiry: '2026-07-26', plate: 'AG101BB' });
    await seedReminderFor(db, orgId, p2, {
      scheduledFor: '2026-07-11', expirySnapshot: '2026-07-26', status: 'delivered', sentAt: new Date('2026-07-11T08:00:00Z'),
    });

    // Expirate: expiry already in the past, still active.
    await seedPolicyFor(db, orgId, ion, { serie: 'RCA-102', expiry: '2026-07-10', plate: 'AG102CC' });

    // Probleme: in-window but ION has no phone → unreachable.
    await seedPolicyFor(db, orgId, ion, { serie: 'RCA-103', expiry: '2026-07-28', plate: 'AG103DD' });

    // Probleme: ANA has a valid phone, but the message failed to send.
    const p7 = await seedPolicyFor(db, orgId, ana, { serie: 'RCA-106', expiry: '2026-08-05', plate: 'AG106GG' });
    await seedReminderFor(db, orgId, p7, { scheduledFor: '2026-07-21', expirySnapshot: '2026-08-05', status: 'failed' });

    // Renewed policies → their clients are "recurring".
    await seedPolicyFor(db, orgId, ion, { serie: 'RCA-104', expiry: '2026-06-01', status: 'renewed', plate: 'AG104EE' });
    await seedPolicyFor(db, orgId, ana, { serie: 'RCA-105', expiry: '2026-05-01', status: 'renewed', plate: 'AG105FF' });

    await seedWorklistItem(db, orgId, { kind: 'renewal_confirm', payload: { serie: 'RCA-200' } });
  });

  afterAll(async () => {
    await end();
  });

  it('view=programate returns only in-window policies with a pending reminder', async () => {
    const { rows } = await listExpiringPolicies(orgId, today, { withinDays: 30, view: 'programate' }, db);
    expect(rows.map((r) => r.serie)).toEqual(['RCA-100']);
  });

  it('view=contactate is a contact log by send date (accumulates, ignores expiry)', async () => {
    // Unbounded: everyone ever messaged. Only RCA-101 has a delivered SMS.
    const all = await listExpiringPolicies(orgId, today, { view: 'contactate' }, db);
    expect(all.rows.map((r) => r.serie)).toEqual(['RCA-101']);
    expect(all.rows[0].lastReminderStatus).toBe('delivered');
    // Filtered to the actual send date (2026-07-11) → present.
    const onDay = await listExpiringPolicies(
      orgId, today, { view: 'contactate', from: '2026-07-11', to: '2026-07-11' }, db,
    );
    expect(onDay.rows.map((r) => r.serie)).toEqual(['RCA-101']);
    // A different day → empty, even though the contacted policy still exists.
    const otherDay = await listExpiringPolicies(
      orgId, today, { view: 'contactate', from: '2026-07-12', to: '2026-07-12' }, db,
    );
    expect(otherDay.rows).toHaveLength(0);
  });

  it('view=programate with a from/to range filters by the SEND date, not expiry', async () => {
    // P1 (RCA-100) has a pending reminder scheduled 2026-07-19.
    const onSendDay = await listExpiringPolicies(
      orgId, today, { from: '2026-07-19', to: '2026-07-19', view: 'programate' }, db,
    );
    expect(onSendDay.rows.map((r) => r.serie)).toEqual(['RCA-100']);
    // A day with no scheduled sends yields nothing, even though policies exist in-window.
    const emptyDay = await listExpiringPolicies(
      orgId, today, { from: '2026-07-20', to: '2026-07-20', view: 'programate' }, db,
    );
    expect(emptyDay.rows).toHaveLength(0);
  });

  it('view=probleme returns in-window policies with no phone or a failed message', async () => {
    const { rows } = await listExpiringPolicies(orgId, today, { withinDays: 30, view: 'probleme' }, db);
    expect(rows.map((r) => r.serie).sort()).toEqual(['RCA-103', 'RCA-106']);
    expect(rows.find((r) => r.serie === 'RCA-103')?.phoneStatus).toBe('missing');
    expect(rows.find((r) => r.serie === 'RCA-106')?.lastReminderStatus).toBe('failed');
  });

  it('view=expirate returns only already-expired active policies', async () => {
    const { rows } = await listExpiringPolicies(orgId, today, { withinDays: 30, view: 'expirate' }, db);
    expect(rows.map((r) => r.serie)).toEqual(['RCA-102']);
  });

  it('countExpiringViews returns per-tab counts (contactate is the unbounded log)', async () => {
    const counts = await countExpiringViews(orgId, today, {}, db);
    expect(counts).toEqual({ programate: 1, contactate: 1, probleme: 2, expirate: 1 });
  });

  it('getRenewalStats counts recurring clients, percentage and pending confirmations', async () => {
    const stats = await getRenewalStats(orgId, db);
    expect(stats.totalClients).toBe(3);
    expect(stats.recurringClients).toBe(2); // ANA + ION each have a renewed policy
    expect(stats.pct).toBe(67); // round(2/3 * 100)
    expect(stats.pendingConfirm).toBe(1);
    expect(stats.recent).toHaveLength(2);
  });
});

describe('programate surfaces overdue-unsent reminders', () => {
  let db: Db;
  let end: () => Promise<void>;
  let orgId: string;

  beforeAll(async () => {
    ({ db, end } = testDb());
    orgId = await seedOrg(db, 'Org Overdue');
    const cl = await seedClient(db, orgId, 'RESTANT CLIENT', {
      phone: { e164: '+40721999888', status: 'valid' },
    });
    const pol = await seedPolicyFor(db, orgId, cl, { serie: 'OVD-1', expiry: '2026-08-20', plate: 'AG999OVD' });
    // A pending reminder whose send date is already in the past (e.g. cron outage).
    await seedReminderFor(db, orgId, pol, { scheduledFor: '2026-07-10', expirySnapshot: '2026-08-20', status: 'pending' });
  });

  afterAll(async () => {
    await end();
  });

  it('includes an overdue pending reminder even in a forward-only window', async () => {
    const { rows } = await listExpiringPolicies(
      orgId, today, { from: '2026-07-19', to: '2026-07-25', view: 'programate' }, db,
    );
    expect(rows.map((r) => r.serie)).toContain('OVD-1');
  });
});
