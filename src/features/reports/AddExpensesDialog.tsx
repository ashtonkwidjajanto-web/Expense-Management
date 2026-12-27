import { useEffect, useState } from 'react';
import { addExpensesToReport, listExpenses } from '@/data/expenses';
import { errorMessage } from '@/lib/errors';
import { formatDate } from '@/lib/format';
import { isOutsidePeriod } from '@/lib/period';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { EmptyState } from '@/components/ui/EmptyState';
import { Flag, Money } from '@/components/ui/Page';
import { LoadingBlock } from '@/components/ui/Spinner';
import { ReviewStatusBadge } from '@/components/ui/StatusBadge';
import { useToast } from '@/components/ui/Toast';
import { useLists } from '@/features/lists/useLists';
import type { ExpenseWithRefs, Report } from '@/types';

export function AddExpensesDialog({
  open, ownerId, report, onClose, onAdded,
}: { open: boolean; ownerId: string; report: Pick<Report, 'id' | 'period_start' | 'period_end'>; onClose: () => void; onAdded: () => void }) {
  const toast = useToast();
  const lists = useLists();
  const [expenses, setExpenses] = useState<ExpenseWithRefs[] | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setExpenses(null);
    setSelected(new Set());
    listExpenses({ ownerId })
      .then((list) => setExpenses(list.filter((e) => !e.report_id)))
      .catch(() => setExpenses([]));
  }, [open, ownerId]);

  async function add() {
    setSaving(true);
    try {
      await addExpensesToReport((expenses ?? []).filter((e) => selected.has(e.id)), report.id);
      toast.success(`${selected.size} expense${selected.size === 1 ? '' : 's'} added`);
      onAdded();
    } catch (err) {
      toast.error(errorMessage(err, 'The expenses could not be added.'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog
      open={open}
      wide
      title="Add expenses"
      onClose={saving ? () => undefined : onClose}
      footer={
        <>
          <Button onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button variant="primary" onClick={add} loading={saving} disabled={selected.size === 0}>
            Add {selected.size || ''} expense{selected.size === 1 ? '' : 's'}
          </Button>
        </>
      }
    >
      {!expenses ? (
        <LoadingBlock />
      ) : expenses.length === 0 ? (
        <EmptyState title="No unassigned expenses" description="All of your expenses are already in a report." />
      ) : (
        <ul className="divide-y divide-line/70">
          {expenses.map((e) => (
            <li key={e.id}>
              <label className="flex cursor-pointer items-center gap-3 py-2.5 text-sm">
                <input
                  type="checkbox"
                  className="accent-ledger"
                  checked={selected.has(e.id)}
                  onChange={() =>
                    setSelected((s) => {
                      const next = new Set(s);
                      if (next.has(e.id)) next.delete(e.id);
                      else next.add(e.id);
                      return next;
                    })
                  }
                />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium text-ink">{e.merchant || 'Untitled'}</span>
                  <span className="text-xs text-ink-soft">
                    {formatDate(e.transaction_date)}, {lists.categoryName(e.category) || 'no category'}
                    {isOutsidePeriod(e.transaction_date, report) && <Flag>Outside period</Flag>}
                  </span>
                </span>
                {e.reviewed === false && <ReviewStatusBadge reviewed={e.reviewed} />}
                <Money amount={e.total} currency={e.currency} className="font-medium" />
              </label>
            </li>
          ))}
        </ul>
      )}
    </Dialog>
  );
}
