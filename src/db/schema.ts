import {
  boolean,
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
