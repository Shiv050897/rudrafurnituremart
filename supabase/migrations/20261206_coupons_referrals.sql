-- Coupons in the Rudra Management bill form + referral programme.
-- Friend: Rs 500 off a bill of Rs 5,000 or more (new customers only, can stack with a coupon).
-- Referrer: Rs 500 (referrals 1-2), Rs 750 (3-5), Rs 1,000 (6+), earned when the friend's order is fully paid.
-- Rewards: used on the referrer's next bill, or paid out in cash by the admin.

-- ---------- columns ----------
alter table public.coupons
  add column if not exists description text check (description is null or char_length(description) <= 200),
  add column if not exists created_by uuid references auth.users(id) on delete set null;

alter table public.orders
  add column if not exists coupon_discount numeric not null default 0 check (coupon_discount >= 0),
  add column if not exists referral_code text,
  add column if not exists referral_discount numeric not null default 0 check (referral_discount >= 0),
  add column if not exists reward_used numeric not null default 0 check (reward_used >= 0),
  add column if not exists reward_code text;

alter table public.customer_payment_submissions add column if not exists offer_snapshot jsonb;

-- ---------- tables ----------
create table if not exists public.coupon_uses (
  id uuid primary key default gen_random_uuid(),
  coupon_id uuid references public.coupons(id) on delete set null,
  code text not null,
  order_id uuid not null references public.orders(id) on delete cascade,
  discount numeric not null default 0,
  source text not null default 'shop' check (source in ('shop', 'website')),
  used_by uuid references auth.users(id) on delete set null,
  used_at timestamptz not null default now(),
  cancelled_at timestamptz,
  unique (order_id, code)
);
create index if not exists coupon_uses_coupon_idx on public.coupon_uses(coupon_id);

