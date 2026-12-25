-- Allow Rudra Chief (senior_carpenter) read-only access to orders, order items,
-- payment submissions, and approved bill numbers so /works/ displays exact live
-- totals, paid amounts, dues, and full Management-parity order details directly.
-- Write permissions remain strictly restricted to admin/staff.

drop policy if exists "rudra chief read orders" on public.orders;
create policy "rudra chief read orders"
  on public.orders
  for select
  to authenticated
  using ((select public.my_role()) = 'senior_carpenter');

drop policy if exists "rudra chief read order items" on public.order_items;
create policy "rudra chief read order items"
  on public.order_items
  for select
  to authenticated
  using ((select public.my_role()) = 'senior_carpenter');

drop policy if exists "rudra chief read payment submissions" on public.customer_payment_submissions;
create policy "rudra chief read payment submissions"
  on public.customer_payment_submissions
  for select
  to authenticated
  using ((select public.my_role()) = 'senior_carpenter');

drop policy if exists "rudra chief read bill requests" on public.bill_requests;
create policy "rudra chief read bill requests"
  on public.bill_requests
  for select
  to authenticated
  using ((select public.my_role()) = 'senior_carpenter');
