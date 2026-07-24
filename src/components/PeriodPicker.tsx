'use client';

import type { ExpiringView } from '@/db/repo/policies';
import { useNav } from '@/components/NavProgress';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

function iso(d: Date): string {
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
}
function addDays(d: Date, n: number): Date {
  const r = new Date(d);
  r.setDate(r.getDate() + n);
  return r;
}

type Shortcut = { key: string; label: string; from: string; to: string };

// Absolute date ranges computed from the SERVER's Bucharest "today" (passed in),
// not the browser clock — so the chips line up with the server-side cutoffs.
// Programate/Probleme look FORWARD (send/expiry are upcoming); Contactate looks
// BACKWARD (contact dates are in the past).
function shortcuts(todayIso: string, view: ExpiringView): Shortcut[] {
  const [y, mo, d] = todayIso.split('-').map(Number);
  const today = new Date(y, mo - 1, d); // local midnight of the server's calendar day
  const dow = today.getDay(); // 0=Sun … 6=Sat
  const thisMonday = addDays(today, -((dow + 6) % 7)); // Monday of the current week

  if (view === 'contactate') {
    const yesterday = addDays(today, -1);
    const lastMonday = addDays(thisMonday, -7);
    const lastSunday = addDays(thisMonday, -1);
    const firstThisMonth = new Date(y, mo - 1, 1);
    const firstLastMonth = new Date(y, mo - 2, 1);
    const lastLastMonth = new Date(y, mo - 1, 0);
    return [
      { key: 'azi', label: 'Azi', from: iso(today), to: iso(today) },
      { key: 'ieri', label: 'Ieri', from: iso(yesterday), to: iso(yesterday) },
      { key: 'sapt', label: 'Săptămâna asta', from: iso(thisMonday), to: iso(today) },
      { key: 'saptt', label: 'Săptămâna trecută', from: iso(lastMonday), to: iso(lastSunday) },
      { key: 'luna', label: 'Luna asta', from: iso(firstThisMonth), to: iso(today) },
      { key: 'lunat', label: 'Luna trecută', from: iso(firstLastMonth), to: iso(lastLastMonth) },
    ];
  }

  const thisSunday = addDays(today, (7 - dow) % 7);
  const daysToNextMon = ((1 - dow + 7) % 7) || 7;
  const nextMonday = addDays(today, daysToNextMon);
  const nextSunday = addDays(nextMonday, 6);
  const endThisMonth = new Date(y, mo, 0);
  const firstNextMonth = new Date(y, mo, 1);
  const endNextMonth = new Date(y, mo + 1, 0);
  const tomorrow = addDays(today, 1);
  return [
    { key: 'maine', label: 'Mâine', from: iso(tomorrow), to: iso(tomorrow) },
    { key: 'sapt', label: 'Săptămâna asta', from: iso(today), to: iso(thisSunday) },
    { key: 'saptv', label: 'Săptămâna viitoare', from: iso(nextMonday), to: iso(nextSunday) },
    { key: 'luna', label: 'Luna asta', from: iso(today), to: iso(endThisMonth) },
    { key: 'lunav', label: 'Luna viitoare', from: iso(firstNextMonth), to: iso(endNextMonth) },
  ];
}

export function PeriodPicker({
  current,
  view,
  today,
}: {
  current: Record<string, string>;
  view: ExpiringView;
  today: string;
}) {
  const { navigate } = useNav();
  const de = current.de || '';
  const pana = current.pana || '';
  const scs = shortcuts(today, view);
  const active =
    !de && !pana ? 'toate' : (scs.find((s) => s.from === de && s.to === pana)?.key ?? 'custom');

  // Preserve every other param (tab + field filters); only swap de/pana.
  function go(next: { de?: string; pana?: string }) {
    // Guard an inverted custom range so it doesn't silently match nothing.
    let { de: nde, pana: npana } = next;
    if (nde && npana && nde > npana) [nde, npana] = [npana, nde];
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries(current)) if (k !== 'de' && k !== 'pana' && v) p.set(k, v);
    if (nde) p.set('de', nde);
    if (npana) p.set('pana', npana);
    const qs = p.toString();
    navigate(qs ? `/?${qs}` : '/');
  }

  // Open the native date picker on a click ANYWHERE in the field, not only on
  // the small calendar glyph. showPicker() may throw without a user gesture.
  const openPicker = (e: React.MouseEvent<HTMLInputElement>) => {
    try {
      e.currentTarget.showPicker?.();
    } catch {
      /* ignore — falls back to the browser default */
    }
  };

  const label =
    view === 'programate'
      ? 'Când se trimit mesajele'
      : view === 'contactate'
        ? 'Când au fost contactați'
        : 'Când expiră polițele';

  return (
    <Card>
      <CardContent className="flex flex-col gap-3">
        <Label className="text-muted-foreground text-xs font-medium">{label}</Label>
        <div className="flex flex-wrap gap-1.5">
          {scs.map((s) => (
            <Button
              key={s.key}
              type="button"
              size="sm"
              variant={active === s.key ? 'default' : 'outline'}
              onClick={() => go({ de: s.from, pana: s.to })}
            >
              {s.label}
            </Button>
          ))}
          <Button
            type="button"
            size="sm"
            variant={active === 'toate' ? 'default' : 'outline'}
            onClick={() => go({})}
          >
            Toate
          </Button>
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <div className="flex flex-col gap-1">
            <Label htmlFor="pp-de" className="text-muted-foreground text-xs">
              De la
            </Label>
            <Input
              id="pp-de"
              type="date"
              value={de}
              onClick={openPicker}
              onChange={(e) => go({ de: e.target.value, pana: pana || e.target.value })}
              className="w-auto cursor-pointer"
            />
          </div>
          <div className="flex flex-col gap-1">
            <Label htmlFor="pp-pana" className="text-muted-foreground text-xs">
              Până la
            </Label>
            <Input
              id="pp-pana"
              type="date"
              value={pana}
              onClick={openPicker}
              onChange={(e) => go({ de: de || e.target.value, pana: e.target.value })}
              className="w-auto cursor-pointer"
            />
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
