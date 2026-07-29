import { requireOrg } from '@/lib/auth/session';
import { getPooledDb } from '@/db/client';
import {
  EXPIRING_PAGE_LIMIT,
  countExpiringViews,
  listExpiringPolicies,
  listPolicyFilterOptions,
  type ExpiringFilter,
  type ExpiringView,
} from '@/db/repo/policies';
import { todayInBucharest, toIsoDate, isRealCalDate } from '@/lib/dates';
import { getSuppressedSet } from '@/db/repo/orgs';
import { ExpiringFilters } from '@/components/ExpiringFilters';
import { ExpiringTable } from '@/components/ExpiringTable';
import { PeriodPicker } from '@/components/PeriodPicker';
import { ViewTabs } from '@/components/ViewTabs';
import { markRenewalOutcome } from './actions';

type SearchParams = { [key: string]: string | string[] | undefined };

function first(v: string | string[] | undefined): string | undefined {
  return Array.isArray(v) ? v[0] : v;
}

// A date query param is trusted only if it's a real YYYY-MM-DD; anything else
// (typo, stale bookmark, bot probe) is dropped so it can't reach the date column
// and throw an unhandled 500.
function validDate(v: string | undefined): string | undefined {
  if (!v) return undefined;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
  if (!m) return undefined;
  const cand = { y: Number(m[1]), m: Number(m[2]), d: Number(m[3]) };
  return isRealCalDate(cand) ? v : undefined;
}

const VIEWS: { key: ExpiringView; label: string }[] = [
  { key: 'programate', label: 'Programate' },
  { key: 'contactate', label: 'Contactate' },
  { key: 'probleme', label: 'Probleme' },
  { key: 'expirate', label: 'Expirate' },
];

const EMPTY_MSG: Record<ExpiringView, string> = {
  programate: 'Nicio poliță programată pentru trimitere în fereastra selectată.',
  contactate: 'Niciun client contactat în perioada selectată.',
  probleme: 'Nicio poliță cu probleme de contact (telefon lipsă sau mesaj eșuat).',
  expirate: 'Nicio poliță expirată.',
};

export default async function ExpiringSoonPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const params = await searchParams;
  const ctx = await requireOrg();
  const db = getPooledDb();
  const view = (VIEWS.find((v) => v.key === first(params.vedere))?.key ?? 'programate') as ExpiringView;
  const filter: ExpiringFilter = {
    view,
    from: validDate(first(params.de)),
    to: validDate(first(params.pana)),
    type: first(params.tip) || undefined,
    insurer: first(params.asigurator) || undefined,
    phoneStatus: (['valid', 'suspect', 'missing'] as const).find((s) => s === first(params.telefon)),
    q: first(params.cauta) || undefined,
  };
  const today = todayInBucharest();
  const [{ rows, total }, counts, options, suppressed] = await Promise.all([
    listExpiringPolicies(ctx.orgId, today, filter, db),
    countExpiringViews(ctx.orgId, today, filter, db),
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
          Programate (de trimis), contactate (deja notificate) și expirate.
        </p>
      </div>

      <ViewTabs current={current} active={view} counts={counts} />

      {view !== 'expirate' && (
        <PeriodPicker current={current} view={view} today={toIsoDate(today)} />
      )}
      <ExpiringFilters options={options} current={current} />
      <p className="text-muted-foreground text-sm">
        {total > EXPIRING_PAGE_LIMIT
          ? `Primele ${EXPIRING_PAGE_LIMIT} din ${total} polițe — rafinați filtrele.`
          : `${total} ${total === 1 ? 'poliță găsită' : 'polițe găsite'}`}
      </p>
      <ExpiringTable
        rows={rows}
        suppressed={suppressed}
        emptyMessage={EMPTY_MSG[view]}
        outcomeAction={markRenewalOutcome}
      />
    </div>
  );
}
