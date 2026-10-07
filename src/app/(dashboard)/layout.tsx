import { Suspense, type ReactNode } from 'react';
import { requireOrg } from '@/lib/auth/session';
import { getPooledDb } from '@/db/client';
import { getLatestDoneImport } from '@/db/repo/imports';
import { stalenessFromLastImport } from '@/lib/staleness';
import { StalenessBanner } from '@/components/StalenessBanner';
import { SignOutButton } from '@/components/SignOutButton';
import { SidebarNav } from '@/components/SidebarNav';
import { NavProgressProvider } from '@/components/NavProgress';
import { SmsBalance } from '@/components/SmsBalance';

export default async function DashboardLayout({ children }: { children: ReactNode }) {
  const ctx = await requireOrg();
  const db = getPooledDb();
  const latest = await getLatestDoneImport(ctx.orgId, db);
  const staleness = stalenessFromLastImport(latest ? latest.createdAt : null, new Date());
  return (
    <NavProgressProvider>
    <div className="bg-muted/30 flex min-h-screen">
      <aside className="bg-sidebar hidden w-60 shrink-0 flex-col border-r md:flex">
        <div className="flex h-14 items-center gap-2 border-b px-5">
          <span className="text-lg font-semibold tracking-tight">PolicyPing</span>
        </div>
        <div className="flex-1 overflow-y-auto p-3">
          <SidebarNav />
        </div>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="bg-background/95 sticky top-0 z-20 flex h-14 items-center gap-4 border-b px-4 backdrop-blur md:px-6">
          <span className="text-base font-semibold md:hidden">PolicyPing</span>
          <div className="ml-auto flex items-center gap-3">
            <Suspense fallback={null}>
              <SmsBalance />
            </Suspense>
            <span className="text-muted-foreground hidden text-sm sm:inline">{ctx.orgName}</span>
            <SignOutButton />
          </div>
        </header>
        <div className="bg-background border-b px-2 py-2 md:hidden">
          <SidebarNav orientation="horizontal" />
        </div>
        <StalenessBanner staleness={staleness} />
        <main className="flex-1 p-4 md:p-6">{children}</main>
      </div>
    </div>
    </NavProgressProvider>
  );
}
