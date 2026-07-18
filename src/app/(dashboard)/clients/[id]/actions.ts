// src/app/(dashboard)/clients/[id]/actions.ts
'use server';
import { revalidatePath } from 'next/cache';
import { getServiceDb } from '@/db/client';
import { requireOrg } from '@/lib/auth/session';
import { setPhoneOptOut } from '@/db/repo/clients';
import { setPolicyStatus } from '@/db/repo/policies';

export async function togglePhoneOptOut(clientId: string, phoneId: string, next: boolean): Promise<void> {
const ctx = await requireOrg();
await setPhoneOptOut(ctx.orgId, getServiceDb(), phoneId, next);
revalidatePath(`/clients/${clientId}`);
}

export async function applyPolicyAction(clientId: string, policyId: string, action: 'sold' | 'cancelled' | 'muted'): Promise<void> {
const ctx = await requireOrg();
await setPolicyStatus(ctx.orgId, getServiceDb(), policyId, action);
revalidatePath(`/clients/${clientId}`);
}
