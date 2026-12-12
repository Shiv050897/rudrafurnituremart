-- Website purchase popup: customer chooses Cash on Delivery, UPI full payment,
-- or UPI advance (advance_percent of the total now, the rest on delivery).
alter table public.orders add column if not exists payment_plan text not null default 'full';
alter table public.orders add column if not exists advance_amount numeric not null default 0;
do $$ begin
  alter table public.orders add constraint orders_payment_plan_chk check (payment_plan in ('full','advance'));
exception when duplicate_object then null; end $$;

insert into public.site_settings(key, value) values ('advance_percent', '10'::jsonb)
on conflict (key) do nothing;

-- place_order: same as before, plus
--  * p_customer->>'payment_plan' = 'full' | 'advance' (advance only with UPI)
--  * website purchase popup (sends payment_plan) must give an email so both sides get the confirmation mail
--  * returns payment_plan, advance_amount and pay_now
create or replace function public.place_order(p_customer jsonb, p_items jsonb, p_payment_method text, p_coupon text default null::text)
 returns jsonb
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
 v_name text:=btrim(coalesce(p_customer->>'full_name',''));
 v_phone text:=public.norm_phone(p_customer->>'phone');
 v_email text:=nullif(btrim(coalesce(p_customer->>'email','')),'');
 v_addr text:=btrim(coalesce(p_customer->>'address_line',''));
 v_city text:=btrim(coalesce(p_customer->>'city',''));
 v_state text:=btrim(coalesce(p_customer->>'state',''));
 v_pin text:=btrim(coalesce(p_customer->>'pincode',''));
 v_notes text:=nullif(btrim(coalesce(p_customer->>'notes','')),'');
 v_plan text:=coalesce(nullif(btrim(coalesce(p_customer->>'payment_plan','')),''),'full');
 v_pct numeric; v_advance numeric:=0;
 v_item jsonb; v_prod public.products%rowtype; v_qty int; v_unit numeric;
 v_subtotal numeric:=0;v_discount numeric:=0;v_delivery numeric;v_threshold numeric;
 v_total numeric;v_order_id uuid;v_number text;v_tries int:=0;
 v_lines jsonb:='[]'::jsonb;v_code text:=null;v_selected text;v_custom text;v_allowed text[];
