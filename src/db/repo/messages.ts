import { and, eq } from 'drizzle-orm';
import type { Db } from '../client';
import { callbackTokens, messageEvents, messageTemplates } from '../schema';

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
