-- Stage 3: editable categories and factories.
begin;
select plan(22);
insert into auth.users (id, email, aud, role) values
  ('19000000-0000-4000-8000-00000000000a', 's3-admin@test.local', 'authenticated', 'authenticated'),
  ('19000000-0000-4000-8000-000000000001', 's3@test.local', 'authenticated', 'authenticated');
update public.profiles set role = 'admin' where id = '19000000-0000-4000-8000-00000000000a';
insert into public.reports (id, user_id, name, period_start, period_end) values
  ('19000000-0000-4000-8000-0000000000b1', '19000000-0000-4000-8000-000000000001', 'S3', '2026-12-01', '2026-12-31');
insert into public.expenses (user_id, report_id, merchant, transaction_date, currency, total, category, reviewed) values
  ('19000000-0000-4000-8000-000000000001', '19000000-0000-4000-8000-0000000000b1', 'Old', '2026-12-05', 'CAD', 5, 'Meals', true);

select is((select count(*) from public.categories where code in ('Meals','Travel','Office Supplies','Other')), 4::bigint, 'the original categories are kept');
select is((select factory from public.expenses where merchant = 'Old'), null, 'existing expenses are not given a factory');

set local role authenticated;
set local request.jwt.claims to '{"sub":"19000000-0000-4000-8000-000000000001","role":"authenticated"}';
select cmp_ok((select count(*) from public.categories), '>=', 8::bigint, 'members can read the categories');
select cmp_ok((select count(*) from public.factories), '>=', 3::bigint, 'and the factories');
select throws_ok($$ insert into public.categories (code, name) values ('X', 'X') $$, '42501', null, 'members cannot add categories');
select results_eq($$ with u as (update public.factories set name = 'Mine' returning 1) select count(*)::int from u $$, $$ values (0) $$, 'members cannot rename factories');
select throws_like($$ select public.submit_report('19000000-0000-4000-8000-0000000000b1') $$, '1 expense(s) have no factory%', 'a report cannot be submitted while an expense has no factory');
select lives_ok($$ update public.expenses set factory = 'Factory 1', category = 'Capital Expenditure' where merchant = 'Old' $$, 'members can choose a factory and a new category');
select throws_ok($$ update public.expenses set factory = 'Nowhere' where merchant = 'Old' $$, '23503', null, 'an unknown factory is refused');
select throws_ok($$ update public.expenses set category = 'Nonsense' where merchant = 'Old' $$, '23503', null, 'an unknown category is refused');

set local request.jwt.claims to '{"sub":"19000000-0000-4000-8000-00000000000a","role":"authenticated"}';
select lives_ok($$ insert into public.categories (code, name) values ('Utilities', 'Utilities') $$, 'admins can add a category');
select throws_ok($$ insert into public.categories (code, name) values ('u2', 'utilities') $$, '23505', null, 'names must be unique, ignoring case');
select throws_ok($$ insert into public.factories (code, name) values ('blank', '  ') $$, '23514', null, 'names cannot be blank');
select throws_ok($$ update public.factories set code = 'F' where code = 'Factory 1' $$, '42501', null, 'codes never change');
select throws_ok($$ delete from public.categories where code = 'Utilities' $$, '42501', null, 'nothing is deleted, only turned off');
update public.categories set active = false where code = 'Travel';
update public.factories set active = false where code = 'Factory 1';

set local request.jwt.claims to '{"sub":"19000000-0000-4000-8000-000000000001","role":"authenticated"}';
select throws_like($$ update public.expenses set category = 'Travel' where merchant = 'Old' $$, '%no longer in use%', 'a category that was turned off cannot be chosen');
select lives_ok($$ update public.expenses set notes = 'still editable' where merchant = 'Old' $$, 'expenses already using a factory that was turned off still work');
select lives_ok($$ select public.submit_report('19000000-0000-4000-8000-0000000000b1') $$, 'and can be submitted');

set local request.jwt.claims to '{"sub":"19000000-0000-4000-8000-00000000000a","role":"authenticated"}';
select lives_ok($$ update public.factories set name = 'Surrey Plant' where code = 'Factory 1' $$, 'a factory can be renamed even when a submitted report uses it');
select is((select f.name from public.expenses e join public.factories f on f.code = e.factory where e.merchant = 'Old'), 'Surrey Plant', 'and the new name shows on that expense');
select is((select version from public.reports where id = '19000000-0000-4000-8000-0000000000b1'), 5, 'without counting as a change to the report');

set local role anon;
select throws_ok($$ select * from public.categories $$, '42501', null, 'signed-out users cannot read the lists');
select * from finish();
rollback;
