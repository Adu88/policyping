import Link from 'next/link';
import { Check, X } from 'lucide-react';
import { formatRoDate, formatPolicyType } from '@/lib/format';
import type { ExpiringPolicyRow } from '@/db/repo/policies';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { SubmitButton } from '@/components/SubmitButton';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';

/** Server action that records (or clears) a policy's renewal outcome (injected so
 * this presentational component stays free of server-only imports and testable). */
type OutcomeAction = (policyId: string, outcome: 'renewed' | 'lost' | 'clear') => Promise<void>;

// Per-row "did they renew with us?" control. A pending row shows the two one-click
// actions; a "lost" row shows the badge plus a win-back (Reînnoit) and an undo
// (Anulează → clears the mark). Each button is its own tiny server-action <form>,
// so it works without any client JS beyond the spinner. Renewed rows leave the
// active lists entirely (undo for those lives on the Reînnoiri page).
function OutcomeCell({ row, action }: { row: ExpiringPolicyRow; action: OutcomeAction }) {
  if (row.renewalOutcome === 'renewed') {
    return (
      <Badge variant="outline" className="border-green-300 text-green-700">
        reînnoit
      </Badge>
    );
  }
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {row.renewalOutcome === 'lost' && (
        <Badge variant="outline" className="border-red-300 text-red-700">
          pierdut
        </Badge>
      )}
      <form action={action.bind(null, row.policyId, 'renewed')}>
        <SubmitButton size="sm" variant="outline">
          <Check aria-hidden /> Reînnoit
        </SubmitButton>
      </form>
      {row.renewalOutcome === 'lost' ? (
        <form action={action.bind(null, row.policyId, 'clear')}>
          <SubmitButton size="sm" variant="ghost" className="text-muted-foreground">
            Anulează
          </SubmitButton>
        </form>
      ) : (
        <form action={action.bind(null, row.policyId, 'lost')}>
          <SubmitButton size="sm" variant="ghost" className="text-muted-foreground">
            <X aria-hidden /> Pierdut
          </SubmitButton>
        </form>
      )}
    </div>
  );
}

const MEMENTO_LABEL: Record<string, string> = {
  sent: 'trimis',
  delivered: 'livrat',
  failed: 'eșuat',
  failed_expired: 'eșuat (expirat)',
  skipped: 'omis',
};

// What to show in the Memento column: a queued reminder wins; otherwise the most
// recent processed one; excluded phones always read "exclus".
function mementoText(row: ExpiringPolicyRow, excluded: boolean): string {
  if (excluded) return 'exclus';
  // No phone → any queued reminder would just be skipped; say so plainly.
  if (row.phoneStatus === 'missing') return 'fără telefon';
  if (row.nextReminderDate) return `programat ${formatRoDate(row.nextReminderDate)}`;
  if (row.lastReminderStatus) {
    const label = MEMENTO_LABEL[row.lastReminderStatus] ?? row.lastReminderStatus;
    return row.lastReminderDate ? `${label} ${formatRoDate(row.lastReminderDate)}` : label;
  }
  return '—';
}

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
  emptyMessage = 'Nicio poliță nu expiră în fereastra selectată.',
  outcomeAction,
}: {
  rows: ExpiringPolicyRow[];
  suppressed?: ReadonlySet<string>;
  emptyMessage?: string;
  /** When provided, renders a "Rezultat" column with Reînnoit / Pierdut actions. */
  outcomeAction?: OutcomeAction;
}) {
  if (rows.length === 0) {
    return (
      <Card className="text-muted-foreground flex items-center justify-center py-16 text-sm">
        {emptyMessage}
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
            {outcomeAction && <TableHead>Rezultat</TableHead>}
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
                <TableCell className="whitespace-nowrap">
                  {formatPolicyType(row.type, row.subtype)}
                </TableCell>
                <TableCell className="tabular-nums">{row.serie}</TableCell>
                <TableCell className="tabular-nums">{row.plate ?? '—'}</TableCell>
                <TableCell className="tabular-nums">{formatRoDate(row.expiryDate)}</TableCell>
                <TableCell>
                  <PhoneCell row={row} excluded={excluded} />
                </TableCell>
                <TableCell className="text-muted-foreground">
                  {mementoText(row, excluded)}
                </TableCell>
                {outcomeAction && (
                  <TableCell>
                    <OutcomeCell row={row} action={outcomeAction} />
                  </TableCell>
                )}
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </Card>
  );
}
