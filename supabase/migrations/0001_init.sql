-- =============================================================================
-- Sabari.Ink Merchant Management System — initial schema
-- Run this in the Supabase SQL Editor (or via `supabase db push`).
-- =============================================================================

create extension if not exists "pgcrypto";

-- -----------------------------------------------------------------------------
-- Utility: keep updated_at fresh
-- -----------------------------------------------------------------------------
create or replace function public.touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- =============================================================================
-- profiles  (one row per Supabase Auth user)
-- Section 3: role is present from day one so adding staff later is a
-- permissions change, not a schema change.
-- =============================================================================
create table if not exists public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  email       text,
  full_name   text,
  role        text not null default 'staff' check (role in ('admin', 'staff')),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

drop trigger if exists profiles_touch on public.profiles;
create trigger profiles_touch
  before update on public.profiles
  for each row execute function public.touch_updated_at();

-- First account to ever sign up becomes the admin; everyone after is staff.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  assigned_role text;
begin
  select case when exists (select 1 from public.profiles) then 'staff' else 'admin' end
    into assigned_role;

  insert into public.profiles (id, email, full_name, role)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data ->> 'full_name', split_part(new.email, '@', 1)),
    assigned_role
  )
  on conflict (id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Role check helper. security definer so policies can read profiles without
-- recursing through profiles' own RLS.
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'admin'
  );
$$;

-- RLS can grant or deny a whole row but not a single column, so the rule that
-- "only an admin may change a role" is enforced here. Without this, a staff
-- account could edit its own profile row and promote itself.
create or replace function public.guard_profile_role()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.role is distinct from old.role then
    if not public.is_admin() then
      raise exception 'Only an admin can change a role'
        using errcode = 'insufficient_privilege';
    end if;

    -- Never leave the business without an admin.
    if old.role = 'admin' and new.role <> 'admin'
       and (select count(*) from public.profiles where role = 'admin') <= 1 then
      raise exception 'There must always be at least one admin'
        using errcode = 'insufficient_privilege';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists profiles_guard_role on public.profiles;
create trigger profiles_guard_role
  before update on public.profiles
  for each row execute function public.guard_profile_role();

-- =============================================================================
-- app_settings  (single row — the tunable numbers from Sections 4.7 and 4.8)
-- =============================================================================
create table if not exists public.app_settings (
  id                        boolean primary key default true check (id),
  business_name             text    not null default 'Sabari.Ink',
  feedback_after_days       integer not null default 7  check (feedback_after_days  > 0), -- N
  reorder_nudge_after_days  integer not null default 45 check (reorder_nudge_after_days > 0), -- Y
  payment_overdue_days      integer not null default 15 check (payment_overdue_days > 0),
  currency_symbol           text    not null default '₹',
  updated_at                timestamptz not null default now()
);

insert into public.app_settings (id) values (true) on conflict (id) do nothing;

drop trigger if exists app_settings_touch on public.app_settings;
create trigger app_settings_touch
  before update on public.app_settings
  for each row execute function public.touch_updated_at();

