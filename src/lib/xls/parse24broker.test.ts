import { describe, expect, it } from 'vitest';
import { buildXlsBuffer } from '../../../tests/helpers/build-xls';
import { parse24BrokerXls, REQUIRED_HEADERS } from './parse24broker';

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
