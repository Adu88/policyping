// Calendar-date arithmetic for scheduling decisions.
// CRITICAL: no `new Date()` arithmetic anywhere in this module's math paths —
// all conversions use Howard Hinnant's civil-calendar integer algorithms,
// which makes them immune to DST and UTC off-by-one hazards.

export type CalDate = { y: number; m: number; d: number }; // 1-based month

export function calDate(y: number, m: number, d: number): CalDate {
return { y, m, d };
}

/** Days since 1970-01-01 (can be negative). Pure integer math. */
function daysFromCivil(dt: CalDate): number {
const y = dt.y - (dt.m <= 2 ? 1 : 0);
const era = Math.floor(y / 400);
const yoe = y - era * 400;
const doy = Math.floor((153 * (dt.m + (dt.m > 2 ? -3 : 9)) + 2) / 5) + dt.d - 1;
const doe = yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy;
return era * 146097 + doe - 719468;
}

/** Inverse of daysFromCivil. Pure integer math. */
function civilFromDays(z: number): CalDate {
z += 719468;
const era = Math.floor(z / 146097);
const doe = z - era * 146097;
const yoe = Math.floor(
  (doe - Math.floor(doe / 1460) + Math.floor(doe / 36524) - Math.floor(doe / 146096)) / 365,
);
const y = yoe + era * 400;
const doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100));
const mp = Math.floor((5 * doy + 2) / 153);
const d = doy - Math.floor((153 * mp + 2) / 5) + 1;
const m = mp < 10 ? mp + 3 : mp - 9;
return { y: y + (m <= 2 ? 1 : 0), m, d };
}

export function cmpCalDate(a: CalDate, b: CalDate): -1 | 0 | 1 {
if (a.y !== b.y) return a.y < b.y ? -1 : 1;
if (a.m !== b.m) return a.m < b.m ? -1 : 1;
if (a.d !== b.d) return a.d < b.d ? -1 : 1;
return 0;
}

export function toIsoDate(d: CalDate): string {
const y = String(d.y).padStart(4, '0');
const m = String(d.m).padStart(2, '0');
const day = String(d.d).padStart(2, '0');
return `${y}-${m}-${day}`;
}

export function addDays(d: CalDate, days: number): CalDate {
return civilFromDays(daysFromCivil(d) + days);
}

/** b − a in whole calendar days. */
export function diffDays(a: CalDate, b: CalDate): number {
return daysFromCivil(b) - daysFromCivil(a);
}

const BUCHAREST_FORMATTER = new Intl.DateTimeFormat('en-CA', {
timeZone: 'Europe/Bucharest',
year: 'numeric',
month: '2-digit',
day: '2-digit',
});

/**
 * The calendar date currently in effect in Europe/Bucharest at instant `now`.
 * This is the single sanctioned Date→CalDate bridge; all further date math
 * must go through addDays/diffDays/cmpCalDate.
 */
export function todayInBucharest(now: Date = new Date()): CalDate {
const parts = BUCHAREST_FORMATTER.formatToParts(now);
const num = (type: 'year' | 'month' | 'day'): number => {
  const part = parts.find((p) => p.type === type);
  if (part === undefined) {
    throw new Error(`Intl.DateTimeFormat returned no "${type}" part for Europe/Bucharest`);
  }
  return Number(part.value);
};
return { y: num('year'), m: num('month'), d: num('day') };
}

/** Excel 1900-date-system: serial 25569 corresponds to 1970-01-01. */
const EXCEL_EPOCH_OFFSET_DAYS = 25569;

/**
 * Convert an Excel 1900-date-system serial to a CalDate.
 * Fractional part (time of day) is truncated. NEVER routes through `Date`,
 * so there is no UTC off-by-one hazard (spec §7.3).
 * Serials < 61 fall in Excel's 1900 leap-year-bug zone (before 1900-03-01)
 * and are outside this product's domain: RangeError.
 */
export function excelSerialToCalDate(serial: number): CalDate {
if (!Number.isFinite(serial)) {
  throw new RangeError(`Excel serial is not a finite number: ${serial}`);
}
const whole = Math.floor(serial);
if (whole < 61) {
  throw new RangeError(
    `Excel serial ${serial} predates 1900-03-01 (1900 leap-bug zone) and is unsupported`,
  );
}
return civilFromDays(whole - EXCEL_EPOCH_OFFSET_DAYS);
}

/** Spec §7.3: a policy expiry must fall within [today − 1y, today + 2y]. */
export function expiryWithinBounds(expiry: CalDate, today: CalDate): boolean {
const delta = diffDays(today, expiry); // expiry − today
return delta >= -365 && delta <= 730;
}

const VALABILITATE_RE = /^(\d{2})\/(\d{2})\/(\d{4})\s*-\s*(\d{2})\/(\d{2})\/(\d{4})$/;

function isLeapYear(y: number): boolean {
return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
}

function daysInMonth(y: number, m: number): number {
if (m === 2) return isLeapYear(y) ? 29 : 28;
return m === 4 || m === 6 || m === 9 || m === 11 ? 30 : 31;
}

export function isRealCalDate(d: CalDate): boolean {
return (
  d.y >= 1900 &&
  d.y <= 2200 &&
  d.m >= 1 &&
  d.m <= 12 &&
  d.d >= 1 &&
  d.d <= daysInMonth(d.y, d.m)
);
}

/**
 * Parse a 24Broker `Valabilitate` cell: `DD/MM/YYYY-DD/MM/YYYY` (spec §2, §7.3).
 * Returns null on any format deviation or non-existent calendar date.
 * Ordering (start < end) is validated by the row parser, not here.
 */
export function parseValabilitate(v: string): { start: CalDate; end: CalDate } | null {
const m = VALABILITATE_RE.exec(v.trim());
if (m === null) return null;
const start: CalDate = { y: Number(m[3]), m: Number(m[2]), d: Number(m[1]) };
const end: CalDate = { y: Number(m[6]), m: Number(m[5]), d: Number(m[4]) };
if (!isRealCalDate(start) || !isRealCalDate(end)) return null;
return { start, end };
}

export function nowInBucharest(now: Date = new Date()): { date: CalDate; hour: number } {
const parts = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/Bucharest', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hour12: false,
}).formatToParts(now);
const get = (t: string) => Number(parts.find(p => p.type === t)!.value);
return { date: { y: get('year'), m: get('month'), d: get('day') }, hour: get('hour') % 24 };
}
