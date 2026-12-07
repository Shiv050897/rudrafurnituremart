-- Customer referral lead submissions & conversion/payout tracking
-- Allows any referrer to submit a prospective customer's purchase details on /refer.html,
-- auto-generates a unique referral code, lets the referrer track conversion & payout status
-- using their 10-digit mobile number, and lets Admin mark Converted (Paid / Unpaid) or Not Converted.

create table if not exists public.referral_leads (
  id uuid primary key default gen_random_uuid(),
  referral_code text not null unique check (referral_code ~ '^[A-Z0-9-]{4,24}$'),
  referrer_name text not null check (char_length(referrer_name) between 1 and 120),
  referrer_phone text not null check (referrer_phone ~ '^[6-9][0-9]{9}$'),
  customer_name text not null check (char_length(customer_name) between 1 and 120),
  customer_phone text not null check (customer_phone ~ '^[6-9][0-9]{9}$'),
  furniture_needed text not null check (char_length(furniture_needed) between 1 and 120),
  city_area text check (city_area is null or char_length(city_area) <= 120),
  notes text check (notes is null or char_length(notes) <= 500),
  conversion_status text not null default 'pending' check (conversion_status in ('pending', 'converted', 'not_converted')),
  payout_status text not null default 'unpaid' check (payout_status in ('unpaid', 'paid')),
  reward_amount numeric not null default 0 check (reward_amount >= 0),
  payout_mode text check (payout_mode is null or payout_mode in ('cash', 'upi')),
  admin_note text check (admin_note is null or char_length(admin_note) <= 300),
  converted_at timestamptz,
  paid_at timestamptz,
  updated_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists referral_leads_ref_phone_idx on public.referral_leads(referrer_phone);
create index if not exists referral_leads_cust_phone_idx on public.referral_leads(customer_phone);
create index if not exists referral_leads_status_idx on public.referral_leads(conversion_status, payout_status);

alter table public.referral_leads enable row level security;
drop policy if exists "team read" on public.referral_leads;
create policy "team read" on public.referral_leads for select to authenticated using ((select public.is_admin()));

create or replace function public._gen_lead_ref_code(p_name text) returns text language plpgsql volatile set search_path = '' as $$
declare
  v_pre text := left(upper(regexp_replace(coalesce(p_name, ''), '[^A-Za-z]', '', 'g')), 4);
  v text;
  i int := 0;
begin
  if char_length(v_pre) < 2 then v_pre := 'RFM'; end if;
  loop
    v := 'RFM-' || v_pre || lpad((floor(random() * 10000))::int::text, 4, '0');
    exit when not exists (select 1 from public.referral_leads where referral_code = v);
    i := i + 1;
    if i > 30 then v_pre := left(v_pre, 3) || chr(65 + floor(random() * 26)::int); end if;
  end loop;
  return v;
end $$;

-- Public: referrer submits a friend/customer who wants to buy furniture
create or replace function public.referral_lead_submit(
  p_referrer_name text,
  p_referrer_phone text,
  p_customer_name text,
  p_customer_phone text,
  p_furniture text,
  p_city text default null,
  p_notes text default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_rname text := btrim(coalesce(p_referrer_name, ''));
  v_rphone text := right(regexp_replace(coalesce(p_referrer_phone, ''), '\D', '', 'g'), 10);
  v_cname text := btrim(coalesce(p_customer_name, ''));
  v_cphone text := right(regexp_replace(coalesce(p_customer_phone, ''), '\D', '', 'g'), 10);
  v_item text := btrim(coalesce(p_furniture, ''));
  v_code text;
  v_id uuid;
begin
  if char_length(v_rname) not between 2 and 120 then return jsonb_build_object('ok', false, 'message', 'अपना नाम लिखें · Enter your name'); end if;
  if v_rphone !~ '^[6-9][0-9]{9}$' then return jsonb_build_object('ok', false, 'message', 'अपना सही 10 अंकों का मोबाइल लिखें · Enter your valid 10-digit mobile'); end if;
  if char_length(v_cname) not between 2 and 120 then return jsonb_build_object('ok', false, 'message', 'ग्राहक का नाम लिखें · Enter the customer name'); end if;
  if v_cphone !~ '^[6-9][0-9]{9}$' then return jsonb_build_object('ok', false, 'message', 'ग्राहक का सही 10 अंकों का मोबाइल लिखें · Enter customer valid 10-digit mobile'); end if;
  if v_rphone = v_cphone then return jsonb_build_object('ok', false, 'message', 'अपना ही नंबर ग्राहक के रूप में नहीं डाल सकते · Referrer and customer phone cannot be the same'); end if;
  if char_length(v_item) not between 2 and 120 then return jsonb_build_object('ok', false, 'message', 'कौन-सा फ़र्नीचर चाहिए चुनें · Select furniture needed'); end if;

  v_code := public._gen_lead_ref_code(v_rname);
  insert into public.referral_leads(referral_code, referrer_name, referrer_phone, customer_name, customer_phone, furniture_needed, city_area, notes)
  values (v_code, v_rname, v_rphone, v_cname, v_cphone, v_item, nullif(left(btrim(coalesce(p_city, '')), 120), ''), nullif(left(btrim(coalesce(p_notes, '')), 500), ''))
  returning id into v_id;

  return jsonb_build_object('ok', true, 'id', v_id, 'referral_code', v_code, 'referrer_name', v_rname, 'customer_name', v_cname, 'furniture_needed', v_item);
end $$;

-- Public: referrer tracks all their submitted referrals by their 10-digit mobile number
create or replace function public.referral_lead_track(p_phone text) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_phone text := right(regexp_replace(coalesce(p_phone, ''), '\D', '', 'g'), 10);
  v_rows jsonb;
begin
  if v_phone !~ '^[6-9][0-9]{9}$' then
    return jsonb_build_object('ok', false, 'message', 'सही 10 अंकों का मोबाइल नंबर लिखें · Enter a valid 10-digit mobile number');
  end if;
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', l.id,
    'referral_code', l.referral_code,
    'referrer_name', l.referrer_name,
    'customer_name', public._mask_name(l.customer_name),
    'furniture_needed', l.furniture_needed,
    'city_area', l.city_area,
    'conversion_status', l.conversion_status,
    'payout_status', l.payout_status,
    'reward_amount', l.reward_amount,
    'payout_mode', l.payout_mode,
    'admin_note', l.admin_note,
    'created_at', l.created_at,
    'converted_at', l.converted_at,
    'paid_at', l.paid_at
  ) order by l.created_at desc), '[]'::jsonb) into v_rows
  from public.referral_leads l where l.referrer_phone = v_phone;

  return jsonb_build_object('ok', true, 'phone', v_phone, 'leads', v_rows);
