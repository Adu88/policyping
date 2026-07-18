// Format Adapter #1: the 24Broker "raport expirari" .xls export (spec §2, §7.2–7.3).
// STRICT header manifest: any missing/extra/renamed header hard-rejects the
// import with a diff — silent format drift would poison downstream matching.
// Date cells are read as RAW serials and converted with pure integer math —
// never through `Date`/UTC (off-by-one hazard).

import * as XLSX from 'xlsx';
import { type CalDate, cmpCalDate, excelSerialToCalDate, parseValabilitate } from '../dates';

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

/** 1904-date-system serials are 1462 days behind the 1900 system. */
const DATE_1904_OFFSET_DAYS = 1462;

/** Excel's 1900 leap-bug zone ends at serial 60; usable serials start at 61. */
const MIN_SUPPORTED_SERIAL = 61;

function cellText(v: unknown): string {
if (v === null || v === undefined) return '';
if (typeof v === 'string') return v.trim();
if (typeof v === 'number') return String(v);
if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE';
return String(v).trim();
}

/**
 * A phone stored as a NUMBER cell loses its leading zero (0744324853 →
 * 744324853). Restore it when the shape is unmistakable: a 9-digit integer
 * starting with 7. Everything else passes through as text.
 */
function phoneCellText(v: unknown): string {
if (typeof v === 'number' && Number.isInteger(v) && v > 0) {
  const s = String(v);
  return s.length === 9 && s.startsWith('7') ? '0' + s : s;
}
return cellText(v);
}

function textOrNull(v: unknown): string | null {
const t = cellText(v);
return t === '' ? null : t;
}

export function parse24BrokerXls(buf: ArrayBuffer): ParseResult {
let wb: XLSX.WorkBook;
try {
  wb = XLSX.read(new Uint8Array(buf), { type: 'array', cellDates: false });
} catch {
  // Corrupted/truncated binary (e.g. partial browser upload): reject inside the
  // closed ParseResult union instead of throwing an opaque SheetJS error.
  return { ok: false, headerDiff: { missing: [], extra: ['fisier corupt sau ilizibil'] } };
}
const sheet = wb.Sheets[wb.SheetNames[0]];
const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
  header: 1,
  raw: true,
  defval: null,
});

const headerRow = (matrix[0] ?? []).map((h) => cellText(h));
const present = headerRow.filter((h) => h.length > 0);
// Count occurrences — a DUPLICATED required header is drift too (review HIGH-1):
// membership checks alone let a doubled column silently win last-index-wins.
const headerCounts = new Map<string, number>();
for (const h of present) headerCounts.set(h, (headerCounts.get(h) ?? 0) + 1);
const missing = REQUIRED_HEADERS.filter((h) => !headerCounts.has(h));
const extra: string[] = [];
for (const [h, n] of headerCounts) {
  if (!(REQUIRED_HEADERS as readonly string[]).includes(h)) {
    for (let i = 0; i < n; i++) extra.push(h);
  } else if (n > 1) {
    for (let i = 0; i < n - 1; i++) extra.push(h);
  }
}
if (missing.length > 0 || extra.length > 0) {
  return { ok: false, headerDiff: { missing, extra } };
}

// Name-based column mapping: column ORDER never matters.
const col: Record<string, number> = {};
headerRow.forEach((h, i) => {
  if (h.length > 0) col[h] = i;
});

const date1904 = wb.Workbook?.WBProps?.date1904 === true;

const rows: RawPolicyRow[] = [];
const errors: RowError[] = [];

for (let i = 1; i < matrix.length; i++) {
  const cells = matrix[i] ?? [];
  const rowIndex = i + 1; // 1-based Excel row number (header = row 1)

  const isEmpty = cells.every((c) => cellText(c) === '');
  if (isEmpty) continue;

  const rawRecord: Record<string, unknown> = {};
  for (const h of REQUIRED_HEADERS) {
    rawRecord[h] = cells[col[h]] ?? null;
  }
  const reject = (reason: string): void => {
    errors.push({ rowIndex, reason, raw: rawRecord });
  };

  const issueCell = cells[col['Data emiterii']];
  if (
    typeof issueCell !== 'number' ||
    !Number.isFinite(issueCell) ||
    Math.floor(issueCell) < (date1904 ? MIN_SUPPORTED_SERIAL - DATE_1904_OFFSET_DAYS : MIN_SUPPORTED_SERIAL)
  ) {
    reject('Data emiterii lipsește sau nu este o dată validă');
    continue;
  }
  const serial = date1904 ? issueCell + DATE_1904_OFFSET_DAYS : issueCell;
  const issueDate = excelSerialToCalDate(serial);

  const type = cellText(cells[col['Tip polita']]);
  if (type === '') {
    reject('Tip polita lipsește');
    continue;
  }

  const serie = cellText(cells[col['Serie']]);
  if (serie === '') {
    reject('Serie lipsește');
    continue;
  }

  const insurer = cellText(cells[col['SAS/Suc']]);
  if (insurer === '') {
    reject('SAS/Suc (asigurător) lipsește');
    continue;
  }

  const insuredName = cellText(cells[col['Asigurat']]);
  if (insuredName === '') {
    reject('Asigurat lipsește');
    continue;
  }

  const valabilitateText = cellText(cells[col['Valabilitate']]);
  const validity = parseValabilitate(valabilitateText);
  if (validity === null) {
    reject(`Valabilitate neparsabilă: „${valabilitateText}”`);
    continue;
  }
  if (cmpCalDate(validity.start, validity.end) >= 0) {
    reject('Valabilitate invalidă: începutul nu este înaintea sfârșitului');
    continue;
  }

  rows.push({
    issueDate,
    type,
    subtype: textOrNull(cells[col['Subtip polita']]),
    serie,
    insurer,
    plate: textOrNull(cells[col['Nr.Inmatriculare']]),
    vin: textOrNull(cells[col['Serie Sasiu']]),
    agentField: cellText(cells[col['Agent']]),
    insuredName,
    phoneRaw: (() => {
      const p = phoneCellText(cells[col['Telefon']]);
      return p === '' ? null : p;
    })(),
    start: validity.start,
    end: validity.end,
    rowIndex,
  });
}

return { ok: true, rows, errors };
}
