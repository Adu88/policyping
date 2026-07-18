// Seed helpers for integration suites (slices C/D/F). Fresh org per test =
// isolation without truncation races.
import { randomUUID } from 'node:crypto';
import postgres from 'postgres';
import { drizzle } from 'drizzle-orm/postgres-js';
import * as schema from '@/db/schema';
import { and, eq } from 'drizzle-orm';
import type { Db } from '@/db/client';
import {
  clientPhones,
  clients,
  contactPhones,
  importRuns,
  organizations,
  policies,
  reminders,
  suppressedPhones,
  vehicles,
  worklistItems,
} from '@/db/schema';

const SETTINGS = { offsets: [7, 1], sendWindow: { startHour: 9, endHour: 20 } };

export function testDb(): { db: Db; end: () => Promise<void> } {
  const url = process.env.TEST_DATABASE_URL;
  if (!url) throw new Error('TEST_DATABASE_URL is not set (run `supabase start` first)');
  const client = postgres(url, { max: 1, prepare: false });
  return { db: drizzle(client, { schema }), end: () => client.end() };
}

export async function seedOrg(db: Db, over: { agentPhone?: string | null; name?: string } | string = {}): Promise<string> {
  if (typeof over === 'string') over = { name: over };
  const [org] = await db
    .insert(organizations)
    .values({
      name: over.name ?? `Test Org ${randomUUID().slice(0, 8)}`,
      agentDisplayName: 'Agent Test',
      agentPhone: over.agentPhone ?? null,
      settings: SETTINGS,
    })
    .returning({ id: organizations.id });
  return org.id;
}

export async function seedClientWithPhone(
  db: Db,
  orgId: string,
  over: { fullName: string; phone?: string | null },
): Promise<string> {
  const [c] = await db
    .insert(clients)
    .values({
      orgId,
      fullName: over.fullName,
      normalizedName: over.fullName.toUpperCase(),
      salutationName: null,
      isCompany: false,
    })
    .returning({ id: clients.id });
  if (over.phone) {
    const [p] = await db
      .insert(contactPhones)
      .values({ orgId, e164: over.phone, status: 'valid', optedOut: false })
      .onConflictDoNothing({ target: [contactPhones.orgId, contactPhones.e164] })
      .returning({ id: contactPhones.id });
    const phoneId =
      p?.id ??
      (
        await db
          .select({ id: contactPhones.id })
          .from(contactPhones)
          .where(and(eq(contactPhones.orgId, orgId), eq(contactPhones.e164, over.phone)))
      )[0].id;
    await db.insert(clientPhones).values({ clientId: c.id, phoneId }).onConflictDoNothing();
  }
  return c.id;
}

export async function seedPolicy(
  db: Db,
  orgId: string,
  over: {
    clientId: string;
    serie: string;
    insurer: string;
    type: string;
    expiry: string;
    vin?: string | null;
    plate?: string | null;
    status?: 'active' | 'renewed' | 'expired' | 'cancelled' | 'sold' | 'muted';
  },
): Promise<string> {
  let vehicleId: string | null = null;
  if (over.vin || over.plate) {
    const [v] = await db
      .insert(vehicles)
      .values({ orgId, vin: over.vin ?? null, plate: over.plate ?? null })
      .returning({ id: vehicles.id });
    vehicleId = v.id;
  }
  const [pol] = await db
    .insert(policies)
    .values({
      orgId,
      clientId: over.clientId,
      vehicleId,
      serie: over.serie,
      insurer: over.insurer,
      type: over.type,
      subtype: null,
      issueDate: '2026-06-01',
      startDate: '2026-06-05',
      expiryDate: over.expiry,
      status: over.status ?? 'active',
    })
    .returning({ id: policies.id });
  return pol.id;
}

export async function seedSuppressedPhone(
  db: Db,
  orgId: string,
  over: { e164: string; label: string },
): Promise<void> {
  await db
    .insert(suppressedPhones)
    .values({ orgId, e164: over.e164, label: over.label, source: 'manual', addedBy: null });
}

export async function seedImportRun(
  db: Db,
  orgId: string,
  over: { status: 'running' | 'done' | 'failed'; counts?: unknown; filename?: string },
): Promise<string> {
  const [run] = await db
    .insert(importRuns)
    .values({ orgId, filename: over.filename ?? 'seed.xls', uploadedBy: null, status: over.status, counts: over.counts ?? null })
    .returning({ id: importRuns.id });
  return run.id;
}

export async function seedReminder(
  db: Db,
  orgId: string,
  over: {
    policyId: string;
    scheduledFor: string;
    offsetDays: number;
    expirySnapshot: string;
    status: 'pending' | 'claimed' | 'sent' | 'delivered' | 'failed' | 'failed_expired' | 'skipped' | 'cancelled';
    claimedAt?: Date;
    sentAt?: Date;
    skipReason?: string;
  },
): Promise<string> {
  const [r] = await db
    .insert(reminders)
    .values({
      orgId,
      policyId: over.policyId,
      scheduledFor: over.scheduledFor,
      offsetDays: over.offsetDays,
      expirySnapshot: over.expirySnapshot,
      status: over.status,
      claimedAt: over.claimedAt ?? null,
      sentAt: over.sentAt ?? null,
      skipReason: over.skipReason ?? null,
    })
    .returning({ id: reminders.id });
  return r.id;
}

export async function seedWorklistItem(
  db: Db,
  orgId: string,
  over: { kind: string; payload: unknown },
): Promise<string> {
  const [w] = await db
    .insert(worklistItems)
    .values({ orgId, kind: over.kind, payload: over.payload, status: 'open' })
    .returning({ id: worklistItems.id });
  return w.id;
}
