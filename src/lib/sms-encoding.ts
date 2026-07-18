// SMS encoding discipline (spec §9): one non-GSM character flips the whole
// message to UCS-2 (70 chars/segment instead of 160) and triples the cost.

/** GSM 03.38 basic character set (each char = 1 septet). */
const GSM7_BASIC =
'@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !"#¤%&\'()*+,-./0123456789:;<=>?' +
'¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà';

/** GSM 03.38 extension table (each char = ESC + char = 2 septets). */
const GSM7_EXTENSION = '\f^{}\\[~]|€';

const SINGLE_SEGMENT_GSM7 = 160;
const CONCAT_SEGMENT_GSM7 = 153;
const SINGLE_SEGMENT_UCS2 = 70;
const CONCAT_SEGMENT_UCS2 = 67;

/** Typographic punctuation that pasted text often carries; all force UCS-2. */
const PUNCT_REPLACEMENTS: readonly (readonly [RegExp, string])[] = [
[/[‘’‚′´`]/g, "'"], // ‘ ’ ‚ ′ ´ `
[/[“”„″]/g, '"'],        // “ ” „ ″
[/[–—―]/g, '-'],              // – — ―
[/…/g, '...'],                          // …
[/\u00A0/g, ' '],                       // NBSP U+00A0
];

/**
 * Case-preserving diacritic strip + typographic-punctuation ASCII mapping.
 * NFKD decomposes every Latin letter-with-diacritic (both ş U+015F and
 * ș U+0219 families) into base letter + combining mark, which is removed.
 */
export function transliterateForSms(s: string): string {
let t = s;
for (const [re, replacement] of PUNCT_REPLACEMENTS) {
  t = t.replace(re, replacement);
}
return t.normalize('NFKD').replace(/[\u0300-\u036f]/g, '');
}

/**
 * Segment accounting per GSM 03.38 / 3GPP TS 23.040:
 * - GSM-7: basic chars = 1 septet, extension chars = 2; 160 septets in a
 *   single segment, 153 per segment when concatenated.
 * - Any character outside both tables ⇒ whole message is UCS-2:
 *   chars = UTF-16 code units; 70 single / 67 per concatenated segment.
 */
export function smsSegments(
s: string,
): { encoding: 'gsm7' | 'ucs2'; chars: number; segments: number } {
let septets = 0;
let isGsm7 = true;
for (const ch of s) {
  if (GSM7_BASIC.includes(ch)) {
    septets += 1;
  } else if (GSM7_EXTENSION.includes(ch)) {
    septets += 2;
  } else {
    isGsm7 = false;
    break;
  }
}
if (isGsm7) {
  const segments =
    septets === 0
      ? 0
      : septets <= SINGLE_SEGMENT_GSM7
        ? 1
        : Math.ceil(septets / CONCAT_SEGMENT_GSM7);
  return { encoding: 'gsm7', chars: septets, segments };
}
const codeUnits = s.length;
const segments =
  codeUnits <= SINGLE_SEGMENT_UCS2 ? 1 : Math.ceil(codeUnits / CONCAT_SEGMENT_UCS2);
return { encoding: 'ucs2', chars: codeUnits, segments };
}
