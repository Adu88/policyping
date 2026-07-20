// src/app/(dashboard)/imports/[id]/page.tsx
import { notFound } from 'next/navigation';
import { TriangleAlert } from 'lucide-react';
import { requireOrg } from '@/lib/auth/session';
import { getPooledDb } from '@/db/client';
import { getImportRun, type ImportRunStatus } from '@/db/repo/imports';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';

function StatusBadge({ status }: { status: ImportRunStatus }) {
  if (status === 'done') return <Badge>finalizat</Badge>;
  if (status === 'failed') return <Badge variant="destructive">eșuat</Badge>;
  return <Badge variant="secondary">rulează</Badge>;
}

export default async function ImportDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await requireOrg();
  const run = await getImportRun(ctx.orgId, getPooledDb(), id);
  if (!run) notFound();
  const rep = (run.report ?? {}) as Record<string, unknown>;
  const rejects = run.rejects as { rowIndex?: number; reason: string; missing?: string[]; extra?: string[] }[];
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">Import: {run.filename}</h1>
        <StatusBadge status={run.status} />
      </div>
      {run.status === 'done' && (
        <Card>
          <CardContent className="text-sm">
            {String(rep.noi)} noi, {String(rep.actualizate)} actualizate, {String(rep.reinnoiri)} reînnoiri
            {Number(rep.deConfirmat) > 0 && ` (${String(rep.deConfirmat)} de confirmat)`}, {String(rep.respinse)} respinse,
            {' '}{String(rep.sugestiiExcludere)} sugestii de excludere, {String(rep.politeScurte)} polițe scurte.
          </CardContent>
        </Card>
      )}
      {typeof rep.avertismentAcoperire === 'string' && rep.avertismentAcoperire && (
        <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-sm font-medium text-red-700">
          <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span>{rep.avertismentAcoperire}</span>
        </div>
      )}
      {run.status === 'failed' && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-700">
          Import eșuat{Array.isArray(rep.blocat) ? `: ${(rep.blocat as string[]).join('; ')}` : ''}.
        </div>
      )}
      {rejects.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Rânduri respinse</CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="space-y-2 text-sm">
              {rejects.map((r, i) => (
                <li key={i} className="rounded-lg border px-3 py-2">
                  {r.rowIndex != null && <span className="text-muted-foreground mr-2">rând {r.rowIndex}</span>}
                  {r.reason}
                  {r.missing && r.missing.length > 0 && <span className="block text-xs text-red-700">coloane lipsă: {r.missing.join(', ')}</span>}
                  {r.extra && r.extra.length > 0 && <span className="block text-xs text-amber-700">coloane noi: {r.extra.join(', ')}</span>}
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
