// Text/phone/name normalization for identity matching (spec §5).
// All matching in the app happens on normalizeText output — raw values are
// preserved elsewhere for display.

/**
 * UTF-8 Romanian bytes decoded as cp1252 produce these 2-char sequences.
 * Repaired BEFORE Unicode decomposition. Longest-first is irrelevant here
 * because no entry is a prefix of another.
 */
const MOJIBAKE_REPAIRS: readonly (readonly [string, string])[] = [
['Äƒ', 'ă'], ['Ä‚', 'Ă'],
['Ã¢', 'â'], ['Ã‚', 'Â'],
['Ã®', 'î'], ['ÃŽ', 'Î'],
['È™', 'ș'], ['È˜', 'Ș'],
['È›', 'ț'], ['Èš', 'Ț'],
['ÅŸ', 'ş'], ['Åž', 'Ş'],
['Å£', 'ţ'], ['Å¢', 'Ţ'],
];

function repairMojibake(s: string): string {
let out = s;
for (const [bad, good] of MOJIBAKE_REPAIRS) {
  out = out.split(bad).join(good);
}
return out;
}

/**
 * Canonical matching form: mojibake repair → cp1250-confusion mapping →
 * NFKD → strip combining marks (this unifies ş/ș and ţ/ț) → uppercase →
 * collapse any non-alphanumeric run to a single space → trim.
 */
export function normalizeText(s: string): string {
let t = repairMojibake(s);
// cp1250 Ş/ş/Ţ/ţ read as cp1252 appear as ª/º/Þ/þ. Must be mapped BEFORE
// NFKD (NFKD would decompose º→o and ª→a, destroying the signal).
t = t.replace(/[ºª]/g, 'S').replace(/[Þþ]/g, 'T');
t = t.normalize('NFKD').replace(/[\u0300-\u036f]/g, '');
t = t.toUpperCase();
t = t.replace(/[^A-Z0-9]+/g, ' ').trim();
return t;
}

/** RO mobile national format: exactly 07 + 8 digits (spec §5). */
const RO_MOBILE_RE = /^07\d{8}$/;

/** Characters that may legitimately separate digit groups inside one number. */
const PHONE_SEPARATOR_RE = /[\s().-]/g;

/** Split a multi-value phone cell on / , ; — trimmed, empties dropped (spec §5). */
export function splitPhoneCandidates(raw: string): string[] {
return raw
  .split(/[/,;]/)
  .map((c) => c.trim())
  .filter((c) => c.length > 0);
}

/**
 * Phone normalization (spec §5 + skeleton contract):
 * - null/blank → missing
 * - valid iff the FIRST candidate matches ^07\d{8}$ after separator stripping → +40XXXXXXXXX
 * - anything else → suspect, raw preserved for the worklist.
 * Status is decided by PATTERN ONLY — a well-formed "0712 345678" is valid;
 * placeholder/intermediary handling belongs to the suppression list, not here.
 */
export function normalizePhone(
raw: string | null,
): { e164: string | null; status: 'valid' | 'suspect' | 'missing'; raw: string } {
const rawStr = raw ?? '';
if (rawStr.trim().length === 0) {
  return { e164: null, status: 'missing', raw: rawStr };
}
const candidates = splitPhoneCandidates(rawStr);
if (candidates.length === 0) {
  return { e164: null, status: 'suspect', raw: rawStr };
}
const digits = candidates[0].replace(PHONE_SEPARATOR_RE, '');
if (RO_MOBILE_RE.test(digits)) {
  return { e164: '+40' + digits.slice(1), status: 'valid', raw: rawStr };
}
return { e164: null, status: 'suspect', raw: rawStr };
}
