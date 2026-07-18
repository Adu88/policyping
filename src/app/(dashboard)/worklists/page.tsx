// src/app/(dashboard)/worklists/page.tsx
import { requireOrg } from '@/lib/auth/session';
import { getPooledDb } from '@/db/client';
import { listWorklistItems } from '@/db/repo/worklists';
import { listFailedReminders } from '@/db/repo/reminders';   // status in (failed, failed_expired), org-first — add alongside existing fns
import { acceptSuppression, dismissItem, confirmRenewal, markPhoneValid } from './actions';

const KIND_TITLES: Record<string, string> = {
suppression_suggestion: 'Sugestii de excludere',
phone_conflict: 'Conflicte de telefon',
renewal_confirm: 'Reînnoiri de confirmat',
duplicate_suspect: 'Posibile dubluri',
possibly_lapsed: 'Posibil reziliate / pierdute',
};

export default async function WorklistsPage() {
const ctx = await requireOrg();
const db = getPooledDb();
const items = await listWorklistItems(ctx.orgId, db);
const failed = await listFailedReminders(ctx.orgId, db);
const byKind = new Map<string, typeof items>();
for (const i of items) (byKind.get(i.kind) ?? byKind.set(i.kind, []).get(i.kind)!).push(i);

return (
  <main className="mx-auto max-w-3xl space-y-8 p-6">
    <h1 className="text-2xl font-semibold">De rezolvat</h1>
    {[...byKind.entries()].map(([kind, list]) => (
      <section key={kind}>
        <h2 className="mb-2 font-medium">{KIND_TITLES[kind] ?? kind} ({list.length})</h2>
        <ul className="space-y-2">
          {list.map(item => (
            <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 rounded border p-3 text-sm">
              <span>
                {kind === 'suppression_suggestion' && `${String(item.payload.phone)} — apare la ${String(item.payload.clientCount)} clienți (${item.payload.reason === 'agent-phone' ? 'telefonul agentului' : 'frecvență'})`}
                {kind === 'phone_conflict' && `${String(item.payload.phone)} — nume diferite: ${(item.payload.names as string[]).join(', ')}`}
                {kind === 'renewal_confirm' && String(item.payload.reason)}
                {kind === 'duplicate_suspect' && `rând ${String(item.payload.rowIndex)} pare dublura poliței ${String(item.payload.existingSerie)}`}
                {kind === 'possibly_lapsed' && `polița ${String(item.payload.serie)} lipsește din export deși fereastra îi acoperea expirarea`}
              </span>
              <span className="flex gap-2">
                {kind === 'suppression_suggestion' && (
                  <form action={async (fd: FormData) => { 'use server'; await acceptSuppression(item.id, String(fd.get('label') ?? '')); }} className="flex gap-2">
                    <input name="label" placeholder="etichetă (ex: Ion — sub-broker)" className="rounded border px-2 py-1 text-xs" />
                    <button className="rounded bg-black px-3 py-1 text-xs text-white">Exclude</button>
                  </form>
                )}
                {kind === 'renewal_confirm' && (
                  <form action={async () => { 'use server'; await confirmRenewal(item.id); }}>
                    <button className="rounded bg-black px-3 py-1 text-xs text-white">Confirmă reînnoirea</button>
                  </form>
                )}
                {kind === 'phone_conflict' && (
                  <form action={async () => { 'use server'; await markPhoneValid(item.id); }}>
                    <button className="rounded bg-black px-3 py-1 text-xs text-white">Numărul e corect</button>
                  </form>
                )}
                <form action={async () => { 'use server'; await dismissItem(item.id); }}>
                  <button className="rounded border px-3 py-1 text-xs">Ignoră</button>
                </form>
              </span>
            </li>
          ))}
        </ul>
      </section>
    ))}
    <section>
      <h2 className="mb-2 font-medium">Trimiteri eșuate ({failed.length})</h2>
      <ul className="space-y-1 text-sm">
        {failed.map(f => (
          <li key={f.reminderId} className="rounded border p-2">
            {f.clientName} · {f.label} · expiră {f.expiryIso} — <span className="text-red-600">{f.error ?? f.status}</span>
          </li>
        ))}
      </ul>
    </section>
  </main>
);
}
