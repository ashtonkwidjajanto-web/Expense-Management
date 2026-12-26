import { useEffect, useState } from 'react';
import { createReport, listEditableReports } from '@/data/reports';
import { assignExpensesToReport } from '@/data/expenses';
import { errorMessage } from '@/lib/errors';
import { formatPeriod } from '@/lib/format';
import type { ReportFormValues } from '@/lib/validation';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { LoadingBlock } from '@/components/ui/Spinner';
import { ReportStatusBadge } from '@/components/ui/StatusBadge';
import { useToast } from '@/components/ui/Toast';
import type { Report } from '@/types';
import { ReportFormDialog, suggestPeriod } from './ReportFormDialog';

interface Props {
  open: boolean;
  ownerId: string;
  expenseIds: string[];
  expenseDates: Array<string | null>;
  onClose: () => void;
  onDone: (reportId: string) => void;
}

export function AddToReportDialog({ open, ownerId, expenseIds, expenseDates, onClose, onDone }: Props) {
  const toast = useToast();
  const [reports, setReports] = useState<Report[] | null>(null);
  const [selected, setSelected] = useState<string>('');
  const [creating, setCreating] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setReports(null);
    setSelected('');
    listEditableReports(ownerId)
      .then((list) => {
        setReports(list);
        if (list.length === 0) setCreating(true);
      })
      .catch(() => setReports([]));
  }, [open, ownerId]);

  async function addTo(reportId: string) {
    await assignExpensesToReport(expenseIds, reportId);
    toast.success(`${expenseIds.length} expense${expenseIds.length === 1 ? '' : 's'} added to report`);
    onDone(reportId);
  }

  async function addToSelected() {
    if (!selected) return;
    setSaving(true);
    try {
      await addTo(selected);
    } catch (err) {
      toast.error(errorMessage(err, 'The expenses could not be added.'));
    } finally {
      setSaving(false);
    }
  }

  async function createAndAdd(values: ReportFormValues) {
    try {
      const report = await createReport(values);
      await addTo(report.id);
      setCreating(false);
    } catch (err) {
      toast.error(errorMessage(err, 'The report could not be created.'));
    }
  }

  if (creating) {
    return (
      <ReportFormDialog
        open={open}
        title="New report"
        submitLabel={`Create and add ${expenseIds.length}`}
        initial={suggestPeriod(expenseDates)}
        onClose={() => {
          setCreating(false);
          if (!reports?.length) onClose();
        }}
        onSave={createAndAdd}
      />
    );
  }

  return (
    <Dialog
      open={open}
      title={`Add ${expenseIds.length} expense${expenseIds.length === 1 ? '' : 's'} to a report`}
      onClose={saving ? () => undefined : onClose}
      footer={
        <>
          <Button onClick={() => setCreating(true)} disabled={saving} className="mr-auto">
            New report
          </Button>
          <Button onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button variant="primary" onClick={addToSelected} loading={saving} disabled={!selected}>
            Add to report
          </Button>
        </>
      }
    >
      {!reports ? (
        <LoadingBlock />
      ) : (
        <fieldset>
          <legend className="mb-2 text-sm text-ink-soft">Draft and rejected reports can take more expenses.</legend>
          <div className="space-y-2">
            {reports.map((r) => (
              <label
                key={r.id}
                className={`flex cursor-pointer items-center gap-3 rounded-md border px-3 py-2.5 text-sm ${
                  selected === r.id ? 'border-ledger bg-ledger-tint' : 'border-line hover:bg-paper'
                }`}
              >
                <input type="radio" name="report" value={r.id} checked={selected === r.id} onChange={() => setSelected(r.id)} className="accent-ledger" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium text-ink">{r.name}</span>
                  <span className="text-xs text-ink-soft">{formatPeriod(r.period_start, r.period_end)}</span>
                </span>
                <ReportStatusBadge status={r.status} />
              </label>
            ))}
          </div>
        </fieldset>
      )}
    </Dialog>
  );
}
