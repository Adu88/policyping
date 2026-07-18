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
// includes en/em dash — Excel/Word autocorrect substitutes them for hyphens
const PHONE_SEPARATOR_RE = /[\s().\-\u2013\u2014]/g;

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

/**
 * Legal-form markers (spec §5). Stored WITHOUT trailing dot; token comparison
 * strips edge punctuation, so "S.R.L." → "S.R.L" matches.
 */
const COMPANY_EDGE_TOKENS: ReadonlySet<string> = new Set([
'SRL', 'S.R.L', 'SA', 'S.A', 'PFA', 'II', 'I.I', 'SNC', 'SCS',
]);

function stripEdgePunctuation(t: string): string {
return t.replace(/^[.,;:()"'-]+|[.,;:()"'-]+$/g, '');
}

/**
 * Company detection (spec §5): whitespace-bounded EDGE tokens only — the
 * first or last token of the name must equal a legal-form marker. Inner
 * tokens and substrings never match (naive regex false-positives on names).
 */
export function isCompanyName(name: string): boolean {
const tokens = name
  .trim()
  .toUpperCase()
  .split(/\s+/)
  .filter((t) => t.length > 0);
if (tokens.length === 0) return false;
const first = stripEdgePunctuation(tokens[0]);
const last = stripEdgePunctuation(tokens[tokens.length - 1]);
return COMPANY_EDGE_TOKENS.has(first) || COMPANY_EDGE_TOKENS.has(last);
}

function titleCaseToken(t: string): string {
return t
  .split('-')
  .map((p) => (p.length === 0 ? p : p.charAt(0).toUpperCase() + p.slice(1).toLowerCase()))
  .join('-');
}

/**
 * Given-name heuristic (spec §9 salutation): 24Broker names are
 * SURNAME-FIRST ALL-CAPS. Drop the first token (surname); return the first
 * following token with ≥2 letters (skipping initials like "I."), title-cased.
 * null ⇒ caller uses the generic salutation ("Bună ziua").
 */
export function salutationName(fullName: string, isCompany: boolean): string | null {
if (isCompany) return null;
const tokens = fullName
  .trim()
  .split(/\s+/)
  .filter((t) => t.length > 0);
if (tokens.length < 2) return null;
for (const tok of tokens.slice(1)) {
  const stripped = stripEdgePunctuation(tok);
  if (stripped.replace(/-/g, '').length >= 2) {
    return titleCaseToken(stripped);
  }
}
return null;
}

/**
 * Word-padded character trigrams, pg_trgm convention: each word is padded
 * with two spaces in front and one behind, then all 3-grams are collected.
 */
function trigramsOf(normalized: string): Set<string> {
const grams = new Set<string>();
for (const word of normalized.split(' ')) {
  if (word.length === 0) continue;
  const padded = `  ${word} `;
  for (let i = 0; i + 3 <= padded.length; i++) {
    grams.add(padded.slice(i, i + 3));
  }
}
return grams;
}

/**
 * Trigram similarity 0..1 on normalized names (spec §5 fuzzy matching).
 * Jaccard: |A ∩ B| / |A ∪ B|. Both-empty ⇒ 0 (never "match" two blanks).
 */
export function nameSimilarity(a: string, b: string): number {
const ga = trigramsOf(normalizeText(a));
const gb = trigramsOf(normalizeText(b));
if (ga.size === 0 || gb.size === 0) return 0;
let intersection = 0;
for (const g of ga) {
  if (gb.has(g)) intersection++;
}
const union = ga.size + gb.size - intersection;
return union === 0 ? 0 : intersection / union;
}

/** Binding threshold (skeleton contract): similarity ≥ 0.5 ⇒ same-name candidate. */
export const NAME_MATCH_THRESHOLD = 0.5;
