import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { testDb, seedOrg, seedClient, seedPolicyFor, seedReminderFor } from './helpers/db';
import { listExpiringPolicies, listPolicyFilterOptions } from '@/db/repo/policies';
import { calDate } from '@/lib/dates';
import type { Db } from '@/db/types';

const today = calDate(2026, 7, 18);

describe('listExpiringPolicies', () => {
  let db: Db;
  let end: () => Promise<void>;
  let orgId: string;
  let otherOrgId: string;

  beforeAll(async () => {
    ({ db, end } = testDb());
    orgId = await seedOrg(db, 'Org F4');
    otherOrgId = await seedOrg(db, 'Org F4 other');

    const anaId = await seedClient(db, orgId, 'POPESCU ANA', {
      phone: { e164: '+40721111111', status: 'valid' },
    });
    await seedPolicyFor(db, orgId, anaId, {
      serie: 'RCA-001', expiry: '2026-07-25', plate: 'AG15MVO', vin: 'VIN00000000000001',
    });

    const ionId = await seedClient(db, orgId, 'IONESCU ION');
    const p2 = await seedPolicyFor(db, orgId, ionId, {
      serie: 'RCA-002', type: 'CASCO', insurer: 'GROUPAMA', expiry: '2026-08-10',
    });
    await seedReminderFor(db, orgId, p2, {
      scheduledFor: '2026-08-03', expirySnapshot: '2026-08-10', status: 'pending',
    });

    await seedPolicyFor(db, orgId, anaId, { serie: 'RCA-003', expiry: '2026-12-24' }); // outside 30d
    await seedPolicyFor(db, orgId, anaId, { serie: 'RCA-004', expiry: '2026-07-20', status: 'renewed' }); // not active

    const evaId = await seedClient(db, otherOrgId, 'ALT ORG EVA', {
      phone: { e164: '+40722222222', status: 'valid' },
    });
    await seedPolicyFor(db, otherOrgId, evaId, { serie: 'RCA-005', expiry: '2026-07-22' });
  });

  afterAll(async () => {
    await end();
  });

  it('returns only active in-window policies of the requested org', async () => {
    const { rows } = await listExpiringPolicies(orgId, today, { withinDays: 30 }, db);
    expect(rows.map((r) => r.serie).sort()).toEqual(['RCA-001', 'RCA-002']);
    expect(rows.every((r) => r.policyId.length > 0)).toBe(true);
  });

  it('sorts by expiry and exposes phone and next pending reminder', async () => {
    const { rows } = await listExpiringPolicies(orgId, today, { withinDays: 30 }, db);
    expect(rows[0].serie).toBe('RCA-001');
    expect(rows[0].phoneE164).toBe('+40721111111');
    expect(rows[0].phoneStatus).toBe('valid');
    expect(rows[1].phoneStatus).toBe('missing');
    expect(rows[1].nextReminderDate).toBe('2026-08-03');
    expect(rows[1].nextReminderStatus).toBe('pending');
  });

  it('filters by type and by missing phone status', async () => {
    const { rows: casco } = await listExpiringPolicies(orgId, today, { withinDays: 30, type: 'CASCO' }, db);
    expect(casco).toHaveLength(1);
    expect(casco[0].serie).toBe('RCA-002');
    const { rows: missing } = await listExpiringPolicies(orgId, today, { withinDays: 30, phoneStatus: 'missing' }, db);
    expect(missing).toHaveLength(1);
    expect(missing[0].serie).toBe('RCA-002');
  });

  it('searches by plate case-insensitively', async () => {
    const { rows } = await listExpiringPolicies(orgId, today, { withinDays: 30, q: 'ag15' }, db);
    expect(rows).toHaveLength(1);
    expect(rows[0].plate).toBe('AG15MVO');
  });

  it('filters by expiry month and by reminder status', async () => {
    const { rows: aug } = await listExpiringPolicies(orgId, today, { withinDays: 60, month: '2026-08' }, db);
    expect(aug.map((r) => r.serie)).toEqual(['RCA-002']);
    const { rows: withPending } = await listExpiringPolicies(orgId, today, { withinDays: 60, reminderStatus: 'pending' }, db);
    expect(withPending.map((r) => r.serie)).toEqual(['RCA-002']);
  });

  it('listPolicyFilterOptions returns this org\'s distinct types and insurers', async () => {
    const opts = await listPolicyFilterOptions(orgId, db);
    expect(opts.types).toEqual(['CASCO', 'RCA']);
    expect(opts.insurers).toEqual(['ALLIANZ', 'GROUPAMA']);
  });
});