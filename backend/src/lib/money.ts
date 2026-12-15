export function calcTaxCents(subtotalCents: number, rate: number): number {
  return Math.round(subtotalCents * rate);
}

export function formatMoney(cents: number, currency = 'usd'): string {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: currency.toUpperCase() }).format(cents / 100);
}

/** "$14.99" -> 1499. Used by the seed script. */
export function dollarsToCents(amount: number): number {
  return Math.round(amount * 100);
}