begin
 if char_length(v_name) not between 1 and 120 then raise exception 'Please enter your full name';end if;
 if v_phone !~ '^[6-9][0-9]{9}$' then raise exception 'Please enter a valid 10-digit mobile number';end if;
 if char_length(v_addr) not between 5 and 300 then raise exception 'Please enter your full delivery address';end if;
 if char_length(v_city) not between 1 and 80 then raise exception 'Please enter your city';end if;
 if char_length(v_state) not between 1 and 80 then raise exception 'Please enter your state';end if;
 if v_pin !~ '^[1-9][0-9]{5}$' then raise exception 'Please enter a valid 6-digit PIN code';end if;
 if v_email is not null and char_length(v_email)>254 then raise exception 'Email address is too long';end if;
 if p_customer ? 'payment_plan' and (v_email is null or v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$') then raise exception 'Please enter a valid email to receive your order confirmation';end if;
 if v_notes is not null and char_length(v_notes)>1000 then raise exception 'Instructions are too long';end if;
 if p_payment_method not in ('cod','upi','store') then raise exception 'This payment method is not available yet';end if;
 if v_plan not in ('full','advance') then raise exception 'Please choose full payment or advance';end if;
 if v_plan='advance' and p_payment_method<>'upi' then raise exception 'Advance payment is available with UPI only';end if;
 if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) not between 1 and 50 then raise exception 'Your cart is empty';end if;
 for v_item in select * from jsonb_array_elements(p_items) loop
  v_qty:=(v_item->>'quantity')::int;
  if v_qty is null or v_qty<1 or v_qty>100 then raise exception 'Invalid quantity in cart';end if;
  select * into v_prod from public.products where id=(v_item->>'product_id')::uuid and is_active;
  if not found then raise exception 'A product in your cart is no longer available';end if;
  if v_prod.price_type<>'fixed' or v_prod.price is null then raise exception '% is available on quotation only. Please request a quote.',v_prod.name;end if;
  v_selected:=nullif(btrim(coalesce(v_item->>'selected_size','')),'');
  v_custom:=nullif(btrim(coalesce(v_item->>'custom_dimensions','')),'');
  v_allowed:=coalesce(v_prod.size_options,array[]::text[]);
  if cardinality(v_allowed)>0 and v_selected is not null and not(v_selected=any(v_allowed)) then raise exception 'Selected size is not available for %',v_prod.name;end if;
  if v_selected is null and v_custom is null and cardinality(v_allowed)>0 then raise exception 'Please select a size or enter custom dimensions for %',v_prod.name;end if;
  if v_custom is not null and char_length(v_custom)>120 then raise exception 'Custom dimensions are too long';end if;
  v_unit:=round(v_prod.price*(100-v_prod.discount_percent)/100);
  v_subtotal:=v_subtotal+v_unit*v_qty;
  v_lines:=v_lines||jsonb_build_object('product_id',v_prod.id,'name',v_prod.name,'unit',v_unit,'qty',v_qty,'selected_size',v_selected,'custom_dimensions',v_custom);
 end loop;
 if p_coupon is not null and btrim(p_coupon)<>'' then v_discount:=public._apply_coupon(p_coupon,v_subtotal,true);v_code:=upper(btrim(p_coupon));end if;
 select coalesce((value #>> '{}')::numeric,0) into v_delivery from public.site_settings where key='delivery_charge';
 select coalesce((value #>> '{}')::numeric,0) into v_threshold from public.site_settings where key='free_delivery_above';
 v_delivery:=coalesce(v_delivery,0);if coalesce(v_threshold,0)>0 and v_subtotal>=v_threshold then v_delivery:=0;end if;
 v_total:=v_subtotal-v_discount+v_delivery;
 if v_plan='advance' then
  select (value #>> '{}')::numeric into v_pct from public.site_settings where key='advance_percent';
  v_pct:=least(greatest(coalesce(v_pct,10),1),100);
  v_advance:=ceil(v_total*v_pct/100);
 end if;
 loop
  v_number:='RFM-'||to_char(now() at time zone 'Asia/Kolkata','YYMMDD')||'-'||upper(substr(md5(gen_random_uuid()::text),1,5));
  begin
   insert into public.orders(order_number,user_id,customer_name,phone,email,address_line,city,state,pincode,notes,subtotal,delivery_charge,discount,total,coupon_code,payment_method,payment_plan,advance_amount)
   values(v_number,auth.uid(),v_name,v_phone,v_email,v_addr,v_city,v_state,v_pin,v_notes,v_subtotal,v_delivery,v_discount,v_total,v_code,p_payment_method,v_plan,v_advance) returning id into v_order_id;
   exit;
  exception when unique_violation then v_tries:=v_tries+1;if v_tries>5 then raise;end if;
  end;
 end loop;
 insert into public.order_items(order_id,product_id,product_name,unit_price,quantity,line_total,selected_size,custom_dimensions)
 select v_order_id,(l->>'product_id')::uuid,l->>'name',(l->>'unit')::numeric,(l->>'qty')::int,(l->>'unit')::numeric*(l->>'qty')::int,nullif(l->>'selected_size',''),nullif(l->>'custom_dimensions','') from jsonb_array_elements(v_lines) l;
 return jsonb_build_object('order_id',v_order_id,'order_number',v_number,'subtotal',v_subtotal,'discount',v_discount,'delivery_charge',v_delivery,'total',v_total,
   'payment_plan',v_plan,'advance_amount',v_advance,'pay_now',case when p_payment_method='cod' then 0 when v_plan='advance' then v_advance else v_total end);
end
$function$;

-- UPI reference from the customer: accept the advance (advance orders, nothing paid yet)
-- or the amount still due, not only the full total.
create or replace function public.submit_customer_upi_payment(p_order_number text, p_phone text, p_amount numeric, p_transaction_reference text, p_email text default null::text)
 returns jsonb
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare v_order public.orders%rowtype; v_email text := lower(nullif(btrim(coalesce(p_email,'')),'')); v_paid numeric; v_due numeric; v_amt numeric := round(coalesce(p_amount,0),2);
begin
 select * into v_order from public.orders o where upper(o.order_number)=upper(btrim(p_order_number)) and public.norm_phone(o.phone)=public.norm_phone(p_phone) for update;
 if not found then return jsonb_build_object('ok',false,'message','Order not found for this mobile number.'); end if;
 if v_order.payment_status='paid' then return jsonb_build_object('ok',false,'message','This order is already marked as paid.'); end if;
 select coalesce(sum(amount),0) into v_paid from public.customer_payment_submissions where order_id=v_order.id and status='verified';
 v_due := greatest(v_order.total - v_paid, 0);
 if not (abs(v_amt-v_due)<=0.01 or (v_order.payment_plan='advance' and v_paid<=0.009 and abs(v_amt-v_order.advance_amount)<=0.01)) then
   return jsonb_build_object('ok',false,'message','Payment amount does not match the amount due.'); end if;
 if length(btrim(coalesce(p_transaction_reference,'')))<6 then return jsonb_build_object('ok',false,'message','Enter the UPI transaction reference / UTR.'); end if;
 if v_email is not null then
   if char_length(v_email) > 254 or v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then return jsonb_build_object('ok',false,'message','Please enter a valid email address.'); end if;
   update public.orders set email = v_email where id = v_order.id;
 end if;
 insert into public.customer_payment_submissions(order_id,phone,transaction_reference,amount)
 values(v_order.id,v_order.phone,btrim(p_transaction_reference),v_amt);
 return jsonb_build_object('ok',true,'message','Payment reference submitted. Admin will verify the payment and approve your bill.');
end $function$;
