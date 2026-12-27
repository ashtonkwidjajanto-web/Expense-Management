import { supabase } from '@/lib/supabase';
import type { Expense, ExpenseInput, ExpenseWithRefs } from '@/types';
import { ConflictError } from '@/lib/errors';
import { deleteReceipt } from './receipts';

const EXPENSE_SELECT = 
  '*, report:reports!expenses_report_id_user_id_fkey(id, name, status), owner:profiles!expenses_user_id_fkey(full_name, email)';

export async function listExpenses(opts: { ownerId?: string } = {}): Promise<ExpenseWithRefs[]> {
  let query = supabase
    .from('expenses')
    .select(EXPENSE_SELECT)
    .order('transaction_date', { ascending: false, nullsFirst: true })
    .order('created_at', { ascending: false });
  if (opts.ownerId) query = query.eq('user_id', opts.ownerId);
  const { data, error } = await query;
  if (error) throw error;
  return data as ExpenseWithRefs[];
}

export async function getExpense(id: string): Promise<ExpenseWithRefs | null> {
  const { data, error } = await supabase.from('expenses').select(EXPENSE_SELECT).eq('id', id).maybeSingle();
  if (error) throw error;
  return data as ExpenseWithRefs | null;
}

export async function getExpenseByReceipt(receiptId: string): Promise<ExpenseWithRefs | null> {
  const { data, error } = await supabase
    .from('expenses')
    .select(EXPENSE_SELECT)
    .eq('receipt_id', receiptId)
    .maybeSingle();
  if (error) throw error;
  return data as ExpenseWithRefs | null;
}

export async function listReportExpenses(reportId: string): Promise<Expense[]> {
  const { data, error } = await supabase
    .from('expenses')
    .select('*')
    .eq('report_id', reportId)
    .order('transaction_date', { ascending: true });
  if (error) throw error;
  return data as Expense[];
}

export async function createExpense(
  input: ExpenseInput & { receipt_id?: string | null; report_id?: string | null },
): Promise<Expense> {
  const { data, error } = await supabase
    .from('expenses')
    .insert({ ...input, reviewed: true })
    .select('*')
    .single();
  if (error) throw error;
  return data as Expense;
}

/** Save changes only if the expense is still at the version the user was shown. */
export async function updateExpense(
  { id, version }: Pick<Expense, 'id' | 'version'>,
  patch: Partial<ExpenseInput> & {
    reviewed?: boolean;
    receipt_id?: string | null;
    report_id?: string | null;
  },
): Promise<Expense> {
  const { data, error } = await supabase
    .from('expenses')
    .update(patch)
    .eq('id', id)
    .eq('version', version)
    .select('*');
  if (error) throw error;
  if (!data.length) throw new ConflictError('This expense changed since you opened it. Nothing was saved.');
  return data[0] as Expense;
}

/** Delete an expense and, if it has one, its receipt file. */
export async function deleteExpense(expense: Pick<Expense, 'id' | 'version' | 'receipt_id'>): Promise<void> {
  let receiptPath: string | null = null;
  if (expense.receipt_id) {
    const { data } = await supabase
      .from('receipts')
      .select('storage_path')
      .eq('id', expense.receipt_id)
      .maybeSingle();
    receiptPath = data?.storage_path ?? null;
  }
  const { data, error } = await supabase.from('expenses').delete().eq('id', expense.id).eq('version', expense.version).select('id');
  if (error) throw error;
  if (!data?.length) throw new ConflictError('This expense changed since you opened it, so it wasn’t deleted.');
  if (expense.receipt_id && receiptPath) {
    await deleteReceipt({ id: expense.receipt_id, storage_path: receiptPath });
  }
}

/** Add expenses to a report, or pass null to remove them from their report. */
export async function assignExpensesToReport(expenseIds: string[], reportId: string | null): Promise<void> {
  if (expenseIds.length === 0) return;
  const { error } = await supabase.from('expenses').update({ report_id: reportId }).in('id', expenseIds);
  if (error) throw error;
}
