import { beforeEach, describe, expect, it } from 'vitest';
import { createClient } from '@/db/repo/clients';
import {
  finishImportRun,
  getLatestImportRun,
  listImportRuns,
  startImportRun,
} from '@/db/repo/imports';
import {
  getCallbackToken,
  getOrgIdByCallbackToken,
  getTemplate,
  insertMessageEvent,
  listMessageEvents,
  setCallbackToken,
  upsertTemplate,
} from '@/db/repo/messages';
import { createOrg } from '@/db/repo/orgs';
import { createPolicy } from '@/db/repo/policies';
import {
  cancelPendingForPolicy,
  createReminders,
  listDueOn,
  listPendingByPolicy,
  updateReminderStatus,
} from '@/db/repo/reminders';
import { testDb, truncateAll } from '../helpers/db';

const SETTINGS = { offsets: [7, 1], sendWindow: { startHour: 9, endHour: 20 } };

// drizzle-orm >=0.44 wraps PostgresError: "duplicate key value" lives in error.cause.
async function expectDuplicateKey(p: Promise<unknown>): Promise<void> {
  await expect(p).rejects.toSatisfy((e: unknown) => {
    const err = e as Error & { cause?: Error };
    return /duplicate key value/.test(err.cause?.message ?? err.message);
  });
}

async function makeOrgWithPolicy(name: string, serie: string) {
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
    serie,
    insurer: 'ALLIANZ',
    type: 'RCA',
    subtype: null,
    issueDate: '2026-07-01',
    startDate: '2026-07-02',
    expiryDate: '2026-08-15',
    sourceImportId: null,
  });
  return { org, client, policy };
}

describe('reminders repo', () => {
  beforeEach(async () => {
    await truncateAll();
  });

  it('createReminders inserts drafts with pending status and 0 attempts', async () => {
    const { org, policy } = await makeOrgWithPolicy('A', 'RO/1');
    const rows = await createReminders(org.id, testDb, [
      { policyId: policy.id, scheduledFor: '2026-08-08', offsetDays: 7, expirySnapshot: '2026-08-15' },
      { policyId: policy.id, scheduledFor: '2026-08-14', offsetDays: 1, expirySnapshot: '2026-08-15' },
    ]);
    expect(rows).toHaveLength(2);
    expect(rows.every((r) => r.status === 'pending' && r.attempts === 0)).toBe(true);
  });

  it('createReminders with an empty draft list is a no-op', async () => {
    const { org } = await makeOrgWithPolicy('A', 'RO/1');
    expect(await createReminders(org.id, testDb, [])).toEqual([]);
  });

  it('listDueOn returns pending reminders scheduled on or before the date', async () => {
    const { org, policy } = await makeOrgWithPolicy('A', 'RO/1');
    await createReminders(org.id, testDb, [
      { policyId: policy.id, scheduledFor: '2026-08-08', offsetDays: 7, expirySnapshot: '2026-08-15' },
      { policyId: policy.id, scheduledFor: '2026-08-14', offsetDays: 1, expirySnapshot: '2026-08-15' },
    ]);
    const due = await listDueOn(org.id, testDb, '2026-08-08');
    expect(due).toHaveLength(1);
    expect(due[0].offsetDays).toBe(7);
  });

  it('cancelPendingForPolicy cancels only pending rows and reports the count', async () => {
    const { org, policy } = await makeOrgWithPolicy('A', 'RO/1');
    const [r1] = await createReminders(org.id, testDb, [
      { policyId: policy.id, scheduledFor: '2026-08-08', offsetDays: 7, expirySnapshot: '2026-08-15' },
      { policyId: policy.id, scheduledFor: '2026-08-14', offsetDays: 1, expirySnapshot: '2026-08-15' },
    ]);
    await updateReminderStatus(org.id, testDb, r1.id, { status: 'sent', sentAt: new Date() });
    expect(await cancelPendingForPolicy(org.id, testDb, policy.id)).toBe(1);
    const pending = await listPendingByPolicy(org.id, testDb, policy.id);
    expect(pending).toHaveLength(0);
  });

  it('updateReminderStatus patches fields and is a cross-org no-op', async () => {
    const a = await makeOrgWithPolicy('A', 'RO/1');
    const b = await makeOrgWithPolicy('B', 'RO/2');
    const [reminder] = await createReminders(a.org.id, testDb, [
      { policyId: a.policy.id, scheduledFor: '2026-08-08', offsetDays: 7, expirySnapshot: '2026-08-15' },
    ]);
    expect(
      await updateReminderStatus(b.org.id, testDb, reminder.id, { status: 'skipped', skipReason: 'suppressed' }),
    ).toBe(0);
    expect(
      await updateReminderStatus(a.org.id, testDb, reminder.id, {
        status: 'skipped',
        skipReason: 'suppressed',
      }),
    ).toBe(1);
    const due = await listDueOn(a.org.id, testDb, '2026-08-08');
    expect(due).toHaveLength(0);
  });
});

