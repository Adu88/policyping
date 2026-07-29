import { and, eq, sql, type SQL } from 'drizzle-orm';
import type { Db } from '../client';
import { addDays, todayInBucharest, toIsoDate, type CalDate } from '../../lib/dates';
import { normalizeText } from '../../lib/normalize';
import { policies, reminders, vehicles } from '../schema';

export type PolicyStatus = 'active' | 'renewed' | 'expired' | 'cancelled' | 'sold' | 'muted';

const HAS_FAILED_REMINDER = sql`EXISTS (SELECT 1 FROM reminders rf WHERE rf.org_id = p.org_id AND rf.policy_id = p.id AND rf.status IN ('failed', 'failed_expired'))`;

// A policy the system cannot reach: no valid phone at all, or a message that
// failed to send. Assumes the best-phone lateral is aliased `ph`.
const IS_PROBLEM = sql`(ph.e164 IS NULL OR ${HAS_FAILED_REMINDER})`;

export type VehicleRow = {
  id: string;
  orgId: string;
  vin: string | null;
  plate: string | null;
};

export type PolicyRow = {
  id: string;
  orgId: string;
  clientId: string;
  vehicleId: string | null;
  serie: string;
  insurer: string;
  type: string;
  subtype: string | null;
  issueDate: string;
  startDate: string;
  expiryDate: string;
  status: PolicyStatus;
  sourceImportId: string | null;
};

export async function createVehicle(
  orgId: string,
  db: Db,
  input: { vin: string | null; plate: string | null },
): Promise<VehicleRow> {
  const [row] = await db
    .insert(vehicles)
    .values({ orgId, vin: input.vin, plate: input.plate })
    .returning();
  return row;
}

export async function getVehicleByVin(
  orgId: string,
  db: Db,
  vin: string,
): Promise<VehicleRow | null> {
  const [row] = await db
    .select()
    .from(vehicles)
    .where(and(eq(vehicles.orgId, orgId), eq(vehicles.vin, vin)));
  return row ?? null;
}

export async function updateVehiclePlate(
  orgId: string,
  db: Db,
  vehicleId: string,
  plate: string,
): Promise<number> {
  const rows = await db
    .update(vehicles)
    .set({ plate })
    .where(and(eq(vehicles.orgId, orgId), eq(vehicles.id, vehicleId)))
    .returning({ id: vehicles.id });
  return rows.length;
}

export async function createPolicy(
  orgId: string,
  db: Db,
  input: {
    clientId: string;
    vehicleId: string | null;
    serie: string;
    insurer: string;
    type: string;
    subtype: string | null;
    issueDate: string;
    startDate: string;
    expiryDate: string;
    sourceImportId: string | null;
  },
): Promise<PolicyRow> {
  const [row] = await db.insert(policies).values({ orgId, ...input }).returning();
  return row;
}

export async function getPolicyBySerie(
  orgId: string,
  db: Db,
  insurer: string,
  serie: string,
): Promise<PolicyRow | null> {
  const [row] = await db
    .select()
    .from(policies)
    .where(
      and(eq(policies.orgId, orgId), eq(policies.insurer, insurer), eq(policies.serie, serie)),
    );
  return row ?? null;
}

export async function listPoliciesByStatus(
  orgId: string,
  db: Db,
  status: PolicyStatus,
): Promise<PolicyRow[]> {
  return db
    .select()
    .from(policies)
    .where(and(eq(policies.orgId, orgId), eq(policies.status, status)));
}

export async function updatePolicyStatus(
  orgId: string,
  db: Db,
  policyId: string,
  status: PolicyStatus,
): Promise<number> {
  const rows = await db
    .update(policies)
    .set({ status })
    .where(and(eq(policies.orgId, orgId), eq(policies.id, policyId)))
    .returning({ id: policies.id });
  return rows.length;
}

export async function updatePolicyExpiry(
  orgId: string,
  db: Db,
  policyId: string,
  expiryDate: string,
): Promise<number> {
  const rows = await db
    .update(policies)
    .set({ expiryDate })
    .where(and(eq(policies.orgId, orgId), eq(policies.id, policyId)))
    .returning({ id: policies.id });
  return rows.length;
}

/**
 * Which slice of the expiring window to show. MECE by design so nothing hides:
 * - 'programate': reachable, has a pending/claimed reminder due in the window (send date)
 * - 'contactate': LOG of policies we've messaged, filtered by the CONTACT date
 *                 (sent_at); accumulates and may overlap the other tabs
 * - 'probleme':   in-window but unreachable — no phone, or a failed message
 * - 'expirate':   expiry date already in the past (still 'active' = not renewed)
 * Omitted = legacy behaviour (all active in-window policies), kept for callers/tests.
 */
