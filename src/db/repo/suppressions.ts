import { and, eq } from 'drizzle-orm';
import type { Db } from '../client';
import { suppressedPhones } from '../schema';

export type SuppressionSource = 'manual' | 'suggested-accepted';

export type SuppressedPhoneRow = {
  id: string;
  orgId: string;
  e164: string;
  label: string;
  source: SuppressionSource;
  addedBy: string | null;
  createdAt: Date;
};

export async function addSuppressedPhone(
  orgId: string,
  db: Db,
  input: { e164: string; label: string; source: SuppressionSource; addedBy: string | null },
): Promise<SuppressedPhoneRow> {
  const [row] = await db.insert(suppressedPhones).values({ orgId, ...input }).returning();
  return row;
}

export async function removeSuppressedPhone(
  orgId: string,
  db: Db,
  e164: string,
): Promise<number> {
  const rows = await db
    .delete(suppressedPhones)
    .where(and(eq(suppressedPhones.orgId, orgId), eq(suppressedPhones.e164, e164)))
    .returning({ id: suppressedPhones.id });
  return rows.length;
}

export async function listSuppressedPhones(
  orgId: string,
  db: Db,
): Promise<SuppressedPhoneRow[]> {
  return db.select().from(suppressedPhones).where(eq(suppressedPhones.orgId, orgId));
}

export async function isSuppressed(orgId: string, db: Db, e164: string): Promise<boolean> {
  const [row] = await db
    .select({ id: suppressedPhones.id })
    .from(suppressedPhones)
    .where(and(eq(suppressedPhones.orgId, orgId), eq(suppressedPhones.e164, e164)));
  return row !== undefined;
}

export async function addSuppressedPhoneIdempotent(
orgId: string, db: Db, e164: string, label: string,
source: 'manual' | 'suggested-accepted', addedBy: string | null,
): Promise<void> {
await db.insert(suppressedPhones)
  .values({ orgId, e164, label, source, addedBy })
  .onConflictDoNothing({ target: [suppressedPhones.orgId, suppressedPhones.e164] });
}
