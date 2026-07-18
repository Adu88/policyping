import { describe, expect, it } from 'vitest';
import { smsSegments, transliterateForSms } from './sms-encoding';

describe('transliterateForSms', () => {
it('strips Romanian diacritics case-preservingly', () => {
  expect(transliterateForSms('Vă expiră polița RCA în Țară')).toBe(
    'Va expira polita RCA in Tara',
  );
});

it('handles both cedilla and comma-below forms', () => {
  expect(transliterateForSms('ş ș ţ ț Ş Ș Ţ Ț Ă Â Î ă â î')).toBe(
    's s t t S S T T A A I a a i',
  );
});

it('maps typographic punctuation to ASCII (would otherwise force UCS-2)', () => {
  expect(transliterateForSms('„Bună” – ‘da’…')).toBe(
    '"Buna" - \'da\'...',
  );
  expect(transliterateForSms('a\u00A0b')).toBe('a b'); // NBSP → space
});

it('leaves plain ASCII untouched', () => {
  expect(transliterateForSms('Expira RCA AG15MVO la 06.09. Tel 0744324853')).toBe(
    'Expira RCA AG15MVO la 06.09. Tel 0744324853',
  );
});
});

describe('smsSegments', () => {
it('returns 0 segments for empty string', () => {
  expect(smsSegments('')).toEqual({ encoding: 'gsm7', chars: 0, segments: 0 });
});

it('counts a 160-char GSM message as 1 segment and 161 as 2', () => {
  expect(smsSegments('a'.repeat(160))).toEqual({ encoding: 'gsm7', chars: 160, segments: 1 });
  expect(smsSegments('a'.repeat(161))).toEqual({ encoding: 'gsm7', chars: 161, segments: 2 });
});

it('splits long GSM messages at 153 septets per segment', () => {
  expect(smsSegments('a'.repeat(306)).segments).toBe(2);
  expect(smsSegments('a'.repeat(307)).segments).toBe(3);
});

it('counts GSM extension characters as 2 septets', () => {
  expect(smsSegments('€')).toEqual({ encoding: 'gsm7', chars: 2, segments: 1 });
  expect(smsSegments('[')).toEqual({ encoding: 'gsm7', chars: 2, segments: 1 });
  expect(smsSegments('a'.repeat(158) + '€')).toEqual({
    encoding: 'gsm7',
    chars: 160,
    segments: 1,
  });
  expect(smsSegments('a'.repeat(159) + '€')).toEqual({
    encoding: 'gsm7',
    chars: 161,
    segments: 2,
  });
});

it('flips to UCS-2 when ANY char is outside GSM 03.38 (spec §9: one diacritic triples cost)', () => {
  expect(smsSegments('Vă')).toEqual({ encoding: 'ucs2', chars: 2, segments: 1 });
});

it('counts UCS-2 segments at 70 then 67 per segment', () => {
  expect(smsSegments('ș' + 'a'.repeat(69))).toEqual({ encoding: 'ucs2', chars: 70, segments: 1 });
  expect(smsSegments('ș' + 'a'.repeat(70))).toEqual({ encoding: 'ucs2', chars: 71, segments: 2 });
});

it('classifies a transliterated Romanian template as single-segment GSM-7', () => {
  const template =
    'Sunt Cristina, consultantul dvs. de asigurari. Polita RCA AG15MVO expira la 06.09.2026. Pt. reinnoire: 0744324853. Pt. dezabonare: 0744324853.';
  const result = smsSegments(template);
  expect(result.encoding).toBe('gsm7');
  expect(result.segments).toBe(1);
});
});
