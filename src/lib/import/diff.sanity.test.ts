import { describe, it, expect } from 'vitest';
import { planImport } from './diff';
import { row, snap } from './test-fixtures';

const T = { y: 2026, m: 7, d: 20 };

describe('planImport — suggestions, sanity, coverage', () => {
it('phone on >2 distinct clients in batch → frequency suggestion once', () => {
  const rows = ['UNU POP', 'DOI ION', 'TREI GEO'].map((n, i) =>
    row({ serie: `S-${i}`, insuredName: n, phoneRaw: '0745 644633', rowIndex: i + 1, vin: `VINX0000000000000${i}` }));
  const plan = planImport(rows, snap({}), T, 7);
  expect(plan.suppressionSuggestions).toEqual([{ phone: '+40745644633', clientCount: 3, reason: 'frequency' }]);
});

it('phone equal to org agent phone → agent-phone suggestion even at 1 client', () => {
  const plan = planImport(
    [row({ phoneRaw: '0745 000001' })],
    snap({ agentPhone: '+40745000001' }), T, 7,
  );
  expect(plan.suppressionSuggestions).toEqual([{ phone: '+40745000001', clientCount: 1, reason: 'agent-phone' }]);
});

it('already-suppressed phone → no suggestion', () => {
  const rows = ['UNU POP', 'DOI ION', 'TREI GEO'].map((n, i) =>
    row({ serie: `S-${i}`, insuredName: n, phoneRaw: '0745 644633', rowIndex: i + 1, vin: `VINY0000000000000${i}` }));
  const plan = planImport(rows, snap({ suppressedPhones: ['+40745644633'] }), T, 7);
  expect(plan.suppressionSuggestions).toHaveLength(0);
});

it('row count collapse >30% vs last import → sanity.blocked', () => {
  const plan = planImport(
    [row({})],
    snap({ lastImportStats: { rowCount: 100, nullPlatePct: 35, nullPhonePct: 3 } }), T, 7,
  );
  expect(plan.sanity.blocked).toBe(true);
  expect(plan.sanity.reasons[0]).toMatch(/număr de rânduri/);
});

it('null-phone share jump >15pts vs last import → sanity.blocked', () => {
  const rows = Array.from({ length: 10 }, (_, i) =>
    row({ serie: `S-${i}`, insuredName: `CLIENT ${i}`, phoneRaw: i < 5 ? null : `074400000${i}`, rowIndex: i + 1, vin: `VINZ0000000000000${i}` }));
  const plan = planImport(rows, snap({ lastImportStats: { rowCount: 10, nullPlatePct: 35, nullPhonePct: 3 } }), T, 7);
  expect(plan.sanity.blocked).toBe(true);
  expect(plan.sanity.reasons.join(' ')).toMatch(/telefoane/);
});

it('no previous import → sanity never blocks (first upload)', () => {
  const plan = planImport([row({})], snap({}), T, 7);
  expect(plan.sanity.blocked).toBe(false);
});

it('min expiry beyond today+maxOffset → coverageWarning with uncovered day count', () => {
  // today Jul 20, offsets max 7 → covered horizon ends Jul 27; earliest expiry Aug 1 → 5 uncovered days
  const plan = planImport([row({ end: { y: 2026, m: 8, d: 1 } })], snap({}), T, 7);
  expect(plan.coverageWarning).toEqual({ uncoveredDays: 5 });
});

it('an expiry inside the horizon → no warning', () => {
  const plan = planImport([row({ end: { y: 2026, m: 7, d: 25 } })], snap({}), T, 7);
  expect(plan.coverageWarning).toBeNull();
});

it('active DB policy absent from the file although its expiry falls inside the file window → possiblyLapsed (flag only, never auto-cancel)', () => {
  const exPol = {
    id: 'pol-gone', serie: 'S-GONE', insurer: 'AXERIA', type: 'RCA', clientId: 'cl-9',
    vehicleId: 'veh-9', vin: 'VINGONE0000000001', plate: null,
    expiry: { y: 2026, m: 10, d: 1 }, status: 'active',
  };
  // file window covers Oct 1 (rows span expiries Aug 1 → Dec 1) but S-GONE is absent
  const plan = planImport(
    [row({ end: { y: 2026, m: 8, d: 1 } }), row({ serie: 'S-2', end: { y: 2026, m: 12, d: 1 }, rowIndex: 2, vin: 'VINX0000000000002' })],
    snap({ policies: [exPol] }), T, 7,
  );
  expect(plan.possiblyLapsed).toEqual([{ policyId: 'pol-gone', serie: 'S-GONE', insurer: 'AXERIA' }]);
});

it('absent policy whose expiry falls OUTSIDE the file window → NOT flagged (window did not cover it)', () => {
  const exPol = {
    id: 'pol-later', serie: 'S-LATER', insurer: 'AXERIA', type: 'RCA', clientId: 'cl-9',
    vehicleId: 'veh-9', vin: 'VINLATER000000001', plate: null,
    expiry: { y: 2027, m: 6, d: 1 }, status: 'active',
  };
  const plan = planImport([row({ end: { y: 2026, m: 12, d: 1 } })], snap({ policies: [exPol] }), T, 7);
  expect(plan.possiblyLapsed).toHaveLength(0);
});
});
