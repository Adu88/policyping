import { describe, it, expect, beforeEach } from 'vitest';
import { sql } from 'drizzle-orm';
import { getServiceDb } from '@/db/client';
import { claimDueReminders, recoverStaleClaims } from '@/db/repo/reminders';
import { seedOrg, seedClientWithPhone, seedPolicy, seedReminder } from './helpers/db';

describe('claimDueReminders', () => {
const db = getServiceDb();
let orgId: string, policyId: string;

beforeEach(async () => {
  orgId = await seedOrg(db, { agentPhone: '+40745000001' });
  const clientId = await seedClientWithPhone(db, orgId, { fullName: 'POPESCU ION', phone: '+40744111222' });
  policyId = await seedPolicy(db, orgId, { clientId, serie: 'S-1', insurer: 'G', type: 'RCA', expiry: '2026-08-15', vin: 'VIN000000000000001' });
});

it('claims due pending rows with joined context, ignores future rows', async () => {
  await seedReminder(db, orgId, { policyId, scheduledFor: '2026-07-20', offsetDays: 7, expirySnapshot: '2026-08-15', status: 'pending' });
  await seedReminder(db, orgId, { policyId, scheduledFor: '2026-08-14', offsetDays: 1, expirySnapshot: '2026-08-15', status: 'pending' });
  const claimed = await claimDueReminders(orgId, db, '2026-07-20');
  expect(claimed).toHaveLength(1);
  expect(claimed[0]).toMatchObject({
    policyType: 'RCA', plate: null, vin: 'VIN000000000000001',
    phone: '+40744111222', phoneStatus: 'valid', optedOut: false, fullName: 'POPESCU ION',
  });
  const again = await claimDueReminders(orgId, db, '2026-07-20');
  expect(again).toHaveLength(0); // already claimed — second call gets nothing
});

it('CONCURRENCY: two simultaneous claims split the set with no overlap', async () => {
  for (let i = 0; i < 20; i++) {
    await seedReminder(db, orgId, { policyId, scheduledFor: '2026-07-20', offsetDays: 7, expirySnapshot: '2026-08-15', status: 'pending' });
  }
  const [a, b] = await Promise.all([
    claimDueReminders(orgId, db, '2026-07-20'),
    claimDueReminders(orgId, db, '2026-07-20'),
  ]);
  const ids = [...a, ...b].map(r => r.reminderId);
  expect(ids).toHaveLength(20);
  expect(new Set(ids).size).toBe(20); // disjoint — no double-claim, no double-send
});

it('recoverStaleClaims returns stuck rows to pending', async () => {
  const rid = await seedReminder(db, orgId, { policyId, scheduledFor: '2026-07-20', offsetDays: 7, expirySnapshot: '2026-08-15', status: 'claimed', claimedAt: new Date(Date.now() - 2 * 3600 * 1000) });
  const n = await recoverStaleClaims(orgId, db, 60);
  expect(n).toBe(1);
  const [row] = await db.execute(sql`select status from reminders where id = ${rid}`) as any;
  expect(row.status).toBe('pending');
});
});
