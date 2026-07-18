import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { testDb, seedOrg } from './helpers/db';
import { getLatestDoneImport } from '@/db/repo/imports';
import { importRuns } from '@/db/schema';
import type { Db } from '@/db/types';

describe('getLatestDoneImport', () => {
  let db: Db;
  let end: () => Promise<void>;
  let orgId: string;
  let otherOrgId: string;

  beforeAll(async () => {
    ({ db, end } = testDb());
    orgId = await seedOrg(db, 'Org F3');
    otherOrgId = await seedOrg(db, 'Org F3 other');
    await db.insert(importRuns).values([
      { orgId, filename: 'vechi.xls', status: 'done', counts: {}, rejects: [], report: {}, createdAt: new Date('2026-07-01T10:00:00Z') },
      { orgId, filename: 'nou.xls', status: 'done', counts: {}, rejects: [], report: {}, createdAt: new Date('2026-07-10T10:00:00Z') },
      { orgId, filename: 'in-curs.xls', status: 'running', counts: {}, rejects: [], report: {}, createdAt: new Date('2026-07-15T10:00:00Z') },
      { orgId: otherOrgId, filename: 'alt-org.xls', status: 'done', counts: {}, rejects: [], report: {}, createdAt: new Date('2026-07-16T10:00:00Z') },
    ]);
  });

  afterAll(async () => {
    await end();
  });

  it('returns the newest done run for the org, ignoring running runs', async () => {
    const latest = await getLatestDoneImport(orgId, db);
    expect(latest).not.toBeNull();
    expect(latest?.filename).toBe('nou.xls');
  });

  it('never returns another org\'s runs', async () => {
    const freshOrg = await seedOrg(db, 'Org F3 empty');
    const latest = await getLatestDoneImport(freshOrg, db);
    expect(latest).toBeNull();
    const other = await getLatestDoneImport(otherOrgId, db);
    expect(other?.filename).toBe('alt-org.xls');
  });
});
