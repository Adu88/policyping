export type GateInput = {
phoneStatus: 'valid' | 'suspect' | 'missing';
optedOut: boolean; suppressed: boolean;
policyStatus: string; withinWindow: boolean;
};
export type GateResult =
| { allowed: true }
| { allowed: false; skipReason: 'opted_out' | 'suppressed' | 'suspect_phone' | 'missing_phone' | 'policy_inactive' | 'outside_window_defer' };

export function sendGate(g: GateInput): GateResult {
if (g.optedOut) return { allowed: false, skipReason: 'opted_out' };
if (g.suppressed) return { allowed: false, skipReason: 'suppressed' };
if (g.policyStatus !== 'active') return { allowed: false, skipReason: 'policy_inactive' };
if (g.phoneStatus === 'suspect') return { allowed: false, skipReason: 'suspect_phone' };
if (g.phoneStatus === 'missing') return { allowed: false, skipReason: 'missing_phone' };
if (!g.withinWindow) return { allowed: false, skipReason: 'outside_window_defer' };
return { allowed: true };
}
