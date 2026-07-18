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

if (phone.e164) {
  const known = existing.phones.find(p => p.e164 === phone.e164);
  if (known && known.clientIds.length > 0) {
    let best: { id: string; sim: number } | null = null;
    for (const cid of known.clientIds) {
      const c = existing.clients.find(x => x.id === cid);
      if (!c) continue;
      const sim = nameSimilarity(c.normalizedName, normalized);
      if (!best || sim > best.sim) best = { id: cid, sim };
    }
    if (best && best.sim >= NAME_MATCH_THRESHOLD) return { kind: 'existing', clientId: best.id };
    const names = known.clientIds
      .map(cid => existing.clients.find(x => x.id === cid)?.normalizedName)
      .filter((n): n is string => !!n);
    if (!plan.phoneConflicts.some(c => c.phone === phone.e164)) {
      plan.phoneConflicts.push({ phone: phone.e164, names: [...names, normalized] });
    }
    // fall through to 'new' — fail closed, conflict surfaced
  }
}

// No phone match: only merge into an existing client via a hard link (shared VIN on their policy).
if (r.vin) {
  const linked = existing.policies.find(p => p.vin === r.vin);
  if (linked) {
    const c = existing.clients.find(x => x.id === linked.clientId);
    if (c && nameSimilarity(c.normalizedName, normalized) >= NAME_MATCH_THRESHOLD) {
      return { kind: 'existing', clientId: linked.clientId };
    }
  }
}

return {
  kind: 'new', key: `${normalized}|${phone.e164 ?? 'nophone'}`,
  fullName: r.insuredName.trim(), normalizedName: normalized,
  salutationName: salutationName(r.insuredName, isCompanyName(r.insuredName)),
  isCompany: isCompanyName(r.insuredName), phone,
};
}

function detectRenewals(rows: RawPolicyRow[], existing: ExistingSnapshot, plan: ImportPlan): void {
type Cand = { vehicleKey: string | null; type: string; clientKey: string;
  start: CalDate; end: CalDate; rowIndex: number | null; policyId: string | null };

const rejected = new Set(plan.rejects.map(r => r.rowIndex));
const batch: Cand[] = rows
  .filter(r => !rejected.has(r.rowIndex))
  .map(r => ({
    vehicleKey: r.vin ?? r.plate ?? null, type: r.type,
    clientKey: normalizeText(r.insuredName),
    start: r.start, end: r.end, rowIndex: r.rowIndex, policyId: null,
  }));
const db: Cand[] = existing.policies
  .filter(p => p.status === 'active')
  .map(p => {
    const c = existing.clients.find(x => x.id === p.clientId);
    return { vehicleKey: p.vin ?? p.plate ?? null, type: p.type,
      clientKey: c?.normalizedName ?? p.clientId, start: p.expiry, end: p.expiry,
      rowIndex: null, policyId: p.id };
  });

// Pass 1 — AUTO: same vehicleKey + same type, ordered by expiry; each earlier policy is renewed by the next.
const byVehicle = new Map<string, Cand[]>();
for (const c of [...db, ...batch]) {
  if (!c.vehicleKey) continue;
  const k = `${c.vehicleKey}|${c.type}`;
  (byVehicle.get(k) ?? byVehicle.set(k, []).get(k)!).push(c);
}
for (const [, group] of byVehicle) {
  if (group.length < 2) continue;
  group.sort((a, b) => cmpCalDate(a.end, b.end));
  for (let i = 0; i < group.length - 1; i++) {
    const oldP = group[i], newP = group[i + 1];
    if (newP.rowIndex == null) continue;            // renewal must come from the batch
    if (cmpCalDate(oldP.end, newP.end) >= 0) continue;
    plan.renewalsAuto.push({
      oldPolicyId: oldP.policyId, oldRowIndex: oldP.rowIndex,
      newRowIndex: newP.rowIndex, vehicleKey: oldP.vehicleKey,
      reason: `aceeași ${oldP.type} pe același vehicul, expirare ulterioară`,
    });
  }
}

// Pass 2 — CONFIRM: no vehicle key, same client + type, adjacent validity (gap ≤ 7 days). NEVER auto.
const noVehicle = [...db, ...batch].filter(c => !c.vehicleKey);
const byClientType = new Map<string, Cand[]>();
for (const c of noVehicle) {
  const k = `${c.clientKey}|${c.type}`;
  (byClientType.get(k) ?? byClientType.set(k, []).get(k)!).push(c);
}
for (const [, group] of byClientType) {
  if (group.length < 2) continue;
  group.sort((a, b) => cmpCalDate(a.end, b.end));
  for (let i = 0; i < group.length - 1; i++) {
    const oldP = group[i], newP = group[i + 1];
    if (newP.rowIndex == null) continue;
    const gap = diffDays(oldP.end, newP.start);
    if (gap < -1 || gap > 7) continue;              // overlapping-by-more or far apart → not adjacent
    plan.renewalsConfirm.push({
      oldPolicyId: oldP.policyId, oldRowIndex: oldP.rowIndex,
      newRowIndex: newP.rowIndex, vehicleKey: null,
      reason: `același client și tip (${oldP.type}), valabilitate adiacentă — confirmați reînnoirea`,
    });
  }
}
}
function suggestAndSanity(_r: RawPolicyRow[], _e: ExistingSnapshot, _p: ImportPlan, _t: CalDate, _m: number): void {} // Task C5
