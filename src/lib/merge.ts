// Works out what changed when two people (or two tabs) edited the same expense.
import type { ExpenseInput } from '@/types';

export const FIELD_LABELS: Record<keyof ExpenseInput, string> = {
  merchant: 'Merchant',
  transaction_date: 'Date',
  currency: 'Currency',
  subtotal: 'Subtotal',
  tax: 'Tax',
  tip: 'Tip',
  discount: 'Discount',
  total: 'Total',
  category: 'Category',
  business_purpose: 'Business purpose',
  notes: 'Notes',
  mismatch_reason: 'Reason for difference',
};
const FIELDS = Object.keys(FIELD_LABELS) as Array<keyof ExpenseInput>;

const same = (a: unknown, b: unknown) => String(a ?? '') === String(b ?? '');

/** The fields that differ between `from` and `to`, with the values from `to`. */
export function changedFields(from: Partial<ExpenseInput>, to: Partial<ExpenseInput>): Partial<ExpenseInput> {
  return Object.fromEntries(FIELDS.filter((f) => !same(from[f], to[f])).map((f) => [f, to[f] ?? null]));
}
