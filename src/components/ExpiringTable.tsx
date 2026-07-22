import Link from 'next/link';
import { formatRoDate } from '@/lib/format';
import type { ExpiringPolicyRow } from '@/db/repo/policies';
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

function PhoneCell({ row, excluded }: { row: ExpiringPolicyRow; excluded: boolean }) {
  if (row.phoneStatus === 'missing') {
    return (
      <Badge variant="outline" className="text-muted-foreground">
        lipsește
      </Badge>
    );
  }
  return (
    <span className="flex flex-wrap items-center gap-2">
      <span className="tabular-nums">{row.phoneE164 ?? ''}</span>
      {row.phoneStatus === 'suspect' && (
        <Badge variant="outline" className="border-amber-300 text-amber-700">
          suspect
        </Badge>
      )}
      {row.optedOut && (
        <Badge variant="outline" className="text-muted-foreground">
          dezabonat
        </Badge>
      )}
      {excluded && (
        <Badge variant="outline" className="text-muted-foreground">
          exclus
        </Badge>
      )}
    </span>
  );
}

export function ExpiringTable({
  rows,
  suppressed = new Set<string>(),
}: {
  rows: ExpiringPolicyRow[];
  suppressed?: ReadonlySet<string>;
}) {
  if (rows.length === 0) {
    return (
      <Card className="text-muted-foreground flex items-center justify-center py-16 text-sm">
        Nicio poliță nu expiră în fereastra selectată.
      </Card>
    );
  }
  return (
    <Card className="overflow-hidden py-0">
      <Table>
        <TableHeader>
          <TableRow className="bg-muted/50 hover:bg-muted/50">
            <TableHead>Client</TableHead>
            <TableHead>Tip</TableHead>
            <TableHead>Serie</TableHead>
            <TableHead>Nr. înmatriculare</TableHead>
            <TableHead>Expiră la</TableHead>
            <TableHead>Telefon</TableHead>
            <TableHead>Memento</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row) => {
            const excluded = row.phoneE164 != null && suppressed.has(row.phoneE164);
            return (
              <TableRow key={row.policyId}>
                <TableCell>
                  <Link
                    href={`/clients/${row.clientId}`}
                    className="text-primary font-medium hover:underline"
                  >
                    {row.clientName}
                  </Link>
                </TableCell>
                <TableCell>
                  {row.type}
                  {row.subtype ? ` / ${row.subtype}` : ''}
                </TableCell>
                <TableCell className="tabular-nums">{row.serie}</TableCell>
                <TableCell className="tabular-nums">{row.plate ?? '—'}</TableCell>
                <TableCell className="tabular-nums">{formatRoDate(row.expiryDate)}</TableCell>
                <TableCell>
                  <PhoneCell row={row} excluded={excluded} />
                </TableCell>
                <TableCell className="text-muted-foreground">
                  {excluded
                    ? 'exclus'
                    : row.nextReminderDate
                      ? `programat ${formatRoDate(row.nextReminderDate)}`
                      : '—'}
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </Card>
  );
}
