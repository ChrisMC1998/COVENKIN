-- =====================================================================
-- COVENKIN audit log + developer tools
-- Every change to store data is recorded automatically (who, what, when, before -> after).
-- Admin sign-ins, PIN unlocks, failed PINs and lock-outs are recorded too.
-- Only admins can read the log; nobody can edit or delete entries through the API.
-- =====================================================================

create table if not exists public.audit_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  actor_id uuid,
  actor_email text,
  actor_role text,            -- admin / customer / visitor / system
  action text not null,       -- created / updated / deleted / sign_in / pin_unlock / pin_failed / ...
  entity text,                -- products, orders, site_settings, auth ...
  entity_id text,
  label text,                 -- human name of the thing: product title, order number, setting key ...
  changes jsonb,              -- { field: [before, after] }
  meta jsonb                  -- location, device, extra details
);
create index if not exists audit_log_at_idx on public.audit_log (at desc);
create index if not exists audit_log_entity_idx on public.audit_log (entity, entity_id);
create index if not exists audit_log_actor_idx on public.audit_log (actor_id);
alter table public.audit_log enable row level security;
drop policy if exists "admins read audit log" on public.audit_log;
create policy "admins read audit log" on public.audit_log for select to authenticated using ((select public.is_admin()));
revoke insert, update, delete on public.audit_log from anon, authenticated;

-- Who is doing this right now?
create or replace function public.audit_actor(out a_id uuid, out a_email text, out a_role text)
language plpgsql stable security definer set search_path = '' as $$
begin
  a_id := (select auth.uid());
  if a_id is null then
    a_role := case when coalesce(current_setting('request.jwt.claim.role', true), '') = 'anon' then 'visitor' else 'system' end;
    return;
  end if;
  select p.email, p.role into a_email, a_role from public.profiles p where p.id = a_id;
  if a_email is null then select u.email into a_email from auth.users u where u.id = a_id; end if;
  a_role := coalesce(a_role, 'customer');
end;
$$;

-- Row trigger: records inserts, updates (only the fields that changed) and deletes.
create or replace function public.audit_row() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  o jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) end;
  n jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) end;
  r jsonb := coalesce(n, o);
  diff jsonb := '{}';
  k text;
  skip text[] := array['updated_at', 'created_at', 'owner_emailed_at', 'customer_emailed_at'];
  act record;
begin
  if tg_op = 'UPDATE' then
    for k in select jsonb_object_keys(n) loop
      if not (k = any(skip)) and (o -> k) is distinct from (n -> k) then
        diff := diff || jsonb_build_object(k, jsonb_build_array(o -> k, n -> k));
      end if;
    end loop;
    if diff = '{}' then return null; end if;
  elsif tg_op = 'INSERT' then
    diff := n;
  else
    diff := o;
  end if;
  select * into act from public.audit_actor();
  insert into public.audit_log (actor_id, actor_email, actor_role, action, entity, entity_id, label, changes)
  values (act.a_id, act.a_email, act.a_role,
          case tg_op when 'INSERT' then 'created' when 'UPDATE' then 'updated' else 'deleted' end,
          tg_table_name,
          coalesce(r ->> 'id', r ->> 'key', r ->> 'user_id'),
          coalesce(r ->> 'order_number', r ->> 'title', r ->> 'name', r ->> 'full_name', r ->> 'code', r ->> 'key', r ->> 'email', r ->> 'contact', r ->> 'value'),
          diff);
  return null;
end;
$$;

do $$
declare t text;
begin
  foreach t in array array['products', 'categories', 'discounts', 'orders', 'site_settings', 'profiles', 'messages', 'subscribers'] loop
    execute format('drop trigger if exists audit_%1$s on public.%1$I', t);
    execute format('create trigger audit_%1$s after insert or update or delete on public.%1$I for each row execute function public.audit_row()', t);
  end loop;
end $$;

-- Events the Command Center reports itself (sign in, sign out, PIN unlock, lock). Admins only.
create or replace function public.log_admin_event(p_action text, p_label text default null, p_meta jsonb default null)
returns void language plpgsql security definer set search_path = '' as $$
declare act record;
begin
  if not public.is_admin() then raise exception 'Admins only'; end if;
  if p_action !~ '^[a-z_]{2,40}$' then raise exception 'Bad action'; end if;
  select * into act from public.audit_actor();
  insert into public.audit_log (actor_id, actor_email, actor_role, action, entity, label, meta)
  values (act.a_id, act.a_email, act.a_role, p_action, 'command_center', left(p_label, 200), p_meta);
end;
$$;
revoke all on function public.log_admin_event(text, text, jsonb) from public, anon;
grant execute on function public.log_admin_event(text, text, jsonb) to authenticated;

