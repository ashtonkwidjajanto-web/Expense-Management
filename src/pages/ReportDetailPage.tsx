import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useCurrentUser } from '@/auth/AuthProvider';
import { canEditReport, canReviewReport, exportBlocker, isAdmin, submissionBlocker } from '@/auth/permissions';
import { listReportExpenses, removeExpenseFromReport } from '@/data/expenses';
import { approveReport, deleteReport, getReport, loadReportForExport, rejectReport, submitReport, updateReport } from '@/data/reports';
import { downloadTextFile } from '@/lib/csv';
import { prepareExport, type ExportKind } from '@/lib/export';
import { errorMessage, isConflict } from '@/lib/errors';
import { employeeName, formatDate, formatDateTime, formatPeriod, personName } from '@/lib/format';
import { isOutsidePeriod } from '@/lib/period';
import { amountsMismatch, formatMoney, totalsByCurrency } from '@/lib/money';
import { useAsync } from '@/lib/useAsync';
import { useVisibleRows } from '@/lib/useVisibleRows';
import { ShowMore } from '@/components/ui/ShowMore';
import { Button, buttonClasses } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/Dialog';
import { EmptyState, ErrorState } from '@/components/ui/EmptyState';
import { Flag, Money, PageHeader, Panel, Section } from '@/components/ui/Page';
import { LoadingBlock } from '@/components/ui/Spinner';
import { ReportStatusBadge, ReviewStatusBadge } from '@/components/ui/StatusBadge';
import { useToast } from '@/components/ui/Toast';
import { useLists } from '@/features/lists/useLists';
import { AddExpensesDialog } from '@/features/reports/AddExpensesDialog';
import { RejectDialog } from '@/features/reports/RejectDialog';
import { ReportFormDialog } from '@/features/reports/ReportFormDialog';

type Dialog = null | 'edit' | 'add' | 'submit' | 'approve' | 'reject' | 'delete';

