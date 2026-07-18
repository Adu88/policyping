import { describe, it, expect } from 'vitest';
import { composeSms } from './compose';

const vars = {
nume: 'Ion', tip_polita: 'RCA', nr_inmatriculare: null, data_expirare: null,
agent_nume: 'Cristina', agent_telefon: '0745 000 001',
};
const templates = {
auto: 'Buna ziua, {{nume}}! Polita {{tip_polita}} pentru {{nr_inmatriculare}} expira pe {{data_expirare}}. Pentru reinnoire: {{agent_nume}}, {{agent_telefon}}. Pt. dezabonare sunati la {{agent_telefon}}.',
nonAuto: 'Buna ziua, {{nume}}! Polita {{tip_polita}} expira pe {{data_expirare}}. Pentru reinnoire: {{agent_nume}}, {{agent_telefon}}.',
};

describe('composeSms', () => {
it('single line → per-policy template with label and formatted date; diacritics stripped', () => {
  const out = composeSms(
    { lines: [{ label: 'AG15MVO', expiry: { y: 2026, m: 9, d: 6 } }] },
    { templates, vars: { ...vars, nume: 'Ștefan' }, policyIsAuto: true },
  );
  expect(out).toEqual({
    ok: true,
    text: 'Buna ziua, Stefan! Polita RCA pentru AG15MVO expira pe 06.09.2026. Pentru reinnoire: Cristina, 0745 000 001. Pt. dezabonare sunati la 0745 000 001.',
  });
});

it('multiple lines → enumeration message listing every label and date', () => {
  const out = composeSms(
    { lines: [
      { label: 'AG15MVO', expiry: { y: 2026, m: 9, d: 6 } },
      { label: 'AG22PIS', expiry: { y: 2026, m: 9, d: 8 } },
    ] },
    { templates, vars: { ...vars, salut: 'Buna ziua!' }, policyIsAuto: true },
  );
  expect(out.ok).toBe(true);
  if (out.ok) {
    expect(out.text).toContain('AG15MVO - 06.09.2026');
    expect(out.text).toContain('AG22PIS - 08.09.2026');
    expect(out.text).toContain('Cristina');
  }
});

it('non-auto policy uses the nonAuto template (no plate variable required)', () => {
  const out = composeSms(
    { lines: [{ label: 'INCENDIU', expiry: { y: 2026, m: 11, d: 28 } }] },
    { templates, vars: { ...vars, tip_polita: 'INCENDIU' }, policyIsAuto: false },
  );
  expect(out.ok).toBe(true);
  if (out.ok) expect(out.text).not.toContain('{{');
});

it('missing required variable → ok:false, never renders blanks', () => {
  const out = composeSms(
    { lines: [{ label: 'AG15MVO', expiry: { y: 2026, m: 9, d: 6 } }] },
    { templates, vars: { ...vars, agent_telefon: null }, policyIsAuto: true },
  );
  expect(out).toEqual({ ok: false, missing: ['agent_telefon'] });
});
});
