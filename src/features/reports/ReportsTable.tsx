import { useNavigate, Link } from 'react-router-dom';
import { employeeName, formatDate, formatPeriod } from '@/lib/format';
import { Money, Panel } from '@/components/ui/Page';
import { ReportStatusBadge } from '@/components/ui/StatusBadge';
import type { CurrencyTotal, ReportWithRefs } from '@/types';

export function CurrencyTotals({ totals, empty = '—' }: { totals: CurrencyTotal[] | undefined; empty?: string }) {
  if (!totals?.length) return <span className="text-ink-faint">{empty}</span>;
  return (
    <span className="flex flex-col items-end gap-0.5">
      {totals.map((t) => (
        <Money key={t.currency} amount={t.total} currency={t.currency} className="font-medium" />
      ))}
    </span>
  );
}

export function ReportsTable({
  reports,
  totals,
  showEmployee = false,
}: {
  reports: ReportWithRefs[];
  totals: Record<string, CurrencyTotal[]>;
  showEmployee?: boolean;
}) {
  const navigate = useNavigate();
  return (
    <Panel className="overflow-x-auto">
      <table className="data-table min-w-[40rem]">
        <thead>
          <tr>
            <th>Report</th>
            {showEmployee && <th>Employee</th>}
            <th>Period</th>
            <th>Status</th>
            <th>Submitted</th>
            <th className="text-right">Total</th>
          </tr>
        </thead>
        <tbody>
          {reports.map((r) => (
            <tr key={r.id} className="cursor-pointer" onClick={() => navigate(`/reports/${r.id}`)}>
              <td className="max-w-[16rem]">
                <Link to={`/reports/${r.id}`} className="block truncate font-medium text-ink hover:underline" onClick={(e) => e.stopPropagation()}>
                  {r.name}
                </Link>
              </td>
              {showEmployee && <td className="whitespace-nowrap text-ink-soft">{employeeName(r)}</td>}
              <td className="whitespace-nowrap text-ink-soft">{formatPeriod(r.period_start, r.period_end)}</td>
              <td>
                <ReportStatusBadge status={r.status} />
              </td>
              <td className="whitespace-nowrap text-ink-soft">{formatDate(r.submitted_at)}</td>
              <td className="text-right">
                <CurrencyTotals totals={totals[r.id]} empty="No expenses" />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </Panel>
  );
}
