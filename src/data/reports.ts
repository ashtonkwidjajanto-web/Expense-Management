import { ConflictError } from '@/lib/errors';
import { supabase } from '@/lib/supabase';
import type { CurrencyTotal, Report, ReportStatus, ReportWithRefs } from '@/types';
import type { ReportFormValues } from '@/lib/validation';

const REPORT_SELECT =
  '*, owner:profiles!reports_user_id_fkey(full_name, email), reviewer:profiles!reports_decided_by_fkey(full_name, email)';

export async function listReports(
  opts: { ownerId?: string; statuses?: ReportStatus[] } = {},
): Promise<ReportWithRefs[]> {
  let query = supabase.from('reports').select(REPORT_SELECT).order('created_at', { ascending: false });
  if (opts.ownerId) query = query.eq('user_id', opts.ownerId);
  if (opts.statuses?.length) query = query.in('status', opts.statuses);
  const { data, error } = await query;
  if (error) throw error;
  return data as ReportWithRefs[];
}

export async function getReport(id: string): Promise<ReportWithRefs | null> {
  const { data, error } = await supabase.from('reports').select(REPORT_SELECT).eq('id', id).maybeSingle();
  if (error) throw error;
  return data as ReportWithRefs | null;
}

/** Totals per report and currency, calculated by the report_totals view. */
export async function listReportTotals(reportIds: string[]): Promise<Record<string, CurrencyTotal[]>> {
  const result: Record<string, CurrencyTotal[]> = {};
  if (reportIds.length === 0) return result;
  const { data, error } = await supabase
    .from('report_totals')
    .select('report_id, currency, total, expense_count')
    .in('report_id', reportIds);
  if (error) throw error;
  for (const row of data ?? []) {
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