-- Failed PINs and lock-outs are written by the server itself, so they can't be hidden.
create or replace function public.verify_admin_pin(p_pin text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  row public.admin_pins%rowtype;
  act record;
begin
  if uid is null or not public.is_admin() then raise exception 'Admins only'; end if;
  select * into act from public.audit_actor();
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
  insert into public.audit_log (actor_id, actor_email, actor_role, action, entity, label)
  values (act.a_id, act.a_email, act.a_role, case when row.failed + 1 >= 5 then 'pin_lockout' else 'pin_failed' end, 'command_center',
          case when row.failed + 1 >= 5 then 'Locked for 5 minutes after 5 wrong PINs' else 'Wrong PIN (' || (row.failed + 1) || ' of 5)' end);
  return jsonb_build_object('ok', false, 'tries_left', greatest(0, 4 - row.failed),
    'locked_seconds', case when row.failed + 1 >= 5 then 300 else null end);
end;
$$;

-- =====================================================================
-- Blocklist: stop specific emails / phone numbers from ordering or messaging (guests included)
-- =====================================================================
create table if not exists public.blocklist (
  id bigint generated always as identity primary key,
  kind text not null check (kind in ('email', 'phone')),
  value text not null,
  reason text,
  created_at timestamptz not null default now(),
  unique (kind, value)
);
alter table public.blocklist enable row level security;
drop policy if exists "admins manage blocklist" on public.blocklist;
create policy "admins manage blocklist" on public.blocklist for all to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
drop trigger if exists audit_blocklist on public.blocklist;
create trigger audit_blocklist after insert or update or delete on public.blocklist for each row execute function public.audit_row();

create or replace function public.is_blocked_contact(p_email text, p_phone text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.blocklist b where
    (b.kind = 'email' and lower(b.value) = lower(trim(coalesce(p_email, '')))) or
    (b.kind = 'phone' and regexp_replace(b.value, '\D', '', 'g') <> '' and right(regexp_replace(b.value, '\D', '', 'g'), 10) = right(regexp_replace(coalesce(p_phone, ''), '\D', '', 'g'), 10)));
$$;
revoke all on function public.is_blocked_contact(text, text) from public, anon, authenticated;

-- Blocked emails/phones can't place orders or send messages.
create or replace function public.reject_blocked_order() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if public.is_blocked_contact(new.email, new.phone) then
    raise exception 'We could not place this order. Please contact us.';
  end if;
  return new;
end;
$$;
drop trigger if exists orders_reject_blocked on public.orders;
create trigger orders_reject_blocked before insert on public.orders for each row execute function public.reject_blocked_order();

create or replace function public.reject_blocked_message() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if public.is_blocked_contact(new.email, new.phone) then
    raise exception 'We could not send this message.';
  end if;
  return new;
end;
$$;
drop trigger if exists messages_reject_blocked on public.messages;
create trigger messages_reject_blocked before insert on public.messages for each row execute function public.reject_blocked_message();

-- =====================================================================
-- Developer health check (admins only): one call that shows the backend is working.
-- =====================================================================
create or replace function public.admin_health() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare res jsonb;
begin
  if not public.is_admin() then raise exception 'Admins only'; end if;
  select jsonb_build_object(
    'server_time', now(),
    'db_size_mb', round(pg_database_size(current_database()) / 1048576.0, 1),
    'counts', jsonb_build_object(
      'products', (select count(*) from public.products),
      'live_products', (select count(*) from public.products where is_active),
      'products_without_photos', (select count(*) from public.products where coalesce(array_length(images, 1), 0) = 0),
      'out_of_stock', (select count(*) from public.products p where is_active and not exists (select 1 from jsonb_each_text(p.stock) s where s.value::int > 0)),
      'categories', (select count(*) from public.categories),
      'orders', (select count(*) from public.orders),
      'customers', (select count(*) from public.profiles where role = 'customer'),
      'admins', (select count(*) from public.profiles where role = 'admin'),
      'blocked_accounts', (select count(*) from public.profiles where is_blocked),
      'blocklist', (select count(*) from public.blocklist),
      'new_messages', (select count(*) from public.messages where status = 'new'),
      'events_24h', (select count(*) from public.events where created_at > now() - interval '24 hours'),
      'storage_files', (select count(*) from storage.objects)
    ),
    'last_order_at', (select max(created_at) from public.orders),
    'last_event_at', (select max(created_at) from public.events),
    'last_admin_change_at', (select max(at) from public.audit_log where actor_role = 'admin'),
    'emails', jsonb_build_object(
      'sent_24h', (select count(*) from public.orders where owner_emailed_at > now() - interval '24 hours'),
      'orders_24h', (select count(*) from public.orders where created_at > now() - interval '24 hours'),
      'background_calls_failed_24h', (select count(*) from net._http_response where created > now() - interval '24 hours' and (status_code is null or status_code >= 400 or error_msg is not null))
    )
  ) into res;
  return res;
end;
$$;
revoke all on function public.admin_health() from public, anon;
grant execute on function public.admin_health() to authenticated;

-- =====================================================================
-- Visitor location (only when the visitor allows it; city level, never exact)
-- =====================================================================
alter table public.events add column if not exists city text check (length(city) <= 80),
  add column if not exists region text check (length(region) <= 80),
  add column if not exists country text check (length(country) <= 80);

create or replace function public.visitor_locations(p_days int default 30) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Admins only'; end if;
  return jsonb_build_object(
    'shared', (select count(distinct session_id) from public.events where created_at > now() - make_interval(days => p_days) and city is not null),
    'visitors', (select count(distinct session_id) from public.events where created_at > now() - make_interval(days => p_days)),
    'cities', coalesce((select jsonb_agg(x) from (
      select city, region, country, count(distinct session_id) as visitors,
             count(*) filter (where type = 'purchase') as purchases
      from public.events where created_at > now() - make_interval(days => p_days) and city is not null
      group by 1, 2, 3 order by visitors desc limit 25) x), '[]'::jsonb));
end;
$$;
revoke all on function public.visitor_locations(int) from public, anon;
grant execute on function public.visitor_locations(int) to authenticated;
