// src/app/(dashboard)/imports/page.tsx
import Link from 'next/link';
import { requireOrg } from '@/lib/auth/session';
import { getPooledDb } from '@/db/client';
import { listImportRuns } from '@/db/repo/imports';
import { UploadForm } from './UploadForm';

export default async function ImportsPage() {
const ctx = await requireOrg();
const runs = await listImportRuns(ctx.orgId, getPooledDb());
return (
  <main className="mx-auto max-w-3xl space-y-6 p-6">
    <h1 className="text-2xl font-semibold">Importuri</h1>
    <UploadForm orgId={ctx.orgId} />
    <table className="w-full text-sm">
      <thead><tr className="border-b text-left"><th className="py-2">Fișier</th><th>Data</th><th>Status</th><th></th></tr></thead>
      <tbody>
        {runs.map(r => (
          <tr key={r.id} className="border-b">
            <td className="py-2">{r.filename}</td>
            <td>{r.createdAt.toLocaleString('ro-RO')}</td>
            <td>{r.status === 'done' ? '✔ finalizat' : r.status === 'failed' ? '✖ eșuat' : '… rulează'}</td>
            <td><Link className="text-blue-600 underline" href={`/imports/${r.id}`}>detalii</Link></td>
          </tr>
        ))}
      </tbody>
    </table>
  </main>
);
}
