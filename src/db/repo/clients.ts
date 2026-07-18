import { and, desc, eq } from 'drizzle-orm';
import type { Db } from '../client';
import { clientPhones, clients, contactPhones, policies, reminders, vehicles } from '../schema';

export type PhoneStatus = 'valid' | 'suspect';

export type ClientRow = {
  id: string;
  orgId: string;
  fullName: string;
  normalizedName: string;
  salutationName: string | null;
  isCompany: boolean;
  createdAt: Date;
  updatedAt: Date;
};

export type PhoneRow = {
  id: string;
  orgId: string;
  e164: string;
  status: PhoneStatus;
  optedOut: boolean;
  rawValue: string | null;
};

export async function createClient(
  orgId: string,
  db: Db,
  input: {
    fullName: string;
    normalizedName: string;
    salutationName: string | null;
    isCompany: boolean;
  },
): Promise<ClientRow> {
  const [row] = await db.insert(clients).values({ orgId, ...input }).returning();
  return row;
}

export async function getClientById(
  orgId: string,
  db: Db,
  clientId: string,
): Promise<ClientRow | null> {
  const [row] = await db
    .select()
    .from(clients)
    .where(and(eq(clients.orgId, orgId), eq(clients.id, clientId)));
  return row ?? null;
}

export async function listClients(orgId: string, db: Db): Promise<ClientRow[]> {
  return db.select().from(clients).where(eq(clients.orgId, orgId));
}

// Insert-or-return-existing on (org_id, e164). Never mutates an existing row:
// status transitions are import-pipeline decisions (slice C), not identity ones.
export async function upsertPhone(
  orgId: string,
  db: Db,
  input: { e164: string; status: PhoneStatus; rawValue: string | null },
): Promise<PhoneRow> {
  const inserted = await db
    .insert(contactPhones)
    .values({ orgId, ...input })
    .onConflictDoNothing({ target: [contactPhones.orgId, contactPhones.e164] })
    .returning();
  if (inserted.length === 1) return inserted[0];
  const [existing] = await db
    .select()
    .from(contactPhones)
    .where(and(eq(contactPhones.orgId, orgId), eq(contactPhones.e164, input.e164)));
  return existing;
}

export async function linkClientPhone(
  orgId: string,
  db: Db,
  clientId: string,
  phoneId: string,
): Promise<void> {
  const client = await getClientById(orgId, db, clientId);
  const [phone] = await db
    .select({ id: contactPhones.id })
    .from(contactPhones)
    .where(and(eq(contactPhones.orgId, orgId), eq(contactPhones.id, phoneId)));
  if (client === null || phone === undefined) {
    throw new Error(`linkClientPhone: client or phone not found in org ${orgId}`);
  }
  await db.insert(clientPhones).values({ clientId, phoneId }).onConflictDoNothing();
}

export async function listPhonesForClient(
  orgId: string,
  db: Db,
  clientId: string,
): Promise<PhoneRow[]> {
  return db
    .select({
      id: contactPhones.id,
      orgId: contactPhones.orgId,
      e164: contactPhones.e164,
      status: contactPhones.status,
      optedOut: contactPhones.optedOut,
      rawValue: contactPhones.rawValue,
    })
    .from(clientPhones)
    .innerJoin(contactPhones, eq(clientPhones.phoneId, contactPhones.id))
    .where(and(eq(clientPhones.clientId, clientId), eq(contactPhones.orgId, orgId)));
}

export async function setPhoneOptOut(
  orgId: string,
  db: Db,
  phoneId: string,
  optedOut: boolean,
): Promise<number> {
  const rows = await db
    .update(contactPhones)
    .set({ optedOut })
    .where(and(eq(contactPhones.orgId, orgId), eq(contactPhones.id, phoneId)))
    .returning({ id: contactPhones.id });
  return rows.length;
}

export async function setPhoneStatus(
  orgId: string,
  db: Db,
  e164: string,
  status: PhoneStatus,
): Promise<number> {
  const rows = await db
    .update(contactPhones)
    .set({ status })
    .where(and(eq(contactPhones.orgId, orgId), eq(contactPhones.e164, e164)))
    .returning({ id: contactPhones.id });
  return rows.length;
}

export type ClientDetail = {
id: string; fullName: string; isCompany: boolean;
phones: { id: string; e164: string; status: string; optedOut: boolean }[];
policies: { id: string; serie: string; insurer: string; type: string; plate: string | null; expiryIso: string; status: string }[];
messages: { sentAt: Date | null; status: string; label: string }[];
};

export async function getClientDetail(orgId: string, db: Db, clientId: string): Promise<ClientDetail | null> {
const [c] = await db.select().from(clients).where(and(eq(clients.orgId, orgId), eq(clients.id, clientId)));
if (!c) return null;
const phones = await db
  .select({ id: contactPhones.id, e164: contactPhones.e164, status: contactPhones.status, optedOut: contactPhones.optedOut })
  .from(clientPhones)
  .innerJoin(contactPhones, eq(clientPhones.phoneId, contactPhones.id))
  .where(and(eq(clientPhones.clientId, clientId), eq(contactPhones.orgId, orgId)));
const pols = await db
  .select({ id: policies.id, serie: policies.serie, insurer: policies.insurer, type: policies.type,
    plate: vehicles.plate, expiryDate: policies.expiryDate, status: policies.status })
  .from(policies)
  .leftJoin(vehicles, eq(policies.vehicleId, vehicles.id))
  .where(and(eq(policies.orgId, orgId), eq(policies.clientId, clientId)));
const msgs = await db
  .select({ sentAt: reminders.sentAt, status: reminders.status, serie: policies.serie })
  .from(reminders)
  .innerJoin(policies, eq(reminders.policyId, policies.id))
  .where(and(eq(reminders.orgId, orgId), eq(policies.clientId, clientId)))
  .orderBy(desc(reminders.sentAt));
return {
  id: c.id, fullName: c.fullName, isCompany: c.isCompany,
  phones,
  policies: pols.map(p => ({ id: p.id, serie: p.serie, insurer: p.insurer, type: p.type, plate: p.plate ?? null, expiryIso: p.expiryDate, status: p.status })),
  messages: msgs.map(m => ({ sentAt: m.sentAt, status: m.status, label: m.serie })),
}
;
}
