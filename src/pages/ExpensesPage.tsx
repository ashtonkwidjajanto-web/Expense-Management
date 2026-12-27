import { useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useCurrentUser } from '@/auth/AuthProvider';
import { isAdmin, isReportLocked } from '@/auth/permissions';
import { listExpenses } from '@/data/expenses';
import { formatDate, personName } from '@/lib/format';
import { totalsByCurrency } from '@/lib/money';
import { useAsync } from '@/lib/useAsync';
import { useVisibleRows } from '@/lib/useVisibleRows';
import { ShowMore } from '@/components/ui/ShowMore';
import { buttonClasses, Button } from '@/components/ui/Button';
import { EmptyState, ErrorState } from '@/components/ui/EmptyState';
import { Input, Select } from '@/components/ui/Field';
import { Money, PageHeader, Panel } from '@/components/ui/Page';
import { LoadingBlock } from '@/components/ui/Spinner';
import { ReportStatusBadge, ReviewStatusBadge } from '@/components/ui/StatusBadge';
import {
  DEFAULT_FILTERS,
  NO_FACTORY,
  filterExpenses,
  sortExpenses,
  type ExpenseFilters,
  type SortDir,
  type SortKey,
} from '@/features/expenses/filtering';
import { useLists } from '@/features/lists/useLists';
import { AddToReportDialog } from '@/features/reports/AddToReportDialog';

