-- 1C: a report can't be submitted while it holds expenses dated outside its
-- period. Drafts may still contain them, and the app flags them. Reports that are
-- already submitted or approved are not changed.
create or replace function public.submit_report(p_id uuid, p_version int default null)
returns void language plpgsql security definer set search_path = '' as $$
declare r public.reports; n int;
begin
  select * into r from public.reports
    where id = p_id and user_id = auth.uid() and status in ('draft','rejected') for update;
  if not found then raise exception 'Report cannot be submitted'; end if;
  if r.version <> p_version then
    raise exception 'This report changed since you opened it. Check the latest version and try again.' using errcode = 'PT409';
  end if;
  if not exists (select 1 from public.expenses where report_id = p_id)
     or exists (select 1 from public.expenses where report_id = p_id and not reviewed) then
    raise exception 'Add at least one expense and review them all';
  end if;
  select count(*) into n from public.expenses
    where report_id = p_id and (transaction_date < r.period_start or transaction_date > r.period_end);
  if n > 0 then
    raise exception '% expense(s) are dated outside the reporting period. Remove them or change the period.', n;
  end if;
  update public.reports set status = 'submitted', submitted_at = now(),
    decided_by = null, decided_at = null, feedback = null,
    employee_name = (select full_name from public.profiles where id = auth.uid())
  where id = p_id;
end $$;
