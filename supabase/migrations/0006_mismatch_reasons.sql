-- 1B: when subtotal + tax + tip - discount doesn't match the total (beyond one
-- cent), the expense needs a written reason before it counts as reviewed.
-- Blank parts count as zero; with no subtotal there is nothing to check.
-- Existing expenses are not changed, but one with an unexplained mismatch must be
-- corrected or explained before its report can be submitted.
alter table public.expenses add column mismatch_reason text
  check (char_length(mismatch_reason) <= 500);
grant insert (mismatch_reason), update (mismatch_reason) on public.expenses to authenticated;

create function public.has_unexplained_mismatch(e public.expenses) returns boolean
language sql immutable set search_path = '' as $$
  select coalesce(
    abs(e.subtotal + coalesce(e.tax, 0) + coalesce(e.tip, 0) - coalesce(e.discount, 0) - e.total) > 0.01, false)
    and coalesce(trim(e.mismatch_reason), '') = ''
$$;

create function public.require_mismatch_reason() returns trigger language plpgsql set search_path = '' as $$
begin
  if new.reviewed and public.has_unexplained_mismatch(new)
     and (tg_op = 'INSERT' or (new.reviewed, new.subtotal, new.tax, new.tip, new.discount, new.total, new.mismatch_reason)
       is distinct from (old.reviewed, old.subtotal, old.tax, old.tip, old.discount, old.total, old.mismatch_reason)) then
    raise exception 'The amounts don''t add up to the total. Correct them or explain the difference.';
  end if;
  return new;
end $$;
create trigger require_mismatch_reason before insert or update on public.expenses
  for each row execute function public.require_mismatch_reason();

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
  select count(*) into n from public.expenses e where e.report_id = p_id and public.has_unexplained_mismatch(e);
  if n > 0 then
    raise exception '% expense(s) have amounts that don''t add up. Correct them or explain the difference.', n;
  end if;
  update public.reports set status = 'submitted', submitted_at = now(),
    decided_by = null, decided_at = null, feedback = null,
    employee_name = (select full_name from public.profiles where id = auth.uid())
  where id = p_id;
end $$;
