// src/app/(dashboard)/imports/[id]/page.tsx
import { notFound } from 'next/navigation';
import { requireOrg } from '@/lib/auth/session';
import { getPooledDb } from '@/db/client';
import { getImportRun } from '@/db/repo/imports';

export default async function ImportDetailPage({ params }: { params: Promise<{ id: string }> }) {
const { id } = await params;
const ctx = await requireOrg();
const run = await getImportRun(ctx.orgId, getPooledDb(), id);
if (!run) notFound();
const rep = (run.report ?? {}) as Record<string, unknown>;
const rejects = run.rejects as { rowIndex?: number; reason: string; missing?: string[]; extra?: string[] }[];
return (
  <main className="mx-auto max-w-3xl space-y-6 p-6">
    <h1 className="text-2xl font-semibold">Import: {run.filename}</h1>
    {run.status === 'done' && (
      <p className="rounded bg-green-50 p-3 text-sm">
        {String(rep.noi)} noi, {String(rep.actualizate)} actualizate, {String(rep.reinnoiri)} reînnoiri
        {Number(rep.deConfirmat) > 0 && ` (${String(rep.deConfirmat)} de confirmat)`}, {String(rep.respinse)} respinse,
        {' '}{String(rep.sugestiiExcludere)} sugestii de excludere, {String(rep.politeScurte)} polițe scurte.
      </p>
    )}
    {typeof rep.avertismentAcoperire === 'string' && rep.avertismentAcoperire && (
      <p className="rounded bg-red-50 p-3 text-sm font-medium text-red-700">⚠ {rep.avertismentAcoperire}</p>
    )}
    {run.status === 'failed' && (
      <p className="rounded bg-red-50 p-3 text-sm text-red-700">Import eșuat{Array.isArray(rep.blocat) ? `: ${(rep.blocat as string[]).join('; ')}` : ''}.</p>
    )}
    {rejects.length > 0 && (
      <section>
        <h2 className="mb-2 font-medium">Rânduri respinse</h2>
        <ul className="space-y-1 text-sm">
          {rejects.map((r, i) => (
            <li key={i} className="rounded border p-2">
              {r.rowIndex != null && <span className="mr-2 text-gray-500">rând {r.rowIndex}</span>}
              {r.reason}
              {r.missing && r.missing.length > 0 && <span className="block text-xs text-red-600">coloane lipsă: {r.missing.join(', ')}</span>}
              {r.extra && r.extra.length > 0 && <span className="block text-xs text-orange-600">coloane noi: {r.extra.join(', ')}</span>}
            </li>
          ))}
        </ul>
      </section>
    )}
  </main>
);
}
