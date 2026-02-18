/**
 * Money utility — all monetary values are stored as INTEGER CENTS in the DB.
 * This eliminates floating-point rounding errors in financial calculations.
 *
 * Rules:
 *  - API inputs arrive as decimal strings (e.g. "19.99") or numbers
 *  - Store as cents (integer): 1999
 *  - API outputs convert back to decimal string: "19.99"
 *  - Never do arithmetic on raw Decimal/float values; always work in cents
 */

/** Convert a decimal dollar amount (string or number) → integer cents */
export function toCents(value: string | number): number {
  const n = typeof value === 'string' ? parseFloat(value) : value;
  if (!isFinite(n)) throw new Error(`Invalid monetary value: ${value}`);
  // Round half-up to avoid floating-point drift (e.g. 0.1 + 0.2 = 0.30000000000000004)
  return Math.round(n * 100);
}

/** Convert integer cents → display string with 2 decimal places ("19.99") */
export function fromCents(cents: number | bigint): string {
  const n = typeof cents === 'bigint' ? Number(cents) : cents;
  return (n / 100).toFixed(2);
}

/** Format cents as a currency string ("$19.99") */
export function formatCurrency(cents: number | bigint, currency = 'USD', locale = 'en-US'): string {
  const n = typeof cents === 'bigint' ? Number(cents) : cents;
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency,
    minimumFractionDigits: 2,
  }).format(n / 100);
}

/** Apply a percentage tax rate to a cents amount, rounded to nearest cent */
export function applyTax(subtotalCents: number, taxRatePct: number): {
  taxCents: number;
  totalCents: number;
} {
  const taxCents = Math.round(subtotalCents * taxRatePct / 100);
  return { taxCents, totalCents: subtotalCents + taxCents };
}

/** Sum an array of line items, returning subtotal cents */
export function sumLineItems(
  items: Array<{ quantityCents?: number; quantity: number; unitPriceCents: number }>,
): number {
  return items.reduce((sum, item) => {
    return sum + Math.round(item.quantity * item.unitPriceCents);
  }, 0);
}
