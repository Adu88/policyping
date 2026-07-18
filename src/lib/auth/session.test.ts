import { describe, it, expect } from 'vitest';
import { resolveOrgContext, type SessionDeps } from './session';

function deps(overrides: Partial<SessionDeps> = {}): SessionDeps {
  return {
    getUser: async () => ({ id: 'user-1', email: 'cristina@example.ro' }),
    getProfile: async () => ({ orgId: 'org-1', role: 'owner' as const }),
    getOrgName: async () => 'Greatest Drive Team',
    ...overrides,
  };
}

describe('resolveOrgContext', () => {
  it('returns the full org context for an authenticated user with a profile', async () => {
    const ctx = await resolveOrgContext(deps());
    expect(ctx).not.toBeNull();
    expect(ctx?.userId).toBe('user-1');
    expect(ctx?.orgId).toBe('org-1');
    expect(ctx?.role).toBe('owner');
    expect(ctx?.orgName).toBe('Greatest Drive Team');
  });

  it('returns null when there is no authenticated user', async () => {
    const ctx = await resolveOrgContext(deps({ getUser: async () => null }));
    expect(ctx).toBeNull();
  });

  it('returns null when the user has no profile row', async () => {
    const ctx = await resolveOrgContext(deps({ getProfile: async () => null }));
    expect(ctx).toBeNull();
  });

  it('returns null when the org row is missing', async () => {
    const ctx = await resolveOrgContext(deps({ getOrgName: async () => null }));
    expect(ctx).toBeNull();
  });
});