export type ExpiringView = 'programate' | 'contactate' | 'probleme' | 'expirate';

export type ExpiringFilter = {
  /** Legacy relative window (today..today+N). Used only when from/to are absent. */
  withinDays?: number;
  /** Explicit date range (ISO). On the Programate tab it filters the SEND date
   * (reminder scheduled_for); on the other tabs it filters the expiry date. */
  from?: string;
  to?: string;
  view?: ExpiringView;
  type?: string;
  insurer?: string;
  month?: string; // 'YYYY-MM'
  reminderStatus?: string;
  phoneStatus?: 'valid' | 'suspect' | 'missing';
  q?: string;
};

// Resolve the effective [from,to] window: explicit range wins, else the legacy
// withinDays horizon, else unbounded.
function effectiveRange(filter: ExpiringFilter, today: CalDate): { from?: string; to?: string } {
  if (filter.from != null || filter.to != null) return { from: filter.from, to: filter.to };
  if (filter.withinDays != null) {
    return { from: toIsoDate(today), to: toIsoDate(addDays(today, filter.withinDays)) };
  }
  return {};
}

// "Has a queued reminder whose SEND date falls in [from,to]" — the Programate axis.
// Overdue-but-unsent reminders (scheduled in the past, still pending) are always
// included: they're the most urgent "to send" and must never hide behind a
// forward window.
function pendingInRange(todayIso: string, from?: string, to?: string): SQL {
  const window: SQL[] = [];
  if (from) window.push(sql`rp.scheduled_for >= ${from}`);
  if (to) window.push(sql`rp.scheduled_for <= ${to}`);
  const dateClause = window.length
    ? sql`((${sql.join(window, sql.raw(' AND '))}) OR rp.scheduled_for < ${todayIso})`
    : sql`true`;
  return sql`EXISTS (SELECT 1 FROM reminders rp WHERE rp.org_id = p.org_id AND rp.policy_id = p.id AND rp.status IN ('pending', 'claimed') AND ${dateClause})`;
}

// "Was contacted (a message actually went out) within [from,to]" — the Contactate
// LOG axis: filters on the real send date (sent_at), independent of expiry, so
// contacted policies accumulate and don't drop out when they later expire.
function contactedInRange(from?: string, to?: string): SQL {
  const parts: SQL[] = [sql`rc.status IN ('sent', 'delivered')`, sql`rc.sent_at IS NOT NULL`];
  if (from) parts.push(sql`rc.sent_at::date >= ${from}`);
  if (to) parts.push(sql`rc.sent_at::date <= ${to}`);
  return sql`EXISTS (SELECT 1 FROM reminders rc WHERE rc.org_id = p.org_id AND rc.policy_id = p.id AND ${sql.join(parts, sql.raw(' AND '))})`;
}

// The predicate that DEFINES each tab. Shared by listExpiringPolicies (row filter)
// and countExpiringViews (tab counters) so a row and its counter can never disagree.
// Requires the policies table aliased `p` and the best-phone lateral aliased `ph`.
function viewConditions(
  view: ExpiringView | undefined,
  todayIso: string,
  range: { from?: string; to?: string },
): SQL[] {
  const expiryRange: SQL[] = [];
  if (range.from) expiryRange.push(sql`p.expiry_date >= ${range.from}`);
  if (range.to) expiryRange.push(sql`p.expiry_date <= ${range.to}`);

  switch (view) {
    case 'expirate':
      return [sql`p.expiry_date < ${todayIso}`];
    case 'programate':
      // Send-date axis: reachable, and has a queued reminder inside the period.
      return [sql`p.expiry_date >= ${todayIso}`, sql`NOT ${IS_PROBLEM}`, pendingInRange(todayIso, range.from, range.to)];
    case 'probleme':
      return [IS_PROBLEM, sql`p.expiry_date >= ${todayIso}`, ...expiryRange];
    case 'contactate':
      // Contact-date axis + no expiry gate: a log of everyone we've messaged.
      return [contactedInRange(range.from, range.to)];
    default:
      // Legacy (no view): all active policies with expiry in the range.
      return expiryRange;
  }
}

