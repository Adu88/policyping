import { describe, expect, it } from 'vitest';
import { buildXls1904Buffer, buildXlsBuffer } from '../../../tests/helpers/build-xls';
import { parse24BrokerXls, parseIssueDate, REQUIRED_HEADERS } from './parse24broker';

const HEADERS: string[] = [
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

describe('REQUIRED_HEADERS', () => {
it('is exactly the 14 spec §2 headers in export order', () => {
  expect([...REQUIRED_HEADERS]).toEqual(HEADERS);
});
});

describe('parse24BrokerXls — header manifest', () => {
it('accepts a file with exactly the 14 required headers', () => {
  const buf = buildXlsBuffer([HEADERS]);
  const result = parse24BrokerXls(buf);
  expect(result.ok).toBe(true);
});

it('hard-rejects a renamed header with a missing+extra diff', () => {
  const renamed = HEADERS.map((h) => (h === 'Telefon' ? 'Telefon mobil' : h));
  const result = parse24BrokerXls(buildXlsBuffer([renamed]));
  expect(result).toEqual({
    ok: false,
    headerDiff: { missing: ['Telefon'], extra: ['Telefon mobil'] },
  });
});

it('hard-rejects a dropped header', () => {
  const dropped = HEADERS.filter((h) => h !== 'Serie Sasiu');
  const result = parse24BrokerXls(buildXlsBuffer([dropped]));
  expect(result).toEqual({
    ok: false,
    headerDiff: { missing: ['Serie Sasiu'], extra: [] },
  });
});

it('hard-rejects an added header', () => {
  const added = [...HEADERS, 'Observatii'];
  const result = parse24BrokerXls(buildXlsBuffer([added]));
  expect(result).toEqual({
    ok: false,
    headerDiff: { missing: [], extra: ['Observatii'] },
  });
});

it('accepts reordered columns (mapping is by header name, not position)', () => {
  const reordered = [...HEADERS].reverse();
  const result = parse24BrokerXls(buildXlsBuffer([reordered]));
  expect(result.ok).toBe(true);
});
});

// Serial anchors used below (1900 date system):
//   45854 = 2025-07-16, 45489 = 2024-07-16, 44027 + 1462 = 45489 (1904 system)
const VALID_ROW: unknown[] = [
45854,                        // Data emiterii → 2025-07-16
'RCA',                        // Tip polita
'AUTO PF',                    // Subtip polita
'RO/22/H22/DD/2129360',       // Serie
'GRAWE ROMANIA - BUCURESTI',  // SAS/Suc
'AG15MVO',                    // Nr.Inmatriculare
'UU1HSDCC5PJ123456',          // Serie Sasiu
'CRISTINA POPESCU',           // Agent
'ILINESCU ION',               // Asigurat
'0744 324853',                // Telefon
null,                         // Telefon fix
null,                         // Email
'ILINESCU ION',               // Utilizator
'01/08/2026-31/07/2027',      // Valabilitate
];

function rowWith(overrides: Partial<Record<number, unknown>>): unknown[] {
const row = [...VALID_ROW];
for (const [idx, value] of Object.entries(overrides)) {
  row[Number(idx)] = value;
}
return row;
}

function expectOk(buf: ArrayBuffer) {
const result = parse24BrokerXls(buf);
if (!result.ok) throw new Error('expected ok:true parse result');
return result;
}

describe('parse24BrokerXls — row extraction', () => {
it('extracts a fully populated row with exact dates and rowIndex 2', () => {
  const { rows, errors } = expectOk(buildXlsBuffer([HEADERS, VALID_ROW]));
  expect(errors).toEqual([]);
  expect(rows).toEqual([
    {
      issueDate: { y: 2025, m: 7, d: 16 },
      type: 'RCA',
      subtype: 'AUTO PF',
      serie: 'RO/22/H22/DD/2129360',
      insurer: 'GRAWE ROMANIA - BUCURESTI',
      plate: 'AG15MVO',
      vin: 'UU1HSDCC5PJ123456',
      agentField: 'CRISTINA POPESCU',
      insuredName: 'ILINESCU ION',
      phoneRaw: '0744 324853',
      start: { y: 2026, m: 8, d: 1 },
      end: { y: 2027, m: 7, d: 31 },
      renewed: false,
      rowIndex: 2,
    },
  ]);
});

it('flags a row marked "Reinoit de:" as renewed (trailing broker column)', () => {
  const marked = [...VALID_ROW, 'Reinoit de: GREATEST DRIVE TEAM SRL'];
  const { rows, errors } = expectOk(buildXlsBuffer([HEADERS, marked]));
  expect(errors).toEqual([]);
  expect(rows).toHaveLength(1);
  expect(rows[0].renewed).toBe(true);
});

it('maps empty Subtip/plate/VIN/Telefon to null (PRODUSE CONEXE shape)', () => {
  const conexe = rowWith({ 1: 'PRODUSE CONEXE', 2: null, 5: null, 6: null, 9: null });
  const { rows, errors } = expectOk(buildXlsBuffer([HEADERS, conexe]));
  expect(errors).toEqual([]);
  expect(rows[0].subtype).toBeNull();
  expect(rows[0].plate).toBeNull();
  expect(rows[0].vin).toBeNull();
  expect(rows[0].phoneRaw).toBeNull();
});

it('restores the leading zero of a numeric Telefon cell', () => {
  const numericPhone = rowWith({ 9: 744324853 });
  const { rows } = expectOk(buildXlsBuffer([HEADERS, numericPhone]));
  expect(rows[0].phoneRaw).toBe('0744324853');
});

it('passes a multi-value phone cell through raw (normalizePhone runs later)', () => {
  const multi = rowWith({ 9: '0726 154346/074490359' });
  const { rows } = expectOk(buildXlsBuffer([HEADERS, multi]));
  expect(rows[0].phoneRaw).toBe('0726 154346/074490359');
});

it('skips fully empty rows without producing errors', () => {
  const empty = new Array(14).fill(null);
  const { rows, errors } = expectOk(buildXlsBuffer([HEADERS, empty, VALID_ROW]));
  expect(errors).toEqual([]);
  expect(rows).toHaveLength(1);
  expect(rows[0].rowIndex).toBe(3); // Excel row numbering is preserved
});

it('maps values correctly when columns are reordered', () => {
  const reversedHeaders = [...HEADERS].reverse();
  const reversedRow = [...VALID_ROW].reverse();
  const { rows, errors } = expectOk(buildXlsBuffer([reversedHeaders, reversedRow]));
  expect(errors).toEqual([]);
  expect(rows[0].serie).toBe('RO/22/H22/DD/2129360');
  expect(rows[0].issueDate).toEqual({ y: 2025, m: 7, d: 16 });
});

it('rebases 1904-date-system workbooks (+1462 days)', () => {
  const row1904 = rowWith({ 0: 44027 }); // 44027 + 1462 = 45489 → 2024-07-16
  const { rows } = expectOk(buildXls1904Buffer([HEADERS, row1904]));
  expect(rows[0].issueDate).toEqual({ y: 2024, m: 7, d: 16 });
});
});

describe('parse24BrokerXls — row rejects (Romanian reasons)', () => {
it('parses a text-cell (DD/MM/YYYY) issue date — .ods / text exports', () => {
  const textDate = rowWith({ 0: '16/07/2025' });
  const { rows, errors } = expectOk(buildXlsBuffer([HEADERS, textDate]));
  expect(errors).toEqual([]);
  expect(rows).toHaveLength(1);
  expect(rows[0].issueDate).toEqual({ y: 2025, m: 7, d: 16 });
});

it('rejects missing mandatory fields with field-specific reasons', () => {
  const { errors } = expectOk(
    buildXlsBuffer([
      HEADERS,
      rowWith({ 1: null }),
      rowWith({ 3: '' }),
      rowWith({ 4: null }),
      rowWith({ 8: null }),
    ]),
  );
  expect(errors.map((e) => e.reason)).toEqual([
    'Tip polita lipsește',
    'Serie lipsește',
    'SAS/Suc (asigurător) lipsește',
    'Asigurat lipsește',
  ]);
  expect(errors.map((e) => e.rowIndex)).toEqual([2, 3, 4, 5]);
});

it('rejects an unparseable Valabilitate with the raw value in the reason', () => {
  const bad = rowWith({ 13: '2026-08-01 to 2027-07-31' });
  const { errors } = expectOk(buildXlsBuffer([HEADERS, bad]));
  expect(errors[0].reason).toBe('Valabilitate neparsabilă: „2026-08-01 to 2027-07-31”');
});

it('rejects start >= end', () => {
  const inverted = rowWith({ 13: '01/08/2026-01/08/2026' });
  const { errors } = expectOk(buildXlsBuffer([HEADERS, inverted]));
  expect(errors[0].reason).toBe(
    'Valabilitate invalidă: începutul nu este înaintea sfârșitului',
  );
});

it('keeps parsing subsequent rows after a reject', () => {
  const bad = rowWith({ 13: 'junk' });
  const { rows, errors } = expectOk(buildXlsBuffer([HEADERS, bad, VALID_ROW]));
  expect(errors).toHaveLength(1);
  expect(rows).toHaveLength(1);
  expect(rows[0].rowIndex).toBe(3);
});
});

describe('review fixes — header drift and corrupted input', () => {
  it('rejects a DUPLICATED required header even when all 14 names are present', () => {
    const header = [...REQUIRED_HEADERS, 'Telefon'];
    const result = parse24BrokerXls(buildXlsBuffer([header]));
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.headerDiff.missing).toEqual([]);
      expect(result.headerDiff.extra).toEqual(['Telefon']);
    }
  });

  it('returns a Romanian unreadable-file reject for a truncated binary instead of throwing', () => {
    const good = buildXlsBuffer([[...REQUIRED_HEADERS]]);
    const truncated = good.slice(0, 100);
    const result = parse24BrokerXls(truncated);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.headerDiff.extra).toEqual(['fisier corupt sau ilizibil']);
    }
  });
});

