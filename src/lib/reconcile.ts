import { toCents } from './money';

/** One row of the database's report_totals view. Expenses with no currency form their own group. */
export interface ExpectedGroup {
  currency: string | null;
  count: number;
  total: number | string | null;
}

/**
 * Check loaded expenses against counts and totals the database calculated
 * itself: no duplicates, and the same number of expenses and the same sum in
 * every currency. Expenses with no amount count as zero but are still counted.
 */
export function isComplete(
  expenses: ReadonlyArray<{ id: string; currency: string | null; total: number | string | null }>,
  expected: ReadonlyArray<ExpectedGroup>,
): boolean {
  if (new Set(expenses.map((e) => e.id)).size !== expenses.length) return false;

  const loaded = new Map<string | null, { count: number; cents: number }>();
  for (const e of expenses) {
    const group = loaded.get(e.currency) ?? { count: 0, cents: 0 };
    group.count += 1;
    group.cents += toCents(e.total) ?? 0;
    loaded.set(e.currency, group);
  }
  return (
    loaded.size === expected.length &&
    expected.every((g) => {
      const group = loaded.get(g.currency);
      return group?.count === g.count && group.cents === (toCents(g.total) ?? 0);
    })
  );
}
