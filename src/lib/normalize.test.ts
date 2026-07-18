import { describe, expect, it } from 'vitest';
import { normalizePhone, normalizeText, splitPhoneCandidates } from './normalize';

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

describe('splitPhoneCandidates', () => {
it('splits on slash', () => {
  expect(splitPhoneCandidates('0726 154346/074490359')).toEqual(['0726 154346', '074490359']);
});

it('splits on comma and semicolon, trimming each candidate', () => {
  expect(splitPhoneCandidates('0744324853, 0722111222; 0733444555')).toEqual([
    '0744324853',
    '0722111222',
    '0733444555',
  ]);
});

it('trims a single candidate', () => {
  expect(splitPhoneCandidates('  0744 324853  ')).toEqual(['0744 324853']);
});

it('drops empty fragments', () => {
  expect(splitPhoneCandidates('0744324853;')).toEqual(['0744324853']);
  expect(splitPhoneCandidates('/')).toEqual([]);
});
});

describe('normalizePhone', () => {
it('accepts the canonical export format with an inner space', () => {
  expect(normalizePhone('0744 324853')).toEqual({
    e164: '+40744324853',
    status: 'valid',
    raw: '0744 324853',
  });
});

it('accepts dash/dot/paren separators inside the first candidate', () => {
  expect(normalizePhone('0744-324-853')).toEqual({
    e164: '+40744324853',
    status: 'valid',
    raw: '0744-324-853',
  });
});

it('treats a placeholder-LOOKING but well-formed number as valid (pattern only, no fake heuristics)', () => {
  expect(normalizePhone('0712 345678')).toEqual({
    e164: '+40712345678',
    status: 'valid',
    raw: '0712 345678',
  });
});

it('uses the FIRST candidate of a multi-value cell', () => {
  expect(normalizePhone('0726 154346/074490359')).toEqual({
    e164: '+40726154346',
    status: 'valid',
    raw: '0726 154346/074490359',
  });
});

it('is suspect when the FIRST candidate fails, even if a later one would match', () => {
  expect(normalizePhone('074490359/0726 154346')).toEqual({
    e164: null,
    status: 'suspect',
    raw: '074490359/0726 154346',
  });
});

it('marks junk as suspect with raw preserved', () => {
  expect(normalizePhone('777')).toEqual({ e164: null, status: 'suspect', raw: '777' });
  expect(normalizePhone('-')).toEqual({ e164: null, status: 'suspect', raw: '-' });
});

it('marks null/blank as missing', () => {
  expect(normalizePhone(null)).toEqual({ e164: null, status: 'missing', raw: '' });
  expect(normalizePhone('')).toEqual({ e164: null, status: 'missing', raw: '' });
  expect(normalizePhone('   ')).toEqual({ e164: null, status: 'missing', raw: '   ' });
});

it('marks already-prefixed and landline numbers as suspect (strict ^07 pattern)', () => {
  expect(normalizePhone('+40744324853').status).toBe('suspect');
  expect(normalizePhone('0244 123456').status).toBe('suspect');
});

it('marks separator-only multi-value cells as suspect', () => {
  expect(normalizePhone('/')).toEqual({ e164: null, status: 'suspect', raw: '/' });
});
});
