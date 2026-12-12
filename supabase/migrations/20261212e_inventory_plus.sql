-- Inventory for the whole business (builds on 20261206_inventory.sql):
--  1. Showroom stock per product: goes down when an order is placed, comes back on
--     cancel / recycle-bin delete; website orders cannot buy more than is in stock.
--  2. Material used for an order is added to that order's project material cost.
--  3. Suppliers, purchase bills (many items), payments and dues.
--  4. Stock count sheet: count everything at once, differences fixed in one go.
--  5. Starter list of common workshop materials (0 stock, edit quantities/prices).

-- ============ 1. Showroom product stock ============
alter table public.products add column if not exists stock_qty int;   -- null = not tracked (made to order)
alter table public.products add column if not exists low_stock_at int not null default 1;

create table if not exists public.product_stock_moves (
  id bigint generated always as identity primary key,
  product_id uuid not null references public.products(id) on delete cascade,
  kind text not null check (kind in ('in', 'sale', 'return', 'adjust')),
  delta int not null check (delta <> 0),
  order_id uuid references public.orders(id) on delete set null,
  note text check (note is null or char_length(note) <= 300),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists product_stock_moves_product_idx on public.product_stock_moves(product_id, created_at desc);
alter table public.product_stock_moves enable row level security;
drop policy if exists "team read" on public.product_stock_moves;
create policy "team read" on public.product_stock_moves for select to authenticated using ((select public.is_admin()));

create or replace function public._product_stock_apply(p_product uuid, p_delta int, p_kind text, p_order uuid, p_note text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_product is null or p_delta = 0 then return; end if;
  update public.products set stock_qty = stock_qty + p_delta where id = p_product and stock_qty is not null;
  if found then
    insert into public.product_stock_moves(product_id, kind, delta, order_id, note, created_by)
    values (p_product, p_kind, p_delta, p_order, left(p_note, 300), auth.uid());
  end if;
end $$;

-- Before an order line is saved: do not sell more than is in the showroom
create or replace function public._order_items_stock_check()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_stock int; v_name text; v_status text; v_need int;
begin
  if coalesce(current_setting('rfm.restoring', true), '') = 'on' or new.product_id is null then return new; end if;
  select status into v_status from public.orders where id = new.order_id;
  if v_status = 'cancelled' then return new; end if;
  select stock_qty, name into v_stock, v_name from public.products where id = new.product_id;
  if v_stock is null then return new; end if;
  v_need := coalesce(new.quantity, 1) - case when tg_op = 'UPDATE' and old.product_id = new.product_id then coalesce(old.quantity, 0) else 0 end;
  if v_need > 0 and v_stock < v_need then
    raise exception '% — शोरूम में सिर्फ़ % बचे हैं · Only % left in stock', v_name, greatest(v_stock, 0), greatest(v_stock, 0) using errcode = 'P0001';
  end if;
  return new;
end $$;
drop trigger if exists trg_order_items_stock_check on public.order_items;
create trigger trg_order_items_stock_check before insert or update of quantity, product_id on public.order_items
  for each row execute function public._order_items_stock_check();

-- After an order line changes: move the showroom stock
create or replace function public._order_items_stock_move()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_status text; v_no text;
begin
  select status, order_number into v_status, v_no from public.orders where id = coalesce(new.order_id, old.order_id);
  if v_status = 'cancelled' then return null; end if;        -- stock of a cancelled order was already returned
  if tg_op in ('UPDATE', 'DELETE') then
    perform public._product_stock_apply(old.product_id, coalesce(old.quantity, 0), 'return', old.order_id, 'ऑर्डर बदला/हटा #' || coalesce(v_no, ''));
  end if;
  if tg_op in ('INSERT', 'UPDATE') then
    perform public._product_stock_apply(new.product_id, -coalesce(new.quantity, 0), 'sale', new.order_id, 'ऑर्डर #' || coalesce(v_no, ''));
  end if;
  return null;
end $$;
drop trigger if exists trg_order_items_stock_move on public.order_items;
create trigger trg_order_items_stock_move after insert or delete or update of quantity, product_id on public.order_items
  for each row execute function public._order_items_stock_move();

-- Order cancelled → stock back; order reopened → stock out again
create or replace function public._orders_stock_on_status()
returns trigger language plpgsql security definer set search_path = '' as $$
declare l record;
begin
  if new.status = 'cancelled' and old.status <> 'cancelled' then
    for l in select product_id, quantity from public.order_items where order_id = new.id and product_id is not null loop
      perform public._product_stock_apply(l.product_id, coalesce(l.quantity, 0), 'return', new.id, 'ऑर्डर रद्द #' || coalesce(new.order_number, ''));
    end loop;
  elsif old.status = 'cancelled' and new.status <> 'cancelled' then
    for l in select product_id, quantity from public.order_items where order_id = new.id and product_id is not null loop
      perform public._product_stock_apply(l.product_id, -coalesce(l.quantity, 0), 'sale', new.id, 'ऑर्डर फिर खुला #' || coalesce(new.order_number, ''));
    end loop;
  end if;
  return null;
end $$;
drop trigger if exists trg_orders_stock_on_status on public.orders;
create trigger trg_orders_stock_on_status after update of status on public.orders
  for each row execute function public._orders_stock_on_status();

-- Manager app: showroom stock list
create or replace function public.inv_products_list()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Not authorized'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object(
      'id', p.id, 'name', p.name, 'slug', p.slug, 'price', p.price, 'price_type', p.price_type, 'is_active', p.is_active,
      'stock_qty', p.stock_qty, 'low_stock_at', p.low_stock_at, 'category', c.name,
      'image', (select url from public.product_images i where i.product_id = p.id order by sort_order limit 1),
      'sold30', coalesce((select -sum(m.delta) from public.product_stock_moves m where m.product_id = p.id and m.kind in ('sale', 'return') and m.created_at > now() - interval '30 days'), 0),
      'open_orders', coalesce((select sum(oi.quantity) from public.order_items oi join public.orders o on o.id = oi.order_id
                                where oi.product_id = p.id and o.status not in ('delivered', 'cancelled')), 0),
      'last_move', (select max(created_at) from public.product_stock_moves m where m.product_id = p.id))
    order by (p.stock_qty is null), (p.stock_qty is not null and p.stock_qty <= p.low_stock_at) desc, p.name)
    from public.products p left join public.categories c on c.id = p.category_id
   where p.is_active), '[]'::jsonb);
