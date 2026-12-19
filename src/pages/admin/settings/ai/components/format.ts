const numberFmt = new Intl.NumberFormat('pl-PL');
const plnFmt = new Intl.NumberFormat('pl-PL', { style: 'currency', currency: 'PLN', maximumFractionDigits: 6 });

export function formatTokens(value: number): string {
  return numberFmt.format(Math.round(value || 0));
}

export function formatPln(value: number | null | undefined): string {
  return plnFmt.format(Number(value ?? 0));
}
