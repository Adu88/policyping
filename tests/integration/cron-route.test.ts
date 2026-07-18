import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('@/lib/reminders/send-job', () => ({ runSendJob: vi.fn().mockResolvedValue({ orgs: [], totalDue: 0, totalProcessed: 0 }) }));
vi.mock('@/lib/messaging/types', async (orig) => ({ ...(await orig()), }));
import { runSendJob } from '@/lib/reminders/send-job';
import { GET } from '@/app/api/cron/send/route';

function req(auth?: string) {
return new Request('http://localhost/api/cron/send', { headers: auth ? { authorization: auth } : {} });
}

describe('GET /api/cron/send', () => {
beforeEach(() => {
  process.env.CRON_SECRET = 'test-secret';
  process.env.HEALTHCHECK_PING_URL = '';
  process.env.APP_ENV = 'test';
  vi.clearAllMocks();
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
  expect(await res.json()).toEqual({ orgs: [], totalDue: 0, totalProcessed: 0 });
  expect(runSendJob).toHaveBeenCalledTimes(1);
  expect(fetchSpy).toHaveBeenCalledWith('https://hc-ping.example/uuid', expect.anything());
});

it('healthcheck failure does NOT fail the response', async () => {
  vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('down'));
  process.env.HEALTHCHECK_PING_URL = 'https://hc-ping.example/uuid';
  const res = await GET(req('Bearer test-secret') as never);
  expect(res.status).toBe(200);
});
});
