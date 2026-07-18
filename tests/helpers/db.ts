import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import { afterAll } from 'vitest';
import * as schema from '../../src/db/schema';

const url = process.env.TEST_DATABASE_URL;
if (!url) {
  throw new Error('TEST_DATABASE_URL is not set — run `npx supabase start` and check .env.test');
}

export const sqlClient = postgres(url, { prepare: false, max: 4 });
export const testDb = drizzle(sqlClient, { schema });

export async function truncateAll(): Promise<void> {
  await sqlClient`
    truncate table
      public.client_phones,
      public.worklist_items,
      public.message_events,
      public.reminders,
      public.policies,
      public.vehicles,
      public.contact_phones,
      public.suppressed_phones,
      public.import_runs,
      public.message_templates,
      public.callback_tokens,
      public.clients,
      public.profiles,
      public.organizations
    cascade`;
}

afterAll(async () => {
  await sqlClient.end({ timeout: 5 });
});
