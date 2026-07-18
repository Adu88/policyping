import type { CalDate } from '@/lib/dates';
import { renderTemplate } from '@/lib/templates/render';
import { transliterateForSms } from '@/lib/sms-encoding';

export type ComposeCtx = {
templates: { auto: string; nonAuto: string };
vars: Record<string, string | null>;
policyIsAuto: boolean;
};

const fmt = (d: CalDate) => `${String(d.d).padStart(2, '0')}.${String(d.m).padStart(2, '0')}.${d.y}`;

const MULTI_TEMPLATE =
'{{salut}} Va expira asigurarile: {{lista}}. Pentru reinnoire: {{agent_nume}}, {{agent_telefon}}. Pt. dezabonare sunati la {{agent_telefon}}.';

export function composeSms(
group: { lines: { label: string; expiry: CalDate }[] },
ctx: ComposeCtx,
): { ok: true; text: string } | { ok: false; missing: string[] } {
let rendered: ReturnType<typeof renderTemplate>;
if (group.lines.length === 1) {
  const line = group.lines[0];
  rendered = renderTemplate(ctx.policyIsAuto ? ctx.templates.auto : ctx.templates.nonAuto, {
    ...ctx.vars,
    nr_inmatriculare: line.label,
    data_expirare: fmt(line.expiry),
  });
} else {
  const lista = group.lines.map(l => `${l.label} - ${fmt(l.expiry)}`).join(', ');
  rendered = renderTemplate(MULTI_TEMPLATE, { ...ctx.vars, lista });
}
if (!rendered.ok) return rendered;
return { ok: true, text: transliterateForSms(rendered.text) };
}
