// src/app/(dashboard)/worklists/page.tsx
import { requireOrg } from '@/lib/auth/session';
import { getPooledDb } from '@/db/client';
import { listWorklistItems } from '@/db/repo/worklists';
import { listFailedReminders } from '@/db/repo/reminders';   // status in (failed, failed_expired), org-first — add alongside existing fns
import { acceptSuppression, dismissItem, confirmRenewal, markPhoneValid } from './actions';
import { Card, CardHeader, CardTitle, CardAction } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { SubmitButton } from '@/components/SubmitButton';
import { Input } from '@/components/ui/input';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';

const KIND_TITLES: Record<string, string> = {
suppression_suggestion: 'Sugestii de excludere',
phone_conflict: 'Conflicte de telefon',
renewal_confirm: 'Reînnoiri de confirmat',
duplicate_suspect: 'Posibile dubluri',
possibly_lapsed: 'Posibil reziliate / pierdute',
};

export default async function WorklistsPage() {
const ctx = await requireOrg();
const db = getPooledDb();
const items = await listWorklistItems(ctx.orgId, db);
const failed = await listFailedReminders(ctx.orgId, db);
const byKind = new Map<string, typeof items>();
for (const i of items) (byKind.get(i.kind) ?? byKind.set(i.kind, []).get(i.kind)!).push(i);

return (
  <div className="flex flex-col gap-5">
    <div>
      <h1 className="text-2xl font-semibold tracking-tight">De rezolvat</h1>
    </div>
    {[...byKind.entries()].map(([kind, list]) => (
      <Card key={kind} className="gap-0 overflow-hidden py-0">
        <CardHeader className="border-b py-4">
          <CardTitle>{KIND_TITLES[kind] ?? kind}</CardTitle>
          <CardAction>
            <Badge variant="secondary">{list.length}</Badge>
          </CardAction>
        </CardHeader>
        <Table>
          <TableBody>
            {list.map(item => (
              <TableRow key={item.id}>
                <TableCell className="whitespace-normal align-middle">
                  {kind === 'suppression_suggestion' && `${String(item.payload.phone)} — apare la ${String(item.payload.clientCount)} clienți (${item.payload.reason === 'agent-phone' ? 'telefonul agentului' : 'frecvență'})`}
                  {kind === 'phone_conflict' && `${String(item.payload.phone)} — nume diferite: ${(item.payload.names as string[]).join(', ')}`}
                  {kind === 'renewal_confirm' && String(item.payload.reason)}
                  {kind === 'duplicate_suspect' && `rând ${String(item.payload.rowIndex)} pare dublura poliței ${String(item.payload.existingSerie)}`}
                  {kind === 'possibly_lapsed' && `polița ${String(item.payload.serie)} lipsește din export deși fereastra îi acoperea expirarea`}
                </TableCell>
                <TableCell className="align-middle text-right">
                  <div className="flex flex-wrap items-center justify-end gap-2">
                    {kind === 'suppression_suggestion' && (
                      <form action={async (fd: FormData) => { 'use server'; await acceptSuppression(item.id, String(fd.get('label') ?? '')); }} className="flex flex-wrap items-center gap-2">
                        <Input name="label" aria-label="Etichetă" placeholder="etichetă (ex: Ion — sub-broker)" className="h-7 w-48" />
                        <SubmitButton size="sm">Exclude</SubmitButton>
                      </form>
                    )}
                    {kind === 'renewal_confirm' && (
                      <form action={async () => { 'use server'; await confirmRenewal(item.id); }}>
                        <SubmitButton size="sm">Confirmă reînnoirea</SubmitButton>
                      </form>
                    )}
                    {kind === 'phone_conflict' && (
                      <form action={async () => { 'use server'; await markPhoneValid(item.id); }}>
                        <SubmitButton size="sm">Numărul e corect</SubmitButton>
                      </form>
                    )}
                    <form action={async () => { 'use server'; await dismissItem(item.id); }}>
                      <SubmitButton variant="outline" size="sm">Ignoră</SubmitButton>
                    </form>
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Card>
    ))}
    <Card className="gap-0 overflow-hidden py-0">
      <CardHeader className="border-b py-4">
        <CardTitle>Trimiteri eșuate</CardTitle>
        <CardAction>
          <Badge variant="secondary">{failed.length}</Badge>
        </CardAction>
      </CardHeader>
      {failed.length === 0 ? (
        <div className="text-muted-foreground flex items-center justify-center py-16 text-sm">
          Nicio trimitere eșuată.
        </div>
      ) : (
        <Table>
          <TableHeader>
            <TableRow className="bg-muted/50 hover:bg-muted/50">
              <TableHead>Client</TableHead>
              <TableHead>Etichetă</TableHead>
              <TableHead>Expiră</TableHead>
              <TableHead>Status</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {failed.map(f => (
              <TableRow key={f.reminderId}>
                <TableCell className="font-medium">{f.clientName}</TableCell>
                <TableCell className="text-muted-foreground">{f.label}</TableCell>
                <TableCell className="tabular-nums">{f.expiryIso}</TableCell>
                <TableCell className="whitespace-normal">
                  <Badge variant="destructive">{f.error ?? f.status}</Badge>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </Card>
  </div>
);
}
