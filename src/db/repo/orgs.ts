import { eq } from 'drizzle-orm';
import type { Db } from '../client';
import { messageTemplates, organizations, suppressedPhones, type OrgSettings } from '../schema';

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

export type OrgForSend = {
id: string; agentDisplayName: string; agentPhone: string | null;
settings: { offsets: number[]; sendWindow: { startHour: number; endHour: number } };
templates: { auto: string; nonAuto: string };
};
export async function listOrgs(db: Db): Promise<OrgForSend[]> {
const orgRows = await db.select().from(organizations);
const tplRows = await db.select().from(messageTemplates);
return orgRows.map(o => {
  const auto = tplRows.find(t => t.orgId === o.id && t.variant === 'auto')?.body ?? '';
  const nonAuto = tplRows.find(t => t.orgId === o.id && t.variant === 'non_auto')?.body ?? '';
  const s = (o.settings ?? {}) as Partial<OrgForSend['settings']>;
  return {
    id: o.id, agentDisplayName: o.agentDisplayName, agentPhone: o.agentPhone,
    settings: { offsets: s.offsets ?? [7, 1], sendWindow: s.sendWindow ?? { startHour: 9, endHour: 20 } },
    templates: { auto, nonAuto },
  };
});
}
export async function getSuppressedSet(orgId: string, db: Db): Promise<Set<string>> {
const rows = await db.select({ e164: suppressedPhones.e164 }).from(suppressedPhones).where(eq(suppressedPhones.orgId, orgId));
return new Set(rows.map(r => r.e164));
}

export async function updateOrgProfile(
  orgId: string,
  db: Db,
  profile: { agentDisplayName: string; agentPhone: string | null },
): Promise<number> {
  const rows = await db
    .update(organizations)
    .set({ agentDisplayName: profile.agentDisplayName, agentPhone: profile.agentPhone })
    .where(eq(organizations.id, orgId))
    .returning({ id: organizations.id });
  return rows.length;
}
