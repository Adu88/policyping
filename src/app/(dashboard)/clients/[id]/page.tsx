// src/app/(dashboard)/clients/[id]/page.tsx
import { notFound } from 'next/navigation';
import { requireOrg } from '@/lib/auth/session';
import { getPooledDb } from '@/db/client';
import { getClientDetail } from '@/db/repo/clients';
import { togglePhoneOptOut, applyPolicyAction } from './actions';
import { cn } from '@/lib/utils';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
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
  active: 'activă', renewed: 'reînnoită', expired: 'expirată',
  cancelled: 'reziliată', sold: 'mașină vândută', muted: 'fără reamintiri',
};

const STATUS_VARIANT: Record<string, 'default' | 'secondary' | 'outline' | 'destructive'> = {
  active: 'default', renewed: 'secondary', expired: 'destructive',
  cancelled: 'outline', sold: 'outline', muted: 'outline',
};

export default async function ClientPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await requireOrg();
  const d = await getClientDetail(ctx.orgId, getPooledDb(), id);
  if (!d) notFound();
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">{d.fullName}</h1>
        {d.isCompany && <Badge variant="secondary">firmă</Badge>}
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Telefoane</CardTitle>
        </CardHeader>
        <CardContent>
          <ul className="flex flex-col gap-2">
            {d.phones.map((p) => (
              <li
                key={p.id}
                className="flex flex-wrap items-center gap-3 rounded-lg border p-3 text-sm"
              >
                <span className="tabular-nums">{p.e164}</span>
                {p.status === 'valid' ? (
                  <Badge variant="secondary">valid</Badge>
                ) : (
                  <Badge variant="outline" className="border-amber-300 text-amber-700">
                    suspect
                  </Badge>
                )}
                <form
                  action={async () => {
                    'use server';
                    await togglePhoneOptOut(d.id, p.id, !p.optedOut);
                  }}
                  className="ml-auto"
                >
                  <Button
                    type="submit"
                    variant="link"
                    size="sm"
                    className={cn('h-auto px-0', !p.optedOut && 'text-destructive')}
                  >
                    {p.optedOut ? 'reactivează mesajele' : 'dezabonează (STOP)'}
                  </Button>
                </form>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>

      <Card className="pb-0">
        <CardHeader>
          <CardTitle>Polițe</CardTitle>
        </CardHeader>
        <Table>
          <TableHeader>
            <TableRow className="bg-muted/50 hover:bg-muted/50">
              <TableHead>Serie</TableHead>
              <TableHead>Tip</TableHead>
              <TableHead>Nr. înmatric.</TableHead>
              <TableHead>Expiră</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Acțiuni</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {d.policies.map((p) => (
              <TableRow key={p.id}>
                <TableCell className="tabular-nums">{p.serie}</TableCell>
                <TableCell>{p.type}</TableCell>
                <TableCell className="tabular-nums">{p.plate ?? '—'}</TableCell>
                <TableCell className="tabular-nums">{p.expiryIso}</TableCell>
                <TableCell>
                  <Badge variant={STATUS_VARIANT[p.status] ?? 'secondary'}>
                    {STATUS_RO[p.status] ?? p.status}
                  </Badge>
                </TableCell>
                <TableCell>
                  {p.status === 'active' && (
                    <div className="flex flex-wrap gap-3">
                      {(['sold', 'cancelled', 'muted'] as const).map((a) => (
                        <form
                          key={a}
                          action={async () => {
                            'use server';
                            await applyPolicyAction(d.id, p.id, a);
                          }}
                          className="inline"
                        >
                          <Button type="submit" variant="link" size="sm" className="h-auto px-0">
                            {a === 'sold' ? 'mașină vândută' : a === 'cancelled' ? 'reziliată' : 'nu reaminti'}
                          </Button>
                        </form>
                      ))}
                    </div>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Mesaje trimise</CardTitle>
        </CardHeader>
        <CardContent>
          <ul className="flex flex-col gap-2 text-sm">
            {d.messages.filter((m) => m.sentAt).map((m, i) => (
              <li
                key={i}
                className="flex flex-wrap items-center gap-2 rounded-lg border p-2.5"
              >
                <span className="text-muted-foreground tabular-nums">
                  {m.sentAt!.toLocaleString('ro-RO')}
                </span>
                <span className="text-muted-foreground">· polița {m.label}</span>
                <Badge variant="secondary" className="ml-auto">
                  {m.status}
                </Badge>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>
    </div>
  );
}
