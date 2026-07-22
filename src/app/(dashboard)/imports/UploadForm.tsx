// src/app/(dashboard)/imports/UploadForm.tsx
'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Upload } from 'lucide-react';
import { createSupabaseBrowserClient } from '@/lib/supabase/browser';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

export function UploadForm({ orgId }: { orgId: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();

  async function onFile(file: File) {
    setBusy(true); setError(null);
    try {
      const path = `${orgId}/${Date.now()}-${file.name}`;
      const supabase = createSupabaseBrowserClient();
      const { error: upErr } = await supabase.storage.from('imports').upload(path, file);
      if (upErr) throw new Error(upErr.message);
      const res = await fetch('/api/imports', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ storagePath: path, filename: file.name }),
      });
      if (res.status === 409) throw new Error('Un import rulează deja — reîncărcați pagina peste un minut.');
      // 200 = gata, 422 = finalizat cu rânduri respinse — ambele întorc JSON cu importRunId.
      if (res.ok || res.status === 422) {
        const body = await res.json().catch(() => null);
        if (!body?.importRunId) throw new Error('Răspuns neașteptat de la server.');
        router.push(`/imports/${body.importRunId}`);
        return;
      }
      // Orice altceva (timeout/eroare) e de obicei o pagină non-JSON — mesaj clar, nu „Unexpected token".
      throw new Error(
        'Importul nu a putut fi finalizat — probabil fișierul e prea mare. Exportați o perioadă mai scurtă (ex: expirările din următoarele ~45 de zile) și reîncercați.',
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : 'eroare la încărcare');
    } finally { setBusy(false); }
  }

  return (
    <Card>
      <CardContent>
        <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed py-8 text-center">
          <Button asChild className={cn(busy && 'pointer-events-none opacity-50')}>
            <label className="cursor-pointer">
              <Upload className="size-4" aria-hidden />
              {busy ? 'Se procesează…' : 'Încarcă raport (.xls/.ods)'}
              <input type="file" accept=".xls,.xlsx,.ods" className="hidden" disabled={busy}
                onChange={e => e.target.files?.[0] && onFile(e.target.files[0])} />
            </label>
          </Button>
          <p className="text-muted-foreground max-w-md text-xs">Exportați raportul de expirări din portalul brokerului începând de AZI, apoi încărcați-l aici.</p>
          {error && <p className="text-destructive text-sm">{error}</p>}
        </div>
      </CardContent>
    </Card>
  );
}
