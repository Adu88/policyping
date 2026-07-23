'use client';

import Link, { useLinkStatus } from 'next/link';
import { usePathname } from 'next/navigation';
import {
  CalendarClock,
  Upload,
  ListChecks,
  PhoneOff,
  MessageSquare,
  RefreshCw,
  Settings,
  Loader2,
  type LucideIcon,
} from 'lucide-react';
import { cn } from '@/lib/utils';

// Swaps the item's icon for a spinner while its route is loading, so a click
// visibly "registers" during the server-render pause.
function NavIcon({ icon: Icon }: { icon: LucideIcon }) {
  const { pending } = useLinkStatus();
  return pending ? (
    <Loader2 className="size-4 shrink-0 animate-spin" aria-hidden />
  ) : (
    <Icon className="size-4 shrink-0" aria-hidden />
  );
}

type NavItem = { href: string; label: string; icon: LucideIcon; exact?: boolean };

const NAV_ITEMS: readonly NavItem[] = [
  { href: '/', label: 'Expiră curând', icon: CalendarClock, exact: true },
  { href: '/reinnoiri', label: 'Reînnoiri', icon: RefreshCw },
  { href: '/imports', label: 'Importuri', icon: Upload },
  { href: '/worklists', label: 'Liste de lucru', icon: ListChecks },
  { href: '/suppressions', label: 'Numere excluse', icon: PhoneOff },
  { href: '/messages', label: 'Mesaje', icon: MessageSquare },
  { href: '/settings', label: 'Setări', icon: Settings },
];

function isActive(pathname: string, href: string, exact?: boolean): boolean {
  return exact ? pathname === href : pathname === href || pathname.startsWith(`${href}/`);
}

export function SidebarNav({
  orientation = 'vertical',
}: {
  orientation?: 'vertical' | 'horizontal';
}) {
  const pathname = usePathname();
  return (
    <nav
      className={cn(
        'flex gap-1',
        orientation === 'vertical' ? 'flex-col' : 'flex-row overflow-x-auto',
      )}
    >
      {NAV_ITEMS.map(({ href, label, icon: Icon, exact }) => {
        const active = isActive(pathname, href, exact);
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? 'page' : undefined}
            className={cn(
              'flex items-center gap-2 whitespace-nowrap rounded-md px-3 py-2 text-sm font-medium transition-colors',
              active
                ? 'bg-sidebar-accent text-sidebar-accent-foreground'
                : 'text-sidebar-foreground/70 hover:bg-sidebar-accent/60 hover:text-sidebar-foreground',
            )}
          >
            <NavIcon icon={Icon} />
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
