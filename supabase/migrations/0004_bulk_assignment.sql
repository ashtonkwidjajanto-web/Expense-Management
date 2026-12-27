-- 2A / bulk adding: put any number of expenses into a report in one transaction.
-- Either all of them are added or none are, and a new report is only created if
-- its expenses go in too. Runs as the caller, so existing access rules apply.

create function public.add_expenses_to_report(p_report_id uuid, p_ids uuid[], p_versions int[])
returns void language plpgsql set search_path = '' as $$
declare n int;
begin
  if coalesce(cardinality(p_ids), 0) = 0 or cardinality(p_ids) <> coalesce(cardinality(p_versions), 0) then
    raise exception 'Select at least one expense';
  end if;
  update public.expenses e set report_id = p_report_id
    from unnest(p_ids, p_versions) as s(id, version)
   where e.id = s.id and e.version = s.version and e.user_id = auth.uid();
  get diagnostics n = row_count;
  if n <> cardinality(p_ids) then
    raise exception 'Some of these expenses changed since you opened the page. Nothing was added. Refresh and try again.'
      using errcode = 'PT409';
  end if;
end $$;

create function public.create_report_with_expenses(
  p_name text, p_description text, p_period_start date, p_period_end date, p_ids uuid[], p_versions int[])
returns uuid language plpgsql set search_path = '' as $$
declare rid uuid;
begin
  insert into public.reports (name, description, period_start, period_end)
  values (p_name, p_description, p_period_start, p_period_end) returning id into rid;
  perform public.add_expenses_to_report(rid, p_ids, p_versions);
  return rid;
end $$;

revoke execute on function public.add_expenses_to_report(uuid, uuid[], int[]),
  public.create_report_with_expenses(text, text, date, date, uuid[], int[]) from public, anon;
grant execute on function public.add_expenses_to_report(uuid, uuid[], int[]),
  public.create_report_with_expenses(text, text, date, date, uuid[], int[]) to authenticated;
