import { useCallback } from 'react';
import { Link } from 'react-router-dom';
import { useCurrentUser } from '@/auth/AuthProvider';
import { RECEIPT_READING } from '@/config/app';
import { listExpenses } from '@/data/expenses';
import { listReceipts } from '@/data/receipts';
import { listReports, listReportTotals } from '@/data/reports';
import { formatDate } from '@/lib/format';
import { totalsByCurrency } from '@/lib/money';
import { useAsync } from '@/lib/useAsync';
import { ErrorState } from '@/components/ui/EmptyState';
import { Money, PageHeader, Panel, Section } from '@/components/ui/Page';
import { LoadingBlock } from '@/components/ui/Spinner';
import { ExtractionStatusBadge, NeedsDetailsBadge, ReportStatusBadge } from '@/components/ui/StatusBadge';
import { useLists } from '@/features/lists/useLists';
import { UploadDropzone } from '@/features/receipts/UploadDropzone';
import { CurrencyTotals } from '@/features/reports/ReportsTable';

export function DashboardPage() {
  const { user, profile } = useCurrentUser();
  const lists = useLists();
  // Loaded separately, so one failure leaves the other sections working.
  const expenses = useAsync(() => listExpenses({ ownerId: user.id }), [user.id], { refreshOnFocus: true });
  const receipts = useAsync(() => listReceipts(user.id), [user.id], { refreshOnFocus: true });
  const reports = useAsync(async () => (await listReports({ ownerId: user.id })).slice(0, 5), [user.id], { refreshOnFocus: true });
  const reportIds = reports.data?.map((r) => r.id).join(',') ?? '';
  const totals = useAsync(async () => listReportTotals(reportIds ? reportIds.split(',') : []), [reportIds], { refreshOnFocus: true });

  const { reload: reloadExpenses } = expenses;
  const { reload: reloadReceipts } = receipts;
  const refresh = useCallback(() => {
    void reloadExpenses({ silent: true });
    void reloadReceipts({ silent: true });
  }, [reloadExpenses, reloadReceipts]);

  // After a failure, show the error rather than possibly outdated rows.
  const loadedExpenses = expenses.error ? undefined : expenses.data;
  const loadedReceipts = receipts.error ? undefined : receipts.data;
  const loadedReports = reports.error ? undefined : reports.data;

  const needsReview = loadedExpenses?.filter((e) => !e.reviewed) ?? [];
  // Receipts that haven't produced an expense yet (still reading or failed)
  const unreadReceipts = loadedReceipts?.filter((r) => !r.expense) ?? [];
  const unassigned = loadedExpenses?.filter((e) => !e.report_id && e.reviewed) ?? [];
  const toReview = needsReview.length + unreadReceipts.length;
  const unassignedTotals = totalsByCurrency(unassigned);
  const firstName = profile.full_name.split(' ')[0];

  return (
    <>
      <PageHeader title={firstName ? `Hi, ${firstName}` : 'Dashboard'} description="Upload receipts, confirm the details, and submit reports." />

      <UploadDropzone ownerId={user.id} onChange={refresh} compact />

      <div className="mt-8 grid gap-8 lg:grid-cols-2">
          <Section
            // A count is only shown when both sources loaded, since it would be too low otherwise
            title={loadedExpenses && loadedReceipts ? `To review (${toReview})` : 'To review'}
            action={<Link to="/receipts" className="link text-sm">All receipts</Link>}
          >
            <SectionStatus what="Receipts" load={receipts} />
            <SectionStatus what="Expenses" load={expenses} />
            {toReview === 0 ? (
              loadedExpenses && loadedReceipts && <Panel className="px-4 py-6 text-center text-sm text-ink-soft">Nothing to review.</Panel>
            ) : (
              <Panel>
                <ul className="divide-y divide-line/70">
                  {unreadReceipts.slice(0, 5).map((r) => (
                    <li key={r.id}>
                      <Link to={`/receipts/${r.id}`} className="flex items-center gap-3 px-4 py-3 text-sm hover:bg-paper/60">
                        <span className="min-w-0 flex-1 truncate font-medium">{r.file_name}</span>
                        {RECEIPT_READING ? <ExtractionStatusBadge status={r.extraction_status} /> : <NeedsDetailsBadge />}
                      </Link>
                    </li>
                  ))}
                  {needsReview.slice(0, 8).map((e) => (
                    <li key={e.id}>
                      <Link to={e.receipt_id ? `/receipts/${e.receipt_id}` : `/expenses/${e.id}`} className="flex items-center gap-3 px-4 py-3 text-sm hover:bg-paper/60">
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-medium">{e.merchant || 'Untitled expense'}</span>
                          <span className="text-xs text-ink-soft">{formatDate(e.transaction_date)}</span>
                        </span>
                        <Money amount={e.total} currency={e.currency} />
                      </Link>
                    </li>
                  ))}
                </ul>
              </Panel>
            )}
          </Section>

          <Section
            title={loadedExpenses ? `Not in a report (${unassigned.length})` : 'Not in a report'}
            action={<Link to="/expenses?assignment=unassigned" className="link text-sm">All expenses</Link>}
          >
            <SectionStatus what="Expenses" load={expenses} />
            {unassigned.length === 0 ? (
              loadedExpenses && <Panel className="px-4 py-6 text-center text-sm text-ink-soft">Every reviewed expense is in a report.</Panel>
            ) : (
              <Panel>
                <ul className="divide-y divide-line/70">
                  {unassigned.slice(0, 6).map((e) => (
                    <li key={e.id}>
                      <Link to={`/expenses/${e.id}`} className="flex items-center gap-3 px-4 py-3 text-sm hover:bg-paper/60">
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-medium">{e.merchant}</span>
                          <span className="text-xs text-ink-soft">{formatDate(e.transaction_date)}, {lists.categoryName(e.category)}</span>
                        </span>
                        <Money amount={e.total} currency={e.currency} />
                      </Link>
                    </li>
                  ))}
                </ul>
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line px-4 py-3 text-sm">
                  <span className="text-ink-soft">
                    {unassignedTotals.map((t, i) => (
                      <span key={t.currency}>
                        {i > 0 && ', '}
                        <Money amount={t.total} currency={t.currency} />
                      </span>
                    ))}
                  </span>
                  <Link to="/expenses?assignment=unassigned" className="link">Add to a report</Link>
                </div>
              </Panel>
            )}
          </Section>

          <Section title="Recent reports" action={<Link to="/reports" className="link text-sm">All reports</Link>} className="lg:col-span-2">
            <SectionStatus what="Reports" load={reports} />
            {/* Only its own retry: the reports themselves are fine */}
            {!!loadedReports?.length && totals.error && <SectionStatus what="Report totals" load={totals} />}
            {!loadedReports ? null : loadedReports.length === 0 ? (
              <Panel className="px-4 py-6 text-center text-sm text-ink-soft">No reports yet.</Panel>
            ) : (
              <Panel>
                <ul className="divide-y divide-line/70">
                  {loadedReports.map((r) => (
                    <li key={r.id}>
                      <Link to={`/reports/${r.id}`} className="flex items-center gap-3 px-4 py-3 text-sm hover:bg-paper/60">
                        <span className="min-w-0 flex-1 truncate font-medium">{r.name}</span>
                        <ReportStatusBadge status={r.status} />
                        <span className="w-32 text-right">
                          {totals.error ? (
                            <span className="text-ink-faint">Total unavailable</span>
                          ) : totals.data ? (
                            <CurrencyTotals totals={totals.data[r.id]} empty="No expenses" />
                          ) : (
                            <span className="text-ink-faint">Loading…</span>
                          )}
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </Panel>
            )}
          </Section>
      </div>
    </>
  );
}

/** Loading or failure message for one source, with its own retry. Nothing once loaded. */
function SectionStatus({
  what, load,
}: { what: string; load: { data: unknown; error: string | null; loading: boolean; reload: () => Promise<void> } }) {
  if (load.error) {
    const detail = load.error.replace('Could not load data.', '').trim();
    return (
      <div className="mb-3">
        <ErrorState message={`${what} couldn’t be loaded. ${detail}`.trim()} onRetry={() => void load.reload()} />
      </div>
    );
  }
  return load.loading && load.data === undefined ? <LoadingBlock /> : null;
}
