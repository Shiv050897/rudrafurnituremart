-- Workshop inventory: raw material to accessories, day-to-day additions and consumption,
-- ABC groups (A = essential + urgent, B = essential not urgent, C = not essential not urgent),
-- recipes per furniture type so open orders reserve material, and automatic "buy now" reminders
-- (bell + banner + phone push through the existing reminders system) with estimated cost.

create table if not exists public.inv_items (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 120),
  category text not null default 'other' check (category in ('wood', 'ply', 'hardware', 'polish', 'foam', 'glass', 'accessory', 'other')),
  unit text not null default 'pcs' check (char_length(unit) between 1 and 20),
  abc text not null default 'B' check (abc in ('A', 'B', 'C')),
  stock numeric not null default 0,
  min_stock numeric not null default 0 check (min_stock >= 0),
  reorder_qty numeric not null default 0 check (reorder_qty >= 0),
  unit_cost numeric not null default 0 check (unit_cost >= 0),
  lead_days int not null default 3 check (lead_days between 0 and 90),
  supplier text check (supplier is null or char_length(supplier) <= 120),
  note text check (note is null or char_length(note) <= 300),
  is_active boolean not null default true,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists inv_items_name_uq on public.inv_items(lower(name));

create table if not exists public.inv_moves (
  id bigint generated always as identity primary key,
  item_id uuid not null references public.inv_items(id) on delete cascade,
  kind text not null check (kind in ('in', 'use', 'waste', 'adjust')),
  delta numeric not null check (delta <> 0),
  unit_cost numeric check (unit_cost is null or unit_cost >= 0),
  order_id uuid references public.orders(id) on delete set null,
  note text check (note is null or char_length(note) <= 300),
  move_date date not null default ((now() at time zone 'Asia/Kolkata')::date),
  cash_id uuid references public.shop_cashbook(id) on delete set null,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists inv_moves_item_idx on public.inv_moves(item_id, move_date desc);
create index if not exists inv_moves_order_idx on public.inv_moves(order_id) where order_id is not null;
create index if not exists inv_moves_date_idx on public.inv_moves(move_date desc);

create table if not exists public.inv_recipes (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 120),
  keywords text[] not null default '{}',
  note text check (note is null or char_length(note) <= 300),
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);
create table if not exists public.inv_recipe_lines (
  id uuid primary key default gen_random_uuid(),
  recipe_id uuid not null references public.inv_recipes(id) on delete cascade,
  item_id uuid not null references public.inv_items(id) on delete cascade,
  qty numeric not null check (qty > 0),
  unique (recipe_id, item_id)
);
create index if not exists inv_recipe_lines_item_idx on public.inv_recipe_lines(item_id);

alter table public.reminders add column if not exists inv_item_id uuid references public.inv_items(id) on delete cascade;
create index if not exists reminders_inv_idx on public.reminders(inv_item_id) where inv_item_id is not null and done_at is null;

alter table public.inv_items enable row level security;
alter table public.inv_moves enable row level security;
alter table public.inv_recipes enable row level security;
alter table public.inv_recipe_lines enable row level security;
-- Read for admin + MD; everything else goes through the functions below (carpenters get a no-price view).
drop policy if exists "team read" on public.inv_items;        create policy "team read" on public.inv_items        for select to authenticated using ((select public.is_admin()));
drop policy if exists "team read" on public.inv_moves;        create policy "team read" on public.inv_moves        for select to authenticated using ((select public.is_admin()));
drop policy if exists "team read" on public.inv_recipes;      create policy "team read" on public.inv_recipes      for select to authenticated using ((select public.is_admin()));
drop policy if exists "team read" on public.inv_recipe_lines; create policy "team read" on public.inv_recipe_lines for select to authenticated using ((select public.is_admin()));

-- ---------- stock follows the moves ----------
create or replace function public._inv_move_apply() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    update public.inv_items set stock = stock + new.delta, updated_at = now(),
      unit_cost = case when new.kind = 'in' and coalesce(new.unit_cost, 0) > 0 then new.unit_cost else unit_cost end
    where id = new.item_id;
  elsif tg_op = 'DELETE' then
    update public.inv_items set stock = stock - old.delta, updated_at = now() where id = old.item_id;
  end if;
  return null;
