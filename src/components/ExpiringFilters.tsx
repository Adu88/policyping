'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Search } from 'lucide-react';
import type { FilterOptions } from '@/db/repo/policies';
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

type Values = {
  zile: string;
  tip: string;
  asigurator: string;
  luna: string;
  telefon: string;
  cauta: string;
};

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
  const router = useRouter();
  const [zile, setZile] = useState(current.zile || '30');
  const [tip, setTip] = useState(current.tip || ALL);
  const [asigurator, setAsigurator] = useState(current.asigurator || ALL);
  const [luna, setLuna] = useState(current.luna || '');
  const [telefon, setTelefon] = useState(current.telefon || ALL);
  const [cauta, setCauta] = useState(current.cauta || '');
  // The active tab lives in `vedere`; preserve it on every filter navigation.
  const vedere = current.vedere || '';
  // The "Fereastră" (next-N-days) window is meaningless on the Expirate tab, which
  // shows everything already past — hide it there so changing it isn't a silent no-op.
  const showWindow = vedere !== 'expirate';

  function apply(next: Partial<Values>) {
    const v: Values = { zile, tip, asigurator, luna, telefon, cauta, ...next };
    const p = new URLSearchParams();
    if (vedere) p.set('vedere', vedere);
    if (v.zile) p.set('zile', v.zile);
    if (v.tip !== ALL) p.set('tip', v.tip);
    if (v.asigurator !== ALL) p.set('asigurator', v.asigurator);
    if (v.luna) p.set('luna', v.luna);
    if (v.telefon !== ALL) p.set('telefon', v.telefon);
    if (v.cauta.trim()) p.set('cauta', v.cauta.trim());
    const qs = p.toString();
    // replace(), not push(): live filtering must not flood the back button.
    router.replace(qs ? `/?${qs}` : '/');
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
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
            {showWindow && (
              <Field label="Fereastră">
                <Select value={zile} onValueChange={(v) => { setZile(v); apply({ zile: v }); }}>
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="7">7 zile</SelectItem>
                    <SelectItem value="30">30 de zile</SelectItem>
                    <SelectItem value="60">60 de zile</SelectItem>
                    <SelectItem value="90">90 de zile</SelectItem>
                  </SelectContent>
                </Select>
              </Field>
            )}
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
            <Field label="Luna expirării">
              <Input
                type="month"
                value={luna}
                onChange={(e) => { setLuna(e.target.value); apply({ luna: e.target.value }); }}
              />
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
