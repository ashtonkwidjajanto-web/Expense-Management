import { Link, useParams } from 'react-router-dom';
import { getExpenseByReceipt } from '@/data/expenses';
import { getReceipt } from '@/data/receipts';
import { useAsync } from '@/lib/useAsync';
import { formatDateTime } from '@/lib/format';
import { EmptyState, ErrorState } from '@/components/ui/EmptyState';
import { PageHeader } from '@/components/ui/Page';
import { LoadingBlock } from '@/components/ui/Spinner';
import { ExpenseEditor } from '@/features/expenses/ExpenseEditor';

export function ReceiptReviewPage() {
  const { id = '' } = useParams();
  const { data, error, loading, reload } = useAsync(async () => {
    const [receipt, expense] = await Promise.all([getReceipt(id), getExpenseByReceipt(id)]);
    return { receipt, expense };
  }, [id]);

  if (loading && !data) return <LoadingBlock />;
  // A failed background refresh must not replace a form someone is typing in.
  if (error && !data) return <ErrorState message={error} onRetry={() => reload()} />;
  if (!data?.receipt) {
    return <EmptyState title="Receipt not found" action={<Link to="/receipts" className="link text-sm">Back to receipts</Link>} />;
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
            <span>Uploaded {formatDateTime(data.receipt.created_at)}</span>
          </>
        }
      />
      <ExpenseEditor key={id} expense={data.expense} receipt={data.receipt} reload={reload} returnTo="/receipts" />
    </>
  );
}
