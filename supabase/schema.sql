-- =====================================================================
-- COVENKIN backend schema (Supabase / Postgres)
-- Storefront: public read of active catalogue + settings, order placement
-- through a server-side function (prices, discounts and stock are checked
-- in the database, never trusted from the browser).
-- Admin panel: full control for users whose profile role is 'admin'.
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------
-- Profiles (one per auth user) and the admin check
-- ---------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  full_name text,
  phone text,
  role text not null default 'customer' check (role in ('customer', 'admin')),
  is_blocked boolean not null default false,
  created_at timestamptz not null default now()
);

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles
    where id = (select auth.uid()) and role = 'admin' and not is_blocked
  );
$$;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, email, full_name, phone)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data ->> 'full_name', ''),
    coalesce(new.raw_user_meta_data ->> 'phone', '')
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- The store owner's account (covenkin@gmail.com) becomes the first admin.
-- After an admin exists it does nothing (admins promote others in the panel).
create or replace function public.claim_first_admin()
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  em text;
begin
  if uid is null then
    return false;
  end if;
  if exists (select 1 from public.profiles where role = 'admin') then
    return coalesce((select role = 'admin' from public.profiles where id = uid), false);
  end if;
  select lower(email) into em from auth.users where id = uid;
  if em is distinct from 'covenkin@gmail.com' then
    return false;
  end if;
  insert into public.profiles (id, email) values (uid, em) on conflict (id) do nothing;
  update public.profiles set role = 'admin' where id = uid;
  return true;
end;
$$;

-- Lets the admin screen show "create the first admin" on a fresh install
create or replace function public.admin_exists()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.profiles where role = 'admin');
$$;

