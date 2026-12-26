-- Additions the v1 app needs on top of 0001_init.sql. 0001 is left unchanged so
-- this can be applied whether or not 0001 is already live.

-- 1. Email on profiles: shown to admins and used when a name is blank.
alter table public.profiles add column email text not null default '';
update public.profiles p set email = coalesce(u.email, '') from auth.users u where u.id = p.id;

create or replace function public.new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, email, full_name)
  values (new.id, coalesce(new.email, ''), coalesce(new.raw_user_meta_data->>'full_name', ''));
  return new;
end $$;

-- 2. Business purpose, separate from free-form notes.
alter table public.expenses add column business_purpose text;
grant insert (business_purpose), update (business_purpose) on public.expenses to authenticated;

-- 3. Amounts can't be negative (discounts are stored as positive numbers).
alter table public.expenses add constraint expenses_amounts_not_negative
  check (least(subtotal, tax, tip, discount, total) >= 0);

-- 4. A rejected report always carries a reason.
alter table public.reports add constraint reports_rejection_has_reason
  check (status <> 'rejected' or coalesce(trim(feedback), '') <> '');

-- 5. Expense count alongside each per-currency total.
create or replace view public.report_totals with (security_invoker = true) as
  select report_id, currency, sum(total) as total, count(*) as expense_count
  from public.expenses where report_id is not null group by report_id, currency;

-- 6. Atomically claim a receipt for extraction so concurrent requests can't both
-- run. A claim stuck in "processing" can be retried after p_stale_seconds.
-- Returns true if the claim succeeded. Edge Function (service role) only.
create function public.claim_receipt_extraction(p_receipt_id uuid, p_stale_seconds int default 300)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  update public.receipts
     set extraction_status = 'processing', extraction_started_at = now(), extraction_error = null
   where id = p_receipt_id
     and (extraction_status in ('pending', 'failed')
       or (extraction_status = 'processing'
           and extraction_started_at < now() - make_interval(secs => p_stale_seconds)));
  return found;
end $$;
revoke execute on function public.claim_receipt_extraction(uuid, int) from public, anon, authenticated;
grant execute on function public.claim_receipt_extraction(uuid, int) to service_role;

-- 7. Members can see who approved or rejected their own reports. Without this the
-- reviewer's name is hidden from them. Covers only admins who decided their reports.
create policy read_reviewer on public.profiles for select to authenticated using (
  exists (select 1 from public.reports r where r.decided_by = profiles.id and r.user_id = auth.uid())
);