end $$;
drop trigger if exists inv_move_apply on public.inv_moves;
create trigger inv_move_apply after insert or delete on public.inv_moves for each row execute function public._inv_move_apply();

-- ---------- the numbers: stock, reserved by open orders, daily use, what to buy ----------
create or replace function public._inv_calc() returns table (
  item_id uuid, reserved numeric, used30 numeric, value90 numeric, avg_daily numeric, available numeric,
  status text, suggest numeric, est_cost numeric, days_left numeric)
language sql stable security definer set search_path = '' as $$
  with open_lines as (
    select i.order_id, i.quantity, i.product_name from public.order_items i join public.orders o on o.id = i.order_id
    where o.status in ('received', 'confirmed', 'design_approved', 'manufacturing', 'finishing')
  ), matched as (
    select l.order_id, l.quantity,
      (select r.id from public.inv_recipes r cross join lateral unnest(r.keywords) k
        where r.is_active and k <> '' and l.product_name ilike '%' || k || '%' order by char_length(k) desc limit 1) recipe_id
    from open_lines l
  ), need as (
    select m.order_id, rl.item_id, sum(rl.qty * m.quantity) q from matched m join public.inv_recipe_lines rl on rl.recipe_id = m.recipe_id group by 1, 2
  ), net as (
    select n.item_id, greatest(n.q - coalesce((select -sum(mv.delta) from public.inv_moves mv where mv.order_id = n.order_id and mv.item_id = n.item_id and mv.kind = 'use'), 0), 0) q from need n
  ), base as (
    select it.*, coalesce((select sum(q) from net where net.item_id = it.id), 0) res,
      coalesce((select -sum(mv.delta) from public.inv_moves mv where mv.item_id = it.id and mv.kind in ('use', 'waste') and mv.move_date > (now() at time zone 'Asia/Kolkata')::date - 30), 0) u30,
      coalesce((select -sum(mv.delta) from public.inv_moves mv where mv.item_id = it.id and mv.kind in ('use', 'waste') and mv.move_date > (now() at time zone 'Asia/Kolkata')::date - 90), 0) * it.unit_cost v90
    from public.inv_items it where it.is_active
  ), st as (
    select b.*, b.u30 / 30.0 avgd, b.stock - b.res avail,
      case when b.stock - b.res < 0 or (b.stock <= 0 and (b.min_stock > 0 or b.res > 0)) or (b.abc = 'A' and b.stock - b.res <= b.min_stock and b.min_stock > 0) then 'now'
           when (b.stock - b.res) - (b.u30 / 30.0) * b.lead_days <= b.min_stock and (b.min_stock > 0 or b.u30 > 0) then 'soon'
           else 'ok' end stt
    from base b
  )
  select s.id, s.res, s.u30, s.v90, round(s.avgd, 3), s.avail, s.stt,
    case when s.stt = 'ok' then 0 else greatest(s.reorder_qty, ceil(s.min_stock + s.res + s.avgd * s.lead_days - s.stock)) end,
    case when s.stt = 'ok' then 0 else greatest(s.reorder_qty, ceil(s.min_stock + s.res + s.avgd * s.lead_days - s.stock)) * s.unit_cost end,
    case when s.avgd > 0 then round(greatest(s.avail, 0) / s.avgd, 1) end
  from st s;
$$;

