import Link from 'next/link';
import { requireOrg } from '@/lib/auth/session';
import { getPooledDb } from '@/db/client';
import { getRenewalStats } from '@/db/repo/policies';
import { todayInBucharest, toIsoDate } from '@/lib/dates';
import { formatRoDate } from '@/lib/format';
import { SubmitButton } from '@/components/SubmitButton';
import { markRenewalOutcome } from '../actions';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';

export default async function ReinnoiriPage() {
  const ctx = await requireOrg();
  const db = getPooledDb();
  const stats = await getRenewalStats(ctx.orgId, db, toIsoDate(todayInBucharest()));

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Reînnoiri</h1>
        <p className="text-muted-foreground text-sm">
          Câți clienți își reînnoiesc asigurarea cu tine — inclusiv cei detectați automat
          (același vehicul, poliță nouă) când agentul a uitat să bifeze „Reînnoit de”.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader>
            <CardTitle className="text-muted-foreground text-sm font-medium">
              Clienți recurenți
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-3xl font-semibold tabular-nums">
              {stats.recurringClients}
              <span className="text-muted-foreground text-lg font-normal"> / {stats.totalClients}</span>
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="text-muted-foreground text-sm font-medium">
              Rată de reînnoire
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-3xl font-semibold tabular-nums">{stats.pct}%</p>
            {stats.pendingOutcome > 0 ? (
              <p className="text-muted-foreground text-xs">
                {stats.pendingOutcome} expirate fără rezultat stabilit
              </p>
            ) : (
              <p className="text-muted-foreground text-xs">din totalul clienților</p>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="text-muted-foreground text-sm font-medium">
              Pierdute
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-3xl font-semibold tabular-nums">{stats.lostClients}</p>
            <p className="text-muted-foreground text-xs">clienți marcați „pierdut”</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="text-muted-foreground text-sm font-medium">
              De confirmat
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-3xl font-semibold tabular-nums">{stats.pendingConfirm}</p>
            {stats.pendingConfirm > 0 ? (
              <Link href="/worklists" className="text-primary text-xs hover:underline">
                posibile reînnoiri de confirmat →
              </Link>
            ) : (
              <p className="text-muted-foreground text-xs">nimic de confirmat</p>
            )}
          </CardContent>
        </Card>
      </div>

      {stats.recent.length === 0 ? (
        <Card className="text-muted-foreground flex items-center justify-center py-16 text-sm">
          Nicio reînnoire înregistrată încă.
        </Card>
      ) : (
        <Card className="overflow-hidden py-0">
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/50 hover:bg-muted/50">
                <TableHead>Client</TableHead>
                <TableHead>Tip</TableHead>
                <TableHead>Nr. înmatriculare</TableHead>
                <TableHead>Poliță expira la</TableHead>
                <TableHead className="text-right">Rezultat</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {stats.recent.map((r) => (
                <TableRow key={r.policyId}>
                  <TableCell>
                    <Link
                      href={`/clients/${r.clientId}`}
                      className="text-primary font-medium hover:underline"
                    >
                      {r.clientName}
                    </Link>
                  </TableCell>
                  <TableCell>{r.type}</TableCell>
                  <TableCell className="tabular-nums">{r.plate ?? '—'}</TableCell>
                  <TableCell className="tabular-nums">{formatRoDate(r.expiryDate)}</TableCell>
                  <TableCell className="text-right">
                    {/* Undo a mistaken "Reînnoit": clears the mark and returns the
                        policy to the active lists. */}
                    <form action={markRenewalOutcome.bind(null, r.policyId, 'clear')}>
                      <SubmitButton size="sm" variant="ghost" className="text-muted-foreground">
                        Anulează
                      </SubmitButton>
                    </form>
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
