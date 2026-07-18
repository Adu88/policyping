import { smsSegments, transliterateForSms } from '@/lib/sms-encoding';
import { describe, expect, it } from 'vitest';
import { DEFAULT_TEMPLATE_AUTO, DEFAULT_TEMPLATE_NON_AUTO, renderTemplate, TEMPLATE_VARS } from './render';

const FULL_VARS: Record<string, string | null> = {
salut: 'Buna ziua, Maria!',
nume: 'Maria',
tip_polita: 'RCA',
nr_inmatriculare: 'AG15MVO',
data_expirare: '06.09.2026',
agent_nume: 'Cristina',
agent_telefon: '0722123456',
};

describe('TEMPLATE_VARS', () => {
it('exposes exactly the eight contract variables in contract order', () => {
  expect(TEMPLATE_VARS).toEqual([
    'salut',
    'nume',
    'tip_polita',
    'nr_inmatriculare',
    'data_expirare',
    'agent_nume',
    'agent_telefon',
    'lista',
  ]);
  expect(TEMPLATE_VARS).toHaveLength(8);
});
});

describe('renderTemplate', () => {
it('substitutes every placeholder', () => {
  const r = renderTemplate(
    'Buna ziua, {{nume}}! Polita {{tip_polita}} expira pe {{data_expirare}}.',
    FULL_VARS,
  );
  expect(r.ok).toBe(true);
  if (!r.ok) return;
  expect(r.text).toBe('Buna ziua, Maria! Polita RCA expira pe 06.09.2026.');
});

it('tolerates whitespace inside the braces', () => {
  const r = renderTemplate('Tel: {{ agent_telefon }}', FULL_VARS);
  expect(r.ok).toBe(true);
  if (!r.ok) return;
  expect(r.text).toBe('Tel: 0722123456');
});

it('refuses when a referenced variable is absent from vars', () => {
  const r = renderTemplate('Pt. {{nr_inmatriculare}}', { nume: 'Maria' });
  expect(r.ok).toBe(false);
  if (r.ok) return;
  expect(r.missing).toEqual(['nr_inmatriculare']);
});

it('refuses null values — never renders blanks', () => {
  const r = renderTemplate('Pt. {{nr_inmatriculare}}', {
    ...FULL_VARS,
    nr_inmatriculare: null,
  });
  expect(r.ok).toBe(false);
  if (r.ok) return;
  expect(r.missing).toEqual(['nr_inmatriculare']);
});

it('refuses empty-string values', () => {
  const r = renderTemplate('Buna ziua, {{nume}}!', { ...FULL_VARS, nume: '' });
  expect(r.ok).toBe(false);
  if (r.ok) return;
  expect(r.missing).toEqual(['nume']);
});

it('reports each missing variable once, in order of first appearance', () => {
  const r = renderTemplate('{{nume}} {{nume}} {{agent_telefon}}', {});
  expect(r.ok).toBe(false);
  if (r.ok) return;
  expect(r.missing).toEqual(['nume', 'agent_telefon']);
});

it('refuses unknown placeholders instead of leaving braces in the SMS', () => {
  const r = renderTemplate('Salut {{prenume}}', FULL_VARS);
  expect(r.ok).toBe(false);
  if (r.ok) return;
  expect(r.missing).toEqual(['prenume']);
});

it('leaves text without placeholders untouched', () => {
  const r = renderTemplate('Fara variabile.', {});
  expect(r.ok).toBe(true);
  if (!r.ok) return;
  expect(r.text).toBe('Fara variabile.');
});

  it('case-variant and unknown placeholders are refused, not passed through', () => {
  const r = renderTemplate('Buna, {{Nume}} / {{data-expirare}}!', { nume: 'Ion' });
  expect(r.ok).toBe(false);
  if (!r.ok) expect(r.missing).toEqual(['Nume', 'data-expirare']);
  });

  it('stray braces after substitution are refused', () => {
  const r = renderTemplate('Buna {{ {{nume}} !', { nume: 'Ion' });
  expect(r.ok).toBe(false);
  });
});

describe('default templates', () => {
it('auto template renders with plate and stays within one GSM-7 segment', () => {
  const r = renderTemplate(DEFAULT_TEMPLATE_AUTO, FULL_VARS);
  expect(r.ok).toBe(true);
  if (!r.ok) return;
  expect(r.text).toBe(
    'Buna ziua, Maria! Sunt Cristina, consultantul dvs. de asigurari. Polita RCA pentru AG15MVO expira pe 06.09.2026. Reinnoire sau dezabonare: 0722123456',
  );
  const seg = smsSegments(transliterateForSms(r.text));
  expect(seg.encoding).toBe('gsm7');
  expect(seg.segments).toBe(1);
});

it('non-auto template never references nr_inmatriculare and stays within one segment', () => {
  const varsWithoutPlate: Record<string, string | null> = {
    ...FULL_VARS,
    nr_inmatriculare: null,
    tip_polita: 'INCENDIU',
  };
  const r = renderTemplate(DEFAULT_TEMPLATE_NON_AUTO, varsWithoutPlate);
  expect(r.ok).toBe(true);
  if (!r.ok) return;
  expect(r.text).toBe(
    'Buna ziua, Maria! Sunt Cristina, consultantul dvs. de asigurari. Polita INCENDIU expira pe 06.09.2026. Reinnoire sau dezabonare: 0722123456',
  );
  const seg = smsSegments(transliterateForSms(r.text));
  expect(seg.encoding).toBe('gsm7');
  expect(seg.segments).toBe(1);
});

it('auto template refuses to render for a policy without a plate', () => {
  const r = renderTemplate(DEFAULT_TEMPLATE_AUTO, {
    ...FULL_VARS,
    nr_inmatriculare: null,
  });
  expect(r.ok).toBe(false);
  if (r.ok) return;
  expect(r.missing).toEqual(['nr_inmatriculare']);
});
});