-- ---------------------------------------------------------------------
-- Catalogue
-- ---------------------------------------------------------------------
create table if not exists public.categories (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique,           -- matches a storefront page, e.g. 'men-shirts'
  department text not null default 'men'
    check (department in ('men', 'women', 'intimate', 'combos', 'unisex')),
  subcategories text[] not null default '{}',
  description text,
  image_url text,
  sort_order int not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  slug text not null unique,
  description text,
  category_id uuid references public.categories(id) on delete set null,
  subcategory text,
  price numeric(10,2) not null check (price >= 0),
  compare_at_price numeric(10,2) check (compare_at_price is null or compare_at_price >= 0),
  badge text,                            -- e.g. NEW, BESTSELLER
  images text[] not null default '{}',
  sizes text[] not null default '{S,M,L,XL,XXL}',
  colors jsonb not null default '[]',    -- [{ "name": "Jet Black", "hex": "#111111" }]
  stock jsonb not null default '{}',     -- { "S": 10, "M": 4 }
  is_active boolean not null default true,
  is_featured boolean not null default false,
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists products_category_idx on public.products(category_id);

create or replace function public.touch_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin new.updated_at = now(); return new; end; $$;
drop trigger if exists products_touch on public.products;
create trigger products_touch before update on public.products
  for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------
-- Discounts
-- ---------------------------------------------------------------------
create table if not exists public.discounts (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  description text,
  kind text not null default 'percent' check (kind in ('percent', 'fixed')),
  value numeric(10,2) not null check (value > 0),
  min_order numeric(10,2) not null default 0,
  max_uses int,
  used_count int not null default 0,
  starts_at timestamptz,
  ends_at timestamptz,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

-- Check a code without exposing the discounts table
create or replace function public.check_discount(p_code text, p_subtotal numeric)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  d public.discounts%rowtype;
  amount numeric;
begin
  select * into d from public.discounts where upper(code) = upper(trim(p_code));
  if not found or not d.is_active then
    return jsonb_build_object('valid', false, 'message', 'This code is not valid.');
  end if;
  if d.starts_at is not null and now() < d.starts_at then
    return jsonb_build_object('valid', false, 'message', 'This code is not active yet.');
  end if;
  if d.ends_at is not null and now() > d.ends_at then
    return jsonb_build_object('valid', false, 'message', 'This code has expired.');
  end if;
  if d.max_uses is not null and d.used_count >= d.max_uses then
    return jsonb_build_object('valid', false, 'message', 'This code has been fully used.');
  end if;
  if p_subtotal < d.min_order then
    return jsonb_build_object('valid', false, 'message', 'Add ₹' || (d.min_order - p_subtotal) || ' more to use this code.');
  end if;
  amount := case when d.kind = 'percent' then round(p_subtotal * d.value / 100, 2) else least(d.value, p_subtotal) end;
  return jsonb_build_object('valid', true, 'code', d.code, 'amount', amount, 'kind', d.kind, 'value', d.value,
                            'message', case when d.kind = 'percent' then d.value || '% off applied.' else '₹' || d.value || ' off applied.' end);
end;
$$;

-- ---------------------------------------------------------------------
-- Orders
-- ---------------------------------------------------------------------
create sequence if not exists public.order_number_seq start 1001;

create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  order_number text not null unique default ('CK' || nextval('public.order_number_seq')),
  user_id uuid references auth.users(id) on delete set null,
  customer_name text not null,
  email text,
  phone text,
  shipping_address jsonb not null default '{}',
  items jsonb not null default '[]',     -- [{product_id,title,size,color,qty,unit_price,line_total,image}]
  subtotal numeric(10,2) not null default 0,
  discount_code text,
  discount_amount numeric(10,2) not null default 0,
  shipping_fee numeric(10,2) not null default 0,
  total numeric(10,2) not null default 0,
  payment_method text not null default 'card',
  payment_status text not null default 'pending'
    check (payment_status in ('pending', 'paid', 'failed', 'refunded')),
  status text not null default 'placed'
    check (status in ('placed', 'confirmed', 'packed', 'shipped', 'delivered', 'cancelled', 'returned')),
  tracking_number text,
  admin_notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists orders_user_idx on public.orders(user_id);
create index if not exists orders_created_idx on public.orders(created_at desc);
drop trigger if exists orders_touch on public.orders;
create trigger orders_touch before update on public.orders
  for each row execute function public.touch_updated_at();

-- Places an order. Prices, discount and stock come from the database.
-- p_items: [{ "product_id": uuid, "size": "M", "color": "Jet Black", "qty": 1 }]
create or replace function public.place_order(
  p_customer jsonb,
  p_items jsonb,
  p_discount_code text default null,
  p_payment_method text default 'card'
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  it jsonb;
  prod public.products%rowtype;
  qty int;
  sz text;
  line_items jsonb := '[]';
  sub numeric := 0;
  disc jsonb;
  disc_amount numeric := 0;
  ship numeric := 0;
  free_over numeric;
  flat_fee numeric;
  new_order public.orders%rowtype;
  have int;
begin
  if p_items is null or jsonb_array_length(p_items) = 0 then
    raise exception 'Your cart is empty.';
  end if;
  if coalesce(trim(p_customer ->> 'name'), '') = '' then
    raise exception 'Please enter your name.';
  end if;
  if exists (select 1 from public.profiles where id = (select auth.uid()) and is_blocked) then
    raise exception 'This account can''t place orders. Please contact us.';
  end if;

  for it in select * from jsonb_array_elements(p_items) loop
    qty := greatest(1, least(20, coalesce((it ->> 'qty')::int, 1)));
    sz := coalesce(it ->> 'size', '');
    select * into prod from public.products where id = (it ->> 'product_id')::uuid and is_active for update;
    if not found then
      raise exception 'One of the items in your cart is no longer available.';
    end if;
    if prod.stock ? sz then
      have := (prod.stock ->> sz)::int;
      if have < qty then
        raise exception '% (size %) has only % left.', prod.title, sz, have;
      end if;
      update public.products set stock = jsonb_set(stock, array[sz], to_jsonb(have - qty)) where id = prod.id;
    end if;
    sub := sub + prod.price * qty;
    line_items := line_items || jsonb_build_array(jsonb_build_object(
      'product_id', prod.id, 'title', prod.title, 'size', sz, 'color', it ->> 'color',
      'qty', qty, 'unit_price', prod.price, 'line_total', prod.price * qty,
      'image', coalesce(prod.images[1], '')));
  end loop;

  if p_discount_code is not null and trim(p_discount_code) <> '' then
    disc := public.check_discount(p_discount_code, sub);
    if (disc ->> 'valid')::boolean then
      disc_amount := (disc ->> 'amount')::numeric;
      update public.discounts set used_count = used_count + 1 where upper(code) = upper(trim(p_discount_code));
    else
      raise exception '%', disc ->> 'message';
    end if;
  end if;

  select coalesce((value ->> 'free_shipping_over')::numeric, 999), coalesce((value ->> 'shipping_fee')::numeric, 99)
    into free_over, flat_fee
    from public.site_settings where key = 'store';
  free_over := coalesce(free_over, 999);
  flat_fee := coalesce(flat_fee, 99);
  ship := case when (sub - disc_amount) >= free_over then 0 else flat_fee end;

  insert into public.orders (user_id, customer_name, email, phone, shipping_address, items, subtotal,
                             discount_code, discount_amount, shipping_fee, total, payment_method)
  values ((select auth.uid()), trim(p_customer ->> 'name'), p_customer ->> 'email', p_customer ->> 'phone',
          coalesce(p_customer -> 'address', '{}'), line_items, sub,
          nullif(upper(trim(coalesce(p_discount_code, ''))), ''), disc_amount, ship, sub - disc_amount + ship,
          coalesce(p_payment_method, 'card'))
  returning * into new_order;

  return jsonb_build_object('order_number', new_order.order_number, 'total', new_order.total,
                            'subtotal', new_order.subtotal, 'discount', new_order.discount_amount,
                            'shipping', new_order.shipping_fee);
end;
$$;

-- ---------------------------------------------------------------------
-- Messages, subscribers, site settings
-- ---------------------------------------------------------------------
create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  first_name text, last_name text, email text, phone text,
  message text not null,
  status text not null default 'new' check (status in ('new', 'read', 'replied', 'archived')),
  created_at timestamptz not null default now()
);

create table if not exists public.subscribers (
  id uuid primary key default gen_random_uuid(),
  contact text not null unique,          -- email or WhatsApp number
  source text,
  created_at timestamptz not null default now()
);

create table if not exists public.site_settings (
  key text primary key,
  value jsonb not null default '{}',
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.categories enable row level security;
alter table public.products enable row level security;
alter table public.discounts enable row level security;
alter table public.orders enable row level security;
alter table public.messages enable row level security;
alter table public.subscribers enable row level security;
alter table public.site_settings enable row level security;

-- profiles
drop policy if exists "profiles: read own or admin" on public.profiles;
create policy "profiles: read own or admin" on public.profiles for select to authenticated
  using (id = (select auth.uid()) or (select public.is_admin()));
drop policy if exists "profiles: admin update" on public.profiles;
create policy "profiles: admin update" on public.profiles for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));
drop policy if exists "profiles: admin delete" on public.profiles;
create policy "profiles: admin delete" on public.profiles for delete to authenticated
  using ((select public.is_admin()));

-- Customers can edit their own name/phone (not their role) through this function
create or replace function public.update_my_profile(p_full_name text, p_phone text)
returns void language sql security definer set search_path = '' as $$
  update public.profiles set full_name = p_full_name, phone = p_phone where id = (select auth.uid());
$$;

-- categories & products: everyone reads active rows, admins do everything
drop policy if exists "categories: public read" on public.categories;
create policy "categories: public read" on public.categories for select to anon, authenticated
  using (is_active or (select public.is_admin()));
drop policy if exists "categories: admin write" on public.categories;
create policy "categories: admin write" on public.categories for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

drop policy if exists "products: public read" on public.products;
create policy "products: public read" on public.products for select to anon, authenticated
  using (is_active or (select public.is_admin()));
drop policy if exists "products: admin write" on public.products;
create policy "products: admin write" on public.products for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

-- discounts: admin only (customers use check_discount)
drop policy if exists "discounts: admin all" on public.discounts;
create policy "discounts: admin all" on public.discounts for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

-- orders: customers read their own; admins read/update all; inserts only via place_order
drop policy if exists "orders: read own or admin" on public.orders;
create policy "orders: read own or admin" on public.orders for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));
drop policy if exists "orders: admin update" on public.orders;
create policy "orders: admin update" on public.orders for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));
drop policy if exists "orders: admin delete" on public.orders;
create policy "orders: admin delete" on public.orders for delete to authenticated
  using ((select public.is_admin()));