create table if not exists public.referral_codes (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[A-Z0-9]{4,20}$'),
  owner_type text not null check (owner_type in ('customer', 'md', 'carpenter', 'admin')),
  user_id uuid references auth.users(id) on delete set null,
  name text not null check (char_length(name) between 1 and 120),
  phone text check (phone is null or phone ~ '^[6-9][0-9]{9}$'),
  is_active boolean not null default true,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create unique index if not exists referral_codes_user_uq on public.referral_codes(user_id) where user_id is not null;
create unique index if not exists referral_codes_customer_phone_uq on public.referral_codes(phone) where owner_type = 'customer';
create index if not exists referral_codes_phone_idx on public.referral_codes(phone);

create table if not exists public.referrals (
  id uuid primary key default gen_random_uuid(),
  code_id uuid not null references public.referral_codes(id) on delete cascade,
  order_id uuid not null unique references public.orders(id) on delete cascade,
  friend_name text,
  friend_phone text not null,
  discount numeric not null default 500,
  status text not null default 'pending' check (status in ('pending', 'qualified', 'cancelled')),
  seq int,
  reward numeric not null default 0,
  qualified_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists referrals_code_idx on public.referrals(code_id);
create index if not exists referrals_friend_idx on public.referrals(friend_phone);

create table if not exists public.referral_rewards (
  id bigint generated always as identity primary key,
  code_id uuid not null references public.referral_codes(id) on delete cascade,
  referral_id uuid references public.referrals(id) on delete set null,
  order_id uuid references public.orders(id) on delete set null,
  kind text not null check (kind in ('earned', 'used_on_bill', 'paid_cash', 'reversed', 'refund')),
  amount numeric not null check (amount <> 0),
  mode text check (mode is null or mode in ('cash', 'upi', 'bank')),
  note text check (note is null or char_length(note) <= 300),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists referral_rewards_code_idx on public.referral_rewards(code_id);
create index if not exists referral_rewards_ref_idx on public.referral_rewards(referral_id);
create index if not exists referral_rewards_order_idx on public.referral_rewards(order_id);

alter table public.coupon_uses enable row level security;
alter table public.referral_codes enable row level security;
alter table public.referrals enable row level security;
alter table public.referral_rewards enable row level security;
-- Read for the team (admin + MD); every write goes through the functions below.
drop policy if exists "team read" on public.coupon_uses;      create policy "team read" on public.coupon_uses      for select to authenticated using ((select public.is_admin()));
drop policy if exists "team read" on public.referral_codes;   create policy "team read" on public.referral_codes   for select to authenticated using ((select public.is_admin()));
drop policy if exists "team read" on public.referrals;        create policy "team read" on public.referrals        for select to authenticated using ((select public.is_admin()));
drop policy if exists "team read" on public.referral_rewards; create policy "team read" on public.referral_rewards for select to authenticated using ((select public.is_admin()));

-- ---------- helpers ----------
create or replace function public._ref_reward_for(n int) returns numeric language sql immutable set search_path = '' as $$
  select case when n <= 2 then 500 when n <= 5 then 750 else 1000 end::numeric;
$$;

create or replace function public._ref_balance(p_code uuid) returns numeric language sql stable set search_path = '' as $$
  select coalesce(sum(amount), 0) from public.referral_rewards where code_id = p_code;
$$;

create or replace function public._mask_name(p text) returns text language sql immutable set search_path = '' as $$
  select case when coalesce(btrim(p), '') = '' then 'ग्राहक' else split_part(btrim(p), ' ', 1) || case when position(' ' in btrim(p)) > 0 then ' ' || left(split_part(btrim(p), ' ', 2), 1) || '.' else '' end end;
$$;

create or replace function public._gen_ref_code(p_name text) returns text language plpgsql volatile set search_path = '' as $$
declare v_pre text := left(upper(regexp_replace(coalesce(p_name, ''), '[^A-Za-z]', '', 'g')), 5); v text; i int := 0;
begin
  if char_length(v_pre) < 3 then v_pre := 'RUDRA'; end if;
  loop
    v := v_pre || lpad((floor(random() * 10000))::int::text, 4, '0');
    exit when not exists (select 1 from public.referral_codes where code = v) and not exists (select 1 from public.coupons where upper(code) = v);
    i := i + 1; if i > 30 then v_pre := v_pre || 'R'; end if;
  end loop;
  return v;
end $$;

-- What a bill would get: coupon, referral and reward, each with its own ok/message.
create or replace function public._offers_calc(p_subtotal numeric, p_phone text, p_coupon text, p_referral text, p_reward numeric, p_order uuid default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_phone text := public.norm_phone(p_phone); v_sub numeric := round(coalesce(p_subtotal, 0), 2);
  v_cc text := nullif(upper(btrim(coalesce(p_coupon, ''))), ''); v_rc text := nullif(upper(btrim(coalesce(p_referral, ''))), '');
  cpn jsonb := null; ref jsonb := null; rw jsonb; d_c numeric := 0; d_r numeric := 0; d_w numeric := 0; v_avail numeric := 0; v_left numeric;
  r public.referral_codes%rowtype; v_codes jsonb;
begin
  if v_cc is not null then
    begin
      d_c := public._apply_coupon(v_cc, v_sub, false);
      cpn := jsonb_build_object('code', v_cc, 'ok', true, 'discount', d_c);
    exception when others then
      d_c := 0; cpn := jsonb_build_object('code', v_cc, 'ok', false, 'discount', 0, 'message', '🎟️ कूपन नहीं चला · ' || sqlerrm);
    end;
  end if;
  if v_rc is not null then
    select * into r from public.referral_codes where code = v_rc and is_active;
    if not found then
      ref := jsonb_build_object('code', v_rc, 'ok', false, 'discount', 0, 'message', '🤝 रेफ़रल कोड नहीं मिला · Referral code not found');
    elsif v_sub < 5000 then
      ref := jsonb_build_object('code', v_rc, 'ok', false, 'discount', 0, 'message', '🤝 रेफ़रल छूट ₹5,000 या ज़्यादा के बिल पर · Referral needs a bill of ₹5,000 or more');
    elsif v_phone !~ '^[6-9][0-9]{9}$' then
      ref := jsonb_build_object('code', v_rc, 'ok', false, 'discount', 0, 'message', '🤝 पहले ग्राहक का मोबाइल लिखें · Enter the customer mobile first');
    elsif r.phone = v_phone then
      ref := jsonb_build_object('code', v_rc, 'ok', false, 'discount', 0, 'message', '🤝 अपना ही कोड नहीं लगा सकते · You cannot use your own code');
    elsif exists (select 1 from public.orders o where public.norm_phone(o.phone) = v_phone and o.status <> 'cancelled' and o.id is distinct from p_order)
       or exists (select 1 from public.referrals x where x.friend_phone = v_phone and x.status <> 'cancelled' and x.order_id is distinct from p_order) then
      ref := jsonb_build_object('code', v_rc, 'ok', false, 'discount', 0, 'message', '🤝 रेफ़रल सिर्फ़ नए ग्राहक के लिए — इस मोबाइल पर पहले ऑर्डर है · Referral is for new customers only');
    else
      d_r := least(500, greatest(v_sub - d_c, 0));
      ref := jsonb_build_object('code', v_rc, 'ok', true, 'discount', d_r, 'owner', public._mask_name(r.name), 'owner_type', r.owner_type);
    end if;
  end if;
  -- reward balance of codes that belong to this mobile number
  if v_phone ~ '^[6-9][0-9]{9}$' then
    select coalesce(sum(public._ref_balance(c.id)), 0), coalesce(jsonb_agg(c.code), '[]') into v_avail, v_codes from public.referral_codes c where c.phone = v_phone;
  end if;
  v_left := greatest(v_sub - d_c - d_r, 0);
  if coalesce(p_reward, 0) > 0 then d_w := least(round(p_reward, 2), greatest(v_avail, 0), v_left); end if;
  rw := jsonb_build_object('available', greatest(v_avail, 0), 'used', d_w, 'codes', coalesce(v_codes, '[]'::jsonb),
         'ok', coalesce(p_reward, 0) <= 0 or d_w > 0, 'message', case when coalesce(p_reward, 0) > 0 and d_w <= 0 then '🎁 इस मोबाइल पर रेफ़रल इनाम नहीं है · No referral reward on this mobile' end);
  return jsonb_build_object('subtotal', v_sub, 'coupon', cpn, 'referral', ref, 'reward', rw, 'discount', d_c + d_r + d_w, 'total', v_sub - d_c - d_r - d_w);
end $$;

-- Offers on an order, for bills, payments and emails (null when there is no discount)
create or replace function public._order_offers(p_order uuid) returns jsonb language sql stable security definer set search_path = '' as $$
  select case when o.discount > 0 or o.coupon_code is not null or o.referral_code is not null or o.reward_used > 0 then
    jsonb_strip_nulls(jsonb_build_object('subtotal', o.subtotal, 'coupon_code', o.coupon_code, 'coupon_discount', nullif(o.coupon_discount, 0),
      'referral_code', o.referral_code, 'referral_discount', nullif(o.referral_discount, 0), 'reward_used', nullif(o.reward_used, 0), 'reward_code', o.reward_code,
      'discount', o.discount, 'total', o.total)) end
  from public.orders o where o.id = p_order;
$$;

-- Put the offers on an order (inside staff_new_order / staff_apply_offers). Raises on any problem.
create or replace function public._apply_offers(p_order uuid, p_offers jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare o public.orders%rowtype; calc jsonb; v_cc text; v_rc text; v_rw numeric; v_need numeric; v_take numeric; v_paid numeric; c record; v_codes text[] := '{}'; v_cp uuid; v_disc numeric;
begin
  select * into o from public.orders where id = p_order for update;
  if o.coupon_code is not null or o.referral_code is not null or o.reward_used > 0 then
    raise exception '🎟️ इस बिल पर छूट पहले से लगी है — पहले हटाएँ · Offers already applied; remove them first';
  end if;
  v_cc := nullif(upper(btrim(coalesce(p_offers->>'coupon', ''))), ''); v_rc := nullif(upper(btrim(coalesce(p_offers->>'referral', ''))), '');
  v_rw := coalesce((p_offers->>'reward')::numeric, 0);
  if v_cc is null and v_rc is null and v_rw <= 0 then return null; end if;
  calc := public._offers_calc(o.subtotal, o.phone, v_cc, v_rc, v_rw, o.id);
  if v_cc is not null and not (calc->'coupon'->>'ok')::boolean then raise exception '%', calc->'coupon'->>'message'; end if;
  if v_rc is not null and not (calc->'referral'->>'ok')::boolean then raise exception '%', calc->'referral'->>'message'; end if;
  if v_rw > 0 and not (calc->'reward'->>'ok')::boolean then raise exception '%', calc->'reward'->>'message'; end if;

  if v_cc is not null then
    perform public._apply_coupon(v_cc, o.subtotal, true);
    select id into v_cp from public.coupons where upper(code) = v_cc;
    insert into public.coupon_uses(coupon_id, code, order_id, discount, source, used_by) values (v_cp, v_cc, o.id, (calc->'coupon'->>'discount')::numeric, 'shop', auth.uid());
  end if;
  if v_rc is not null then
    insert into public.referrals(code_id, order_id, friend_name, friend_phone, discount)
    select id, o.id, o.customer_name, public.norm_phone(o.phone), (calc->'referral'->>'discount')::numeric from public.referral_codes where code = v_rc;
  end if;
  v_need := coalesce((calc->'reward'->>'used')::numeric, 0);
  if v_need > 0 then
    for c in select rc.id, rc.code from public.referral_codes rc where rc.phone = public.norm_phone(o.phone) order by rc.created_at for update loop
      exit when v_need <= 0;
      v_take := least(v_need, public._ref_balance(c.id));
      if v_take > 0 then
        insert into public.referral_rewards(code_id, order_id, kind, amount, note, created_by) values (c.id, o.id, 'used_on_bill', -v_take, left('बिल में इस्तेमाल · Used on order ' || o.order_number, 300), auth.uid());
        v_need := v_need - v_take; v_codes := v_codes || c.code;
      end if;
    end loop;
  end if;
  v_disc := (calc->>'discount')::numeric;
  update public.orders set coupon_code = v_cc, coupon_discount = coalesce((calc->'coupon'->>'discount')::numeric, 0),
    referral_code = v_rc, referral_discount = coalesce((calc->'referral'->>'discount')::numeric, 0),
    reward_used = coalesce((calc->'reward'->>'used')::numeric, 0), reward_code = nullif(array_to_string(v_codes, ', '), ''),
    discount = v_disc, total = subtotal + delivery_charge - v_disc
  where id = o.id;
  select coalesce(sum(amount), 0) into v_paid from public.customer_payment_submissions where order_id = o.id and status = 'verified';
  if o.subtotal + o.delivery_charge - v_disc < v_paid - 0.01 then raise exception '🎟️ छूट के बाद कुल, मिले पैसे से कम हो जाएगा · Total after discount would be less than the money already paid'; end if;
  update public.orders set payment_status = case when v_paid > 0 and v_paid >= total - 0.01 then 'paid' when v_paid > 0 then 'partial' else payment_status end where id = o.id and v_paid > 0;
  return calc;
end $$;

-- Take the offers off an order (mistake, or before changing them)
create or replace function public._clear_offers(p_order uuid, p_cancel boolean default false) returns void language plpgsql security definer set search_path = '' as $$
declare o public.orders%rowtype; r public.referrals%rowtype; u record;
begin
  select * into o from public.orders where id = p_order for update;
  for u in select * from public.coupon_uses where order_id = o.id and cancelled_at is null loop
    update public.coupons set used_count = greatest(used_count - 1, 0) where id = u.coupon_id;
    if p_cancel then update public.coupon_uses set cancelled_at = now() where id = u.id; else delete from public.coupon_uses where id = u.id; end if;
  end loop;
  select * into r from public.referrals where order_id = o.id for update;
  if found then
    if r.status = 'qualified' and r.reward > 0 then
      insert into public.referral_rewards(code_id, referral_id, order_id, kind, amount, note) values (r.code_id, r.id, o.id, 'reversed', -r.reward, left('रेफ़रल रद्द · Referral cancelled: ' || o.order_number, 300));
    end if;
    if p_cancel then update public.referrals set status = 'cancelled', seq = null, reward = 0 where id = r.id; else delete from public.referrals where id = r.id; end if;
  end if;
  insert into public.referral_rewards(code_id, order_id, kind, amount, note, created_by)
  select code_id, o.id, 'refund', -sum(amount), left('इनाम वापस · Reward returned from order ' || o.order_number, 300), auth.uid()
    from public.referral_rewards where order_id = o.id and kind in ('used_on_bill', 'refund') group by code_id having sum(amount) < 0;
  if not p_cancel then
    update public.orders set coupon_code = null, coupon_discount = 0, referral_code = null, referral_discount = 0, reward_used = 0, reward_code = null,
      discount = 0, total = subtotal + delivery_charge where id = o.id;
  end if;
end $$;

-- ---------- referral reward when the friend's order is fully paid ----------
create or replace function public._referral_status_sync() returns trigger language plpgsql security definer set search_path = '' as $$
declare r public.referrals%rowtype; n int;
begin
  if current_setting('rfm.restoring', true) = 'on' then return new; end if;
  if new.status = 'cancelled' and old.status is distinct from 'cancelled' then
    perform public._clear_offers(new.id, true); return new;
  end if;
  select * into r from public.referrals where order_id = new.id for update;
  if not found or r.status = 'cancelled' then return new; end if;
  if new.payment_status = 'paid' and r.status = 'pending' then
    select count(*) + 1 into n from public.referrals where code_id = r.code_id and status = 'qualified';
    update public.referrals set status = 'qualified', seq = n, reward = public._ref_reward_for(n), qualified_at = now() where id = r.id;
    insert into public.referral_rewards(code_id, referral_id, order_id, kind, amount, note)
    values (r.code_id, r.id, new.id, 'earned', public._ref_reward_for(n), left('रेफ़रल #' || n || ' · ' || coalesce(new.customer_name, '') || ' · ' || new.order_number, 300));
  elsif new.payment_status <> 'paid' and r.status = 'qualified' then
    insert into public.referral_rewards(code_id, referral_id, order_id, kind, amount, note)
    values (r.code_id, r.id, new.id, 'reversed', -r.reward, left('भुगतान वापस · Payment reversed: ' || new.order_number, 300));
    update public.referrals set status = 'pending', seq = null, reward = 0, qualified_at = null where id = r.id;
  end if;
  return new;
end $$;
drop trigger if exists referral_status_sync on public.orders;
create trigger referral_status_sync after update of payment_status, status on public.orders for each row execute function public._referral_status_sync();

-- Website checkout (place_order) coupons: remember the coupon amount and where it was used
create or replace function public._orders_coupon_before() returns trigger language plpgsql set search_path = '' as $$
begin
  if new.coupon_code is not null and coalesce(new.coupon_discount, 0) = 0 and new.referral_code is null and coalesce(new.reward_used, 0) = 0 then new.coupon_discount := new.discount; end if;
  return new;
end $$;
drop trigger if exists orders_coupon_before on public.orders;
create trigger orders_coupon_before before insert on public.orders for each row execute function public._orders_coupon_before();

create or replace function public._orders_coupon_after() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.coupon_code is not null then
    insert into public.coupon_uses(coupon_id, code, order_id, discount, source, used_by)
    select c.id, upper(new.coupon_code), new.id, new.discount, 'website', auth.uid() from public.coupons c where upper(c.code) = upper(new.coupon_code)
    on conflict (order_id, code) do nothing;
  end if;
  return new;
end $$;
drop trigger if exists orders_coupon_after on public.orders;
create trigger orders_coupon_after after insert on public.orders for each row execute function public._orders_coupon_after();

-- Keep a copy of the offers with every payment and on every bill
create or replace function public._payment_offer_snapshot() returns trigger language plpgsql security definer set search_path = '' as $$
begin new.offer_snapshot := public._order_offers(new.order_id); return new; end $$;
drop trigger if exists payment_offer_snapshot on public.customer_payment_submissions;
create trigger payment_offer_snapshot before insert on public.customer_payment_submissions for each row execute function public._payment_offer_snapshot();

create or replace function public._bill_offers() returns trigger language plpgsql security definer set search_path = '' as $$
declare v jsonb := public._order_offers(new.order_id);
begin
  if v is not null then new.bill_data := coalesce(new.bill_data, '{}'::jsonb) || jsonb_build_object('offers', v, 'discount', v->'discount'); end if;
  return new;
end $$;
drop trigger if exists bill_offers on public.bill_requests;
create trigger bill_offers before insert or update of bill_data, request_status on public.bill_requests for each row execute function public._bill_offers();

-- ---------- Rudra Management: bill form ----------
create or replace function public.staff_offer_preview(p_subtotal numeric, p_phone text, p_coupon text default null, p_referral text default null, p_reward numeric default 0, p_order uuid default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Not authorized'; end if;
  return public._offers_calc(p_subtotal, p_phone, p_coupon, p_referral, p_reward, p_order);
end $$;

create or replace function public.staff_apply_offers(p_order uuid, p_offers jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare o public.orders%rowtype; v jsonb; v_paid numeric;
begin
  if not public.is_admin() then raise exception 'Not authorized'; end if;
  select * into o from public.orders where id = p_order;
  if not found or o.status = 'cancelled' then return jsonb_build_object('ok', false, 'message', 'ऑर्डर नहीं मिला · Order not found'); end if;
  if exists (select 1 from public.bill_requests where order_id = o.id and request_status = 'approved') then
    return jsonb_build_object('ok', false, 'message', '🧾 बिल बन चुका है, छूट नहीं बदल सकते · Bill already made; offers cannot change');
  end if;
  if coalesce(p_offers->>'clear', '') = 'true' then perform public._clear_offers(o.id, false); end if;
  v := public._apply_offers(o.id, p_offers);
  select coalesce(sum(amount), 0) into v_paid from public.customer_payment_submissions where order_id = o.id and status = 'verified';
  update public.orders set payment_status = case when v_paid > 0 and v_paid >= total - 0.01 then 'paid' when v_paid > 0 then 'partial' else 'pending' end
   where id = o.id and payment_status is distinct from case when v_paid > 0 and v_paid >= total - 0.01 then 'paid' when v_paid > 0 then 'partial' else 'pending' end;
  return jsonb_build_object('ok', true, 'offers', v, 'total', (select total from public.orders where id = o.id));
end $$;

drop function if exists public.staff_new_order(jsonb, jsonb, jsonb, date, text, text);
create or replace function public.staff_new_order(p_customer jsonb, p_items jsonb, p_payment jsonb default null, p_date date default null, p_status text default 'confirmed', p_note text default null, p_offers jsonb default null)
returns jsonb language plpgsql security definer set search_path = 'public' as $function$
declare v_name text := btrim(coalesce(p_customer->>'name','')); v_phone text := right(regexp_replace(coalesce(p_customer->>'phone',''), '\D', '', 'g'), 10);
  v_email text := nullif(lower(btrim(coalesce(p_customer->>'email',''))), ''); v_addr text := nullif(btrim(coalesce(p_customer->>'address','')), '');
  v_city text := coalesce(nullif(btrim(coalesce(p_customer->>'city','')), ''), 'Jaunpur'); v_pin text := coalesce(nullif(btrim(coalesce(p_customer->>'pincode','')), ''), '222125');
  v_total numeric := 0; it jsonb; v_id uuid; v_no text; d date := coalesce(p_date, (now() at time zone 'Asia/Kolkata')::date); v_amt numeric; r jsonb := '{}'::jsonb; v_off jsonb;
begin
  if not public.is_admin() then raise exception 'Not authorized'; end if;
  if char_length(v_name) not between 1 and 120 then return jsonb_build_object('ok', false, 'message', 'ग्राहक का नाम लिखें · Enter customer name'); end if;
  if v_phone !~ '^[6-9][0-9]{9}$' then return jsonb_build_object('ok', false, 'message', 'सही 10 अंकों का मोबाइल लिखें · Enter a valid 10-digit mobile'); end if;
  if v_email is not null and v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then return jsonb_build_object('ok', false, 'message', 'ईमेल सही नहीं · Email looks wrong'); end if;
  if v_pin !~ '^[1-9][0-9]{5}$' then return jsonb_build_object('ok', false, 'message', 'पिन कोड 6 अंक · PIN must be 6 digits'); end if;
  if d > (now() at time zone 'Asia/Kolkata')::date then return jsonb_build_object('ok', false, 'message', 'आगे की तारीख नहीं · Date cannot be in the future'); end if;
  if p_status not in ('received','confirmed','design_approved','manufacturing','finishing','ready_for_delivery','out_for_delivery','delivered') then p_status := 'confirmed'; end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 or jsonb_array_length(p_items) > 30 then return jsonb_build_object('ok', false, 'message', 'कम से कम एक सामान लिखें · Add at least one item'); end if;
  for it in select * from jsonb_array_elements(p_items) loop
    if char_length(btrim(coalesce(it->>'name',''))) not between 1 and 160 or coalesce((it->>'qty')::numeric, 0) not between 1 and 1000 or coalesce((it->>'rate')::numeric, -1) < 0 then
      return jsonb_build_object('ok', false, 'message', 'हर सामान का नाम, नग और दाम लिखें · Fill name, quantity and price for every item');
    end if;
    v_total := v_total + round((it->>'qty')::numeric * (it->>'rate')::numeric, 2);
  end loop;
  if v_total <= 0 then return jsonb_build_object('ok', false, 'message', 'कुल रक़म 0 है · Total is zero'); end if;
  v_no := 'RFM-' || to_char(d, 'YYMMDD') || '-' || upper(substr(md5(gen_random_uuid()::text), 1, 5));
  insert into orders(order_number, user_id, customer_name, phone, email, address_line, city, state, pincode, notes, subtotal, delivery_charge, discount, total, payment_method, payment_status, status, internal_notes, created_at)
  values (v_no, null, v_name, v_phone, v_email, coalesce(v_addr, 'दुकान से ख़रीद · Shop counter sale'), v_city, 'Uttar Pradesh', v_pin, nullif(left(btrim(coalesce(p_note,'')),1000),''),
          v_total, 0, 0, v_total, 'store', 'pending', p_status, 'Made in Rudra Management by ' || coalesce(public.my_role(),'team'),
          case when d = (now() at time zone 'Asia/Kolkata')::date then now() else (d + time '12:00') at time zone 'Asia/Kolkata' end)
  returning id into v_id;
  insert into order_items(order_id, product_id, product_name, unit_price, quantity, line_total, selected_size)
  select v_id, null, left(btrim(x->>'name'),160), (x->>'rate')::numeric, (x->>'qty')::int, round((x->>'qty')::numeric * (x->>'rate')::numeric, 2), nullif(left(btrim(coalesce(x->>'size','')),120),'')
    from jsonb_array_elements(p_items) x;
  if p_offers is not null and jsonb_typeof(p_offers) = 'object' then
    v_off := public._apply_offers(v_id, p_offers);
    select total into v_total from orders where id = v_id;
  end if;
  v_amt := round(coalesce((p_payment->>'amount')::numeric, 0), 2);
  if v_amt > 0 then
    r := public.record_payment(v_id, v_amt, coalesce(p_payment->>'mode','cash'), nullif(p_payment->>'ref',''));
    if not coalesce((r->>'ok')::boolean, false) then raise exception '%', coalesce(r->>'message', 'payment failed'); end if;
  end if;
  return jsonb_build_object('ok', true, 'order_id', v_id, 'order_number', v_no, 'total', v_total, 'paid', v_amt, 'balance', v_total - v_amt, 'invoice_number', r->>'invoice_number', 'offers', v_off);
end $function$;
revoke all on function public.staff_new_order(jsonb, jsonb, jsonb, date, text, text, jsonb) from public, anon;
grant execute on function public.staff_new_order(jsonb, jsonb, jsonb, date, text, text, jsonb) to authenticated;

-- Item edits re-price the offers (percent coupons, the Rs 5,000 referral minimum, rewards never more than the bill)
create or replace function public.staff_update_order(p_order uuid, p_customer jsonb, p_items jsonb default null)
returns jsonb language plpgsql security definer set search_path = 'public' as $function$
declare o orders%rowtype; v_phone text; v_email text; v_total numeric := 0; it jsonb; v_paid numeric; v_dc numeric; v_disc numeric;
begin
  if not public.is_admin() then raise exception 'Not authorized'; end if;
  select * into o from orders where id = p_order for update;
  if not found then return jsonb_build_object('ok', false, 'message', 'Order not found'); end if;
  v_phone := right(regexp_replace(coalesce(p_customer->>'phone', o.phone), '\D', '', 'g'), 10);
  v_email := nullif(lower(btrim(coalesce(p_customer->>'email', coalesce(o.email,'')))), '');
  if v_phone !~ '^[6-9][0-9]{9}$' then return jsonb_build_object('ok', false, 'message', 'सही 10 अंकों का मोबाइल लिखें · Enter a valid 10-digit mobile'); end if;
  if v_email is not null and v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then return jsonb_build_object('ok', false, 'message', 'ईमेल सही नहीं · Email looks wrong'); end if;
  if (o.referral_code is not null or o.reward_used > 0) and v_phone <> public.norm_phone(o.phone) then
    return jsonb_build_object('ok', false, 'message', '🤝 रेफ़रल/इनाम लगा है — मोबाइल बदलने से पहले छूट हटाएँ · Remove the referral/reward before changing the mobile');
  end if;
  update orders set customer_name = coalesce(nullif(left(btrim(coalesce(p_customer->>'name','')),120),''), customer_name), phone = v_phone, email = v_email,
    address_line = coalesce(nullif(btrim(coalesce(p_customer->>'address','')),''), address_line) where id = o.id;
  update bill_requests set customer_name = (select customer_name from orders where id = o.id), phone = v_phone, email = v_email where order_id = o.id;
  update referrals set friend_name = (select customer_name from orders where id = o.id) where order_id = o.id;
  if p_items is not null and jsonb_typeof(p_items) = 'array' and jsonb_array_length(p_items) > 0 then
    if exists (select 1 from bill_requests where order_id = o.id and request_status = 'approved') then
      return jsonb_build_object('ok', false, 'message', 'ग्राहक की जानकारी सेव हुई। बिल बन चुका है, इसलिए सामान नहीं बदल सकते · Details saved; items cannot change after the bill is made');
    end if;
    for it in select * from jsonb_array_elements(p_items) loop
      if char_length(btrim(coalesce(it->>'name',''))) not between 1 and 160 or coalesce((it->>'qty')::numeric,0) not between 1 and 1000 or coalesce((it->>'rate')::numeric,-1) < 0 then
        return jsonb_build_object('ok', false, 'message', 'हर सामान का नाम, नग और दाम लिखें · Fill name, quantity and price for every item');
      end if;
      v_total := v_total + round((it->>'qty')::numeric * (it->>'rate')::numeric, 2);
    end loop;
    v_dc := o.coupon_discount;
    if o.coupon_code is not null then
      begin v_dc := public._apply_coupon(o.coupon_code, v_total, false);
      exception when others then
        if not exists (select 1 from coupons where upper(code) = upper(o.coupon_code) and v_total >= min_order) then
          return jsonb_build_object('ok', false, 'message', '🎟️ नए कुल पर कूपन ' || o.coupon_code || ' नहीं चलेगा — पहले छूट हटाएँ · Coupon no longer fits the new total; remove offers first');
        end if;
        v_dc := least(o.coupon_discount, v_total);  -- coupon switched off/used up since: keep the amount given
      end;
    end if;
    if o.referral_code is not null and v_total < 5000 then
      return jsonb_build_object('ok', false, 'message', '🤝 रेफ़रल छूट ₹5,000 से कम पर नहीं — पहले छूट हटाएँ · Referral needs ₹5,000+; remove offers first');
    end if;
    v_disc := v_dc + o.referral_discount + o.reward_used;
    if v_disc > v_total then return jsonb_build_object('ok', false, 'message', '🎟️ छूट, बिल से ज़्यादा हो जाएगी — पहले छूट हटाएँ · Discount would be more than the bill; remove offers first'); end if;
    select coalesce(sum(amount),0) into v_paid from customer_payment_submissions where order_id = o.id and status = 'verified';
    if v_total + o.delivery_charge - v_disc < v_paid - 0.01 then return jsonb_build_object('ok', false, 'message', 'नया कुल, मिले पैसे से कम है · New total is less than the money already paid'); end if;
    delete from order_items where order_id = o.id;
    insert into order_items(order_id, product_id, product_name, unit_price, quantity, line_total, selected_size)
    select o.id, null, left(btrim(x->>'name'),160), (x->>'rate')::numeric, (x->>'qty')::int, round((x->>'qty')::numeric * (x->>'rate')::numeric, 2), nullif(left(btrim(coalesce(x->>'size','')),120),'') from jsonb_array_elements(p_items) x;
    update coupon_uses set discount = v_dc where order_id = o.id and cancelled_at is null;
    update orders set subtotal = v_total, coupon_discount = v_dc, discount = v_disc, total = v_total + delivery_charge - v_disc,
      payment_status = case when v_paid >= v_total + delivery_charge - v_disc - 0.01 and v_paid > 0 then 'paid' when v_paid > 0 then 'partial' else 'pending' end where id = o.id;
  end if;
  return jsonb_build_object('ok', true);
end $function$;

create or replace function public.staff_order_detail(p_order uuid) returns jsonb language plpgsql stable security definer set search_path = 'public' as $function$
begin
  if not public.is_admin() then raise exception 'Not authorized'; end if;
  return (select jsonb_build_object('id', o.id, 'order_number', o.order_number, 'name', o.customer_name, 'phone', o.phone, 'email', o.email, 'address', o.address_line, 'total', o.total, 'created_at', o.created_at,
     'subtotal', o.subtotal, 'discount', o.discount, 'offers', public._order_offers(o.id),
     'billed', exists (select 1 from bill_requests b where b.order_id = o.id and b.request_status = 'approved'),
     'paid', coalesce((select sum(amount) from customer_payment_submissions p where p.order_id = o.id and p.status = 'verified'),0),
     'items', (select coalesce(jsonb_agg(jsonb_build_object('name', i.product_name, 'qty', i.quantity, 'rate', i.unit_price, 'size', coalesce(i.selected_size, i.custom_dimensions)) order by i.id), '[]') from order_items i where i.order_id = o.id),
     'payments', (select coalesce(jsonb_agg(jsonb_build_object('date', coalesce(p.verified_at, p.submitted_at), 'amount', p.amount, 'mode', p.mode, 'status', p.status, 'ref', p.transaction_reference, 'offers', p.offer_snapshot) order by p.submitted_at), '[]') from customer_payment_submissions p where p.order_id = o.id))
   from orders o where o.id = p_order);
end $function$;

-- ---------- referral codes ----------
create or replace function public._ref_summary(p_code uuid, p_full boolean) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', c.id, 'code', c.code, 'name', c.name, 'owner_type', c.owner_type, 'phone', case when p_full then c.phone end, 'is_active', c.is_active, 'created_at', c.created_at,
    'balance', public._ref_balance(c.id),
    'earned', coalesce((select sum(amount) from public.referral_rewards where code_id = c.id and kind in ('earned', 'reversed')), 0),
    'used', -coalesce((select sum(amount) from public.referral_rewards where code_id = c.id and kind in ('used_on_bill', 'refund')), 0),
    'paid', -coalesce((select sum(amount) from public.referral_rewards where code_id = c.id and kind = 'paid_cash'), 0),
    'qualified', (select count(*) from public.referrals where code_id = c.id and status = 'qualified'),
    'pending', (select count(*) from public.referrals where code_id = c.id and status = 'pending'),
    'next_reward', public._ref_reward_for((select count(*)::int + 1 from public.referrals where code_id = c.id and status = 'qualified')),
    'referrals', (select coalesce(jsonb_agg(jsonb_build_object('friend', case when p_full then x.friend_name else public._mask_name(x.friend_name) end,
        'phone', case when p_full then x.friend_phone end, 'order_number', case when p_full then o.order_number end, 'order_total', case when p_full then o.total end,
        'date', x.created_at, 'status', x.status, 'payment_status', o.payment_status, 'seq', x.seq, 'reward', x.reward) order by x.created_at desc), '[]')
      from public.referrals x join public.orders o on o.id = x.order_id where x.code_id = c.id),
    'ledger', case when p_full then (select coalesce(jsonb_agg(jsonb_build_object('date', l.created_at, 'kind', l.kind, 'amount', l.amount, 'mode', l.mode, 'note', l.note,
        'order_number', (select order_number from public.orders where id = l.order_id)) order by l.created_at desc), '[]') from public.referral_rewards l where l.code_id = c.id) end)
  from public.referral_codes c where c.id = p_code;
$$;

-- Team member's own code (MD / carpenter / admin), made on first open
create or replace function public.my_referral() returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_role text := public.my_role(); v_name text; v_phone text;
begin
  if v_role is null then raise exception 'Not authorized'; end if;
  select id into v_id from public.referral_codes where user_id = auth.uid();
  if v_id is null then
    select coalesce((select w.name from public.shop_workers w where w.user_id = auth.uid() limit 1), (select p.full_name from public.customer_profiles p where p.id = auth.uid()), split_part((select email from auth.users where id = auth.uid()), '@', 1)),
           coalesce((select right(regexp_replace(w.phone, '\D', '', 'g'), 10) from public.shop_workers w where w.user_id = auth.uid() limit 1), (select p.phone from public.customer_profiles p where p.id = auth.uid()))
      into v_name, v_phone;
    if v_phone !~ '^[6-9][0-9]{9}$' then v_phone := null; end if;
    insert into public.referral_codes(code, owner_type, user_id, name, phone, created_by)
    values (public._gen_ref_code(v_name), case v_role when 'staff' then 'md' when 'senior_carpenter' then 'carpenter' else 'admin' end, auth.uid(), left(coalesce(nullif(btrim(v_name), ''), 'Team'), 120), v_phone, auth.uid())
    returning id into v_id;
  end if;
  return public._ref_summary(v_id, true);
end $$;

-- Customer gets their code on refer.html: name + mobile of an earlier order
create or replace function public.referral_customer_code(p_name text, p_phone text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_phone text := public.norm_phone(p_phone); v_first text := lower(split_part(btrim(coalesce(p_name, '')), ' ', 1)); v_id uuid; v_full text;
begin
  if v_phone !~ '^[6-9][0-9]{9}$' then return jsonb_build_object('ok', false, 'message', 'सही 10 अंकों का मोबाइल लिखें · Enter a valid 10-digit mobile'); end if;
  if char_length(v_first) < 2 then return jsonb_build_object('ok', false, 'message', 'अपना नाम लिखें · Enter your name'); end if;
  select o.customer_name into v_full from public.orders o where public.norm_phone(o.phone) = v_phone and o.status <> 'cancelled'
     and lower(split_part(btrim(o.customer_name), ' ', 1)) = v_first order by o.created_at desc limit 1;
  if v_full is null then
    return jsonb_build_object('ok', false, 'message', 'इस नाम और मोबाइल पर कोई ख़रीद नहीं मिली। कोड दुकान से ख़रीदारी के बाद मिलता है — 94517 13626 पर कॉल करें। · No purchase found for this name and mobile. Codes are for our customers — call 94517 13626.');
  end if;
  select id into v_id from public.referral_codes where phone = v_phone and owner_type = 'customer';
  if v_id is null then
    insert into public.referral_codes(code, owner_type, name, phone) values (public._gen_ref_code(v_full), 'customer', left(btrim(v_full), 120), v_phone)
    on conflict (phone) where owner_type = 'customer' do nothing returning id into v_id;
    if v_id is null then select id into v_id from public.referral_codes where phone = v_phone and owner_type = 'customer'; end if;
  end if;
  if not (select is_active from public.referral_codes where id = v_id) then return jsonb_build_object('ok', false, 'message', 'यह कोड बंद है, दुकान से बात करें · This code is switched off, please call the shop'); end if;
  return jsonb_build_object('ok', true) || public._ref_summary(v_id, false);
end $$;

-- Friend landing on refer.html?code=X
create or replace function public.referral_check(p_code text) returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce((select jsonb_build_object('ok', true, 'code', c.code, 'from', public._mask_name(c.name)) from public.referral_codes c where c.code = upper(btrim(coalesce(p_code, ''))) and c.is_active),
    jsonb_build_object('ok', false, 'message', 'यह कोड नहीं मिला · Code not found'));
$$;

-- ---------- admin portal ----------
create or replace function public.coupon_admin_list() returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Not authorized'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'code', c.code, 'discount_type', c.discount_type, 'value', c.value, 'max_discount', c.max_discount, 'min_order', c.min_order,
      'max_uses', c.max_uses, 'used_count', c.used_count, 'expires_at', c.expires_at, 'is_active', c.is_active, 'description', c.description, 'created_at', c.created_at,
      'total_discount', coalesce((select sum(u.discount) from public.coupon_uses u where u.coupon_id = c.id and u.cancelled_at is null), 0),
      'uses', (select coalesce(jsonb_agg(jsonb_build_object('order_number', o.order_number, 'customer', o.customer_name, 'phone', o.phone, 'total', o.total, 'discount', u.discount,
          'source', u.source, 'used_at', u.used_at, 'cancelled', u.cancelled_at is not null, 'by', (select email from auth.users where id = u.used_by), 'payment_status', o.payment_status) order by u.used_at desc), '[]')
        from public.coupon_uses u join public.orders o on o.id = u.order_id where u.coupon_id = c.id))
    order by c.is_active desc, c.created_at desc) from public.coupons c), '[]'::jsonb);
end $$;

create or replace function public.coupon_admin_save(p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_code text := upper(btrim(coalesce(p->>'code', ''))); v_type text := coalesce(p->>'discount_type', 'fixed'); v_val numeric := (nullif(p->>'value', ''))::numeric; v_id uuid;
begin
  if not public.is_admin() then raise exception 'Not authorized'; end if;
  if v_code !~ '^[A-Z0-9_-]{3,30}$' then return jsonb_build_object('ok', false, 'message', 'Code: 3–30 letters/numbers · कोड 3–30 अक्षर/अंक'); end if;
  if v_type not in ('percent', 'fixed') then return jsonb_build_object('ok', false, 'message', 'Choose ₹ or %'); end if;
  if v_val is null or v_val <= 0 or (v_type = 'percent' and v_val > 90) then return jsonb_build_object('ok', false, 'message', 'Enter the discount (percent up to 90) · छूट लिखें'); end if;
  if exists (select 1 from public.referral_codes where code = v_code) then return jsonb_build_object('ok', false, 'message', 'This code is a referral code · यह रेफ़रल कोड है'); end if;
  if exists (select 1 from public.coupons where upper(code) = v_code) then return jsonb_build_object('ok', false, 'message', 'Code already exists · कोड पहले से है'); end if;
  insert into public.coupons(code, discount_type, value, max_discount, min_order, max_uses, expires_at, is_active, description, created_by)
  values (v_code, v_type, v_val, nullif(p->>'max_discount', '')::numeric, coalesce(nullif(p->>'min_order', '')::numeric, 0), nullif(p->>'max_uses', '')::int,
          case when nullif(p->>'expires_on', '') is not null then ((p->>'expires_on')::date + time '23:59:59') at time zone 'Asia/Kolkata' end, true,
          nullif(left(btrim(coalesce(p->>'description', '')), 200), ''), auth.uid())
  returning id into v_id;
  return jsonb_build_object('ok', true, 'id', v_id, 'code', v_code);
end $$;

create or replace function public.coupon_admin_toggle(p_id uuid, p_active boolean) returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Not authorized'; end if;
  update public.coupons set is_active = p_active where id = p_id;
  return jsonb_build_object('ok', found);
end $$;

create or replace function public.referral_admin_list() returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Not authorized'; end if;
  return coalesce((select jsonb_agg(public._ref_summary(c.id, true) order by c.is_active desc, c.created_at desc) from public.referral_codes c), '[]'::jsonb);
end $$;

create or replace function public.referral_admin_create(p_name text, p_phone text, p_type text default 'customer') returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_phone text := nullif(public.norm_phone(p_phone), ''); v_id uuid;
begin
  if not public.is_admin() then raise exception 'Not authorized'; end if;
  if char_length(btrim(coalesce(p_name, ''))) not between 1 and 120 then return jsonb_build_object('ok', false, 'message', 'Enter the name · नाम लिखें'); end if;
  if p_type not in ('customer', 'md', 'carpenter') then p_type := 'customer'; end if;
  if v_phone is not null and v_phone !~ '^[6-9][0-9]{9}$' then return jsonb_build_object('ok', false, 'message', 'Enter a valid 10-digit mobile · सही मोबाइल लिखें'); end if;
  if p_type = 'customer' and v_phone is null then return jsonb_build_object('ok', false, 'message', 'Customer codes need a mobile · ग्राहक का मोबाइल ज़रूरी'); end if;
  if p_type = 'customer' and exists (select 1 from public.referral_codes where phone = v_phone and owner_type = 'customer') then
    return jsonb_build_object('ok', false, 'message', 'This mobile already has a code · इस मोबाइल का कोड पहले से है');
  end if;
  insert into public.referral_codes(code, owner_type, name, phone, created_by) values (public._gen_ref_code(p_name), p_type, left(btrim(p_name), 120), v_phone, auth.uid()) returning id into v_id;
  return jsonb_build_object('ok', true) || public._ref_summary(v_id, true);
end $$;

create or replace function public.referral_admin_toggle(p_id uuid, p_active boolean) returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_owner() then raise exception 'Not authorized'; end if;
  update public.referral_codes set is_active = p_active where id = p_id;
  return jsonb_build_object('ok', found);
end $$;

-- Admin pays a referral reward in cash (or UPI/bank): ledger + cash book "money out"
create or replace function public.referral_payout(p_id uuid, p_amount numeric, p_mode text default 'cash', p_note text default null) returns jsonb language plpgsql security definer set search_path = '' as $$
declare c public.referral_codes%rowtype; v_amt numeric := round(coalesce(p_amount, 0), 2); v_bal numeric;
begin
  if not public.is_owner() then raise exception 'Not authorized'; end if;
  if p_mode not in ('cash', 'upi', 'bank') then return jsonb_build_object('ok', false, 'message', 'Choose cash, UPI or bank'); end if;
  select * into c from public.referral_codes where id = p_id for update;
  if not found then return jsonb_build_object('ok', false, 'message', 'Code not found'); end if;
  v_bal := public._ref_balance(c.id);
  if v_amt <= 0 then return jsonb_build_object('ok', false, 'message', 'Enter the amount · रक़म लिखें'); end if;
  if v_amt > v_bal + 0.01 then return jsonb_build_object('ok', false, 'message', 'More than the reward balance · बाक़ी इनाम से ज़्यादा', 'balance', v_bal); end if;
  insert into public.referral_rewards(code_id, kind, amount, mode, note, created_by) values (c.id, 'paid_cash', -v_amt, p_mode, nullif(left(btrim(coalesce(p_note, '')), 300), ''), auth.uid());
  insert into public.shop_cashbook(entry_date, direction, category, amount, mode, party, note, created_by)
  values ((now() at time zone 'Asia/Kolkata')::date, 'out', 'रेफ़रल इनाम', v_amt, p_mode, left(c.name, 120), left('रेफ़रल कोड ' || c.code || coalesce(' · ' || nullif(btrim(p_note), ''), ''), 300), auth.uid());
  return jsonb_build_object('ok', true, 'balance', v_bal - v_amt);
end $$;

-- ---------- grants ----------
revoke all on function public._offers_calc(numeric, text, text, text, numeric, uuid), public._order_offers(uuid), public._apply_offers(uuid, jsonb), public._clear_offers(uuid, boolean),
  public._ref_summary(uuid, boolean), public._gen_ref_code(text), public._ref_balance(uuid), public._referral_status_sync(), public._orders_coupon_after(), public._payment_offer_snapshot(), public._bill_offers()
  from public, anon, authenticated;
revoke all on function public.staff_offer_preview(numeric, text, text, text, numeric, uuid), public.staff_apply_offers(uuid, jsonb), public.my_referral(),
  public.coupon_admin_list(), public.coupon_admin_save(jsonb), public.coupon_admin_toggle(uuid, boolean), public.referral_admin_list(),
  public.referral_admin_create(text, text, text), public.referral_admin_toggle(uuid, boolean), public.referral_payout(uuid, numeric, text, text) from public, anon;
grant execute on function public.staff_offer_preview(numeric, text, text, text, numeric, uuid), public.staff_apply_offers(uuid, jsonb), public.my_referral(),
  public.coupon_admin_list(), public.coupon_admin_save(jsonb), public.coupon_admin_toggle(uuid, boolean), public.referral_admin_list(),
  public.referral_admin_create(text, text, text), public.referral_admin_toggle(uuid, boolean), public.referral_payout(uuid, numeric, text, text) to authenticated;
revoke all on function public.referral_customer_code(text, text), public.referral_check(text) from public;
grant execute on function public.referral_customer_code(text, text), public.referral_check(text) to anon, authenticated;
