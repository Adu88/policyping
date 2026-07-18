export type OutboundSms = {
to: string; // E.164 with leading +40
text: string;
orgId: string;
reminderIds: string[]; // one coalesced SMS may cover several reminders
};

export type SendResult =
| { ok: true; providerMessageId: string; parts: number }
| { ok: false; error: string; retryable: boolean };

export interface MessageSender {
send(msg: OutboundSms): Promise<SendResult>;
}

import { StubSender } from './stub';
import { SendSmsRoSender } from './sendsms';

/**
 * HARD RULE (spec §12): anything but exactly APP_ENV === 'production' gets the
 * stub — no real SMS from dev, test or preview deployments, ever.
 * In production, missing provider configuration fails fast with a thrown
 * error instead of silently degrading.
 */
export function getSender(env: { APP_ENV: string }): MessageSender {
if (env.APP_ENV !== 'production') {
  return new StubSender();
}
const username = process.env.SENDSMS_USERNAME;
const apiKey = process.env.SENDSMS_API_KEY;
const appBaseUrl = process.env.APP_BASE_URL;
if (!username) {
  throw new Error('getSender: SENDSMS_USERNAME must be set in production');
}
if (!apiKey) {
  throw new Error('getSender: SENDSMS_API_KEY must be set in production');
}
if (!appBaseUrl) {
  throw new Error('getSender: APP_BASE_URL must be set in production');
}
return new SendSmsRoSender({
  username,
  apiKey,
  appBaseUrl,
  // Lazy import keeps the stub path (dev/test) free of DB module loading.
  resolveCallbackToken: async (orgId: string) => {
    const [{ getCallbackToken }, { getServiceDb }] = await Promise.all([
      import('@/db/repo/messages'),
      import('@/db/client'),
    ]);
    const token = await getCallbackToken(orgId, getServiceDb());
    if (token === null) throw new Error(`no callback token for org ${orgId}`);
    return token;
  },
});
}
