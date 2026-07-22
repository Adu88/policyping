'use client';
import { useState, useTransition } from 'react';
import { SegmentCounter } from '@/components/SegmentCounter';
import { saveTemplates, sendTestSms } from './template-actions';
import { Loader2 } from 'lucide-react';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';

export function TemplateEditor({ initialAuto, initialNonAuto }: { initialAuto: string; initialNonAuto: string }) {
  const [auto, setAuto] = useState(initialAuto);
  const [nonAuto, setNonAuto] = useState(initialNonAuto);
  const [msg, setMsg] = useState<string | null>(null);
  const [savePending, startSave] = useTransition();
  const [testPending, startTest] = useTransition();

  return (
    <Card>
      <CardHeader>
        <CardTitle>Șabloane mesaje</CardTitle>
        <CardDescription>Conținutul mesajelor SMS pentru fiecare tip de poliță.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <p className="text-muted-foreground text-xs">Variabile: {'{{nume}} {{tip_polita}} {{nr_inmatriculare}} {{data_expirare}} {{agent_nume}} {{agent_telefon}}'}</p>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="tpl-auto">Poliță auto</Label>
          <Textarea
            id="tpl-auto"
            value={auto}
            onChange={(e) => setAuto(e.target.value)}
            rows={3}
            className="font-mono text-sm"
          />
          <SegmentCounter text={auto} />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="tpl-non-auto">Poliță non-auto</Label>
          <Textarea
            id="tpl-non-auto"
            value={nonAuto}
            onChange={(e) => setNonAuto(e.target.value)}
            rows={3}
            className="font-mono text-sm"
          />
          <SegmentCounter text={nonAuto} />
        </div>
        <div className="flex gap-2">
          <Button
            type="button"
            disabled={savePending}
            onClick={() => startSave(async () => {
              const fd = new FormData(); fd.set('auto', auto); fd.set('nonAuto', nonAuto);
              const r = await saveTemplates(fd);
              setMsg(r.ok ? 'Salvat.' : r.errors!.join('; '));
            })}
          >
            {savePending && <Loader2 className="size-4 shrink-0 animate-spin" aria-hidden />}
            Salvează șabloanele
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={testPending}
            onClick={() => startTest(async () => {
              const r = await sendTestSms();
              setMsg(r.ok ? 'Mesaj de test trimis către telefonul agentului.' : r.error!);
            })}
          >
            {testPending && <Loader2 className="size-4 shrink-0 animate-spin" aria-hidden />}
            Trimite SMS de test
          </Button>
        </div>
        {msg && <p className="text-sm text-muted-foreground">{msg}</p>}
      </CardContent>
    </Card>
  );
}
