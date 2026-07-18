import { describe, it, expect } from 'vitest';
import { sendGate } from './gate';

const ok = { phoneStatus: 'valid' as const, optedOut: false, suppressed: false, policyStatus: 'active', withinWindow: true };

describe('sendGate', () => {
it('all clear → allowed', () => {
  expect(sendGate(ok)).toEqual({ allowed: true });
});
it.each([
  [{ ...ok, optedOut: true }, 'opted_out'],
  [{ ...ok, optedOut: true, suppressed: true }, 'opted_out'],          // precedence
  [{ ...ok, suppressed: true }, 'suppressed'],
  [{ ...ok, policyStatus: 'muted' }, 'policy_inactive'],
  [{ ...ok, policyStatus: 'sold' }, 'policy_inactive'],
  [{ ...ok, policyStatus: 'renewed' }, 'policy_inactive'],
  [{ ...ok, phoneStatus: 'suspect' as const }, 'suspect_phone'],
  [{ ...ok, phoneStatus: 'missing' as const }, 'missing_phone'],
  [{ ...ok, withinWindow: false }, 'outside_window_defer'],
])('%o → %s', (input, reason) => {
  expect(sendGate(input as any)).toEqual({ allowed: false, skipReason: reason });
});
});