-- ---------- automatic "buy now" reminders for admin + MD ----------
-- A: alert when soon or now · B: alert when soon or now · C: alert only when now (orders need more than stock / stock out)
create or replace function public._inv_alerts_sync() returns void language plpgsql security definer set search_path = '' as $$
declare r record; u record; v_title text; v_note text;
begin
  if current_setting('rfm.restoring', true) = 'on' then return; end if;
  for r in select c.*, i.name, i.unit, i.abc, i.supplier from public._inv_calc() c join public.inv_items i on i.id = c.item_id loop
    if r.status = 'now' or (r.status = 'soon' and r.abc in ('A', 'B')) then
      v_title := left(case when r.status = 'now' then '🚨' else '📦' end || ' ख़रीदें (' || r.abc || '): ' || r.name || ' ' || trim(to_char(r.suggest, 'FM999999990.##')) || ' ' || r.unit
                 || case when r.est_cost > 0 then ' · ~₹' || to_char(round(r.est_cost), 'FM99,99,99,990') else '' end, 160);
      v_note := left('स्टॉक ' || trim(to_char(r.available + r.reserved, 'FM999999990.##')) || ' · ऑर्डर के लिए चाहिए ' || trim(to_char(r.reserved, 'FM999999990.##'))
                 || coalesce(' · सप्लायर: ' || r.supplier, '') || ' · Buy ' || r.name || ', est. ₹' || round(r.est_cost), 500);
      for u in select a.user_id from public.admin_users a where a.role in ('admin', 'staff') loop
        update public.reminders set title = v_title, note = v_note where inv_item_id = r.item_id and for_user = u.user_id and done_at is null and title is distinct from v_title;
        if not exists (select 1 from public.reminders where inv_item_id = r.item_id and for_user = u.user_id and done_at is null) then
          insert into public.reminders(title, note, remind_at, for_user, created_by, inv_item_id) values (v_title, v_note, now(), u.user_id, u.user_id, r.item_id);
        end if;
      end loop;
    else
      update public.reminders set done_at = now() where inv_item_id = r.item_id and done_at is null;
    end if;
  end loop;
  update public.reminders set done_at = now() where inv_item_id in (select id from public.inv_items where not is_active) and done_at is null;
end $$;

create or replace function public._inv_alerts_trg() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  -- never let an alert problem block a bill, an order or a stock entry
  begin perform public._inv_alerts_sync(); exception when others then raise warning 'inventory alerts: %', sqlerrm; end;
  return null;
end $$;
drop trigger if exists inv_alerts on public.inv_moves;        create trigger inv_alerts after insert or delete on public.inv_moves for each statement execute function public._inv_alerts_trg();
drop trigger if exists inv_alerts on public.inv_items;        create trigger inv_alerts after insert or update of min_stock, reorder_qty, abc, lead_days, is_active, unit_cost on public.inv_items for each statement execute function public._inv_alerts_trg();
drop trigger if exists inv_alerts on public.inv_recipe_lines; create trigger inv_alerts after insert or update or delete on public.inv_recipe_lines for each statement execute function public._inv_alerts_trg();
drop trigger if exists inv_alerts on public.inv_recipes;      create trigger inv_alerts after insert or update or delete on public.inv_recipes for each statement execute function public._inv_alerts_trg();
drop trigger if exists inv_alerts on public.order_items;      create trigger inv_alerts after insert or update or delete on public.order_items for each statement execute function public._inv_alerts_trg();
drop trigger if exists inv_alerts on public.orders;           create trigger inv_alerts after update of status on public.orders for each statement execute function public._inv_alerts_trg();