end $$;

-- Manager app: stock in / correct / start or stop tracking a product
create or replace function public.inv_product_stock(p_product uuid, p_kind text, p_qty int, p_note text default null, p_low int default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare p public.products%rowtype; v_new int;
begin
  if not public.is_admin() then raise exception 'Not authorized'; end if;
  select * into p from public.products where id = p_product for update;
  if not found then return jsonb_build_object('ok', false, 'message', 'Product not found'); end if;
  if p_low is not null then update public.products set low_stock_at = greatest(p_low, 0) where id = p.id; end if;
  if p_kind = 'untrack' then
    update public.products set stock_qty = null where id = p.id;
    return jsonb_build_object('ok', true, 'stock_qty', null);
  elsif p_kind = 'track' or (p_kind = 'set') then
    v_new := greatest(coalesce(p_qty, 0), 0);
    if p.stock_qty is null then
      update public.products set stock_qty = 0 where id = p.id;
      p.stock_qty := 0;
    end if;
    if v_new <> p.stock_qty then perform public._product_stock_apply(p.id, v_new - p.stock_qty, 'adjust', null, coalesce(nullif(btrim(p_note), ''), 'गिनती · Stock set to ' || v_new)); end if;
  elsif p_kind = 'in' then
    if coalesce(p_qty, 0) <= 0 then return jsonb_build_object('ok', false, 'message', 'कितने आए लिखें · Enter how many came in'); end if;
    if p.stock_qty is null then update public.products set stock_qty = 0 where id = p.id; end if;
    perform public._product_stock_apply(p.id, p_qty, 'in', null, coalesce(nullif(btrim(p_note), ''), 'शोरूम में आया · Stock in'));
  elsif p_kind = 'adjust' then
    if coalesce(p_qty, 0) = 0 then return jsonb_build_object('ok', false, 'message', 'कितना घटाएँ/बढ़ाएँ लिखें · Enter + or − quantity'); end if;
    if p.stock_qty is null then return jsonb_build_object('ok', false, 'message', 'पहले स्टॉक गिनती शुरू करें · Start tracking first'); end if;
    if p.stock_qty + p_qty < 0 then return jsonb_build_object('ok', false, 'message', 'स्टॉक माइनस नहीं हो सकता · Stock cannot go below 0'); end if;
    perform public._product_stock_apply(p.id, p_qty, 'adjust', null, coalesce(nullif(btrim(p_note), ''), 'सुधार · Correction'));
  else
    return jsonb_build_object('ok', false, 'message', 'Unknown action');
  end if;
  return jsonb_build_object('ok', true, 'stock_qty', (select stock_qty from public.products where id = p.id));
end $$;

create or replace function public.inv_product_history(p_product uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Not authorized'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'kind', m.kind, 'delta', m.delta, 'note', m.note, 'date', m.created_at,
      'order_number', o.order_number, 'by', (select split_part(u.email, '@', 1) from auth.users u where u.id = m.created_by)) order by m.id desc)
    from (select * from public.product_stock_moves where product_id = p_product order by id desc limit 200) m
    left join public.orders o on o.id = m.order_id), '[]'::jsonb);
