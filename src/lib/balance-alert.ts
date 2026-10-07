import type { MessageSender } from '@/lib/messaging/types';

export const DEFAULT_BALANCE_ALERT_THRESHOLD_EUR = 3;

export type BalanceAlertConfig = { phone: string; thresholdEur: number };

export type BalanceAlertResult = { alerted: boolean; error?: string };

const E164_RO = /^\+40\d{9}$/;

/** BALANCE_ALERT_PHONE (+40 E.164, required) + BALANCE_ALERT_THRESHOLD_EUR (optional, default 3). */
export function parseAlertConfig(env: Record<string, string | undefined>): BalanceAlertConfig | null {
  const phone = env.BALANCE_ALERT_PHONE?.trim();
  if (!phone || !E164_RO.test(phone)) return null;
  const raw = Number(env.BALANCE_ALERT_THRESHOLD_EUR);
  const thresholdEur = Number.isFinite(raw) && raw > 0 ? raw : DEFAULT_BALANCE_ALERT_THRESHOLD_EUR;
  return { phone, thresholdEur };
}

// Plain ASCII, no URLs/domains: RO operators filter SMS containing links.
export function composeLowBalanceAlert(balance: number, thresholdEur: number): string {
  return `PolicyPing: sold sendSMS scazut - ${balance.toFixed(2)} EUR (sub ${thresholdEur} EUR). Reincarcati contul ca reamintirile sa nu esueze.`;
}

/**
 * Runs once per daily cron, after the send job has consumed credit. While the
 * balance stays under the threshold the alert repeats daily until a top-up.
 */
export async function checkLowBalance(args: {
  balance: number;
  config: BalanceAlertConfig;
  sender: MessageSender;
  orgId: string;
}): Promise<BalanceAlertResult> {
  const { balance, config, sender, orgId } = args;
  if (balance >= config.thresholdEur) return { alerted: false };
  const r = await sender.send({
    to: config.phone,
    text: composeLowBalanceAlert(balance, config.thresholdEur),
    orgId,
    reminderIds: [],
  });
  return r.ok ? { alerted: true } : { alerted: false, error: r.error };
}