export type ExpiringPolicyRow = {
  policyId: string;
  serie: string;
  insurer: string;
  type: string;
  subtype: string | null;
  expiryDate: string;
  clientId: string;
  clientName: string;
  plate: string | null;
  vin: string | null;
  phoneE164: string | null;
  phoneStatus: 'valid' | 'suspect' | 'missing';
  optedOut: boolean;
  nextReminderDate: string | null;
  nextReminderStatus: string | null;
  /** Most recent already-processed reminder (sent/delivered/failed/skipped) — powers
   * the Memento column in the "Contactate" view where there is no pending reminder. */
  lastReminderDate: string | null;
  lastReminderStatus: string | null;
  /** Manually- or import-recorded renewal outcome; null = not resolved yet. */
  renewalOutcome: 'renewed' | 'lost' | null;
};

export const EXPIRING_PAGE_LIMIT = 500;

export type ExpiringResult = { rows: ExpiringPolicyRow[]; total: number };

export async function listExpiringPolicies(
  orgId: string,
  today: CalDate,
  filter: ExpiringFilter,
  db: Db,
): Promise<ExpiringResult> {
  const todayIso = toIsoDate(today);
  const range = effectiveRange(filter, today);
  const conditions = [
    sql`p.org_id = ${orgId}`,
    sql`p.status = 'active'`,
    ...viewConditions(filter.view, todayIso, range),
  ];
  if (filter.type) conditions.push(sql`p.type = ${filter.type}`);
  if (filter.insurer) conditions.push(sql`p.insurer = ${filter.insurer}`);
  if (filter.month) conditions.push(sql`to_char(p.expiry_date, 'YYYY-MM') = ${filter.month}`);
  if (filter.reminderStatus) {
    conditions.push(
      sql`EXISTS (SELECT 1 FROM reminders r2 WHERE r2.org_id = p.org_id AND r2.policy_id = p.id AND r2.status = ${filter.reminderStatus})`,
    );
  }
  if (filter.phoneStatus === 'missing') {
    conditions.push(sql`ph.e164 IS NULL`);
  } else if (filter.phoneStatus) {
    conditions.push(sql`ph.status = ${filter.phoneStatus}`);
  }
  if (filter.q) {
    const nameNeedle = `%${normalizeText(filter.q)}%`;
    const rawNeedle = `%${filter.q.toUpperCase()}%`;
    conditions.push(
      sql`(c.normalized_name LIKE ${nameNeedle} OR upper(coalesce(v.plate, '')) LIKE ${rawNeedle} OR upper(p.serie) LIKE ${rawNeedle})`,
    );
  }
  const where = sql.join(conditions, sql.raw(' AND '));
  // Expired policies read newest-first (most recently lapsed on top); the upcoming
  // views read soonest-expiry-first.
  const orderExpiry = filter.view === 'expirate' ? sql.raw('DESC') : sql.raw('ASC');
  const result = await db.execute(sql`
    SELECT count(*) OVER() AS total_count,
           p.id AS policy_id, p.serie, p.insurer, p.type, p.subtype,
           p.expiry_date::text AS expiry_date,
           c.id AS client_id, c.full_name AS client_name,
           v.plate, v.vin,
           ph.e164 AS phone_e164, ph.status AS phone_status, coalesce(ph.opted_out, false) AS opted_out,
           nr.scheduled_for::text AS next_reminder_date, nr.status AS next_reminder_status,
           lc.d::text AS last_reminder_date, lc.status AS last_reminder_status,
           p.renewal_outcome AS renewal_outcome
    FROM policies p
    JOIN clients c ON c.id = p.client_id AND c.org_id = p.org_id
    LEFT JOIN vehicles v ON v.id = p.vehicle_id AND v.org_id = p.org_id
    LEFT JOIN LATERAL (
      SELECT cp.e164, cp.status, cp.opted_out
      FROM client_phones l
      JOIN contact_phones cp ON cp.id = l.phone_id AND cp.org_id = p.org_id
      WHERE l.client_id = c.id
      ORDER BY (cp.status = 'valid') DESC, cp.e164
      LIMIT 1
    ) ph ON true
    LEFT JOIN LATERAL (
      SELECT r.scheduled_for, r.status
      FROM reminders r
      WHERE r.org_id = p.org_id AND r.policy_id = p.id AND r.status IN ('pending', 'claimed')
      ORDER BY r.scheduled_for
      LIMIT 1
    ) nr ON true
    LEFT JOIN LATERAL (
      SELECT coalesce(r.sent_at::date, r.scheduled_for) AS d, r.status
      FROM reminders r
      WHERE r.org_id = p.org_id AND r.policy_id = p.id
        AND r.status IN ('sent', 'delivered', 'failed', 'failed_expired', 'skipped')
      ORDER BY r.sent_at DESC NULLS LAST, r.scheduled_for DESC
      LIMIT 1
    ) lc ON true
    WHERE ${where}
    ORDER BY p.expiry_date ${orderExpiry}, c.full_name ASC
    LIMIT 500
  `);
  const raw = Array.from(result as Iterable<Record<string, unknown>>);
  const total = raw.length > 0 ? Number(raw[0].total_count) : 0;
  const rows: ExpiringPolicyRow[] = raw.map((r) => ({
    policyId: r.policy_id as string,
    serie: r.serie as string,
    insurer: r.insurer as string,
    type: r.type as string,
    subtype: (r.subtype as string | null) ?? null,
    expiryDate: r.expiry_date as string,
    clientId: r.client_id as string,
    clientName: r.client_name as string,
    plate: (r.plate as string | null) ?? null,
    vin: (r.vin as string | null) ?? null,
    phoneE164: (r.phone_e164 as string | null) ?? null,
    phoneStatus: r.phone_e164 == null ? 'missing' : (r.phone_status as 'valid' | 'suspect'),
    optedOut: r.opted_out as boolean,
    nextReminderDate: (r.next_reminder_date as string | null) ?? null,
    nextReminderStatus: (r.next_reminder_status as string | null) ?? null,
    lastReminderDate: (r.last_reminder_date as string | null) ?? null,
    lastReminderStatus: (r.last_reminder_status as string | null) ?? null,
    renewalOutcome: (r.renewal_outcome as 'renewed' | 'lost' | null) ?? null,
  }));
  return { rows, total };
}

