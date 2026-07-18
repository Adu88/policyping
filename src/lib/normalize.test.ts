import { describe, expect, it } from 'vitest';
import { normalizeText } from './normalize';

describe('normalizeText', () => {
it('uppercases and strips comma-below diacritics (U+0218/U+0219, U+021A/U+021B)', () => {
  expect(normalizeText('Ionescu Ștefan Țurcanu')).toBe('IONESCU STEFAN TURCANU');
});

it('strips cedilla diacritics (U+015E/U+015F, U+0162/U+0163) identically', () => {
  expect(normalizeText('Ionescu Ştefan Ţurcanu')).toBe('IONESCU STEFAN TURCANU');
});

it('unifies cedilla and comma-below forms to the same output', () => {
  expect(normalizeText('ŞERBAN ŢUCĂ')).toBe(normalizeText('ȘERBAN ȚUCĂ'));
});

it('strips ă/â/î', () => {
  expect(normalizeText('Mărgineanu Cătălin Îndoi Vânt')).toBe('MARGINEANU CATALIN INDOI VANT');
});

it('collapses punctuation and repeated whitespace to single spaces', () => {
  expect(normalizeText('S.C. GIA AUTO S.R.L.')).toBe('S C GIA AUTO S R L');
  expect(normalizeText('  POPESCU   ION  ')).toBe('POPESCU ION');
  expect(normalizeText('POPESCU-IOAN, VASILE')).toBe('POPESCU IOAN VASILE');
});

it('keeps digits', () => {
  expect(normalizeText('SC 2M COM SRL')).toBe('SC 2M COM SRL');
});

it('repairs UTF-8-read-as-cp1252 mojibake of Romanian diacritics', () => {
  // 'Ștefănescu' whose UTF-8 bytes were decoded as cp1252
  expect(normalizeText('È˜tefÄƒnescu')).toBe('STEFANESCU');
  // 'ţâră' mangled the same way (Å£ = ţ, Ã¢ = â, Äƒ = ă)
  expect(normalizeText('Å£Ã¢rÄƒ')).toBe('TARA');
});

it('repairs cp1250-read-as-cp1252 confusions (º/ª → S, þ/Þ → T)', () => {
  expect(normalizeText('IONUþ MUREºAN')).toBe('IONUT MURESAN');
  expect(normalizeText('ÞEPEª')).toBe('TEPES');
});

it('returns empty string for whitespace/punctuation-only input', () => {
  expect(normalizeText('  --  ')).toBe('');
});
});
