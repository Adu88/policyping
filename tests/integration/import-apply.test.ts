import { describe, it, expect, beforeEach } from 'vitest';
import { sql } from 'drizzle-orm';
import { getServiceDb } from '@/db/client';
import { applyImportPlan, ImportBlockedError } from '@/lib/import/apply';
import { planImport } from '@/lib/import/diff';
import { loadExistingSnapshot } from '@/lib/import/snapshot';
import { seedOrg, seedImportRun } from './helpers/db';
import { policies, reminders, clients, worklistItems } from '@/db/schema';

const T = { y: 2026, m: 7, d: 20 };
const OFFSETS = [7, 1];

function mkRow(over: Record<string, unknown>) {
return {
  issueDate: { y: 2026, m: 7, d: 1 }, type: 'RCA', subtype: 'x', serie: 'S-1',
  insurer: 'GROUPAMA', plate: 'AG01AAA', vin: 'VIN000000000000001', agentField: 'AG',
  insuredName: 'POPESCU ION', phoneRaw: '0744 111222',
  start: { y: 2026, m: 8, d: 1 }, end: { y: 2027, m: 7, d: 31 }, rowIndex: 1, ...over,
} as any;
}

describe('applyImportPlan', () => {
const db = getServiceDb();
let orgId: string, runId: string;

beforeEach(async () => {
  orgId = await seedOrg(db, { agentPhone: '+40745000001' });
  runId = await seedImportRun(db, orgId, { status: 'running' });
});

it('blocked plan throws and writes nothing', async () => {
  const plan = planImport([mkRow({})], { policies: [], clients: [], phones: [], suppressedPhones: [], agentPhone: null, lastImportStats: { rowCount: 500, nullPlatePct: 0, nullPhonePct: 0 } }, T, 7);
  expect(plan.sanity.blocked).toBe(true);
  await expect(applyImportPlan(orgId, db, plan, runId, OFFSETS, T)).rejects.toBeInstanceOf(ImportBlockedError);
  const [{ count }] = await db.execute(sql`select count(*)::int as count from policies where org_id = ${orgId}`) as any;
  expect(count).toBe(0);
});

it('creates client, phone, vehicle, policy and reminders; second identical upload is a no-op', async () => {
  const rows = [mkRow({})];
  const empty = await loadExistingSnapshot(orgId, db);
  const res = await applyImportPlan(orgId, db, planImport(rows, empty, T, 7), runId, OFFSETS, T);
  expect(res.created).toBe(1);
  expect(res.remindersCreated).toBe(2); // 7d and 1d, both future
  const snap2 = await loadExistingSnapshot(orgId, db);
  const res2 = await applyImportPlan(orgId, db, planImport(rows, snap2, T, 7), runId, OFFSETS, T);
  expect(res2.created).toBe(0);
  expect(res2.remindersCreated).toBe(0);
});

it('auto-renewal cancels old pending reminders and marks old policy renewed', async () => {
  const oldRow = mkRow({ serie: 'S-OLD', end: { y: 2026, m: 10, d: 2 } });
  const snap0 = await loadExistingSnapshot(orgId, db);
  await applyImportPlan(orgId, db, planImport([oldRow], snap0, T, 7), runId, OFFSETS, T);
  const newRow = mkRow({ serie: 'S-NEW', end: { y: 2027, m: 10, d: 8 }, rowIndex: 2 });
  const snap1 = await loadExistingSnapshot(orgId, db);
  const res = await applyImportPlan(orgId, db, planImport([newRow], snap1, T, 7), runId, OFFSETS, T);
  expect(res.renewed).toBe(1);
  const pols = await db.select().from(policies).where(sql`org_id = ${orgId} and serie = 'S-OLD'`);
  expect(pols[0].status).toBe('renewed');
  const rems = await db.select().from(reminders).where(sql`org_id = ${orgId} and policy_id = ${pols[0].id}`);
  expect(rems.every(r => r.status === 'cancelled')).toBe(true);
});

it('expiry correction regenerates pending reminders from the new date', async () => {
  const snap0 = await loadExistingSnapshot(orgId, db);
  await applyImportPlan(orgId, db, planImport([mkRow({})], snap0, T, 7), runId, OFFSETS, T);
  const corrected = mkRow({ end: { y: 2027, m: 9, d: 15 } });
  const snap1 = await loadExistingSnapshot(orgId, db);
  const res = await applyImportPlan(orgId, db, planImport([corrected], snap1, T, 7), runId, OFFSETS, T);
  expect(res.remindersCancelled).toBe(2);
  expect(res.remindersCreated).toBe(2);
  const rems = await db.select().from(reminders).where(sql`org_id = ${orgId} and status = 'pending'`);
  expect(rems.map(r => r.scheduledFor).sort()).toEqual(['2027-09-08', '2027-09-14']);
  expect(rems.every(r => r.expirySnapshot === '2027-09-15')).toBe(true);
});

it('confirm-renewals, conflicts, suggestions and duplicates open worklist items', async () => {
  const a = mkRow({ serie: 'S-I1', type: 'INCENDIU', vin: null, plate: null, start: { y: 2025, m: 8, d: 1 }, end: { y: 2026, m: 7, d: 31 } });
  const b = mkRow({ serie: 'S-I2', type: 'INCENDIU', vin: null, plate: null, start: { y: 2026, m: 8, d: 2 }, end: { y: 2027, m: 8, d: 1 }, rowIndex: 2 });
  const agent = mkRow({ serie: 'S-AG', insuredName: 'PRIN AGENT', phoneRaw: '0745 000001', rowIndex: 3, vin: 'VIN000000000000003' });
  const snap0 = await loadExistingSnapshot(orgId, db);
  await applyImportPlan(orgId, db, planImport([a, b, agent], snap0, T, 7), runId, OFFSETS, T);
  const items = await db.select().from(worklistItems).where(sql`org_id = ${orgId}`);
  const kinds = items.map(i => i.kind).sort();
  expect(kinds).toContain('renewal_confirm');
  expect(kinds).toContain('suppression_suggestion');
  expect(items.every(i => i.status === 'open')).toBe(true);
});

  it('REGRESSION (review HIGH-1): re-applying the same plan does not reopen worklist items', async () => {
    const a = mkRow({ serie: 'S-W1', type: 'INCENDIU', vin: null, plate: null, start: { y: 2025, m: 8, d: 1 }, end: { y: 2026, m: 7, d: 31 } });
    const b = mkRow({ serie: 'S-W2', type: 'INCENDIU', vin: null, plate: null, start: { y: 2026, m: 8, d: 2 }, end: { y: 2027, m: 8, d: 1 }, rowIndex: 2 });
    const snap0 = await loadExistingSnapshot(orgId, db);
    const res1 = await applyImportPlan(orgId, db, planImport([a, b], snap0, T, 7), runId, OFFSETS, T);
    expect(res1.worklistOpened).toBeGreaterThan(0);
    // same upload next week: policies now exist (no-op), confirm-renewal suggestion recomputed identically
    const snap1 = await loadExistingSnapshot(orgId, db);
    const res2 = await applyImportPlan(orgId, db, planImport([a, b], snap1, T, 7), runId, OFFSETS, T);
    expect(res2.worklistOpened).toBe(0);
  });

  it('renewed row ("Reinoit de") is stored renewed with NO reminders (review HIGH-2)', async () => {
    const empty = await loadExistingSnapshot(orgId, db);
    const res = await applyImportPlan(orgId, db, planImport([mkRow({ renewed: true })], empty, T, 7), runId, OFFSETS, T);
    expect(res.renewed).toBe(1);
    expect(res.created).toBe(0);
    expect(res.remindersCreated).toBe(0);
    const pols = await db.select().from(policies).where(sql`org_id = ${orgId} and serie = 'S-1'`);
    expect(pols[0].status).toBe('renewed');
    const rems = await db.select().from(reminders).where(sql`org_id = ${orgId} and policy_id = ${pols[0].id}`);
    expect(rems).toHaveLength(0);
  });
});