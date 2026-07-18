import { createClient } from '@supabase/supabase-js';
import { afterAll, describe, expect, it } from 'vitest';
import { organizations, profiles } from '@/db/schema';
import { resolveOrgContext, supabaseSessionDeps, type SupabaseLikeClient } from '@/lib/auth/session';
import { testDb } from './helpers/db';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const admin = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });
const password = 'session-wiring-pass-1234';
const email = `session-wiring-${Date.now()}@policyping.test`;
let userId = '';

afterAll(async () => {
  if (userId) await admin.auth.admin.deleteUser(userId);
});

describe('supabase session query wiring (review MEDIUM-7)', () => {
  it('resolves the full org context through the real profiles/organizations queries', async () => {
    const { db, end } = testDb();
    const [org] = await db
      .insert(organizations)
      .values({ name: 'Session Wiring Org', agentDisplayName: 'A', settings: { offsets: [7, 1], sendWindow: { startHour: 9, endHour: 20 } } })
      .returning({ id: organizations.id });
    const created = await admin.auth.admin.createUser({ email, password, email_confirm: true });
    userId = created.data.user!.id;
    await db.insert(profiles).values({ userId, orgId: org.id, role: 'owner' });

    const client = createClient(supabaseUrl, anonKey, { auth: { persistSession: false } });
    const signIn = await client.auth.signInWithPassword({ email, password });
    expect(signIn.error).toBeNull();

    const ctx = await resolveOrgContext(supabaseSessionDeps(client as unknown as SupabaseLikeClient));
    expect(ctx).not.toBeNull();
    expect(ctx?.orgId).toBe(org.id);
    expect(ctx?.role).toBe('owner');
    expect(ctx?.orgName).toBe('Session Wiring Org');

    const anon = createClient(supabaseUrl, anonKey, { auth: { persistSession: false } });
    expect(await resolveOrgContext(supabaseSessionDeps(anon as unknown as SupabaseLikeClient))).toBeNull();
    await end();
  });
});
