// tests/integration/imports-repo.test.ts
import { describe, it, expect, beforeEach } from 'vitest';
import { getServiceDb } from '@/db/client';
import { listImportRuns, getImportRun } from '@/db/repo/imports';
import { seedOrg, seedImportRun } from './helpers/db';

describe('imports repo', () => {
const db = getServiceDb();
let orgA: string, orgB: string;
beforeEach(async () => {
  orgA = await seedOrg(db, {});
  orgB = await seedOrg(db, {});
});

it('lists newest-first, org-scoped only', async () => {
  await seedImportRun(db, orgA, { status: 'done', filename: 'a1.xls' });
  await seedImportRun(db, orgA, { status: 'failed', filename: 'a2.xls' });
  await seedImportRun(db, orgB, { status: 'done', filename: 'b1.xls' });
  const rows = await listImportRuns(orgA, db);
  expect(rows.map(r => r.filename)).toEqual(['a2.xls', 'a1.xls']);
  expect(rows.map(r => r.filename)).not.toContain('b1.xls');
});

it('getImportRun refuses cross-org ids', async () => {
  const idB = await seedImportRun(db, orgB, { status: 'done', filename: 'b2.xls' });
  expect(await getImportRun(orgA, db, idB)).toBeNull();
  expect((await getImportRun(orgB, db, idB))?.filename).toBe('b2.xls');
});
});
