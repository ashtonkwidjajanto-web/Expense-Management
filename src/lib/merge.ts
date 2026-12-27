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
  factory: 'Factory',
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

const AMOUNTS = new Set(['subtotal', 'tax', 'tip', 'discount', 'total']);

function sameText(field: string, a: string, b: string): boolean {
  return a === b || (AMOUNTS.has(field) && a !== '' && b !== '' && Number(a) === Number(b));
}

/**
 * Saved values changed while a form was open. Fields the user edited keep their
 * typing; the rest take the new values. `overlaps` holds the new saved value of
 * each edited field that also changed underneath, so it can be shown to the user.
 */
export function mergeTyping<T extends Record<string, string>>(
  typed: T,
  opened: T,
  latest: T,
): { form: T; overlaps: Partial<Record<keyof T, string>> } {
  const form = { ...latest };
  const overlaps: Partial<Record<keyof T, string>> = {};
  for (const field of Object.keys(latest) as Array<keyof T & string>) {
    if (typed[field] === opened[field]) continue;
    form[field] = typed[field];
    if (!sameText(field, latest[field], opened[field]) && !sameText(field, latest[field], typed[field])) {
      overlaps[field] = latest[field];
    }
  }
  return { form, overlaps };
}
