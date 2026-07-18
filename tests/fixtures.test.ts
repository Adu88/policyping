// tests/fixtures.test.ts
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { parse24BrokerXls } from '@/lib/xls/parse24broker';
import { planImport } from '@/lib/import/diff';

const buf = () => {
const b = readFileSync('tests/fixtures/raport-30rows.xls');
return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
};
const T = { y: 2026, m: 7, d: 20 };
const empty = { policies: [], clients: [], phones: [], suppressedPhones: [], agentPhone: null, lastImportStats: null };

describe('raport-30rows.xls fixture', () => {
it('parses all 30 rows with the strict manifest', () => {
  const parsed = parse24BrokerXls(buf());
  expect(parsed.ok).toBe(true);
  if (parsed.ok) {
    expect(parsed.rows.length + parsed.errors.length).toBe(30);
    expect(parsed.errors.length).toBeLessThanOrEqual(1);
  }
});
it('planImport reproduces every trap: suggestion, intra-batch renewal, no BOCIU pairing, duplicate suspect', () => {
  const parsed = parse24BrokerXls(buf());
  if (!parsed.ok) throw new Error('unreachable');
  const plan = planImport(parsed.rows, empty as never, T, 7);
  expect(plan.suppressionSuggestions.some(s => s.phone === '+40745644633' && s.clientCount >= 3)).toBe(true);
  expect(plan.renewalsAuto).toHaveLength(1);          // ILINESCU pair only
  expect(plan.duplicateSuspects).toHaveLength(1);     // MIHALY pair
  const bociuSeries = ['S-BOCIU-1', 'S-BOCIU-2'];
  for (const r of plan.renewalsAuto) {
    expect(bociuSeries).not.toContain(parsed.rows.find(x => x.rowIndex === r.newRowIndex)?.serie);
  }
  expect(plan.newPolicies.filter(p => p.client.kind === 'new' && p.client.isCompany)).toHaveLength(1);
});
it('cedilla and comma-below names normalize identically but stay separate clients (different phones)', () => {
  const parsed = parse24BrokerXls(buf());
  if (!parsed.ok) throw new Error('unreachable');
  const plan = planImport(parsed.rows, empty as never, T, 7);
  const ionita = plan.newPolicies.filter(p => p.client.kind === 'new' && p.client.normalizedName.startsWith('IONITA'));
  expect(ionita).toHaveLength(2);
  expect(new Set(ionita.map(p => (p.client as { key: string }).key)).size).toBe(2);
});
});
