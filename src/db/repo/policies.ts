import { and, eq } from 'drizzle-orm';
import type { Db } from '../client';
import { policies, vehicles } from '../schema';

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
