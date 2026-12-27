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
import { UploadDropzone } from '@/features/receipts/UploadDropzone';
import { CurrencyTotals } from '@/features/reports/ReportsTable';

export function DashboardPage() {
  const { user, profile } = useCurrentUser();
  const { data, error, loading, reload } = useAsync(async () => {
    const [expenses, receipts, reports] = await Promise.all([
      listExpenses({ ownerId: user.id }),
      listReceipts(user.id),
      listReports({ ownerId: user.id }),
    ]);
    const recentReports = reports.slice(0, 5);
    const totals = await listReportTotals(recentReports.map((r) => r.id));
    return { expenses, receipts, recentReports, totals };
  }, [user.id], { refreshOnFocus: true });
  const refresh = useCallback(() => void reload({ silent: true }), [reload]);

  const needsReview = data?.expenses.filter((e) => e.reviewed === false) ?? [];
  // Receipts that haven't produced an expense yet (still reading or failed)
  const unreadReceipts = data?.receipts.filter((r) => !r.expense) ?? [];
  const unassigned = data?.expenses.filter((e) => !e.report_id && e.reviewed) ?? [];
  const unassignedTotals = totalsByCurrency(unassigned);
  const firstName = profile.full_name.split(' ')[0];

  return (
    <>
      <PageHeader title={firstName ? `Hi, ${firstName}` : 'Dashboard'} description="Upload receipts, confirm the details, and submit reports." />

      <UploadDropzone ownerId={user.id} onChange={refresh} compact />

      {loading && !data ? (
        <LoadingBlock />
      ) : error ? (
        <div className="mt-6"><ErrorState message={error} onRetry={() => reload()} /></div>
      ) : (
        <div className="mt-8 grid gap-8 lg:grid-cols-2">
          <Section
            title={`To review (${needsReview.length + unreadReceipts.length})`}
            action={<Link to="/receipts" className="link text-sm">All receipts</Link>}
          >
            {needsReview.length + unreadReceipts.length === 0 ? (
              <Panel className="px-4 py-6 text-center text-sm text-ink-soft">Nothing to review.</Panel>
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
            title={`Not in a report (${unassigned.length})`}
            action={<Link to="/expenses?assignment=unassigned" className="link text-sm">All expenses</Link>}
          >
            {unassigned.length === 0 ? (
              <Panel className="px-4 py-6 text-center text-sm text-ink-soft">Every reviewed expense is in a report.</Panel>
            ) : (
              <Panel>
                <ul className="divide-y divide-line/70">
                  {unassigned.slice(0, 6).map((e) => (
                    <li key={e.id}>
                      <Link to={`/expenses/${e.id}`} className="flex items-center gap-3 px-4 py-3 text-sm hover:bg-paper/60">
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-medium">{e.merchant}</span>
                          <span className="text-xs text-ink-soft">{formatDate(e.transaction_date)}, {e.category}</span>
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
            {data!.recentReports.length === 0 ? (
              <Panel className="px-4 py-6 text-center text-sm text-ink-soft">No reports yet.</Panel>
            ) : (
              <Panel>
                <ul className="divide-y divide-line/70">
                  {data!.recentReports.map((r) => (
                    <li key={r.id}>
                      <Link to={`/reports/${r.id}`} className="flex items-center gap-3 px-4 py-3 text-sm hover:bg-paper/60">
                        <span className="min-w-0 flex-1 truncate font-medium">{r.name}</span>
                        <ReportStatusBadge status={r.status} />
                        <span className="w-32 text-right">
                          <CurrencyTotals totals={data!.totals[r.id]} empty="No expenses" />
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </Panel>
            )}
          </Section>
        </div>
      )}
    </>
  );
}
