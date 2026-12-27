import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useCurrentUser } from '@/auth/AuthProvider';
import { createReport, listReports, listReportTotals } from '@/data/reports';
import { errorMessage } from '@/lib/errors';
import { useAsync } from '@/lib/useAsync';
import { Button } from '@/components/ui/Button';
import { EmptyState, ErrorState } from '@/components/ui/EmptyState';
import { PageHeader } from '@/components/ui/Page';
import { LoadingBlock } from '@/components/ui/Spinner';
import { useToast } from '@/components/ui/Toast';
import { ReportFormDialog, suggestPeriod } from '@/features/reports/ReportFormDialog';
import { ReportsTable } from '@/features/reports/ReportsTable';

export function ReportsPage() {
  const { user } = useCurrentUser();
  const navigate = useNavigate();
  const toast = useToast();
  const [creating, setCreating] = useState(false);

  const { data, error, loading, reload } = useAsync(async () => {
    const reports = await listReports({ ownerId: user.id });
    const totals = await listReportTotals(reports.map((r) => r.id));
    return { reports, totals };
  }, [user.id], { refreshOnFocus: true });

  return (
    <>
      <PageHeader
        title="Reports"
        description="Group reviewed expenses into a report and submit it for approval."
        actions={
          <Button variant="primary" onClick={() => setCreating(true)}>
            New report
          </Button>
        }
      />

      {loading && !data ? (
        <LoadingBlock />
      ) : error ? (
        <ErrorState message={error} onRetry={() => reload()} />
      ) : !data?.reports.length ? (
        <EmptyState
          title="No reports yet"
          description="Create a report, then add expenses to it — or select expenses on the Expenses page and choose “Add to report”."
          action={
            <Button variant="primary" size="sm" onClick={() => setCreating(true)}>
              New report
            </Button>
          }
        />
      ) : (
        <ReportsTable reports={data.reports} totals={data.totals} />
      )}

      <ReportFormDialog
        open={creating}
        title="New report"
        submitLabel="Create report"
        initial={suggestPeriod([])}
        onClose={() => setCreating(false)}
        onSave={async (values) => {
          try {
            const report = await createReport(values);
            toast.success('Report created');
            navigate(`/reports/${report.id}`);
          } catch (err) {
            toast.error(errorMessage(err, 'The report could not be created.'));
          }
        }}
      />
    </>
  );
}
