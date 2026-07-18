export const TEMPLATE_VARS = [
'salut',            // computed greeting: "Buna ziua, Ion!" / generic "Buna ziua!" (companies & unknown names — spec §9)
'nume',
'tip_polita',
'nr_inmatriculare',
'data_expirare',
'agent_nume',
'agent_telefon',
'lista',            // coalesced multi-policy enumeration (slice D compose)
] as const;

export type TemplateVar = (typeof TEMPLATE_VARS)[number];

// Any brace group counts — {{Nume}}, {{DATA-EXPIRARE}}, {{typo}} must all be
// caught as unknown/missing, not silently left in the SMS (review finding:
// user-edited templates are free text).
const PLACEHOLDER_RE = /\{\{\s*([^{}]+?)\s*\}\}/g;

/**
 * Substitute {{variable}} placeholders. A referenced variable that is absent,
 * null or empty makes the whole render fail — we never send an SMS with a
 * blank in it. The caller is responsible for choosing the auto/non-auto
 * template variant so that {{nr_inmatriculare}} is only referenced when a
 * plate exists (spec §9).
 */
export function renderTemplate(
body: string,
vars: Record<string, string | null>,
): { ok: true; text: string } | { ok: false; missing: string[] } {
const missing: string[] = [];
const text = body.replace(PLACEHOLDER_RE, (_match, name: string) => {
  const value = vars[name];
  if (value === undefined || value === null || value.trim() === '') {
    if (!missing.includes(name)) {
      missing.push(name);
    }
    return '';
  }
  return value;
});
if (missing.length > 0) {
  return { ok: false, missing };
}
if (text.includes('{{') || text.includes('}}')) {
  // malformed/nested braces survived substitution — refuse rather than send garbage
  return { ok: false, missing: ['sablon-invalid'] };
}
return { ok: true, text };
}

/**
 * Default org templates (Romanian, deliberately ASCII so the stored body is
 * already GSM-7; spec §9). Seeded into message_templates by the seed script
 * and offered as the starting point in the settings wizard.
 */
export const DEFAULT_TEMPLATE_AUTO =
'{{salut}} Sunt {{agent_nume}}, consultantul dvs. de asigurari. Polita {{tip_polita}} pentru {{nr_inmatriculare}} expira pe {{data_expirare}}. Reinnoire sau dezabonare: {{agent_telefon}}';

export const DEFAULT_TEMPLATE_NON_AUTO =
'{{salut}} Sunt {{agent_nume}}, consultantul dvs. de asigurari. Polita {{tip_polita}} expira pe {{data_expirare}}. Reinnoire sau dezabonare: {{agent_telefon}}';
