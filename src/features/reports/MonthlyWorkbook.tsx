import { useState } from 'react';
import { useCurrentUser } from '@/auth/AuthProvider';
import { loadMonth } from '@/data/monthly';
import { saveFile } from '@/lib/csv';
import { errorMessage } from '@/lib/errors';
import { personName } from '@/lib/format';
import { monthName, recentMonths } from '@/lib/month';
import { buildWorkbook } from '@/lib/workbook';
import { Button } from '@/components/ui/Button';
import { ErrorState } from '@/components/ui/EmptyState';
import { Field, Select } from '@/components/ui/Field';
import { Panel, Section } from '@/components/ui/Page';
import { useLists } from '@/features/lists/useLists';

const XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

/** Admin: one Excel file covering everyone's expenses for a month. */
export function MonthlyWorkbook() {
  const { profile } = useCurrentUser();
  const lists = useLists();
  const months = recentMonths(24);
  const [month, setMonth] = useState(months[0]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  async function download() {
    setBusy(true);
    setError(null);
    setDone(null);
    try {
      if (!lists.ready) throw new Error('Category and factory names haven’t loaded, so no file was created. Refresh the page and try again.');
      const data = await loadMonth(month);
      if (data.expenses.length === 0) throw new Error(`There are no expenses dated in ${monthName(month)}, so no file was created.`);
      const { sheets, counts } = buildWorkbook(data, {
        names: lists,
        createdBy: personName(profile),
        createdAt: new Date().toISOString(),
        siteUrl: window.location.origin,
      });
      // Loaded only when needed, so other pages stay light
      const { toXlsx } = await import('@/lib/xlsx');
      saveFile(`Procurement-${month}.xlsx`, new Blob([toXlsx(sheets)], { type: XLSX_TYPE }));
      setDone(
        `${monthName(month)} downloaded: ${counts.approved.toLocaleString()} approved, ${counts.pending.toLocaleString()} not yet approved, ` +
          `${counts.attention.toLocaleString()} needing attention.`,
      );
    } catch (err) {
      setError(errorMessage(err, 'The workbook couldn’t be created. No file was downloaded. Try again.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Section title="Monthly workbook" className="max-w-2xl">
      <Panel className="space-y-4 p-4 sm:p-5">
        <p className="text-sm text-ink-soft">
          One Excel file for the whole company: a summary by category and factory, every expense, and anything that needs attention. Totals count
          approved expenses only. Expenses waiting for approval are listed separately.
        </p>
        <div className="flex flex-wrap items-end gap-3">
          <Field label="Month" className="w-56">
            {(id) => (
              <Select id={id} value={month} onChange={(e) => setMonth(e.target.value)} disabled={busy}>
                {months.map((m) => (
                  <option key={m} value={m}>
                    {monthName(m)}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Button variant="primary" onClick={download} loading={busy}>
            Download Excel
          </Button>
        </div>
        {error && <ErrorState message={error} />}
        {done && (
          <p className="rounded-md bg-ledger-tint px-3 py-2 text-sm text-ledger-dark" role="status">
            {done}
          </p>
        )}
      </Panel>
    </Section>
  );
}
