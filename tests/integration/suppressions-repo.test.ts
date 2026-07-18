// tests/integration/suppressions-repo.test.ts
import { describe, it, expect, beforeEach } from 'vitest';
import { getServiceDb } from '@/db/client';
import { addSuppressedPhoneIdempotent, listSuppressedPhonesWithCounts, removeSuppressedPhoneById } from '@/db/repo/suppressions';
import { seedOrg, seedClientWithPhone } from './helpers/db';

describe('suppressions repo', () => {
const db = getServiceDb();
let orgId: string;
beforeEach(async () => { orgId = await seedOrg(db, {}); });

it('lists with affected-client counts', async () => {
  await seedClientWithPhone(db, orgId, { fullName: 'CLIENT UNU', phone: '+40745644633' });
  await seedClientWithPhone(db, orgId, { fullName: 'CLIENT DOI', phone: '+40745644633' });
  await addSuppressedPhoneIdempotent(orgId, db, '+40745644633', 'Ion — sub-broker', 'manual', null);
  const rows = await listSuppressedPhonesWithCounts(orgId, db);
  expect(rows).toHaveLength(1);
  expect(rows[0].label).toBe('Ion — sub-broker');
  expect(rows[0].affectedClients).toBe(2);
});

it('remove deletes only the org-scoped row', async () => {
  await addSuppressedPhoneIdempotent(orgId, db, '+40745000009', 'agenție', 'manual', null);
  const [row] = await listSuppressedPhonesWithCounts(orgId, db);
  await removeSuppressedPhoneById(orgId, db, row.id);
  expect(await listSuppressedPhonesWithCounts(orgId, db)).toHaveLength(0);
});
});
