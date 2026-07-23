'use client';

import { createContext, useCallback, useContext, useTransition, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2 } from 'lucide-react';

type NavContextValue = { navigate: (href: string) => void; pending: boolean };

const NavContext = createContext<NavContextValue>({ navigate: () => {}, pending: false });

/** Navigate through this instead of router.replace so every filter/tab/search
 * change shows the shared full-page spinner while the server re-renders. */
export function useNav(): NavContextValue {
  return useContext(NavContext);
}

export function NavProgressProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  const navigate = useCallback(
    (href: string) => {
      // scroll:false keeps the list in place while filters re-run.
      startTransition(() => router.replace(href, { scroll: false }));
    },
    [router],
  );

  return (
    <NavContext.Provider value={{ navigate, pending }}>
      {children}
      {pending && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-background/60 backdrop-blur-[1px]"
          role="status"
          aria-busy="true"
          aria-live="polite"
        >
          <Loader2 className="text-primary size-10 animate-spin" aria-label="Se încarcă" />
        </div>
      )}
    </NavContext.Provider>
  );
}