-- messages & subscribers: anyone can submit, admins manage
drop policy if exists "messages: anyone insert" on public.messages;
create policy "messages: anyone insert" on public.messages for insert to anon, authenticated
  with check (length(message) between 1 and 5000);
drop policy if exists "messages: admin all" on public.messages;
create policy "messages: admin all" on public.messages for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

drop policy if exists "subscribers: anyone insert" on public.subscribers;
create policy "subscribers: anyone insert" on public.subscribers for insert to anon, authenticated
  with check (length(contact) between 5 and 200);
drop policy if exists "subscribers: admin all" on public.subscribers;
create policy "subscribers: admin all" on public.subscribers for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

-- settings: public read, admin write
drop policy if exists "settings: public read" on public.site_settings;
create policy "settings: public read" on public.site_settings for select to anon, authenticated using (true);
drop policy if exists "settings: admin write" on public.site_settings;
create policy "settings: admin write" on public.site_settings for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

-- Function permissions
revoke all on function public.place_order(jsonb, jsonb, text, text) from public;
grant execute on function public.place_order(jsonb, jsonb, text, text) to anon, authenticated;
revoke all on function public.check_discount(text, numeric) from public;
grant execute on function public.check_discount(text, numeric) to anon, authenticated;
revoke all on function public.claim_first_admin() from public, anon;
grant execute on function public.claim_first_admin() to authenticated;
revoke all on function public.update_my_profile(text, text) from public, anon;
grant execute on function public.update_my_profile(text, text) to authenticated;
grant execute on function public.admin_exists() to anon, authenticated;
grant execute on function public.is_admin() to anon, authenticated;
revoke execute on function public.handle_new_user() from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- Storage: product & site images (public read, admin upload)
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public)
values ('product-images', 'product-images', true)
on conflict (id) do update set public = true;

