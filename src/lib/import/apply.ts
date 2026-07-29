import { and, eq, inArray, sql } from 'drizzle-orm';
import type { Db } from '@/db/client';
import { clients, contactPhones, clientPhones, vehicles, policies, reminders, worklistItems } from '@/db/schema';
import type { CalDate } from '@/lib/dates';
import { toIsoDate } from '@/lib/dates';
import { computeReminders } from '@/lib/reminders/schedule';
import type { ImportPlan, ClientRef } from './types';

export class ImportBlockedError extends Error {
constructor(public reasons: string[]) { super(`import blocat: ${reasons.join('; ')}`); }
}

export type ApplyResult = {
created: number; updated: number; renewed: number;
remindersCreated: number; remindersCancelled: number; worklistOpened: number;
};

export async function applyImportPlan(
orgId: string, db: Db, plan: ImportPlan, importRunId: string, offsets: number[], today: CalDate,
): Promise<ApplyResult> {
if (plan.sanity.blocked) throw new ImportBlockedError(plan.sanity.reasons);

return db.transaction(async (tx) => {
  const res: ApplyResult = { created: 0, updated: 0, renewed: 0, remindersCreated: 0, remindersCancelled: 0, worklistOpened: 0 };

  // 1. New clients (dedup by ClientRef.key) + phones + links.
  const newRefs = new Map<string, Extract<ClientRef, { kind: 'new' }>>();
  for (const p of plan.newPolicies) if (p.client.kind === 'new') newRefs.set(p.client.key, p.client);
  const clientIdByKey = new Map<string, string>();
  for (const ref of newRefs.values()) {
    const [c] = await tx.insert(clients).values({
      orgId, fullName: ref.fullName, normalizedName: ref.normalizedName,
      salutationName: ref.salutationName, isCompany: ref.isCompany,
    }).returning({ id: clients.id });
    clientIdByKey.set(ref.key, c.id);
    if (ref.phone.e164) {
      const conflicted = plan.phoneConflicts.some(pc => pc.phone === ref.phone.e164);
      const status = conflicted ? 'suspect' : ref.phone.status === 'valid' ? 'valid' : 'suspect';
      const [ph] = await tx.insert(contactPhones)
        .values({ orgId, e164: ref.phone.e164, status, optedOut: false, rawValue: ref.phone.raw })
        .onConflictDoUpdate({
          target: [contactPhones.orgId, contactPhones.e164],
          set: conflicted ? { status: 'suspect' } : { rawValue: ref.phone.raw },
        })
        .returning({ id: contactPhones.id });
      await tx.insert(clientPhones).values({ clientId: c.id, phoneId: ph.id }).onConflictDoNothing();
    }
  }

  // 2. Vehicles + policies + reminders for new policies.
  const policyIdByRowIndex = new Map<number, string>();
  for (const p of plan.newPolicies) {
    let vehicleId: string | null = null;
    if (p.vehicle) {
      const existingVeh = p.vehicle.vin
        ? await tx.select().from(vehicles).where(and(eq(vehicles.orgId, orgId), eq(vehicles.vin, p.vehicle.vin)))
        : await tx.select().from(vehicles).where(and(eq(vehicles.orgId, orgId), eq(vehicles.plate, p.vehicle.plate!)));
      if (existingVeh.length > 0) {
        vehicleId = existingVeh[0].id;
        if (p.vehicle.plate && !existingVeh[0].plate) {
          await tx.update(vehicles).set({ plate: p.vehicle.plate }).where(eq(vehicles.id, vehicleId));
        }
      } else {
        const [v] = await tx.insert(vehicles).values({ orgId, vin: p.vehicle.vin, plate: p.vehicle.plate }).returning({ id: vehicles.id });
        vehicleId = v.id;
      }
    }
    const clientId = p.client.kind === 'existing' ? p.client.clientId : clientIdByKey.get(p.client.key)!;
    const [pol] = await tx.insert(policies).values({
      orgId, clientId, vehicleId, serie: p.row.serie, insurer: p.row.insurer,
      type: p.row.type, subtype: p.row.subtype, issueDate: toIsoDate(p.row.issueDate),
      startDate: toIsoDate(p.row.start), expiryDate: toIsoDate(p.row.end),
      status: p.row.renewed ? 'renewed' : 'active',
      renewalOutcome: p.row.renewed ? 'renewed' : null,
      outcomeRecordedAt: p.row.renewed ? sql`now()` : null,
      sourceImportId: importRunId,
    }).returning({ id: policies.id });
    policyIdByRowIndex.set(p.row.rowIndex, pol.id);

    // Already renewed at the broker ("Reinoit de: …"): keep the policy for the
    // record but NEVER schedule reminders — don't message a client who renewed.
    if (p.row.renewed) {
      res.renewed++;
      continue;
    }
    res.created++;

    const drafts = computeReminders(p.row.end, offsets, today);
    if (drafts.length > 0) {
      await tx.insert(reminders).values(drafts.map(d => ({
        orgId, policyId: pol.id, scheduledFor: toIsoDate(d.scheduledFor),
        offsetDays: d.offsetDays, expirySnapshot: toIsoDate(d.expirySnapshot), status: 'pending' as const,
      })));
      res.remindersCreated += drafts.length;
    }
  }

  // 3. Field updates (plate arrives later for a previously plate-less vehicle).
    for (const u of plan.updates) {
      if (u.changes.plate) {
        const [pol] = await tx
          .select({ vehicleId: policies.vehicleId })
          .from(policies)
          .where(and(eq(policies.orgId, orgId), eq(policies.id, u.policyId)));
        if (pol?.vehicleId) {
          await tx
            .update(vehicles)
            .set({ plate: u.changes.plate })
            .where(and(eq(vehicles.orgId, orgId), eq(vehicles.id, pol.vehicleId)));
        }
      }
      res.updated++;
    }

  // 4. Expiry corrections: cancel pending, regenerate from new expiry.
  for (const c of plan.expiryCorrections) {
    await tx.update(policies).set({ expiryDate: toIsoDate(c.newExpiry) })
      .where(and(eq(policies.orgId, orgId), eq(policies.id, c.policyId)));
    const cancelled = await tx.update(reminders).set({ status: 'cancelled' })
      .where(and(eq(reminders.orgId, orgId), eq(reminders.policyId, c.policyId), eq(reminders.status, 'pending')))
      .returning({ id: reminders.id });
    res.remindersCancelled += cancelled.length;
    const drafts = computeReminders(c.newExpiry, offsets, today);
    if (drafts.length > 0) {
      await tx.insert(reminders).values(drafts.map(d => ({
        orgId, policyId: c.policyId, scheduledFor: toIsoDate(d.scheduledFor),
        offsetDays: d.offsetDays, expirySnapshot: toIsoDate(d.expirySnapshot), status: 'pending' as const,
      })));
      res.remindersCreated += drafts.length;
    }
  }

  // 5. Auto renewals: resolve old policy (DB id or batch rowIndex), mark renewed, cancel pending reminders.
  for (const r of plan.renewalsAuto) {
    const oldId = r.oldPolicyId ?? (r.oldRowIndex != null ? policyIdByRowIndex.get(r.oldRowIndex) : undefined);
    if (!oldId) continue;
    await tx.update(policies).set({ status: 'renewed', renewalOutcome: 'renewed', outcomeRecordedAt: sql`now()` }).where(and(eq(policies.orgId, orgId), eq(policies.id, oldId)));
    const cancelled = await tx.update(reminders).set({ status: 'cancelled' })
      .where(and(eq(reminders.orgId, orgId), eq(reminders.policyId, oldId), eq(reminders.status, 'pending')))
      .returning({ id: reminders.id });
    res.remindersCancelled += cancelled.length;
    res.renewed++;
  }

  // 6. Worklist items.
  const items: { kind: string; payload: unknown }[] = [
    ...plan.renewalsConfirm.map(x => ({ kind: 'renewal_confirm', payload: x })),
    ...plan.phoneConflicts.map(x => ({ kind: 'phone_conflict', payload: x })),
    ...plan.suppressionSuggestions.map(x => ({ kind: 'suppression_suggestion', payload: x })),
    ...plan.duplicateSuspects.map(x => ({ kind: 'duplicate_suspect', payload: x })),
    ...plan.possiblyLapsed.map(x => ({ kind: 'possibly_lapsed', payload: x })),
  ];
  for (const it of items) {
    // one open item per (kind, payload) — avoid re-opening on every weekly upload
    const dup = await tx.select({ id: worklistItems.id }).from(worklistItems)
      .where(and(eq(worklistItems.orgId, orgId), eq(worklistItems.kind, it.kind), eq(worklistItems.status, 'open'),
        sql`${worklistItems.payload} = ${JSON.stringify(it.payload)}::jsonb`));
    if (dup.length > 0) continue;
    await tx.insert(worklistItems).values({ orgId, kind: it.kind, payload: it.payload, status: 'open' });
    res.worklistOpened++;
  }

  return res;
});
}
