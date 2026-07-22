// src/app/(dashboard)/suppressions/page.tsx
import { requireOrg } from '@/lib/auth/session';
import { getPooledDb } from '@/db/client';
import { listSuppressedPhonesWithCounts } from '@/db/repo/suppressions';
import { addManualSuppression, removeSuppression } from './actions';
import { Card, CardContent } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { SubmitButton } from '@/components/SubmitButton';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';

export default async function SuppressionsPage() {
  const ctx = await requireOrg();
  const rows = await listSuppressedPhonesWithCounts(ctx.orgId, getPooledDb());
  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Numere excluse de la trimitere</h1>
        <p className="text-muted-foreground text-sm">
          Numerele din această listă NU primesc SMS-uri automate (ex: telefonul agenției,
          sub-brokeri, angajați). Diferit de dezabonare — aceea aparține clientului.
        </p>
      </div>
      <Card>
        <CardContent>
          <form
            action={async (fd: FormData) => {
              'use server';
              await addManualSuppression(fd);
            }}
            className="flex flex-col gap-4 sm:flex-row sm:items-end"
          >
            <div className="flex flex-col gap-1.5 sm:flex-1">
              <Label htmlFor="phone">Număr</Label>
              <Input id="phone" name="phone" placeholder="07xxxxxxxx" />
            </div>
            <div className="flex flex-col gap-1.5 sm:flex-1">
              <Label htmlFor="label">Etichetă</Label>
              <Input id="label" name="label" placeholder="etichetă (ex: Ion — sub-broker)" />
            </div>
            <SubmitButton>Adaugă</SubmitButton>
          </form>
        </CardContent>
      </Card>
      <Card className="overflow-hidden py-0">
        <Table>
          <TableHeader>
            <TableRow className="bg-muted/50 hover:bg-muted/50">
              <TableHead>Număr</TableHead>
              <TableHead>Etichetă</TableHead>
              <TableHead>Sursă</TableHead>
              <TableHead>Clienți afectați</TableHead>
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r) => (
              <TableRow key={r.id}>
                <TableCell className="tabular-nums">{r.e164}</TableCell>
                <TableCell>{r.label}</TableCell>
                <TableCell>{r.source === 'manual' ? 'manual' : 'sugestie acceptată'}</TableCell>
                <TableCell className="tabular-nums">{r.affectedClients}</TableCell>
                <TableCell className="text-right">
                  <form
                    action={async () => {
                      'use server';
                      await removeSuppression(r.id);
                    }}
                  >
                    <SubmitButton variant="outline" size="sm">
                      elimină
                    </SubmitButton>
                  </form>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Card>
    </div>
  );
}
