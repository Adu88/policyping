import { describe, expect, it } from 'vitest';
import { createDb, getDb, getServiceSupabase } from '@/db/client';

describe('db client factory', () => {
  it('createDb returns a drizzle instance without eagerly connecting', () => {
    const db = createDb('postgresql://user:pass@127.0.0.1:1/unreachable');
    expect(typeof db.select).toBe('function');
    expect(typeof db.transaction).toBe('function');
  });

  it('getDb memoizes the pooled client', () => {
    expect(getDb()).toBe(getDb());
  });

  it('getServiceSupabase throws a clear error when the service key is missing', () => {
    const prev = process.env.SUPABASE_SERVICE_ROLE_KEY;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    expect(() => getServiceSupabase()).toThrowError(/SUPABASE_SERVICE_ROLE_KEY/);
    process.env.SUPABASE_SERVICE_ROLE_KEY = prev;
  });

  it('getServiceSupabase returns a client when env is present', () => {
    const client = getServiceSupabase();
    expect(typeof client.auth.admin.createUser).toBe('function');
  });
});
