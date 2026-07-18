import { getServiceDb } from '@/db/client';
import { getSessionOrg, requireOrg } from '@/lib/auth/session';
import { getOrg } from '@/db/repo/orgs';
import { getTemplate } from '@/db/repo/messages';
import { saveProfile, saveSettings } from './actions';
import { TemplateEditor } from './TemplateEditor';

export default async function SettingsPage() {
const session = await requireOrg();
const db = getServiceDb();
const org = await getOrg(session.orgId, db);
const settings = org!.settings;
const tplAuto = await getTemplate(session.orgId, db, 'auto');
const tplNonAuto = await getTemplate(session.orgId, db, 'non_auto');
return (
  <main className="mx-auto max-w-2xl space-y-8 p-6">
    <h1 className="text-2xl font-semibold">Setări</h1>
    <form
      action={async (fd: FormData) => {
        'use server';
        await saveProfile(fd);
      }}
      className="space-y-4 rounded border p-4"
    >
      <h2 className="font-medium">Profil agent</h2>
      <label className="block text-sm">
        Nume afișat (apare în SMS: „Sunt …, consultantul dvs.")
        <input name="agentDisplayName" defaultValue={org!.agentDisplayName} className="mt-1 w-full rounded border px-2 py-1" />
      </label>
      <label className="block text-sm">
        Telefon de contact (apare în fiecare SMS pentru reînnoire/dezabonare)
        <input name="agentPhone" defaultValue={org!.agentPhone ?? ''} placeholder="07xxxxxxxx" className="mt-1 w-full rounded border px-2 py-1" />
      </label>
      <p className="text-xs text-gray-500">
        Notă: numărul agentului nu primește reamintiri automate — e sugerat automat pentru lista de excluderi la primul import.
      </p>
      <button className="rounded bg-black px-4 py-2 text-white">Salvează profilul</button>
    </form>
    <form
      action={async (fd: FormData) => {
        'use server';
        await saveSettings(fd);
      }}
      className="space-y-4 rounded border p-4"
    >
      <h2 className="font-medium">Reamintiri</h2>
      <label className="block text-sm">
        Zile înainte de expirare (separate prin virgulă)
        <input name="offsets" defaultValue={settings.offsets.join(', ')} className="mt-1 w-full rounded border px-2 py-1" />
      </label>
      <p className="text-xs text-gray-500">Preseturi uzuale: 7, 1 · 14, 7, 1 · 30, 7</p>
      <div className="flex gap-4">
        <label className="block text-sm">Ora de început
          <input name="startHour" type="number" min={0} max={23} defaultValue={settings.sendWindow.startHour} className="mt-1 w-24 rounded border px-2 py-1" />
        </label>
        <label className="block text-sm">Ora de sfârșit
          <input name="endHour" type="number" min={1} max={24} defaultValue={settings.sendWindow.endHour} className="mt-1 w-24 rounded border px-2 py-1" />
        </label>
      </div>
      <button className="rounded bg-black px-4 py-2 text-white">Salvează</button>
    </form>
    <TemplateEditor initialAuto={tplAuto?.body ?? ''} initialNonAuto={tplNonAuto?.body ?? ''} />
  </main>
);
}
