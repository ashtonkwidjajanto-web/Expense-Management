-- Bulk adding is all-or-nothing and respects ownership.
begin;
select plan(7);
insert into auth.users (id, email, aud, role) values
  ('15000000-0000-4000-8000-000000000001', 'b1@test.local', 'authenticated', 'authenticated'),
  ('15000000-0000-4000-8000-000000000002', 'b2@test.local', 'authenticated', 'authenticated');
insert into public.expenses (user_id, merchant) select '15000000-0000-4000-8000-000000000001', 'M' || g from generate_series(1, 1500) g;
insert into public.expenses (user_id, merchant) values ('15000000-0000-4000-8000-000000000002', 'Other');
create temp table picked as select id, version, user_id from public.expenses where user_id::text like '15000000%';
grant select on picked to authenticated;

set local role authenticated;
set local request.jwt.claims to '{"sub":"15000000-0000-4000-8000-000000000001","role":"authenticated"}';
select throws_ok($$ select public.create_report_with_expenses('X', null, '2026-12-01', '2026-12-31', array_agg(id), array_agg(version)) from picked $$,
  'PT409', null, 'another user''s expense makes the whole request fail');
select is((select count(*) from public.reports), 0::bigint, 'and no empty report is left behind');
select lives_ok($$ select public.create_report_with_expenses('Y', null, '2026-12-01', '2026-12-31', array_agg(id), array_agg(version))
  from picked where user_id = auth.uid() $$, '1,500 expenses can be added at once');
select is((select count(*) from public.expenses where report_id is not null), 1500::bigint, 'and all of them are in the report');
select throws_ok($$ select public.add_expenses_to_report((select id from public.reports), array_agg(id), array_agg(version)) from picked where user_id = auth.uid() $$,
  'PT409', null, 'an outdated selection is refused');
select throws_ok($$ select public.add_expenses_to_report((select id from public.reports), '{}', '{}') $$, 'P0001', null, 'an empty selection is refused');
set local role anon;
select throws_ok($$ select public.add_expenses_to_report(gen_random_uuid(), '{}', '{}') $$, '42501', null, 'signed-out users cannot call it');
select * from finish();
rollback;
