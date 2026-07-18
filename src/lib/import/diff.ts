import type { CalDate } from '@/lib/dates';
import { cmpCalDate, diffDays, toIsoDate } from '@/lib/dates';
import { normalizeText, normalizePhone, isCompanyName, salutationName, nameSimilarity, NAME_MATCH_THRESHOLD } from '@/lib/normalize';
import type { RawPolicyRow, RowError } from '@/lib/xls/parse24broker';
import type { ExistingSnapshot, ImportPlan, ClientRef, PlannedPolicy, PlannedRenewal } from './types';

const key = (insurer: string, serie: string) => `${insurer}|${serie}`;
const validityKey = (r: RawPolicyRow) => `${normalizeText(r.insuredName)}|${r.type}|${toIsoDate(r.start)}|${toIsoDate(r.end)}`;

export function planImport(
rows: RawPolicyRow[], existing: ExistingSnapshot, today: CalDate, maxOffsetDays: number,
): ImportPlan {
const plan: ImportPlan = {
  newPolicies: [], updates: [], renewalsAuto: [], renewalsConfirm: [],
  expiryCorrections: [], duplicateSuspects: [], rejects: [],
  suppressionSuggestions: [], phoneConflicts: [], possiblyLapsed: [],
  sanity: { blocked: false, reasons: [] }, coverageWarning: null,
};

const byKey = new Map(existing.policies.map(p => [key(p.insurer, p.serie), p]));
const seenValidity = new Map<string, string>(); // validityKey -> first serie in batch

for (const r of rows) {
  const k = key(r.insurer, r.serie);
  const ex = byKey.get(k);

  if (!ex) {
    const vk = validityKey(r);
    const firstSerie = seenValidity.get(vk);
    if (firstSerie) plan.duplicateSuspects.push({ rowIndex: r.rowIndex, existingSerie: firstSerie });
    else seenValidity.set(vk, r.serie);

    plan.newPolicies.push({
      row: r,
      client: resolveClient(r, existing, plan),
      vehicle: r.vin || r.plate ? { vin: r.vin, plate: r.plate } : null,
    });
    continue;
  }

  // Existing (insurer, serie): guard against a different policy reusing the number.
  const sameVehicle = ex.vin != null && r.vin != null && ex.vin === r.vin;
  const exClient = existing.clients.find(c => c.id === ex.clientId);
  const nameSim = exClient ? nameSimilarity(exClient.normalizedName, normalizeText(r.insuredName)) : 0;
  if (!sameVehicle && nameSim < NAME_MATCH_THRESHOLD) {
    plan.rejects.push({ rowIndex: r.rowIndex, reason: `serie-conflict: ${r.insurer}/${r.serie} există pe alt client/vehicul`, raw: { serie: r.serie, insurer: r.insurer } });
    continue;
  }

  if (cmpCalDate(ex.expiry, r.end) !== 0) {
    plan.expiryCorrections.push({ policyId: ex.id, oldExpiry: ex.expiry, newExpiry: r.end, rowIndex: r.rowIndex });
  }
  if (ex.plate == null && r.plate != null) {
    plan.updates.push({ policyId: ex.id, changes: { plate: r.plate }, rowIndex: r.rowIndex });
  }
}

detectRenewals(rows, existing, plan);          // Task C4
suggestAndSanity(rows, existing, plan, today, maxOffsetDays); // Task C5
return plan;
}

// Task C3 replaces this stub with phone-first matching.
function resolveClient(r: RawPolicyRow, existing: ExistingSnapshot, plan: ImportPlan): ClientRef {
const normalized = normalizeText(r.insuredName);
const phone = normalizePhone(r.phoneRaw);
return {
  kind: 'new', key: `${normalized}|${phone.e164 ?? r.rowIndex}`,
  fullName: r.insuredName, normalizedName: normalized,
  salutationName: salutationName(r.insuredName, isCompanyName(r.insuredName)),
  isCompany: isCompanyName(r.insuredName), phone,
};
}
function detectRenewals(_r: RawPolicyRow[], _e: ExistingSnapshot, _p: ImportPlan): void {} // Task C4
function suggestAndSanity(_r: RawPolicyRow[], _e: ExistingSnapshot, _p: ImportPlan, _t: CalDate, _m: number): void {} // Task C5