end $$;

-- ============ 2. Material used for an order → project material cost ============
-- use/waste entries keep the price of that day, so later price changes do not change old costs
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
  values (it.id, p_kind, v_delta,
          case when p_kind = 'in' then nullif(p_unit_cost, 0) when p_kind in ('use', 'waste') then nullif(it.unit_cost, 0) end,
          case when p_kind in ('use', 'waste') then p_order end, nullif(left(btrim(coalesce(p_note, '')), 300), ''), d, v_cash, auth.uid());
  return jsonb_build_object('ok', true, 'stock', it.stock + v_delta, 'cash', v_cash is not null);
end $$;

create or replace function public._inv_moves_project_cost()
returns trigger language plpgsql security definer set search_path = '' as $$
declare r public.inv_moves%rowtype; v_val numeric; v_sign int := case when tg_op = 'DELETE' then -1 else 1 end;
begin
  if tg_op = 'DELETE' then r := old; else r := new; end if;
  if r.order_id is null or r.kind not in ('use', 'waste') then return null; end if;
  v_val := round(abs(r.delta) * coalesce(r.unit_cost, (select unit_cost from public.inv_items where id = r.item_id), 0), 2);
  if v_val = 0 then return null; end if;
  update public.projects set actual_material_cost = greatest(0, actual_material_cost + v_sign * v_val), updated_at = now() where order_id = r.order_id;
  return null;
end $$;
drop trigger if exists trg_inv_moves_project_cost on public.inv_moves;
create trigger trg_inv_moves_project_cost after insert or delete on public.inv_moves
  for each row execute function public._inv_moves_project_cost();

-- ============ 3. Suppliers, purchase bills, payments, dues ============
create table if not exists public.inv_suppliers (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 120),
  phone text check (phone is null or char_length(phone) <= 20),
  address text check (address is null or char_length(address) <= 300),
  gstin text check (gstin is null or char_length(gstin) <= 20),
  note text check (note is null or char_length(note) <= 300),
  opening_due numeric not null default 0,
  is_active boolean not null default true,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create unique index if not exists inv_suppliers_name_uq on public.inv_suppliers(lower(name));

