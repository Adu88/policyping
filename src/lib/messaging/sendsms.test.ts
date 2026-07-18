import { describe, expect, it, vi } from 'vitest';
import { SENDSMS_JSON_ENDPOINT, SENDSMS_REPORT_MASK, SendSmsRoSender } from './sendsms';
import type { OutboundSms } from './types';

const MSG: OutboundSms = {
to: '+40722123456',
text: 'Polița RCA pentru AG15MVO expiră pe 06.09.2026',
orgId: 'org-1',
reminderIds: ['rem-1', 'rem-2'],
};

function jsonResponse(body: unknown, status = 200): Response {
return new Response(JSON.stringify(body), {
  status,
  headers: { 'content-type': 'application/json' },
});
}

function makeSender(fetchImpl: typeof fetch): SendSmsRoSender {
return new SendSmsRoSender({
  username: 'testuser',
  apiKey: 'testkey',
  appBaseUrl: 'https://policyping.example.com',
  resolveCallbackToken: async () => 'tok-org1',
  fetchImpl,
});
}

describe('SendSmsRoSender happy path', () => {
it('sends via GET to the JSON endpoint with the documented parameters', async () => {
  const fetchMock = vi.fn(async () =>
    jsonResponse({ status: 1, message: 'Sent', details: 'prov-uuid-1', duplicates_sent: 0 }),
  );
  const sender = makeSender(fetchMock as unknown as typeof fetch);
  const result = await sender.send(MSG);

  expect(fetchMock).toHaveBeenCalledTimes(1);
  const calledUrl = new URL(fetchMock.mock.calls[0][0] as string);
  expect(`${calledUrl.origin}${calledUrl.pathname}`).toBe(SENDSMS_JSON_ENDPOINT);
  const p = calledUrl.searchParams;
  expect(p.get('action')).toBe('message_send');
  expect(p.get('username')).toBe('testuser');
  expect(p.get('password')).toBe('testkey');
  expect(p.get('to')).toBe('40722123456'); // E.164 WITHOUT '+', per docs
  expect(p.get('text')).toBe('Polita RCA pentru AG15MVO expira pe 06.09.2026'); // transliterated
  expect(p.get('report_mask')).toBe(String(SENDSMS_REPORT_MASK));

  const reportUrl = p.get('report_url');
  expect(reportUrl).not.toBeNull();
  expect(
    reportUrl!.startsWith('https://policyping.example.com/api/callbacks/sms/tok-org1?ref='),
  ).toBe(true);
  expect(reportUrl!.endsWith('&status=%d')).toBe(true); // %d = provider-side status placeholder

  expect(result.ok).toBe(true);
  if (!result.ok) return;
  const refMatch = reportUrl!.match(/[?&]ref=([0-9a-f-]{36})/);
  expect(refMatch).not.toBeNull();
  // providerMessageId is OUR ref (the only value the DLR can carry back),
  // not the provider uuid from "details".
  expect(result.providerMessageId).toBe(refMatch![1]);
  expect(result.parts).toBe(1);
});

it('reports parts for multi-segment messages', async () => {
  const fetchMock = vi.fn(async () =>
    jsonResponse({ status: 1, message: 'Sent', details: 'prov-uuid-2', duplicates_sent: 0 }),
  );
  const sender = makeSender(fetchMock as unknown as typeof fetch);
  const result = await sender.send({ ...MSG, text: 'A'.repeat(200) });
  expect(result.ok).toBe(true);
  if (!result.ok) return;
  expect(result.parts).toBe(2); // 200 GSM-7 chars -> 2 concatenated segments
});

it('rejects non-+40 recipients without calling the API', async () => {
  const fetchMock = vi.fn();
  const sender = makeSender(fetchMock as unknown as typeof fetch);
  const result = await sender.send({ ...MSG, to: '0722123456' });
  expect(result.ok).toBe(false);
  if (result.ok) return;
  expect(result.retryable).toBe(false);
  expect(fetchMock).not.toHaveBeenCalled();
});

it('rejects empty text without calling the API', async () => {
  const fetchMock = vi.fn();
  const sender = makeSender(fetchMock as unknown as typeof fetch);
  const result = await sender.send({ ...MSG, text: '   ' });
  expect(result.ok).toBe(false);
  if (result.ok) return;
  expect(result.retryable).toBe(false);
  expect(fetchMock).not.toHaveBeenCalled();
});
});
