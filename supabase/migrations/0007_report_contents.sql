-- E3: a report's version now covers its contents. Adding, editing, moving or
-- deleting an expense advances the version of the report it belongs to, so a
-- submit or export based on outdated contents is refused.
-- No existing amounts, records or versions are changed by running this.

-- Same rule as before (expenses in submitted or approved reports are locked), but
-- the report is locked exclusively from the start. The previous shared lock could
-- deadlock now that the same transaction goes on to update the report. Two reports
-- are locked in a fixed order when an expense moves between them.
create or replace function public.guard_expense() returns trigger
language plpgsql security definer set search_path = '' as $$
declare rid uuid; s public.report_status;
begin
  for rid in
    select distinct r from unnest(array[
      case when tg_op <> 'INSERT' then old.report_id end,
      case when tg_op <> 'DELETE' then new.report_id end]) as r
    where r is not null order by r
  loop
    select status into s from public.reports where id = rid for no key update;
    if s in ('submitted','approved') then
      raise exception 'Expense is locked by a % report', s;
    end if;
  end loop;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;

-- Runs once per statement, so adding thousands of expenses is one version step.
-- The advance_version trigger on reports does the counting. Security definer,
-- because users aren't allowed to write a report's version themselves.
create function public.advance_report_of_expenses() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    update public.reports set version = version where id in (select report_id from new_rows);
  elsif tg_op = 'DELETE' then
    update public.reports set version = version where id in (select report_id from old_rows);
  else
    update public.reports set version = version
      where id in (select report_id from old_rows union select report_id from new_rows);
  end if;
  return null;
end $$;
revoke execute on function public.advance_report_of_expenses() from public, anon, authenticated;

create trigger advance_report_insert after insert on public.expenses
  referencing new table as new_rows for each statement execute function public.advance_report_of_expenses();
create trigger advance_report_update after update on public.expenses
  referencing old table as old_rows new table as new_rows for each statement execute function public.advance_report_of_expenses();
create trigger advance_report_delete after delete on public.expenses
  referencing old table as old_rows for each statement execute function public.advance_report_of_expenses();

-- NUMERIC columns accept the special value NaN ("not a number"). Refuse it.
alter table public.expenses add constraint expenses_amounts_are_numbers
  check (not ('NaN'::numeric in (subtotal, tax, tip, discount, total)));
