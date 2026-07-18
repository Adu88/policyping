import type { FilterOptions } from '@/db/repo/policies';

export function ExpiringFilters({ options, current }: { options: FilterOptions; current: Record<string, string> }) {
  return (
    <form method="get" className="flex flex-wrap items-end gap-3 text-sm">
      <label className="flex flex-col gap-1">
        Fereastră
        <select name="zile" defaultValue={current.zile ?? '30'} className="rounded border border-gray-300 px-2 py-1">
          <option value="7">7 zile</option>
          <option value="30">30 de zile</option>
          <option value="60">60 de zile</option>
          <option value="90">90 de zile</option>
        </select>
      </label>
      <label className="flex flex-col gap-1">
        Tip
        <select name="tip" defaultValue={current.tip ?? ''} className="rounded border border-gray-300 px-2 py-1">
          <option value="">Toate</option>
          {options.types.map((t) => (
            <option key={t} value={t}>{t}</option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1">
        Asigurător
        <select name="asigurator" defaultValue={current.asigurator ?? ''} className="rounded border border-gray-300 px-2 py-1">
          <option value="">Toți</option>
          {options.insurers.map((i) => (
            <option key={i} value={i}>{i}</option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1">
        Luna expirării
        <input type="month" name="luna" defaultValue={current.luna ?? ''} className="rounded border border-gray-300 px-2 py-1" />
      </label>
      <label className="flex flex-col gap-1">
        Status memento
        <select name="memento" defaultValue={current.memento ?? ''} className="rounded border border-gray-300 px-2 py-1">
          <option value="">Toate</option>
          <option value="pending">programat</option>
          <option value="sent">trimis</option>
          <option value="delivered">livrat</option>
          <option value="failed">eșuat</option>
          <option value="skipped">omis</option>
        </select>
      </label>
      <label className="flex flex-col gap-1">
        Status telefon
        <select name="telefon" defaultValue={current.telefon ?? ''} className="rounded border border-gray-300 px-2 py-1">
          <option value="">Toate</option>
          <option value="valid">valid</option>
          <option value="suspect">suspect</option>
          <option value="missing">lipsește</option>
        </select>
      </label>
      <input
        type="search"
        name="cauta"
        placeholder="Caută după nume, număr de înmatriculare sau serie…"
        defaultValue={current.cauta ?? ''}
        className="w-72 rounded border border-gray-300 px-2 py-1"
      />
      <button type="submit" className="rounded bg-blue-600 px-3 py-1 font-medium text-white">
        Filtrează
      </button>
    </form>
  );
}