create table if not exists public.inv_purchases (
  id uuid primary key default gen_random_uuid(),
  supplier_id uuid not null references public.inv_suppliers(id) on delete restrict,
  bill_no text check (bill_no is null or char_length(bill_no) <= 60),
  bill_date date not null default ((now() at time zone 'Asia/Kolkata')::date),
  items_total numeric not null default 0,
  extra_charges numeric not null default 0 check (extra_charges >= 0),
  total numeric not null default 0 check (total >= 0),
  note text check (note is null or char_length(note) <= 300),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists inv_purchases_supplier_idx on public.inv_purchases(supplier_id, bill_date desc);

alter table public.inv_moves add column if not exists purchase_id uuid references public.inv_purchases(id) on delete set null;
create index if not exists inv_moves_purchase_idx on public.inv_moves(purchase_id) where purchase_id is not null;

create table if not exists public.inv_supplier_payments (
  id uuid primary key default gen_random_uuid(),
  supplier_id uuid not null references public.inv_suppliers(id) on delete restrict,
  purchase_id uuid references public.inv_purchases(id) on delete set null,
  amount numeric not null check (amount > 0),
  mode text not null default 'cash' check (mode in ('cash', 'upi', 'bank')),
  pay_date date not null default ((now() at time zone 'Asia/Kolkata')::date),
  note text check (note is null or char_length(note) <= 300),
  cash_id uuid references public.shop_cashbook(id) on delete set null,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists inv_supplier_payments_supplier_idx on public.inv_supplier_payments(supplier_id, pay_date desc);

alter table public.inv_suppliers enable row level security;
alter table public.inv_purchases enable row level security;
alter table public.inv_supplier_payments enable row level security;
drop policy if exists "team read" on public.inv_suppliers;          create policy "team read" on public.inv_suppliers          for select to authenticated using ((select public.is_admin()));
drop policy if exists "team read" on public.inv_purchases;          create policy "team read" on public.inv_purchases          for select to authenticated using ((select public.is_admin()));
drop policy if exists "team read" on public.inv_supplier_payments;  create policy "team read" on public.inv_supplier_payments  for select to authenticated using ((select public.is_admin()));

create or replace function public._supplier_due(p_supplier uuid) returns numeric language sql stable security definer set search_path = '' as $$
  select coalesce((select opening_due from public.inv_suppliers where id = p_supplier), 0)
       + coalesce((select sum(total) from public.inv_purchases where supplier_id = p_supplier), 0)
       - coalesce((select sum(amount) from public.inv_supplier_payments where supplier_id = p_supplier), 0);
$$;

create or replace function public.inv_supplier_save(p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_id uuid := nullif(p->>'id', '')::uuid; v_name text := btrim(coalesce(p->>'name', ''));
begin
  if not public.is_admin() then raise exception 'Not authorized'; end if;
  if char_length(v_name) not between 1 and 120 then return jsonb_build_object('ok', false, 'message', 'सप्लायर का नाम लिखें · Enter the supplier name'); end if;
  if exists (select 1 from public.inv_suppliers where lower(name) = lower(v_name) and id is distinct from v_id) then return jsonb_build_object('ok', false, 'message', 'यह सप्लायर पहले से है · Supplier already exists'); end if;
  if v_id is null then
    insert into public.inv_suppliers(name, phone, address, gstin, note, opening_due, created_by)
    values (v_name, nullif(btrim(coalesce(p->>'phone', '')), ''), nullif(btrim(coalesce(p->>'address', '')), ''), nullif(upper(btrim(coalesce(p->>'gstin', ''))), ''),
            nullif(btrim(coalesce(p->>'note', '')), ''), coalesce(nullif(p->>'opening_due', '')::numeric, 0), auth.uid())
    returning id into v_id;
  else
    update public.inv_suppliers set name = v_name, phone = nullif(btrim(coalesce(p->>'phone', '')), ''), address = nullif(btrim(coalesce(p->>'address', '')), ''),
      gstin = nullif(upper(btrim(coalesce(p->>'gstin', ''))), ''), note = nullif(btrim(coalesce(p->>'note', '')), ''),
      opening_due = coalesce(nullif(p->>'opening_due', '')::numeric, opening_due), is_active = coalesce((p->>'is_active')::boolean, is_active)
    where id = v_id;
  end if;
  return jsonb_build_object('ok', true, 'id', v_id);
end $$;

create or replace function public.inv_suppliers_list()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Not authorized'; end if;
  return jsonb_build_object(
    'suppliers', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'phone', s.phone, 'address', s.address, 'gstin', s.gstin, 'note', s.note,
        'opening_due', s.opening_due, 'is_active', s.is_active, 'due', public._supplier_due(s.id),
        'bought', coalesce((select sum(total) from public.inv_purchases where supplier_id = s.id), 0),
        'paid', coalesce((select sum(amount) from public.inv_supplier_payments where supplier_id = s.id), 0),
        'last_bill', (select max(bill_date) from public.inv_purchases where supplier_id = s.id))
      order by public._supplier_due(s.id) desc, s.name) from public.inv_suppliers s where s.is_active), '[]'::jsonb),
    'total_due', coalesce((select sum(public._supplier_due(id)) from public.inv_suppliers where is_active), 0));
end $$;

