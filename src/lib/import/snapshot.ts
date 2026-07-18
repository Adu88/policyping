import { eq, and, desc } from 'drizzle-orm';
import type { Db } from '@/db/client';
import { organizations, clients, contactPhones, clientPhones, policies, vehicles, suppressedPhones, importRuns } from '@/db/schema';
import type { ExistingSnapshot, DbPhoneLite } from './types';

function isoToCal(iso: string) {
const [y, m, d] = iso.split('-').map(Number);
return { y, m, d };
}

export async function loadExistingSnapshot(orgId: string, db: Db): Promise<ExistingSnapshot> {
const [org] = await db.select().from(organizations).where(eq(organizations.id, orgId));

const polRows = await db
  .select({
    id: policies.id, serie: policies.serie, insurer: policies.insurer, type: policies.type,
    clientId: policies.clientId, vehicleId: policies.vehicleId,
    vin: vehicles.vin, plate: vehicles.plate,
    expiryDate: policies.expiryDate, status: policies.status,
  })
  .from(policies)
  .leftJoin(vehicles, eq(policies.vehicleId, vehicles.id))
  .where(eq(policies.orgId, orgId));

const clientRows = await db.select().from(clients).where(eq(clients.orgId, orgId));
const phoneRows = await db.select().from(contactPhones).where(eq(contactPhones.orgId, orgId));
const linkRows = await db
  .select({ clientId: clientPhones.clientId, phoneId: clientPhones.phoneId })
  .from(clientPhones)
  .innerJoin(contactPhones, eq(clientPhones.phoneId, contactPhones.id))
  .where(eq(contactPhones.orgId, orgId));
const suppRows = await db.select().from(suppressedPhones).where(eq(suppressedPhones.orgId, orgId));
const [lastRun] = await db
  .select()
  .from(importRuns)
  .where(and(eq(importRuns.orgId, orgId), eq(importRuns.status, 'done')))
  .orderBy(desc(importRuns.createdAt))
  .limit(1);

const linksByPhoneId = new Map<string, string[]>();
for (const l of linkRows) {
  const arr = linksByPhoneId.get(l.phoneId) ?? [];
  arr.push(l.clientId);
  linksByPhoneId.set(l.phoneId, arr);
}
const phoneIdByClient = new Map<string, string[]>();
const phones: DbPhoneLite[] = phoneRows.map(p => {
  const clientIds = linksByPhoneId.get(p.id) ?? [];
  for (const c of clientIds) {
    const arr = phoneIdByClient.get(c) ?? [];
    arr.push(p.e164);
    phoneIdByClient.set(c, arr);
  }
  return { e164: p.e164, status: p.status as 'valid' | 'suspect', optedOut: p.optedOut, clientIds };
});

const counts = (lastRun?.counts ?? null) as { rowCount: number; nullPlatePct: number; nullPhonePct: number } | null;

return {
  policies: polRows.map(p => ({
    id: p.id, serie: p.serie, insurer: p.insurer, type: p.type, clientId: p.clientId,
    vehicleId: p.vehicleId, vin: p.vin ?? null, plate: p.plate ?? null,
    expiry: isoToCal(p.expiryDate), status: p.status,
  })),
  clients: clientRows.map(c => ({ id: c.id, normalizedName: c.normalizedName, phones: phoneIdByClient.get(c.id) ?? [] })),
  phones,
  suppressedPhones: suppRows.map(s => s.e164),
  agentPhone: org?.agentPhone ?? null,
  lastImportStats: counts,
};
}
