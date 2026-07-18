import { beforeEach, describe, expect, it } from 'vitest';
import { getStubOutbox, resetStubOutbox, StubSender } from './stub';
import type { OutboundSms } from './types';

const MSG: OutboundSms = {
to: '+40722123456',
text: 'Polița RCA pentru AG15MVO expiră pe 06.09.2026',
orgId: 'org-1',
reminderIds: ['rem-1'],
};

beforeEach(() => {
resetStubOutbox();
});

describe('StubSender', () => {
it('records a successful send and computes parts from the transliterated text', async () => {
  const sender = new StubSender();
  const result = await sender.send(MSG);
  expect(result.ok).toBe(true);
  if (!result.ok) return;
  expect(result.providerMessageId).toMatch(/^stub-[0-9a-f-]{36}$/);
  expect(result.parts).toBe(1); // diacritics transliterated -> GSM-7, 1 segment
  expect(getStubOutbox()).toHaveLength(1);
  expect(getStubOutbox()[0].msg.reminderIds).toEqual(['rem-1']);
  expect(getStubOutbox()[0].result).toEqual(result);
});

it('rejects a non-+40 recipient as non-retryable but still records it', async () => {
  const sender = new StubSender();
  const result = await sender.send({ ...MSG, to: '0722123456' });
  expect(result.ok).toBe(false);
  if (result.ok) return;
  expect(result.retryable).toBe(false);
  expect(result.error).toContain('0722123456');
  expect(getStubOutbox()).toHaveLength(1);
});

it('rejects empty text as non-retryable', async () => {
  const sender = new StubSender();
  const result = await sender.send({ ...MSG, text: '   ' });
  expect(result.ok).toBe(false);
  if (result.ok) return;
  expect(result.retryable).toBe(false);
  expect(result.error).toContain('empty');
});

it('resetStubOutbox clears recorded messages', async () => {
  const sender = new StubSender();
  await sender.send(MSG);
  expect(getStubOutbox()).toHaveLength(1);
  resetStubOutbox();
  expect(getStubOutbox()).toHaveLength(0);
});

it('generates a distinct providerMessageId per send', async () => {
  const sender = new StubSender();
  const a = await sender.send(MSG);
  const b = await sender.send(MSG);
  expect(a.ok).toBe(true);
  expect(b.ok).toBe(true);
  if (!a.ok || !b.ok) return;
  expect(a.providerMessageId).not.toBe(b.providerMessageId);
});
});