-- =============================================================================
-- merchants
-- =============================================================================
create table if not exists public.merchants (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  address     text,
  mobile      text,
  email       text,
  notes       text,
  is_active   boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create index if not exists merchants_name_idx      on public.merchants (lower(name));
create index if not exists merchants_is_active_idx on public.merchants (is_active);

drop trigger if exists merchants_touch on public.merchants;
create trigger merchants_touch
  before update on public.merchants
  for each row execute function public.touch_updated_at();

-- =============================================================================
-- products
-- Discontinue is a flag, never a delete (Section 4.2).
-- =============================================================================
create table if not exists public.products (
  id              uuid primary key default gen_random_uuid(),
  name            text not null,
  sku             text unique,
  current_price   numeric(12, 2) not null default 0 check (current_price >= 0),
  is_discontinued boolean not null default false,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create index if not exists products_name_idx on public.products (lower(name));

drop trigger if exists products_touch on public.products;
create trigger products_touch
  before update on public.products
  for each row execute function public.touch_updated_at();

-- =============================================================================
-- orders
-- =============================================================================
create table if not exists public.orders (
  id            uuid primary key default gen_random_uuid(),
  merchant_id   uuid not null references public.merchants (id) on delete restrict,
  order_date    date not null default current_date,
  delivery_date date,
  status        text not null default 'placed' check (status in ('placed', 'delivered', 'cancelled')),
  total_value   numeric(12, 2) not null default 0 check (total_value >= 0),
  notes         text,
  created_by    uuid references public.profiles (id) on delete set null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  -- A delivered order must carry the date it was delivered on.
  constraint orders_delivered_needs_date
    check (status <> 'delivered' or delivery_date is not null)
);

create index if not exists orders_merchant_idx on public.orders (merchant_id);
create index if not exists orders_status_idx   on public.orders (status);
create index if not exists orders_date_idx     on public.orders (order_date desc);

drop trigger if exists orders_touch on public.orders;
create trigger orders_touch
  before update on public.orders
  for each row execute function public.touch_updated_at();

-- =============================================================================
-- order_items
-- price_at_order_time is a snapshot; later catalog price changes never rewrite
-- history (Section 3).
-- =============================================================================
create table if not exists public.order_items (
  id                  uuid primary key default gen_random_uuid(),
  order_id            uuid not null references public.orders (id) on delete cascade,
  product_id          uuid references public.products (id) on delete set null,
  product_name        text not null,               -- snapshot, survives product deletion
  quantity            numeric(12, 2) not null check (quantity > 0),
  price_at_order_time numeric(12, 2) not null check (price_at_order_time >= 0),
  created_at          timestamptz not null default now()
);

create index if not exists order_items_order_idx   on public.order_items (order_id);
create index if not exists order_items_product_idx on public.order_items (product_id);

-- Keep orders.total_value authoritative: recompute from the line items on any
-- item change, so the stored total can never drift from the rows behind it.
create or replace function public.sync_order_total()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  target_order uuid;
begin
  if tg_op = 'DELETE' then
    target_order := old.order_id;
  else
    target_order := new.order_id;
  end if;

  update public.orders o
     set total_value = coalesce(
           (select sum(oi.quantity * oi.price_at_order_time)
              from public.order_items oi
             where oi.order_id = target_order), 0)
   where o.id = target_order;
  return null;
end;
$$;

drop trigger if exists order_items_sync_total on public.order_items;
create trigger order_items_sync_total
  after insert or update or delete on public.order_items
  for each row execute function public.sync_order_total();

-- Once delivered, an order is locked: line items are frozen (Section 4.3).
create or replace function public.guard_locked_order_items()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  target_order uuid;
  order_status text;
begin
  if tg_op = 'DELETE' then
    target_order := old.order_id;
  else
    target_order := new.order_id;
  end if;

  -- On a cascading delete the parent order row is already gone, which leaves
  -- order_status null — that path is allowed through deliberately.
  select status into order_status
    from public.orders
   where id = target_order;

  if order_status in ('delivered', 'cancelled') then
    raise exception 'Order is % and can no longer be edited', order_status
      using errcode = 'check_violation';
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

drop trigger if exists order_items_guard on public.order_items;
create trigger order_items_guard
  before insert or update or delete on public.order_items
  for each row execute function public.guard_locked_order_items();

-- Once delivered, the delivery date and status become read-only (Section 4.3).
create or replace function public.guard_delivered_order()
returns trigger
language plpgsql
as $$
begin
  if old.status = 'delivered' and new.status is distinct from 'delivered' then
    raise exception 'A delivered order cannot change status'
      using errcode = 'check_violation';
  end if;

  if old.status = 'delivered' and new.delivery_date is distinct from old.delivery_date then
    raise exception 'The delivery date of a delivered order is read-only'
      using errcode = 'check_violation';
  end if;

  -- Stamp the delivery date automatically the moment an order is delivered.
  if new.status = 'delivered' and old.status <> 'delivered' and new.delivery_date is null then
    new.delivery_date := current_date;
  end if;

  return new;
end;
$$;

drop trigger if exists orders_guard_delivered on public.orders;
create trigger orders_guard_delivered
  before update on public.orders
  for each row execute function public.guard_delivered_order();

-- =============================================================================
-- payments
-- Many rows per order — partial payments are just multiple rows (Section 4.4).
-- =============================================================================
create table if not exists public.payments (
  id           uuid primary key default gen_random_uuid(),
  order_id     uuid not null references public.orders (id) on delete cascade,
  amount       numeric(12, 2) not null check (amount > 0),
  payment_date date not null default current_date,
  method       text,
  note         text,
  recorded_by  uuid references public.profiles (id) on delete set null,
  created_at   timestamptz not null default now()
);

create index if not exists payments_order_idx on public.payments (order_id);
create index if not exists payments_date_idx  on public.payments (payment_date desc);

-- =============================================================================
-- messages_log
-- =============================================================================
create table if not exists public.messages_log (
  id             uuid primary key default gen_random_uuid(),
  merchant_id    uuid not null references public.merchants (id) on delete cascade,
  order_id       uuid references public.orders (id) on delete set null,
  type           text not null check (type in ('delivery_notice', 'reminder', 'feedback_request', 'reorder_nudge')),
  subject        text,
  content        text not null,
  to_email       text,
  amount_at_send numeric(12, 2),   -- amount owed at the moment we sent (Section 4.6)
  sent_at        timestamptz not null default now(),
  sent_by        uuid references public.profiles (id) on delete set null
);

create index if not exists messages_merchant_idx on public.messages_log (merchant_id);
create index if not exists messages_order_idx    on public.messages_log (order_id);
create index if not exists messages_type_idx     on public.messages_log (type);
create index if not exists messages_sent_at_idx  on public.messages_log (sent_at desc);

-- =============================================================================
-- Derived views. Payment status is calculated, never stored (Section 4.4).
-- security_invoker keeps each caller's RLS in force through the view.
-- =============================================================================
create or replace view public.order_balances
with (security_invoker = on) as
select
  o.id,
  o.merchant_id,
  m.name  as merchant_name,
  m.email as merchant_email,
  o.order_date,
  o.delivery_date,
  o.status,
  o.total_value,
  o.notes,
  o.created_by,
  o.created_at,
  coalesce(p.total_paid, 0)                    as total_paid,
  o.total_value - coalesce(p.total_paid, 0)    as balance_due,
  case
    when coalesce(p.total_paid, 0) <= 0             then 'Unpaid'
    when coalesce(p.total_paid, 0) < o.total_value  then 'Partially Paid'
    else 'Fully Paid'
  end                                          as payment_status,
  fr.sent_at                                   as feedback_requested_at
from public.orders o
join public.merchants m on m.id = o.merchant_id
left join lateral (
  select sum(amount) as total_paid
    from public.payments
   where order_id = o.id
) p on true
left join lateral (
  select min(sent_at) as sent_at
    from public.messages_log
   where order_id = o.id and type = 'feedback_request'
) fr on true;

create or replace view public.merchant_summaries
with (security_invoker = on) as
select
  m.id,
  m.name,
  m.address,
  m.mobile,
  m.email,
  m.notes,
  m.is_active,
  m.created_at,
  coalesce(o.order_count, 0)   as order_count,
  o.last_order_date,
  coalesce(o.lifetime_value, 0) as lifetime_value,
  coalesce(o.outstanding, 0)    as outstanding_balance
from public.merchants m
left join lateral (
  select
    count(*)                                             as order_count,
    max(ob.order_date)                                   as last_order_date,
    sum(ob.total_value)                                  as lifetime_value,
    sum(case when ob.status <> 'cancelled' then ob.balance_due else 0 end) as outstanding
  from public.order_balances ob
  where ob.merchant_id = m.id
) o on true;

-- =============================================================================
-- Row Level Security
-- Everyone signed in can read and record day-to-day work. Destructive and
-- historical-record changes are admin-only (Section 6).
-- =============================================================================
alter table public.profiles     enable row level security;
alter table public.app_settings enable row level security;
alter table public.merchants    enable row level security;
alter table public.products     enable row level security;
alter table public.orders       enable row level security;
alter table public.order_items  enable row level security;
alter table public.payments     enable row level security;
alter table public.messages_log enable row level security;

-- profiles ---------------------------------------------------------------
drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles
  for select to authenticated using (true);

drop policy if exists profiles_update_self on public.profiles;
create policy profiles_update_self on public.profiles
  for update to authenticated
  using (id = auth.uid() or public.is_admin())
  with check (id = auth.uid() or public.is_admin());

-- app_settings -----------------------------------------------------------
drop policy if exists settings_select on public.app_settings;
create policy settings_select on public.app_settings
  for select to authenticated using (true);

drop policy if exists settings_update on public.app_settings;
create policy settings_update on public.app_settings
  for update to authenticated using (public.is_admin()) with check (public.is_admin());

-- merchants --------------------------------------------------------------
drop policy if exists merchants_select on public.merchants;
create policy merchants_select on public.merchants
  for select to authenticated using (true);

drop policy if exists merchants_insert on public.merchants;
create policy merchants_insert on public.merchants
  for insert to authenticated with check (true);

drop policy if exists merchants_update on public.merchants;
create policy merchants_update on public.merchants
  for update to authenticated using (true) with check (true);

drop policy if exists merchants_delete on public.merchants;
create policy merchants_delete on public.merchants
  for delete to authenticated using (public.is_admin());

-- products ---------------------------------------------------------------
drop policy if exists products_select on public.products;
create policy products_select on public.products
  for select to authenticated using (true);

drop policy if exists products_insert on public.products;
create policy products_insert on public.products
  for insert to authenticated with check (true);

drop policy if exists products_update on public.products;
create policy products_update on public.products
  for update to authenticated using (true) with check (true);

drop policy if exists products_delete on public.products;
create policy products_delete on public.products
  for delete to authenticated using (public.is_admin());

-- orders -----------------------------------------------------------------
drop policy if exists orders_select on public.orders;
create policy orders_select on public.orders
  for select to authenticated using (true);

drop policy if exists orders_insert on public.orders;
create policy orders_insert on public.orders
  for insert to authenticated with check (true);

drop policy if exists orders_update on public.orders;
create policy orders_update on public.orders
  for update to authenticated using (true) with check (true);

drop policy if exists orders_delete on public.orders;
create policy orders_delete on public.orders
  for delete to authenticated using (public.is_admin());

-- order_items ------------------------------------------------------------
drop policy if exists order_items_select on public.order_items;
create policy order_items_select on public.order_items
  for select to authenticated using (true);

drop policy if exists order_items_write on public.order_items;
create policy order_items_write on public.order_items
  for all to authenticated using (true) with check (true);

-- payments ---------------------------------------------------------------
drop policy if exists payments_select on public.payments;
create policy payments_select on public.payments
  for select to authenticated using (true);

drop policy if exists payments_insert on public.payments;
create policy payments_insert on public.payments
  for insert to authenticated with check (true);

-- Editing or removing a recorded payment is an admin action.
drop policy if exists payments_update on public.payments;
create policy payments_update on public.payments
  for update to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists payments_delete on public.payments;
create policy payments_delete on public.payments
  for delete to authenticated using (public.is_admin());

-- messages_log -----------------------------------------------------------
drop policy if exists messages_select on public.messages_log;
create policy messages_select on public.messages_log
  for select to authenticated using (true);

drop policy if exists messages_insert on public.messages_log;
create policy messages_insert on public.messages_log
  for insert to authenticated with check (true);

drop policy if exists messages_delete on public.messages_log;
create policy messages_delete on public.messages_log
  for delete to authenticated using (public.is_admin());

-- =============================================================================
-- Grants
-- Supabase's default privileges normally cover this, but stating it explicitly
-- means the script also works on a project where those defaults were changed.
-- RLS above is what actually decides who sees which rows.
-- =============================================================================
grant usage on schema public to anon, authenticated;

grant select, insert, update, delete on
  public.profiles,
  public.app_settings,
  public.merchants,
  public.products,
  public.orders,
  public.order_items,
  public.payments,
  public.messages_log
to authenticated;

grant select on public.order_balances, public.merchant_summaries to authenticated;

grant execute on function public.is_admin() to authenticated;
