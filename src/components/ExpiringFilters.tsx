'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Search } from 'lucide-react';
import type { FilterOptions } from '@/db/repo/policies';
import { Card, CardContent } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

// Radix Select forbids an empty-string item value, so "all" is the sentinel
// for "no filter" and is stripped from the query string on submit.
const ALL = 'all';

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
  const [memento, setMemento] = useState(current.memento || ALL);
  const [telefon, setTelefon] = useState(current.telefon || ALL);
  const [cauta, setCauta] = useState(current.cauta || '');

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const p = new URLSearchParams();
    if (zile) p.set('zile', zile);
    if (tip !== ALL) p.set('tip', tip);
    if (asigurator !== ALL) p.set('asigurator', asigurator);
    if (luna) p.set('luna', luna);
    if (memento !== ALL) p.set('memento', memento);
    if (telefon !== ALL) p.set('telefon', telefon);
    if (cauta.trim()) p.set('cauta', cauta.trim());
    const qs = p.toString();
    router.push(qs ? `/?${qs}` : '/');
  }

  return (
    <Card>
      <CardContent>
        <form onSubmit={submit} className="flex flex-col gap-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
            <Field label="Fereastră">
              <Select value={zile} onValueChange={setZile}>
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
            <Field label="Tip">
              <Select value={tip} onValueChange={setTip}>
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
              <Select value={asigurator} onValueChange={setAsigurator}>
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
              <Input type="month" value={luna} onChange={(e) => setLuna(e.target.value)} />
            </Field>
            <Field label="Status memento">
              <Select value={memento} onValueChange={setMemento}>
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL}>Toate</SelectItem>
                  <SelectItem value="pending">programat</SelectItem>
                  <SelectItem value="sent">trimis</SelectItem>
                  <SelectItem value="delivered">livrat</SelectItem>
                  <SelectItem value="failed">eșuat</SelectItem>
                  <SelectItem value="skipped">omis</SelectItem>
                </SelectContent>
              </Select>
            </Field>
            <Field label="Status telefon">
              <Select value={telefon} onValueChange={setTelefon}>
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
          <div className="flex flex-col gap-2 sm:flex-row">
            <div className="relative flex-1">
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
            <Button type="submit">Filtrează</Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
