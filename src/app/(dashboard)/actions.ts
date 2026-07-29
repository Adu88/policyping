'use server';

import { revalidatePath } from 'next/cache';
import { getServiceDb } from '@/db/client';
import { requireOrg } from '@/lib/auth/session';
import { setRenewalOutcome } from '@/db/repo/policies';

/**
 * Record whether a policy renewed with us or was lost, or clear a mistaken mark,
 * from the dashboard / Reînnoiri rows. The client sends only a policy id + the
 * change; identity/authorization come from the session and the write is
 * org-scoped, so a foreign id is a no-op. 'clear' is the undo path.
 */
export async function markRenewalOutcome(
  policyId: string,
  outcome: 'renewed' | 'lost' | 'clear',
): Promise<void> {
  if (outcome !== 'renewed' && outcome !== 'lost' && outcome !== 'clear') return;
  if (typeof policyId !== 'string' || policyId.length === 0) return;
  const ctx = await requireOrg();
  const db = getServiceDb();
  await setRenewalOutcome(ctx.orgId, db, policyId, outcome === 'clear' ? null : outcome);
  revalidatePath('/');
  revalidatePath('/reinnoiri');
}
