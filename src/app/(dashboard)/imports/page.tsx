// src/app/(dashboard)/imports/page.tsx
import Link from 'next/link';
import { requireOrg } from '@/lib/auth/session';
import { getPooledDb } from '@/db/client';
import { listImportRuns, type ImportRunStatus } from '@/db/repo/imports';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { UploadForm } from './UploadForm';

function StatusBadge({ status }: { status: ImportRunStatus }) {
  if (status === 'done') return <Badge>finalizat</Badge>;
  if (status === 'failed') return <Badge variant="destructive">eșuat</Badge>;
  return <Badge variant="secondary">rulează</Badge>;
}

export default async function ImportsPage() {
  const ctx = await requireOrg();
  const runs = await listImportRuns(ctx.orgId, getPooledDb());
  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Importuri</h1>
      </div>
      <UploadForm orgId={ctx.orgId} />
      {runs.length === 0 ? (
        <Card className="text-muted-foreground flex items-center justify-center py-16 text-sm">
          Niciun import încă.
        </Card>
      ) : (
        <Card className="overflow-hidden py-0">
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/50 hover:bg-muted/50">
                <TableHead>Fișier</TableHead>
                <TableHead>Data</TableHead>
                <TableHead>Status</TableHead>
                <TableHead aria-label="Acțiuni" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {runs.map((r) => (
                <TableRow key={r.id}>
                  <TableCell className="font-medium">{r.filename}</TableCell>
                  <TableCell className="tabular-nums">{r.createdAt.toLocaleString('ro-RO')}</TableCell>
                  <TableCell>
                    <StatusBadge status={r.status} />
                  </TableCell>
                  <TableCell className="text-right">
                    <Link
                      href={`/imports/${r.id}`}
                      className="text-primary font-medium hover:underline"
                    >
                      detalii
                    </Link>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      )}
    </div>
  );
}
