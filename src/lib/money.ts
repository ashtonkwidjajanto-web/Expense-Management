// Money helpers. Arithmetic is done in integer cents to avoid floating-point
// errors; amounts are stored in the database as NUMERIC(12,2).
import type { CurrencyTotal } from '@/types';

export function toCents(value: number | string | null | undefined): number | null {
  if (value === null || value === undefined || value === '') return null;
  const num = typeof value === 'string' ? Number(value) : value;
  if (!Number.isFinite(num)) return null;
  return Math.round(num * 100);
}

export function fromCents(cents: number): number {
  return cents / 100;
}

/**
 * Sum expense totals grouped by currency. Expenses without a total or currency
 * are skipped. Result is sorted by currency code.
 */
export function totalsByCurrency(
  expenses: ReadonlyArray<{ currency: string | null; total: number | string | null }>,
): CurrencyTotal[] {
  const map = new Map<string, { cents: number; count: number }>();
  for (const e of expenses) {
    const cents = toCents(e.total);
    if (cents === null || !e.currency) continue;
    const entry = map.get(e.currency) ?? { cents: 0, count: 0 };
    entry.cents += cents;
    entry.count += 1;
    map.set(e.currency, entry);
  }
  return [...map.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([currency, { cents, count }]) => ({ currency, total: fromCents(cents), count }));
}

/** Parse user input like "1,234.50" into a number. Returns null for blank, NaN for invalid. */
export function parseAmountInput(input: string): number | null {
  const trimmed = input.replace(/[,\s]/g, '');
  if (trimmed === '') return null;
  if (!/^\d+(\.\d{0,2})?$/.test(trimmed)) return Number.NaN;
  return Number(trimmed);
}

/** What's wrong with a typed amount, or null if it's fine. */
export function amountProblem(input: string): string | null {
  if (!Number.isNaN(parseAmountInput(input))) return null;
  const text = input.replace(/[,\s]/g, '');
  if (/^[-−]/.test(text)) return 'Amounts can’t be negative';
  if (/^\d+\.\d{3,}$/.test(text)) return 'Use at most 2 decimal places';
  return 'Enter an amount like 12.50';
}

export function formatMoney(amount: number | string | null | undefined, currency: string | null): string {
  if (amount === null || amount === undefined || amount === '') return '—';
  const num = Number(amount);
  if (!currency) return num.toFixed(2);
  try {
    return new Intl.NumberFormat(undefined, {
      style: 'currency',
      currency,
      currencyDisplay: 'narrowSymbol',
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(num);
  } catch {
    return `${num.toFixed(2)} ${currency}`;
  }
}

/** Plain two-decimal amount, used for exports. */
export function formatAmountPlain(amount: number | string | null | undefined): string {
  if (amount === null || amount === undefined || amount === '') return '';
  return Number(amount).toFixed(2);
}

/**
 * Do the parts fail to add up to the total, beyond one cent of rounding?
 * Blank parts count as zero; without a subtotal or total there's nothing to check.
 * Must match has_unexplained_mismatch() in the database.
 */
export function amountsMismatch(a: Record<'subtotal' | 'tax' | 'tip' | 'discount' | 'total', number | null>): boolean {
  const subtotal = toCents(a.subtotal);
  const total = toCents(a.total);
  if (subtotal === null || total === null) return false;
  const expected = subtotal + (toCents(a.tax) ?? 0) + (toCents(a.tip) ?? 0) - (toCents(a.discount) ?? 0);
  return Math.abs(expected - total) > 1;
}
