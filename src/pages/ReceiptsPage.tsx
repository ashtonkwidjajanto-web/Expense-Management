import { useCallback, useState } from 'react';
import { Link } from 'react-router-dom';
import { useCurrentUser } from '@/auth/AuthProvider';
import { RECEIPT_READING } from '@/config/app';
import { deleteExpense } from '@/data/expenses';
import { deleteReceipt, listReceipts, type ReceiptWithExpense } from '@/data/receipts';
import { errorMessage } from '@/lib/errors';
import { formatDate, formatFileSize } from '@/lib/format';
import { useAsync } from '@/lib/useAsync';
import { Button, buttonClasses } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/Dialog';
import { EmptyState, ErrorState } from '@/components/ui/EmptyState';
import { Money, PageHeader, Panel, Section } from '@/components/ui/Page';
import { LoadingBlock } from '@/components/ui/Spinner';
import { ExtractionStatusBadge, NeedsDetailsBadge, ReviewStatusBadge } from '@/components/ui/StatusBadge';
import { useToast } from '@/components/ui/Toast';
import { UploadDropzone } from '@/features/receipts/UploadDropzone';

export function ReceiptsPage() {
  const { user } = useCurrentUser();
  const toast = useToast();
  const { data, error, loading, reload } = useAsync(() => listReceipts(user.id), [user.id], { refreshOnFocus: true });
  const [toDelete, setToDelete] = useState<ReceiptWithExpense | null>(null);
  const [deleting, setDeleting] = useState(false);
  const refresh = useCallback(() => void reload({ silent: true }), [reload]);

  async function confirmDelete() {
    if (!toDelete) return;
    setDeleting(true);
    try {
      if (toDelete.expense) await deleteExpense({ ...toDelete.expense, receipt_id: toDelete.id });
      else await deleteReceipt(toDelete);
      toast.success('Receipt deleted');
      setToDelete(null);
      refresh();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setDeleting(false);
    }
  }

  return (
    <>
      <PageHeader title="Receipts" description="Upload receipts, then confirm the details of each one." />
      <UploadDropzone ownerId={user.id} onChange={refresh} />

      <Section title="Uploaded receipts" className="mt-8">
        {loading && !data ? (
          <LoadingBlock />
        ) : error ? (
          <ErrorState message={error} onRetry={() => reload()} />
        ) : !data?.length ? (
          <EmptyState title="No receipts yet" description="Uploaded receipts appear here with their details." />
        ) : (
          <Panel className="overflow-x-auto">
            <table className="data-table min-w-[44rem]">
              <thead>
                <tr>
                  <th>File</th>
                  <th>Uploaded</th>
                  {RECEIPT_READING && <th>Reading</th>}
                  <th>Merchant</th>
                  <th className="text-right">Total</th>
                  <th>Review</th>
                  <th className="w-px"><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {data.map((r) => {
                  const inReport = !!r.expense?.report_id;
                  return (
                    <tr key={r.id}>
                      <td className="max-w-[14rem]">
                        <Link to={`/receipts/${r.id}`} className="link block truncate">
                          {r.file_name}
                        </Link>
                        <span className="text-xs text-ink-faint">{formatFileSize(r.size_bytes)}</span>
                      </td>
                      <td className="whitespace-nowrap text-ink-soft">{formatDate(r.created_at)}</td>
                      {RECEIPT_READING && (
                        <td>
                          <ExtractionStatusBadge status={r.extraction_status} />
                        </td>
                      )}
                      <td className="max-w-[12rem] truncate">{r.expense?.merchant ?? <span className="text-ink-faint">—</span>}</td>
                      <td className="text-right">
                        <Money amount={r.expense?.total ?? null} currency={r.expense?.currency ?? null} />
                      </td>
                      <td>{r.expense ? <ReviewStatusBadge reviewed={r.expense.reviewed} /> : <NeedsDetailsBadge />}</td>
                      <td>
                        <div className="flex justify-end gap-1">
                          <Link
                            to={`/receipts/${r.id}`}
                            className={buttonClasses(r.expense?.reviewed ? 'ghost' : 'secondary', 'sm')}
                          >
                            {r.expense?.reviewed ? 'View' : r.expense ? 'Review' : 'Enter details'}
                          </Link>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => setToDelete(r)}
                            disabled={inReport}
                            title={inReport ? 'Remove it from its report first' : undefined}
                            aria-label={`Delete ${r.file_name}`}
                          >
                            Delete
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </Panel>
        )}
      </Section>

      <ConfirmDialog
        open={!!toDelete}
        title="Delete this receipt?"
        message={
          toDelete?.expense
            ? 'The receipt file and the expense created from it will be permanently deleted.'
            : 'The receipt file will be permanently deleted.'
        }
        confirmLabel="Delete"
        destructive
        loading={deleting}
        onConfirm={confirmDelete}
        onCancel={() => setToDelete(null)}
      />
    </>
  );
}
