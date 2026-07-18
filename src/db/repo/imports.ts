import { and, desc, eq } from 'drizzle-orm';
import type { Db } from '../client';
import { importRuns } from '../schema';

export type ImportRunStatus = 'running' | 'done' | 'failed';

export type ImportRunRow = {
  id: string;
  orgId: string;
  filename: string;
  uploadedBy: string | null;
  status: ImportRunStatus;
  counts: unknown;
  rejects: unknown;
  report: unknown;
  createdAt: Date;
};

// Throws the partial-unique violation when a run is already 'running' for
// this org — that IS the concurrent-upload lock (spec §7.7).
export async function startImportRun(
  orgId: string,
  db: Db,
  input: { filename: string; uploadedBy: string | null },
): Promise<ImportRunRow> {
  const [row] = await db
    .insert(importRuns)
    .values({ orgId, filename: input.filename, uploadedBy: input.uploadedBy, status: 'running' })
    .returning();
  return row;
}

export async function finishImportRun(
  orgId: string,
  db: Db,
  importRunId: string,
  patch: { status: 'done' | 'failed'; counts: unknown; rejects: unknown; report: unknown },
): Promise<number> {
  const rows = await db
    .update(importRuns)
    .set(patch)
    .where(and(eq(importRuns.orgId, orgId), eq(importRuns.id, importRunId)))
    .returning({ id: importRuns.id });
  return rows.length;
}

export async function getLatestImportRun(orgId: string, db: Db): Promise<ImportRunRow | null> {
  const [row] = await db
    .select()
    .from(importRuns)
    .where(eq(importRuns.orgId, orgId))
    .orderBy(desc(importRuns.createdAt))
    .limit(1);
  return row ?? null;
}

export async function listImportRuns(orgId: string, db: Db): Promise<ImportRunRow[]> {
  return db
    .select()
    .from(importRuns)
    .where(eq(importRuns.orgId, orgId))
    .orderBy(desc(importRuns.createdAt));
}

export type LatestImport = {
  id: string;
  filename: string;
  createdAt: Date;
  counts: unknown;
  report: unknown;
};

export async function getLatestDoneImport(orgId: string, db: Db): Promise<LatestImport | null> {
  const rows = await db
    .select({
      id: importRuns.id,
      filename: importRuns.filename,
      createdAt: importRuns.createdAt,
      counts: importRuns.counts,
      report: importRuns.report,
    })
    .from(importRuns)
    .where(and(eq(importRuns.orgId, orgId), eq(importRuns.status, 'done')))
    .orderBy(desc(importRuns.createdAt))
    .limit(1);
  return rows.length === 0 ? null : rows[0];
}

export async function getImportRun(orgId: string, db: Db, id: string): Promise<ImportRunRow | null> {
  const [r] = await db.select().from(importRuns).where(and(eq(importRuns.orgId, orgId), eq(importRuns.id, id)));
  return r ?? null;
}
