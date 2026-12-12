-- Order page ("मेरा ऑर्डर / बिल"): show what is paid and what is due now, so
-- "Pay now" asks for the 10% advance first (advance orders) or the balance.
create or replace function public.get_customer_bills_by_phone(p_phone text)
 returns jsonb
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare v_phone text; v_result jsonb;
begin
 v_phone := public.norm_phone(p_phone);
 if length(regexp_replace(coalesce(v_phone,''),'[^0-9]','','g')) < 10 then return jsonb_build_object('ok',false,'message','Enter a valid registered 10-digit mobile number.'); end if;
 select coalesce(jsonb_agg(jsonb_build_object(
   'order_number', o.order_number, 'created_at', o.created_at, 'total', o.total,
   'payment_status', o.payment_status, 'status', o.status, 'payment_method', o.payment_method,
   'payment_plan', o.payment_plan, 'advance_amount', o.advance_amount,
   'paid', p.paid, 'due', greatest(o.total - p.paid, 0), 'pending_check', p.pending > 0,
   'pay_now', case when o.payment_plan = 'advance' and p.paid <= 0.009 and o.advance_amount > 0 then o.advance_amount else greatest(o.total - p.paid, 0) end,
   'invoice_number', case when b.request_status = 'approved' then b.invoice_number end, 'bill_status', b.request_status
 ) order by o.created_at desc), '[]'::jsonb) into v_result
 from public.orders o
 left join lateral (select br.* from public.bill_requests br where br.order_id = o.id order by br.requested_at desc limit 1) b on true
 left join lateral (select coalesce(sum(s.amount) filter (where s.status = 'verified'), 0) paid,
                           count(*) filter (where s.status = 'pending') pending
                      from public.customer_payment_submissions s where s.order_id = o.id) p on true
 where public.norm_phone(o.phone) = v_phone;
 return jsonb_build_object('ok', true, 'orders', v_result);
end $function$;
