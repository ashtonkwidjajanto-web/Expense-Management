-- 1A: protect saved corrections. Every change advances a version number, and the
-- app only saves or decides against the version it was shown.
-- Additive: existing records keep their values and start at version 1. Older app
-- versions keep working because the new function arguments are optional.

alter table public.expenses add column version int not null default 1;
alter table public.reports  add column version int not null default 1;

create function public.advance_version() returns trigger language plpgsql set search_path = '' as
$$ begin new.version = old.version + 1; return new; end $$;
create trigger advance_version before update on public.expenses for each row execute function public.advance_version();
create trigger advance_version before update on public.reports  for each row execute function public.advance_version();

drop function public.submit_report(uuid);
create function public.submit_report(p_id uuid, p_version int default null)
returns void language plpgsql security definer set search_path = '' as $$
declare v int;
begin
  select version into v from public.reports
    where id = p_id and user_id = auth.uid() and status in ('draft','rejected') for update;
  if not found then raise exception 'Report cannot be submitted'; end if;
  if v <> p_version then
    raise exception 'This report changed since you opened it. Check the latest version and try again.' using errcode = 'PT409';
  end if;
  if not exists (select 1 from public.expenses where report_id = p_id)
     or exists (select 1 from public.expenses where report_id = p_id and not reviewed) then
    raise exception 'Add at least one expense and review them all';
  end if;
  update public.reports set status = 'submitted', submitted_at = now(),
    decided_by = null, decided_at = null, feedback = null,
    employee_name = (select full_name from public.profiles where id = auth.uid())
  where id = p_id;
end $$;

drop function public.decide_report(uuid, boolean, text);
create function public.decide_report(p_id uuid, p_approve boolean, p_reason text default null, p_version int default null)
returns void language plpgsql security definer set search_path = '' as $$
declare v int;
begin
  if not public.is_admin() then raise exception 'Administrators only'; end if;
  if p_approve is null then raise exception 'Decision required'; end if;
  if not p_approve and coalesce(trim(p_reason), '') = '' then
    raise exception 'A rejection reason is required';
  end if;
  select version into v from public.reports where id = p_id and status = 'submitted' for update;
  if not found then raise exception 'Report is not awaiting approval'; end if;
  if v <> p_version then
    raise exception 'This report changed since you opened it. Check the latest version and try again.' using errcode = 'PT409';
  end if;
  update public.reports set
    status = case when p_approve then 'approved' else 'rejected' end::public.report_status,
    decided_by = auth.uid(), decided_at = now(),
    feedback = case when p_approve then null else p_reason end
  where id = p_id;
end $$;

revoke execute on function public.submit_report(uuid, int), public.decide_report(uuid, boolean, text, int) from public, anon;
grant execute on function public.submit_report(uuid, int), public.decide_report(uuid, boolean, text, int) to authenticated;
