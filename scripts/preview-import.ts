// One-off local preview: parse a 24Broker export with the app's own parser and
// report what an import would see. Read-only; touches no database.
import { readFileSync } from 'node:fs';
import { parse24BrokerXls } from '../src/lib/xls/parse24broker';
import type { CalDate } from '../src/lib/dates';

const fmtCalDate = (d: CalDate): string =>
  `${String(d.d).padStart(2, '0')}.${String(d.m).padStart(2, '0')}.${d.y}`;

const path = process.argv[2];
if (!path) throw new Error('usage: tsx scripts/preview-import.ts <file>');

const nodeBuf = readFileSync(path);
const ab = nodeBuf.buffer.slice(nodeBuf.byteOffset, nodeBuf.byteOffset + nodeBuf.byteLength);
const res = parse24BrokerXls(ab);

if (!res.ok) {
  console.log('❌ HEADER REJECT');
  console.log('  missing:', res.headerDiff.missing);
  console.log('  extra  :', res.headerDiff.extra);
  process.exit(0);
}

const { rows, errors } = res;
const renewed = rows.filter((r) => r.renewed);
const active = rows.filter((r) => !r.renewed);

// Expiry histogram by month, to sanity-check the export window.
const byMonth = new Map<string, number>();
for (const r of active) {
  const key = `${r.end.y}-${String(r.end.m).padStart(2, '0')}`;
  byMonth.set(key, (byMonth.get(key) ?? 0) + 1);
}

console.log('✅ PARSE OK');
console.log(`  data rows parsed : ${rows.length}`);
console.log(`  rejected rows    : ${errors.length}`);
console.log(`  already renewed  : ${renewed.length}  (no reminders)`);
console.log(`  active (→ send)  : ${active.length}`);
const noPhone = active.filter((r) => !r.phoneRaw);
console.log(`  active w/o phone : ${noPhone.length}  (created, but no SMS possible)`);
console.log('  expiry by month  :');
for (const k of [...byMonth.keys()].sort()) console.log(`     ${k}: ${byMonth.get(k)}`);

if (errors.length) {
  console.log('  first 5 rejects:');
  for (const e of errors.slice(0, 5)) console.log(`     row ${e.rowIndex}: ${e.reason}`);
}
console.log('  sample active rows:');
for (const r of active.slice(0, 3)) {
  console.log(
    `     [${r.type}] ${r.insuredName} | ${r.plate ?? '—'} | exp ${fmtCalDate(r.end)} | tel ${r.phoneRaw ?? '—'}`,
  );
}