create or replace function public.inv_supplier_ledger(p_supplier uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare s public.inv_suppliers%rowtype;
begin
  if not public.is_admin() then raise exception 'Not authorized'; end if;
  select * into s from public.inv_suppliers where id = p_supplier;
  if not found then return jsonb_build_object('ok', false, 'message', 'Supplier not found'); end if;
  return jsonb_build_object('ok', true, 'supplier', to_jsonb(s), 'due', public._supplier_due(s.id),
    'rows', coalesce((select jsonb_agg(x order by x->>'date', x->>'created_at') from (
        select jsonb_build_object('type', 'bill', 'id', p.id, 'date', p.bill_date, 'created_at', p.created_at, 'bill_no', p.bill_no, 'amount', p.total,
               'extra', p.extra_charges, 'note', p.note,
               'lines', (select coalesce(jsonb_agg(jsonb_build_object('item', i.name, 'unit', i.unit, 'qty', m.delta, 'rate', m.unit_cost) order by i.name), '[]')
                           from public.inv_moves m join public.inv_items i on i.id = m.item_id where m.purchase_id = p.id)) x
          from public.inv_purchases p where p.supplier_id = s.id
        union all
        select jsonb_build_object('type', 'pay', 'id', y.id, 'date', y.pay_date, 'created_at', y.created_at, 'amount', y.amount, 'mode', y.mode, 'note', y.note,
               'bill_no', (select bill_no from public.inv_purchases where id = y.purchase_id))
          from public.inv_supplier_payments y where y.supplier_id = s.id) q), '[]'::jsonb));
end $$;

-- One purchase bill: many items in, optional transport/other charges, optional payment now
create or replace function public.inv_purchase_save(p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_sup uuid := nullif(p->>'supplier_id', '')::uuid; v_pid uuid; v_date date := coalesce(nullif(p->>'date', '')::date, (now() at time zone 'Asia/Kolkata')::date);
  v_extra numeric := greatest(coalesce(nullif(p->>'extra', '')::numeric, 0), 0); v_paid numeric := greatest(coalesce(nullif(p->>'paid_now', '')::numeric, 0), 0);
  v_mode text := coalesce(nullif(p->>'mode', ''), 'cash'); l jsonb; it public.inv_items%rowtype; v_q numeric; v_c numeric; v_items numeric := 0; v_n int := 0; v_cash uuid; v_sname text;
begin
  if not public.is_admin() then raise exception 'Not authorized'; end if;
  if v_date > (now() at time zone 'Asia/Kolkata')::date or v_date < (now() at time zone 'Asia/Kolkata')::date - 365 then
    return jsonb_build_object('ok', false, 'message', 'बिल की तारीख़ पिछले 1 साल में हो · Bill date must be within the last year'); end if;
  if v_sup is null and char_length(btrim(coalesce(p->>'supplier_name', ''))) > 0 then
    select id into v_sup from public.inv_suppliers where lower(name) = lower(btrim(p->>'supplier_name'));
    if v_sup is null then insert into public.inv_suppliers(name, created_by) values (left(btrim(p->>'supplier_name'), 120), auth.uid()) returning id into v_sup; end if;
  end if;
  select name into v_sname from public.inv_suppliers where id = v_sup;
  if v_sname is null then return jsonb_build_object('ok', false, 'message', 'सप्लायर चुनें · Choose the supplier'); end if;
  if jsonb_typeof(p->'lines') <> 'array' or jsonb_array_length(p->'lines') = 0 then return jsonb_build_object('ok', false, 'message', 'कम से कम एक सामान जोड़ें · Add at least one item'); end if;
  if v_mode not in ('cash', 'upi', 'bank') then v_mode := 'cash'; end if;

  insert into public.inv_purchases(supplier_id, bill_no, bill_date, extra_charges, note, created_by)
  values (v_sup, nullif(left(btrim(coalesce(p->>'bill_no', '')), 60), ''), v_date, v_extra, nullif(left(btrim(coalesce(p->>'note', '')), 300), ''), auth.uid())
  returning id into v_pid;

  for l in select * from jsonb_array_elements(p->'lines') loop
    v_q := round(coalesce(nullif(l->>'qty', '')::numeric, 0), 3); v_c := greatest(coalesce(nullif(l->>'unit_cost', '')::numeric, 0), 0);
    continue when v_q <= 0;
    select * into it from public.inv_items where id = nullif(l->>'item_id', '')::uuid and is_active for update;
    if not found then raise exception 'एक सामान नहीं मिला · An item in the bill was not found'; end if;
    insert into public.inv_moves(item_id, kind, delta, unit_cost, note, move_date, purchase_id, created_by)
    values (it.id, 'in', v_q, nullif(v_c, 0), left('बिल ' || coalesce(nullif(btrim(p->>'bill_no'), ''), '—') || ' · ' || v_sname, 300), v_date, v_pid, auth.uid());
    if it.supplier is null then update public.inv_items set supplier = left(v_sname, 120) where id = it.id; end if;
    v_items := v_items + round(v_q * v_c, 2); v_n := v_n + 1;
  end loop;
  if v_n = 0 then raise exception 'कम से कम एक सामान की मात्रा लिखें · Enter the quantity for at least one item'; end if;
  update public.inv_purchases set items_total = v_items, total = v_items + v_extra where id = v_pid;

  if v_paid > 0 then
    insert into public.shop_cashbook(entry_date, direction, category, amount, mode, party, note, created_by)
    values (v_date, 'out', 'माल ख़रीद · सप्लायर', round(v_paid, 2), v_mode, left(v_sname, 120), left('बिल ' || coalesce(nullif(btrim(p->>'bill_no'), ''), '—') || ' का भुगतान', 300), auth.uid())
    returning id into v_cash;
    insert into public.inv_supplier_payments(supplier_id, purchase_id, amount, mode, pay_date, note, cash_id, created_by)
    values (v_sup, v_pid, round(v_paid, 2), v_mode, v_date, 'बिल के साथ भुगतान · Paid with bill', v_cash, auth.uid());
  end if;
  return jsonb_build_object('ok', true, 'id', v_pid, 'total', v_items + v_extra, 'items', v_n, 'due', public._supplier_due(v_sup));
end $$;

create or replace function public.inv_supplier_pay(p_supplier uuid, p_amount numeric, p_mode text default 'cash', p_date date default null, p_note text default null, p_purchase uuid default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare s public.inv_suppliers%rowtype; v_cash uuid; d date := coalesce(p_date, (now() at time zone 'Asia/Kolkata')::date); v_mode text := case when p_mode in ('cash', 'upi', 'bank') then p_mode else 'cash' end;
begin
  if not public.is_admin() then raise exception 'Not authorized'; end if;
  select * into s from public.inv_suppliers where id = p_supplier;
  if not found then return jsonb_build_object('ok', false, 'message', 'Supplier not found'); end if;
  if coalesce(p_amount, 0) <= 0 then return jsonb_build_object('ok', false, 'message', 'रक़म लिखें · Enter the amount'); end if;
  if d > (now() at time zone 'Asia/Kolkata')::date or d < (now() at time zone 'Asia/Kolkata')::date - 365 then return jsonb_build_object('ok', false, 'message', 'Date must be within the last year'); end if;
  insert into public.shop_cashbook(entry_date, direction, category, amount, mode, party, note, created_by)
  values (d, 'out', 'माल ख़रीद · सप्लायर', round(p_amount, 2), v_mode, left(s.name, 120), left(coalesce(nullif(btrim(p_note), ''), 'सप्लायर को भुगतान'), 300), auth.uid())
  returning id into v_cash;
  insert into public.inv_supplier_payments(supplier_id, purchase_id, amount, mode, pay_date, note, cash_id, created_by)
  values (s.id, p_purchase, round(p_amount, 2), v_mode, d, nullif(left(btrim(coalesce(p_note, '')), 300), ''), v_cash, auth.uid());
  return jsonb_build_object('ok', true, 'due', public._supplier_due(s.id));
end $$;

-- Owner: remove a wrong bill (stock and cash-book lines go back) or a wrong payment
create or replace function public.inv_purchase_delete(p_purchase uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare m record;
begin
  if not public.is_owner() then raise exception 'Not authorized'; end if;
  if not exists (select 1 from public.inv_purchases where id = p_purchase) then return jsonb_build_object('ok', false, 'message', 'Bill not found'); end if;
  for m in select mv.id, mv.delta, i.stock, i.name from public.inv_moves mv join public.inv_items i on i.id = mv.item_id where mv.purchase_id = p_purchase loop
    if m.stock - m.delta < -0.0001 then
      return jsonb_build_object('ok', false, 'message', m.name || ': यह माल इस्तेमाल हो चुका है, बिल हटाने से स्टॉक माइनस होगा · Already used; stock would go negative');
    end if;
  end loop;
  delete from public.shop_cashbook where id in (select cash_id from public.inv_supplier_payments where purchase_id = p_purchase and cash_id is not null);
  delete from public.inv_supplier_payments where purchase_id = p_purchase;
  delete from public.inv_moves where purchase_id = p_purchase;
  delete from public.inv_purchases where id = p_purchase;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.inv_supplier_payment_delete(p_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_cash uuid;
begin
  if not public.is_owner() then raise exception 'Not authorized'; end if;
  select cash_id into v_cash from public.inv_supplier_payments where id = p_id;
  if not found then return jsonb_build_object('ok', false, 'message', 'Payment not found'); end if;
  delete from public.inv_supplier_payments where id = p_id;
  if v_cash is not null then delete from public.shop_cashbook where id = v_cash; end if;
  return jsonb_build_object('ok', true);
end $$;

-- A bill's stock lines can only be removed with the whole bill
create or replace function public.inv_move_undo(p_id bigint) returns jsonb language plpgsql security definer set search_path = '' as $$
declare m public.inv_moves%rowtype; it public.inv_items%rowtype;
begin
  select * into m from public.inv_moves where id = p_id for update;
  if not found then return jsonb_build_object('ok', false, 'message', 'Entry not found'); end if;
  if m.purchase_id is not null then return jsonb_build_object('ok', false, 'message', 'यह सप्लायर बिल का माल है — सप्लायर में जाकर पूरा बिल हटाएँ · Part of a supplier bill; remove the bill from Suppliers'); end if;
  if not (public.is_owner() or (m.created_by = auth.uid() and m.created_at > now() - interval '24 hours')) then raise exception 'Not authorized'; end if;
  select * into it from public.inv_items where id = m.item_id for update;
  if it.stock - m.delta < -0.0001 then return jsonb_build_object('ok', false, 'message', 'इसे हटाने से स्टॉक माइनस हो जाएगा · Undoing this would make stock negative'); end if;
  if m.cash_id is not null then delete from public.shop_cashbook where id = m.cash_id; end if;
  delete from public.inv_moves where id = m.id;
  return jsonb_build_object('ok', true);
end $$;

-- ============ 4. Stock count sheet ============
create table if not exists public.inv_counts (
  id bigint generated always as identity primary key,
  counted_at timestamptz not null default now(),
  note text check (note is null or char_length(note) <= 300),
  changes jsonb not null default '[]'::jsonb,
  value_diff numeric not null default 0,
  created_by uuid references auth.users(id) on delete set null
);
alter table public.inv_counts enable row level security;
drop policy if exists "team read" on public.inv_counts;
create policy "team read" on public.inv_counts for select to authenticated using ((select public.is_admin()));

create or replace function public.inv_stock_count(p_lines jsonb, p_note text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare l jsonb; it public.inv_items%rowtype; v_c numeric; v_diff numeric; v_changes jsonb := '[]'; v_val numeric := 0; v_id bigint;
begin
  if not public.is_admin() then raise exception 'Not authorized'; end if;
  if jsonb_typeof(p_lines) <> 'array' then return jsonb_build_object('ok', false, 'message', 'Nothing counted'); end if;
  for l in select * from jsonb_array_elements(p_lines) loop
    continue when nullif(l->>'counted', '') is null;
    v_c := round((l->>'counted')::numeric, 3);
    if v_c < 0 then return jsonb_build_object('ok', false, 'message', 'गिनती माइनस नहीं हो सकती · Count cannot be negative'); end if;
    select * into it from public.inv_items where id = (l->>'item_id')::uuid and is_active for update;
    continue when not found;
    v_diff := v_c - it.stock;
    continue when abs(v_diff) < 0.0005;
    insert into public.inv_moves(item_id, kind, delta, note, created_by)
    values (it.id, 'adjust', v_diff, left('गिनती · Stock count' || coalesce(' · ' || nullif(btrim(p_note), ''), ''), 300), auth.uid());
    v_changes := v_changes || jsonb_build_object('item', it.name, 'unit', it.unit, 'was', it.stock, 'counted', v_c, 'diff', v_diff, 'value', round(v_diff * it.unit_cost, 2));
    v_val := v_val + round(v_diff * it.unit_cost, 2);
  end loop;
  insert into public.inv_counts(note, changes, value_diff, created_by) values (nullif(left(btrim(coalesce(p_note, '')), 300), ''), v_changes, v_val, auth.uid()) returning id into v_id;
  return jsonb_build_object('ok', true, 'id', v_id, 'changed', jsonb_array_length(v_changes), 'changes', v_changes, 'value_diff', v_val);
end $$;

create or replace function public.inv_counts_list()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Not authorized'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'at', c.counted_at, 'note', c.note, 'changes', c.changes, 'value_diff', c.value_diff,
      'by', (select split_part(u.email, '@', 1) from auth.users u where u.id = c.created_by)) order by c.id desc)
    from (select * from public.inv_counts order by id desc limit 24) c), '[]'::jsonb);
end $$;

-- ============ 5. Starter materials (0 stock; owner sets quantities, minimums and prices) ============
insert into public.inv_items(name, category, unit, abc, lead_days) values
  ('शीशम लकड़ी · Sheesham wood', 'wood', 'cft', 'A', 5),
  ('साल लकड़ी · Sal wood', 'wood', 'cft', 'A', 5),
  ('आम लकड़ी · Mango wood', 'wood', 'cft', 'B', 5),
  ('प्लाई 19mm · Ply 19mm', 'ply', 'sheet', 'A', 3),
  ('प्लाई 12mm · Ply 12mm', 'ply', 'sheet', 'A', 3),
  ('प्लाई 6mm · Ply 6mm', 'ply', 'sheet', 'B', 3),
  ('MDF / ब्लॉक बोर्ड 18mm · Block board 18mm', 'ply', 'sheet', 'B', 3),
  ('लैमिनेट 1mm · Laminate 1mm', 'ply', 'sheet', 'B', 4),
  ('एज बैंड टेप · Edge band tape', 'accessory', 'm', 'C', 4),
  ('फेविकोल · Fevicol', 'hardware', 'kg', 'A', 2),
  ('कब्ज़ा 4 इंच · Hinge 4 inch', 'hardware', 'pcs', 'B', 2),
  ('ऑटो कब्ज़ा · Auto hinge (soft close)', 'hardware', 'pcs', 'B', 3),
  ('पेंच 1.5 इंच · Screw 1.5 inch', 'hardware', 'pcs', 'A', 2),
  ('कील 2 इंच · Nail 2 inch', 'hardware', 'kg', 'B', 2),
  ('दराज़ चैनल 18 इंच · Drawer channel 18 inch', 'hardware', 'pair', 'B', 3),
  ('हैंडल · Handle', 'accessory', 'pcs', 'C', 3),
  ('ताला · Lock', 'accessory', 'pcs', 'C', 3),
  ('मेलामाइन पॉलिश · Melamine polish', 'polish', 'L', 'A', 3),
  ('PU पॉलिश · PU polish', 'polish', 'L', 'B', 3),
  ('थिनर · Thinner', 'polish', 'L', 'B', 2),
  ('सीलर · Sealer', 'polish', 'L', 'B', 3),
  ('रेगमाल · Sandpaper', 'polish', 'pcs', 'C', 2),
  ('फोम 4 इंच · Foam 4 inch', 'foam', 'sheet', 'B', 4),
  ('सोफ़ा कपड़ा · Sofa fabric', 'foam', 'm', 'B', 4),
  ('काँच 5mm · Glass 5mm', 'glass', 'sqft', 'C', 4)
on conflict ((lower(name))) do nothing;

-- ============ permissions ============
revoke all on function public._product_stock_apply(uuid, int, text, uuid, text), public._order_items_stock_check(), public._order_items_stock_move(),
  public._orders_stock_on_status(), public._inv_moves_project_cost(), public._supplier_due(uuid) from public, anon, authenticated;
revoke all on function public.inv_products_list(), public.inv_product_stock(uuid, text, int, text, int), public.inv_product_history(uuid),
  public.inv_supplier_save(jsonb), public.inv_suppliers_list(), public.inv_supplier_ledger(uuid), public.inv_purchase_save(jsonb),
  public.inv_supplier_pay(uuid, numeric, text, date, text, uuid), public.inv_purchase_delete(uuid), public.inv_supplier_payment_delete(uuid),
  public.inv_stock_count(jsonb, text), public.inv_counts_list(), public.inv_move(uuid, text, numeric, numeric, uuid, text, date, boolean, text), public.inv_move_undo(bigint) from public, anon;
grant execute on function public.inv_products_list(), public.inv_product_stock(uuid, text, int, text, int), public.inv_product_history(uuid),
  public.inv_supplier_save(jsonb), public.inv_suppliers_list(), public.inv_supplier_ledger(uuid), public.inv_purchase_save(jsonb),
  public.inv_supplier_pay(uuid, numeric, text, date, text, uuid), public.inv_purchase_delete(uuid), public.inv_supplier_payment_delete(uuid),
  public.inv_stock_count(jsonb, text), public.inv_counts_list(), public.inv_move(uuid, text, numeric, numeric, uuid, text, date, boolean, text), public.inv_move_undo(bigint) to authenticated;
