-- 1C: December report boundaries.
begin;
select plan(5);
-- Every sample expense gets a factory, which submitting requires (see 09)
alter table public.expenses alter column factory set default 'Factory 1';
insert into auth.users (id, email, aud, role) values ('16000000-0000-4000-8000-000000000001', 'd@test.local', 'authenticated', 'authenticated');
insert into public.reports (id, user_id, name, period_start, period_end) values
  ('16000000-0000-4000-8000-0000000000b1', '16000000-0000-4000-8000-000000000001', 'Dec', '2026-12-01', '2026-12-31');
insert into public.expenses (user_id, report_id, merchant, transaction_date, currency, total, category, reviewed)
  select '16000000-0000-4000-8000-000000000001', '16000000-0000-4000-8000-0000000000b1', d::text, d, 'CAD', 1, 'Other', true
  from unnest(array['2026-11-30','2026-12-01','2026-12-31','2027-01-01']::date[]) d;
set local role authenticated;
set local request.jwt.claims to '{"sub":"16000000-0000-4000-8000-000000000001","role":"authenticated"}';
select throws_like($$ select public.submit_report('16000000-0000-4000-8000-0000000000b1') $$, '2 expense(s) are dated outside%', 'Nov 30 and Jan 1 block submission');
update public.expenses set report_id = null where merchant = '2026-11-30';
select throws_like($$ select public.submit_report('16000000-0000-4000-8000-0000000000b1') $$, '1 expense(s) are dated outside%', 'Jan 1 alone still blocks it');
update public.expenses set report_id = null where merchant = '2027-01-01';
update public.reports set period_end = '2026-12-30';
select throws_like($$ select public.submit_report('16000000-0000-4000-8000-0000000000b1') $$, '1 expense(s) are dated outside%', 'shortening the period is caught');
update public.reports set period_end = '2026-12-31';
select lives_ok($$ select public.submit_report('16000000-0000-4000-8000-0000000000b1') $$, 'Dec 1 and Dec 31 are accepted');
select is((select count(*) from public.expenses where report_id is not null), 2::bigint, 'only the December expenses are in it');
select * from finish();
rollback;
