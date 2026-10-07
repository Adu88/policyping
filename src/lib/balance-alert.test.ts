import { describe, expect, it, vi } from 'vitest';
import { checkLowBalance, composeLowBalanceAlert, parseAlertConfig } from './balance-alert';
import type { MessageSender } from '@/lib/messaging/types';

function okSender() {
  const send = vi.fn(async () => ({ ok: true as const, providerMessageId: 'p1', parts: 1 }));
  return { sender: { send } as MessageSender, send };
}

const CFG = { phone: '+40739922642', thresholdEur: 3 };

describe('composeLowBalanceAlert', () => {
  it('states the balance and threshold in plain GSM-7 text without URLs', () => {
    const text = composeLowBalanceAlert(2.456, 3);
    expect(text).toContain('2.46 EUR');
    expect(text).toContain('3 EUR');
    expect(text).not.toMatch(/https?:|www\.|\.ro\b/);
    expect(text).toMatch(/^[\x20-\x7E]+$/);
  });
});

describe('checkLowBalance', () => {
  it('sends an alert when the balance is below the threshold', async () => {
    const { sender, send } = okSender();
    const r = await checkLowBalance({ balance: 2.99, config: CFG, sender, orgId: 'org-1' });
    expect(r).toEqual({ alerted: true });
    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({ to: '+40739922642', orgId: 'org-1', reminderIds: [] }),
    );
  });

  it('does not alert at or above the threshold', async () => {
    const { sender, send } = okSender();
    expect(await checkLowBalance({ balance: 3, config: CFG, sender, orgId: 'org-1' })).toEqual({
      alerted: false,
    });
    expect(await checkLowBalance({ balance: 9.69, config: CFG, sender, orgId: 'org-1' })).toEqual({
      alerted: false,
    });
    expect(send).not.toHaveBeenCalled();
  });

  it('reports a failed send instead of claiming the alert went out', async () => {
    const send = vi.fn(async () => ({ ok: false as const, error: 'sendsms: API status -64', retryable: true }));
    const r = await checkLowBalance({
      balance: 0.01,
      config: CFG,
      sender: { send } as MessageSender,
      orgId: 'org-1',
    });
    expect(r).toEqual({ alerted: false, error: 'sendsms: API status -64' });
  });
});

describe('parseAlertConfig', () => {
  it('reads the phone and defaults the threshold to 3 EUR', () => {
    expect(parseAlertConfig({ BALANCE_ALERT_PHONE: '+40739922642' })).toEqual({
      phone: '+40739922642',
      thresholdEur: 3,
    });
  });

  it('accepts a custom threshold', () => {
    expect(
      parseAlertConfig({ BALANCE_ALERT_PHONE: '+40739922642', BALANCE_ALERT_THRESHOLD_EUR: '5' }),
    ).toEqual({ phone: '+40739922642', thresholdEur: 5 });
  });

  it('returns null when the phone is missing or not +40 E.164', () => {
    expect(parseAlertConfig({})).toBeNull();
    expect(parseAlertConfig({ BALANCE_ALERT_PHONE: '0739922642' })).toBeNull();
  });

  it('falls back to the default on an invalid threshold', () => {
    expect(
      parseAlertConfig({ BALANCE_ALERT_PHONE: '+40739922642', BALANCE_ALERT_THRESHOLD_EUR: 'abc' }),
    ).toEqual({ phone: '+40739922642', thresholdEur: 3 });
  });
});
