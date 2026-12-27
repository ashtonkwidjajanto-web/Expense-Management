-- Stage 3: procurement categories and factories, editable by administrators.
-- Each expense has one category and one factory. `code` is permanent and is what
-- expenses store; `name` is what people see and can be changed at any time.
-- Existing expenses keep their category and are left without a factory.

create table public.categories (
  code        text primary key check (char_length(btrim(code)) between 1 and 60),
  name        text not null check (char_length(btrim(name)) between 1 and 60),
  description text not null default '' check (char_length(description) <= 200),
  active      boolean not null default true,
  sort        int not null default 500
);
create table public.factories (like public.categories including all);
create unique index categories_name_unique on public.categories (lower(btrim(name)));
create unique index factories_name_unique on public.factories (lower(btrim(name)));

insert into public.categories (code, name, description, sort) values
  ('Capital Expenditure', 'Capital Expenditure', 'Machinery, buildings and other long-term assets', 10),
  ('Materials', 'Materials', 'Raw materials and parts used in production', 20),
  ('Tools & Supplies', 'Tools & Supplies', 'Small tools, spare parts and consumables', 30),
  ('Services', 'Services', 'Contractors, repairs, maintenance and professional fees', 40),
  ('Freight', 'Freight', 'Shipping, delivery and customs', 50),
  ('Travel', 'Travel', '', 60),
  ('Meals', 'Meals', '', 70),
  ('Office Supplies', 'Office Supplies', '', 80),
  ('Other', 'Other', 'Anything that doesn''t fit another category', 900);
insert into public.factories (code, name, description, sort) values
  ('Factory 1', 'Factory 1', '', 10),
  ('Factory 2', 'Factory 2', '', 20),
  ('Factory 3', 'Factory 3', '', 30),
  ('Shared', 'Shared', 'Costs that don''t belong to one factory', 900);

revoke all on public.categories, public.factories from anon, authenticated;
grant select, insert (code, name, description, active, sort), update (name, description, active, sort)
  on public.categories, public.factories to authenticated;
alter table public.categories enable row level security;
alter table public.factories enable row level security;
create policy read_all on public.categories for select to authenticated using (true);
create policy read_all on public.factories for select to authenticated using (true);
create policy admin_add on public.categories for insert to authenticated with check (public.is_admin());
create policy admin_add on public.factories for insert to authenticated with check (public.is_admin());
create policy admin_edit on public.categories for update to authenticated using (public.is_admin());
create policy admin_edit on public.factories for update to authenticated using (public.is_admin());

-- The fixed list of four categories becomes a link to the table.
alter table public.expenses drop constraint expenses_category_check;
alter table public.expenses add constraint expenses_category_fkey foreign key (category) references public.categories (code);
alter table public.expenses add column factory text constraint expenses_factory_fkey references public.factories (code);
create index expenses_factory_idx on public.expenses (factory);
grant insert (factory), update (factory) on public.expenses to authenticated;

-- An entry that was turned off can't be newly chosen, but stays valid where it's used.
create function public.check_lists() returns trigger language plpgsql set search_path = '' as $$
begin
  if (tg_op = 'INSERT' or new.category is distinct from old.category)
     and exists (select 1 from public.categories where code = new.category and not active) then
    raise exception 'That category is no longer in use. Choose another one.';
  end if;
  if (tg_op = 'INSERT' or new.factory is distinct from old.factory)
     and exists (select 1 from public.factories where code = new.factory and not active) then
    raise exception 'That factory is no longer in use. Choose another one.';
  end if;
  return new;
end $$;
create trigger check_lists before insert or update on public.expenses
  for each row execute function public.check_lists();

-- Same as 0006, plus: every expense needs a factory before its report is submitted.
create or replace function public.submit_report(p_id uuid, p_version int default null)
returns void language plpgsql security definer set search_path = '' as $$
declare r public.reports; n int;
begin
  select * into r from public.reports
    where id = p_id and user_id = auth.uid() and status in ('draft','rejected') for update;
  if not found then raise exception 'Report cannot be submitted'; end if;
  if r.version <> p_version then
    raise exception 'This report changed since you opened it. Check the latest version and try again.' using errcode = 'PT409';
  end if;
  if not exists (select 1 from public.expenses where report_id = p_id)
     or exists (select 1 from public.expenses where report_id = p_id and not reviewed) then
    raise exception 'Add at least one expense and review them all';
  end if;
  select count(*) into n from public.expenses
    where report_id = p_id and (transaction_date < r.period_start or transaction_date > r.period_end);
  if n > 0 then
    raise exception '% expense(s) are dated outside the reporting period. Remove them or change the period.', n;
  end if;
  select count(*) into n from public.expenses e where e.report_id = p_id and public.has_unexplained_mismatch(e);
  if n > 0 then
    raise exception '% expense(s) have amounts that don''t add up. Correct them or explain the difference.', n;
  end if;
  select count(*) into n from public.expenses where report_id = p_id and factory is null;
  if n > 0 then
    raise exception '% expense(s) have no factory. Open them and choose one.', n;
  end if;
  update public.reports set status = 'submitted', submitted_at = now(),
    decided_by = null, decided_at = null, feedback = null,
    employee_name = (select full_name from public.profiles where id = auth.uid())
  where id = p_id;
end $$;
