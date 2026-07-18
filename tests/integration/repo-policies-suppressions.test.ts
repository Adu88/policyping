import { beforeEach, describe, expect, it } from 'vitest';
import { createClient } from '@/db/repo/clients';
import { createOrg } from '@/db/repo/orgs';
import {
  createPolicy,
  createVehicle,
  getPolicyBySerie,
  getVehicleByVin,
  listPoliciesByStatus,
  updatePolicyExpiry,
  updatePolicyStatus,
  updateVehiclePlate,
} from '@/db/repo/policies';
import {
  addSuppressedPhone,
  isSuppressed,
  listSuppressedPhones,
  removeSuppressedPhone,
} from '@/db/repo/suppressions';
import { testDb, truncateAll } from '../helpers/db';

const SETTINGS = { offsets: [7, 1], sendWindow: { startHour: 9, endHour: 20 } };

// drizzle-orm >=0.44 wraps PostgresError: "duplicate key value" lives in error.cause.
async function expectDuplicateKey(p: Promise<unknown>): Promise<void> {
  await expect(p).rejects.toSatisfy((e: unknown) => {
    const err = e as Error & { cause?: Error };
    return /duplicate key value/.test(err.cause?.message ?? err.message);
  });
}


async function makeOrgWithClient(name: string) {
  const org = await createOrg(testDb, {
    name,
    agentDisplayName: `Agent ${name}`,
    agentPhone: null,
    settings: SETTINGS,
  });
  const client = await createClient(org.id, testDb, {
    fullName: `CLIENT ${name}`,
    normalizedName: `CLIENT ${name}`,
    salutationName: null,
    isCompany: false,
  });
  return { org, client };
}

function policyInput(clientId: string, vehicleId: string | null, serie: string) {
  return {
    clientId,
    vehicleId,
    serie,
    insurer: 'ALLIANZ',
    type: 'RCA',
    subtype: null,
    issueDate: '2026-07-01',
    startDate: '2026-07-02',
    expiryDate: '2027-07-01',
    sourceImportId: null,
  };
}

