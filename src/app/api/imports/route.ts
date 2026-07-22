import { NextRequest, NextResponse } from 'next/server';
import { getServiceDb, getServiceSupabase } from '@/db/client';
import { getSessionOrg } from '@/lib/auth/session';   // slice F Task F1
import { runImport } from '@/lib/import/run';

// A large portfolio does many inserts — give the function generous headroom.
export const maxDuration = 300;

export async function POST(req: NextRequest) {
const session = await getSessionOrg();
if (!session) return NextResponse.json({ error: 'neautentificat' }, { status: 401 });

const { storagePath, filename } = await req.json();
if (typeof storagePath !== 'string' || typeof filename !== 'string') {
  return NextResponse.json({ error: 'cerere invalidă' }, { status: 400 });
}
// The service-role download bypasses storage RLS — the path MUST live inside
// this org's prefix or any tenant could import another tenant's export (review CRITICAL-2).
if (!storagePath.startsWith(`${session.orgId}/`) || storagePath.includes('..')) {
  return NextResponse.json({ error: 'cerere invalidă' }, { status: 400 });
}

const db = getServiceDb();
try {
  const out = await runImport(session.orgId, db, {
    storagePath, filename, uploadedBy: session.userId,
    fetchFile: async (p) => {
      const { data, error } = await getServiceSupabase().storage.from('imports').download(p);
      if (error || !data) throw new Error(`descărcare eșuată: ${error?.message}`);
      return await data.arrayBuffer();
    },
  });
  return NextResponse.json(out, { status: out.status === 'done' ? 200 : 422 });
} catch (e) {
  if (String(e).includes('rulează deja')) return NextResponse.json({ error: 'un import rulează deja' }, { status: 409 });
  throw e;
}
}
