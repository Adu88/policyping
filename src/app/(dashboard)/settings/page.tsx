import { getServiceDb } from '@/db/client';
import { getSessionOrg, requireOrg } from '@/lib/auth/session';
import { getOrg } from '@/db/repo/orgs';
import { getTemplate } from '@/db/repo/messages';
import { saveProfile, saveSettings } from './actions';
import { TemplateEditor } from './TemplateEditor';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { SubmitButton } from '@/components/SubmitButton';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

export default async function SettingsPage() {
  const session = await requireOrg();
  const db = getServiceDb();
  const org = await getOrg(session.orgId, db);
  const settings = org!.settings;
  const tplAuto = await getTemplate(session.orgId, db, 'auto');
  const tplNonAuto = await getTemplate(session.orgId, db, 'non_auto');
  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Setări</h1>
      </div>
      <form
        action={async (fd: FormData) => {
          'use server';
          await saveProfile(fd);
        }}
      >
        <Card>
          <CardHeader>
            <CardTitle>Profil agent</CardTitle>
            <CardDescription>Detaliile agentului afișate în mesajele SMS.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="agentDisplayName">
                Nume afișat (apare în SMS: „Sunt …, consultantul dvs.&rdquo;)
              </Label>
              <Input
                id="agentDisplayName"
                name="agentDisplayName"
                defaultValue={org!.agentDisplayName}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="agentPhone">
                Telefon de contact (apare în fiecare SMS pentru reînnoire/dezabonare)
              </Label>
              <Input
                id="agentPhone"
                name="agentPhone"
                defaultValue={org!.agentPhone ?? ''}
                placeholder="07xxxxxxxx"
              />
            </div>
            <p className="text-muted-foreground text-xs">
              Notă: numărul agentului nu primește reamintiri automate — e sugerat automat pentru lista de excluderi la primul import.
            </p>
            <div>
              <SubmitButton>Salvează profilul</SubmitButton>
            </div>
          </CardContent>
        </Card>
      </form>
      <form
        action={async (fd: FormData) => {
          'use server';
          await saveSettings(fd);
        }}
      >
        <Card>
          <CardHeader>
            <CardTitle>Reamintiri</CardTitle>
            <CardDescription>Programul de trimitere a mementourilor.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="offsets">Zile înainte de expirare (separate prin virgulă)</Label>
              <Input id="offsets" name="offsets" defaultValue={settings.offsets.join(', ')} />
              <p className="text-muted-foreground text-xs">Preseturi uzuale: 7, 1 · 14, 7, 1 · 30, 7</p>
            </div>
            <div className="flex gap-4">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="startHour">Ora de început</Label>
                <Input
                  id="startHour"
                  name="startHour"
                  type="number"
                  min={0}
                  max={23}
                  defaultValue={settings.sendWindow.startHour}
                  className="w-24"
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="endHour">Ora de sfârșit</Label>
                <Input
                  id="endHour"
                  name="endHour"
                  type="number"
                  min={1}
                  max={24}
                  defaultValue={settings.sendWindow.endHour}
                  className="w-24"
                />
              </div>
            </div>
            <div>
              <SubmitButton>Salvează</SubmitButton>
            </div>
          </CardContent>
        </Card>
      </form>
      <TemplateEditor initialAuto={tplAuto?.body ?? ''} initialNonAuto={tplNonAuto?.body ?? ''} />
    </div>
  );
}
