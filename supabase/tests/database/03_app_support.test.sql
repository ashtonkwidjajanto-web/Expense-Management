-- Additions from 0002: extraction claims, amount rules, profile email.
-- Run with: supabase test db
begin;
select plan(10);

insert into auth.users (id, email, aud, role) values
  ('ab000000-0000-4000-8000-000000000001', 'claim@test.local', 'authenticated', 'authenticated');
insert into public.receipts (id, user_id, storage_path, file_name, mime_type, size_bytes, sha256) values
  ('ac000000-0000-4000-8000-000000000001', 'ab000000-0000-4000-8000-000000000001',
   'ab000000-0000-4000-8000-000000000001/a.png', 'a.png', 'image/png', 100, repeat('e', 64));

select is((select email from public.profiles where id = 'ab000000-0000-4000-8000-000000000001'),
  'claim@test.local', 'new profiles record the email');

set local role service_role;
select ok(public.claim_receipt_extraction('ac000000-0000-4000-8000-000000000001'), 'a pending receipt can be claimed');
select ok(not public.claim_receipt_extraction('ac000000-0000-4000-8000-000000000001'), 'a receipt being read cannot be claimed twice');
reset role;

update public.receipts set extraction_started_at = now() - interval '10 minutes' where id = 'ac000000-0000-4000-8000-000000000001';
select ok(public.claim_receipt_extraction('ac000000-0000-4000-8000-000000000001'), 'a stuck claim can be retried');
update public.receipts set extraction_status = 'completed' where id = 'ac000000-0000-4000-8000-000000000001';
select ok(not public.claim_receipt_extraction('ac000000-0000-4000-8000-000000000001'), 'a finished receipt is not read again');

set local role authenticated;
set local request.jwt.claims to '{"sub":"ab000000-0000-4000-8000-000000000001","role":"authenticated"}';
select throws_ok($$ insert into public.expenses (merchant, tax) values ('X', -1) $$, '23514', null, 'negative amounts are refused');
select lives_ok($$ insert into public.expenses (merchant, business_purpose) values ('X', 'Client lunch') $$, 'business purpose can be saved');
select throws_ok($$ update public.receipts set extracted = '{}' $$, '42501', null, 'users cannot overwrite the original AI output');

-- Reviewer visibility
reset role;
insert into auth.users (id, email, aud, role) values
  ('ab000000-0000-4000-8000-00000000000a', 'reviewer@test.local', 'authenticated', 'authenticated'),
  ('ab000000-0000-4000-8000-000000000002', 'other@test.local', 'authenticated', 'authenticated');
insert into public.reports (user_id, name, status, decided_by, decided_at) values
  ('ab000000-0000-4000-8000-000000000001', 'Decided', 'approved', 'ab000000-0000-4000-8000-00000000000a', now());
set local role authenticated;
set local request.jwt.claims to '{"sub":"ab000000-0000-4000-8000-000000000001","role":"authenticated"}';
select is((select count(*) from public.profiles), 2::bigint, 'members can see who decided their report');
set local request.jwt.claims to '{"sub":"ab000000-0000-4000-8000-000000000002","role":"authenticated"}';
select is((select count(*) from public.profiles), 1::bigint, 'other members cannot');

select * from finish();
rollback;
