-- 1B: mismatched amounts need a reason before review.
begin;
select plan(9);
insert into auth.users (id, email, aud, role) values ('17000000-0000-4000-8000-000000000001', 'm@test.local', 'authenticated', 'authenticated');
insert into public.reports (id, user_id, name, period_start, period_end) values
  ('17000000-0000-4000-8000-0000000000b1', '17000000-0000-4000-8000-000000000001', 'Dec', '2026-12-01', '2026-12-31');
-- An expense saved before this rule existed
alter table public.expenses disable trigger require_mismatch_reason;
insert into public.expenses (user_id, report_id, merchant, transaction_date, currency, subtotal, total, category, reviewed)
values ('17000000-0000-4000-8000-000000000001', '17000000-0000-4000-8000-0000000000b1', 'Old', '2026-12-02', 'CAD', 10, 99, 'Other', true);
alter table public.expenses enable trigger require_mismatch_reason;

set local role authenticated;
set local request.jwt.claims to '{"sub":"17000000-0000-4000-8000-000000000001","role":"authenticated"}';
create function pg_temp.add(name text, total numeric, reason text default null, reviewed boolean default true) returns void language sql as $$
  insert into public.expenses (merchant, transaction_date, currency, subtotal, tax, tip, discount, total, category, reviewed, mismatch_reason)
  values (name, '2026-12-05', 'CAD', 10, 1.20, 2, 1, total, 'Other', reviewed, reason) $$;
select throws_like($$ select pg_temp.add('bad', 99) $$, 'The amounts don''t add up%', 'the CAD 86.80 discrepancy is refused');
select throws_like($$ select pg_temp.add('blank', 99, '  ') $$, 'The amounts don''t add up%', 'a blank reason doesn''t count');
select lives_ok($$ select pg_temp.add('exact', 12.20) $$, 'an exact match is accepted');
select lives_ok($$ select pg_temp.add('cent', 12.21) $$, 'a one-cent rounding difference is accepted');
select lives_ok($$ select pg_temp.add('explained', 99, 'Deposit included') $$, 'a written reason is accepted');
select lives_ok($$ select pg_temp.add('unread', 99, null, false) $$, 'unreviewed expenses are not blocked');
select lives_ok($$ insert into public.expenses (merchant, transaction_date, currency, total, category, reviewed) values ('total only', '2026-12-05', 'CAD', 5, 'Other', true) $$,
  'a total without a breakdown is accepted');
select lives_ok($$ update public.expenses set notes = 'x' where merchant = 'Old' $$, 'older records can still be edited');
select throws_like($$ select public.submit_report('17000000-0000-4000-8000-0000000000b1') $$, '1 expense(s) have amounts%', 'but must be explained before submission');
select * from finish();
rollback;
