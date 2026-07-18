// src/app/(dashboard)/messages/page.tsx
import { requireOrg } from '@/lib/auth/session';
import { getPooledDb } from '@/db/client';
import { listMessageLog } from '@/db/repo/messages';

const STATUS_RO: Record<string, string> = {
sent: 'trimis', delivered: 'livrat', failed: 'eșuat', failed_expired: 'eșuat (expirat)', skipped: 'sărit',
};
const SKIP_RO: Record<string, string> = {
opted_out: 'dezabonat', suppressed: 'număr exclus', suspect_phone: 'telefon suspect',
missing_phone: 'telefon lipsă', policy_inactive: 'poliță inactivă',
};

export default async function MessagesPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
const { status } = await searchParams;
const ctx = await requireOrg();
const rows = await listMessageLog(ctx.orgId, getPooledDb(), { status });
return (
  <main className="mx-auto max-w-4xl space-y-4 p-6">
    <h1 className="text-2xl font-semibold">Jurnal mesaje</h1>
    <nav className="flex gap-2 text-sm">
      {['', 'sent', 'delivered', 'failed', 'skipped'].map(s => (
        <a key={s} href={s ? `/messages?status=${s}` : '/messages'}
           className={`rounded border px-3 py-1 ${status === s || (!status && !s) ? 'bg-black text-white' : ''}`}>
          {s === '' ? 'toate' : STATUS_RO[s] ?? s}
        </a>
      ))}
    </nav>
    <table className="w-full text-sm">
      <thead><tr className="border-b text-left"><th className="py-2">Data</th><th>Client</th><th>Poliță</th><th>Status</th><th>Detalii</th></tr></thead>
      <tbody>
        {rows.map(r => (
          <tr key={r.reminderId} className="border-b">
            <td className="py-2">{r.sentAt ? r.sentAt.toLocaleString('ro-RO') : '—'}</td>
            <td>{r.clientName}</td>
            <td>{r.serie}</td>
            <td>{STATUS_RO[r.status] ?? r.status}</td>
            <td className="text-xs text-gray-600">{r.skipReason ? SKIP_RO[r.skipReason] ?? r.skipReason : r.error ?? r.providerMessageId ?? ''}</td>
          </tr>
        ))}
      </tbody>
    </table>
  </main>
);
}
