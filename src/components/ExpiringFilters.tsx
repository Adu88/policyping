'use client';

import { useEffect, useRef, useState } from 'react';
import { Search } from 'lucide-react';
import type { FilterOptions } from '@/db/repo/policies';
import { useNav } from '@/components/NavProgress';
import { Card, CardContent } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

// Radix Select forbids an empty-string item value, so "all" is the sentinel
// for "no filter" and is stripped from the query string.
const ALL = 'all';

type Values = { tip: string; asigurator: string; telefon: string; cauta: string };

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label className="text-muted-foreground text-xs font-medium">{label}</Label>
      {children}
    </div>
  );
}

export function ExpiringFilters({
  options,
  current,
}: {
  options: FilterOptions;
  current: Record<string, string>;
}) {
  const { navigate } = useNav();
  const [tip, setTip] = useState(current.tip || ALL);
  const [asigurator, setAsigurator] = useState(current.asigurator || ALL);
  const [telefon, setTelefon] = useState(current.telefon || ALL);
  const [cauta, setCauta] = useState(current.cauta || '');

  // Params this component doesn't own but must carry through: the active tab and
  // the period range (owned by PeriodPicker).
  const preserved: [string, string][] = (['vedere', 'de', 'pana'] as const)
    .map((k) => [k, current[k] || ''] as [string, string])
    .filter(([, v]) => v);

  function apply(next: Partial<Values>) {
    const v: Values = { tip, asigurator, telefon, cauta, ...next };
    const p = new URLSearchParams();
    for (const [k, val] of preserved) p.set(k, val);
    if (v.tip !== ALL) p.set('tip', v.tip);
    if (v.asigurator !== ALL) p.set('asigurator', v.asigurator);
    if (v.telefon !== ALL) p.set('telefon', v.telefon);
    if (v.cauta.trim()) p.set('cauta', v.cauta.trim());
    const qs = p.toString();
    // navigate() (not router.replace): shows the shared spinner during the
    // re-render, and still avoids flooding the back button.
    navigate(qs ? `/?${qs}` : '/');
  }

  // Free-text search is debounced; skip the initial mount so loading the page
  // doesn't immediately re-navigate to the same URL.
  const mounted = useRef(false);
  useEffect(() => {
    if (!mounted.current) {
      mounted.current = true;
      return;
    }
    const t = setTimeout(() => apply({ cauta }), 400);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cauta]);

  return (
    <Card>
      <CardContent>
        <div className="flex flex-col gap-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <Field label="Tip">
              <Select value={tip} onValueChange={(v) => { setTip(v); apply({ tip: v }); }}>
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL}>Toate</SelectItem>
                  {options.types.map((t) => (
                    <SelectItem key={t} value={t}>
                      {t}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field label="Asigurător">
              <Select value={asigurator} onValueChange={(v) => { setAsigurator(v); apply({ asigurator: v }); }}>
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL}>Toți</SelectItem>
                  {options.insurers.map((i) => (
                    <SelectItem key={i} value={i}>
                      {i}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field label="Status telefon">
              <Select value={telefon} onValueChange={(v) => { setTelefon(v); apply({ telefon: v }); }}>
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL}>Toate</SelectItem>
                  <SelectItem value="valid">valid</SelectItem>
                  <SelectItem value="suspect">suspect</SelectItem>
                  <SelectItem value="missing">lipsește</SelectItem>
                </SelectContent>
              </Select>
            </Field>
          </div>
          <div className="relative">
            <Search
              className="text-muted-foreground pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2"
              aria-hidden
            />
            <Input
              type="search"
              value={cauta}
              onChange={(e) => setCauta(e.target.value)}
              placeholder="Caută după nume, număr de înmatriculare sau serie…"
              className="pl-9"
            />
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
