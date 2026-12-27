-- =============================================================================
-- Fictional development seed data — LOCAL DEVELOPMENT ONLY.
-- Loaded automatically by `supabase db reset`. Never run against production.
--
-- Sign-in accounts (password for all: Password123!)
--   alex.admin@example.com   — admin
--   maria.member@example.com — member
--   sam.member@example.com   — member
-- =============================================================================

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  confirmation_token, email_change, email_change_token_new, recovery_token
)
select
  '00000000-0000-0000-0000-000000000000', u.id, 'authenticated', 'authenticated', u.email,
  extensions.crypt('Password123!', extensions.gen_salt('bf')), now(),
  '{"provider":"email","providers":["email"]}'::jsonb,
  jsonb_build_object('full_name', u.full_name), now(), now(), '', '', '', ''
from (values
  ('11111111-1111-4111-8111-111111111111'::uuid, 'alex.admin@example.com',   'Alex Rivera'),
  ('22222222-2222-4222-8222-222222222222'::uuid, 'maria.member@example.com', 'Maria Chen'),
  ('33333333-3333-4333-8333-333333333333'::uuid, 'sam.member@example.com',   'Sam Okafor')
) as u(id, email, full_name);

insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
select gen_random_uuid(), id, id::text,
       jsonb_build_object('sub', id::text, 'email', email, 'email_verified', true),
       'email', now(), now(), now()
from auth.users
where id in (
  '11111111-1111-4111-8111-111111111111',
  '22222222-2222-4222-8222-222222222222',
  '33333333-3333-4333-8333-333333333333'
);

-- Profiles are created by the on_auth_user trigger. Promote the admin:
update public.profiles set role = 'admin' where id = '11111111-1111-4111-8111-111111111111';

-- Reports start as drafts; statuses are applied after expenses are added,
-- following the same transitions the app uses (draft -> submitted -> approved/rejected).
insert into public.reports (id, user_id, name, description, period_start, period_end)
values
  ('aaaaaaa1-0000-4000-8000-000000000001', '22222222-2222-4222-8222-222222222222',
   'Client visit — Toronto', 'Two-day client workshop', '2026-11-02', '2026-11-04'),
  ('aaaaaaa1-0000-4000-8000-000000000002', '22222222-2222-4222-8222-222222222222',
   'November office supplies', null, '2026-11-01', '2026-11-30'),
  ('aaaaaaa1-0000-4000-8000-000000000003', '33333333-3333-4333-8333-333333333333',
   'Conference — Seattle', 'Annual industry conference', '2026-11-16', '2026-11-19'),
  ('aaaaaaa1-0000-4000-8000-000000000004', '33333333-3333-4333-8333-333333333333',
   'December travel', null, '2026-12-01', '2026-12-31');

-- Expenses (manual entries — no receipt files are seeded)
insert into public.expenses (user_id, report_id, merchant, transaction_date, currency, subtotal, tax, tip, discount, total, category, business_purpose, notes, reviewed)
values
  -- Maria — approved Toronto trip (CAD)
  ('22222222-2222-4222-8222-222222222222', 'aaaaaaa1-0000-4000-8000-000000000001', 'Maple Leaf Air',       '2026-11-02', 'CAD', 412.00, 53.56, null, null, 465.56, 'Travel', 'Flight to client workshop', null, true),
  ('22222222-2222-4222-8222-222222222222', 'aaaaaaa1-0000-4000-8000-000000000001', 'Harbourfront Hotel',   '2026-11-02', 'CAD', 378.00, 49.14, null, null, 427.14, 'Travel', 'Two nights, client workshop', null, true),
  ('22222222-2222-4222-8222-222222222222', 'aaaaaaa1-0000-4000-8000-000000000001', 'Queen St. Bistro',     '2026-11-03', 'CAD',  86.40, 11.23, 15.00, null, 112.63, 'Meals', 'Dinner with client team', null, true),
  -- Maria — submitted supplies report (CAD + USD to show per-currency totals)
  ('22222222-2222-4222-8222-222222222222', 'aaaaaaa1-0000-4000-8000-000000000002', 'Paper & Pen Co.',      '2026-11-08', 'CAD',  54.20,  7.05, null, 5.00,  56.25, 'Office Supplies', 'Notebooks and pens for the team', null, true),
  ('22222222-2222-4222-8222-222222222222', 'aaaaaaa1-0000-4000-8000-000000000002', 'Deskworks Online',     '2026-11-21', 'USD', 129.99,  0.00, null, null, 129.99, 'Office Supplies', 'Monitor stand', 'Shipped from US', true),
  -- Maria — unassigned expense and one awaiting review
  ('22222222-2222-4222-8222-222222222222', null, 'Corner Coffee',         '2026-12-10', 'CAD',   9.50,  0.48, 1.50, null,  11.48, 'Meals', 'Coffee with candidate', null, true),
  ('22222222-2222-4222-8222-222222222222', null, 'City Parking',          '2026-12-14', 'CAD',  null,  null, null, null,  18.00, 'Travel', null, null, false),
  -- Sam — rejected Seattle conference (USD)
  ('33333333-3333-4333-8333-333333333333', 'aaaaaaa1-0000-4000-8000-000000000003', 'Cascade Airlines',     '2026-11-16', 'USD', 289.00, 21.40, null, null, 310.40, 'Travel', 'Flight to conference', null, true),
  ('33333333-3333-4333-8333-333333333333', 'aaaaaaa1-0000-4000-8000-000000000003', 'Pike Place Grill',     '2026-11-18', 'USD', 240.00, 24.48, 45.00, null, 309.48, 'Meals', null, 'Team dinner', true),
  -- Sam — draft December travel
  ('33333333-3333-4333-8333-333333333333', 'aaaaaaa1-0000-4000-8000-000000000004', 'Northline Rail',       '2026-12-03', 'CAD',  64.00,  3.20, null, null,  67.20, 'Travel', 'Train to Vancouver office', null, true);

-- Factories. The two expenses that aren't in a report are left without one.
update public.expenses set factory = case user_id when '22222222-2222-4222-8222-222222222222' then 'Factory 1' else 'Factory 2' end
 where report_id is not null;

-- Apply report statuses
update public.reports set status = 'submitted', submitted_at = now() - interval '20 days'
 where id = 'aaaaaaa1-0000-4000-8000-000000000001';
update public.reports set status = 'submitted', submitted_at = now() - interval '2 days'
 where id = 'aaaaaaa1-0000-4000-8000-000000000002';
update public.reports set status = 'submitted', submitted_at = now() - interval '6 days'
 where id = 'aaaaaaa1-0000-4000-8000-000000000003';

update public.reports
   set status = 'approved', decided_at = now() - interval '18 days',
       decided_by = '11111111-1111-4111-8111-111111111111'
 where id = 'aaaaaaa1-0000-4000-8000-000000000001';

update public.reports
   set status = 'rejected', decided_at = now() - interval '5 days',
       decided_by = '11111111-1111-4111-8111-111111111111',
       feedback = 'Please add the business purpose for the team dinner on Nov 18.'
 where id = 'aaaaaaa1-0000-4000-8000-000000000003';

-- Submitted reports keep a snapshot of the employee's name
update public.reports r set employee_name = p.full_name
  from public.profiles p where p.id = r.user_id and r.status <> 'draft';
