-- Razorpay online payment for website orders
alter table public.orders add column if not exists razorpay_order_id text;
create index if not exists orders_razorpay_order_idx on public.orders(razorpay_order_id) where razorpay_order_id is not null;
create unique index if not exists cps_txn_ref_uq on public.customer_payment_submissions(transaction_reference) where transaction_reference like 'pay\_%';
-- website checkout may choose "online"
do $$ declare d text; begin
  d := pg_get_functiondef('public.place_order(jsonb,jsonb,text,text)'::regprocedure);
  d := replace(d, 'p_payment_method not in (''cod'',''upi'',''store'')', 'p_payment_method not in (''cod'',''upi'',''store'',''online'')');
  execute d;
end $$;
