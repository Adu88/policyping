import { describe, it, expect } from 'vitest';
import { planImport } from './diff';
import { row, snap } from './test-fixtures';

const T = { y: 2026, m: 7, d: 20 };

describe('planImport — renewals', () => {
it('INTRA-BATCH: two RCAs on one VIN, second issued later with later expiry → renewalsAuto pairs them (ILINESCU pattern)', () => {
  const a = row({ serie: 'S-A', vin: 'VINILINESCU0000001', start: { y: 2025, m: 10, d: 3 }, end: { y: 2026, m: 10, d: 2 } });
  const b = row({ serie: 'S-B', vin: 'VINILINESCU0000001', start: { y: 2025, m: 10, d: 9 }, end: { y: 2026, m: 10, d: 8 }, rowIndex: 2 });
  const plan = planImport([a, b], snap({}), T, 7);
  expect(plan.renewalsAuto).toHaveLength(1);
  expect(plan.renewalsAuto[0]).toMatchObject({ oldPolicyId: null, oldRowIndex: 1, newRowIndex: 2, vehicleKey: 'VINILINESCU0000001' });
});

it('VS-DB: batch policy on same VIN+type as existing ACTIVE policy with earlier expiry → renewalsAuto with oldPolicyId', () => {
  const exPol = {
    id: 'pol-old', serie: 'S-OLD', insurer: 'GROUPAMA', type: 'RCA', clientId: 'cl-1',
    vehicleId: 'veh-1', vin: 'VIN000000000000001', plate: 'AG01AAA', expiry: { y: 2026, m: 9, d: 1 }, status: 'active',
  };
  const plan = planImport(
    [row({ serie: 'S-NEW2', end: { y: 2027, m: 8, d: 31 }, insuredName: 'POPESCU ION', phoneRaw: '0744 111222' })],
    snap({ policies: [exPol], clients: [{ id: 'cl-1', normalizedName: 'POPESCU ION', phones: ['+40744111222'] }], phones: [{ e164: '+40744111222', status: 'valid', optedOut: false, clientIds: ['cl-1'] }] }),
    T, 7,
  );
  expect(plan.renewalsAuto).toHaveLength(1);
  expect(plan.renewalsAuto[0].oldPolicyId).toBe('pol-old');
});

it('two different VINs, same client, expiries 1 day apart → NOT a renewal (BOCIU two-car trap)', () => {
  const a = row({ serie: 'S-C1', vin: 'VINBOCIU0000000001', end: { y: 2027, m: 3, d: 30 } });
  const b = row({ serie: 'S-C2', vin: 'VINBOCIU0000000002', end: { y: 2027, m: 3, d: 31 }, rowIndex: 2 });
  const plan = planImport([a, b], snap({}), T, 7);
  expect(plan.renewalsAuto).toHaveLength(0);
  expect(plan.renewalsConfirm).toHaveLength(0); // vehicle keys exist and differ — unambiguous
});

it('no vehicle key, same client+type, adjacent validity (gap ≤ 7d) → renewalsConfirm only', () => {
  const a = row({ serie: 'S-I1', type: 'INCENDIU', vin: null, plate: null, start: { y: 2025, m: 8, d: 1 }, end: { y: 2026, m: 7, d: 31 } });
  const b = row({ serie: 'S-I2', type: 'INCENDIU', vin: null, plate: null, start: { y: 2026, m: 8, d: 2 }, end: { y: 2027, m: 8, d: 1 }, rowIndex: 2 });
  const plan = planImport([a, b], snap({}), T, 7);
  expect(plan.renewalsAuto).toHaveLength(0);
  expect(plan.renewalsConfirm).toHaveLength(1);
  expect(plan.renewalsConfirm[0].vehicleKey).toBeNull();
});

it('same vehicle, DIFFERENT type (RCA vs CASCO) → no renewal', () => {
  const a = row({ serie: 'S-T1', type: 'RCA' });
  const b = row({ serie: 'S-T2', type: 'CASCO', rowIndex: 2, end: { y: 2027, m: 9, d: 30 } });
  const plan = planImport([a, b], snap({}), T, 7);
  expect(plan.renewalsAuto).toHaveLength(0);
  expect(plan.renewalsConfirm).toHaveLength(0);
});
});

