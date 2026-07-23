import Link from 'next/link';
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
import { todayInBucharest } from '@/lib/dates';
import { getSuppressedSet } from '@/db/repo/orgs';
import { ExpiringFilters } from '@/components/ExpiringFilters';
import { ExpiringTable } from '@/components/ExpiringTable';
import { cn } from '@/lib/utils';

type SearchParams = { [key: string]: string | string[] | undefined };

function first(v: string | string[] | undefined): string | undefined {
  return Array.isArray(v) ? v[0] : v;
}

const VIEWS: { key: ExpiringView; label: string }[] = [
  { key: 'programate', label: 'Programate' },
  { key: 'contactate', label: 'Contactate' },
  { key: 'probleme', label: 'Probleme' },
  { key: 'expirate', label: 'Expirate' },
];

const EMPTY_MSG: Record<ExpiringView, string> = {
  programate: 'Nicio poliță programată pentru trimitere în fereastra selectată.',
  contactate: 'Nicio poliță contactată încă în fereastra selectată.',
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
  const withinDaysRaw = Number(first(params.zile) ?? '30');
  const view = (VIEWS.find((v) => v.key === first(params.vedere))?.key ?? 'programate') as ExpiringView;
  const filter: ExpiringFilter = {
    withinDays: Number.isFinite(withinDaysRaw) && withinDaysRaw > 0 ? Math.min(withinDaysRaw, 365) : 30,
    view,
    type: first(params.tip) || undefined,
    insurer: first(params.asigurator) || undefined,
    month: first(params.luna) || undefined,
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

  // Tab links preserve every active filter, only swapping the `vedere` param.
  function tabHref(key: ExpiringView): string {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries(current)) if (k !== 'vedere' && v) p.set(k, v);
    if (key !== 'programate') p.set('vedere', key);
    const qs = p.toString();
    return qs ? `/?${qs}` : '/';
  }

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Polițe care expiră curând</h1>
        <p className="text-muted-foreground text-sm">
          Programate (de trimis), contactate (deja notificate) și expirate.
        </p>
      </div>

      <div className="border-border flex gap-1 border-b">
        {VIEWS.map((v) => {
          const active = v.key === view;
          return (
            <Link
              key={v.key}
              href={tabHref(v.key)}
              aria-current={active ? 'page' : undefined}
              className={cn(
                '-mb-px border-b-2 px-4 py-2 text-sm font-medium transition-colors',
                active
                  ? 'border-primary text-foreground'
                  : 'text-muted-foreground hover:text-foreground border-transparent',
              )}
            >
              {v.label}
              <span className="text-muted-foreground ml-1.5 tabular-nums">{counts[v.key]}</span>
            </Link>
          );
        })}
      </div>

      <ExpiringFilters options={options} current={current} />
      <p className="text-muted-foreground text-sm">
        {total > EXPIRING_PAGE_LIMIT
          ? `Primele ${EXPIRING_PAGE_LIMIT} din ${total} polițe — rafinați filtrele.`
          : `${total} ${total === 1 ? 'poliță găsită' : 'polițe găsite'}`}
      </p>
      <ExpiringTable rows={rows} suppressed={suppressed} emptyMessage={EMPTY_MSG[view]} />
    </div>
  );
}