export type ExpiringViewCounts = { programate: number; contactate: number; probleme: number; expirate: number };

/**
 * Counts for the four tab labels in one query. Applies the same field filters
 * (type/insurer/month/phone/q) in the outer WHERE, then counts each bucket with
 * the EXACT predicate its list view uses (viewConditions) — so a tab counter can
 * never disagree with the rows that tab shows.
 */
export async function countExpiringViews(
  orgId: string,
  today: CalDate,
  filter: ExpiringFilter,
  db: Db,
): Promise<ExpiringViewCounts> {
  const todayIso = toIsoDate(today);
  const range = effectiveRange(filter, today);
  // Shared field filters (not the view predicate) go in the outer WHERE.
  const conditions = [sql`p.org_id = ${orgId}`, sql`p.status = 'active'`];
  if (filter.type) conditions.push(sql`p.type = ${filter.type}`);
  if (filter.insurer) conditions.push(sql`p.insurer = ${filter.insurer}`);
  if (filter.month) conditions.push(sql`to_char(p.expiry_date, 'YYYY-MM') = ${filter.month}`);
  if (filter.phoneStatus === 'missing') conditions.push(sql`ph.e164 IS NULL`);
  else if (filter.phoneStatus) conditions.push(sql`ph.status = ${filter.phoneStatus}`);
  if (filter.q) {
    const nameNeedle = `%${normalizeText(filter.q)}%`;
    const rawNeedle = `%${filter.q.toUpperCase()}%`;
    conditions.push(
      sql`(c.normalized_name LIKE ${nameNeedle} OR upper(coalesce(v.plate, '')) LIKE ${rawNeedle} OR upper(p.serie) LIKE ${rawNeedle})`,
    );
  }
  const where = sql.join(conditions, sql.raw(' AND '));
  // Each bucket uses the SAME predicate as its list view (viewConditions) — no drift.
  const bucket = (v: ExpiringView) => sql.join(viewConditions(v, todayIso, range), sql.raw(' AND '));
  const result = await db.execute(sql`
    SELECT
      count(*) FILTER (WHERE ${bucket('programate')})::int AS programate,
      count(*) FILTER (WHERE ${bucket('contactate')})::int AS contactate,
      count(*) FILTER (WHERE ${bucket('probleme')})::int   AS probleme,
      count(*) FILTER (WHERE ${bucket('expirate')})::int   AS expirate
    FROM policies p
    JOIN clients c ON c.id = p.client_id AND c.org_id = p.org_id
    LEFT JOIN vehicles v ON v.id = p.vehicle_id AND v.org_id = p.org_id
    LEFT JOIN LATERAL (
      SELECT cp.e164, cp.status
      FROM client_phones l
      JOIN contact_phones cp ON cp.id = l.phone_id AND cp.org_id = p.org_id
      WHERE l.client_id = c.id
      ORDER BY (cp.status = 'valid') DESC, cp.e164
      LIMIT 1
    ) ph ON true
    WHERE ${where}
  `);
  const row = Array.from(result as Iterable<Record<string, unknown>>)[0];
  return {
    programate: Number(row?.programate ?? 0),
    contactate: Number(row?.contactate ?? 0),
    probleme: Number(row?.probleme ?? 0),
    expirate: Number(row?.expirate ?? 0),
  };
}

