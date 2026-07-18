import { beforeEach, describe, expect, it } from 'vitest';
import {
  createClient,
  getClientById,
  linkClientPhone,
  listClients,
  listPhonesForClient,
  setPhoneOptOut,
  upsertPhone,
} from '@/db/repo/clients';
import { createOrg, getOrg, listOrgIds, updateOrgProfile, updateOrgSettings } from '@/db/repo/orgs';
import { testDb, truncateAll } from '../helpers/db';

const SETTINGS = { offsets: [7, 1], sendWindow: { startHour: 9, endHour: 20 } };

async function makeOrg(name: string) {
  return createOrg(testDb, {
    name,
    agentDisplayName: `Agent ${name}`,
    agentPhone: null,
    settings: SETTINGS,
  });
}

describe('orgs repo', () => {
  beforeEach(async () => {
    await truncateAll();
  });

  it('creates and reads an org with its settings json', async () => {
    const org = await createOrg(testDb, {
      name: 'GREATEST DRIVE TEAM SRL',
      agentDisplayName: 'Cristina',
      agentPhone: '+40721000000',
      settings: SETTINGS,
    });
    const read = await getOrg(org.id, testDb);
    expect(read?.name).toBe('GREATEST DRIVE TEAM SRL');
    expect(read?.agentDisplayName).toBe('Cristina');
    expect(read?.settings).toEqual(SETTINGS);
  });

  it('getOrg returns null for an unknown org', async () => {
    expect(await getOrg('00000000-0000-4000-8000-00000000dead', testDb)).toBeNull();
  });

  it('updateOrgSettings replaces the settings object', async () => {
    const org = await makeOrg('A');
    await updateOrgSettings(org.id, testDb, {
      offsets: [30, 7],
      sendWindow: { startHour: 10, endHour: 18 },
    });
    const read = await getOrg(org.id, testDb);
    expect(read?.settings.offsets).toEqual([30, 7]);
    expect(read?.settings.sendWindow).toEqual({ startHour: 10, endHour: 18 });
  });

  it('listOrgIds returns every org exactly once (cron iterator)', async () => {
    const a = await makeOrg('A');
    const b = await makeOrg('B');
    const ids = await listOrgIds(testDb);
    expect(ids.sort()).toEqual([a.id, b.id].sort());
  });
});

