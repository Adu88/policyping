import { describe, it, expect, beforeAll } from 'vitest';
import { getServiceDb } from '@/db/client';
import { loadExistingSnapshot } from '@/lib/import/snapshot';
import { seedOrg, seedClientWithPhone, seedPolicy, seedSuppressedPhone, seedImportRun } from './helpers/db';

describe('loadExistingSnapshot', () => {
const db = getServiceDb();
let orgA: string, orgB: string;

beforeAll(async () => {
  orgA = await seedOrg(db, { agentPhone: '+40745000001' });
  orgB = await seedOrg(db, { agentPhone: '+40745000002' });
  const cA = await seedClientWithPhone(db, orgA, { fullName: 'POPESCU ION', phone: '+40744111222' });
  await seedPolicy(db, orgA, { clientId: cA, serie: 'RO/1/A', insurer: 'GROUPAMA', type: 'RCA', expiry: '2026-09-10', vin: 'VIN000000000000001' });
  await seedSuppressedPhone(db, orgA, { e164: '+40745644633', label: 'sub-broker' });
  await seedImportRun(db, orgA, { status: 'done', counts: { rowCount: 100, nullPlatePct: 35, nullPhonePct: 3 } });
  const cB = await seedClientWithPhone(db, orgB, { fullName: 'ALT ORG', phone: '+40744999888' });
  await seedPolicy(db, orgB, { clientId: cB, serie: 'RO/9/Z', insurer: 'AXERIA', type: 'RCA', expiry: '2026-10-01', vin: 'VIN000000000000009' });
});

it('returns only org-scoped rows with parsed CalDate expiry', async () => {
  const snap = await loadExistingSnapshot(orgA, db);
  expect(snap.policies).toHaveLength(1);
  expect(snap.policies[0].serie).toBe('RO/1/A');
  expect(snap.policies[0].expiry).toEqual({ y: 2026, m: 9, d: 10 });
  expect(snap.clients[0].normalizedName).toBe('POPESCU ION');
  expect(snap.phones[0].clientIds).toHaveLength(1);
  expect(snap.suppressedPhones).toEqual(['+40745644633']);
  expect(snap.agentPhone).toBe('+40745000001');
  expect(snap.lastImportStats).toEqual({ rowCount: 100, nullPlatePct: 35, nullPhonePct: 3 });
});

it('never leaks the other org', async () => {
  const snap = await loadExistingSnapshot(orgA, db);
  expect(snap.policies.map(p => p.serie)).not.toContain('RO/9/Z');
  expect(snap.phones.map(p => p.e164)).not.toContain('+40744999888');
});
});
