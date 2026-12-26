create type user_role as enum ('member','admin');
create type extraction_status as enum ('pending','processing','completed','failed');
create type report_status as enum ('draft','submitted','approved','rejected');

create table profiles (
  id uuid primary key references auth.users on delete cascade,
  full_name text not null default '',
  role user_role not null default 'member',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table receipts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references profiles,
  storage_path text not null unique,
  file_name text not null,
  mime_type text not null check (mime_type in ('image/jpeg','image/png','application/pdf')),
  size_bytes int not null check (size_bytes > 0),
  sha256 text not null,
  extraction_status extraction_status not null default 'pending',
  extraction_started_at timestamptz,
  extraction_error text,
  extracted jsonb,                -- original AI output, server-written only
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id),
  check (starts_with(storage_path, user_id::text || '/'))
);

create table reports (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references profiles,
  name text not null check (length(trim(name)) > 0),
  employee_name text,             -- snapshot taken at submission
  description text,
  period_start date,
  period_end date,
  status report_status not null default 'draft',
  submitted_at timestamptz,
  decided_by uuid references profiles,
  decided_at timestamptz,
  feedback text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id),
  check (period_end >= period_start)
);

create table expenses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references profiles,
  receipt_id uuid unique,
  report_id uuid,                 -- one column, so at most one report
  transaction_date date,
  merchant text,
  category text check (category in ('Meals','Travel','Office Supplies','Other')),
  currency text check (currency ~ '^[A-Z]{3}$'),
  subtotal numeric(12,2),
  tax numeric(12,2),
  tip numeric(12,2),
  discount numeric(12,2),
  total numeric(12,2),
  notes text,
  reviewed boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- composite keys stop anyone linking another user's receipt or report
  foreign key (receipt_id, user_id) references receipts (id, user_id) on delete set null (receipt_id),
  foreign key (report_id, user_id) references reports (id, user_id) on delete set null (report_id),
  check (not reviewed or num_nulls(transaction_date, merchant, category, currency, total) = 0)
);

create index on receipts (user_id, sha256);
create index on expenses (user_id, transaction_date desc);
create index on expenses (report_id);
create index on reports (user_id, status);
create index on reports (status);

create function touch() returns trigger language plpgsql as
$$ begin new.updated_at = now(); return new; end $$;
create trigger t before update on profiles for each row execute function touch();
create trigger t before update on receipts for each row execute function touch();
create trigger t before update on reports  for each row execute function touch();
create trigger t before update on expenses for each row execute function touch();

create function new_user() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, full_name)
  values (new.id, coalesce(new.raw_user_meta_data->>'full_name', ''));
  return new;
end $$;
create trigger on_auth_user after insert on auth.users for each row execute function new_user();

create function is_admin() returns boolean language sql stable security definer set search_path = '' as
$$ select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin') $$;

-- Locks expenses in submitted/approved reports. FOR SHARE serialises with submit_report.
create function guard_expense() returns trigger language plpgsql security definer set search_path = '' as $$
declare rid uuid; s public.report_status;
begin
  foreach rid in array array[
    case when tg_op <> 'INSERT' then old.report_id end,
    case when tg_op <> 'DELETE' then new.report_id end]
  loop
    if rid is not null then
      select status into s from public.reports where id = rid for share;
      if s in ('submitted','approved') then
        raise exception 'Expense is locked by a % report', s;
      end if;
    end if;
  end loop;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;
create trigger guard before insert or update or delete on expenses
  for each row execute function guard_expense();

