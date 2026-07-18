import { beforeAll, describe, expect, it } from 'vitest';
import {
  callbackTokens,
  clients,
  contactPhones,
  importRuns,
  messageEvents,
  organizations,
  policies,
} from '@/db/schema';
import { sqlClient, testDb, truncateAll } from '../helpers/db';

const SETTINGS = { offsets: [7, 1], sendWindow: { startHour: 9, endHour: 20 } };

const CONTRACT_TABLES = [
  'callback_tokens',
  'client_phones',
  'clients',
  'contact_phones',
  'import_runs',
  'message_events',
  'message_templates',
  'organizations',
  'policies',
  'profiles',
  'reminders',
  'suppressed_phones',
  'vehicles',
];

// drizzle-orm >=0.44 wraps PostgresError: "duplicate key value" lives in error.cause.
async function expectDuplicateKey(p: Promise<unknown>): Promise<void> {
  await expect(p).rejects.toSatisfy((e: unknown) => {
    const err = e as Error & { cause?: Error };
    return /duplicate key value/.test(err.cause?.message ?? err.message);
  });
}

async function makeOrgAndClient() {
  const [org] = await testDb
    .insert(organizations)
    .values({ name: 'Org', agentDisplayName: 'A', settings: SETTINGS })
    .returning();
  const [client] = await testDb
    .insert(clients)
    .values({ orgId: org.id, fullName: 'POPESCU ION', normalizedName: 'POPESCU ION' })
    .returning();
  return { org, client };
}

describe('initial migration', () => {
  beforeAll(async () => {
    await truncateAll();
  });

  it('creates all 13 contract tables', async () => {
    const rows = await sqlClient`
      select table_name from information_schema.tables
      where table_schema = 'public' and table_type = 'BASE TABLE'`;
    const names = rows.map((r) => r.table_name as string);
    for (const t of CONTRACT_TABLES) {
      expect(names, `missing table ${t}`).toContain(t);
    }
  });

  it('rejects a duplicate (org_id, insurer, serie) policy', async () => {
    const { org, client } = await makeOrgAndClient();
    const base = {
      orgId: org.id,
      clientId: client.id,
      serie: 'RO/123',
      insurer: 'ALLIANZ',
      type: 'RCA',
      issueDate: '2026-07-01',
      startDate: '2026-07-02',
      expiryDate: '2027-07-01',
    };
    await testDb.insert(policies).values({ ...base });
    await expectDuplicateKey(
      testDb.insert(policies).values({ ...base, issueDate: '2026-07-05' }),
    );
  });

  it('allows the same serie in a different org (scoped uniqueness)', async () => {
    const a = await makeOrgAndClient();
    const b = await makeOrgAndClient();
    const mk = (orgId: string, clientId: string) => ({
      orgId,
      clientId,
      serie: 'SHARED/1',
      insurer: 'OMNIASIG',
      type: 'RCA',
      issueDate: '2026-07-01',
      startDate: '2026-07-02',
      expiryDate: '2027-07-01',
    });
    await testDb.insert(policies).values(mk(a.org.id, a.client.id));
    await expect(
      testDb.insert(policies).values(mk(b.org.id, b.client.id)),
    ).resolves.toBeTruthy();
  });

  it('enforces the one-running-import-per-org partial unique lock', async () => {
    const { org } = await makeOrgAndClient();
    await testDb.insert(importRuns).values({ orgId: org.id, filename: 'a.xls', status: 'running' });
    await expectDuplicateKey(
      testDb.insert(importRuns).values({ orgId: org.id, filename: 'b.xls', status: 'running' }),
    );
    await expect(
      testDb.insert(importRuns).values({ orgId: org.id, filename: 'c.xls', status: 'done' }),
    ).resolves.toBeTruthy();
  });

  it('deduplicates message events on (provider, provider_event_id)', async () => {
    const { org } = await makeOrgAndClient();
    await testDb
      .insert(messageEvents)
      .values({ orgId: org.id, provider: 'sendsms', providerEventId: 'evt-1', statusRaw: 'sent' });
    await expectDuplicateKey(
      testDb
        .insert(messageEvents)
        .values({ orgId: org.id, provider: 'sendsms', providerEventId: 'evt-1', statusRaw: 'delivered' }),
    );
  });

  it('contact phones are unique per (org_id, e164)', async () => {
    const { org } = await makeOrgAndClient();
    await testDb
      .insert(contactPhones)
      .values({ orgId: org.id, e164: '+40744000001', status: 'valid' });
    await expectDuplicateKey(
      testDb.insert(contactPhones).values({ orgId: org.id, e164: '+40744000001', status: 'suspect' }),
    );
  });

  it('callback tokens are globally unique', async () => {
    const a = await makeOrgAndClient();
    const b = await makeOrgAndClient();
    await testDb.insert(callbackTokens).values({ orgId: a.org.id, token: 'tok-unique-1' });
    await expectDuplicateKey(
      testDb.insert(callbackTokens).values({ orgId: b.org.id, token: 'tok-unique-1' }),
    );
  });
});
