import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('@/lib/reminders/send-job', () => ({ runSendJob: vi.fn().mockResolvedValue({ orgs: [], totalDue: 0, totalProcessed: 0 }) }));
vi.mock('@/lib/messaging/types', async (orig) => ({ ...(await orig()), }));
vi.mock('@/db/repo/orgs', () => ({ listOrgs: vi.fn().mockResolvedValue([{ id: 'org-1' }]) }));
import { runSendJob } from '@/lib/reminders/send-job';
import { getStubOutbox, resetStubOutbox } from '@/lib/messaging/stub';
import { GET } from '@/app/api/cron/send/route';

function req(auth?: string) {
return new Request('http://localhost/api/cron/send', { headers: auth ? { authorization: auth } : {} });
}

describe('GET /api/cron/send', () => {
beforeEach(() => {
  process.env.CRON_SECRET = 'test-secret';
  process.env.HEALTHCHECK_PING_URL = '';
  process.env.APP_ENV = 'test';
  process.env.BALANCE_ALERT_PHONE = '';
  delete process.env.BALANCE_ALERT_THRESHOLD_EUR;
  vi.restoreAllMocks();
  vi.clearAllMocks();
  resetStubOutbox();
});

it('401 without header, 401 with wrong secret — job never runs', async () => {
  expect((await GET(req() as never)).status).toBe(401);
  expect((await GET(req('Bearer wrong') as never)).status).toBe(401);
  expect(runSendJob).not.toHaveBeenCalled();
});

it('200 with correct secret; returns job result and pings healthcheck', async () => {
  const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('ok'));
  process.env.HEALTHCHECK_PING_URL = 'https://hc-ping.example/uuid';
  const res = await GET(req('Bearer test-secret') as never);
  expect(res.status).toBe(200);
  expect(await res.json()).toEqual({ orgs: [], totalDue: 0, totalProcessed: 0, balanceAlert: null });
  expect(runSendJob).toHaveBeenCalledTimes(1);
  expect(fetchSpy).toHaveBeenCalledWith('https://hc-ping.example/uuid', expect.anything());
});

it('healthcheck failure does NOT fail the response', async () => {
  vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('down'));
  process.env.HEALTHCHECK_PING_URL = 'https://hc-ping.example/uuid';
  const res = await GET(req('Bearer test-secret') as never);
  expect(res.status).toBe(200);
});

function balanceFetch(balance: number) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const url = String(input);
    if (url.includes('user_get_balance')) {
      return new Response(JSON.stringify({ status: 0, message: 'OK', details: balance }));
    }
    return new Response('ok');
  });
}

it('sends a low-balance SMS to BALANCE_ALERT_PHONE when the balance is under 3 EUR', async () => {
  process.env.SENDSMS_USERNAME = 'u';
  process.env.SENDSMS_API_KEY = 'k';
  process.env.BALANCE_ALERT_PHONE = '+40739922642';
  balanceFetch(2.4);
  const res = await GET(req('Bearer test-secret') as never);
  expect(res.status).toBe(200);
  expect((await res.json()).balanceAlert).toEqual({ alerted: true });
  const alerts = getStubOutbox().filter(r => r.msg.to === '+40739922642');
  expect(alerts).toHaveLength(1);
  expect(alerts[0].msg.text).toContain('2.40 EUR');
});

it('does not alert when the balance is at or above the threshold', async () => {
  process.env.SENDSMS_USERNAME = 'u';
  process.env.SENDSMS_API_KEY = 'k';
  process.env.BALANCE_ALERT_PHONE = '+40739922642';
  balanceFetch(9.69);
  const res = await GET(req('Bearer test-secret') as never);
  expect((await res.json()).balanceAlert).toEqual({ alerted: false });
  expect(getStubOutbox()).toHaveLength(0);
});

it('a failing balance API does NOT fail the cron', async () => {
  process.env.SENDSMS_USERNAME = 'u';
  process.env.SENDSMS_API_KEY = 'k';
  process.env.BALANCE_ALERT_PHONE = '+40739922642';
  vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('down'));
  const res = await GET(req('Bearer test-secret') as never);
  expect(res.status).toBe(200);
  expect((await res.json()).balanceAlert.alerted).toBe(false);
  expect(getStubOutbox()).toHaveLength(0);
});
});
