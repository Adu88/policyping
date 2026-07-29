import { sql } from 'drizzle-orm';
import {
  boolean,
  date,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

export type OrgSettings = {
  offsets: number[];
  sendWindow: { startHour: number; endHour: number };
};

export const organizations = pgTable('organizations', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: text('name').notNull(),
  agentDisplayName: text('agent_display_name').notNull(),
  agentPhone: text('agent_phone'),
  settings: jsonb('settings').$type<OrgSettings>().notNull(),
  createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' })
    .notNull()
    .defaultNow(),
});

// NOTE: user_id references auth.users(id) — the FK is added in the custom
// RLS migration (drizzle-kit must not manage the `auth` schema).
export const profiles = pgTable('profiles', {
  userId: uuid('user_id').primaryKey(),
  orgId: uuid('org_id')
    .notNull()
    .references(() => organizations.id, { onDelete: 'cascade' }),
  role: text('role', { enum: ['owner', 'member'] }).notNull(),
});

export const clients = pgTable('clients', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id')
    .notNull()
    .references(() => organizations.id, { onDelete: 'cascade' }),
  fullName: text('full_name').notNull(),
  normalizedName: text('normalized_name').notNull(),
  salutationName: text('salutation_name'),
  isCompany: boolean('is_company').notNull().default(false),
  createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' })
    .notNull()
    .defaultNow(),
});

export const contactPhones = pgTable(
  'contact_phones',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    orgId: uuid('org_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    e164: text('e164').notNull(),
    status: text('status', { enum: ['valid', 'suspect'] }).notNull(),
    optedOut: boolean('opted_out').notNull().default(false),
    rawValue: text('raw_value'),
  },
  (t) => [uniqueIndex('contact_phones_org_e164_uq').on(t.orgId, t.e164)],
);

export const clientPhones = pgTable(
  'client_phones',
  {
    clientId: uuid('client_id')
      .notNull()
      .references(() => clients.id, { onDelete: 'cascade' }),
    phoneId: uuid('phone_id')
      .notNull()
      .references(() => contactPhones.id, { onDelete: 'cascade' }),
  },
  (t) => [primaryKey({ columns: [t.clientId, t.phoneId] })],
);

export const suppressedPhones = pgTable(
  'suppressed_phones',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    orgId: uuid('org_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    e164: text('e164').notNull(),
    label: text('label').notNull(),
    source: text('source', { enum: ['manual', 'suggested-accepted'] }).notNull(),
    addedBy: uuid('added_by'),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' })
      .notNull()
      .defaultNow(),
  },
  (t) => [uniqueIndex('suppressed_phones_org_e164_uq').on(t.orgId, t.e164)],
);

export const vehicles = pgTable('vehicles', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id')
    .notNull()
    .references(() => organizations.id, { onDelete: 'cascade' }),
  vin: text('vin'),
  plate: text('plate'),
});

export const importRuns = pgTable(
  'import_runs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    orgId: uuid('org_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    filename: text('filename').notNull(),
    uploadedBy: uuid('uploaded_by'),
    status: text('status', { enum: ['running', 'done', 'failed'] })
      .notNull()
      .default('running'),
    counts: jsonb('counts'),
    rejects: jsonb('rejects'),
    report: jsonb('report'),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex('import_runs_org_running_uq')
      .on(t.orgId)
      .where(sql`${t.status} = 'running'`),
  ],
);

export const policies = pgTable(
  'policies',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    orgId: uuid('org_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    clientId: uuid('client_id')
      .notNull()
      .references(() => clients.id, { onDelete: 'restrict' }),
    vehicleId: uuid('vehicle_id').references(() => vehicles.id, { onDelete: 'set null' }),
    serie: text('serie').notNull(),
    insurer: text('insurer').notNull(),
    type: text('type').notNull(),
    subtype: text('subtype'),
    issueDate: date('issue_date', { mode: 'string' }).notNull(),
    startDate: date('start_date', { mode: 'string' }).notNull(),
    expiryDate: date('expiry_date', { mode: 'string' }).notNull(),
    status: text('status', {
      enum: ['active', 'renewed', 'expired', 'cancelled', 'sold', 'muted'],
    })
      .notNull()
      .default('active'),
    // Manually- or import-captured outcome of this policy's expiry event, kept
    // separate from `status` so a renewal recorded by the agent is never lost
    // to the ~11-month gap before the renewed policy re-enters the export.
    // null = not yet resolved (pending).
    renewalOutcome: text('renewal_outcome', { enum: ['renewed', 'lost'] }),
    outcomeRecordedAt: timestamp('outcome_recorded_at', { withTimezone: true, mode: 'date' }),
    sourceImportId: uuid('source_import_id').references(() => importRuns.id, {
      onDelete: 'set null',
    }),
  },
  (t) => [uniqueIndex('policies_org_insurer_serie_uq').on(t.orgId, t.insurer, t.serie)],
);

export const reminders = pgTable('reminders', {
  id: uuid('id').primaryKey().defaultRandom(),
  orgId: uuid('org_id')
    .notNull()
    .references(() => organizations.id, { onDelete: 'cascade' }),
  policyId: uuid('policy_id')
    .notNull()
    .references(() => policies.id, { onDelete: 'cascade' }),
  scheduledFor: date('scheduled_for', { mode: 'string' }).notNull(),
  offsetDays: integer('offset_days').notNull(),
  expirySnapshot: date('expiry_snapshot', { mode: 'string' }).notNull(),
  status: text('status', {
    enum: [
      'pending',
      'claimed',
      'sent',
      'delivered',
      'failed',
      'failed_expired',
      'skipped',
      'cancelled',
    ],
  })
    .notNull()
    .default('pending'),
  skipReason: text('skip_reason'),
  claimedAt: timestamp('claimed_at', { withTimezone: true, mode: 'date' }),
  attempts: integer('attempts').notNull().default(0),
  channelUsed: text('channel_used'),
  providerMessageId: text('provider_message_id'),
  error: text('error'),
  sentAt: timestamp('sent_at', { withTimezone: true, mode: 'date' }),
});

export const messageEvents = pgTable(
  'message_events',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    orgId: uuid('org_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    provider: text('provider').notNull(),
    providerEventId: text('provider_event_id').notNull(),
    providerMessageId: text('provider_message_id'),
    statusRaw: text('status_raw').notNull(),
    receivedAt: timestamp('received_at', { withTimezone: true, mode: 'date' })
      .notNull()
      .defaultNow(),
  },
  (t) => [uniqueIndex('message_events_provider_event_uq').on(t.provider, t.providerEventId)],
);

export const messageTemplates = pgTable(
  'message_templates',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    orgId: uuid('org_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    variant: text('variant', { enum: ['auto', 'non_auto'] }).notNull(),
    body: text('body').notNull(),
  },
  (t) => [uniqueIndex('message_templates_org_variant_uq').on(t.orgId, t.variant)],
);

export const callbackTokens = pgTable('callback_tokens', {
  orgId: uuid('org_id')
    .primaryKey()
    .references(() => organizations.id, { onDelete: 'cascade' }),
  token: text('token').notNull().unique(),
});

export const worklistItems = pgTable(
  'worklist_items',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    orgId: uuid('org_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    kind: text('kind').notNull(),
    payload: jsonb('payload').notNull(),
    status: text('status', { enum: ['open', 'accepted', 'dismissed'] }).notNull().default('open'),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
    resolvedAt: timestamp('resolved_at', { withTimezone: true, mode: 'date' }),
  },
  (t) => [index('worklist_items_org_status_idx').on(t.orgId, t.status)],
);
