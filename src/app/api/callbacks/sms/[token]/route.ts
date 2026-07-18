import { NextResponse } from 'next/server';
import { mapDlrStatus } from '@/lib/messaging/dlr';
import { getServiceDb } from '@/db/client';
import {
applyDlrToReminders,
getOrgIdByCallbackToken,
insertMessageEventIdempotent,
} from '@/db/repo/messages';

export const dynamic = 'force-dynamic';

/**
 * sendSMS.ro delivery-report callback (verified: DLRs arrive as GET; the
 * only provider placeholder is %d = status code; ref is OUR correlation uuid
 * set by SendSmsRoSender in report_url).
 * Auth: the unguessable per-org token in the path (spec §12). All DB access is
 * scoped by the org resolved from the token — never by payload claims.
 * Idempotency: message_events UNIQUE(provider, provider_event_id) with
 * provider_event_id = "<ref>:<status>"; duplicates short-circuit before any
 * reminder update. Out-of-order statuses are absorbed by the monotonic rank
 * guard inside applyDlrToReminders.
 */
function ipAllowed(req: Request): boolean {
  const allow = (process.env.SENDSMS_DLR_ALLOWED_IPS ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  if (allow.length === 0) return true; // allowlist not configured — token auth is the boundary
  const ip = (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim();
  return allow.includes(ip);
}

export async function GET(
req: Request,
ctx: { params: Promise<{ token: string }> },
): Promise<NextResponse> {
if (!ipAllowed(req)) {
  return NextResponse.json({ error: 'not found' }, { status: 404 });
}
const { token } = await ctx.params;
const db = getServiceDb();
const orgId = await getOrgIdByCallbackToken(db, token);
if (orgId === null) {
  return NextResponse.json({ error: 'not found' }, { status: 404 });
}

const url = new URL(req.url);
const ref = url.searchParams.get('ref');
const statusRaw = url.searchParams.get('status');
if (!ref || !statusRaw || !/^\d+$/.test(statusRaw)) {
  return NextResponse.json({ error: 'missing or invalid ref/status' }, { status: 400 });
}

const { inserted } = await insertMessageEventIdempotent(orgId, db, {
  provider: 'sendsms',
  providerEventId: `${ref}:${statusRaw}`,
  providerMessageId: ref,
  statusRaw,
});

const mapped = mapDlrStatus(Number(statusRaw));
if (mapped === null) {
  // Unknown code: event stored for forensics above; reminders untouched.
  return NextResponse.json({ ok: true, applied: 0 });
}

// Apply even for duplicate events (inserted:false): the SQL rank guard makes
// re-application idempotent (already-applied duplicates update 0 rows), and
// this closes the race where the DLR arrived before the send-path commit.
const applied = await applyDlrToReminders(orgId, db, ref, mapped);
return NextResponse.json(inserted ? { ok: true, applied } : { ok: true, duplicate: true, applied });
}
