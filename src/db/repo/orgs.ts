import { eq } from 'drizzle-orm';
import type { Db } from '../client';
import { organizations, type OrgSettings } from '../schema';

export type OrgRow = {
  id: string;
  name: string;
  agentDisplayName: string;
  agentPhone: string | null;
  settings: OrgSettings;
  createdAt: Date;
};

// Exception to orgId-first: the org does not exist yet at creation time.
export async function createOrg(
  db: Db,
  input: {
    name: string;
    agentDisplayName: string;
    agentPhone: string | null;
    settings: OrgSettings;
  },
): Promise<OrgRow> {
  const [row] = await db.insert(organizations).values(input).returning();
  return row;
}

export async function getOrg(orgId: string, db: Db): Promise<OrgRow | null> {
  const [row] = await db.select().from(organizations).where(eq(organizations.id, orgId));
  return row ?? null;
}

export async function updateOrgSettings(
  orgId: string,
  db: Db,
  settings: OrgSettings,
): Promise<void> {
  await db.update(organizations).set({ settings }).where(eq(organizations.id, orgId));
}

// Exception to orgId-first: the cron iterator (spec §12 — cron iterates orgs
// explicitly). Returns ids only; every downstream call re-scopes by orgId.
export async function listOrgIds(db: Db): Promise<string[]> {
  const rows = await db.select({ id: organizations.id }).from(organizations);
  return rows.map((r) => r.id);
}
