// Minimal stub until Task F1 lands the real Supabase session resolution.
// Execution-order note in the plan: C7 consumes getSessionOrg before F1 exists.
export type OrgContext = {
  userId: string;
  email: string;
  orgId: string;
  role: 'owner' | 'member';
  orgName: string;
};

/** F1 replaces this with real Supabase auth resolution. */
export async function getSessionOrg(): Promise<OrgContext | null> {
  return null;
}
