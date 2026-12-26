-- Access control: users cannot read or change other users' data, cannot change
-- their own role, and cannot write server-only columns. Admins can read all.
-- Run with: supabase test db
begin;
select plan(26);

-- ---------------------------------------------------------------------------
-- Fixtures (created as the database owner)
-- ---------------------------------------------------------------------------
insert into auth.users (id, email, aud, role, raw_user_meta_data) values
  ('a0000000-0000-4000-8000-00000000000a', 'admin@test.local', 'authenticated', 'authenticated', '{"full_name":"Test Admin"}'),
  ('a0000000-0000-4000-8000-000000000001', 'm1@test.local',    'authenticated', 'authenticated', '{"full_name":"Member One"}'),
  ('a0000000-0000-4000-8000-000000000002', 'm2@test.local',    'authenticated', 'authenticated', '{"full_name":"Member Two"}');
update public.profiles set role = 'admin' where id = 'a0000000-0000-4000-8000-00000000000a';

insert into public.reports (id, user_id, name, period_start, period_end) values
  ('b0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000001', 'M1 report', '2026-01-01', '2026-01-31'),
  ('b0000000-0000-4000-8000-000000000002', 'a0000000-0000-4000-8000-000000000002', 'M2 report', '2026-01-01', '2026-01-31');

insert into public.receipts (id, user_id, storage_path, file_name, mime_type, size_bytes, sha256) values
  ('c0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000001',
   'a0000000-0000-4000-8000-000000000001/r1.jpg', 'r1.jpg', 'image/jpeg', 1000, repeat('a', 64)),
  ('c0000000-0000-4000-8000-000000000002', 'a0000000-0000-4000-8000-000000000002',
   'a0000000-0000-4000-8000-000000000002/r2.jpg', 'r2.jpg', 'image/jpeg', 1000, repeat('b', 64));

insert into storage.objects (bucket_id, name) values
  ('receipts', 'a0000000-0000-4000-8000-000000000001/r1.jpg'),
  ('receipts', 'a0000000-0000-4000-8000-000000000002/r2.jpg');

insert into public.expenses (id, user_id, receipt_id, merchant, transaction_date, currency, total, category, reviewed) values
  ('d0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000001', 'c0000000-0000-4000-8000-000000000001',
   'Cafe One', '2026-01-05', 'CAD', 12.50, 'Meals', true),
  ('d0000000-0000-4000-8000-000000000002', 'a0000000-0000-4000-8000-000000000002', 'c0000000-0000-4000-8000-000000000002',
   'Cafe Two', '2026-01-06', 'USD', 20.00, 'Meals', true);

-- ---------------------------------------------------------------------------
-- Member One
-- ---------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims to '{"sub":"a0000000-0000-4000-8000-000000000001","role":"authenticated"}';

select is((select count(*) from public.expenses), 1::bigint, 'member sees only own expenses');
select is((select count(*) from public.reports),  1::bigint, 'member sees only own reports');
select is((select count(*) from public.receipts), 1::bigint, 'member sees only own receipts');
select is((select count(*) from public.profiles), 1::bigint, 'member sees only own profile');
select is((select count(*) from public.report_totals where report_id = 'b0000000-0000-4000-8000-000000000002'),
          0::bigint, 'member cannot see totals of another member''s report');

select results_eq(
  $$ with u as (update public.expenses set total = 1 where id = 'd0000000-0000-4000-8000-000000000002' returning 1)
     select count(*)::int from u $$,
  $$ values (0) $$,
  'member cannot update another member''s expense');

select results_eq(
  $$ with d as (delete from public.reports where id = 'b0000000-0000-4000-8000-000000000002' returning 1)
     select count(*)::int from d $$,
  $$ values (0) $$,
  'member cannot delete another member''s report');

select results_eq(
  $$ with d as (delete from public.receipts where id = 'c0000000-0000-4000-8000-000000000002' returning 1)
     select count(*)::int from d $$,
  $$ values (0) $$,
  'member cannot delete another member''s receipt');