end $$;

-- Admin: list all referral leads
create or replace function public.referral_lead_admin_list() returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Not authorized'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object(
    'id', l.id,
    'referral_code', l.referral_code,
    'referrer_name', l.referrer_name,
    'referrer_phone', l.referrer_phone,
    'customer_name', l.customer_name,
    'customer_phone', l.customer_phone,
    'furniture_needed', l.furniture_needed,
    'city_area', l.city_area,
    'notes', l.notes,
    'conversion_status', l.conversion_status,
    'payout_status', l.payout_status,
    'reward_amount', l.reward_amount,
    'payout_mode', l.payout_mode,
    'admin_note', l.admin_note,
    'created_at', l.created_at,
    'converted_at', l.converted_at,
    'paid_at', l.paid_at
  ) order by l.created_at desc) from public.referral_leads l), '[]'::jsonb);
end $$;

-- Admin: update conversion status (pending / converted / not_converted) & payout status (unpaid / paid)
create or replace function public.referral_lead_admin_update(
  p_id uuid,
  p_conversion_status text,
  p_payout_status text default 'unpaid',
  p_reward_amount numeric default 0,
  p_payout_mode text default null,
  p_admin_note text default null,
  p_add_cashbook boolean default false
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  l public.referral_leads%rowtype;
  v_conv text := coalesce(p_conversion_status, 'pending');
  v_pay text := case when v_conv = 'converted' and p_payout_status = 'paid' then 'paid' else 'unpaid' end;
  v_amt numeric := case when v_conv = 'converted' then greatest(0, round(coalesce(p_reward_amount, 0), 2)) else 0 end;
  v_mode text := case when v_pay = 'paid' and p_payout_mode in ('cash', 'upi') then p_payout_mode else null end;
begin
  if not public.is_admin() then raise exception 'Not authorized'; end if;
  if v_conv not in ('pending', 'converted', 'not_converted') then return jsonb_build_object('ok', false, 'message', 'Invalid status'); end if;
  select * into l from public.referral_leads where id = p_id for update;
  if not found then return jsonb_build_object('ok', false, 'message', 'Referral not found'); end if;

  update public.referral_leads set
    conversion_status = v_conv,
    payout_status = v_pay,
    reward_amount = v_amt,
    payout_mode = v_mode,
    admin_note = nullif(left(btrim(coalesce(p_admin_note, '')), 300), ''),
    converted_at = case when v_conv = 'converted' then coalesce(l.converted_at, now()) else null end,
    paid_at = case when v_pay = 'paid' then coalesce(l.paid_at, now()) else null end,
    updated_by = auth.uid(),
    updated_at = now()
  where id = p_id;

  if p_add_cashbook and v_pay = 'paid' and l.payout_status <> 'paid' and v_amt > 0 then
    insert into public.shop_cashbook(entry_date, direction, category, amount, mode, party, note, created_by)
    values ((now() at time zone 'Asia/Kolkata')::date, 'out', 'रेफ़रल इनाम', v_amt, coalesce(v_mode, 'cash'), left(l.referrer_name, 120), left('रेफ़रल कोड ' || l.referral_code || ' · ग्राहक: ' || l.customer_name, 300), auth.uid());
  end if;

  return jsonb_build_object('ok', true);
end $$;

revoke all on function public._gen_lead_ref_code(text) from public, anon, authenticated;
revoke all on function public.referral_lead_submit(text, text, text, text, text, text, text), public.referral_lead_track(text) from public;
grant execute on function public.referral_lead_submit(text, text, text, text, text, text, text), public.referral_lead_track(text) to anon, authenticated;
revoke all on function public.referral_lead_admin_list(), public.referral_lead_admin_update(uuid, text, text, numeric, text, text, boolean) from public, anon;
grant execute on function public.referral_lead_admin_list(), public.referral_lead_admin_update(uuid, text, text, numeric, text, text, boolean) to authenticated;
