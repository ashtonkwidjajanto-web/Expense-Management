import type { CurrencyTotal } from '@/types';
import { toCents, totalsByCurrency } from './money';

/**
 * Check loaded expenses against totals the database calculated independently.
 * `count` is the number of expenses the database says the report holds.
 */
export function isComplete(
  expenses: ReadonlyArray<{ id: string; currency: string | null; total: number | string | null }>,
  expected: { count: number; totals: ReadonlyArray<CurrencyTotal> },
): boolean {
  if (expenses.length !== expected.count || new Set(expenses.map((e) => e.id)).size !== expected.count) return false;
  const wanted = expected.totals.filter((t) => t.total !== 0);
  const loaded = totalsByCurrency(expenses).filter((t) => t.total !== 0);
  return (
    wanted.length === loaded.length &&
    wanted.every((w) => toCents(loaded.find((l) => l.currency === w.currency)?.total) === toCents(w.total))
  );
}
