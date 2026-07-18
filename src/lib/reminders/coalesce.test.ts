import { describe, it, expect } from 'vitest';
import { coalesceByPhone } from './coalesce';

const E = { y: 2026, m: 9, d: 6 };
const base = { expiry: E, isConexeBundled: false };

describe('coalesceByPhone', () => {
it('two phones → two groups; one phone with two policies → one group, two lines', () => {
  const out = coalesceByPhone([
    { reminderId: 'r1', phone: '+40700000001', plate: 'AG15MVO', vinTail: null, policyType: 'RCA', vehicleKey: 'V1', ...base },
    { reminderId: 'r2', phone: '+40700000001', plate: 'AG22PIS', vinTail: null, policyType: 'RCA', vehicleKey: 'V2', expiry: { y: 2026, m: 9, d: 8 }, isConexeBundled: false },
    { reminderId: 'r3', phone: '+40700000002', plate: 'B01XYZ', vinTail: null, policyType: 'RCA', vehicleKey: 'V3', ...base },
  ]);
  expect(out).toHaveLength(2);
  const g1 = out.find(g => g.phone === '+40700000001')!;
  expect(g1.reminderIds).toEqual(['r1', 'r2']);
  expect(g1.lines).toEqual([
    { label: 'AG15MVO', expiry: E },
    { label: 'AG22PIS', expiry: { y: 2026, m: 9, d: 8 } },
  ]);
});

it('CONEXE with same vehicle+expiry as an RCA → id included, line suppressed', () => {
  const out = coalesceByPhone([
    { reminderId: 'r1', phone: '+40700000001', plate: 'AG15MVO', vinTail: null, policyType: 'RCA', vehicleKey: 'V1', ...base },
    { reminderId: 'r2', phone: '+40700000001', plate: 'AG15MVO', vinTail: null, policyType: 'PRODUSE CONEXE', vehicleKey: 'V1', ...base },
  ]);
  expect(out).toHaveLength(1);
  expect(out[0].reminderIds).toEqual(['r1', 'r2']);
  expect(out[0].lines).toHaveLength(1);
});

it('CONEXE alone (no matching RCA) → keeps its line, labelled by type when no plate/VIN', () => {
  const out = coalesceByPhone([
    { reminderId: 'r1', phone: '+40700000001', plate: null, vinTail: null, policyType: 'PRODUSE CONEXE', vehicleKey: null, ...base },
  ]);
  expect(out[0].lines).toEqual([{ label: 'PRODUSE CONEXE', expiry: E }]);
});

it('no plate but VIN → „șasiu" label with last 6 chars', () => {
  const out = coalesceByPhone([
    { reminderId: 'r1', phone: '+40700000001', plate: null, vinTail: 'K84639', policyType: 'RCA', vehicleKey: 'V1', ...base },
  ]);
  expect(out[0].lines).toEqual([{ label: 'șasiu …K84639', expiry: E }]);
});

  it('primaryReminderId is the non-bundled member even when CONEXE sorts first (review HIGH-3)', () => {
    const E = { y: 2026, m: 9, d: 6 };
    const out = coalesceByPhone([
      { reminderId: 'r-conexe', phone: '+40700000001', plate: 'AG15MVO', vinTail: null, policyType: 'PRODUSE CONEXE', vehicleKey: 'V1', expiry: E, isConexeBundled: false },
      { reminderId: 'r-rca', phone: '+40700000001', plate: 'AG15MVO', vinTail: null, policyType: 'RCA', vehicleKey: 'V1', expiry: E, isConexeBundled: false },
    ]);
    expect(out[0].primaryReminderId).toBe('r-rca');
    expect(out[0].reminderIds.sort()).toEqual(['r-conexe', 'r-rca']);
    expect(out[0].lines).toHaveLength(1);
  });
});