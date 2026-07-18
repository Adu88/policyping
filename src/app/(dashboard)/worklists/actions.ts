// src/app/(dashboard)/worklists/actions.ts
'use server';
import { revalidatePath } from 'next/cache';
import { getServiceDb } from '@/db/client';
import { requireOrg } from '@/lib/auth/session';
import { listWorklistItems, resolveWorklistItem } from '@/db/repo/worklists';
import { addSuppressedPhoneIdempotent } from '@/db/repo/suppressions';
import { setPolicyStatus } from '@/db/repo/policies';
import { setPhoneStatus } from '@/db/repo/clients';   // org-first update of contact_phones.status — add alongside existing client repo fns

async function getItem(orgId: string, id: string) {
const db = getServiceDb();
const items = await listWorklistItems(orgId, db);
return { db, item: items.find(i => i.id === id) ?? null };
}

export async function acceptSuppression(itemId: string, label: string): Promise<void> {
const ctx = await requireOrg();
const { db, item } = await getItem(ctx.orgId, itemId);
if (!item || item.kind !== 'suppression_suggestion') return;
await addSuppressedPhoneIdempotent(ctx.orgId, db, String(item.payload.phone), label || 'exclus', 'suggested-accepted', ctx.userId);
await resolveWorklistItem(ctx.orgId, db, itemId, 'accepted');
revalidatePath('/worklists');
}

export async function dismissItem(itemId: string): Promise<void> {
const ctx = await requireOrg();
const { db, item } = await getItem(ctx.orgId, itemId);
if (!item) return;
await resolveWorklistItem(ctx.orgId, db, itemId, 'dismissed');
revalidatePath('/worklists');
}

export async function confirmRenewal(itemId: string): Promise<void> {
const ctx = await requireOrg();
const { db, item } = await getItem(ctx.orgId, itemId);
if (!item || item.kind !== 'renewal_confirm') return;
const oldPolicyId = item.payload.oldPolicyId as string | null;
if (oldPolicyId) await setPolicyStatus(ctx.orgId, db, oldPolicyId, 'renewed');
await resolveWorklistItem(ctx.orgId, db, itemId, 'accepted');
revalidatePath('/worklists');
}

export async function markPhoneValid(itemId: string): Promise<void> {
const ctx = await requireOrg();
const { db, item } = await getItem(ctx.orgId, itemId);
if (!item || item.kind !== 'phone_conflict') return;
await setPhoneStatus(ctx.orgId, db, String(item.payload.phone), 'valid');
await resolveWorklistItem(ctx.orgId, db, itemId, 'accepted');
revalidatePath('/worklists');
}