export type FilterOptions = { types: string[]; insurers: string[] };

export async function listPolicyFilterOptions(orgId: string, db: Db): Promise<FilterOptions> {
  const typesResult = await db.execute(
    sql`SELECT DISTINCT type FROM policies WHERE org_id = ${orgId} ORDER BY type`,
  );
  const insurersResult = await db.execute(
    sql`SELECT DISTINCT insurer FROM policies WHERE org_id = ${orgId} ORDER BY insurer`,
  );
  return {
    types: Array.from(typesResult as Iterable<{ type: string }>).map((r) => r.type),
    insurers: Array.from(insurersResult as Iterable<{ insurer: string }>).map((r) => r.insurer),
  };
}

export async function setPolicyStatus(
orgId: string, db: Db, policyId: string, status: 'renewed' | 'cancelled' | 'sold' | 'muted',
): Promise<void> {
await db.transaction(async (tx) => {
  // Keep the renewal-outcome field in lockstep with a 'renewed' status so the
  // import/worklist paths and the manual button share one source of truth.
  const patch =
    status === 'renewed'
      ? { status, renewalOutcome: 'renewed' as const, outcomeRecordedAt: sql`now()` }
      : { status };
  await tx.update(policies).set(patch).where(and(eq(policies.orgId, orgId), eq(policies.id, policyId)));
  await tx.update(reminders).set({ status: 'cancelled' })
    .where(and(eq(reminders.orgId, orgId), eq(reminders.policyId, policyId), eq(reminders.status, 'pending')));
});
}

/**
 * Manually record whether a policy's expiry ended in a renewal with us or a loss —
 * or clear a mistaken mark (outcome = null). This is the authoritative renewal
 * signal: the renewed policy won't re-enter the "expiring soon" export for ~11
 * months, so we can't infer it from imports in time.
 * Status and outcome always move together so the two can never disagree regardless
 * of click order:
 * - 'renewed' → status 'renewed' (leaves the active lists, lands in Reînnoiri).
 * - 'lost'    → status 'active' (stays visible for win-back), outcome 'lost'.
 * - null      → status 'active', outcome cleared (undo a misclick).
 * Setting an outcome cancels pending reminders (stop nagging a resolved client);
 * clearing does NOT resurrect them — the next weekly import regenerates reminders
 * for the now-active policy. Org-scoped: a policyId from another tenant is a no-op.
 */
export async function setRenewalOutcome(
  orgId: string,
  db: Db,
  policyId: string,
  outcome: 'renewed' | 'lost' | null,
): Promise<void> {
  await db.transaction(async (tx) => {
    const patch =
      outcome === 'renewed'
        ? { status: 'renewed' as const, renewalOutcome: 'renewed' as const, outcomeRecordedAt: sql`now()` }
        : outcome === 'lost'
          ? { status: 'active' as const, renewalOutcome: 'lost' as const, outcomeRecordedAt: sql`now()` }
          : { status: 'active' as const, renewalOutcome: null, outcomeRecordedAt: null };
    await tx
      .update(policies)
      .set(patch)
      .where(and(eq(policies.orgId, orgId), eq(policies.id, policyId)));
    if (outcome !== null) {
      await tx
        .update(reminders)
        .set({ status: 'cancelled' })
        .where(
          and(
            eq(reminders.orgId, orgId),
            eq(reminders.policyId, policyId),
            eq(reminders.status, 'pending'),
          ),
        );
    }
  });
}

export type RenewalRow = {
  policyId: string;
  clientId: string;
  clientName: string;
  type: string;
  plate: string | null;
  vin: string | null;
  expiryDate: string;
};