describe('imports repo', () => {
  beforeEach(async () => {
    await truncateAll();
  });

  it('startImportRun opens a running run; a second concurrent run is blocked', async () => {
    const { org } = await makeOrgWithPolicy('A', 'RO/1');
    const run = await startImportRun(org.id, testDb, { filename: 'raport.xls', uploadedBy: null });
    expect(run.status).toBe('running');
    await expectDuplicateKey(
      startImportRun(org.id, testDb, { filename: 'concurrent.xls', uploadedBy: null }),
    );
  });

  it('the running lock is per-org', async () => {
    const a = await makeOrgWithPolicy('A', 'RO/1');
    const b = await makeOrgWithPolicy('B', 'RO/2');
    await startImportRun(a.org.id, testDb, { filename: 'a.xls', uploadedBy: null });
    await expect(
      startImportRun(b.org.id, testDb, { filename: 'b.xls', uploadedBy: null }),
    ).resolves.toBeTruthy();
  });

  it('finishImportRun releases the lock and getLatestImportRun sees the newest run', async () => {
    const { org } = await makeOrgWithPolicy('A', 'RO/1');
    const first = await startImportRun(org.id, testDb, { filename: 'first.xls', uploadedBy: null });
    expect(
      await finishImportRun(org.id, testDb, first.id, {
        status: 'done',
        counts: { new: 87, updated: 3 },
        rejects: [],
        report: { headline: '87 noi, 3 actualizate' },
      }),
    ).toBe(1);
    const second = await startImportRun(org.id, testDb, { filename: 'second.xls', uploadedBy: null });
    await finishImportRun(org.id, testDb, second.id, {
      status: 'failed',
      counts: null,
      rejects: [],
      report: null,
    });
    const latest = await getLatestImportRun(org.id, testDb);
    expect(latest?.filename).toBe('second.xls');
    expect(await listImportRuns(org.id, testDb)).toHaveLength(2);
  });

  it('finishImportRun is a cross-org no-op', async () => {
    const a = await makeOrgWithPolicy('A', 'RO/1');
    const b = await makeOrgWithPolicy('B', 'RO/2');
    const run = await startImportRun(a.org.id, testDb, { filename: 'a.xls', uploadedBy: null });
    expect(
      await finishImportRun(b.org.id, testDb, run.id, {
        status: 'done',
        counts: null,
        rejects: [],
        report: null,
      }),
    ).toBe(0);
    expect((await getLatestImportRun(a.org.id, testDb))?.status).toBe('running');
  });
});

describe('messages repo', () => {
  beforeEach(async () => {
    await truncateAll();
  });

  it('insertMessageEvent is idempotent on (provider, provider_event_id)', async () => {
    const { org } = await makeOrgWithPolicy('A', 'RO/1');
    const first = await insertMessageEvent(org.id, testDb, {
      provider: 'sendsms',
      providerEventId: 'evt-100',
      providerMessageId: 'msg-1',
      statusRaw: 'delivered',
    });
    const dup = await insertMessageEvent(org.id, testDb, {
      provider: 'sendsms',
      providerEventId: 'evt-100',
      providerMessageId: 'msg-1',
      statusRaw: 'delivered',
    });
    expect(first.inserted).toBe(true);
    expect(dup.inserted).toBe(false);
    expect(await listMessageEvents(org.id, testDb)).toHaveLength(1);
  });

  it('upsertTemplate inserts then replaces the body per (org, variant)', async () => {
    const { org } = await makeOrgWithPolicy('A', 'RO/1');
    await upsertTemplate(org.id, testDb, 'auto', 'v1');
    await upsertTemplate(org.id, testDb, 'auto', 'v2');
    await upsertTemplate(org.id, testDb, 'non_auto', 'other');
    expect((await getTemplate(org.id, testDb, 'auto'))?.body).toBe('v2');
    expect((await getTemplate(org.id, testDb, 'non_auto'))?.body).toBe('other');
  });

  it('getTemplate returns null when the org has no such variant', async () => {
    const { org } = await makeOrgWithPolicy('A', 'RO/1');
    expect(await getTemplate(org.id, testDb, 'auto')).toBeNull();
  });

  it('callback token set/get/reverse-lookup round-trip', async () => {
    const a = await makeOrgWithPolicy('A', 'RO/1');
    const b = await makeOrgWithPolicy('B', 'RO/2');
    await setCallbackToken(a.org.id, testDb, 'token-org-a-0123456789abcdef');
    await setCallbackToken(b.org.id, testDb, 'token-org-b-0123456789abcdef');
    expect(await getCallbackToken(a.org.id, testDb)).toBe('token-org-a-0123456789abcdef');
    expect(await getOrgIdByCallbackToken(testDb, 'token-org-b-0123456789abcdef')).toBe(b.org.id);
    expect(await getOrgIdByCallbackToken(testDb, 'unknown')).toBeNull();
  });

  it('setCallbackToken rotates an existing token in place', async () => {
    const { org } = await makeOrgWithPolicy('A', 'RO/1');
    await setCallbackToken(org.id, testDb, 'token-before');
    await setCallbackToken(org.id, testDb, 'token-after');
    expect(await getCallbackToken(org.id, testDb)).toBe('token-after');
    expect(await getOrgIdByCallbackToken(testDb, 'token-before')).toBeNull();
  });
});