describe('policies repo', () => {
  beforeEach(async () => {
    await truncateAll();
  });

  it('createVehicle + getVehicleByVin round-trip, org-scoped', async () => {
    const { org } = await makeOrgWithClient('A');
    const other = await makeOrgWithClient('B');
    const vehicle = await createVehicle(org.id, testDb, { vin: 'WVWZZZ1JZXW000001', plate: 'B-01-XYZ' });
    expect((await getVehicleByVin(org.id, testDb, 'WVWZZZ1JZXW000001'))?.id).toBe(vehicle.id);
    expect(await getVehicleByVin(other.org.id, testDb, 'WVWZZZ1JZXW000001')).toBeNull();
  });

  it('updateVehiclePlate fills a missing plate and is a cross-org no-op', async () => {
    const { org } = await makeOrgWithClient('A');
    const other = await makeOrgWithClient('B');
    const vehicle = await createVehicle(org.id, testDb, { vin: 'WVWZZZ1JZXW000002', plate: null });
    expect(await updateVehiclePlate(other.org.id, testDb, vehicle.id, 'CJ-99-AAA')).toBe(0);
    expect(await updateVehiclePlate(org.id, testDb, vehicle.id, 'CJ-99-AAA')).toBe(1);
    expect((await getVehicleByVin(org.id, testDb, 'WVWZZZ1JZXW000002'))?.plate).toBe('CJ-99-AAA');
  });

  it('createPolicy + getPolicyBySerie round-trip with ISO date strings', async () => {
    const { org, client } = await makeOrgWithClient('A');
    await createPolicy(org.id, testDb, policyInput(client.id, null, 'RO/1001'));
    const read = await getPolicyBySerie(org.id, testDb, 'ALLIANZ', 'RO/1001');
    expect(read?.expiryDate).toBe('2027-07-01');
    expect(read?.status).toBe('active');
    expect(read?.subtype).toBeNull();
  });

  it('getPolicyBySerie does not cross orgs', async () => {
    const a = await makeOrgWithClient('A');
    const b = await makeOrgWithClient('B');
    await createPolicy(a.org.id, testDb, policyInput(a.client.id, null, 'RO/2001'));
    expect(await getPolicyBySerie(b.org.id, testDb, 'ALLIANZ', 'RO/2001')).toBeNull();
  });

  it('duplicate (org, insurer, serie) surfaces the unique violation', async () => {
    const { org, client } = await makeOrgWithClient('A');
    await createPolicy(org.id, testDb, policyInput(client.id, null, 'RO/3001'));
    await expectDuplicateKey(
      createPolicy(org.id, testDb, policyInput(client.id, null, 'RO/3001')),
    );
  });

  it('listPoliciesByStatus filters by status inside the org', async () => {
    const { org, client } = await makeOrgWithClient('A');
    const p1 = await createPolicy(org.id, testDb, policyInput(client.id, null, 'RO/4001'));
    await createPolicy(org.id, testDb, policyInput(client.id, null, 'RO/4002'));
    await updatePolicyStatus(org.id, testDb, p1.id, 'renewed');
    const active = await listPoliciesByStatus(org.id, testDb, 'active');
    const renewed = await listPoliciesByStatus(org.id, testDb, 'renewed');
    expect(active.map((p) => p.serie)).toEqual(['RO/4002']);
    expect(renewed.map((p) => p.serie)).toEqual(['RO/4001']);
  });

  it('updatePolicyStatus is a cross-org no-op', async () => {
    const a = await makeOrgWithClient('A');
    const b = await makeOrgWithClient('B');
    const policy = await createPolicy(a.org.id, testDb, policyInput(a.client.id, null, 'RO/5001'));
    expect(await updatePolicyStatus(b.org.id, testDb, policy.id, 'cancelled')).toBe(0);
    expect((await getPolicyBySerie(a.org.id, testDb, 'ALLIANZ', 'RO/5001'))?.status).toBe('active');
  });

  it('updatePolicyExpiry writes the new ISO date', async () => {
    const { org, client } = await makeOrgWithClient('A');
    const policy = await createPolicy(org.id, testDb, policyInput(client.id, null, 'RO/6001'));
    expect(await updatePolicyExpiry(org.id, testDb, policy.id, '2027-09-15')).toBe(1);
    expect((await getPolicyBySerie(org.id, testDb, 'ALLIANZ', 'RO/6001'))?.expiryDate).toBe('2027-09-15');
  });
});

describe('suppressions repo', () => {
  beforeEach(async () => {
    await truncateAll();
  });

  it('add + list + isSuppressed + remove round-trip', async () => {
    const { org } = await makeOrgWithClient('A');
    await addSuppressedPhone(org.id, testDb, {
      e164: '+40745644633',
      label: 'Ion — sub-broker',
      source: 'manual',
      addedBy: null,
    });
    expect(await isSuppressed(org.id, testDb, '+40745644633')).toBe(true);
    const listed = await listSuppressedPhones(org.id, testDb);
    expect(listed).toHaveLength(1);
    expect(listed[0].label).toBe('Ion — sub-broker');
    expect(await removeSuppressedPhone(org.id, testDb, '+40745644633')).toBe(1);
    expect(await isSuppressed(org.id, testDb, '+40745644633')).toBe(false);
  });

  it('suppression is org-scoped', async () => {
    const a = await makeOrgWithClient('A');
    const b = await makeOrgWithClient('B');
    await addSuppressedPhone(a.org.id, testDb, {
      e164: '+40721000000',
      label: 'telefon agenție',
      source: 'suggested-accepted',
      addedBy: null,
    });
    expect(await isSuppressed(a.org.id, testDb, '+40721000000')).toBe(true);
    expect(await isSuppressed(b.org.id, testDb, '+40721000000')).toBe(false);
    expect(await listSuppressedPhones(b.org.id, testDb)).toHaveLength(0);
  });

  it('adding the same e164 twice in one org violates the unique index', async () => {
    const { org } = await makeOrgWithClient('A');
    await addSuppressedPhone(org.id, testDb, {
      e164: '+40745644633',
      label: 'Ion — sub-broker',
      source: 'manual',
      addedBy: null,
    });
    await expectDuplicateKey(
      addSuppressedPhone(org.id, testDb, {
        e164: '+40745644633',
        label: 'duplicate',
        source: 'manual',
        addedBy: null,
      }),
    );
  });
});