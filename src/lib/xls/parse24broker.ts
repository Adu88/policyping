// Format Adapter #1: the 24Broker "raport expirari" export (spec §2, §7.2–7.3).
// STRICT header manifest: any missing/extra/renamed header hard-rejects the
// import with a diff — silent format drift would poison downstream matching.
// Date cells are read as RAW serials and converted with pure integer math
// (never through `Date`/UTC — off-by-one hazard); .ods / text-formatted exports
// deliver dates as "DD/MM/YYYY" strings, which are parsed directly.

import * as XLSX from 'xlsx';
import { type CalDate, cmpCalDate, excelSerialToCalDate, isRealCalDate, parseValabilitate } from '../dates';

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
  /** True when a cell marks this policy "Reinoit de: …" (already renewed by the
   * broker in the trailing, header-less column) — must never receive reminders. */
  renewed?: boolean;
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

// The broker marks an already-renewed policy in the trailing header-less column
// with "Reinoit de: <agent>". Detected by content (header-agnostic, tolerant of
// the misspelling/diacritic variants reinoit / reinnoit / reînnoit).
// Anchored to the cell START so a negation ("Nereinoit de …") never matches;
// optional [aă] covers the feminine agreement ("reînnoită de") for "poliță".
const RENEWED_MARKER_RE = /^\s*re[iî]n{1,2}oit[aă]?\s+de\b/i;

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

/**
 * "Data emiterii" comes as an Excel serial (number) in .xls exports, or a
 * "DD/MM/YYYY" string in .ods / text-formatted exports. Accept both. This field
 * is metadata only — reminders always key off the Valabilitate expiry, never the
 * issue date — so a lenient parse here can never mis-time a message.
 */
export function parseIssueDate(cell: unknown, date1904: boolean): CalDate | null {
  // .ods returns some date cells as JS Date objects (sometimes tz-shifted). Since
  // issueDate is metadata only, UTC components are fine (an off-by-one is harmless).
  // Every branch validates against a real calendar date — an impossible value must
  // return null (→ caller falls back to validity.start) rather than reaching the DB
  // insert, where "2025-02-30" would fail and roll back the ENTIRE import batch.
  if (cell instanceof Date && !Number.isNaN(cell.getTime())) {
    const cand = { y: cell.getUTCFullYear(), m: cell.getUTCMonth() + 1, d: cell.getUTCDate() };
    return isRealCalDate(cand) ? cand : null;
  }
  if (
    typeof cell === 'number' &&
    Number.isFinite(cell) &&
    Math.floor(cell) >= (date1904 ? MIN_SUPPORTED_SERIAL - DATE_1904_OFFSET_DAYS : MIN_SUPPORTED_SERIAL)
  ) {
    return excelSerialToCalDate(date1904 ? cell + DATE_1904_OFFSET_DAYS : cell);
  }
  const t = cellText(cell);
  const dmy = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (dmy) {
    const cand = { y: Number(dmy[3]), m: Number(dmy[2]), d: Number(dmy[1]) };
    if (isRealCalDate(cand)) return cand;
  }
  const iso = t.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) {
    const cand = { y: Number(iso[1]), m: Number(iso[2]), d: Number(iso[3]) };
    if (isRealCalDate(cand)) return cand;
  }
  return null;
}

/**
 * Read the workbook, tolerating the broker's "HTML export" trap: some 24Broker
 * export buttons produce an HTML `<table>` saved with a .xls/.xlsx name. Feeding
 * that to SheetJS's binary reader misfires — its sniffer treats the raw HTML
 * source as tab-delimited text (every markup line becomes a junk row), so the
 * real header is never found and the import hard-rejects. Detect the non-binary
 * case (not OLE `.xls`, not ZIP `.xlsx`/`.ods`) and parse the `<table>` as HTML.
 */
function readWorkbook(buf: ArrayBuffer): XLSX.WorkBook {
  const bytes = new Uint8Array(buf);
  const isOle = bytes[0] === 0xd0 && bytes[1] === 0xcf && bytes[2] === 0x11 && bytes[3] === 0xe0;
  const isZip = bytes[0] === 0x50 && bytes[1] === 0x4b; // "PK"
  if (!isOle && !isZip) {
    // Strip a UTF-8 BOM, then start at the table so a leading <meta>/<head> with
    // no <html>/<body> wrapper can't derail SheetJS's HTML detection.
    const text = new TextDecoder('utf-8').decode(bytes).replace(/^﻿/, '');
    const start = text.search(/<table[\s>]/i);
    if (start !== -1) return XLSX.read(text.slice(start), { type: 'string' });
  }
  return XLSX.read(bytes, { type: 'array', cellDates: false });
}

export function parse24BrokerXls(buf: ArrayBuffer): ParseResult {
  let wb: XLSX.WorkBook;
  try {
    wb = readWorkbook(buf);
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
  // The renewed marker lives in the trailing header-less column. Scan ONLY
  // header-less/extra columns for it — never a named field (Agent/Asigurat/…) —
  // so an unrelated free-text value can't accidentally flag a row as renewed.
  const namedIdx = new Set(Object.values(col));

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

    // Metadata only (reminders key off Valabilitate). If the issue date can't be
    // parsed (mixed .ods date cells), fall back to the policy start rather than
    // dropping an otherwise-valid client.
    const issueDate = parseIssueDate(cells[col['Data emiterii']], date1904) ?? validity.start;

    const renewed = cells.some((c, i) => !namedIdx.has(i) && RENEWED_MARKER_RE.test(cellText(c)));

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
      renewed,
      rowIndex,
    });
  }

  return { ok: true, rows, errors };
}
