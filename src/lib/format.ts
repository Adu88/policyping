const RO_DATETIME = new Intl.DateTimeFormat('ro-RO', {
  timeZone: 'Europe/Bucharest',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});

export function formatRoDate(iso: string): string {
  const [y, m, d] = iso.split('-');
  return `${d}.${m}.${y}`;
}

export function formatRoDateTime(date: Date): string {
  return RO_DATETIME.format(date).replace(',', '');
}

export function formatEur(amount: number): string {
  return `${amount.toFixed(2).replace('.', ',')} EUR`;
}

// The 24Broker export packs a long product description into `subtype`
// ("Asigurari de raspundere civila auto - 10%"). For the dense tables we only
// want the short code plus the trailing discount, e.g. "RCA - 10%" — dropping
// the redundant description so the row fits.
export function formatPolicyType(type: string, subtype: string | null | undefined): string {
  const pct = subtype?.match(/(\d+(?:[.,]\d+)?)\s*%\s*$/);
  return pct ? `${type} - ${pct[1]}%` : type;
}
