import { exportBlocker } from '@/auth/permissions';
import type { Expense, ReportWithRefs } from '@/types';
import { buildExceptionCsv, buildReportCsv, safeFileName, type ListNames } from './csv';
import { employeeName } from './format';
import { expenseProblems } from './problems';

export type ExportKind = 'normal' | 'exceptions';

/**
 * Build an export file, or throw with a message for the user. A report with
 * problems never becomes a normal file; its rows go in a marked exception file.
 * Always pass freshly loaded data (see loadReportForExport).
 */
export function prepareExport(
  kind: ExportKind,
  report: ReportWithRefs,
  expenses: ReadonlyArray<Expense>,
  names: ListNames,
): { filename: string; content: string } {
  if (expenses.length === 0) throw new Error('This report has no expenses to export.');
  const name = safeFileName(report.name);

  if (kind === 'exceptions') {
    if (!expenses.some((e) => expenseProblems(e, report).length > 0)) {
      throw new Error('This report has no problems now. Use Export CSV instead.');
    }
    return { filename: `EXCEPTIONS-DO-NOT-IMPORT-${name}.csv`, content: buildExceptionCsv(report, employeeName(report), expenses, names) };
  }

  const blocker = exportBlocker(expenses, report);
  if (blocker) throw new Error(`No file was created. ${blocker}`);
  return { filename: `${name}.csv`, content: buildReportCsv(report, employeeName(report), expenses, names) };
}
