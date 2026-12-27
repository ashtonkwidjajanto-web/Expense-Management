-- Stage 4: monthly totals calculated by the database itself, so the Excel workbook
-- can be checked against them. Read-only, and limited to what the caller may see:
-- everything for administrators, their own expenses for members.
-- The fingerprint changes with any edit to an expense or its report, which shows
-- whether anything changed while a workbook was being prepared.
create function public.monthly_totals(p_from date, p_to date)
returns table (approved boolean, currency text, category text, factory text, expense_count bigint, total numeric, fingerprint text)
language sql stable security invoker set search_path = '' as $$
  select coalesce(r.status = 'approved', false), e.currency, e.category, e.factory, count(*), sum(e.total),
         md5(string_agg(e.id || ':' || e.version || ':' || coalesce(r.version, 0), ',' order by e.id))
  from public.expenses e
  left join public.reports r on r.id = e.report_id
  where e.transaction_date between p_from and p_to
  group by 1, 2, 3, 4
$$;
revoke execute on function public.monthly_totals(date, date) from public, anon;
grant execute on function public.monthly_totals(date, date) to authenticated;

create index expenses_date_idx on public.expenses (transaction_date);
