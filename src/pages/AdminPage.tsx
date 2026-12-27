import { useMemo, useState, type FormEvent } from 'react';
import { inviteUser, listProfiles } from '@/data/profiles';
import { listReports, listReportTotals } from '@/data/reports';
import { errorMessage } from '@/lib/errors';
import { formatDate, personName } from '@/lib/format';
import { useAsync } from '@/lib/useAsync';
import { Button } from '@/components/ui/Button';
import { EmptyState, ErrorState } from '@/components/ui/EmptyState';
import { Field, Input, Select } from '@/components/ui/Field';
import { PageHeader, Panel, Section } from '@/components/ui/Page';
import { LoadingBlock } from '@/components/ui/Spinner';
import { Badge } from '@/components/ui/StatusBadge';
import { useToast } from '@/components/ui/Toast';
import { ListManager } from '@/features/lists/ListManager';
import { MonthlyWorkbook } from '@/features/reports/MonthlyWorkbook';
import { ReportsTable } from '@/features/reports/ReportsTable';
import type { ReportStatus } from '@/types';

type Tab = 'pending' | 'all' | 'team' | 'lists' | 'monthly';

export function AdminPage() {
  const [tab, setTab] = useState<Tab>('pending');
  const { data, error, loading, reload } = useAsync(async () => {
    const [reports, profiles] = await Promise.all([listReports(), listProfiles()]);
    const totals = await listReportTotals(reports.map((r) => r.id));
    return { reports, profiles, totals };
  }, [], { refreshOnFocus: true });

  const pending = useMemo(
    () =>
      (data?.reports ?? [])
        .filter((r) => r.status === 'submitted')
        .sort((a, b) => (a.submitted_at ?? '').localeCompare(b.submitted_at ?? '')),
    [data],
  );

  const tabs: Array<{ id: Tab; label: string }> = [
    { id: 'pending', label: `Awaiting approval (${pending.length})` },
    { id: 'all', label: 'All reports' },
    { id: 'monthly', label: 'Monthly workbook' },
    { id: 'team', label: 'Team' },
    { id: 'lists', label: 'Categories & factories' },
  ];

  return (
    <>
      <PageHeader title="Admin" description="Review submitted reports and manage the team." />
      <div role="tablist" aria-label="Admin sections" className="mb-6 flex gap-1 overflow-x-auto border-b border-line">
        {tabs.map((t) => (
          <button
            key={t.id}
            role="tab"
            type="button"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={`-mb-px whitespace-nowrap border-b-2 px-3 py-2 text-sm font-medium ${
              tab === t.id ? 'border-ledger text-ink' : 'border-transparent text-ink-soft hover:text-ink'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'monthly' ? (
        <MonthlyWorkbook />
      ) : tab === 'lists' ? (
        <div className="grid gap-8 lg:grid-cols-2">
          <ListManager list="categories" title="Categories" singular="category" example="e.g. Utilities" />
          <ListManager list="factories" title="Factories" singular="factory" example="e.g. Surrey Plant" />
        </div>
      ) : loading && !data ? (
        <LoadingBlock />
      ) : error ? (
        <ErrorState message={error} onRetry={() => reload()} />
      ) : tab === 'pending' ? (
        pending.length === 0 ? (
          <EmptyState title="No reports waiting" description="Submitted reports appear here, oldest first." />
        ) : (
          <ReportsTable reports={pending} totals={data!.totals} showEmployee />
        )
      ) : tab === 'all' ? (
        <AllReports data={data!} />
      ) : (
        <Team profiles={data!.profiles} onInvited={() => reload({ silent: true })} />
      )}
    </>
  );
}

function AllReports({ data }: { data: { reports: Awaited<ReturnType<typeof listReports>>; profiles: Awaited<ReturnType<typeof listProfiles>>; totals: Awaited<ReturnType<typeof listReportTotals>> } }) {
  const [status, setStatus] = useState<ReportStatus | ''>('');
  const [owner, setOwner] = useState('');
  const rows = data.reports.filter((r) => (!status || r.status === status) && (!owner || r.user_id === owner));
  return (
    <>
      <div className="mb-3 grid grid-cols-2 gap-2 sm:flex">
        <Select aria-label="Status" value={status} onChange={(e) => setStatus(e.target.value as ReportStatus | '')} className="sm:w-48">
          <option value="">All statuses</option>
          <option value="draft">Draft</option>
          <option value="submitted">Submitted</option>
          <option value="approved">Approved</option>
          <option value="rejected">Rejected</option>
        </Select>
        <Select aria-label="Employee" value={owner} onChange={(e) => setOwner(e.target.value)} className="sm:w-56">
          <option value="">All employees</option>
          {data.profiles.map((p) => (
            <option key={p.id} value={p.id}>
              {personName(p)}
            </option>
          ))}
        </Select>
      </div>
      {rows.length === 0 ? (
        <EmptyState title="No matching reports" />
      ) : (
        <ReportsTable reports={rows} totals={data.totals} showEmployee />
      )}
    </>
  );
}

function Team({ profiles, onInvited }: { profiles: Awaited<ReturnType<typeof listProfiles>>; onInvited: () => void }) {
  const toast = useToast();
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [sending, setSending] = useState(false);

  async function invite(e: FormEvent) {
    e.preventDefault();
    setSending(true);
    try {
      await inviteUser(email.trim(), name.trim());
      toast.success(`Invitation sent to ${email.trim()}`);
      setEmail('');
      setName('');
      onInvited();
    } catch (err) {
      toast.error(errorMessage(err, 'The invitation could not be sent.'));
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <Section title={`Members (${profiles.length})`}>
        <Panel className="overflow-x-auto">
          <table className="data-table min-w-[32rem]">
            <thead>
              <tr>
                <th>Name</th>
                <th>Email</th>
                <th>Role</th>
                <th>Joined</th>
              </tr>
            </thead>
            <tbody>
              {profiles.map((p) => (
                <tr key={p.id}>
                  <td className="font-medium">{p.full_name || '—'}</td>
                  <td className="text-ink-soft">{p.email}</td>
                  <td>{p.role === 'admin' ? <Badge tone="success">Admin</Badge> : <Badge tone="neutral">Member</Badge>}</td>
                  <td className="whitespace-nowrap text-ink-soft">{formatDate(p.created_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Panel>
        <p className="mt-2 text-xs text-ink-faint">Roles are changed in the Supabase dashboard (see README).</p>
      </Section>

      <Section title="Invite someone">
        <Panel className="p-4">
          <form onSubmit={invite} className="space-y-3">
            <Field label="Email">
              {(id) => <Input id={id} type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />}
            </Field>
            <Field label="Name (optional)">
              {(id) => <Input id={id} value={name} maxLength={120} onChange={(e) => setName(e.target.value)} />}
            </Field>
            <Button type="submit" variant="primary" className="w-full" loading={sending} disabled={!email}>
              Send invitation
            </Button>
            <p className="text-xs text-ink-faint">They’ll get an email with a link to set their password. New people join as members.</p>
          </form>
        </Panel>
      </Section>
    </div>
  );
}