it('an expiry-corrected row (same insurer+serie) never pairs with its own policy as a renewal', () => {
  const exPol = {
    id: 'pol-self', serie: 'S-SELF', insurer: 'GROUPAMA', type: 'RCA', clientId: 'cl-1',
    vehicleId: 'veh-1', vin: 'VINSELF0000000001', plate: 'AG01AAA',
    expiry: { y: 2027, m: 7, d: 31 }, status: 'active',
  };
  const plan = planImport(
    [row({ serie: 'S-SELF', vin: 'VINSELF0000000001', end: { y: 2027, m: 9, d: 15 }, insuredName: 'POPESCU ION', phoneRaw: '0744 111222' })],
    snap({ policies: [exPol], clients: [{ id: 'cl-1', normalizedName: 'POPESCU ION', phones: ['+40744111222'] }], phones: [{ e164: '+40744111222', status: 'valid', optedOut: false, clientIds: ['cl-1'] }] }),
    T, 7,
  );
  expect(plan.expiryCorrections).toHaveLength(1);
  expect(plan.renewalsAuto).toHaveLength(0);
  expect(plan.renewalsConfirm).toHaveLength(0);
});

it('REGRESSION (review MEDIUM-5): an expiry-corrected policy is not paired by an unrelated new policy on the same vehicle', () => {
    const exPol = {
      id: 'pol-corr', serie: 'S-CORR', insurer: 'GROUPAMA', type: 'RCA', clientId: 'cl-1',
      vehicleId: 'veh-1', vin: 'VINCORR0000000001', plate: null,
      expiry: { y: 2026, m: 8, d: 31 }, status: 'active',
    };
    const corrected = row({ serie: 'S-CORR', vin: 'VINCORR0000000001', end: { y: 2026, m: 12, d: 31 }, insuredName: 'POPESCU ION', phoneRaw: '0744 111222' });
    const unrelated = row({ serie: 'S-OTHER', vin: 'VINCORR0000000001', end: { y: 2027, m: 9, d: 30 }, rowIndex: 2, insuredName: 'POPESCU ION', phoneRaw: '0744 111222' });
    const plan = planImport(
      [corrected, unrelated],
      snap({ policies: [exPol], clients: [{ id: 'cl-1', normalizedName: 'POPESCU ION', phones: ['+40744111222'] }], phones: [{ e164: '+40744111222', status: 'valid', optedOut: false, clientIds: ['cl-1'] }] }),
      T, 7,
    );
    expect(plan.expiryCorrections).toHaveLength(1);
    // the DB row for S-CORR must not be a renewal candidate; the batch pair (corrected excluded) leaves only S-OTHER alone
    expect(plan.renewalsAuto.every(r => r.oldPolicyId !== 'pol-corr')).toBe(true);
  });

  it('REGRESSION (review HIGH-4): VIN drift under the same (insurer, serie) opens a vehicle-change confirmation', () => {
    const exPol = {
      id: 'pol-vd', serie: 'S-VD', insurer: 'GROUPAMA', type: 'RCA', clientId: 'cl-1',
      vehicleId: 'veh-1', vin: 'VINOLD00000000001', plate: 'AG01AAA',
      expiry: { y: 2027, m: 7, d: 31 }, status: 'active',
    };
    const plan = planImport(
      [row({ serie: 'S-VD', vin: 'VINNEW00000000002', insuredName: 'POPESCU ION', phoneRaw: '0744 111222' })],
      snap({ policies: [exPol], clients: [{ id: 'cl-1', normalizedName: 'POPESCU ION', phones: ['+40744111222'] }], phones: [{ e164: '+40744111222', status: 'valid', optedOut: false, clientIds: ['cl-1'] }] }),
      T, 7,
    );
    expect(plan.rejects).toHaveLength(0);
    expect(plan.vehicleChanges).toEqual([
      { policyId: 'pol-vd', serie: 'S-VD', insurer: 'GROUPAMA', oldVin: 'VINOLD00000000001', newVin: 'VINNEW00000000002', oldPlate: 'AG01AAA', newPlate: 'AG01AAA', rowIndex: 1 },
    ]);
});
