-- Stage 4: the database's own monthly totals, used to check the workbook.
begin;
select plan(10);
insert into auth.users (id, email, aud, role) values
  ('1a000000-0000-4000-8000-00000000000a', 's4-admin@test.local', 'authenticated', 'authenticated'),
  ('1a000000-0000-4000-8000-000000000001', 's4-1@test.local', 'authenticated', 'authenticated'),
  ('1a000000-0000-4000-8000-000000000002', 's4-2@test.local', 'authenticated', 'authenticated');
update public.profiles set role = 'admin' where id = '1a000000-0000-4000-8000-00000000000a';
alter table public.expenses alter column factory set default 'Factory 1';
insert into public.reports (id, user_id, name, period_start, period_end) values
  ('1a000000-0000-4000-8000-0000000000b1', '1a000000-0000-4000-8000-000000000001', 'R', '2031-03-01', '2031-03-31');
insert into public.expenses (user_id, report_id, merchant, transaction_date, currency, total, category, reviewed) values
  ('1a000000-0000-4000-8000-000000000001', '1a000000-0000-4000-8000-0000000000b1', 'first day', '2031-03-01', 'CAD', 10.10, 'Materials', true),
  ('1a000000-0000-4000-8000-000000000001', '1a000000-0000-4000-8000-0000000000b1', 'last day',  '2031-03-31', 'CAD', 20.20, 'Materials', true),
  ('1a000000-0000-4000-8000-000000000001', null, 'loose', '2031-03-10', 'CAD', 5, 'Materials', true),
  ('1a000000-0000-4000-8000-000000000002', null, 'other user', '2031-03-10', 'USD', 7, 'Services', true),
  ('1a000000-0000-4000-8000-000000000001', null, 'before', '2031-02-28', 'CAD', 100, 'Materials', true),
  ('1a000000-0000-4000-8000-000000000001', null, 'after',  '2031-04-01', 'CAD', 100, 'Materials', true);
insert into public.expenses (user_id, merchant) values ('1a000000-0000-4000-8000-000000000001', 'undated');
update public.reports set status = 'approved' where id = '1a000000-0000-4000-8000-0000000000b1';

set local role authenticated;
set local request.jwt.claims to '{"sub":"1a000000-0000-4000-8000-00000000000a","role":"authenticated"}';
select results_eq($$ select approved, currency, category, factory, expense_count::int, total from public.monthly_totals('2031-03-01', '2031-03-31') order by approved desc, currency $$,
  $$ values (true, 'CAD', 'Materials', 'Factory 1', 2, 30.30), (false, 'CAD', 'Materials', 'Factory 1', 1, 5.00), (false, 'USD', 'Services', 'Factory 1', 1, 7.00) $$,
  'admins get everyone''s totals, first and last day included, split by approval');
create temp table before as select * from public.monthly_totals('2031-03-01', '2031-03-31');
select results_eq($$ select fingerprint from public.monthly_totals('2031-03-01', '2031-03-31') order by 1 $$, $$ select fingerprint from before order by 1 $$, 'the fingerprint is stable when nothing changes');
select is((select count(*) from public.monthly_totals('2031-05-01', '2031-05-31')), 0::bigint, 'an empty month has no rows');

set local request.jwt.claims to '{"sub":"1a000000-0000-4000-8000-000000000001","role":"authenticated"}';
select is((select sum(expense_count) from public.monthly_totals('2031-03-01', '2031-03-31')), 3::numeric, 'members only ever see their own expenses');
update public.expenses set notes = 'edited' where merchant = 'loose';
set local request.jwt.claims to '{"sub":"1a000000-0000-4000-8000-00000000000a","role":"authenticated"}';
select isnt((select string_agg(fingerprint, ',' order by fingerprint) from public.monthly_totals('2031-03-01', '2031-03-31')), (select string_agg(fingerprint, ',' order by fingerprint) from before), 'any edit changes the fingerprint, even if totals stay the same');

reset role;
delete from before; insert into before select * from public.monthly_totals('2031-03-01', '2031-03-31');
update public.expenses set total = case merchant when 'loose' then 6 else total end where merchant = 'loose';
select isnt((select string_agg(fingerprint, ',' order by fingerprint) from public.monthly_totals('2031-03-01', '2031-03-31')), (select string_agg(fingerprint, ',' order by fingerprint) from before), 'and so does an amount');
insert into public.expenses (user_id, merchant, transaction_date) values ('1a000000-0000-4000-8000-000000000001', 'blank', '2031-03-05');
select results_eq($$ select expense_count::int, total from public.monthly_totals('2031-03-01', '2031-03-31') where currency is null $$, $$ values (1, null::numeric) $$, 'expenses with no amount or currency are still counted');
select has_index('public', 'expenses', 'expenses_date_idx', 'months are found by date without reading every expense');

set local role anon;
select throws_ok($$ select * from public.monthly_totals('2031-03-01', '2031-03-31') $$, '42501', null, 'signed-out users cannot call it');
reset role;
select is((select prosecdef from pg_proc where proname = 'monthly_totals'), false, 'it runs with the caller''s own access');
select * from finish();
rollback;
