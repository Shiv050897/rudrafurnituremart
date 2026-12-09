-- Make customer mobile number optional in staff_new_order and staff_update_order RPCs
-- If a mobile number IS provided, it must still be a valid 10-digit Indian number (6-9XXXXXXXXX).

create or replace function public.staff_new_order(
  p_customer jsonb,
  p_items jsonb,
  p_payment jsonb default null,
  p_date date default null,
  p_status text default 'confirmed',
  p_note text default null,
  p_offers jsonb default null
)
returns jsonb language plpgsql security definer set search_path = 'public' as $function$
declare
  v_name text := btrim(coalesce(p_customer->>'name',''));
  v_phone text := right(regexp_replace(coalesce(p_customer->>'phone',''), '\D', '', 'g'), 10);
  v_email text := nullif(lower(btrim(coalesce(p_customer->>'email',''))), '');
  v_addr text := nullif(btrim(coalesce(p_customer->>'address','')), '');
  v_city text := coalesce(nullif(btrim(coalesce(p_customer->>'city','')), ''), 'Jaunpur');
  v_pin text := coalesce(nullif(btrim(coalesce(p_customer->>'pincode','')), ''), '222125');
  v_total numeric := 0; it jsonb; v_id uuid; v_no text;
  d date := coalesce(p_date, (now() at time zone 'Asia/Kolkata')::date);
  v_amt numeric; r jsonb := '{}'::jsonb; v_off jsonb;
begin
  if not public.is_admin() then raise exception 'Not authorized'; end if;
  if char_length(v_name) not between 1 and 120 then return jsonb_build_object('ok', false, 'message', 'ग्राहक का नाम लिखें · Enter customer name'); end if;
  if v_phone <> '' and v_phone !~ '^[6-9][0-9]{9}$' then return jsonb_build_object('ok', false, 'message', 'मोबाइल लिखें तो सही 10 अंकों का लिखें · Enter a valid 10-digit mobile or leave blank'); end if;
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

create or replace function public.staff_update_order(p_order uuid, p_customer jsonb, p_items jsonb default null)
returns jsonb language plpgsql security definer set search_path = 'public' as $function$
declare o orders%rowtype; v_phone text; v_email text; v_total numeric := 0; it jsonb; v_paid numeric; v_dc numeric; v_disc numeric;
begin
  if not public.is_admin() then raise exception 'Not authorized'; end if;
  select * into o from orders where id = p_order for update;
  if not found then return jsonb_build_object('ok', false, 'message', 'Order not found'); end if;
  v_phone := right(regexp_replace(coalesce(p_customer->>'phone', coalesce(o.phone,'')), '\D', '', 'g'), 10);
  v_email := nullif(lower(btrim(coalesce(p_customer->>'email', coalesce(o.email,'')))), '');
  if v_phone <> '' and v_phone !~ '^[6-9][0-9]{9}$' then return jsonb_build_object('ok', false, 'message', 'मोबाइल लिखें तो सही 10 अंकों का लिखें · Enter a valid 10-digit mobile or leave blank'); end if;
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
        v_dc := least(o.coupon_discount, v_total);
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