describe('parseIssueDate — .ods / text date tolerance', () => {
  it('parses DD/MM/YYYY, ISO, and .ods Date cells', () => {
    expect(parseIssueDate('16/07/2025', false)).toEqual({ y: 2025, m: 7, d: 16 });
    expect(parseIssueDate('2025-07-16', false)).toEqual({ y: 2025, m: 7, d: 16 });
    expect(parseIssueDate(new Date(Date.UTC(2025, 6, 16)), false)).toEqual({ y: 2025, m: 7, d: 16 });
  });
  it('returns null for impossible dates so the row falls back instead of crashing the batch', () => {
    expect(parseIssueDate('30/02/2025', false)).toBeNull();
    expect(parseIssueDate('9999-99-99', false)).toBeNull();
    expect(parseIssueDate('gibberish', false)).toBeNull();
  });
});

describe('parse24BrokerXls — HTML-table export (a .xls that is really HTML)', () => {
  // Some 24Broker export buttons emit an HTML <table> saved with a .xls name,
  // preceded by a UTF-8 BOM + stray <meta> and no <html>/<body> wrapper. The
  // binary sniffer misreads it as tab-delimited text; the parser must detect
  // HTML and parse the <table>.
  function htmlExport(dataRows: string[][]): ArrayBuffer {
    const cell = (c: string) => `<td>${c || '&nbsp;'}</td>`;
    // 14 named headers + one trailing header-less column (the "renewed" slot).
    const th = [...REQUIRED_HEADERS, ''].map((h) => `<th>${h || '&nbsp;'}</th>`).join('');
    const trs = dataRows.map((cells) => `<tr>${cells.map(cell).join('')}</tr>`).join('');
    const html =
      '﻿\t\t<meta http-equiv="Content-Type" content="text/html; charset=utf-8" />\n' +
      `<table border="1"><tr>${th}</tr>${trs}</table>`;
    return new TextEncoder().encode(html).buffer as ArrayBuffer;
  }

  // 14 named fields + trailing '' for the header-less renewed column.
  const ACTIVE_ROW: string[] = [
    '18/07/2025', 'RCA', 'Asig 10%', 'RO/31/X', 'AXERIA IARD SA/Bucuresti',
    'AG70VIX', 'WAUZZZ4F85N116585', 'GREATEST DRIVE TEAM SRL', 'IORDAN PETRE',
    '0743 227864', '', 'x@y.com', 'IORDAN PETRE', '23/07/2025-22/07/2026', '',
  ];

  it('parses an HTML export the binary sniffer would misread as text', () => {
    const result = parse24BrokerXls(htmlExport([ACTIVE_ROW]));
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.rows).toHaveLength(1);
      expect(result.errors).toHaveLength(0);
      const r = result.rows[0];
      expect(r.insuredName).toBe('IORDAN PETRE');
      expect(r.serie).toBe('RO/31/X');
      expect(r.plate).toBe('AG70VIX');
      expect(r.end).toEqual({ y: 2026, m: 7, d: 22 });
      expect(r.renewed).toBeFalsy();
    }
  });

  it('detects the "Reinoit de" marker in the trailing header-less column', () => {
    const renewedRow = [...ACTIVE_ROW];
    renewedRow[14] = 'Reinoit de: GREATEST DRIVE TEAM SRL 48669833 - AG02';
    const result = parse24BrokerXls(htmlExport([ACTIVE_ROW, renewedRow]));
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.rows).toHaveLength(2);
      expect(result.rows[0].renewed).toBeFalsy();
      expect(result.rows[1].renewed).toBe(true);
    }
  });

  it('still hard-rejects header drift in an HTML export', () => {
    const bad = REQUIRED_HEADERS.map((h) => (h === 'Telefon' ? 'Telefon mobil' : h));
    const th = [...bad, ''].map((h) => `<th>${h || '&nbsp;'}</th>`).join('');
    const html = `﻿<meta charset="utf-8"/><table><tr>${th}</tr></table>`;
    const result = parse24BrokerXls(new TextEncoder().encode(html).buffer as ArrayBuffer);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.headerDiff.missing).toContain('Telefon');
      expect(result.headerDiff.extra).toContain('Telefon mobil');
    }
  });
});
