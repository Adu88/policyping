import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';

// Shown instantly on every dashboard navigation (App Router Suspense fallback)
// while the target page's server component fetches — so a click gives immediate
// feedback instead of a dead ~1s pause.
export default function DashboardLoading() {
  return (
    <div className="flex flex-col gap-5" aria-busy="true" aria-live="polite">
      <div className="flex flex-col gap-2">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-4 w-96 max-w-full" />
      </div>
      <Card className="p-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-9 w-full" />
          ))}
        </div>
      </Card>
      <Card className="overflow-hidden">
        <div className="flex flex-col gap-3 p-4">
          {Array.from({ length: 7 }).map((_, i) => (
            <Skeleton key={i} className="h-6 w-full" />
          ))}
        </div>
      </Card>
    </div>
  );
}
