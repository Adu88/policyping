import { describe, it, expect } from 'vitest';
import { planImport } from './diff';
import type { ExistingSnapshot } from './types';
import type { RawPolicyRow } from '@/lib/xls/parse24broker';

const T = { y: 2026, m: 7, d: 20 };
export function row(over: Partial<RawPolicyRow>): RawPolicyRow {
return {
  issueDate: { y: 2026, m: 7, d: 1 }, type: 'RCA', subtype: 'x', serie: 'S-NEW',
  insurer: 'GROUPAMA', plate: 'AG01AAA', vin: 'VIN000000000000001', agentField: 'AG',
  insuredName: 'POPESCU ION', phoneRaw: '0744 111222',
  start: { y: 2026, m: 8, d: 1 }, end: { y: 2027, m: 7, d: 31 }, rowIndex: 1, ...over,
};
}
export function snap(over: Partial<ExistingSnapshot>): ExistingSnapshot {
return { policies: [], clients: [], phones: [], suppressedPhones: [], agentPhone: null, lastImportStats: null, ...over };
}
const existingPolicy = {
id: 'pol-1', serie: 'S-1', insurer: 'GROUPAMA', type: 'RCA', clientId: 'cl-1',
vehicleId: 'veh-1', vin: 'VIN000000000000001', plate: 'AG01AAA',
expiry: { y: 2027, m: 7, d: 31 }, status: 'active',
};
const existingClient = { id: 'cl-1', normalizedName: 'POPESCU ION', phones: ['+40744111222'] };
const existingPhone = { e164: '+40744111222', status: 'valid' as const, optedOut: false, clientIds: ['cl-1'] };

describe('planImport — classification', () => {
it('unknown serie → newPolicies', () => {
  const plan = planImport([row({})], snap({}), T, 7);
  expect(plan.newPolicies).toHaveLength(1);
  expect(plan.updates).toHaveLength(0);
  expect(plan.rejects).toHaveLength(0);
});

it('same (insurer, serie), same data → no-op (idempotent re-upload)', () => {
  const plan = planImport(
    [row({ serie: 'S-1' })],
    snap({ policies: [existingPolicy], clients: [existingClient], phones: [existingPhone] }),
    T, 7,
  );
  expect(plan.newPolicies).toHaveLength(0);
  expect(plan.updates).toHaveLength(0);
  expect(plan.expiryCorrections).toHaveLength(0);
});

it('same serie, DIFFERENT insurer → treated as a distinct policy (new)', () => {
  const plan = planImport(
    [row({ serie: 'S-1', insurer: 'AXERIA', vin: 'VIN000000000000002', plate: 'AG02BBB', insuredName: 'ALT CLIENT', phoneRaw: '0744 999888' })],
    snap({ policies: [existingPolicy], clients: [existingClient], phones: [existingPhone] }),
    T, 7,
  );
  expect(plan.newPolicies).toHaveLength(1);
  expect(plan.rejects).toHaveLength(0);
});

it('same (insurer, serie) but different client name AND different VIN → serie-conflict reject, never an update', () => {
  const plan = planImport(
    [row({ serie: 'S-1', insuredName: 'CU TOTUL ALTCINEVA', phoneRaw: '0755 000111', vin: 'VIN000000000000099' })],
    snap({ policies: [existingPolicy], clients: [existingClient], phones: [existingPhone] }),
    T, 7,
  );
  expect(plan.updates).toHaveLength(0);
  expect(plan.rejects).toHaveLength(1);
  expect(plan.rejects[0].reason).toMatch(/serie/i);
});

it('same (insurer, serie), changed expiry → expiryCorrections with old and new', () => {
  const plan = planImport(
    [row({ serie: 'S-1', end: { y: 2027, m: 8, d: 15 } })],
    snap({ policies: [existingPolicy], clients: [existingClient], phones: [existingPhone] }),
    T, 7,
  );
  expect(plan.expiryCorrections).toEqual([
    { policyId: 'pol-1', oldExpiry: { y: 2027, m: 7, d: 31 }, newExpiry: { y: 2027, m: 8, d: 15 }, rowIndex: 1 },
  ]);
});

it('same (insurer, serie), plate arrives for a previously plate-less policy → updates', () => {
  const noPlate = { ...existingPolicy, plate: null };
  const plan = planImport(
    [row({ serie: 'S-1' })],
    snap({ policies: [noPlate], clients: [existingClient], phones: [existingPhone] }),
    T, 7,
  );
  expect(plan.updates).toEqual([{ policyId: 'pol-1', changes: { plate: 'AG01AAA' }, rowIndex: 1 }]);
});

it('two in-file rows, same client+type+identical validity, different serie → duplicateSuspects (MIHALY pattern)', () => {
  const a = row({ serie: 'S-A', type: 'INCENDIU', vin: null, plate: null });
  const b = row({ serie: 'S-B', type: 'INCENDIU', vin: null, plate: null, rowIndex: 2 });
  const plan = planImport([a, b], snap({}), T, 7);
  expect(plan.newPolicies).toHaveLength(2);
  expect(plan.duplicateSuspects).toEqual([{ rowIndex: 2, existingSerie: 'S-A' }]);
});
});
