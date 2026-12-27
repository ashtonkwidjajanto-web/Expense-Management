import { Link, useParams } from 'react-router-dom';
import { formatDateTime } from '@/lib/format';
import { EmptyState, ErrorState } from '@/components/ui/EmptyState';
import { PageHeader } from '@/components/ui/Page';
import { LoadingBlock } from '@/components/ui/Spinner';
import { ExpenseEditor } from '@/features/expenses/ExpenseEditor';
import { useExpenseRecord } from '@/features/expenses/useExpenseRecord';

export function ReceiptReviewPage() {
  const { id = '' } = useParams();
  const { data, error, loading, reload } = useExpenseRecord({ receiptId: id });

  if (loading && !data) return <LoadingBlock />;
  // A failed background refresh must not replace a form someone is typing in.
  if (error && !data) return <ErrorState message={error} onRetry={() => reload()} />;
  // The receipt may have been removed while its expense is still being edited
  if (!data?.receipt && !data?.expense) {
    return <EmptyState title="Receipt not found" description="It may have been deleted or replaced. If it had an expense, that’s still on the Expenses page." action={<Link to="/receipts" className="link text-sm">Back to receipts</Link>} />;
  }

  return (
    <>
      <PageHeader
        title="Review receipt"
        meta={
          <>
            <Link to="/receipts" className="link">
              Receipts
            </Link>
            {data.receipt && <span>Uploaded {formatDateTime(data.receipt.created_at)}</span>}
          </>
        }
      />
      <ExpenseEditor key={id} expense={data.expense} receipt={data.receipt} reload={reload} returnTo="/receipts" />
    </>
  );
}
