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