drop policy if exists "product images: admin insert" on storage.objects;
create policy "product images: admin insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'product-images' and (select public.is_admin()));
drop policy if exists "product images: admin update" on storage.objects;
create policy "product images: admin update" on storage.objects for update to authenticated
  using (bucket_id = 'product-images' and (select public.is_admin()));
drop policy if exists "product images: admin delete" on storage.objects;
create policy "product images: admin delete" on storage.objects for delete to authenticated
  using (bucket_id = 'product-images' and (select public.is_admin()));
drop policy if exists "product images: admin list" on storage.objects;
create policy "product images: admin list" on storage.objects for select to authenticated
  using (bucket_id = 'product-images' and (select public.is_admin()));

-- ---------------------------------------------------------------------
-- Visitor analytics (Command Center > Performance / Marketing)
-- The store inserts anonymous events; only admins can read them.
-- ---------------------------------------------------------------------
create table if not exists public.events (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  session_id text not null check (length(session_id) between 6 and 64),
  type text not null check (type in ('page_view', 'product_view', 'add_to_cart', 'begin_checkout', 'purchase', 'search', 'signup', 'subscribe')),
  page text check (length(page) <= 120),
  product_id uuid,
  label text check (length(label) <= 200),
  value numeric(12,2),
  referrer text check (length(referrer) <= 300),
  utm_source text check (length(utm_source) <= 100),
  utm_medium text check (length(utm_medium) <= 100),
  utm_campaign text check (length(utm_campaign) <= 100),
  device text check (device in ('mobile', 'tablet', 'desktop'))
);
create index if not exists events_created_idx on public.events (created_at desc);
create index if not exists events_type_created_idx on public.events (type, created_at desc);
alter table public.events enable row level security;
drop policy if exists "events: anyone insert" on public.events;
create policy "events: anyone insert" on public.events for insert to anon, authenticated with check (true);
drop policy if exists "events: admin read" on public.events;
create policy "events: admin read" on public.events for select to authenticated using ((select public.is_admin()));
drop policy if exists "events: admin delete" on public.events;
create policy "events: admin delete" on public.events for delete to authenticated using ((select public.is_admin()));
-- analytics_summary(p_days): see migration "store_analytics_events" (applied to the live project).

-- ---------------------------------------------------------------------------
-- Command Center PIN lock (hashed with bcrypt; 5 wrong tries = 5 min lockout)
-- ---------------------------------------------------------------------------
create table if not exists public.admin_pins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  pin_hash text not null,
  failed int not null default 0,
  locked_until timestamptz,
  updated_at timestamptz not null default now()
);
alter table public.admin_pins enable row level security; -- no policies: only the functions below touch it

