'use client';

import type { ComponentProps } from 'react';
import { useFormStatus } from 'react-dom';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';

/**
 * Submit button for server-action <form>s. While the enclosing form's action is
 * running, it shows a spinner and disables itself (useFormStatus reads the parent
 * form's pending state) — so a click gives immediate feedback instead of a dead
 * 1–2s pause. Drop-in replacement for <Button type="submit"> inside a <form>.
 */
export function SubmitButton({ children, disabled, ...props }: ComponentProps<typeof Button>) {
  const { pending } = useFormStatus();
  return (
    <Button {...props} type="submit" disabled={pending || disabled} aria-busy={pending}>
      {pending && <Loader2 className="size-4 shrink-0 animate-spin" aria-hidden />}
      {children}
    </Button>
  );
}
