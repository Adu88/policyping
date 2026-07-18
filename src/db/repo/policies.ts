import { and, eq, sql } from 'drizzle-orm';
import type { Db } from '../client';
import { addDays, todayInBucharest, toIsoDate, type CalDate } from '../../lib/dates';
import { normalizeText } from '../../lib/normalize';
import { policies, reminders, vehicles } from '../schema';

export type PolicyStatus = 'active' | 'renewed' | 'expired' | 'cancelled' | 'sold' | 'muted';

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

export type ExpiringFilter = {
  withinDays: number;
  type?: string;
  insurer?: string;
  month?: string; // 'YYYY-MM'
  reminderStatus?: string;
  phoneStatus?: 'valid' | 'suspect' | 'missing';
  q?: string;
};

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
  const horizonIso = toIsoDate(addDays(today, filter.withinDays));
  const conditions = [
    sql`p.org_id = ${orgId}`,
    sql`p.status = 'active'`,
    sql`p.expiry_date >= ${todayIso}`,
    sql`p.expiry_date <= ${horizonIso}`,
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
  const result = await db.execute(sql`
    SELECT count(*) OVER() AS total_count,
           p.id AS policy_id, p.serie, p.insurer, p.type, p.subtype,
           p.expiry_date::text AS expiry_date,
           c.id AS client_id, c.full_name AS client_name,
           v.plate, v.vin,
           ph.e164 AS phone_e164, ph.status AS phone_status, coalesce(ph.opted_out, false) AS opted_out,
           nr.scheduled_for::text AS next_reminder_date, nr.status AS next_reminder_status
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
    WHERE ${where}
    ORDER BY p.expiry_date ASC, c.full_name ASC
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
  }));
  return { rows, total };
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
  await tx.update(policies).set({ status }).where(and(eq(policies.orgId, orgId), eq(policies.id, policyId)));
  await tx.update(reminders).set({ status: 'cancelled' })
    .where(and(eq(reminders.orgId, orgId), eq(reminders.policyId, policyId), eq(reminders.status, 'pending')));
});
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
