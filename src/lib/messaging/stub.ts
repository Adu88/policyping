import { randomUUID } from 'node:crypto';
import { smsSegments, transliterateForSms } from '@/lib/sms-encoding';
import type { MessageSender, OutboundSms, SendResult } from './types';

export type StubRecord = { msg: OutboundSms; result: SendResult; at: Date };

// Module-level recorder: dev/test inspection surface for "what would have been sent".
const outbox: StubRecord[] = [];

export function getStubOutbox(): readonly StubRecord[] {
return outbox;
}

export function resetStubOutbox(): void {
outbox.length = 0;
}

const E164_RO = /^\+40\d{9}$/;

/**
 * Non-production sender (spec §12 hard rule: APP_ENV !== 'production' never
 * touches the real gateway). Mirrors the real adapter's validation and parts
 * computation so dev/test behavior matches production shape.
 */
export class StubSender implements MessageSender {
async send(msg: OutboundSms): Promise<SendResult> {
  if (!E164_RO.test(msg.to)) {
    const result: SendResult = {
      ok: false,
      error: `stub: invalid recipient "${msg.to}" (expected +40XXXXXXXXX)`,
      retryable: false,
    };
    outbox.push({ msg, result, at: new Date() });
    return result;
  }
  const text = transliterateForSms(msg.text);
  if (text.trim() === '') {
    const result: SendResult = {
      ok: false,
      error: 'stub: empty message text',
      retryable: false,
    };
    outbox.push({ msg, result, at: new Date() });
    return result;
  }
  const seg = smsSegments(text);
  const result: SendResult = {
    ok: true,
    providerMessageId: `stub-${randomUUID()}`,
    parts: seg.segments,
  };
  outbox.push({ msg, result, at: new Date() });
  console.info(
    `[stub-sms] to=${msg.to} parts=${seg.segments} reminders=${msg.reminderIds.join(',')} text="${text}"`,
  );
  return result;
}
}
