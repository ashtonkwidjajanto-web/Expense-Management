import { ConflictError } from '@/lib/errors';
import { monthRange, shiftMonth } from '@/lib/month';
import { toCents } from '@/lib/money';
import { supabase } from '@/lib/supabase';
import type { MonthlyData, MonthlyExpense, MonthlyTotal, WaitingReceipt } from '@/lib/workbook';
import { fetchAll } from './fetchAll';

const SELECT =
  '*, owner:profiles!expenses_user_id_fkey(full_name, email), ' +
  'report:reports!expenses_report_id_user_id_fkey(id, name, status, employee_name, period_start, period_end, decided_at, reviewer:profiles!reports_decided_by_fkey(full_name, email))';

async function databaseTotals(month: string): Promise<MonthlyTotal[]> {
  const { from, to } = monthRange(month);
  const { data, error } = await supabase.rpc('monthly_totals', { p_from: from, p_to: to });
  if (error) throw error;
  return data as MonthlyTotal[];
}

const key = (g: { approved: boolean; currency: string | null; category: string | null; factory: string | null }) =>
  JSON.stringify([g.approved, g.currency, g.category, g.factory]);

/** Do the loaded expenses match the database's own counts and sums in every group? */
export function matchesDatabase(expenses: ReadonlyArray<MonthlyExpense>, totals: ReadonlyArray<MonthlyTotal>): boolean {
  if (new Set(expenses.map((e) => e.id)).size !== expenses.length) return false;
  const loaded = new Map<string, { count: number; cents: number }>();
  for (const e of expenses) {
    const k = key({ ...e, approved: e.report?.status === 'approved' });
    const group = loaded.get(k) ?? { count: 0, cents: 0 };
    group.count += 1;
    group.cents += e.total === null ? 0 : (toCents(e.total) ?? Number.NaN);
    loaded.set(k, group);
  }
  return (
    loaded.size === totals.length &&
    totals.every((g) => {
      const group = loaded.get(key(g));
      return group?.count === Number(g.expense_count) && group.cents === (g.total === null ? 0 : toCents(g.total));
    })
  );
}

const fingerprint = (totals: MonthlyTotal[]) => totals.map((g) => g.fingerprint).sort().join();

/**
 * Everything the monthly workbook needs. The database's totals are read before and
 * after the expenses: they must match the expenses, and must not have changed in
 * between. Throws rather than returning a month that is incomplete or half-updated.
 */
export async function loadMonth(month: string): Promise<MonthlyData> {
  const { from, to } = monthRange(month);
  let changed = false;
  for (let attempt = 0; attempt < 2; attempt++) {
    const before = await databaseTotals(month);
    const expenses = await fetchAll<MonthlyExpense>((after, size) => {
      let query = supabase.from('expenses').select(SELECT).gte('transaction_date', from).lte('transaction_date', to).order('id').limit(size);
      if (after) query = query.gt('id', after);
      return query;
    });
    const after = await databaseTotals(month);
    changed = fingerprint(before) !== fingerprint(after);
    if (changed || !matchesDatabase(expenses, after)) continue;

    const [undated, receipts, previous] = await Promise.all([
      fetchAll<MonthlyExpense>((last, size) => {
        let query = supabase.from('expenses').select(SELECT).is('transaction_date', null).order('id').limit(size);
        if (last) query = query.gt('id', last);
        return query;
      }),
      waitingReceipts(month),
      databaseTotals(shiftMonth(month, -1)),
    ]);
    return { month, expenses, undated, receipts, previous };
  }
  throw changed
    ? new ConflictError('Expenses were being changed while the workbook was prepared. No file was created. Try again in a moment.')
    : new Error('The expenses for this month couldn’t be loaded completely. No file was created. Try again.');
}

/** Receipts uploaded by the end of the month that have no expense yet. */
async function waitingReceipts(month: string): Promise<WaitingReceipt[]> {
  const end = new Date(`${monthRange(shiftMonth(month, 1)).from}T00:00:00`).toISOString();
  return fetchAll<WaitingReceipt>((after, size) => {
    let query = supabase
      .from('receipts')
      .select('id, file_name, created_at, owner:profiles!receipts_user_id_fkey(full_name, email), expense:expenses!expenses_receipt_id_user_id_fkey(id)')
      .is('expense', null)
      .lt('created_at', end)
      .order('id')
      .limit(size);
    if (after) query = query.gt('id', after);
    return query;
  });
}
