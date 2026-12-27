// UI-level permission checks. These only decide what the interface shows;
// the database (RLS, grants, triggers) is the real enforcement.
import { isOutsidePeriod } from '@/lib/period';
import { isUnexplained, type CheckedExpense, type Period } from '@/lib/problems';
import type { Expense, Profile, Report, ReportStatus } from '@/types';

export const LOCKED_STATUSES: ReadonlyArray<ReportStatus> = ['submitted', 'approved'];

export function isAdmin(profile: Pick<Profile, 'role'> | null | undefined): boolean {
  return profile?.role === 'admin';
}

export function isReportLocked(status: ReportStatus | null | undefined): boolean {
  return !!status && LOCKED_STATUSES.includes(status);
}

export function canEditReport(
  report: Pick<Report, 'user_id' | 'status'>,
  userId: string | null | undefined,
): boolean {
  return !!userId && report.user_id === userId && !isReportLocked(report.status);
}

export function canSubmitReport(
  report: Pick<Report, 'user_id' | 'status'>,
  userId: string | null | undefined,
): boolean {
  return canEditReport(report, userId);
}

export function canReviewReport(
  report: Pick<Report, 'status'>,
  profile: Pick<Profile, 'role'> | null | undefined,
): boolean {
  return isAdmin(profile) && report.status === 'submitted';
}

export function canEditExpense(
  expense: Pick<Expense, 'user_id'>,
  reportStatus: ReportStatus | null | undefined,
  userId: string | null | undefined,
): boolean {
  return !!userId && expense.user_id === userId && !isReportLocked(reportStatus);
}

/** Why a report can't be submitted yet, or null if it can. */
export function submissionBlocker(expenses: ReadonlyArray<CheckedExpense>, period: Period): string | null {
  const blocker = exportBlocker(expenses, period);
  if (blocker) return blocker;
  const missing = expenses.filter((e) => !e.factory).length;
  return missing > 0 ? `${missing} expense${missing === 1 ? ' has' : 's have'} no factory. Open ${missing === 1 ? 'it' : 'them'} and choose one.` : null;
}

/**
 * Why a report can't be exported normally, or null if it can. A missing factory
 * doesn't count: approved reports from before factories existed are locked, so it
 * could never be fixed. Those rows are exported as "Unassigned".
 */
export function exportBlocker(expenses: ReadonlyArray<CheckedExpense>, period: Period): string | null {
  if (expenses.length === 0) return 'Add at least one expense before submitting.';
  const count = (test: (e: CheckedExpense) => boolean) => expenses.filter(test).length;

  const unreviewed = count((e) => !e.reviewed);
  if (unreviewed > 0) {
    return `${unreviewed} expense${unreviewed === 1 ? '' : 's'} still need${unreviewed === 1 ? 's' : ''} review.`;
  }
  const undated = count((e) => !e.transaction_date);
  if (undated > 0) return `${undated} expense${undated === 1 ? ' has' : 's have'} no date.`;

  const outside = count((e) => isOutsidePeriod(e.transaction_date, period));
  if (outside > 0) {
    return `${outside} expense${outside === 1 ? ' is' : 's are'} dated outside the reporting period. Remove ${outside === 1 ? 'it' : 'them'} or change the period.`;
  }
  const unexplained = count(isUnexplained);
  if (unexplained > 0) {
    return `${unexplained} expense${unexplained === 1 ? ' has' : 's have'} amounts that don’t add up. Correct them or explain the difference.`;
  }
  return null;
}
