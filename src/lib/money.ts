const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });

/** Integer cents for display, e.g. `-1200` → `-$12.00` (floating point for display only). */
export function formatCents(cents: number): string {
  return usd.format(cents / 100);
}

/** Integer cents as plain input text without sign or grouping, e.g. `-1250` → `12.50`. */
export function formatCentsPlain(cents: number): string {
  const abs = Math.abs(cents);
  return `${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, '0')}`;
}

export const MAX_AMOUNT_CENTS = 10_000_000_000;
const AMOUNT = /^\$?\s*(\d{1,3}(?:,\d{3})+|\d+)?(?:\.(\d{0,2}))?$/;

/**
 * Parse a positive amount typed by the user into integer cents without
 * floating point (FD D2): `$` and `,` thousands separators allowed, at most
 * two decimals, no sign. `null` unless 1 … 10,000,000,000 cents.
 */
export function parseAmountToCents(text: string): number | null {
  const match = AMOUNT.exec(text.trim());
  if (!match) return null;
  const [, whole = '', fraction] = match;
  if (!whole && !fraction) return null;
  const cents =
    Number(whole.replaceAll(',', '') || '0') * 100 + Number((fraction ?? '').padEnd(2, '0'));
  return cents >= 1 && cents <= MAX_AMOUNT_CENTS ? cents : null;
}
