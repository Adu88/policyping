import { SENDSMS_JSON_ENDPOINT } from './sendsms';

/**
 * sendSMS.ro account balance via action=user_get_balance.
 * Verified live 2026-10-06: {"status":0,"message":"OK","details":9.69324,...}
 * - read-only, non-billable, rate-limited to ~10 calls/min -> callers cache.
 * - "details" is the balance in EUR; negative status = error (-8 auth failure).
 */
export type SendSmsCreds = { username: string; apiKey: string };

export type BalanceResult = { ok: true; balance: number } | { ok: false; error: string };

export type FetchBalanceOptions = SendSmsCreds & {
  endpoint?: string;
  fetchImpl?: (url: string, init: RequestInit) => Promise<Response>;
  timeoutMs?: number;
};

// A hung provider must not stall the dashboard header or the daily cron.
export const BALANCE_TIMEOUT_MS = 5000;

export function sendSmsCredsFromEnv(env: Record<string, string | undefined>): SendSmsCreds | null {
  const username = env.SENDSMS_USERNAME;
  const apiKey = env.SENDSMS_API_KEY;
  if (!username || !apiKey) return null;
  return { username, apiKey };
}

export async function fetchSendSmsBalance(opts: FetchBalanceOptions): Promise<BalanceResult> {
  const params = new URLSearchParams({
    action: 'user_get_balance',
    username: opts.username,
    password: opts.apiKey,
  });
  const url = `${opts.endpoint ?? SENDSMS_JSON_ENDPOINT}?${params.toString()}`;
  const fetchImpl = opts.fetchImpl ?? fetch;

  let res: Response;
  try {
    res = await fetchImpl(url, { signal: AbortSignal.timeout(opts.timeoutMs ?? BALANCE_TIMEOUT_MS) });
  } catch (e) {
    return { ok: false, error: `sendsms balance: network error: ${(e as Error).message}` };
  }
  if (!res.ok) return { ok: false, error: `sendsms balance: HTTP ${res.status}` };

  let body: { status?: number; message?: string; details?: unknown };
  try {
    body = (await res.json()) as { status?: number; message?: string; details?: unknown };
  } catch {
    return { ok: false, error: 'sendsms balance: invalid JSON response' };
  }

  if (typeof body.status !== 'number' || body.status < 0) {
    return {
      ok: false,
      error: `sendsms balance: API status ${body.status ?? 'missing'} (${body.message ?? 'no message'})`,
    };
  }
  const balance = typeof body.details === 'string' ? Number(body.details) : body.details;
  if (typeof balance !== 'number' || !Number.isFinite(balance)) {
    return { ok: false, error: 'sendsms balance: non-numeric balance in response' };
  }
  return { ok: true, balance };
}
