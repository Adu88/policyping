import { and, eq, sql } from 'drizzle-orm';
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

export type SuppressedPhoneWithCount = SuppressedPhoneRow & { affectedClients: number };

export async function listSuppressedPhonesWithCounts(
  orgId: string,
  db: Db,
): Promise<SuppressedPhoneWithCount[]> {
  const rows = await db.execute(sql`
    select sp.id, sp.org_id, sp.e164, sp.label, sp.source, sp.added_by, sp.created_at,
      (select count(distinct l.client_id)::int
         from contact_phones cp join client_phones l on l.phone_id = cp.id
        where cp.org_id = sp.org_id and cp.e164 = sp.e164) as affected
    from suppressed_phones sp where sp.org_id = ${orgId} order by sp.created_at desc`);
  return (rows as unknown as Record<string, unknown>[]).map((r) => ({
    id: r.id as string,
    orgId: r.org_id as string,
    e164: r.e164 as string,
    label: r.label as string,
    source: r.source as 'manual' | 'suggested-accepted',
    addedBy: (r.added_by as string) ?? null,
    createdAt: r.created_at as Date,
    affectedClients: r.affected as number,
  }));
}

export async function removeSuppressedPhoneById(orgId: string, db: Db, id: string): Promise<number> {
  const rows = await db
    .delete(suppressedPhones)
    .where(and(eq(suppressedPhones.orgId, orgId), eq(suppressedPhones.id, id)))
    .returning({ id: suppressedPhones.id });
  return rows.length;
}
