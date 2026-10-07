import { timingSafeEqual } from 'node:crypto';
import { NextResponse } from 'next/server';
import { getServiceDb } from '@/db/client';
import { getSender } from '@/lib/messaging/types';
import { runSendJob } from '@/lib/reminders/send-job';
import { sendDigests } from '@/lib/digest';
import { listOrgs } from '@/db/repo/orgs';
import { fetchSendSmsBalance, sendSmsCredsFromEnv } from '@/lib/messaging/balance';
import { checkLowBalance, parseAlertConfig, type BalanceAlertResult } from '@/lib/balance-alert';
import type { Db } from '@/db/client';
import type { MessageSender } from '@/lib/messaging/types';

export const maxDuration = 300;

// Runs after the send job so the balance reflects today's spend.
async function alertIfLowBalance(db: Db, sender: MessageSender): Promise<BalanceAlertResult | null> {
  const config = parseAlertConfig(process.env);
  const creds = sendSmsCredsFromEnv(process.env);
  if (!config || !creds) return null;
  const balance = await fetchSendSmsBalance(creds);
  if (!balance.ok) {
    console.error('balance check failed', balance.error);
    return { alerted: false, error: balance.error };
  }
  // The sender needs an org for its DLR callback token; the account is shared.
  const [org] = await listOrgs(db);
  if (!org) return { alerted: false, error: 'no org for callback token' };
  const result = await checkLowBalance({ balance: balance.balance, config, sender, orgId: org.id });
  if (result.error) console.error('low-balance alert failed', result.error);
  return result;
}

function authorized(header: string | null): boolean {
const secret = process.env.CRON_SECRET ?? '';
const given = header?.replace(/^Bearer\s+/i, '') ?? '';
if (secret.length === 0 || given.length !== secret.length) return false;
return timingSafeEqual(Buffer.from(given), Buffer.from(secret));
}

export async function GET(req: Request) {
if (!authorized(req.headers.get('authorization'))) {
  return NextResponse.json({ error: 'neautorizat' }, { status: 401 });
}
const db = getServiceDb();
const sender = getSender({ APP_ENV: process.env.APP_ENV ?? 'development' });
const result = await runSendJob({ db, sender });

try {
  await sendDigests(db, sender, result);
} catch (e) {
  console.error('digest failed', e);
}

let balanceAlert: BalanceAlertResult | null = null;
try {
  balanceAlert = await alertIfLowBalance(db, sender);
} catch (e) {
  console.error('balance alert failed', e);
}

const hc = process.env.HEALTHCHECK_PING_URL;
if (hc) {
  try { await fetch(hc, { method: 'GET', signal: AbortSignal.timeout(5000) }); }
  catch (e) { console.error('healthcheck ping failed', e); }
}
return NextResponse.json({ ...result, balanceAlert });
}
