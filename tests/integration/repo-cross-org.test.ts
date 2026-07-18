import { beforeEach, describe, expect, it } from 'vitest';
import { createClient } from '@/db/repo/clients';
import { createOrg } from '@/db/repo/orgs';
import { createPolicy } from '@/db/repo/policies';
import { listImportRuns, startImportRun } from '@/db/repo/imports';
import {
  cancelPendingForPolicy,
  createReminders,
  listDueOn,
} from '@/db/repo/reminders';
import { getTemplate, insertMessageEvent, listMessageEvents, upsertTemplate } from '@/db/repo/messages';
import { testDb, truncateAll } from '../helpers/db';

const SETTINGS = { offsets: [7, 1], sendWindow: { startHour: 9, endHour: 20 } };

async function seedOrgWithPolicy(name: string) {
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
  const policy = await createPolicy(org.id, testDb, {
    clientId: client.id,
    vehicleId: null,
    serie: `RO/${name}`,
    insurer: 'ALLIANZ',
    type: 'RCA',
    subtype: null,
    issueDate: '2026-07-01',
    startDate: '2026-07-02',
    expiryDate: '2027-07-01',
    sourceImportId: null,
  });
  return { org, client, policy };
}

describe('cross-org isolation for reminders/imports/messages repos (service-role path)', () => {
  beforeEach(async () => {
    await truncateAll();
  });

  it('listDueOn and cancelPendingForPolicy never touch the other org', async () => {
    const a = await seedOrgWithPolicy('A');
    const b = await seedOrgWithPolicy('B');
    await createReminders(a.org.id, testDb, [
      { policyId: a.policy.id, scheduledFor: '2026-08-01', offsetDays: 7, expirySnapshot: '2027-07-01' },
    ]);
    await createReminders(b.org.id, testDb, [
      { policyId: b.policy.id, scheduledFor: '2026-08-01', offsetDays: 7, expirySnapshot: '2027-07-01' },
    ]);
    const dueA = await listDueOn(a.org.id, testDb, '2026-08-01');
    expect(dueA).toHaveLength(1);
    expect(dueA[0].policyId).toBe(a.policy.id);
    // cross-org cancel attempt: org B id + org A policy → no-op
    expect(await cancelPendingForPolicy(b.org.id, testDb, a.policy.id)).toBe(0);
    expect(await listDueOn(a.org.id, testDb, '2026-08-01')).toHaveLength(1);
  });

  it('listImportRuns is org-scoped', async () => {
    const a = await seedOrgWithPolicy('A');
    const b = await seedOrgWithPolicy('B');
    await startImportRun(a.org.id, testDb, { filename: 'a.xls', uploadedBy: null });
    await startImportRun(b.org.id, testDb, { filename: 'b.xls', uploadedBy: null });
    const runsA = await listImportRuns(a.org.id, testDb);
    expect(runsA).toHaveLength(1);
    expect(runsA[0].filename).toBe('a.xls');
  });

  it('listMessageEvents and templates are org-scoped', async () => {
    const a = await seedOrgWithPolicy('A');
    const b = await seedOrgWithPolicy('B');
    await insertMessageEvent(a.org.id, testDb, {
      provider: 'sendsms',
      providerEventId: 'evt-a',
      providerMessageId: 'ref-a',
      statusRaw: '1',
    });
    expect(await listMessageEvents(b.org.id, testDb)).toHaveLength(0);
    await upsertTemplate(a.org.id, testDb, 'auto', 'sablon A {{salut}}');
    expect(await getTemplate(b.org.id, testDb, 'auto')).toBeNull();
    expect((await getTemplate(a.org.id, testDb, 'auto'))?.body).toBe('sablon A {{salut}}');
  });
});
