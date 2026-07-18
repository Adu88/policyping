// src/app/(dashboard)/suppressions/page.tsx
import { requireOrg } from '@/lib/auth/session';
import { getPooledDb } from '@/db/client';
import { listSuppressedPhonesWithCounts } from '@/db/repo/suppressions';
import { addManualSuppression, removeSuppression } from './actions';

export default async function SuppressionsPage() {
const ctx = await requireOrg();
const rows = await listSuppressedPhonesWithCounts(ctx.orgId, getPooledDb());
return (
  <main className="mx-auto max-w-3xl space-y-6 p-6">
    <h1 className="text-2xl font-semibold">Numere excluse de la trimitere</h1>
    <p className="text-sm text-gray-600">Numerele din această listă NU primesc SMS-uri automate (ex: telefonul agenției, sub-brokeri, angajați). Diferit de dezabonare — aceea aparține clientului.</p>
    <form
        action={async (fd: FormData) => {
          'use server';
          await addManualSuppression(fd);
        }}
        className="flex flex-wrap gap-2"
      >
      <input name="phone" placeholder="07xxxxxxxx" className="rounded border px-2 py-1 text-sm" />
      <input name="label" placeholder="etichetă (ex: Ion — sub-broker)" className="rounded border px-2 py-1 text-sm" />
      <button className="rounded bg-black px-4 py-1 text-sm text-white">Adaugă</button>
    </form>
    <table className="w-full text-sm">
      <thead><tr className="border-b text-left"><th className="py-2">Număr</th><th>Etichetă</th><th>Sursă</th><th>Clienți afectați</th><th></th></tr></thead>
      <tbody>
        {rows.map(r => (
          <tr key={r.id} className="border-b">
            <td className="py-2">{r.e164}</td>
            <td>{r.label}</td>
            <td>{r.source === 'manual' ? 'manual' : 'sugestie acceptată'}</td>
            <td>{r.affectedClients}</td>
            <td>
              <form action={async () => { 'use server'; await removeSuppression(r.id); }}>
                <button className="text-red-600 underline">elimină</button>
              </form>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  </main>
);
}
