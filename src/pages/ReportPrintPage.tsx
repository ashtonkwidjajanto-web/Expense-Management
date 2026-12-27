import { useEffect } from 'react';
import { Link, useParams } from 'react-router-dom';
import { listReportExpenses } from '@/data/expenses';
import { getReport } from '@/data/reports';
import { employeeName, formatDate, formatDateTime, formatPeriod, personName } from '@/lib/format';
import { formatAmountPlain, formatMoney, totalsByCurrency } from '@/lib/money';
import { isOutsidePeriod } from '@/lib/period';
import { useAsync } from '@/lib/useAsync';
import { Flag } from '@/components/ui/Page';
import { useLists } from '@/features/lists/useLists';
import { Button } from '@/components/ui/Button';
import { ErrorState } from '@/components/ui/EmptyState';
import { LoadingBlock } from '@/components/ui/Spinner';

const STATUS_LABEL = { draft: 'Draft', submitted: 'Submitted', approved: 'Approved', rejected: 'Rejected' } as const;

/** Print-friendly report layout. Users print or save as PDF from the browser. */
export function ReportPrintPage() {
  const { id = '' } = useParams();
  const lists = useLists();
  const { data, error, loading } = useAsync(async () => {
    const [report, expenses] = await Promise.all([getReport(id), listReportExpenses(id)]);
    return { report, expenses };
  }, [id]);

  useEffect(() => {
    if (data?.report) document.title = `${data.report.name} — Expense report`;
  }, [data?.report]);

  if (loading) return <LoadingBlock />;
  if (error) return <div className="p-6"><ErrorState message={error} /></div>;
  if (!data?.report) return <div className="p-6"><ErrorState message="Report not found." /></div>;

  const { report, expenses } = data;
  const totals = totalsByCurrency(expenses);

  return (
    <div className="min-h-screen bg-white">
      <div className="no-print sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-line bg-paper px-6 py-3">
        <Link to={`/reports/${report.id}`} className="link text-sm">
          Back to report
        </Link>
        <Button variant="primary" onClick={() => window.print()}>
          Print or save as PDF
        </Button>
      </div>

      <article className="mx-auto max-w-4xl px-6 py-10 text-ink print:max-w-none print:px-0 print:py-0">
        <header className="flex items-start justify-between gap-6 border-b-2 border-ink pb-5">
          <div>
            <p className="text-sm text-ink-soft">Expense report</p>
            <h1 className="mt-1 text-2xl font-semibold">{report.name}</h1>
            {report.description && <p className="mt-1 max-w-xl text-sm text-ink-soft">{report.description}</p>}
          </div>
          <div className="text-right">
            <p className="text-sm text-ink-soft">Status</p>
            <p className="text-lg font-semibold">{STATUS_LABEL[report.status]}</p>
          </div>
        </header>

        <dl className="grid grid-cols-2 gap-x-8 gap-y-3 border-b border-line py-5 text-sm sm:grid-cols-4 print:grid-cols-4 [&>div]:min-w-0">
          <div>
            <dt className="text-ink-soft">Employee</dt>
            <dd className="font-medium">{employeeName(report)}</dd>
            {report.owner?.email && report.owner.email !== employeeName(report) && <dd className="break-all text-ink-soft">{report.owner.email}</dd>}
          </div>
          <div>
            <dt className="text-ink-soft">Reporting period</dt>
            <dd className="font-medium">{formatPeriod(report.period_start, report.period_end)}</dd>
          </div>
          <div>
            <dt className="text-ink-soft">Submitted</dt>
            <dd className="font-medium">{formatDateTime(report.submitted_at)}</dd>
          </div>
          <div>
            <dt className="text-ink-soft">{report.status === 'rejected' ? 'Rejected' : 'Approved'}</dt>
            <dd className="font-medium">
              {report.status === 'approved' || report.status === 'rejected' ? formatDateTime(report.decided_at) : '—'}
            </dd>
            {(report.status === 'approved' || report.status === 'rejected') && (
              <dd className="text-ink-soft">by {personName(report.reviewer)}</dd>
            )}
          </div>
        </dl>

        {report.status === 'rejected' && report.feedback && (
          <p className="border-b border-line py-3 text-sm">
            <span className="font-medium">Feedback: </span>
            {report.feedback}
          </p>
        )}

        <div className="relative mt-6 overflow-x-auto print:overflow-visible">
        <table className="w-full min-w-[40rem] border-collapse text-sm print:min-w-0">
          <thead>
            <tr className="border-b border-ink text-left text-xs text-ink-soft">
              <th className="py-2 pr-2 font-semibold">Date</th>
              <th className="py-2 pr-2 font-semibold">Merchant</th>
              <th className="py-2 pr-2 font-semibold">Category / factory</th>
              <th className="py-2 pr-2 font-semibold">Purpose / notes</th>
              <th className="py-2 pr-2 text-right font-semibold">Subtotal</th>
              <th className="py-2 pr-2 text-right font-semibold">Tax</th>
              <th className="py-2 pr-2 text-right font-semibold">Tip</th>
              <th className="py-2 pr-2 text-right font-semibold">Discount</th>
              <th className="py-2 text-right font-semibold">Total</th>
            </tr>
          </thead>
          <tbody>
            {expenses.map((e) => (
              <tr key={e.id} className="break-inside-avoid border-b border-line align-top">
                <td className="whitespace-nowrap py-2 pr-2">
                  {formatDate(e.transaction_date)}
                  {isOutsidePeriod(e.transaction_date, report) && <Flag>Outside period</Flag>}
                </td>
                <td className="py-2 pr-2 font-medium">{e.merchant}</td>
                <td className="py-2 pr-2">
                  {lists.categoryName(e.category)}
                  <span className="block text-xs text-ink-soft">{lists.factoryName(e.factory) || 'Unassigned'}</span>
                </td>
                <td className="py-2 pr-2 text-ink-soft">{[e.business_purpose, e.notes, e.mismatch_reason && `Difference: ${e.mismatch_reason}`].filter(Boolean).join(' — ')}</td>
                <td className="py-2 pr-2 text-right tabular-nums">{formatAmountPlain(e.subtotal)}</td>
                <td className="py-2 pr-2 text-right tabular-nums">{formatAmountPlain(e.tax)}</td>
                <td className="py-2 pr-2 text-right tabular-nums">{formatAmountPlain(e.tip)}</td>
                <td className="py-2 pr-2 text-right tabular-nums">{formatAmountPlain(e.discount)}</td>
                <td className="whitespace-nowrap py-2 text-right font-medium tabular-nums">
                  {formatAmountPlain(e.total)} {e.currency}
                </td>
              </tr>
            ))}
            {expenses.length === 0 && (
              <tr>
                <td colSpan={9} className="py-6 text-center text-ink-soft">
                  No expenses
                </td>
              </tr>
            )}
          </tbody>
        </table>
        </div>

        <div className="mt-6 flex justify-end">
          <table className="text-sm">
            <tbody>
              {totals.map((t) => (
                <tr key={t.currency}>
                  <td className="py-1 pr-6 text-ink-soft">
                    Total {t.currency} ({t.count} expense{t.count === 1 ? '' : 's'})
                  </td>
                  <td className="py-1 text-right text-base font-semibold tabular-nums">{formatMoney(t.total, t.currency)} {t.currency}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {totals.length > 1 && (
          <p className="mt-2 text-right text-xs text-ink-soft">Amounts in different currencies are totalled separately and not converted.</p>
        )}

        <footer className="mt-12 border-t border-line pt-3 text-xs text-ink-faint">
          Generated {formatDateTime(new Date().toISOString())}
        </footer>
      </article>
    </div>
  );
}