select throws_ok(
  $$ insert into public.expenses (user_id, merchant) values ('a0000000-0000-4000-8000-000000000002', 'Spoof') $$,
  '42501', null, 'member cannot create an expense owned by someone else');

select throws_ok(
  $$ insert into public.receipts (storage_path, file_name, mime_type, size_bytes, sha256)
     values ('a0000000-0000-4000-8000-000000000002/x.jpg', 'x.jpg', 'image/jpeg', 10, repeat('c', 64)) $$,
  '23514', null, 'member cannot register a receipt in another member''s folder');

select throws_ok(
  $$ update public.receipts set extraction_status = 'completed' where id = 'c0000000-0000-4000-8000-000000000001' $$,
  '42501', null, 'member cannot write extraction fields');

select throws_ok(
  $$ update public.profiles set role = 'admin' where id = auth.uid() $$,
  '42501', null, 'member cannot change their own role');

select lives_ok(
  $$ update public.profiles set full_name = 'Member Uno' where id = auth.uid() $$,
  'member can update their own display name');

select throws_ok(
  $$ update public.expenses set report_id = 'b0000000-0000-4000-8000-000000000002'
     where id = 'd0000000-0000-4000-8000-000000000001' $$,
  '23503', null, 'member cannot add an expense to another member''s report');

select throws_ok(
  $$ select public.claim_receipt_extraction('c0000000-0000-4000-8000-000000000001') $$,
  '42501', null, 'member cannot call the server-only extraction claim function');

-- Storage
select is((select count(*) from storage.objects where bucket_id = 'receipts'), 1::bigint,
  'member can read only their own receipt files');

select throws_ok(
  $$ insert into storage.objects (bucket_id, name) values ('receipts', 'a0000000-0000-4000-8000-000000000002/evil.jpg') $$,
  '42501', null, 'member cannot upload into another member''s folder');

select lives_ok(
  $$ insert into storage.objects (bucket_id, name) values ('receipts', 'a0000000-0000-4000-8000-000000000001/new.jpg') $$,
  'member can upload into their own folder');

-- ---------------------------------------------------------------------------
-- Admin
-- ---------------------------------------------------------------------------
reset role;
set local role authenticated;
set local request.jwt.claims to '{"sub":"a0000000-0000-4000-8000-00000000000a","role":"authenticated"}';

select is((select count(*) from public.expenses where user_id in ('a0000000-0000-4000-8000-000000000001','a0000000-0000-4000-8000-000000000002','a0000000-0000-4000-8000-00000000000a')), 2::bigint, 'admin sees all expenses');
select is((select count(*) from public.reports where user_id in ('a0000000-0000-4000-8000-000000000001','a0000000-0000-4000-8000-000000000002','a0000000-0000-4000-8000-00000000000a')), 2::bigint, 'admin sees all reports');
select is((select count(*) from public.profiles where id in ('a0000000-0000-4000-8000-000000000001','a0000000-0000-4000-8000-000000000002','a0000000-0000-4000-8000-00000000000a')), 3::bigint, 'admin sees all profiles');
select is((select count(*) from storage.objects where bucket_id = 'receipts'
           and name like 'a0000000-0000-4000-8000-000000000002/%'), 1::bigint,
  'admin can read another member''s receipt file');

select results_eq(
  $$ with u as (update public.expenses set total = 1 where id = 'd0000000-0000-4000-8000-000000000001' returning 1)
     select count(*)::int from u $$,
  $$ values (0) $$,
  'admin cannot edit another member''s expense');

select throws_ok(
  $$ update public.profiles set role = 'member' where id = auth.uid() $$,
  '42501', null, 'admin cannot change roles through the API either');

-- ---------------------------------------------------------------------------
-- Anonymous
-- ---------------------------------------------------------------------------
reset role;
set local role anon;
set local request.jwt.claims to '{"role":"anon"}';

select throws_ok($$ select count(*) from public.expenses $$, '42501', null, 'anonymous users cannot read expenses');
select throws_ok($$ select count(*) from public.profiles $$, '42501', null, 'anonymous users cannot read profiles');

select * from finish();
rollback;
