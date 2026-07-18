import { describe, expect, it } from 'vitest';
import {
isCompanyName,
NAME_MATCH_THRESHOLD,
nameSimilarity,
normalizePhone,
normalizeText,
salutationName,
splitPhoneCandidates,
} from './normalize';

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

describe('isCompanyName', () => {
it('detects trailing SRL', () => {
  expect(isCompanyName('GIA AUTO RULATE SRL')).toBe(true);
});

it('detects dotted forms at either edge', () => {
  expect(isCompanyName('S.C. MEGA TRANS S.R.L.')).toBe(true); // last token S.R.L.
  expect(isCompanyName('I.I. POPESCU MARIA')).toBe(true);     // first token I.I.
});

it('detects SA, PFA, SNC, SCS at the edge', () => {
  expect(isCompanyName('TRANSPORTURI AUTO SA')).toBe(true);
  expect(isCompanyName('AGRO TOTAL PFA')).toBe(true);
  expect(isCompanyName('FRATII POP SNC')).toBe(true);
  expect(isCompanyName('COMARNIC TRANS SCS')).toBe(true);
});

it('detects the II (intreprindere individuala) suffix', () => {
  expect(isCompanyName('POPESCU ION II')).toBe(true);
});

it('does NOT match marker substrings inside a longer token', () => {
  expect(isCompanyName('POPESCU SAVA')).toBe(false);   // SAVA ≠ SA
  expect(isCompanyName('VASII CORNEL')).toBe(false);   // VASII ≠ II
  expect(isCompanyName('MOISA IOAN')).toBe(false);     // MOISA ≠ SA
});

it('does NOT match a marker-shaped token in the middle of the name', () => {
  expect(isCompanyName('POPESCU SA MARIA')).toBe(false); // edge tokens only
});

it('returns false for empty input', () => {
  expect(isCompanyName('')).toBe(false);
  expect(isCompanyName('   ')).toBe(false);
});
});

describe('salutationName', () => {
it('drops the surname (first token) and title-cases the given name', () => {
  expect(salutationName('BOCIU IOANA', false)).toBe('Ioana');
  expect(salutationName('ILINESCU ION', false)).toBe('Ion');
});

it('title-cases hyphenated given names per part', () => {
  expect(salutationName('POP ANA-MARIA', false)).toBe('Ana-Maria');
});

it('skips initials and uses the first real given-name token', () => {
  expect(salutationName('POPESCU I. ION', false)).toBe('Ion');
});

it('preserves diacritics in the salutation (transliteration happens at SMS render time)', () => {
  expect(salutationName('MĂRGINEANU ȘTEFAN', false)).toBe('Ștefan');
});

it('returns null for a single-token name or when only initials follow the surname', () => {
  expect(salutationName('POPESCU', false)).toBeNull();
  expect(salutationName('POPESCU I.', false)).toBeNull();
});

it('returns null for companies (generic salutation applies)', () => {
  expect(salutationName('GIA AUTO RULATE SRL', true)).toBeNull();
});
});

describe('nameSimilarity', () => {
it('returns 1 for identical names', () => {
  expect(nameSimilarity('POPESCU ION', 'POPESCU ION')).toBe(1);
});

it('returns 1 for diacritic/case variants (normalization is applied first)', () => {
  expect(nameSimilarity('ŞTEFĂNESCU ANA', 'Stefanescu Ana')).toBe(1);
  expect(nameSimilarity('ȚURCANU MĂDĂLIN', 'TURCANU MADALIN')).toBe(1);
});

it('scores an added given name above the match threshold', () => {
  const s = nameSimilarity('POPESCU ION', 'POPESCU ION VASILE');
  expect(s).toBeGreaterThan(NAME_MATCH_THRESHOLD);
  expect(s).toBeLessThan(1);
});

it('scores unrelated names below the match threshold', () => {
  expect(nameSimilarity('POPESCU ION', 'GEORGESCU MARIA')).toBeLessThan(NAME_MATCH_THRESHOLD);
});

it('returns 0 when either side normalizes to empty', () => {
  expect(nameSimilarity('', 'POPESCU ION')).toBe(0);
  expect(nameSimilarity('---', '')).toBe(0);
});

it('exports the binding threshold value', () => {
  expect(NAME_MATCH_THRESHOLD).toBe(0.5);
});
});

describe('review fixes — typographic dash separators', () => {
  it('accepts an en-dash separated mobile as valid', () => {
    expect(normalizePhone('0744–324853')).toEqual({ e164: '+40744324853', status: 'valid', raw: '0744–324853' });
  });
  it('accepts an em-dash separated mobile as valid', () => {
    expect(normalizePhone('0744—324853').e164).toBe('+40744324853');
  });
});