export function ExpensesPage() {
  const { user, profile } = useCurrentUser();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const admin = isAdmin(profile);
  const lists = useLists();
  const [scope, setScope] = useState<'mine' | 'all'>('mine');
  const [filters, setFilters] = useState<ExpenseFilters>(() => ({
    ...DEFAULT_FILTERS,
    assignment: params.get('assignment') === 'unassigned' ? 'unassigned' : 'all',
  }));
  const [sort, setSort] = useState<{ key: SortKey; dir: SortDir }>({ key: 'transaction_date', dir: 'desc' });
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [adding, setAdding] = useState(false);

  const { data, error, loading, reload } = useAsync(
    () => listExpenses(scope === 'mine' ? { ownerId: user.id } : {}),
    [scope, user.id],
    { refreshOnFocus: true },
  );

  const rows = useMemo(
    () => sortExpenses(filterExpenses(data ?? [], filters, lists), sort.key, sort.dir, lists),
    [data, filters, sort, lists],
  );

  const table = useVisibleRows(rows);
  const selectable = (e: (typeof rows)[number]) => e.user_id === user.id && !isReportLocked(e.report?.status);
  const selectableRows = rows.filter(selectable);
  const selectedRows = (data ?? []).filter((r) => selected.has(r.id) && selectable(r));
  const hiddenSelected = selectedRows.length - rows.filter((r) => selected.has(r.id) && selectable(r)).length;
  const allSelected = selectableRows.length > 0 && selectableRows.every((r) => selected.has(r.id));
  const selectedTotals = totalsByCurrency(selectedRows);

  function toggle(id: string) {
    setSelected((s) => {
      const next = new Set(s);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleAll() {
    setSelected(allSelected ? new Set() : new Set(selectableRows.map((r) => r.id)));
  }

  function sortBy(key: SortKey) {
    setSort((s) => ({ key, dir: s.key === key && s.dir === 'asc' ? 'desc' : 'asc' }));
  }

  function sortHeader(label: string, k: SortKey, align: 'left' | 'right' = 'left') {
    const active = sort.key === k;
    return (
      <th key={k} className={align === 'right' ? 'text-right' : ''} aria-sort={active ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}>
        <button type="button" onClick={() => sortBy(k)} className="inline-flex items-center gap-1 hover:text-ink">
          {label}
          <span aria-hidden="true" className={active ? 'text-ink' : 'text-ink-faint/50'}>
            {active && sort.dir === 'asc' ? '↑' : '↓'}
          </span>
        </button>
      </th>
    );
  }

  const filtersActive = JSON.stringify(filters) !== JSON.stringify(DEFAULT_FILTERS);

  return (
    <>
      <PageHeader
        title="Expenses"
        description="Review your expenses and group them into reports."
        actions={
          <Link to="/expenses/new" className={buttonClasses('primary')}>
            New expense
          </Link>
        }
      />

      {/* Toolbar */}
      <div className="mb-3 flex flex-col gap-2 lg:flex-row lg:items-center">
        <Input
          type="search"
          placeholder="Search merchant, purpose, report…"
          aria-label="Search expenses"
          value={filters.search}
          onChange={(e) => setFilters((f) => ({ ...f, search: e.target.value }))}
          className="lg:max-w-xs"
        />
        <div className="grid grid-cols-2 gap-2 sm:flex">
          <Select aria-label="Category" value={filters.category} onChange={(e) => setFilters((f) => ({ ...f, category: e.target.value }))}>
            <option value="">All categories</option>
            {lists.categories.map((c) => (
              <option key={c.code} value={c.code}>
                {c.name}
              </option>
            ))}
          </Select>
          <Select aria-label="Factory" value={filters.factory} onChange={(e) => setFilters((f) => ({ ...f, factory: e.target.value }))}>
            <option value="">All factories</option>
            {lists.factories.map((c) => (
              <option key={c.code} value={c.code}>
                {c.name}
              </option>
            ))}
            <option value={NO_FACTORY}>No factory yet</option>
          </Select>
          <Select aria-label="Review status" value={filters.review} onChange={(e) => setFilters((f) => ({ ...f, review: e.target.value as ExpenseFilters['review'] }))}>
            <option value="">Any review status</option>
            <option value="needs_review">Needs review</option>
            <option value="reviewed">Reviewed</option>
          </Select>
          <Select aria-label="Report assignment" value={filters.assignment} onChange={(e) => setFilters((f) => ({ ...f, assignment: e.target.value as ExpenseFilters['assignment'] }))}>
            <option value="all">Any report</option>
            <option value="unassigned">Not in a report</option>
            <option value="assigned">In a report</option>
          </Select>
          {admin && (
            <Select
              aria-label="Whose expenses"
              value={scope}
              onChange={(e) => {
                setScope(e.target.value as 'mine' | 'all');
                setSelected(new Set());
              }}
            >
              <option value="mine">My expenses</option>
              <option value="all">Everyone’s expenses</option>
            </Select>
          )}
        </div>
        {filtersActive && (
          <Button variant="ghost" size="sm" onClick={() => setFilters(DEFAULT_FILTERS)}>
            Clear filters
          </Button>
        )}
      </div>

      {/* Selection bar */}
      {selectedRows.length > 0 && (
        <div className="mb-3 flex flex-wrap items-center gap-3 rounded-lg border border-ledger/30 bg-ledger-tint px-4 py-2.5 text-sm">
          <span className="font-medium text-ledger-dark">{selectedRows.length} selected{hiddenSelected > 0 && ` (${hiddenSelected} hidden by filters)`}</span>
          <span className="text-ink-soft">
            {selectedTotals.map((t, i) => (
              <span key={t.currency}>
                {i > 0 && ', '}
                <Money amount={t.total} currency={t.currency} />
              </span>
            ))}
          </span>
          <div className="ml-auto flex gap-2">
            <Button size="sm" variant="ghost" onClick={() => setSelected(new Set())}>
              Clear
            </Button>
            <Button size="sm" variant="primary" onClick={() => setAdding(true)}>
              Add to report
            </Button>
          </div>
        </div>
      )}

      {loading && !data ? (
        <LoadingBlock />
      ) : error ? (
        <ErrorState message={error} onRetry={() => reload()} />
      ) : !data?.length ? (
        <EmptyState
          title="No expenses yet"
          description="Upload a receipt or add an expense manually to get started."
          action={
            <div className="flex gap-2">
              <Link to="/receipts" className={buttonClasses('primary', 'sm')}>
                Upload receipts
              </Link>
              <Link to="/expenses/new" className={buttonClasses('secondary', 'sm')}>
                New expense
              </Link>
            </div>
          }
        />
      ) : rows.length === 0 ? (
        <EmptyState title="No matching expenses" description="Try a different search or clear the filters." />
      ) : (
        <Panel className="overflow-x-auto">
          <table className="data-table min-w-[60rem]">
            <thead>
              <tr>
                <th className="w-px">
                  <input type="checkbox" aria-label="Select all editable expenses" checked={allSelected} onChange={toggleAll} disabled={selectableRows.length === 0} className="accent-ledger" />
                </th>
                {sortHeader('Date', 'transaction_date')}
                {sortHeader('Merchant', 'merchant')}
                {scope === 'all' && <th>Employee</th>}
                {sortHeader('Category', 'category')}
                {sortHeader('Factory', 'factory')}
                {sortHeader('Amount', 'total', 'right')}
                <th>Currency</th>
                <th>Report</th>
                <th>Review</th>
              </tr>
            </thead>
            <tbody>
              {table.visible.map((e) => (
                <tr key={e.id} className="cursor-pointer" onClick={() => navigate(`/expenses/${e.id}`)}>
                  <td onClick={(ev) => ev.stopPropagation()}>
                    <input
                      type="checkbox"
                      aria-label={`Select ${e.merchant ?? 'expense'}`}
                      checked={selected.has(e.id)}
                      onChange={() => toggle(e.id)}
                      disabled={!selectable(e)}
                      className="accent-ledger"
                    />
                  </td>
                  <td className="whitespace-nowrap text-ink-soft">{formatDate(e.transaction_date)}</td>
                  <td className="max-w-[14rem]">
                    <Link to={`/expenses/${e.id}`} className="block truncate font-medium text-ink hover:underline" onClick={(ev) => ev.stopPropagation()}>
                      {e.merchant || <span className="text-ink-faint">Untitled</span>}
                    </Link>
                  </td>
                  {scope === 'all' && <td className="whitespace-nowrap text-ink-soft">{personName(e.owner)}</td>}
                  <td className="whitespace-nowrap">{lists.categoryName(e.category) || <span className="text-ink-faint">—</span>}</td>
                  <td className="whitespace-nowrap">{lists.factoryName(e.factory) || <span className="text-ink-faint">Unassigned</span>}</td>
                  <td className="text-right font-medium tabular-nums">
                    {e.total === null ? <span className="text-ink-faint">—</span> : Number(e.total).toFixed(2)}
                  </td>
                  <td className="text-ink-soft">{e.currency ?? '—'}</td>
                  <td className="max-w-[12rem]">
                    {e.report ? (
                      <span className="flex items-center gap-2">
                        <Link to={`/reports/${e.report.id}`} className="truncate link" onClick={(ev) => ev.stopPropagation()}>
                          {e.report.name}
                        </Link>
                        {e.report.status !== 'draft' && <ReportStatusBadge status={e.report.status} />}
                      </span>
                    ) : (
                      <span className="text-ink-faint">Not in a report</span>
                    )}
                  </td>
                  <td>
                    <ReviewStatusBadge reviewed={e.reviewed} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Panel>
      )}
      <ShowMore shown={table.visible.length} hidden={table.hidden} onClick={table.showMore} />

      <AddToReportDialog
        open={adding}
        ownerId={user.id}
        expenses={selectedRows}
        onClose={() => setAdding(false)}
        onDone={(reportId) => {
          setAdding(false);
          setSelected(new Set());
          navigate(`/reports/${reportId}`);
        }}
      />
    </>
  );
}
