import { useRef } from 'react';
import { getExpense, getExpenseByReceipt } from '@/data/expenses';
import { getReceipt } from '@/data/receipts';
import { useAsync } from '@/lib/useAsync';

/**
 * Load an expense and its current receipt for the editor, starting from either
 * one. Once an expense has been found it is always reloaded by its own id, so
 * removing or replacing the receipt can't make the page lose track of it.
 */
export function useExpenseRecord({ expenseId, receiptId }: { expenseId?: string; receiptId?: string }) {
  const start = `${expenseId ?? ''}/${receiptId ?? ''}`;
  const found = useRef<{ start: string; expenseId: string } | null>(null);

  return useAsync(async () => {
    const known = found.current?.start === start ? found.current.expenseId : undefined;

    if (!known && !expenseId) {
      if (!receiptId) return { expense: null, receipt: null };
      const [receipt, expense] = await Promise.all([getReceipt(receiptId), getExpenseByReceipt(receiptId)]);
      if (expense) found.current = { start, expenseId: expense.id };
      return { expense, receipt };
    }

    const expense = await getExpense(known ?? expenseId!);
    if (!expense) {
      // Gone since it was opened. Failing keeps the open form on screen, and saving
      // it is then refused, rather than turning it into a new expense.
      if (known) throw new Error('This expense was deleted.');
      return { expense: null, receipt: null };
    }
    found.current = { start, expenseId: expense.id };
    return { expense, receipt: expense.receipt_id ? await getReceipt(expense.receipt_id) : null };
  }, [start]);
}