create or replace function public.has_admin_pin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.admin_pins where user_id = (select auth.uid()));
$$;

create or replace function public.set_admin_pin(p_new text, p_old text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  row public.admin_pins%rowtype;
  recent boolean;
begin
  if uid is null or not public.is_admin() then raise exception 'Admins only'; end if;
  if p_new !~ '^[0-9]{4,6}$' then raise exception 'The PIN must be 4 to 6 digits.'; end if;
  select * into row from public.admin_pins where user_id = uid;
  if found then
    select coalesce(last_sign_in_at > now() - interval '10 minutes', false) into recent from auth.users where id = uid;
    if not recent and (p_old is null or row.pin_hash <> extensions.crypt(p_old, row.pin_hash)) then
      return jsonb_build_object('ok', false, 'message', 'Your current PIN is wrong.');
    end if;
  end if;
  insert into public.admin_pins (user_id, pin_hash) values (uid, extensions.crypt(p_new, extensions.gen_salt('bf', 8)))
  on conflict (user_id) do update set pin_hash = excluded.pin_hash, failed = 0, locked_until = null, updated_at = now();
  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.verify_admin_pin(p_pin text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  row public.admin_pins%rowtype;
begin
  if uid is null or not public.is_admin() then raise exception 'Admins only'; end if;
  select * into row from public.admin_pins where user_id = uid for update;
  if not found then return jsonb_build_object('ok', false, 'no_pin', true); end if;
  if row.locked_until is not null and row.locked_until > now() then
    return jsonb_build_object('ok', false, 'locked_seconds', ceil(extract(epoch from row.locked_until - now())));
  end if;
  if row.pin_hash = extensions.crypt(coalesce(p_pin, ''), row.pin_hash) then
    update public.admin_pins set failed = 0, locked_until = null where user_id = uid;
    return jsonb_build_object('ok', true);
  end if;
  update public.admin_pins set failed = row.failed + 1,
    locked_until = case when row.failed + 1 >= 5 then now() + interval '5 minutes' else null end
  where user_id = uid;
  return jsonb_build_object('ok', false, 'tries_left', greatest(0, 4 - row.failed),
    'locked_seconds', case when row.failed + 1 >= 5 then 300 else null end);
end;
$$;

revoke all on function public.has_admin_pin(), public.set_admin_pin(text, text), public.verify_admin_pin(text) from public, anon;
grant execute on function public.has_admin_pin(), public.set_admin_pin(text, text), public.verify_admin_pin(text) to authenticated;

-- Live alerts in the Command Center for new orders and messages
do $$ begin
  begin alter publication supabase_realtime add table public.orders; exception when others then null; end;
  begin alter publication supabase_realtime add table public.messages; exception when others then null; end;
end $$;

-- Category banner (the wide picture at the top of a category page). image_url is the card on the Categories page.
alter table public.categories add column if not exists banner_url text;

-- ---------------------------------------------------------------------------
-- Order emails: each new order calls the order-email Edge Function (supabase/functions/order-email),
-- which sends through Resend using the RESEND_API_KEY secret. Settings: site_settings key "email".
-- ---------------------------------------------------------------------------
create extension if not exists pg_net with schema extensions;
alter table public.orders add column if not exists owner_emailed_at timestamptz, add column if not exists customer_emailed_at timestamptz;
create or replace function public.notify_order_email() returns trigger
language plpgsql security definer set search_path = '' as $fn$
begin
  perform net.http_post(
    url := 'https://egzxbvzubvdejcfxmzev.supabase.co/functions/v1/order-email',
    body := jsonb_build_object('order_id', new.id),
    headers := '{"Content-Type": "application/json"}'::jsonb,
    timeout_milliseconds := 10000
  );
  return new;
exception when others then
  return new; -- never block an order because of email
end;
$fn$;
revoke all on function public.notify_order_email() from public, anon, authenticated;
drop trigger if exists orders_email_after_insert on public.orders;
create trigger orders_email_after_insert after insert on public.orders
  for each row execute function public.notify_order_email();

-- ===== Audit log, blocklist, developer health, visitor locations (PR 13) — see supabase/audit.sql =====
