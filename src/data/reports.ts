import { ConflictError } from '@/lib/errors';
import { listReportExpenses } from './expenses';
import { chunk, fetchAll } from './fetchAll';
import { supabase } from '@/lib/supabase';
import type { CurrencyTotal, Expense, Report, ReportStatus, ReportWithRefs } from '@/types';
import type { ReportFormValues } from '@/lib/validation';

const REPORT_SELECT =
  '*, owner:profiles!reports_user_id_fkey(full_name, email), reviewer:profiles!reports_decided_by_fkey(full_name, email)';

export async function listReports(
  opts: { ownerId?: string; statuses?: ReportStatus[] } = {},
): Promise<ReportWithRefs[]> {
  const rows = await fetchAll<ReportWithRefs>((after, size) => {
    let query = supabase.from('reports').select(REPORT_SELECT).order('id').limit(size);
    if (opts.ownerId) query = query.eq('user_id', opts.ownerId);
    if (opts.statuses?.length) query = query.in('status', opts.statuses);
    if (after) query = query.gt('id', after);
    return query;
  });
  return rows.sort((a, b) => b.created_at.localeCompare(a.created_at));
}

export async function getReport(id: string): Promise<ReportWithRefs | null> {
  const { data, error } = await supabase.from('reports').select(REPORT_SELECT).eq('id', id).maybeSingle();
  if (error) throw error;
  return data as ReportWithRefs | null;
}

/** Totals per report and currency, calculated by the report_totals view. */
export async function listReportTotals(reportIds: string[]): Promise<Record<string, CurrencyTotal[]>> {
  const result: Record<string, CurrencyTotal[]> = {};
  // In batches, because a long list of ids would make the request too large.
  const batches = await Promise.all(
    chunk(reportIds, 100).map((ids) =>
      supabase.from('report_totals').select('report_id, currency, total, expense_count').in('report_id', ids),
    ),
  );
  const failed = batches.find((b) => b.error);
  if (failed) throw failed.error;
  for (const row of batches.flatMap((b) => b.data ?? [])) {
    if (!row.currency) continue;
    (result[row.report_id] ??= []).push({
      currency: row.currency,
      total: Number(row.total),
      count: Number(row.expense_count),
    });
  }
  for (const list of Object.values(result)) list.sort((a, b) => a.currency.localeCompare(b.currency));
  return result;
}

export async function createReport(values: ReportFormValues): Promise<Report> {
  const { data, error } = await supabase.from('reports').insert(values).select('*').single();
  if (error) throw error;
  return data as Report;
}

/** Create a report together with its expenses, or neither. Returns the report id. */
export async function createReportWithExpenses(
  values: ReportFormValues,
  expenses: Array<Pick<Expense, 'id' | 'version'>>,
): Promise<string> {
  const { data, error } = await supabase.rpc('create_report_with_expenses', {
    p_name: values.name,
    p_description: values.description,
    p_period_start: values.period_start,
    p_period_end: values.period_end,
    p_ids: expenses.map((e) => e.id),
    p_versions: expenses.map((e) => e.version),
  });
  if (error) throw error;
  return data as string;
}

/**
 * The report and its expenses as saved right now. Refuses if the report itself
 * changed while its expenses were loading.
 */
export async function loadReportForExport(id: string): Promise<{ report: ReportWithRefs; expenses: Expense[] }> {
  const before = await getReport(id);
  if (!before) throw new Error('This report was deleted. No file was created.');
  const expenses = await listReportExpenses(id);
  const after = await getReport(id);
  if (after?.version !== before.version) {
    throw new ConflictError('This report changed while the export was loading. No file was created. Try again.');
  }
  return { report: before, expenses };
}

type Versioned = Pick<Report, 'id' | 'version'>;
const REPORT_CHANGED = 'This report changed since you opened it. Check the latest version and try again.';

export async function updateReport({ id, version }: Versioned, values: ReportFormValues): Promise<Report> {
  const { data, error } = await supabase.from('reports').update(values).eq('id', id).eq('version', version).select('*');
  if (error) throw error;
  if (!data.length) throw new ConflictError(REPORT_CHANGED);
  return data[0] as Report;
}

export async function deleteReport({ id, version }: Versioned): Promise<void> {
  const { data, error } = await supabase.from('reports').delete().eq('id', id).eq('version', version).select('id');
  if (error) throw error;
  if (!data.length) throw new ConflictError(REPORT_CHANGED);
}

export async function submitReport({ id, version }: Versioned): Promise<void> {
  const { error } = await supabase.rpc('submit_report', { p_id: id, p_version: version });
  if (error) throw error;
}

export async function approveReport({ id, version }: Versioned): Promise<void> {
  const { error } = await supabase.rpc('decide_report', { p_id: id, p_approve: true, p_version: version });
  if (error) throw error;
}

export async function rejectReport({ id, version }: Versioned, reason: string): Promise<void> {
  const { error } = await supabase.rpc('decide_report', { p_id: id, p_approve: false, p_reason: reason, p_version: version });
  if (error) throw error;
}

/** Reports the user can still add expenses to. */
export async function listEditableReports(ownerId: string): Promise<Report[]> {
  const { data, error } = await supabase
    .from('reports')
    .select('*')
    .eq('user_id', ownerId)
    .in('status', ['draft', 'rejected'])
    .order('created_at', { ascending: false });
  if (error) throw error;
  return data as Report[];
}
