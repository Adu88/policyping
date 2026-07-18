import Link from 'next/link';
import { formatRoDate } from '@/lib/format';
import type { ExpiringPolicyRow } from '@/db/repo/policies';

function phoneCell(row: ExpiringPolicyRow): string {
  const base =
    row.phoneStatus === 'missing'
      ? 'lipsește'
      : row.phoneStatus === 'suspect'
        ? `suspect: ${row.phoneE164 ?? ''}`
        : (row.phoneE164 ?? '');
  return row.optedOut ? `${base} (dezabonat)` : base;
}

export function ExpiringTable({ rows }: { rows: ExpiringPolicyRow[] }) {
  if (rows.length === 0) {
    return <p className="py-8 text-center text-gray-500">Nicio poliță nu expiră în fereastra selectată.</p>;
  }
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead>
          <tr className="border-b border-gray-300 text-gray-600">
            <th className="py-2 pr-3">Client</th>
            <th className="py-2 pr-3">Tip</th>
            <th className="py-2 pr-3">Serie</th>
            <th className="py-2 pr-3">Nr. înmatriculare</th>
            <th className="py-2 pr-3">Expiră la</th>
            <th className="py-2 pr-3">Telefon</th>
            <th className="py-2">Memento</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.policyId} className="border-b border-gray-200">
              <td className="py-2 pr-3">
                <Link href={`/clients/${row.clientId}`} className="text-blue-700 hover:underline">
                  {row.clientName}
                </Link>
              </td>
              <td className="py-2 pr-3">{row.type}{row.subtype ? ` / ${row.subtype}` : ''}</td>
              <td className="py-2 pr-3">{row.serie}</td>
              <td className="py-2 pr-3">{row.plate ?? '—'}</td>
              <td className="py-2 pr-3">{formatRoDate(row.expiryDate)}</td>
              <td className="py-2 pr-3">{phoneCell(row)}</td>
              <td className="py-2">{row.nextReminderDate ? `programat ${formatRoDate(row.nextReminderDate)}` : '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
