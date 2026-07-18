// tests/integration/message-log.test.ts
import { describe, it, expect, beforeEach } from 'vitest';
import { getServiceDb } from '@/db/client';
import { listMessageLog } from '@/db/repo/messages';
import { seedOrg, seedClientWithPhone, seedPolicy, seedReminder } from './helpers/db';

describe('message log', () => {
const db = getServiceDb();
let orgId: string, policyId: string;
beforeEach(async () => {
  orgId = await seedOrg(db, {});
  const clientId = await seedClientWithPhone(db, orgId, { fullName: 'POPESCU ION', phone: '+40744111222' });
  policyId = await seedPolicy(db, orgId, { clientId, serie: 'S-1', insurer: 'G', type: 'RCA', expiry: '2026-10-01', vin: 'VINM0000000000001' });
});

it('lists terminal statuses only, filters by status', async () => {
  await seedReminder(db, orgId, { policyId, scheduledFor: '2026-09-24', offsetDays: 7, expirySnapshot: '2026-10-01', status: 'sent', sentAt: new Date() });
  await seedReminder(db, orgId, { policyId, scheduledFor: '2026-09-30', offsetDays: 1, expirySnapshot: '2026-10-01', status: 'pending' });
  await seedReminder(db, orgId, { policyId, scheduledFor: '2026-09-25', offsetDays: 6, expirySnapshot: '2026-10-01', status: 'skipped', skipReason: 'suppressed' });
  const all = await listMessageLog(orgId, db, {});
  expect(all).toHaveLength(2);
  const skipped = await listMessageLog(orgId, db, { status: 'skipped' });
  expect(skipped).toHaveLength(1);
  expect(skipped[0].skipReason).toBe('suppressed');
});
});
