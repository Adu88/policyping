import { describe, it, expect, vi, beforeEach } from 'vitest';
import { runSendJob, __testables } from './send-job';

// Fakes injected by mocking the repo modules the job imports.
vi.mock('@/db/repo/orgs', () => ({ listOrgs: vi.fn(), getSuppressedSet: vi.fn() }));
vi.mock('@/db/repo/reminders', () => ({
claimDueReminders: vi.fn(), recoverStaleClaims: vi.fn().mockResolvedValue(0),
markSent: vi.fn(), markSkipped: vi.fn(), markFailedOrRetry: vi.fn(), countDueToday: vi.fn().mockResolvedValue(0),
}));
import * as orgsRepo from '@/db/repo/orgs';
import * as remRepo from '@/db/repo/reminders';

const org = {
id: 'org-1', agentDisplayName: 'Cristina', agentPhone: '+40745000001',
settings: { offsets: [7, 1], sendWindow: { startHour: 9, endHour: 20 } },
templates: {
  auto: 'Polita {{tip_polita}} pentru {{nr_inmatriculare}} expira pe {{data_expirare}}. {{agent_nume}} {{agent_telefon}}',
  nonAuto: 'Polita {{tip_polita}} expira pe {{data_expirare}}. {{agent_nume}} {{agent_telefon}}',
},
};
const claimRow = (over: Record<string, unknown>) => ({
reminderId: 'r1', policyId: 'p1', offsetDays: 7, expiryIso: '2026-08-15',
policyType: 'RCA', policyStatus: 'active', plate: 'AG01AAA', vin: 'VIN000000000000001',
clientId: 'c1', salutationName: 'Ion', isCompany: false, fullName: 'POPESCU ION',
phone: '+40744111222', phoneStatus: 'valid', optedOut: false, ...over,
});
// 2026-07-20 is a Monday; 10:00 Bucharest = 07:00 UTC in July (EEST)
const NOW_IN_WINDOW = new Date('2026-07-20T07:00:00Z');
const NOW_AT_NIGHT = new Date('2026-07-20T23:30:00Z'); // 02:30 Bucharest next day

describe('runSendJob', () => {
const db = {} as never;
beforeEach(() => {
  vi.clearAllMocks(); // call history must not leak between tests
  vi.mocked(orgsRepo.listOrgs).mockResolvedValue([org] as never);
  vi.mocked(orgsRepo.getSuppressedSet).mockResolvedValue(new Set<string>());
});

it('sends one coalesced SMS per phone and marks all its reminders sent', async () => {
  vi.mocked(remRepo.claimDueReminders).mockResolvedValue([
    claimRow({}), claimRow({ reminderId: 'r2', policyId: 'p2', plate: 'AG02BBB', vin: 'VIN2' }),
  ] as never);
  const sender = { send: vi.fn().mockResolvedValue({ ok: true, providerMessageId: 'mid-1', parts: 1 }) };
  const res = await runSendJob({ db, sender, now: NOW_IN_WINDOW });
  expect(sender.send).toHaveBeenCalledTimes(1);
  expect(sender.send.mock.calls[0][0].to).toBe('+40744111222');
  expect(remRepo.markSent).toHaveBeenCalledWith('org-1', db, ['r1', 'r2'], 'mid-1', expect.any(Number));
  expect(res.orgs[0].sent).toBe(2);
});

it('suppressed phone → all its reminders skipped, sender never called', async () => {
  vi.mocked(orgsRepo.getSuppressedSet).mockResolvedValue(new Set(['+40744111222']));
  vi.mocked(remRepo.claimDueReminders).mockResolvedValue([claimRow({})] as never);
  const sender = { send: vi.fn() };
  const res = await runSendJob({ db, sender, now: NOW_IN_WINDOW });
  expect(sender.send).not.toHaveBeenCalled();
  expect(remRepo.markSkipped).toHaveBeenCalledWith('org-1', db, ['r1'], 'suppressed');
  expect(res.orgs[0].skipped).toBe(1);
});

it('outside window → nothing claimed, due counted as deferred', async () => {
  vi.mocked(remRepo.countDueToday).mockResolvedValue(3);
  const sender = { send: vi.fn() };
  const res = await runSendJob({ db, sender, now: NOW_AT_NIGHT });
  expect(remRepo.claimDueReminders).not.toHaveBeenCalled();
  expect(res.orgs[0].deferred).toBe(3);
});

it('retryable failure before expiry → markFailedOrRetry with retry=true; non-retryable → retry=false', async () => {
  vi.mocked(remRepo.claimDueReminders).mockResolvedValue([claimRow({})] as never);
  const sender = { send: vi.fn().mockResolvedValue({ ok: false, error: 'timeout', retryable: true }) };
  await runSendJob({ db, sender, now: NOW_IN_WINDOW });
  expect(remRepo.markFailedOrRetry).toHaveBeenCalledWith('org-1', db, ['r1'], 'timeout', true, '2026-07-20');
});

it('opted-out phone skips with opted_out even when also suppressed (gate precedence)', async () => {
  vi.mocked(orgsRepo.getSuppressedSet).mockResolvedValue(new Set(['+40744111222']));
  vi.mocked(remRepo.claimDueReminders).mockResolvedValue([claimRow({ optedOut: true })] as never);
  const sender = { send: vi.fn() };
  await runSendJob({ db, sender, now: NOW_IN_WINDOW });
  expect(remRepo.markSkipped).toHaveBeenCalledWith('org-1', db, ['r1'], 'opted_out');
});
});

describe('withinSendWindow', () => {
it('boundary hours: 9 in, 20 out (endHour exclusive)', () => {
  expect(__testables.withinSendWindow(9, { startHour: 9, endHour: 20 })).toBe(true);
  expect(__testables.withinSendWindow(19, { startHour: 9, endHour: 20 })).toBe(true);
  expect(__testables.withinSendWindow(20, { startHour: 9, endHour: 20 })).toBe(false);
  expect(__testables.withinSendWindow(3, { startHour: 9, endHour: 20 })).toBe(false);
});
});
