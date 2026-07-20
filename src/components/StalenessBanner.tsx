import type { Staleness } from '@/lib/staleness';

export function StalenessBanner({ staleness }: { staleness: Staleness }) {
  if (staleness.level === 'none') {
    return (
      <div
        role="status"
        className="border-b border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-900 md:px-6"
      >
        Niciun import încă. Încarcă primul raport de expirări.
      </div>
    );
  }
  const label =
    staleness.days === 0
      ? 'Ultimul import: azi'
      : staleness.days === 1
        ? 'Ultimul import: acum 1 zi'
        : `Ultimul import: acum ${staleness.days} zile`;
  if (staleness.level === 'stale') {
    return (
      <div
        role="alert"
        className="border-b border-red-200 bg-red-50 px-4 py-2 text-sm font-medium text-red-700 md:px-6"
      >
        {label} — importă un raport nou!
      </div>
    );
  }
  return (
    <div
      role="status"
      className="text-muted-foreground bg-muted/40 border-b px-4 py-2 text-sm md:px-6"
    >
      {label}
    </div>
  );
}
