import { describe, expect, it, vi } from 'vitest';
import { fetchSendSmsBalance, sendSmsCredsFromEnv } from './balance';
import { SENDSMS_JSON_ENDPOINT } from './sendsms';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

const CREDS = { username: 'testuser', apiKey: 'testkey' };

describe('fetchSendSmsBalance', () => {
  it('calls user_get_balance and returns the numeric balance', async () => {
    const fetchMock = vi.fn(async () =>
      jsonResponse({ status: 0, message: 'OK', details: 9.69324, run_time: 0.005 }),
    );
    const result = await fetchSendSmsBalance({ ...CREDS, fetchImpl: fetchMock });

    const calledUrl = new URL((fetchMock.mock.calls[0] as unknown as [string])[0]);
    expect(`${calledUrl.origin}${calledUrl.pathname}`).toBe(SENDSMS_JSON_ENDPOINT);
    expect(calledUrl.searchParams.get('action')).toBe('user_get_balance');
    expect(calledUrl.searchParams.get('username')).toBe('testuser');
    expect(calledUrl.searchParams.get('password')).toBe('testkey');
    expect(result).toEqual({ ok: true, balance: 9.69324 });
  });

  it('accepts a numeric string balance', async () => {
    const fetchMock = vi.fn(async () => jsonResponse({ status: 0, message: 'OK', details: '2.5' }));
    const result = await fetchSendSmsBalance({ ...CREDS, fetchImpl: fetchMock });
    expect(result).toEqual({ ok: true, balance: 2.5 });
  });

  it('reports an auth failure (negative status) as an error', async () => {
    const fetchMock = vi.fn(async () => jsonResponse({ status: -8, message: 'Authentication failure' }));
    const result = await fetchSendSmsBalance({ ...CREDS, fetchImpl: fetchMock });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toContain('-8');
  });

  it('reports a non-numeric balance as an error', async () => {
    const fetchMock = vi.fn(async () => jsonResponse({ status: 0, message: 'OK', details: 'n/a' }));
    const result = await fetchSendSmsBalance({ ...CREDS, fetchImpl: fetchMock });
    expect(result.ok).toBe(false);
  });

  it('reports HTTP and network failures without throwing', async () => {
    const http = vi.fn(async () => new Response('down', { status: 503 }));
    const httpResult = await fetchSendSmsBalance({ ...CREDS, fetchImpl: http });
    expect(httpResult).toEqual({ ok: false, error: 'sendsms balance: HTTP 503' });

    const net = vi.fn(async () => {
      throw new Error('ECONNRESET');
    });
    const netResult = await fetchSendSmsBalance({ ...CREDS, fetchImpl: net });
    expect(netResult.ok).toBe(false);
    if (netResult.ok) return;
    expect(netResult.error).toContain('ECONNRESET');
  });
});

describe('fetchSendSmsBalance timeout', () => {
  it('aborts a hung request and reports it as an error', async () => {
    const hung = vi.fn(
      (_url: string, init: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init.signal?.addEventListener('abort', () => reject(new Error('aborted by timeout')));
        }),
    );
    const result = await fetchSendSmsBalance({ ...CREDS, fetchImpl: hung, timeoutMs: 20 });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toContain('aborted');
  });
});

describe('sendSmsCredsFromEnv', () => {
  it('returns creds only when both env vars are set', () => {
    expect(sendSmsCredsFromEnv({ SENDSMS_USERNAME: 'u', SENDSMS_API_KEY: 'k' })).toEqual({
      username: 'u',
      apiKey: 'k',
    });
    expect(sendSmsCredsFromEnv({ SENDSMS_USERNAME: 'u' })).toBeNull();
    expect(sendSmsCredsFromEnv({ SENDSMS_USERNAME: '', SENDSMS_API_KEY: 'k' })).toBeNull();
  });
});
