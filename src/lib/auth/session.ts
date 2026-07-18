import { redirect } from 'next/navigation';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export type OrgContext = {
  userId: string;
  email: string;
  orgId: string;
  role: 'owner' | 'member';
  orgName: string;
};

export type SessionDeps = {
  getUser: () => Promise<{ id: string; email: string } | null>;
  getProfile: (userId: string) => Promise<{ orgId: string; role: 'owner' | 'member' } | null>;
  getOrgName: (orgId: string) => Promise<string | null>;
};

export async function resolveOrgContext(deps: SessionDeps): Promise<OrgContext | null> {
  const user = await deps.getUser();
  if (user === null) return null;
  const profile = await deps.getProfile(user.id);
  if (profile === null) return null;
  const orgName = await deps.getOrgName(profile.orgId);
  if (orgName === null) return null;
  return {
    userId: user.id,
    email: user.email,
    orgId: profile.orgId,
    role: profile.role,
    orgName,
  };
}

/** Structural view of the supabase client used by session resolution. */
export type SupabaseLikeClient = {
  auth: { getUser(): Promise<{ data: { user: { id: string; email?: string | null } | null } }> };
  from(table: string): {
    select(cols: string): {
      eq(col: string, v: string): { maybeSingle(): PromiseLike<{ data: Record<string, unknown> | null }> };
    };
  };
};

/** Query wiring shared by requireOrg/getSessionOrg — injectable for integration tests. */
export function supabaseSessionDeps(supabase: SupabaseLikeClient): SessionDeps {
  return {
    getUser: async () => {
      const { data } = await supabase.auth.getUser();
      if (!data.user) return null;
      return { id: data.user.id, email: data.user.email ?? '' };
    },
    getProfile: async (userId) => {
      const { data } = await supabase.from('profiles').select('org_id, role').eq('user_id', userId).maybeSingle();
      if (!data) return null;
      return { orgId: data.org_id as string, role: data.role as 'owner' | 'member' };
    },
    getOrgName: async (orgId) => {
      const { data } = await supabase.from('organizations').select('name').eq('id', orgId).maybeSingle();
      return data ? (data.name as string) : null;
    },
  };
}

export async function requireOrg(): Promise<OrgContext> {
  const supabase = await createSupabaseServerClient();
  const ctx = await resolveOrgContext({
    getUser: async () => {
      const { data } = await supabase.auth.getUser();
      if (!data.user) return null;
      return { id: data.user.id, email: data.user.email ?? '' };
    },
    getProfile: async (userId) => {
      const { data } = await supabase
        .from('profiles')
        .select('org_id, role')
        .eq('user_id', userId)
        .maybeSingle();
      if (!data) return null;
      return { orgId: data.org_id as string, role: data.role as 'owner' | 'member' };
    },
    getOrgName: async (orgId) => {
      const { data } = await supabase
        .from('organizations')
        .select('name')
        .eq('id', orgId)
        .maybeSingle();
      return data ? (data.name as string) : null;
    },
  });
  if (ctx === null) redirect('/login');
  return ctx;
}

/** Like requireOrg, but returns null instead of redirecting — for API routes and server actions. */
export async function getSessionOrg(): Promise<OrgContext | null> {
const supabase = await createSupabaseServerClient();
return resolveOrgContext({
  getUser: async () => {
    const { data } = await supabase.auth.getUser();
    if (!data.user) return null;
    return { id: data.user.id, email: data.user.email ?? '' };
  },
  getProfile: async (userId) => {
    const { data } = await supabase.from('profiles').select('org_id, role').eq('user_id', userId).maybeSingle();
    if (!data) return null;
    return { orgId: data.org_id as string, role: data.role as 'owner' | 'member' };
  },
  getOrgName: async (orgId) => {
    const { data } = await supabase.from('organizations').select('name').eq('id', orgId).maybeSingle();
    return data ? (data.name as string) : null;
  },
});
}
