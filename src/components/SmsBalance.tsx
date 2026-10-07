import { fetchSendSmsBalance, sendSmsCredsFromEnv } from '@/lib/messaging/balance';
import { DEFAULT_BALANCE_ALERT_THRESHOLD_EUR, parseAlertConfig } from '@/lib/balance-alert';
import { SmsBalanceBadge } from '@/components/SmsBalanceBadge';

// user_get_balance is rate-limited (~10/min); one cached call per minute is
// plenty for a header and keeps every page render off the provider.
const BALANCE_REVALIDATE_SECONDS = 60;

export async function SmsBalance() {
  const creds = sendSmsCredsFromEnv(process.env);
  if (!creds) return null;
  const result = await fetchSendSmsBalance({
    ...creds,
    fetchImpl: (url, init) => fetch(url, { ...init, next: { revalidate: BALANCE_REVALIDATE_SECONDS } }),
  });
  if (!result.ok) console.error('header balance fetch failed', result.error);
  const thresholdEur = parseAlertConfig(process.env)?.thresholdEur ?? DEFAULT_BALANCE_ALERT_THRESHOLD_EUR;
  return <SmsBalanceBadge balance={result.ok ? result.balance : null} thresholdEur={thresholdEur} />;
}
