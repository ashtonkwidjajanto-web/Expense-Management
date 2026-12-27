import { Link, useLocation, useParams } from 'react-router-dom';
import { EmptyState, ErrorState } from '@/components/ui/EmptyState';
import { PageHeader } from '@/components/ui/Page';
import { LoadingBlock } from '@/components/ui/Spinner';
import { ExpenseEditor } from '@/features/expenses/ExpenseEditor';
import { useExpenseRecord } from '@/features/expenses/useExpenseRecord';

/** /expenses/new (manual entry) and /expenses/:id (view or edit). */
export function ExpenseEditPage() {
  const { id } = useParams();
  // Set when the expense was opened from a report
  const returnTo = (useLocation().state as { from?: string } | null)?.from ?? '/expenses';
  const { data, error, loading, reload } = useExpenseRecord({ expenseId: id });

  if (loading && !data) return <LoadingBlock />;
  // A failed background refresh must not replace a form someone is typing in.
  if (error && !data) return <ErrorState message={error} onRetry={() => reload()} />;
  if (id && !data?.expense) {
    return <EmptyState title="Expense not found" action={<Link to="/expenses" className="link text-sm">Back to expenses</Link>} />;
  }

  return (
    <>
      <PageHeader
        title={id ? data?.expense?.merchant || 'Expense' : 'New expense'}
        description={id ? undefined : 'Enter an expense without a receipt. You can attach a receipt after saving.'}
        meta={
          <Link to={returnTo} className="link">
            {returnTo === '/expenses' ? 'Expenses' : 'Back to report'}
          </Link>
        }
      />
      <ExpenseEditor key={id ?? 'new'} expense={data?.expense ?? null} receipt={data?.receipt ?? null} reload={reload} returnTo={returnTo} />
    </>
  );
}
