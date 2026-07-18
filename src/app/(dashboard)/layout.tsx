import Link from 'next/link';
import type { ReactNode } from 'react';
import { requireOrg } from '@/lib/auth/session';
import { getPooledDb } from '@/db/client';
import { getLatestDoneImport } from '@/db/repo/imports';
import { stalenessFromLastImport } from '@/lib/staleness';
import { StalenessBanner } from '@/components/StalenessBanner';
import { SignOutButton } from '@/components/SignOutButton';

const NAV_ITEMS = [
  { href: '/', label: 'Expiră curând' },
  { href: '/imports', label: 'Importuri' },
  { href: '/worklists', label: 'Liste de lucru' },
  { href: '/suppressions', label: 'Numere excluse' },
  { href: '/messages', label: 'Mesaje' },
  { href: '/settings', label: 'Setări' },
] as const;

export default async function DashboardLayout({ children }: { children: ReactNode }) {
  const ctx = await requireOrg();
  const db = getPooledDb();
  const latest = await getLatestDoneImport(ctx.orgId, db);
  const staleness = stalenessFromLastImport(latest ? latest.createdAt : null, new Date());
  return (
    <div className="min-h-screen">
      <header className="flex items-center justify-between border-b border-gray-200 px-4 py-3">
        <div className="flex items-center gap-6">
          <span className="font-semibold">PolicyPing</span>
          <nav className="flex gap-4 text-sm">
            {NAV_ITEMS.map((item) => (
              <Link key={item.href} href={item.href} className="text-gray-700 hover:text-black">
                {item.label}
              </Link>
            ))}
          </nav>
        </div>
        <div className="flex items-center gap-3 text-sm text-gray-600">
          <span>{ctx.orgName}</span>
          <SignOutButton />
        </div>
      </header>
      <StalenessBanner staleness={staleness} />
      <main className="p-4">{children}</main>
    </div>
  );
}
