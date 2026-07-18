// src/db/types.ts
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import type * as schema from '@/db/schema';

export type Db = PostgresJsDatabase<typeof schema>;
