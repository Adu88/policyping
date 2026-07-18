export type OrgSettings = { offsets: number[]; sendWindow: { startHour: number; endHour: number } };

export function validateSettings(input: unknown): { ok: true; value: OrgSettings } | { ok: false; errors: string[] } {
const errors: string[] = [];
const i = input as Partial<OrgSettings> | null;
const rawOffsets = Array.isArray(i?.offsets) ? i!.offsets : [];
const offsets = [...new Set(rawOffsets.filter(n => Number.isInteger(n) && n >= 0 && n <= 60))].sort((a, b) => b - a);
if (offsets.length === 0) errors.push('alegeți cel puțin un interval de reamintire (0–60 zile)');
if (rawOffsets.some(n => !Number.isInteger(n) || n < 0 || n > 60)) errors.push('intervalele trebuie să fie între 0 și 60 de zile');

const w = i?.sendWindow;
const startHour = Number(w?.startHour), endHour = Number(w?.endHour);
if (!Number.isInteger(startHour) || !Number.isInteger(endHour) || startHour < 0 || endHour > 24 || startHour >= endHour) {
  errors.push('fereastra orară este invalidă');
} else if (endHour - startHour < 4) {
  errors.push('fereastra orară trebuie să fie de minim 4 ore');
}
if (errors.length > 0) return { ok: false, errors };
return { ok: true, value: { offsets, sendWindow: { startHour, endHour } } };
}
