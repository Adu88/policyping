import { describe, it, expect } from 'vitest';
import { planImport } from './diff';
import { row, snap } from './diff.classify.test';

const phoneShared = { e164: '+40744111222', status: 'valid' as const, optedOut: false, clientIds: ['cl-1'] };
const clPopescu = { id: 'cl-1', normalizedName: 'POPESCU ION', phones: ['+40744111222'] };

describe('planImport — client matching', () => {
it('same phone + similar name (diacritics/typo variant) → existing client', () => {
  const plan = planImport(
    [row({ serie: 'S-N1', insuredName: 'POPESCU  ION ', phoneRaw: '0744 111222' })],
    snap({ clients: [clPopescu], phones: [phoneShared] }),
    { y: 2026, m: 7, d: 20 }, 7,
  );
  expect(plan.newPolicies[0].client).toEqual({ kind: 'existing', clientId: 'cl-1' });
  expect(plan.phoneConflicts).toHaveLength(0);
});

it('same phone + DISSIMILAR name → phoneConflicts + separate new client (fail closed)', () => {
  const plan = planImport(
    [row({ serie: 'S-N2', insuredName: 'GEORGESCU VASILE', phoneRaw: '0744 111222' })],
    snap({ clients: [clPopescu], phones: [phoneShared] }),
    { y: 2026, m: 7, d: 20 }, 7,
  );
  const ref = plan.newPolicies[0].client;
  expect(ref.kind).toBe('new');
  expect(plan.phoneConflicts).toEqual([{ phone: '+40744111222', names: ['POPESCU ION', 'GEORGESCU VASILE'] }]);
});

it('same name + different phone + no shared VIN → SEPARATE new client (common-name rule)', () => {
  const plan = planImport(
    [row({ serie: 'S-N3', insuredName: 'POPESCU ION', phoneRaw: '0755 333444', vin: 'VIN000000000000077' })],
    snap({ clients: [clPopescu], phones: [phoneShared] }),
    { y: 2026, m: 7, d: 20 }, 7,
  );
  expect(plan.newPolicies[0].client.kind).toBe('new');
});

it('same name + different phone BUT shared VIN with an existing policy of that client → existing client', () => {
  const exPol = {
    id: 'pol-1', serie: 'S-OLD', insurer: 'GROUPAMA', type: 'RCA', clientId: 'cl-1',
    vehicleId: 'veh-1', vin: 'VIN000000000000001', plate: null, expiry: { y: 2026, m: 9, d: 1 }, status: 'active',
  };
  const plan = planImport(
    [row({ serie: 'S-N4', insuredName: 'POPESCU ION', phoneRaw: '0755 333444', vin: 'VIN000000000000001' })],
    snap({ policies: [exPol], clients: [clPopescu], phones: [phoneShared] }),
    { y: 2026, m: 7, d: 20 }, 7,
  );
  expect(plan.newPolicies[0].client).toEqual({ kind: 'existing', clientId: 'cl-1' });
});

it('two rows for the same brand-new person share one ClientRef key (single client created)', () => {
  const a = row({ serie: 'S-N5', insuredName: 'NOU CLIENT', phoneRaw: '0766 555666' });
  const b = row({ serie: 'S-N6', insuredName: 'NOU CLIENT', phoneRaw: '0766 555666', rowIndex: 2, vin: 'VIN000000000000088' });
  const plan = planImport([a, b], snap({}), { y: 2026, m: 7, d: 20 }, 7);
  const [r1, r2] = plan.newPolicies.map(p => p.client);
  expect(r1.kind).toBe('new');
  expect(r2.kind).toBe('new');
  if (r1.kind === 'new' && r2.kind === 'new') expect(r1.key).toBe(r2.key);
});
});