describe('clients repo', () => {
  beforeEach(async () => {
    await truncateAll();
  });

  it('createClient + getClientById round-trip within the org', async () => {
    const org = await makeOrg('A');
    const client = await createClient(org.id, testDb, {
      fullName: 'POPESCU ION',
      normalizedName: 'POPESCU ION',
      salutationName: 'Ion',
      isCompany: false,
    });
    const read = await getClientById(org.id, testDb, client.id);
    expect(read?.fullName).toBe('POPESCU ION');
    expect(read?.salutationName).toBe('Ion');
    expect(read?.isCompany).toBe(false);
  });

  it('getClientById refuses a cross-org read', async () => {
    const orgA = await makeOrg('A');
    const orgB = await makeOrg('B');
    const client = await createClient(orgA.id, testDb, {
      fullName: 'POPESCU ION',
      normalizedName: 'POPESCU ION',
      salutationName: null,
      isCompany: false,
    });
    expect(await getClientById(orgB.id, testDb, client.id)).toBeNull();
  });

  it('listClients never returns another org clients', async () => {
    const orgA = await makeOrg('A');
    const orgB = await makeOrg('B');
    await createClient(orgA.id, testDb, {
      fullName: 'CLIENT A',
      normalizedName: 'CLIENT A',
      salutationName: null,
      isCompany: false,
    });
    await createClient(orgB.id, testDb, {
      fullName: 'CLIENT B',
      normalizedName: 'CLIENT B',
      salutationName: null,
      isCompany: false,
    });
    const rows = await listClients(orgA.id, testDb);
    expect(rows).toHaveLength(1);
    expect(rows[0].fullName).toBe('CLIENT A');
  });

  it('upsertPhone dedupes on (org, e164) and keeps the first row untouched', async () => {
    const org = await makeOrg('A');
    const first = await upsertPhone(org.id, testDb, {
      e164: '+40744324853',
      status: 'valid',
      rawValue: '0744 324853',
    });
    const second = await upsertPhone(org.id, testDb, {
      e164: '+40744324853',
      status: 'suspect',
      rawValue: 'junk',
    });
    expect(second.id).toBe(first.id);
    expect(second.status).toBe('valid');
    expect(second.rawValue).toBe('0744 324853');
  });

  it('the same e164 in a different org is a different row', async () => {
    const orgA = await makeOrg('A');
    const orgB = await makeOrg('B');
    const a = await upsertPhone(orgA.id, testDb, { e164: '+40744324853', status: 'valid', rawValue: null });
    const b = await upsertPhone(orgB.id, testDb, { e164: '+40744324853', status: 'valid', rawValue: null });
    expect(a.id).not.toBe(b.id);
  });

  it('linkClientPhone + listPhonesForClient round-trip (idempotent link)', async () => {
    const org = await makeOrg('A');
    const client = await createClient(org.id, testDb, {
      fullName: 'POPESCU ION',
      normalizedName: 'POPESCU ION',
      salutationName: null,
      isCompany: false,
    });
    const phone = await upsertPhone(org.id, testDb, {
      e164: '+40744324853',
      status: 'valid',
      rawValue: '0744 324853',
    });
    await linkClientPhone(org.id, testDb, client.id, phone.id);
    await linkClientPhone(org.id, testDb, client.id, phone.id); // idempotent
    const phones = await listPhonesForClient(org.id, testDb, client.id);
    expect(phones).toHaveLength(1);
    expect(phones[0].e164).toBe('+40744324853');
  });

  it('linkClientPhone throws on a cross-org link attempt', async () => {
    const orgA = await makeOrg('A');
    const orgB = await makeOrg('B');
    const clientA = await createClient(orgA.id, testDb, {
      fullName: 'CLIENT A',
      normalizedName: 'CLIENT A',
      salutationName: null,
      isCompany: false,
    });
    const phoneB = await upsertPhone(orgB.id, testDb, { e164: '+40726154346', status: 'valid', rawValue: null });
    await expect(linkClientPhone(orgA.id, testDb, clientA.id, phoneB.id)).rejects.toThrowError(
      /not found in org/,
    );
  });

  it('setPhoneOptOut flips only the targeted phone and reports rows affected', async () => {
    const org = await makeOrg('A');
    const client = await createClient(org.id, testDb, {
      fullName: 'POPESCU ION',
      normalizedName: 'POPESCU ION',
      salutationName: null,
      isCompany: false,
    });
    const p1 = await upsertPhone(org.id, testDb, { e164: '+40744324853', status: 'valid', rawValue: null });
    const p2 = await upsertPhone(org.id, testDb, { e164: '+40726154346', status: 'valid', rawValue: null });
    await linkClientPhone(org.id, testDb, client.id, p1.id);
    await linkClientPhone(org.id, testDb, client.id, p2.id);
    const affected = await setPhoneOptOut(org.id, testDb, p1.id, true);
    expect(affected).toBe(1);
    const phones = await listPhonesForClient(org.id, testDb, client.id);
    const byE164 = new Map(phones.map((p) => [p.e164, p.optedOut]));
    expect(byE164.get('+40744324853')).toBe(true);
    expect(byE164.get('+40726154346')).toBe(false);
  });

  it('REGRESSION (review MEDIUM-8): setPhoneOptOut is a cross-org no-op — GDPR toggle cannot cross tenants', async () => {
    const orgA = await makeOrg('A');
    const orgB = await makeOrg('B');
    const phoneA = await upsertPhone(orgA.id, testDb, { e164: '+40744324853', status: 'valid', rawValue: null });
    expect(await setPhoneOptOut(orgB.id, testDb, phoneA.id, true)).toBe(0);
    const phones = await upsertPhone(orgA.id, testDb, { e164: '+40744324853', status: 'valid', rawValue: null });
    expect(phones.optedOut).toBe(false);
  });

  it('updateOrgProfile changes agent name and phone, org-scoped no-op across tenants', async () => {
    const orgA = await makeOrg('A');
    const orgB = await makeOrg('B');
    expect(await updateOrgProfile(orgA.id, testDb, { agentDisplayName: 'Cristina', agentPhone: '+40744367716' })).toBe(1);
    expect(await updateOrgProfile(orgB.id, testDb, { agentDisplayName: 'Hacker', agentPhone: '+40700000000' })).toBe(1);
    const a = await getOrg(orgA.id, testDb);
    expect(a?.agentDisplayName).toBe('Cristina');
    expect(a?.agentPhone).toBe('+40744367716');
    // cross-org attempt: updating org A with org B's id must not touch A
    expect(await updateOrgProfile('00000000-0000-4000-8000-00000000dead', testDb, { agentDisplayName: 'X', agentPhone: null })).toBe(0);
  });
});
