// One place that decides what stops an expense from being submitted or exported.
import type { Expense, Report } from '@/types';
import { amountsMismatch } from './money';
import { isOutsidePeriod } from './period';

export type CheckedExpense = Pick<
  Expense,
  'reviewed' | 'factory' | 'transaction_date' | 'subtotal' | 'tax' | 'tip' | 'discount' | 'total' | 'mismatch_reason'
>;
export type Period = Pick<Report, 'period_start' | 'period_end'>;

export const isUnexplained = (e: CheckedExpense) => amountsMismatch(e) && !e.mismatch_reason?.trim();

/** Everything wrong with one expense, in words an analyst can act on. */
export function expenseProblems(e: CheckedExpense, period: Period): string[] {
  const problems: string[] = [];
  if (!e.reviewed) problems.push('Not reviewed');
  if (!e.transaction_date) problems.push('No date');
  if (isOutsidePeriod(e.transaction_date, period)) problems.push(`Outside period: ${e.transaction_date}`);
  if (isUnexplained(e)) problems.push('Amounts don’t add up');
  return problems;
}
