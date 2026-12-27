import { toCents } from './money';

/** Cents for an amount: blank is zero, and anything malformed is NaN, which never matches. */
function centsOrNaN(amount: number | string | null): number {
  return amount === null ? 0 : (toCents(amount) ?? Number.NaN);
}

/** One row of the database's report_totals view. Expenses with no currency form their own group. */
export interface ExpectedGroup {
  currency: string | null;
  count: number;
  total: number | string | null;
}

/**
 * Check loaded expenses against counts and totals the database calculated
 * itself: no duplicates, and the same number of expenses and the same sum in
 * every currency. A blank amount counts as zero, but one that isn't a number
 * fails the check.
 */
export function isComplete(
  expenses: ReadonlyArray<{ id: string; currency: string | null; total: number | string | null }>,
  expected: ReadonlyArray<ExpectedGroup>,
): boolean {
  if (new Set(expenses.map((e) => e.id)).size !== expenses.length) return false;
  if (new Set(expected.map((g) => g.currency)).size !== expected.length) return false;

  const loaded = new Map<string | null, { count: number; cents: number }>();
  for (const e of expenses) {
    const group = loaded.get(e.currency) ?? { count: 0, cents: 0 };
    group.count += 1;
    group.cents += centsOrNaN(e.total);
    loaded.set(e.currency, group);
  }
  return (
    loaded.size === expected.length &&
    expected.every((g) => {
      const group = loaded.get(g.currency);
      return group?.count === g.count && group.cents === centsOrNaN(g.total);
    })
  );
}
