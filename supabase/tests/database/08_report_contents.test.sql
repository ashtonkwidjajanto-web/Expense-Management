-- E3: changing a report's expenses advances the report's version, so a submit
-- or export based on the old contents is refused.
begin;
select plan(15);
-- Every sample expense gets a factory, which submitting requires (see 09)
alter table public.expenses alter column factory set default 'Factory 1';
insert into auth.users (id, email, aud, role) values ('18000000-0000-4000-8000-000000000001', 'e3@test.local', 'authenticated', 'authenticated');
insert into public.reports (id, user_id, name, period_start, period_end) values
  ('18000000-0000-4000-8000-0000000000b1', '18000000-0000-4000-8000-000000000001', 'A', '2026-12-01', '2026-12-31'),
  ('18000000-0000-4000-8000-0000000000b2', '18000000-0000-4000-8000-000000000001', 'B', '2026-12-01', '2026-12-31');
create function pg_temp.v(n text) returns int language sql as $$ select version from public.reports where name = n $$;

set local role authenticated;
set local request.jwt.claims to '{"sub":"18000000-0000-4000-8000-000000000001","role":"authenticated"}';
insert into public.expenses (report_id, merchant, transaction_date, currency, total, category, reviewed)
  select '18000000-0000-4000-8000-0000000000b1', 'M' || g, '2026-12-05', 'CAD', 10, 'Other', true from generate_series(1, 3) g;
select is(pg_temp.v('A'), 2, 'adding three expenses at once advances the version once');
update public.expenses set total = 11 where merchant = 'M1';
select is(pg_temp.v('A'), 3, 'editing an expense advances it');
select is(pg_temp.v('B'), 1, 'other reports are untouched');
select throws_ok($$ select public.submit_report('18000000-0000-4000-8000-0000000000b1', 2) $$, 'PT409', null, 'submitting the contents seen before the edit is refused');
select is((select status::text from public.reports where name = 'A'), 'draft', 'and the report stays a draft');
update public.expenses set report_id = '18000000-0000-4000-8000-0000000000b2' where merchant = 'M2';
select is(pg_temp.v('A'), 4, 'moving an expense out advances the old report');
select is(pg_temp.v('B'), 2, 'and the new one');
delete from public.expenses where merchant = 'M3';
select is(pg_temp.v('A'), 5, 'deleting an expense advances it');
insert into public.expenses (merchant) values ('loose');
update public.expenses set notes = 'x' where merchant = 'loose';
select is(pg_temp.v('A') + pg_temp.v('B'), 7, 'expenses outside a report change nothing');
select lives_ok($$ delete from public.reports where name = 'B' $$, 'a draft with expenses can still be deleted');
select is((select report_id from public.expenses where merchant = 'M2'), null, 'and its expense is kept, unassigned');
select lives_ok($$ select public.submit_report('18000000-0000-4000-8000-0000000000b1', 5) $$, 'submitting the current contents works');
select throws_like($$ update public.expenses set total = 1 where merchant = 'M1' $$, 'Expense is locked%', 'submitted expenses are still locked');
select throws_ok($$ insert into public.expenses (merchant, total) values ('nan', 'NaN') $$, '23514', null, 'an amount that is not a number is refused');
select lives_ok($$ insert into public.expenses (merchant, total, tax) values ('ok', 5, null) $$, 'blank amounts are still allowed');
select * from finish();
rollback;
