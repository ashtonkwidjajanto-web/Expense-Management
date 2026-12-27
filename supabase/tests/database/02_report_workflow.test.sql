-- Report workflow: submission rules, admin approval/rejection, read-only
-- locking of submitted and approved reports, and totals by currency.
-- Run with: supabase test db
begin;
select plan(29);
-- Every sample expense gets a factory, which submitting requires (see 09)
alter table public.expenses alter column factory set default 'Factory 1';

insert into auth.users (id, email, aud, role) values
  ('e0000000-0000-4000-8000-00000000000a', 'wf-admin@test.local',  'authenticated', 'authenticated'),
  ('e0000000-0000-4000-8000-000000000001', 'wf-member@test.local', 'authenticated', 'authenticated');
update public.profiles set role = 'admin' where id = 'e0000000-0000-4000-8000-00000000000a';

insert into public.receipts (id, user_id, storage_path, file_name, mime_type, size_bytes, sha256) values
  ('f0000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-000000000001',
   'e0000000-0000-4000-8000-000000000001/a.pdf', 'a.pdf', 'application/pdf', 2000, repeat('d', 64));

insert into public.reports (id, user_id, name, period_start, period_end) values
  ('11110000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-000000000001', 'Trip',  '2026-02-01', '2026-02-28'),
  ('11110000-0000-4000-8000-000000000002', 'e0000000-0000-4000-8000-000000000001', 'Empty', '2026-02-01', '2026-02-28');

insert into public.expenses (id, user_id, receipt_id, report_id, merchant, transaction_date, currency, total, category, reviewed) values
  ('22220000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-000000000001', 'f0000000-0000-4000-8000-000000000001',
   '11110000-0000-4000-8000-000000000001', 'Hotel', '2026-02-03', 'CAD', 113.00, 'Travel', true),
  ('22220000-0000-4000-8000-000000000002', 'e0000000-0000-4000-8000-000000000001', null,
   '11110000-0000-4000-8000-000000000001', 'Taxi', null, 'USD', 25.25, null, false),
  ('22220000-0000-4000-8000-000000000003', 'e0000000-0000-4000-8000-000000000001', null,
   '11110000-0000-4000-8000-000000000001', 'Cafe', '2026-02-04', 'CAD', 7.10, 'Meals', true);

-- ---------------------------------------------------------------------------
-- Member prepares and submits the report
-- ---------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims to '{"sub":"e0000000-0000-4000-8000-000000000001","role":"authenticated"}';

select results_eq(
  $$ select currency, total, expense_count::int from public.report_totals
     where report_id = '11110000-0000-4000-8000-000000000001' order by currency $$,
  $$ values ('CAD'::text, 120.10::numeric, 2), ('USD'::text, 25.25::numeric, 1) $$,
  'report totals are calculated per currency from its expenses');

select throws_ok(
  $$ select public.submit_report('11110000-0000-4000-8000-000000000002') $$,
  'P0001', 'Add at least one expense and review them all', 'an empty report cannot be submitted');

select throws_ok(
  $$ select public.submit_report('11110000-0000-4000-8000-000000000001') $$,
  'P0001', 'Add at least one expense and review them all', 'a report with unreviewed expenses cannot be submitted');

select throws_ok(
  $$ update public.expenses set reviewed = true where id = '22220000-0000-4000-8000-000000000002' $$,
  '23514', null, 'an expense cannot be marked reviewed while required fields are missing');

select lives_ok(
  $$ update public.expenses set reviewed = true, transaction_date = '2026-02-03', category = 'Travel'
     where id = '22220000-0000-4000-8000-000000000002' $$,
  'member can complete and confirm an expense');

select throws_ok(
  $$ update public.reports set status = 'approved' where id = '11110000-0000-4000-8000-000000000001' $$,
  '42501', null, 'member cannot change report status directly');

select throws_ok(
  $$ select public.decide_report('11110000-0000-4000-8000-000000000001', true) $$,
  'P0001', 'Administrators only', 'member cannot approve reports');

select lives_ok(
  $$ select public.submit_report('11110000-0000-4000-8000-000000000001') $$,
  'member can submit a complete report');

select is((select status from public.reports where id = '11110000-0000-4000-8000-000000000001'),
  'submitted', 'report status is submitted');
select isnt((select submitted_at from public.reports where id = '11110000-0000-4000-8000-000000000001'),
  null, 'submission timestamp is recorded');

-- Submitted report is read-only
select throws_ok(
  $$ update public.expenses set total = 1 where id = '22220000-0000-4000-8000-000000000001' $$,
  'P0001', null, 'expenses in a submitted report cannot be edited');
select throws_ok(
  $$ delete from public.expenses where id = '22220000-0000-4000-8000-000000000001' $$,
  'P0001', null, 'expenses in a submitted report cannot be deleted');
