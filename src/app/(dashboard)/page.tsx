import { requireOrg } from '@/lib/auth/session';
import { getPooledDb } from '@/db/client';
import { EXPIRING_PAGE_LIMIT, listExpiringPolicies, listPolicyFilterOptions, type ExpiringFilter } from '@/db/repo/policies';
import { todayInBucharest } from '@/lib/dates';
import { ExpiringFilters } from '@/components/ExpiringFilters';
import { ExpiringTable } from '@/components/ExpiringTable';

type SearchParams = { [key: string]: string | string[] | undefined };

function first(v: string | string[] | undefined): string | undefined {
  return Array.isArray(v) ? v[0] : v;
}

export default async function ExpiringSoonPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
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
  const [{ rows, total }, options] = await Promise.all([
    listExpiringPolicies(ctx.orgId, today, filter, db),
    listPolicyFilterOptions(ctx.orgId, db),
  ]);
  const current = Object.fromEntries(
    Object.entries(params).map(([k, v]) => [k, first(v) ?? '']),
  );
  return (
    <section className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold">Polițe care expiră curând</h1>
      <ExpiringFilters options={options} current={current} />
      <p className="text-sm text-gray-500">
        {total > EXPIRING_PAGE_LIMIT
          ? `primele ${EXPIRING_PAGE_LIMIT} din ${total} polițe — rafinați filtrele`
          : `${total} polițe găsite`}
      </p>
      <ExpiringTable rows={rows} />
    </section>
  );
}
