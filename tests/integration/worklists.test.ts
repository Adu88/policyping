// tests/integration/worklists.test.ts
import { describe, it, expect, beforeEach } from 'vitest';
import { sql } from 'drizzle-orm';
import { getServiceDb } from '@/db/client';
import { listWorklistItems, resolveWorklistItem } from '@/db/repo/worklists';
import { addSuppressedPhoneIdempotent } from '@/db/repo/suppressions';
import { setPolicyStatus } from '@/db/repo/policies';
import { seedOrg, seedClientWithPhone, seedPolicy, seedReminder, seedWorklistItem } from './helpers/db';

describe('worklists', () => {
const db = getServiceDb();
let orgId: string;
beforeEach(async () => { orgId = await seedOrg(db, {}); });

it('lists only open org-scoped items, optionally by kind', async () => {
  await seedWorklistItem(db, orgId, { kind: 'suppression_suggestion', payload: { phone: '+40745644633', clientCount: 3, reason: 'frequency' } });
  await seedWorklistItem(db, orgId, { kind: 'phone_conflict', payload: { phone: '+40744111222', names: ['A', 'B'] } });
  const all = await listWorklistItems(orgId, db);
  expect(all).toHaveLength(2);
  const sup = await listWorklistItems(orgId, db, 'suppression_suggestion');
  expect(sup).toHaveLength(1);
  expect(sup[0].payload.phone).toBe('+40745644633');
});

it('resolveWorklistItem closes the item (accepted/dismissed)', async () => {
  const id = await seedWorklistItem(db, orgId, { kind: 'duplicate_suspect', payload: { rowIndex: 2, existingSerie: 'S-A' } });
  await resolveWorklistItem(orgId, db, id, 'dismissed');
  expect(await listWorklistItems(orgId, db)).toHaveLength(0);
});

it('addSuppressedPhone inserts with label; duplicate insert is a no-op', async () => {
  await addSuppressedPhoneIdempotent(orgId, db, '+40745644633', 'Ion — sub-broker', 'suggested-accepted', null);
  await addSuppressedPhoneIdempotent(orgId, db, '+40745644633', 'Ion — sub-broker', 'suggested-accepted', null);
  const rows = await db.execute(sql`select * from suppressed_phones where org_id = ${orgId}`) as any;
  expect(rows).toHaveLength(1);
  expect(rows[0].label).toBe('Ion — sub-broker');
});

it('setPolicyStatus(renewed) cancels pending reminders too', async () => {
  const clientId = await seedClientWithPhone(db, orgId, { fullName: 'X Y', phone: '+40744000111' });
  const policyId = await seedPolicy(db, orgId, { clientId, serie: 'S-R', insurer: 'G', type: 'RCA', expiry: '2026-10-02', vin: 'VINR0000000000001' });
  await seedReminder(db, orgId, { policyId, scheduledFor: '2026-09-25', offsetDays: 7, expirySnapshot: '2026-10-02', status: 'pending' });
  await setPolicyStatus(orgId, db, policyId, 'renewed');
  const rows = await db.execute(sql`select status from reminders where policy_id = ${policyId}`) as any;
  expect(rows[0].status).toBe('cancelled');
});
});
