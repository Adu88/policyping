import { describe, expect, it } from 'vitest';
import { buildXlsBuffer } from './helpers/build-xls';
import { parse24BrokerXls } from '../src/lib/xls/parse24broker';

const HEADERS: string[] = [
  'Data emiterii','Tip polita','Subtip polita','Serie','SAS/Suc','Nr.Inmatriculare',
  'Serie Sasiu','Agent','Asigurat','Telefon','Telefon fix','Email','Utilizator','Valabilitate',
];

describe('duplicate header probe', () => {
  it('extra duplicate Telefon column appended (15 headers) should hard-reject but does it?', () => {
    const dup = [...HEADERS, 'Telefon'];
    const result = parse24BrokerXls(buildXlsBuffer([dup]));
    expect(result.ok).toBe(false); // EXPECTATION per strict-manifest spec
  });

  it('row data with duplicate header - which column wins?', () => {
    const dup = [...HEADERS, 'Telefon'];
    const row = [
      45854,'RCA','AUTO PF','RO/22/H22/DD/2129360','GRAWE ROMANIA - BUCURESTI','AG15MVO',
      'UU1HSDCC5PJ123456','CRISTINA POPESCU','ILINESCU ION','0700000001',null,null,'ILINESCU ION',
      '01/08/2026-31/07/2027','0799999999',
    ];
    const result = parse24BrokerXls(buildXlsBuffer([dup, row]));
    if (result.ok) {
      expect(result.rows[0]?.phoneRaw).toBe('THIS WILL SHOW ACTUAL VALUE');
    } else {
      expect(result.headerDiff).toBe('unexpectedly rejected');
    }
  });
});
