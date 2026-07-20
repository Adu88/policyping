// src/app/(dashboard)/messages/page.tsx
import { requireOrg } from '@/lib/auth/session';
import { getPooledDb } from '@/db/client';
import { listMessageLog } from '@/db/repo/messages';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';

const STATUS_RO: Record<string, string> = {
  sent: 'trimis', delivered: 'livrat', failed: 'eșuat', failed_expired: 'eșuat (expirat)', skipped: 'sărit',
};
const SKIP_RO: Record<string, string> = {
  opted_out: 'dezabonat', suppressed: 'număr exclus', suspect_phone: 'telefon suspect',
  missing_phone: 'telefon lipsă', policy_inactive: 'poliță inactivă',
};

function StatusBadge({ status }: { status: string }) {
  const label = STATUS_RO[status] ?? status;
  if (status === 'delivered') {
    return (
      <Badge variant="outline" className="border-emerald-300 text-emerald-700">
        {label}
      </Badge>
    );
  }
  if (status === 'failed' || status === 'failed_expired') {
    return <Badge variant="destructive">{label}</Badge>;
  }
  if (status === 'sent') {
    return <Badge variant="secondary">{label}</Badge>;
  }
  if (status === 'skipped') {
    return (
      <Badge variant="outline" className="text-muted-foreground">
        {label}
      </Badge>
    );
  }
  return <Badge variant="outline">{label}</Badge>;
}

export default async function MessagesPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const { status } = await searchParams;
  const ctx = await requireOrg();
  const rows = await listMessageLog(ctx.orgId, getPooledDb(), { status });
  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Jurnal mesaje</h1>
      </div>
      <nav className="flex flex-wrap gap-2">
        {['', 'sent', 'delivered', 'failed', 'skipped'].map((s) => {
          const active = status === s || (!status && !s);
          return (
            <Button key={s} asChild size="sm" variant={active ? 'default' : 'outline'}>
              <a href={s ? `/messages?status=${s}` : '/messages'}>
                {s === '' ? 'toate' : STATUS_RO[s] ?? s}
              </a>
            </Button>
          );
        })}
      </nav>
      {rows.length === 0 ? (
        <Card className="text-muted-foreground flex items-center justify-center py-16 text-sm">
          Niciun mesaj în jurnal.
        </Card>
      ) : (
        <Card className="overflow-hidden py-0">
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/50 hover:bg-muted/50">
                <TableHead>Data</TableHead>
                <TableHead>Client</TableHead>
                <TableHead>Poliță</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Detalii</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r) => (
                <TableRow key={r.reminderId}>
                  <TableCell className="tabular-nums">
                    {r.sentAt ? r.sentAt.toLocaleString('ro-RO') : '—'}
                  </TableCell>
                  <TableCell>{r.clientName}</TableCell>
                  <TableCell className="tabular-nums">{r.serie}</TableCell>
                  <TableCell>
                    <StatusBadge status={r.status} />
                  </TableCell>
                  <TableCell className="text-muted-foreground text-xs">
                    {r.skipReason ? SKIP_RO[r.skipReason] ?? r.skipReason : r.error ?? r.providerMessageId ?? ''}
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
