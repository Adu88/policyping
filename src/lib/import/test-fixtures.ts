// Shared test fixtures for the import diff suites (NOT a test file —
// importing from a *.test.ts re-registers its suites and corrupts collection).
import type { ExistingSnapshot } from './types';
import type { RawPolicyRow } from '@/lib/xls/parse24broker';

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
