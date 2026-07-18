import { createClient, type SupabaseClient, type User } from '@supabase/supabase-js';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { clients, organizations, profiles } from '@/db/schema';
import { testDb, truncateAll } from '../helpers/db';

const SETTINGS = { offsets: [7, 1], sendWindow: { startHour: 9, endHour: 20 } };
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;

const admin = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });

const password = 'rls-test-password-1234';
const email1 = `rls-user1-${Date.now()}@policyping.test`;
const email2 = `rls-user2-${Date.now()}@policyping.test`;

let org1Id = '';
let org2Id = '';
let user1: User;
let user2: User;
let c1: SupabaseClient;
let c2: SupabaseClient;

beforeAll(async () => {
  await truncateAll();

  const [org1] = await testDb
    .insert(organizations)
    .values({ name: 'Org One', agentDisplayName: 'Agent One', settings: SETTINGS })
    .returning();
  const [org2] = await testDb
    .insert(organizations)
    .values({ name: 'Org Two', agentDisplayName: 'Agent Two', settings: SETTINGS })
    .returning();
  org1Id = org1.id;
  org2Id = org2.id;

  const r1 = await admin.auth.admin.createUser({ email: email1, password, email_confirm: true });
  const r2 = await admin.auth.admin.createUser({ email: email2, password, email_confirm: true });
  if (r1.error || !r1.data.user) throw new Error(`createUser 1 failed: ${r1.error?.message}`);
  if (r2.error || !r2.data.user) throw new Error(`createUser 2 failed: ${r2.error?.message}`);
  user1 = r1.data.user;
  user2 = r2.data.user;

  await testDb.insert(profiles).values([
    { userId: user1.id, orgId: org1Id, role: 'owner' },
    { userId: user2.id, orgId: org2Id, role: 'owner' },
  ]);

  await testDb.insert(clients).values([
    { orgId: org1Id, fullName: 'POPESCU ION', normalizedName: 'POPESCU ION' },
    { orgId: org2Id, fullName: 'IONESCU MARIA', normalizedName: 'IONESCU MARIA' },
  ]);

  c1 = createClient(supabaseUrl, anonKey, { auth: { persistSession: false } });
  c2 = createClient(supabaseUrl, anonKey, { auth: { persistSession: false } });
  const s1 = await c1.auth.signInWithPassword({ email: email1, password });
  const s2 = await c2.auth.signInWithPassword({ email: email2, password });
  if (s1.error) throw new Error(`signIn 1 failed: ${s1.error.message}`);
  if (s2.error) throw new Error(`signIn 2 failed: ${s2.error.message}`);
});

afterAll(async () => {
  if (user1) await admin.auth.admin.deleteUser(user1.id);
  if (user2) await admin.auth.admin.deleteUser(user2.id);
});

describe('RLS org isolation (2 orgs, 2 users)', () => {
  it('user1 sees only org1 clients', async () => {
    const { data, error } = await c1.from('clients').select('org_id, full_name');
    expect(error).toBeNull();
    expect(data).toHaveLength(1);
    expect(data?.[0]?.org_id).toBe(org1Id);
    expect(data?.[0]?.full_name).toBe('POPESCU ION');
  });

  it('user2 sees only org2 clients', async () => {
    const { data, error } = await c2.from('clients').select('org_id, full_name');
    expect(error).toBeNull();
    expect(data).toHaveLength(1);
    expect(data?.[0]?.org_id).toBe(org2Id);
  });

  it('user1 sees only their own organization row', async () => {
    const { data, error } = await c1.from('organizations').select('id');
    expect(error).toBeNull();
    expect(data).toHaveLength(1);
    expect(data?.[0]?.id).toBe(org1Id);
  });

  it('user1 sees only their own profile row', async () => {
    const { data, error } = await c1.from('profiles').select('user_id, org_id');
    expect(error).toBeNull();
    expect(data).toHaveLength(1);
    expect(data?.[0]?.user_id).toBe(user1.id);
  });

  it('user1 cannot insert a client into org2 (WITH CHECK blocks it)', async () => {
    const { error } = await c1
      .from('clients')
      .insert({ org_id: org2Id, full_name: 'INTRUS', normalized_name: 'INTRUS' });
    expect(error).not.toBeNull();
    expect(error?.code).toBe('42501');
  });

  it('user1 can insert a client into their own org', async () => {
    const { data, error } = await c1
      .from('clients')
      .insert({ org_id: org1Id, full_name: 'NOU CLIENT', normalized_name: 'NOU CLIENT' })
      .select('id, org_id');
    expect(error).toBeNull();
    expect(data?.[0]?.org_id).toBe(org1Id);
  });

  it('user1 update against org2 rows affects nothing (silent under RLS)', async () => {
    const { data, error } = await c1
      .from('clients')
      .update({ full_name: 'HACKED' })
      .eq('org_id', org2Id)
      .select('id');
    expect(error).toBeNull();
    expect(data).toHaveLength(0);
    const org2Clients = await testDb.select().from(clients).where(eq(clients.orgId, org2Id));
    expect(org2Clients.every((c) => c.fullName !== 'HACKED')).toBe(true);
  });

  it('an unauthenticated anon client sees nothing', async () => {
    const anon = createClient(supabaseUrl, anonKey, { auth: { persistSession: false } });
    const { data, error } = await anon.from('clients').select('id');
    expect(error).toBeNull();
    expect(data).toHaveLength(0);
  });
});
