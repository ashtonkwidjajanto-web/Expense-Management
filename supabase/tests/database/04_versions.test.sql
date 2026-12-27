-- 1A: a save or decision based on an old version must not go through.
begin;
select plan(9);
-- Every sample expense gets a factory, which submitting requires (see 09)
alter table public.expenses alter column factory set default 'Factory 1';
insert into auth.users (id, email, aud, role) values
  ('14000000-0000-4000-8000-00000000000a', 'v-admin@test.local', 'authenticated', 'authenticated'),
  ('14000000-0000-4000-8000-000000000001', 'v-member@test.local', 'authenticated', 'authenticated');
update public.profiles set role = 'admin' where id = '14000000-0000-4000-8000-00000000000a';
insert into public.reports (id, user_id, name, period_start, period_end) values
  ('14000000-0000-4000-8000-0000000000b1', '14000000-0000-4000-8000-000000000001', 'R', '2026-12-01', '2026-12-31');
insert into public.expenses (id, user_id, report_id, merchant, transaction_date, currency, total, category, reviewed) values
  ('14000000-0000-4000-8000-0000000000e1', '14000000-0000-4000-8000-000000000001', '14000000-0000-4000-8000-0000000000b1',
   'A', '2026-12-26', 'CAD', 99, 'Other', true);

set local role authenticated;
set local request.jwt.claims to '{"sub":"14000000-0000-4000-8000-000000000001","role":"authenticated"}';
select is((select version from public.expenses where merchant = 'A'), 1, 'expenses start at version 1');
update public.expenses set total = 12.20 where merchant = 'A' and version = 1;
select is((select version from public.expenses where merchant = 'A'), 2, 'every change advances the version');
select results_eq($$ with u as (update public.expenses set total = 99, notes = 'late' where merchant = 'A' and version = 1 returning 1) select count(*)::int from u $$,
  $$ values (0) $$, 'a save from the old version changes nothing');
select is((select total from public.expenses where merchant = 'A'), 12.20, 'the correction survives');
select throws_ok($$ update public.expenses set version = 50 where merchant = 'A' $$, '42501', null, 'users cannot set the version');
-- Version 3: created, then its expense was added and corrected (see 0007)
select lives_ok($$ select public.submit_report('14000000-0000-4000-8000-0000000000b1', 3) $$, 'submitting the current version works');

set local request.jwt.claims to '{"sub":"14000000-0000-4000-8000-00000000000a","role":"authenticated"}';
select throws_ok($$ select public.decide_report('14000000-0000-4000-8000-0000000000b1', true, null, 3) $$, 'PT409', null,
  'approving an outdated version is refused');
select is((select status::text from public.reports where id = '14000000-0000-4000-8000-0000000000b1'), 'submitted', 'and the report is still waiting');
select lives_ok($$ select public.decide_report('14000000-0000-4000-8000-0000000000b1', true, null, 4) $$, 'approving the current version works');
select * from finish();
rollback;
