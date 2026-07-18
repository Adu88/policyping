import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { drizzle, type PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import * as schema from './schema';

export type Db = PostgresJsDatabase<typeof schema>;

export function createDb(connectionString: string): Db {
  // prepare: false — required behind Supabase's transaction-mode pooler.
  const sql = postgres(connectionString, { prepare: false });
  return drizzle(sql, { schema });
}

let pooledDb: Db | null = null;

export function getDb(): Db {
  if (pooledDb) return pooledDb;
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is not set');
  pooledDb = createDb(url);
  return pooledDb;
}

export function getServiceSupabase(): SupabaseClient {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url) throw new Error('NEXT_PUBLIC_SUPABASE_URL is not set');
  if (!key) throw new Error('SUPABASE_SERVICE_ROLE_KEY is not set');
  return createClient(url, key, { auth: { persistSession: false } });
}

/**
 * Service-path DB for cron/webhook/import code (slices C-G import this name).
 * DATABASE_URL is the service connection (Supabase pooler with service creds
 * in prod; the local stack in dev/test) — same pool as getDb, named for intent.
 */
export function getServiceDb(): Db {
  return getDb();
}

/** Pooled DB for dashboard server components (slice F name for the same pool). */
export function getPooledDb(): Db {
  return getDb();
}
