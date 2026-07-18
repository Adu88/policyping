'use client';
import { useState, useTransition } from 'react';
import { SegmentCounter } from '@/components/SegmentCounter';
import { saveTemplates, sendTestSms } from './template-actions';

export function TemplateEditor({ initialAuto, initialNonAuto }: { initialAuto: string; initialNonAuto: string }) {
const [auto, setAuto] = useState(initialAuto);
const [nonAuto, setNonAuto] = useState(initialNonAuto);
const [msg, setMsg] = useState<string | null>(null);
const [pending, start] = useTransition();

return (
  <section className="space-y-4 rounded border p-4">
    <h2 className="font-medium">Șabloane mesaje</h2>
    <p className="text-xs text-gray-500">Variabile: {'{{nume}} {{tip_polita}} {{nr_inmatriculare}} {{data_expirare}} {{agent_nume}} {{agent_telefon}}'}</p>
    <label className="block text-sm">Poliță auto
      <textarea value={auto} onChange={e => setAuto(e.target.value)} rows={3} className="mt-1 w-full rounded border px-2 py-1 font-mono text-sm" />
    </label>
    <SegmentCounter text={auto} />
    <label className="block text-sm">Poliță non-auto
      <textarea value={nonAuto} onChange={e => setNonAuto(e.target.value)} rows={3} className="mt-1 w-full rounded border px-2 py-1 font-mono text-sm" />
    </label>
    <SegmentCounter text={nonAuto} />
    <div className="flex gap-2">
      <button disabled={pending} onClick={() => start(async () => {
        const fd = new FormData(); fd.set('auto', auto); fd.set('nonAuto', nonAuto);
        const r = await saveTemplates(fd);
        setMsg(r.ok ? 'Salvat.' : r.errors!.join('; '));
      })} className="rounded bg-black px-4 py-2 text-white">Salvează șabloanele</button>
      <button disabled={pending} onClick={() => start(async () => {
        const r = await sendTestSms();
        setMsg(r.ok ? 'Mesaj de test trimis către telefonul agentului.' : r.error!);
      })} className="rounded border px-4 py-2">Trimite SMS de test</button>
    </div>
    {msg && <p className="text-sm">{msg}</p>}
  </section>
);
}