-- ---------- app functions ----------
-- Everything the Inventory screen needs. Senior carpenter: stock and units only, no prices.
create or replace function public.inv_overview() returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_role text := public.my_role(); v_cost boolean; v_total numeric; v_items jsonb; v_rank jsonb;
begin
  if v_role is null then raise exception 'Not authorized'; end if;
  v_cost := v_role in ('admin', 'staff');
  -- suggested ABC from the last 90 days' consumption value: top 70% = A, next 20% = B, rest = C
  select coalesce(sum(value90), 0) into v_total from public._inv_calc();
  select coalesce(jsonb_object_agg(item_id, case when v_total <= 0 then null when cum <= 0.7 * v_total or cum - value90 = 0 and value90 > 0 then 'A' when cum <= 0.9 * v_total then 'B' else 'C' end), '{}')
    into v_rank from (select item_id, value90, sum(value90) over (order by value90 desc, item_id) cum from public._inv_calc()) x;
  select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id', i.id, 'name', i.name, 'category', i.category, 'unit', i.unit, 'abc', i.abc,
      'stock', i.stock, 'min_stock', i.min_stock, 'reorder_qty', i.reorder_qty, 'lead_days', i.lead_days, 'supplier', i.supplier, 'note', i.note,
      'unit_cost', case when v_cost then i.unit_cost end, 'est_cost', case when v_cost then c.est_cost end,
      'reserved', c.reserved, 'available', c.available, 'used30', c.used30, 'avg_daily', c.avg_daily, 'days_left', c.days_left,
      'status', c.status, 'suggest', c.suggest, 'abc_hint', case when v_cost then v_rank->>(i.id::text) end,
      'last_move', (select max(created_at) from public.inv_moves m where m.item_id = i.id)))
    order by i.abc, case c.status when 'now' then 0 when 'soon' then 1 else 2 end, i.name), '[]')
    into v_items from public.inv_items i join public._inv_calc() c on c.item_id = i.id;
  return jsonb_build_object('can_edit', v_cost, 'items', v_items,
    'buy_total', case when v_cost then (select coalesce(sum(est_cost), 0) from public._inv_calc() where status <> 'ok') end,
    'stock_value', case when v_cost then (select coalesce(sum(greatest(stock, 0) * unit_cost), 0) from public.inv_items where is_active) end,
    'open_orders', (select jsonb_agg(jsonb_build_object('id', o.id, 'order_number', o.order_number, 'name', o.customer_name,
        'items', (select string_agg(product_name || ' ×' || quantity, ', ') from public.order_items where order_id = o.id)) order by o.created_at desc)
      from public.orders o where o.status in ('received', 'confirmed', 'design_approved', 'manufacturing', 'finishing')));
end $$;

