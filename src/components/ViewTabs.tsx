'use client';

import type { ExpiringView, ExpiringViewCounts } from '@/db/repo/policies';
import { useNav } from '@/components/NavProgress';
import { cn } from '@/lib/utils';

const VIEWS: { key: ExpiringView; label: string }[] = [
  { key: 'programate', label: 'Programate' },
  { key: 'contactate', label: 'Contactate' },
  { key: 'probleme', label: 'Probleme' },
  { key: 'expirate', label: 'Expirate' },
];

export function ViewTabs({
  current,
  active,
  counts,
}: {
  current: Record<string, string>;
  active: ExpiringView;
  counts: ExpiringViewCounts;
}) {
  const { navigate } = useNav();

  // Switching tabs keeps the field filters but drops the period range, whose
  // meaning differs per tab (send date vs expiry date).
  function href(key: ExpiringView): string {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries(current)) {
      if (k === 'vedere' || k === 'de' || k === 'pana') continue;
      if (v) p.set(k, v);
    }
    if (key !== 'programate') p.set('vedere', key);
    const qs = p.toString();
    return qs ? `/?${qs}` : '/';
  }

  return (
    <div className="border-border flex gap-1 overflow-x-auto border-b">
      {VIEWS.map((v) => {
        const isActive = v.key === active;
        return (
          <button
            key={v.key}
            type="button"
            onClick={() => navigate(href(v.key))}
            aria-current={isActive ? 'page' : undefined}
            className={cn(
              '-mb-px cursor-pointer whitespace-nowrap border-b-2 px-4 py-2 text-sm font-medium transition-colors',
              isActive
                ? 'border-primary text-foreground'
                : 'text-muted-foreground hover:text-foreground border-transparent',
            )}
          >
            {v.label}
            <span className="text-muted-foreground ml-1.5 tabular-nums">{counts[v.key]}</span>
          </button>
        );
      })}
    </div>
  );
}
