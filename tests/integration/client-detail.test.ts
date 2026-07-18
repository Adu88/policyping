// tests/integration/client-detail.test.ts
import { describe, it, expect, beforeEach } from 'vitest';
import { getServiceDb } from '@/db/client';
import { getClientDetail, setPhoneOptOut } from '@/db/repo/clients';
import { seedOrg, seedClientWithPhone, seedPolicy } from './helpers/db';

describe('client detail', () => {
const db = getServiceDb();
let orgA: string, orgB: string, clientId: string;
beforeEach(async () => {
  orgA = await seedOrg(db, {});
  orgB = await seedOrg(db, {});
  clientId = await seedClientWithPhone(db, orgA, { fullName: 'POPESCU ION', phone: '+40744111222' });
  await seedPolicy(db, orgA, { clientId, serie: 'S-1', insurer: 'GROUPAMA', type: 'RCA', expiry: '2026-10-01', vin: 'VIND0000000000001' });
});

it('returns phones + policies for the org, null cross-org', async () => {
  const d = await getClientDetail(orgA, db, clientId);
  expect(d?.fullName).toBe('POPESCU ION');
  expect(d?.phones[0].e164).toBe('+40744111222');
  expect(d?.policies[0].serie).toBe('S-1');
  expect(await getClientDetail(orgB, db, clientId)).toBeNull();
});

it('setPhoneOptOut flips the phone-level flag', async () => {
  const d = await getClientDetail(orgA, db, clientId);
  await setPhoneOptOut(orgA, db, d!.phones[0].id, true);
  const d2 = await getClientDetail(orgA, db, clientId);
  expect(d2!.phones[0].optedOut).toBe(true);
});
});
