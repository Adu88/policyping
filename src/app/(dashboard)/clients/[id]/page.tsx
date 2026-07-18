// src/app/(dashboard)/clients/[id]/page.tsx
import { notFound } from 'next/navigation';
import { requireOrg } from '@/lib/auth/session';
import { getPooledDb } from '@/db/client';
import { getClientDetail } from '@/db/repo/clients';
import { togglePhoneOptOut, applyPolicyAction } from './actions';

const STATUS_RO: Record<string, string> = {
active: 'activă', renewed: 'reînnoită', expired: 'expirată',
cancelled: 'reziliată', sold: 'mașină vândută', muted: 'fără reamintiri',
};

export default async function ClientPage({ params }: { params: Promise<{ id: string }> }) {
const { id } = await params;
const ctx = await requireOrg();
const d = await getClientDetail(ctx.orgId, getPooledDb(), id);
if (!d) notFound();
return (
  <main className="mx-auto max-w-3xl space-y-8 p-6">
    <h1 className="text-2xl font-semibold">{d.fullName}{d.isCompany && <span className="ml-2 rounded bg-gray-100 px-2 py-1 text-xs">firmă</span>}</h1>
    <section>
      <h2 className="mb-2 font-medium">Telefoane</h2>
      <ul className="space-y-2 text-sm">
        {d.phones.map(p => (
          <li key={p.id} className="flex items-center gap-3 rounded border p-2">
            <span>{p.e164}</span>
            <span className={`rounded px-2 py-0.5 text-xs ${p.status === 'valid' ? 'bg-green-100' : 'bg-orange-100'}`}>{p.status === 'valid' ? 'valid' : 'suspect'}</span>
            <form action={async () => { 'use server'; await togglePhoneOptOut(d.id, p.id, !p.optedOut); }}>
              <button className={`text-xs underline ${p.optedOut ? 'text-green-700' : 'text-red-600'}`}>
                {p.optedOut ? 'reactivează mesajele' : 'dezabonează (STOP)'}
              </button>
            </form>
          </li>
        ))}
      </ul>
    </section>
    <section>
      <h2 className="mb-2 font-medium">Polițe</h2>
      <table className="w-full text-sm">
        <thead><tr className="border-b text-left"><th className="py-2">Serie</th><th>Tip</th><th>Nr. înmatric.</th><th>Expiră</th><th>Status</th><th>Acțiuni</th></tr></thead>
        <tbody>
          {d.policies.map(p => (
            <tr key={p.id} className="border-b">
              <td className="py-2">{p.serie}</td><td>{p.type}</td><td>{p.plate ?? '—'}</td><td>{p.expiryIso}</td>
              <td>{STATUS_RO[p.status] ?? p.status}</td>
              <td className="space-x-2">
                {p.status === 'active' && (['sold', 'cancelled', 'muted'] as const).map(a => (
                  <form key={a} action={async () => { 'use server'; await applyPolicyAction(d.id, p.id, a); }} className="inline">
                    <button className="text-xs underline">{a === 'sold' ? 'mașină vândută' : a === 'cancelled' ? 'reziliată' : 'nu reaminti'}</button>
                  </form>
                ))}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
    <section>
      <h2 className="mb-2 font-medium">Mesaje trimise</h2>
      <ul className="space-y-1 text-sm">
        {d.messages.filter(m => m.sentAt).map((m, i) => (
          <li key={i} className="rounded border p-2">{m.sentAt!.toLocaleString('ro-RO')} · polița {m.label} · {m.status}</li>
        ))}
      </ul>
    </section>
  </main>
);
}
