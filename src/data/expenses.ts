import { supabase } from '@/lib/supabase';
import type { Expense, ExpenseInput, ExpenseWithRefs } from '@/types';
import { ConflictError } from '@/lib/errors';
import { isComplete } from '@/lib/reconcile';
import { fetchAll } from './fetchAll';
import { deleteReceipt } from './receipts';

const EXPENSE_SELECT = 
  '*, report:reports!expenses_report_id_user_id_fkey(id, name, status), owner:profiles!expenses_user_id_fkey(full_name, email)';

/** Newest first; undated expenses at the top so they get noticed. */
function newestFirst(a: Expense, b: Expense): number {
  return (
    (b.transaction_date ?? '9999').localeCompare(a.transaction_date ?? '9999') ||
    b.created_at.localeCompare(a.created_at) ||
    a.id.localeCompare(b.id)
  );
}

export async function listExpenses(opts: { ownerId?: string } = {}): Promise<ExpenseWithRefs[]> {
  const rows = await fetchAll<ExpenseWithRefs>((after, size) => {
    let query = supabase.from('expenses').select(EXPENSE_SELECT).order('id').limit(size);
    if (opts.ownerId) query = query.eq('user_id', opts.ownerId);
    if (after) query = query.gt('id', after);
    return query;
  });
  return rows.sort(newestFirst);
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

/**
 * Every expense in a report, checked against the database's own count and
 * totals. Throws rather than returning a partial list, because these rows feed
 * the on-screen totals, the CSV and the printed report.
 */
export async function listReportExpenses(reportId: string): Promise<Expense[]> {
  for (let attempt = 0; attempt < 2; attempt++) {
    const rows = await fetchAll<Expense>((after, size) => {
      let query = supabase.from('expenses').select('*').eq('report_id', reportId).order('id').limit(size);
      if (after) query = query.gt('id', after);
      return query;
    });
    const { data, error } = await supabase
      .from('report_totals')
      .select('currency, total, expense_count')
      .eq('report_id', reportId);
    if (error) throw error;
    const expected = {
      count: data.reduce((n, t) => n + Number(t.expense_count), 0),
      totals: data
        .filter((t) => t.currency)
        .map((t) => ({ currency: t.currency as string, total: Number(t.total), count: Number(t.expense_count) })),
    };
    if (isComplete(rows, expected)) return rows.sort((a, b) => -newestFirst(a, b));
  }
  throw new Error('This report couldn’t be loaded completely, so its totals aren’t shown. Try again.');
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

type Picked = Pick<Expense, 'id' | 'version'>;

/** Add expenses to a report. Either all of them are added or none are. */
export async function addExpensesToReport(expenses: Picked[], reportId: string): Promise<void> {
  const { error } = await supabase.rpc('add_expenses_to_report', {
    p_report_id: reportId,
    p_ids: expenses.map((e) => e.id),
    p_versions: expenses.map((e) => e.version),
  });
  if (error) throw error;
}

export async function removeExpenseFromReport(expense: Picked): Promise<void> {
  await updateExpense(expense, { report_id: null });
}
