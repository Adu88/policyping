// src/app/(dashboard)/suppressions/actions.ts
'use server';
import { revalidatePath } from 'next/cache';
import { getServiceDb } from '@/db/client';
import { requireOrg } from '@/lib/auth/session';
import { addSuppressedPhoneIdempotent, removeSuppressedPhoneById } from '@/db/repo/suppressions';
import { normalizePhone } from '@/lib/normalize';

export async function addManualSuppression(formData: FormData): Promise<{ ok: boolean; error?: string }> {
const ctx = await requireOrg();
const parsed = normalizePhone(String(formData.get('phone') ?? ''));
if (!parsed.e164) return { ok: false, error: 'număr de mobil invalid (format: 07xxxxxxxx)' };
const label = String(formData.get('label') ?? '').trim() || 'exclus manual';
await addSuppressedPhoneIdempotent(ctx.orgId, getServiceDb(), parsed.e164, label, 'manual', ctx.userId);
revalidatePath('/suppressions');
return { ok: true };
}

export async function removeSuppression(id: string): Promise<void> {
const ctx = await requireOrg();
await removeSuppressedPhoneById(ctx.orgId, getServiceDb(), id);
revalidatePath('/suppressions');
}
