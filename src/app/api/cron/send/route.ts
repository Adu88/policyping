import { timingSafeEqual } from 'node:crypto';
import { NextResponse } from 'next/server';
import { getServiceDb } from '@/db/client';
import { getSender } from '@/lib/messaging/types';
import { runSendJob } from '@/lib/reminders/send-job';
import { sendDigests } from '@/lib/digest';

export const maxDuration = 300;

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
const result = await runSendJob({ db: getServiceDb(), sender: getSender({ APP_ENV: process.env.APP_ENV ?? 'development' }) });

try {
  await sendDigests(getServiceDb(), getSender({ APP_ENV: process.env.APP_ENV ?? 'development' }), result);
} catch (e) {
  console.error('digest failed', e);
}

const hc = process.env.HEALTHCHECK_PING_URL;
if (hc) {
  try { await fetch(hc, { method: 'GET', signal: AbortSignal.timeout(5000) }); }
  catch (e) { console.error('healthcheck ping failed', e); }
}
return NextResponse.json(result);
}