create or replace function public.inv_item_save(p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_id uuid := nullif(p->>'id', '')::uuid; v_name text := btrim(coalesce(p->>'name', '')); v_open numeric := coalesce(nullif(p->>'opening', '')::numeric, 0);
begin
  if not public.is_admin() then raise exception 'Not authorized'; end if;
  if char_length(v_name) not between 1 and 120 then return jsonb_build_object('ok', false, 'message', 'सामान का नाम लिखें · Enter the item name'); end if;
  if exists (select 1 from public.inv_items where lower(name) = lower(v_name) and id is distinct from v_id) then return jsonb_build_object('ok', false, 'message', 'यह नाम पहले से है · This item already exists'); end if;
  if v_id is null then
    insert into public.inv_items(name, category, unit, abc, min_stock, reorder_qty, unit_cost, lead_days, supplier, note, created_by)
    values (v_name, coalesce(nullif(p->>'category', ''), 'other'), coalesce(nullif(btrim(p->>'unit'), ''), 'pcs'), coalesce(nullif(p->>'abc', ''), 'B'),
            coalesce(nullif(p->>'min_stock', '')::numeric, 0), coalesce(nullif(p->>'reorder_qty', '')::numeric, 0), coalesce(nullif(p->>'unit_cost', '')::numeric, 0),
            coalesce(nullif(p->>'lead_days', '')::int, 3), nullif(btrim(coalesce(p->>'supplier', '')), ''), nullif(btrim(coalesce(p->>'note', '')), ''), auth.uid())
    returning id into v_id;
    if v_open <> 0 then insert into public.inv_moves(item_id, kind, delta, unit_cost, note, created_by) values (v_id, 'adjust', v_open, nullif(p->>'unit_cost', '')::numeric, 'शुरुआती स्टॉक · Opening stock', auth.uid()); end if;
  else
    update public.inv_items set name = v_name, category = coalesce(nullif(p->>'category', ''), category), unit = coalesce(nullif(btrim(p->>'unit'), ''), unit), abc = coalesce(nullif(p->>'abc', ''), abc),
      min_stock = coalesce(nullif(p->>'min_stock', '')::numeric, min_stock), reorder_qty = coalesce(nullif(p->>'reorder_qty', '')::numeric, reorder_qty),
      unit_cost = coalesce(nullif(p->>'unit_cost', '')::numeric, unit_cost), lead_days = coalesce(nullif(p->>'lead_days', '')::int, lead_days),
      supplier = nullif(btrim(coalesce(p->>'supplier', '')), ''), note = nullif(btrim(coalesce(p->>'note', '')), ''),
      is_active = coalesce((p->>'is_active')::boolean, is_active), updated_at = now()
    where id = v_id;
  end if;
  return jsonb_build_object('ok', true, 'id', v_id);
end $$;

-- Add stock (purchase), use, waste or correct. Carpenters may only log use/waste.
create or replace function public.inv_move(p_item uuid, p_kind text, p_qty numeric, p_unit_cost numeric default null, p_order uuid default null,
  p_note text default null, p_date date default null, p_cash boolean default false, p_mode text default 'cash') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare it public.inv_items%rowtype; v_role text := public.my_role(); v_qty numeric := round(coalesce(p_qty, 0), 3); v_delta numeric; v_cash uuid; v_cat text;
  d date := coalesce(p_date, (now() at time zone 'Asia/Kolkata')::date);
begin
  if v_role is null then raise exception 'Not authorized'; end if;
  if p_kind not in ('in', 'use', 'waste', 'adjust') then return jsonb_build_object('ok', false, 'message', 'Choose add / use / waste / correct'); end if;
  if v_role = 'senior_carpenter' and p_kind not in ('use', 'waste') then return jsonb_build_object('ok', false, 'message', 'सिर्फ़ इस्तेमाल दर्ज कर सकते हैं · You can only log material used'); end if;
  if d > (now() at time zone 'Asia/Kolkata')::date or d < (now() at time zone 'Asia/Kolkata')::date - 60 then return jsonb_build_object('ok', false, 'message', 'तारीख़ आज या पिछले 60 दिन की हो · Date must be within the last 60 days'); end if;
  select * into it from public.inv_items where id = p_item and is_active for update;
  if not found then return jsonb_build_object('ok', false, 'message', 'सामान नहीं मिला · Item not found'); end if;
  if v_qty = 0 or (p_kind <> 'adjust' and v_qty < 0) then return jsonb_build_object('ok', false, 'message', 'मात्रा लिखें · Enter the quantity'); end if;
  v_delta := case p_kind when 'in' then v_qty when 'adjust' then v_qty else -v_qty end;
  if it.stock + v_delta < -0.0001 then
    return jsonb_build_object('ok', false, 'message', 'स्टॉक में सिर्फ़ ' || trim(to_char(it.stock, 'FM999999990.##')) || ' ' || it.unit || ' है — पहले आया हुआ माल जोड़ें · Only ' || trim(to_char(it.stock, 'FM999999990.##')) || ' in stock; add the purchase first');
  end if;
  if p_kind = 'in' and p_cash and coalesce(p_unit_cost, 0) > 0 then
    if p_mode not in ('cash', 'upi', 'bank') then p_mode := 'cash'; end if;
    v_cat := case it.category when 'wood' then 'लकड़ी / प्लाई' when 'ply' then 'लकड़ी / प्लाई' when 'hardware' then 'हार्डवेयर / कील-पेंच' when 'accessory' then 'हार्डवेयर / कील-पेंच'
                              when 'polish' then 'पॉलिश / पेंट' when 'foam' then 'फोम / कपड़ा' else 'अन्य ख़र्च' end;
    insert into public.shop_cashbook(entry_date, direction, category, amount, mode, party, note, created_by)
    values (d, 'out', v_cat, round(v_qty * p_unit_cost, 2), p_mode, left(it.supplier, 120),
            left(it.name || ' ' || trim(to_char(v_qty, 'FM999999990.##')) || ' ' || it.unit || ' × ₹' || trim(to_char(p_unit_cost, 'FM999999990.##')) || coalesce(' · ' || nullif(btrim(p_note), ''), ''), 300), auth.uid())
    returning id into v_cash;
  end if;
  insert into public.inv_moves(item_id, kind, delta, unit_cost, order_id, note, move_date, cash_id, created_by)
  values (it.id, p_kind, v_delta, case when p_kind = 'in' then nullif(p_unit_cost, 0) end, p_order, nullif(left(btrim(coalesce(p_note, '')), 300), ''), d, v_cash, auth.uid());
  return jsonb_build_object('ok', true, 'stock', it.stock + v_delta, 'cash', v_cash is not null);
end $$;

-- Undo a wrong entry (owner, or the same person on the same day)
create or replace function public.inv_move_undo(p_id bigint) returns jsonb language plpgsql security definer set search_path = '' as $$
declare m public.inv_moves%rowtype; it public.inv_items%rowtype;
begin
  select * into m from public.inv_moves where id = p_id for update;
  if not found then return jsonb_build_object('ok', false, 'message', 'Entry not found'); end if;
  if not (public.is_owner() or (m.created_by = auth.uid() and m.created_at > now() - interval '24 hours')) then raise exception 'Not authorized'; end if;
  select * into it from public.inv_items where id = m.item_id for update;
  if it.stock - m.delta < -0.0001 then return jsonb_build_object('ok', false, 'message', 'इसे हटाने से स्टॉक माइनस हो जाएगा · Undoing this would make stock negative'); end if;
  if m.cash_id is not null then delete from public.shop_cashbook where id = m.cash_id; end if;
  delete from public.inv_moves where id = m.id;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.inv_history(p_item uuid default null, p_from date default null, p_to date default null, p_limit int default 200) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_cost boolean := public.my_role() in ('admin', 'staff');
begin
  if public.my_role() is null then raise exception 'Not authorized'; end if;
  return coalesce((select jsonb_agg(x order by (x->>'id')::bigint desc) from (
    select jsonb_strip_nulls(jsonb_build_object('id', m.id, 'item_id', m.item_id, 'item', i.name, 'unit', i.unit, 'abc', i.abc, 'kind', m.kind, 'delta', m.delta,
      'unit_cost', case when v_cost then m.unit_cost end, 'value', case when v_cost then round(abs(m.delta) * coalesce(m.unit_cost, i.unit_cost), 2) end,
      'order_number', o.order_number, 'note', m.note, 'date', m.move_date, 'created_at', m.created_at, 'cash', m.cash_id is not null,
      'by', (select coalesce(w.name, split_part(u.email, '@', 1)) from auth.users u left join public.shop_workers w on w.user_id = u.id where u.id = m.created_by limit 1),
      'mine', m.created_by = auth.uid() and m.created_at > now() - interval '24 hours')) x
    from public.inv_moves m join public.inv_items i on i.id = m.item_id left join public.orders o on o.id = m.order_id
    where (p_item is null or m.item_id = p_item) and (p_from is null or m.move_date >= p_from) and (p_to is null or m.move_date <= p_to)
    order by m.id desc limit least(greatest(coalesce(p_limit, 200), 1), 1000)) s), '[]'::jsonb);
end $$;

create or replace function public.inv_recipes_list() returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if public.my_role() is null then raise exception 'Not authorized'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'name', r.name, 'keywords', r.keywords, 'note', r.note, 'is_active', r.is_active,
      'lines', (select coalesce(jsonb_agg(jsonb_build_object('item_id', l.item_id, 'item', i.name, 'unit', i.unit, 'qty', l.qty) order by i.name), '[]') from public.inv_recipe_lines l join public.inv_items i on i.id = l.item_id where l.recipe_id = r.id))
    order by r.name) from public.inv_recipes r), '[]'::jsonb);