export function ReportDetailPage() {
  const { id = '' } = useParams();
  const { user, profile } = useCurrentUser();
  const navigate = useNavigate();
  const toast = useToast();
  const lists = useLists();
  const [dialog, setDialog] = useState<Dialog>(null);
  const [busy, setBusy] = useState(false);

  const { data, error, loading, reload } = useAsync(async () => {
    // Report first: if its contents change while they load, this version is already
    // out of date and submitting is refused, rather than covering unseen changes.
    const report = await getReport(id);
    return { report, expenses: report ? await listReportExpenses(id) : [] };
  }, [id], { refreshOnFocus: true });

  const table = useVisibleRows(data?.expenses ?? []);

  if (loading && !data) return <LoadingBlock />;
  if (error) return <ErrorState message={error} onRetry={() => reload()} />;
  if (!data?.report) {
    return <EmptyState title="Report not found" action={<Link to="/reports" className="link text-sm">Back to reports</Link>} />;
  }

  const { report, expenses } = data;
  const editable = canEditReport(report, user.id);
  const reviewable = canReviewReport(report, profile);
  const blocker = submissionBlocker(expenses, report);
  const totals = totalsByCurrency(expenses);
  const employee = employeeName(report);

  async function run(action: () => Promise<unknown>, success: string, after?: () => void) {
    setBusy(true);
    try {
      await action();
      toast.success(success);
      setDialog(null);
      if (after) after();
      else await reload({ silent: true });
    } catch (err) {
      toast.error(errorMessage(err));
      if (isConflict(err)) {
        setDialog(null);
        await reload({ silent: true });
      }
    } finally {
      setBusy(false);
    }
  }

  /** Export what is saved now, not what this tab loaded earlier. */
  async function download(kind: ExportKind) {
    setBusy(true);
    try {
      if (!lists.ready) throw new Error('Category and factory names haven’t loaded, so no file was created. Refresh the page and try again.');
      const current = await loadReportForExport(id);
      const file = prepareExport(kind, current.report, current.expenses, lists);
      downloadTextFile(file.filename, file.content);
      toast.success(kind === 'normal' ? 'Report exported' : 'Exception file downloaded');
    } catch (err) {
      toast.error(errorMessage(err, 'The export failed. No file was created. Try again.'));
    } finally {
      await reload({ silent: true });
      setBusy(false);
    }
  }

  return (
    <>
      <PageHeader
        title={report.name}
        meta={
          <>
            <Link to={isAdmin(profile) && report.user_id !== user.id ? '/admin' : '/reports'} className="link">
              {isAdmin(profile) && report.user_id !== user.id ? 'Admin' : 'Reports'}
            </Link>
            <ReportStatusBadge status={report.status} />
            <span>{employee}</span>
            <span>{formatPeriod(report.period_start, report.period_end)}</span>
          </>
        }
        actions={
          <>
            <Button onClick={() => download('normal')} disabled={expenses.length === 0 || busy}>
              Export CSV
            </Button>
            {exportBlocker(expenses, report) && expenses.length > 0 && (
              <Button onClick={() => download('exceptions')} disabled={busy}>
                Download exceptions
              </Button>
            )}
            <a href={`/reports/${report.id}/print`} target="_blank" rel="noopener" className={buttonClasses('secondary')}>
              Print or save PDF
            </a>
            {editable && (
              <Button variant="primary" onClick={() => setDialog('submit')} disabled={!!blocker} title={blocker ?? undefined}>
                {report.status === 'rejected' ? 'Resubmit' : 'Submit for approval'}
              </Button>
            )}
            {reviewable && (
              <>
                <Button variant="danger" onClick={() => setDialog('reject')}>
                  Reject
                </Button>
                <Button variant="primary" onClick={() => setDialog('approve')}>
                  Approve
                </Button>
              </>
            )}
          </>
        }
      />

      {/* Status messages */}
      {report.status === 'rejected' && report.feedback && (
        <div className="mb-6 rounded-lg border border-danger/30 bg-danger-tint px-4 py-3 text-sm" role="status">
          <p className="font-medium text-danger">
            Rejected by {personName(report.reviewer)} on {formatDateTime(report.decided_at)}
          </p>
          <p className="mt-1 whitespace-pre-line text-ink">{report.feedback}</p>
          {editable && <p className="mt-2 text-ink-soft">Make the changes, then resubmit the report.</p>}
        </div>
      )}
      {report.status === 'submitted' && report.feedback && (
        <div className="mb-6 rounded-lg border border-line bg-white px-4 py-3 text-sm">
          <p className="font-medium text-ink-soft">Previously rejected by {personName(report.reviewer)}</p>
          <p className="mt-1 whitespace-pre-line text-ink">{report.feedback}</p>
        </div>
      )}
      {report.status === 'approved' && (
        <div className="mb-6 rounded-lg border border-ledger/30 bg-ledger-tint px-4 py-3 text-sm text-ledger-dark" role="status">
          Approved by {personName(report.reviewer)} on {formatDateTime(report.decided_at)}
        </div>
      )}
      {report.status === 'submitted' && !reviewable && (
        <div className="mb-6 rounded-lg border border-line bg-white px-4 py-3 text-sm text-ink-soft">
          Waiting for an administrator to review. The report can’t be changed while it’s submitted.
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <Section
          title={`Expenses (${expenses.length})`}
          action={
            editable && (
              <Button size="sm" onClick={() => setDialog('add')}>
                Add expenses
              </Button>
            )
          }
        >
          {expenses.length === 0 ? (
            <EmptyState
              title="No expenses in this report"
              description={editable ? 'Add reviewed expenses to this report before submitting it.' : undefined}
              action={editable && <Button size="sm" variant="primary" onClick={() => setDialog('add')}>Add expenses</Button>}
            />
          ) : (
            <Panel className="overflow-x-auto">
              <table className="data-table min-w-[40rem]">
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Merchant</th>
                    <th>Category and factory</th>
                    <th>Purpose</th>
                    <th className="text-right">Amount</th>
                    {editable && <th>Review</th>}
                    {editable && <th className="w-px"><span className="sr-only">Actions</span></th>}
                  </tr>
                </thead>
                <tbody>
                  {table.visible.map((e) => (
                    <tr key={e.id}>
                      <td className="whitespace-nowrap text-ink-soft">
                        {formatDate(e.transaction_date)}
                        {isOutsidePeriod(e.transaction_date, report) && <Flag>Outside period</Flag>}
                      </td>
                      <td className="max-w-[12rem]">
                        <Link to={`/expenses/${e.id}`} state={{ from: `/reports/${report.id}` }} className="block truncate font-medium text-ink hover:underline">
                          {e.merchant || 'Untitled'}
                        </Link>
                      </td>
                      <td className="whitespace-nowrap">
                        {lists.categoryName(e.category) || '—'}
                        {e.factory ? <span className="block text-xs text-ink-soft">{lists.factoryName(e.factory)}</span> : <Flag>No factory</Flag>}
                      </td>
                      <td className="max-w-[14rem] text-ink-soft">
                        <span className="block truncate">{e.business_purpose || e.notes || '—'}</span>
                        {e.mismatch_reason && <span className="block text-xs text-warn">Difference: {e.mismatch_reason}</span>}
                      </td>
                      <td className="text-right">
                        <Money amount={e.total} currency={e.currency} />
                        {amountsMismatch(e) && <Flag>Doesn’t add up</Flag>}
                      </td>
                      {editable && (
                        <td>
                          <ReviewStatusBadge reviewed={e.reviewed} />
                        </td>
                      )}
                      {editable && (
                        <td>
                          <Button
                            size="sm"
                            variant="ghost"
                            aria-label={`Remove ${e.merchant ?? 'expense'} from report`}
                            onClick={() =>
                              run(() => removeExpenseFromReport(e), 'Expense removed from report')
                            }
                            disabled={busy}
                          >
                            Remove
                          </Button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </Panel>
          )}
          <ShowMore shown={table.visible.length} hidden={table.hidden} onClick={table.showMore} />
          {blocker && expenses.length > 0 && (
            <p className="mt-3 text-sm text-warn">
              {blocker}
              {expenses.some((e) => !e.reviewed) && ' Open each expense marked “Needs review” to confirm it.'}
            </p>
          )}
        </Section>

        <aside className="space-y-4">
          <Panel className="p-4">
            <h2 className="text-sm font-semibold text-ink-soft">Total</h2>
            {totals.length === 0 ? (
              <p className="mt-2 text-sm text-ink-faint">No amounts yet</p>
            ) : (
              <ul className="mt-2 space-y-1">
                {totals.map((t) => (
                  <li key={t.currency} className="flex items-baseline justify-between gap-2">
                    <span className="text-xs text-ink-faint">
                      {t.count} expense{t.count === 1 ? '' : 's'}
                    </span>
                    <Money amount={t.total} currency={t.currency} className="text-xl font-semibold" />
                  </li>
                ))}
              </ul>
            )}
            {totals.length > 1 && <p className="mt-2 text-xs text-ink-faint">Totals are shown per currency and not converted.</p>}
          </Panel>

          <Panel className="p-4 text-sm">
            <dl className="space-y-2">
              {report.description && (
                <div>
                  <dt className="text-ink-faint">Description</dt>
                  <dd className="whitespace-pre-line text-ink">{report.description}</dd>
                </div>
              )}
              <div className="flex justify-between gap-2">
                <dt className="text-ink-faint">Created</dt>
                <dd>{formatDateTime(report.created_at)}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-ink-faint">Submitted</dt>
                <dd>{formatDateTime(report.submitted_at)}</dd>
              </div>
              {report.decided_at && (
                <div className="flex justify-between gap-2">
                  <dt className="text-ink-faint">Reviewed</dt>
                  <dd>{formatDateTime(report.decided_at)}</dd>
                </div>
              )}
            </dl>
            {editable && (
              <div className="mt-4 flex gap-2 border-t border-line pt-3">
                <Button size="sm" onClick={() => setDialog('edit')}>
                  Edit details
                </Button>
                <Button size="sm" variant="ghost" className="text-danger" onClick={() => setDialog('delete')}>
                  Delete report
                </Button>
              </div>
            )}
          </Panel>
        </aside>
      </div>

      {/* Dialogs */}
      <ReportFormDialog
        open={dialog === 'edit'}
        title="Edit report"
        submitLabel="Save changes"
        initial={{
          name: report.name,
          description: report.description,
          period_start: report.period_start ?? '',
          period_end: report.period_end ?? '',
        }}
        onClose={() => setDialog(null)}
        onSave={(values) => run(() => updateReport(report, values), 'Report updated')}
      />
      <AddExpensesDialog
        open={dialog === 'add'}
        ownerId={user.id}
        report={report}
        onClose={() => setDialog(null)}
        onAdded={() => {
          setDialog(null);
          void reload({ silent: true });
        }}
      />
      <ConfirmDialog
        open={dialog === 'submit'}
        title="Submit this report?"
        message="Once submitted, the report and its expenses can’t be changed unless an administrator rejects it."
        confirmLabel="Submit report"
        loading={busy}
        onConfirm={() => run(() => submitReport(report), 'Report submitted')}
        onCancel={() => setDialog(null)}
      />
      <ConfirmDialog
        open={dialog === 'approve'}
        title="Approve this report?"
        message={`You’re approving ${totals.map((t) => formatMoney(t.total, t.currency) + ' ' + t.currency).join(' and ')} across ${expenses.length} expense${expenses.length === 1 ? '' : 's'} for ${employee}. The report will be locked.`}
        confirmLabel="Approve report"
        loading={busy}
        onConfirm={() => run(() => approveReport(report), 'Report approved')}
        onCancel={() => setDialog(null)}
      />
      <RejectDialog
        open={dialog === 'reject'}
        onClose={() => setDialog(null)}
        onReject={(reason) => run(() => rejectReport(report, reason), 'Report rejected')}
      />
      <ConfirmDialog
        open={dialog === 'delete'}
        title="Delete this report?"
        message="The report will be deleted. Its expenses are kept and become unassigned."
        confirmLabel="Delete report"
        destructive
        loading={busy}
        onConfirm={() => run(() => deleteReport(report), 'Report deleted', () => navigate('/reports'))}
        onCancel={() => setDialog(null)}
      />
    </>
  );
}
