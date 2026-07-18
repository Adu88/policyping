import { describe, it, expect, beforeEach } from 'vitest';
import { randomUUID } from 'node:crypto';
import { getServiceDb } from '@/db/client';
import { runImport } from '@/lib/import/run';
import { seedOrg } from './helpers/db';
import { buildXlsBuffer } from './helpers/xls';   // helper defined in this task, reused by G4

const UPLOADER = randomUUID();

describe('runImport', () => {
const db = getServiceDb();
let orgId: string;
beforeEach(async () => { orgId = await seedOrg(db, { agentPhone: '+40745000001' }); });

const goodRows = [{
  'Data emiterii': new Date(Date.UTC(2026, 6, 1)), 'Tip polita': 'RCA',
  'Subtip polita': 'Asigurari de raspundere civila', 'Serie': 'RO/1/TEST1',
  'SAS/Suc': 'GROUPAMA/BUC', 'Nr.Inmatriculare': 'AG01AAA', 'Serie Sasiu': 'VIN000000000000001',
  'Agent': 'AGENTIA X', 'Asigurat': 'POPESCU ION', 'Telefon': '0744 111222',
  'Telefon fix': '', 'Email': '', 'Utilizator': 'POPESCU ION', 'Valabilitate': '01/08/2026-31/07/2027',
}];

it('happy path: parses, applies, records done + Romanian report', async () => {
  const buf = buildXlsBuffer(goodRows);
  const out = await runImport(orgId, db, {
    storagePath: 'imports/x.xls', filename: 'x.xls', uploadedBy: UPLOADER,
    fetchFile: async () => buf,
  });
  expect(out.status).toBe('done');
  expect(out.report.noi).toBe(1);
  expect(out.report.respinse).toBe(0);
});

it('bad header → failed run with antet neconform reject', async () => {
  const buf = buildXlsBuffer([{ ...goodRows[0], WRONG: 1 } as any], { renameHeader: ['Serie', 'Seria'] });
  const out = await runImport(orgId, db, {
    storagePath: 'imports/y.xls', filename: 'y.xls', uploadedBy: UPLOADER,
    fetchFile: async () => buf,
  });
  expect(out.status).toBe('failed');
  expect(JSON.stringify(out.report)).toMatch(/antet neconform/);
});

it('concurrent second import while one is running → throws "un import rulează deja"', async () => {
  const buf = buildXlsBuffer(goodRows);
  const slow = runImport(orgId, db, {
    storagePath: 'imports/a.xls', filename: 'a.xls', uploadedBy: UPLOADER,
    fetchFile: () => new Promise(res => setTimeout(() => res(buf), 300)),
  });
  await new Promise(r => setTimeout(r, 50));
  await expect(runImport(orgId, db, {
    storagePath: 'imports/b.xls', filename: 'b.xls', uploadedBy: UPLOADER,
    fetchFile: async () => buf,
  })).rejects.toThrow(/rulează deja/);
  await slow;
});
});
