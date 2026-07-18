// Format Adapter #1: the 24Broker "raport expirari" .xls export (spec §2, §7.2).
// STRICT header manifest: any missing/extra/renamed header hard-rejects the
// import with a diff — silent format drift would poison downstream matching.

import * as XLSX from 'xlsx';
import { type CalDate } from '../dates';

export const REQUIRED_HEADERS: readonly string[] = [
'Data emiterii',
'Tip polita',
'Subtip polita',
'Serie',
'SAS/Suc',
'Nr.Inmatriculare',
'Serie Sasiu',
'Agent',
'Asigurat',
'Telefon',
'Telefon fix',
'Email',
'Utilizator',
'Valabilitate',
];

export type RawPolicyRow = {
issueDate: CalDate;
type: string;
subtype: string | null;
serie: string;
insurer: string;
plate: string | null;
vin: string | null;
agentField: string;
insuredName: string;
phoneRaw: string | null;
start: CalDate;
end: CalDate;
rowIndex: number;
};

export type RowError = { rowIndex: number; reason: string; raw: Record<string, unknown> };

export type ParseResult =
| { ok: true; rows: RawPolicyRow[]; errors: RowError[] }
| { ok: false; headerDiff: { missing: string[]; extra: string[] } };

function cellText(v: unknown): string {
if (v === null || v === undefined) return '';
if (typeof v === 'string') return v.trim();
if (typeof v === 'number') return String(v);
if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE';
return String(v).trim();
}

export function parse24BrokerXls(buf: ArrayBuffer): ParseResult {
const wb = XLSX.read(new Uint8Array(buf), { type: 'array', cellDates: false });
const sheet = wb.Sheets[wb.SheetNames[0]];
const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
  header: 1,
  raw: true,
  defval: null,
});

const headerRow = (matrix[0] ?? []).map((h) => cellText(h));
const present = headerRow.filter((h) => h.length > 0);
const missing = REQUIRED_HEADERS.filter((h) => !present.includes(h));
const extra = present.filter((h) => !REQUIRED_HEADERS.includes(h));
if (missing.length > 0 || extra.length > 0) {
  return { ok: false, headerDiff: { missing, extra } };
}

return { ok: true, rows: [], errors: [] };
}
