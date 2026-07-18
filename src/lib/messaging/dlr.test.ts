import { describe, expect, it } from 'vitest';
import { allowedCurrentStatusesFor, canApplyDlr, mapDlrStatus } from './dlr';

describe('mapDlrStatus', () => {
it.each([
  [1, 'delivered'], // Delivered
  [2, 'failed'], // Undelivered
  [4, 'sent'], // Queued at network
  [8, 'sent'], // Sent to network
  [16, 'failed'], // Failed at network
  [32, 'failed'], // Failed
  [64, 'failed'], // Filtered
] as const)('maps provider code %i to %s', (code, expected) => {
  expect(mapDlrStatus(code)).toBe(expected);
});

it('returns null for unknown codes', () => {
  expect(mapDlrStatus(0)).toBeNull();
  expect(mapDlrStatus(3)).toBeNull();
  expect(mapDlrStatus(999)).toBeNull();
  expect(mapDlrStatus(-1)).toBeNull();
});
});

describe('allowedCurrentStatusesFor', () => {
it('permits sent only over pending/claimed', () => {
  expect(allowedCurrentStatusesFor('sent')).toEqual(['pending', 'claimed']);
});
it('permits delivered over pending/claimed/sent', () => {
  expect(allowedCurrentStatusesFor('delivered')).toEqual(['pending', 'claimed', 'sent']);
});
it('permits failed only from <= sent (contract rank rule)', () => {
  expect(allowedCurrentStatusesFor('failed')).toEqual(['pending', 'claimed', 'sent']);
});
});

describe('canApplyDlr', () => {
it.each([
  ['pending', 'sent', true],
  ['claimed', 'sent', true],
  ['sent', 'sent', false], // duplicate, no-op
  ['delivered', 'sent', false], // out-of-order, never downgrade
  ['pending', 'delivered', true],
  ['claimed', 'delivered', true],
  ['sent', 'delivered', true],
  ['delivered', 'delivered', false],
  ['pending', 'failed', true],
  ['claimed', 'failed', true],
  ['sent', 'failed', true],
  ['delivered', 'failed', false], // failed only from <= sent
  ['failed', 'delivered', false], // DLR never resurrects a terminal state
  ['failed', 'failed', false],
  ['failed_expired', 'delivered', false],
  ['skipped', 'sent', false],
  ['cancelled', 'delivered', false],
] as const)('from %s with incoming %s -> %s', (current, incoming, expected) => {
  expect(canApplyDlr(current, incoming)).toBe(expected);
});
});
