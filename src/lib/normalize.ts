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