export type RenewalStats = {
  totalClients: number;
  /** Distinct clients who have at least one renewed policy (explicit "Reinoit de"
   * marker, auto-detected same-vehicle renewal, OR the manual "Reînnoit" button). */
  recurringClients: number;
  pct: number; // recurringClients / totalClients, 0..100
  /** Distinct clients marked "Pierdut" (lost) who are not also recurring. */
  lostClients: number;
  /** Open "possible renewal" worklist items awaiting human confirmation. */
  pendingConfirm: number;
  /** Active policies already past expiry with no outcome recorded yet — the
   * "did they renew?" queue the agent should resolve. 0 when today is unknown. */
  pendingOutcome: number;
  recent: RenewalRow[];
};

export async function getRenewalStats(
  orgId: string,
  db: Db,
  todayIso?: string,
): Promise<RenewalStats> {
  // A renewal is recorded on either field; treat them as one set everywhere.
  const isRenewed = sql`(renewal_outcome = 'renewed' OR status = 'renewed')`;
  const pendingClause = todayIso
    ? sql`(SELECT count(*)::int FROM policies WHERE org_id = ${orgId} AND status = 'active' AND renewal_outcome IS NULL AND expiry_date < ${todayIso})`
    : sql`0`;
  const aggRes = await db.execute(sql`
    SELECT
      (SELECT count(*)::int FROM clients WHERE org_id = ${orgId}) AS total_clients,
      (SELECT count(DISTINCT client_id)::int FROM policies WHERE org_id = ${orgId} AND ${isRenewed}) AS recurring_clients,
      (SELECT count(DISTINCT p1.client_id)::int FROM policies p1 WHERE p1.org_id = ${orgId} AND p1.renewal_outcome = 'lost'
         AND NOT EXISTS (SELECT 1 FROM policies p2 WHERE p2.org_id = ${orgId} AND p2.client_id = p1.client_id
                           AND (p2.renewal_outcome = 'renewed' OR p2.status = 'renewed'))) AS lost_clients,
      (SELECT count(*)::int FROM worklist_items WHERE org_id = ${orgId} AND kind = 'renewal_confirm' AND status = 'open') AS pending_confirm,
      ${pendingClause} AS pending_outcome
  `);
  const agg = Array.from(aggRes as Iterable<Record<string, unknown>>)[0] ?? {};
  const totalClients = Number(agg.total_clients ?? 0);
  const recurringClients = Number(agg.recurring_clients ?? 0);
  const lostClients = Number(agg.lost_clients ?? 0);
  const pendingConfirm = Number(agg.pending_confirm ?? 0);
  const pendingOutcome = Number(agg.pending_outcome ?? 0);
  const pct = totalClients === 0 ? 0 : Math.round((recurringClients / totalClients) * 100);

  const listRes = await db.execute(sql`
    SELECT p.id AS policy_id, p.type, p.expiry_date::text AS expiry_date,
           c.id AS client_id, c.full_name AS client_name, v.plate, v.vin
    FROM policies p
    JOIN clients c ON c.id = p.client_id AND c.org_id = p.org_id
    LEFT JOIN vehicles v ON v.id = p.vehicle_id AND v.org_id = p.org_id
    WHERE p.org_id = ${orgId} AND (p.status = 'renewed' OR p.renewal_outcome = 'renewed')
    ORDER BY p.expiry_date DESC, c.full_name ASC
    LIMIT 200
  `);
  const recent = Array.from(listRes as Iterable<Record<string, unknown>>).map((r) => ({
    policyId: r.policy_id as string,
    clientId: r.client_id as string,
    clientName: r.client_name as string,
    type: r.type as string,
    plate: (r.plate as string | null) ?? null,
    vin: (r.vin as string | null) ?? null,
    expiryDate: r.expiry_date as string,
  }));
  return { totalClients, recurringClients, pct, lostClients, pendingConfirm, pendingOutcome, recent };
}

export async function countExpiringTomorrowWithoutPhone(orgId: string, db: Db): Promise<number> {
  // Calendar decision in JS via the tested Bucharest helpers — never tz math in SQL (review HIGH-3).
  const tomorrowIso = toIsoDate(addDays(todayInBucharest(), 1));
  const rows = await db.execute(sql`
    select count(*)::int as n
    from policies p
    join clients c on c.id = p.client_id and c.org_id = p.org_id
    left join lateral (
      select cp.e164
      from client_phones l
      join contact_phones cp on cp.id = l.phone_id and cp.org_id = p.org_id
      where l.client_id = c.id and cp.status = 'valid' and cp.opted_out = false
      limit 1
    ) ph on true
    where p.org_id = ${orgId} and p.status = 'active'
      and p.expiry_date = ${tomorrowIso}
      and ph.e164 is null`);
  return (rows as unknown as { n: number }[])[0]?.n ?? 0;
}