create function submit_report(p_id uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.reports
    where id = p_id and user_id = auth.uid() and status in ('draft','rejected') for update;
  if not found then raise exception 'Report cannot be submitted'; end if;
  if not exists (select 1 from public.expenses where report_id = p_id)
     or exists (select 1 from public.expenses where report_id = p_id and not reviewed) then
    raise exception 'Add at least one expense and review them all';
  end if;
  update public.reports set status = 'submitted', submitted_at = now(),
    decided_by = null, decided_at = null, feedback = null,
    employee_name = (select full_name from public.profiles where id = auth.uid())
  where id = p_id;
end $$;

create function decide_report(p_id uuid, p_approve boolean, p_reason text default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Administrators only'; end if;
  if p_approve is null then raise exception 'Decision required'; end if;
  if not p_approve and coalesce(trim(p_reason), '') = '' then
    raise exception 'A rejection reason is required';
  end if;
  update public.reports set
    status = case when p_approve then 'approved' else 'rejected' end::public.report_status,
    decided_by = auth.uid(), decided_at = now(),
    feedback = case when p_approve then null else p_reason end
  where id = p_id and status = 'submitted';
  if not found then raise exception 'Report is not awaiting approval'; end if;
end $$;

revoke execute on function is_admin(), submit_report(uuid), decide_report(uuid, boolean, text) from public, anon;
grant execute on function is_admin(), submit_report(uuid), decide_report(uuid, boolean, text) to authenticated;

-- Column grants: role, status, approval and AI fields are not client-writable.
revoke all on profiles, receipts, reports, expenses from anon, authenticated;
grant select on profiles, receipts, reports, expenses to authenticated;
grant update (full_name) on profiles to authenticated;
grant insert (id, storage_path, file_name, mime_type, size_bytes, sha256), delete on receipts to authenticated;
grant insert (name, description, period_start, period_end),
      update (name, description, period_start, period_end), delete on reports to authenticated;
grant insert (receipt_id, report_id, transaction_date, merchant, category, currency, subtotal, tax, tip, discount, total, notes, reviewed),
      update (receipt_id, report_id, transaction_date, merchant, category, currency, subtotal, tax, tip, discount, total, notes, reviewed),
      delete on expenses to authenticated;

alter table profiles enable row level security;
alter table receipts enable row level security;
alter table reports  enable row level security;
alter table expenses enable row level security;

create policy read on profiles for select to authenticated using (id = auth.uid() or is_admin());
create policy edit on profiles for update to authenticated using (id = auth.uid());

create policy read on receipts for select to authenticated using (user_id = auth.uid() or is_admin());
create policy add  on receipts for insert to authenticated with check (user_id = auth.uid());
create policy del  on receipts for delete to authenticated using (user_id = auth.uid());

create policy read on reports for select to authenticated using (user_id = auth.uid() or is_admin());
create policy add  on reports for insert to authenticated with check (user_id = auth.uid());
create policy edit on reports for update to authenticated
  using (user_id = auth.uid() and status in ('draft','rejected'));
create policy del  on reports for delete to authenticated
  using (user_id = auth.uid() and status in ('draft','rejected'));

create policy read on expenses for select to authenticated using (user_id = auth.uid() or is_admin());
create policy own  on expenses for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

create view report_totals with (security_invoker = true) as
  select report_id, currency, sum(total) as total
  from expenses where report_id is not null group by report_id, currency;
revoke all on report_totals from anon, authenticated;
grant select on report_totals to authenticated;

-- Private bucket. Change file_size_limit here to adjust the 10 MB cap.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('receipts', 'receipts', false, 10485760, array['image/jpeg','image/png','application/pdf']);

create policy receipts_read on storage.objects for select to authenticated
  using (bucket_id = 'receipts' and ((storage.foldername(name))[1] = auth.uid()::text or public.is_admin()));
create policy receipts_add on storage.objects for insert to authenticated
  with check (bucket_id = 'receipts' and (storage.foldername(name))[1] = auth.uid()::text);
create policy receipts_del on storage.objects for delete to authenticated
  using (bucket_id = 'receipts' and (storage.foldername(name))[1] = auth.uid()::text
    and not exists (
      select 1 from public.receipts r
      join public.expenses e on e.receipt_id = r.id
      join public.reports p on p.id = e.report_id
      where r.storage_path = objects.name and p.status in ('submitted','approved')));
