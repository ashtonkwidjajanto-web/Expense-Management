// UI-level permission checks. These only decide what the interface shows;
// the database (RLS, grants, triggers) is the real enforcement.
import { amountsMismatch } from '@/lib/money';
import { isOutsidePeriod } from '@/lib/period';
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
export function submissionBlocker(
  expenses: ReadonlyArray<Pick<Expense, 'reviewed' | 'transaction_date' | 'subtotal' | 'tax' | 'tip' | 'discount' | 'total' | 'mismatch_reason'>>,
  period: Pick<Report, 'period_start' | 'period_end'>,
): string | null {
  if (expenses.length === 0) return 'Add at least one expense before submitting.';
  const unreviewed = expenses.filter((e) => e.reviewed === false).length;
  if (unreviewed > 0) {
    return `${unreviewed} expense${unreviewed === 1 ? '' : 's'} still need${unreviewed === 1 ? 's' : ''} review.`;
  }
  const outside = expenses.filter((e) => isOutsidePeriod(e.transaction_date, period)).length;
  if (outside > 0) {
    return `${outside} expense${outside === 1 ? ' is' : 's are'} dated outside the reporting period. Remove ${outside === 1 ? 'it' : 'them'} or change the period.`;
  }
  const unexplained = expenses.filter((e) => amountsMismatch(e) && !e.mismatch_reason).length;
  if (unexplained > 0) {
    return `${unexplained} expense${unexplained === 1 ? ' has' : 's have'} amounts that don’t add up. Correct them or explain the difference.`;
  }
  return null;
}
