import { and, eq, inArray } from 'drizzle-orm';
import type { Db } from '../client';
import { allowedCurrentStatusesFor, type DlrMappedStatus } from '../../lib/messaging/dlr';
import { callbackTokens, messageEvents, messageTemplates, reminders } from '../schema';

export type MessageEventRow = {
  id: string;
  orgId: string;
  provider: string;
  providerEventId: string;
  providerMessageId: string | null;
  statusRaw: string;
  receivedAt: Date;
};

export type TemplateVariant = 'auto' | 'non_auto';

export type MessageTemplateRow = {
  id: string;
  orgId: string;
  variant: TemplateVariant;
  body: string;
};

// Idempotent on (provider, provider_event_id) — duplicate and out-of-order
// DLRs are expected (spec §4 message_events).
export async function insertMessageEvent(
  orgId: string,
  db: Db,
  input: {
    provider: string;
    providerEventId: string;
    providerMessageId: string | null;
    statusRaw: string;
  },
): Promise<{ inserted: boolean }> {
  const rows = await db
    .insert(messageEvents)
    .values({ orgId, ...input })
    .onConflictDoNothing()
    .returning({ id: messageEvents.id });
  return { inserted: rows.length === 1 };
}

export async function listMessageEvents(orgId: string, db: Db): Promise<MessageEventRow[]> {
  return db.select().from(messageEvents).where(eq(messageEvents.orgId, orgId));
}

export async function getTemplate(
  orgId: string,
  db: Db,
  variant: TemplateVariant,
): Promise<MessageTemplateRow | null> {
  const [row] = await db
    .select()
    .from(messageTemplates)
    .where(and(eq(messageTemplates.orgId, orgId), eq(messageTemplates.variant, variant)));
  return row ?? null;
}

export async function upsertTemplate(
  orgId: string,
  db: Db,
  variant: TemplateVariant,
  body: string,
): Promise<void> {
  await db
    .insert(messageTemplates)
    .values({ orgId, variant, body })
    .onConflictDoUpdate({
      target: [messageTemplates.orgId, messageTemplates.variant],
      set: { body },
    });
}

export async function getCallbackToken(orgId: string, db: Db): Promise<string | null> {
  const [row] = await db.select().from(callbackTokens).where(eq(callbackTokens.orgId, orgId));
  return row?.token ?? null;
}

export async function setCallbackToken(orgId: string, db: Db, token: string): Promise<void> {
  await db
    .insert(callbackTokens)
    .values({ orgId, token })
    .onConflictDoUpdate({ target: callbackTokens.orgId, set: { token } });
}

// Exception to orgId-first: the DLR route resolves the org FROM the token —
// the token is the per-org credential (spec §12). Never trust payload claims.
export async function getOrgIdByCallbackToken(db: Db, token: string): Promise<string | null> {
  const [row] = await db.select().from(callbackTokens).where(eq(callbackTokens.token, token));
  return row?.orgId ?? null;
}

/**
 * Idempotent DLR event store. sendSMS.ro emits no event id, so callers derive
 * providerEventId as "<ref>:<statusCode>" — a duplicate callback (same ref,
 * same status) hits UNIQUE(provider, provider_event_id) and reports
 * inserted:false instead of throwing.
 */
export async function insertMessageEventIdempotent(
orgId: string,
db: Db,
evt: {
  provider: string;
  providerEventId: string;
  providerMessageId: string;
  statusRaw: string;
},
): Promise<{ inserted: boolean }> {
const rows = await db
  .insert(messageEvents)
  .values({
    orgId,
    provider: evt.provider,
    providerEventId: evt.providerEventId,
    providerMessageId: evt.providerMessageId,
    statusRaw: evt.statusRaw,
  })
  .onConflictDoNothing({ target: [messageEvents.provider, messageEvents.providerEventId] })
  .returning({ id: messageEvents.id });
return { inserted: rows.length > 0 };
}

/**
 * Applies a mapped DLR status to ALL reminders that share the provider
 * message id (one coalesced SMS covers several reminders). The monotonic rank
 * rule (pending<claimed<sent<delivered; failed only from <=sent) is enforced
 * IN SQL via allowedCurrentStatusesFor, so concurrent duplicate callbacks
 * cannot race past it. Returns the number of reminders actually changed.
 */
export async function applyDlrToReminders(
orgId: string,
db: Db,
providerMessageId: string,
incoming: DlrMappedStatus,
): Promise<number> {
const rows = await db
  .update(reminders)
  .set({ status: incoming })
  .where(
    and(
      eq(reminders.orgId, orgId),
      eq(reminders.providerMessageId, providerMessageId),
      inArray(reminders.status, allowedCurrentStatusesFor(incoming)),
    ),
  )
  .returning({ id: reminders.id });
return rows.length;
}