select throws_ok(
  $$ update public.expenses set report_id = null where id = '22220000-0000-4000-8000-000000000001' $$,
  'P0001', null, 'expenses cannot be removed from a submitted report');
select throws_ok(
  $$ insert into public.expenses (report_id, merchant) values ('11110000-0000-4000-8000-000000000001', 'Late add') $$,
  'P0001', null, 'expenses cannot be added to a submitted report');
select results_eq(
  $$ with u as (update public.reports set name = 'Renamed' where id = '11110000-0000-4000-8000-000000000001' returning 1)
     select count(*)::int from u $$,
  $$ values (0) $$,
  'a submitted report cannot be renamed');
select results_eq(
  $$ with d as (delete from public.reports where id = '11110000-0000-4000-8000-000000000001' returning 1)
     select count(*)::int from d $$,
  $$ values (0) $$,
  'a submitted report cannot be deleted');
select throws_ok(
  $$ select public.submit_report('11110000-0000-4000-8000-000000000001') $$,
  'P0001', null, 'a submitted report cannot be submitted again');

-- ---------------------------------------------------------------------------
-- Admin rejects
-- ---------------------------------------------------------------------------
reset role;
set local role authenticated;
set local request.jwt.claims to '{"sub":"e0000000-0000-4000-8000-00000000000a","role":"authenticated"}';

select throws_ok(
  $$ select public.decide_report('11110000-0000-4000-8000-000000000001', false, '   ') $$,
  'P0001', 'A rejection reason is required', 'rejection requires a reason');

select lives_ok(
  $$ select public.decide_report('11110000-0000-4000-8000-000000000001', false, 'Missing receipt for taxi') $$,
  'admin can reject a submitted report with a reason');

select results_eq(
  $$ select status::text, decided_by, feedback from public.reports where id = '11110000-0000-4000-8000-000000000001' $$,
  $$ values ('rejected'::text, 'e0000000-0000-4000-8000-00000000000a'::uuid, 'Missing receipt for taxi'::text) $$,
  'rejection records the admin and the feedback');

-- ---------------------------------------------------------------------------
-- Member corrects and resubmits
-- ---------------------------------------------------------------------------
reset role;
set local role authenticated;
set local request.jwt.claims to '{"sub":"e0000000-0000-4000-8000-000000000001","role":"authenticated"}';

select lives_ok(
  $$ update public.expenses set notes = 'Receipt lost; card statement attached' where id = '22220000-0000-4000-8000-000000000002' $$,
  'expenses in a rejected report can be edited again');

select lives_ok(
  $$ select public.submit_report('11110000-0000-4000-8000-000000000001') $$,
  'a rejected report can be resubmitted');

-- ---------------------------------------------------------------------------
-- Admin approves
-- ---------------------------------------------------------------------------
reset role;
set local role authenticated;
set local request.jwt.claims to '{"sub":"e0000000-0000-4000-8000-00000000000a","role":"authenticated"}';

select lives_ok(
  $$ select public.decide_report('11110000-0000-4000-8000-000000000001', true) $$,
  'admin can approve a submitted report');

select results_eq(
  $$ select status::text, decided_by, decided_at is not null from public.reports where id = '11110000-0000-4000-8000-000000000001' $$,
  $$ values ('approved'::text, 'e0000000-0000-4000-8000-00000000000a'::uuid, true) $$,
  'approval records the admin and timestamp');

select throws_ok(
  $$ select public.decide_report('11110000-0000-4000-8000-000000000001', false, 'Changed my mind') $$,
  'P0001', null, 'an approved report cannot be rejected');

-- ---------------------------------------------------------------------------
-- Approved report stays read-only for the member
-- ---------------------------------------------------------------------------
reset role;
set local role authenticated;
set local request.jwt.claims to '{"sub":"e0000000-0000-4000-8000-000000000001","role":"authenticated"}';

select throws_ok(
  $$ update public.expenses set total = 999 where id = '22220000-0000-4000-8000-000000000003' $$,
  'P0001', null, 'expenses in an approved report cannot be edited');

select throws_ok(
  $$ delete from public.receipts where id = 'f0000000-0000-4000-8000-000000000001' $$,
  'P0001', null,
  'a receipt attached to an approved report cannot be deleted');

select throws_ok(
  $$ update public.expenses set report_id = '11110000-0000-4000-8000-000000000002'
     where id = '22220000-0000-4000-8000-000000000003' $$,
  'P0001', null, 'an expense in an approved report cannot be moved to another report');

select results_eq(
  $$ select count(*)::int from public.expenses where report_id = '11110000-0000-4000-8000-000000000001' $$,
  $$ values (3) $$,
  'approved report still has all of its expenses');

select * from finish();
rollback;
