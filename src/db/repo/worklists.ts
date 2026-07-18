// src/db/repo/worklists.ts
import { and, desc, eq } from 'drizzle-orm';
import { worklistItems } from '@/db/schema';
import type { Db } from '@/db/client';

export type WorklistItem = { id: string; kind: string; payload: Record<string, unknown>; createdAt: Date };

export async function listWorklistItems(orgId: string, db: Db, kind?: string): Promise<WorklistItem[]> {
const cond = kind
  ? and(eq(worklistItems.orgId, orgId), eq(worklistItems.status, 'open'), eq(worklistItems.kind, kind))
  : and(eq(worklistItems.orgId, orgId), eq(worklistItems.status, 'open'));
const rows = await db.select().from(worklistItems).where(cond).orderBy(desc(worklistItems.createdAt));
return rows.map(r => ({ id: r.id, kind: r.kind, payload: r.payload as Record<string, unknown>, createdAt: r.createdAt }));
}

export async function resolveWorklistItem(orgId: string, db: Db, id: string, resolution: 'accepted' | 'dismissed'): Promise<void> {
await db.update(worklistItems).set({ status: resolution, resolvedAt: new Date() })
  .where(and(eq(worklistItems.orgId, orgId), eq(worklistItems.id, id)));
}