end $$;

create or replace function public.inv_recipe_save(p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_id uuid := nullif(p->>'id', '')::uuid; v_kw text[];
begin
  if not public.is_admin() then raise exception 'Not authorized'; end if;
  if char_length(btrim(coalesce(p->>'name', ''))) not between 1 and 120 then return jsonb_build_object('ok', false, 'message', 'नाम लिखें · Enter a name'); end if;
  select coalesce(array_agg(distinct k), '{}') into v_kw from (select lower(btrim(regexp_replace(x, '[%_\\]', '', 'g'))) k from jsonb_array_elements_text(coalesce(p->'keywords', '[]')) x) s where char_length(k) >= 2;
  if cardinality(v_kw) = 0 then return jsonb_build_object('ok', false, 'message', 'कम से कम एक पहचान शब्द लिखें, जैसे: पलंग, bed · Add at least one keyword'); end if;
  if jsonb_typeof(p->'lines') <> 'array' or jsonb_array_length(p->'lines') = 0 then return jsonb_build_object('ok', false, 'message', 'कम से कम एक सामान जोड़ें · Add at least one material'); end if;
  if v_id is null then insert into public.inv_recipes(name, keywords, note) values (btrim(p->>'name'), v_kw, nullif(btrim(coalesce(p->>'note', '')), '')) returning id into v_id;
  else update public.inv_recipes set name = btrim(p->>'name'), keywords = v_kw, note = nullif(btrim(coalesce(p->>'note', '')), ''), is_active = coalesce((p->>'is_active')::boolean, is_active) where id = v_id;
       delete from public.inv_recipe_lines where recipe_id = v_id; end if;
  insert into public.inv_recipe_lines(recipe_id, item_id, qty)
  select v_id, (x->>'item_id')::uuid, sum((x->>'qty')::numeric) from jsonb_array_elements(p->'lines') x
   where (x->>'qty')::numeric > 0 and exists (select 1 from public.inv_items where id = (x->>'item_id')::uuid) group by 2;
  return jsonb_build_object('ok', true, 'id', v_id);
end $$;

create or replace function public.inv_recipe_delete(p_id uuid) returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Not authorized'; end if;
  delete from public.inv_recipes where id = p_id;
  return jsonb_build_object('ok', found);
end $$;

-- Materials an order needs, against what is free in stock (shown after saving a bill)
create or replace function public.inv_order_needs(p_order uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_cost boolean := public.my_role() in ('admin', 'staff');
begin
  if public.my_role() is null then raise exception 'Not authorized'; end if;
  return coalesce((select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('item', i.name, 'unit', i.unit, 'abc', i.abc, 'need', n.q, 'stock', i.stock, 'available', c.available,
      'short', greatest(-c.available, 0), 'status', c.status, 'suggest', c.suggest, 'est_cost', case when v_cost then c.est_cost end)) order by i.abc, i.name)
    from (select rl.item_id, sum(rl.qty * oi.quantity) q
            from public.order_items oi
            cross join lateral (select r.id from public.inv_recipes r cross join lateral unnest(r.keywords) k where r.is_active and k <> '' and oi.product_name ilike '%' || k || '%' order by char_length(k) desc limit 1) r
            join public.inv_recipe_lines rl on rl.recipe_id = r.id
           where oi.order_id = p_order group by 1) n
    join public.inv_items i on i.id = n.item_id join public._inv_calc() c on c.item_id = n.item_id), '[]'::jsonb);
end $$;

revoke all on function public._inv_move_apply(), public._inv_calc(), public._inv_alerts_sync(), public._inv_alerts_trg() from public, anon, authenticated;
revoke all on function public.inv_overview(), public.inv_item_save(jsonb), public.inv_move(uuid, text, numeric, numeric, uuid, text, date, boolean, text), public.inv_move_undo(bigint),
  public.inv_history(uuid, date, date, int), public.inv_recipes_list(), public.inv_recipe_save(jsonb), public.inv_recipe_delete(uuid), public.inv_order_needs(uuid) from public, anon;
grant execute on function public.inv_overview(), public.inv_item_save(jsonb), public.inv_move(uuid, text, numeric, numeric, uuid, text, date, boolean, text), public.inv_move_undo(bigint),
  public.inv_history(uuid, date, date, int), public.inv_recipes_list(), public.inv_recipe_save(jsonb), public.inv_recipe_delete(uuid), public.inv_order_needs(uuid) to authenticated;
