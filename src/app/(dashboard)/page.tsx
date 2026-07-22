import { requireOrg } from '@/lib/auth/session';
import { getPooledDb } from '@/db/client';
import {
  EXPIRING_PAGE_LIMIT,
  listExpiringPolicies,
  listPolicyFilterOptions,
  type ExpiringFilter,
} from '@/db/repo/policies';
import { todayInBucharest } from '@/lib/dates';
import { getSuppressedSet } from '@/db/repo/orgs';
import { ExpiringFilters } from '@/components/ExpiringFilters';
import { ExpiringTable } from '@/components/ExpiringTable';

type SearchParams = { [key: string]: string | string[] | undefined };

function first(v: string | string[] | undefined): string | undefined {
  return Array.isArray(v) ? v[0] : v;
}

export default async function ExpiringSoonPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const params = await searchParams;
  const ctx = await requireOrg();
  const db = getPooledDb();
  const withinDaysRaw = Number(first(params.zile) ?? '30');
  const filter: ExpiringFilter = {
    withinDays: Number.isFinite(withinDaysRaw) && withinDaysRaw > 0 ? Math.min(withinDaysRaw, 365) : 30,
    type: first(params.tip) || undefined,
    insurer: first(params.asigurator) || undefined,
    month: first(params.luna) || undefined,
    reminderStatus: first(params.memento) || undefined,
    phoneStatus: (['valid', 'suspect', 'missing'] as const).find((s) => s === first(params.telefon)),
    q: first(params.cauta) || undefined,
  };
  const today = todayInBucharest();
  const [{ rows, total }, options, suppressed] = await Promise.all([
    listExpiringPolicies(ctx.orgId, today, filter, db),
    listPolicyFilterOptions(ctx.orgId, db),
    getSuppressedSet(ctx.orgId, db),
  ]);
  const current = Object.fromEntries(
    Object.entries(params).map(([k, v]) => [k, first(v) ?? '']),
  );
  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Polițe care expiră curând</h1>
        <p className="text-muted-foreground text-sm">
          Polițele din fereastra selectată, cu statusul telefonului și al mementoului.
        </p>
      </div>
      <ExpiringFilters options={options} current={current} />
      <p className="text-muted-foreground text-sm">
        {total > EXPIRING_PAGE_LIMIT
          ? `Primele ${EXPIRING_PAGE_LIMIT} din ${total} polițe — rafinați filtrele.`
          : `${total} ${total === 1 ? 'poliță găsită' : 'polițe găsite'}`}
      </p>
      <ExpiringTable rows={rows} suppressed={suppressed} />
    </div>
  );
}
