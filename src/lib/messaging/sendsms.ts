import { randomUUID } from 'node:crypto';
import { smsSegments, transliterateForSms } from '@/lib/sms-encoding';
import type { MessageSender, OutboundSms, SendResult } from './types';

/**
 * sendSMS.ro JSON API adapter.
 * API facts verified live 2026-07-18 against https://www.sendsms.ro/api/:
 * - GET https://api.sendsms.ro/json?action=message_send&username=..&password=..
 *   &to=40XXXXXXXXX&text=..&report_mask=19&report_url=..
 * - "password" accepts the API key; "to" is E.164 WITHOUT the leading '+'.
 * - Success: {"status":1,"message":"Sent","details":"<uuid>","duplicates_sent":0}.
 * - Errors: -1 no action, -2 unknown action, -4 missing parameter,
 *   -8 authentication failure, -32 routing error, -64 out of credit.
 * - report_url supports ONLY the %d placeholder (status code); no message-id
 *   placeholder exists, so we embed our own ref=<uuid> for DLR correlation and
 *   return that ref as providerMessageId (the provider uuid is only logged).
 * - message_send returns no parts/cost fields -> parts computed locally.
 * - Duplicate filter: identical recipient+text capped at 10 per 2h. Our retry
 *   cap is 3 (spec §8) so the filter never triggers legitimately; we do NOT
 *   pass ignore_filter, keeping it as a safety net against send-loop bugs.
 * - "from" omitted on purpose: MVP uses the provider short code (spec §9).
 */
export const SENDSMS_JSON_ENDPOINT = 'https://api.sendsms.ro/json';

// 19 = 1 (delivered) + 2 (undelivered) + 16 (failed at network)
export const SENDSMS_REPORT_MASK = 19;

export type SendSmsRoConfig = {
username: string;
apiKey: string;
/** Public origin of this deployment, e.g. https://policyping.vercel.app (env APP_BASE_URL). */
appBaseUrl: string;
/** Looks up the per-org DLR token (callback_tokens table). Injected to keep this module DB-free. */
resolveCallbackToken: (orgId: string) => Promise<string>;
endpoint?: string;
fetchImpl?: typeof fetch;
};

const E164_RO = /^\+40\d{9}$/;

// -64 (out of credit) is intentionally NOT here: a later cron run after a
// top-up should retry it. Everything in this set is a permanent request defect.
const NON_RETRYABLE_API_STATUSES = new Set([-1, -2, -4, -8, -32]);

export class SendSmsRoSender implements MessageSender {
constructor(private readonly cfg: SendSmsRoConfig) {}

async send(msg: OutboundSms): Promise<SendResult> {
  if (!E164_RO.test(msg.to)) {
    return {
      ok: false,
      error: `sendsms: invalid recipient "${msg.to}" (expected +40XXXXXXXXX)`,
      retryable: false,
    };
  }
  const text = transliterateForSms(msg.text);
  if (text.trim() === '') {
    return { ok: false, error: 'sendsms: empty message text', retryable: false };
  }
  const seg = smsSegments(text);

  let token: string;
  try {
    token = await this.cfg.resolveCallbackToken(msg.orgId);
  } catch (e) {
    return {
      ok: false,
      error: `sendsms: callback token lookup failed: ${(e as Error).message}`,
      retryable: true,
    };
  }

  const clientRef = randomUUID();
  // %d is replaced by sendSMS.ro with the DLR status code; ref correlates
  // the callback with our reminder rows (reminders.provider_message_id).
  const reportUrl = `${this.cfg.appBaseUrl}/api/callbacks/sms/${token}?ref=${clientRef}&status=%d`;

  const params = new URLSearchParams({
    action: 'message_send',
    username: this.cfg.username,
    password: this.cfg.apiKey,
    to: msg.to.slice(1), // strip '+': docs require 40727363767 form
    text,
    report_mask: String(SENDSMS_REPORT_MASK),
    report_url: reportUrl,
  });
  const url = `${this.cfg.endpoint ?? SENDSMS_JSON_ENDPOINT}?${params.toString()}`;
  const fetchImpl = this.cfg.fetchImpl ?? fetch;

  let res: Response;
  try {
    res = await fetchImpl(url);
  } catch (e) {
    return {
      ok: false,
      error: `sendsms: network error: ${(e as Error).message}`,
      retryable: true,
    };
  }
  if (!res.ok) {
    return { ok: false, error: `sendsms: HTTP ${res.status}`, retryable: true };
  }

  let body: { status?: number; message?: string; details?: string };
  try {
    body = (await res.json()) as { status?: number; message?: string; details?: string };
  } catch {
    return { ok: false, error: 'sendsms: invalid JSON response', retryable: true };
  }

  if (body.status === 1) {
    // message_send carries no parts/cost -> parts computed locally above.
    console.info(
      `[sendsms] sent ref=${clientRef} provider_uuid=${body.details ?? 'n/a'} parts=${seg.segments} to=${msg.to}`,
    );
    return { ok: true, providerMessageId: clientRef, parts: seg.segments };
  }

  const status = body.status ?? 0;
  return {
    ok: false,
    error: `sendsms: API status ${status} (${body.message ?? 'no message'})`,
    retryable: !NON_RETRYABLE_API_STATUSES.has(status),
  };
}
}
