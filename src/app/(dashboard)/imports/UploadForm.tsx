// src/app/(dashboard)/imports/UploadForm.tsx
'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { createSupabaseBrowserClient } from '@/lib/supabase/browser';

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
    const body = await res.json();
    if (res.status === 409) throw new Error('Un import rulează deja — așteptați să se termine.');
    router.push(`/imports/${body.importRunId}`);
  } catch (e) {
    setError(e instanceof Error ? e.message : 'eroare la încărcare');
  } finally { setBusy(false); }
}

return (
  <div className="rounded border border-dashed p-6 text-center">
    <label className="cursor-pointer">
      <span className="rounded bg-black px-4 py-2 text-white">{busy ? 'Se procesează…' : 'Încarcă raport (.xls)'}</span>
      <input type="file" accept=".xls,.xlsx" className="hidden" disabled={busy}
        onChange={e => e.target.files?.[0] && onFile(e.target.files[0])} />
    </label>
    <p className="mt-2 text-xs text-gray-500">Exportați raportul de expirări din portalul brokerului începând de AZI, apoi încărcați-l aici.</p>
    {error && <p className="mt-2 text-sm text-red-600">{error}</p>}
  </div>
);
}
