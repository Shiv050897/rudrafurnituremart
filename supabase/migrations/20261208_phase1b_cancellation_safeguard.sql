-- SUPERSEDED (12 Dec 2026): never applied; replaced by 20261212c_cancel_guard.sql and
-- 20261212d_projects.sql, which are live. Running this file would break orders, so it stops here.
do $$ begin raise exception 'Superseded file: do not run (see 20261212c/d migrations)'; end $$;

-- ============================================================================
-- PHASE 1B: EMERGENCY ORDER CANCELLATION SAFEGUARD & IMMUTABLE STATUS HISTORY
-- Rudra Furniture Mart ERP Transformation (Additive-only, zero data loss)
-- ============================================================================
-- Protects public.orders against accidental, unauthorised, or silent
-- cancellation from any UI dropdown, button, script, or API call.
--
-- Requirements enforced:
--   1. Immutable public.order_status_history table (append-only; no UPDATE/DELETE).
--   2. BEFORE UPDATE trigger blocks direct UPDATE setting status = 'cancelled'
--      unless invoked through public.cancel_order(...) RPC.
--   3. Only Owner/Admin (public.is_owner()) may cancel an order, with a
--      mandatory non-empty cancellation reason (min 5 characters).
--   4. Every status transition records previous_status, new_status, actor,
--      actor_role, timestamp, reason, notes, source, and anomaly flag.
--   5. Safe owner-only repair RPC (restore_falsely_cancelled_order) for
--      explicitly reviewed & approved orders (never runs automatically).
--   6. Duplicate order submission guard column (client_request_id).
-- ============================================================================

-- 1. Additive columns on public.orders (safe if re-run)
alter table public.orders
  add column if not exists cancelled_at timestamptz,
  add column if not exists cancelled_by uuid references auth.users(id) on delete set null,
  add column if not exists cancellation_reason text,
  add column if not exists cancellation_source text,
  add column if not exists client_request_id text;

create unique index if not exists orders_client_request_id_uidx
  on public.orders(client_request_id)
  where client_request_id is not null;

-- 2. Immutable order status & activity history table
create table if not exists public.order_status_history (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  order_number text,
  previous_status text,
  new_status text not null,
  changed_by uuid references auth.users(id) on delete set null,
  changed_by_email text,
  changed_by_role text not null default 'system',
  changed_at timestamptz not null default now(),
  reason text,
  notes text,
  source text not null default 'direct_update',
  is_anomaly boolean not null default false,
  metadata jsonb not null default '{}'::jsonb
);

create index if not exists order_status_history_order_idx
  on public.order_status_history(order_id, changed_at desc);
create index if not exists order_status_history_anomaly_idx
  on public.order_status_history(is_anomaly, changed_at desc)
  where is_anomaly = true;
create index if not exists order_status_history_cancelled_idx
  on public.order_status_history(changed_at desc)
  where new_status = 'cancelled' or previous_status = 'cancelled';

alter table public.order_status_history enable row level security;

drop policy if exists "team read order status history" on public.order_status_history;
create policy "team read order status history"
  on public.order_status_history
  for select
  to authenticated
  using ((select public.is_admin()));

-- Prevent any UPDATE or DELETE on order_status_history (strictly immutable)
create or replace function public._order_status_history_immutable()
returns trigger
language plpgsql
as $$
begin
  raise exception 'order_status_history is immutable and cannot be modified or deleted.';
end;
$$;

drop trigger if exists trg_order_status_history_immutable on public.order_status_history;
create trigger trg_order_status_history_immutable
  before update or delete on public.order_status_history
  for each row
  execute function public._order_status_history_immutable();

-- 3. Order status guard & automatic history logger trigger
create or replace function public._orders_status_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_allow_cancel text := coalesce(current_setting('rfm.allow_cancel', true), '');
  v_allow_restore text := coalesce(current_setting('rfm.allow_restore', true), '');
  v_source text := coalesce(nullif(current_setting('rfm.status_source', true), ''), 'direct_update');
  v_reason text := nullif(current_setting('rfm.status_reason', true), '');
  v_notes text := nullif(current_setting('rfm.status_notes', true), '');
  v_uid uuid := auth.uid();
  v_email text;
  v_role text := 'system';
  v_anomaly boolean := false;
begin
  -- Only act when status actually changes (or on INSERT)
  if tg_op = 'UPDATE' and new.status is not distinct from old.status then
    return new;
  end if;

  -- HARD EMERGENCY SAFEGUARD: Block any direct transition to 'cancelled'
  if new.status = 'cancelled' and (tg_op = 'INSERT' or old.status is distinct from 'cancelled') then
    if v_allow_cancel <> 'on' then
      raise exception 'Direct order cancellation is blocked. Only authorised owners may cancel orders via cancel_order() with a mandatory reason.'
        using errcode = 'P0001';
    end if;
    if v_reason is null or char_length(btrim(v_reason)) < 5 then
      raise exception 'Cancellation reason is mandatory (at least 5 characters).'
        using errcode = 'P0001';
    end if;
  end if;

  -- Prevent silently overwriting a cancelled order back to active via order edit form
  if tg_op = 'UPDATE' and old.status = 'cancelled' and new.status <> 'cancelled' then
    if v_allow_restore <> 'on' then
      raise exception 'Cancelled orders cannot be silently reopened. Use owner-approved restore_falsely_cancelled_order().'
        using errcode = 'P0001';
    end if;
  end if;

  -- Resolve actor email & role
  if v_uid is not null then
    select u.email into v_email from auth.users u where u.id = v_uid;
    select coalesce(au.role, 'customer') into v_role from public.admin_users au where au.user_id = v_uid;
    if v_role is null then v_role := 'authenticated'; end if;
  else
    v_role := case when v_source = 'direct_update' then 'system' else v_source end;
  end if;

  -- Detect anomalies (e.g., jumping backwards from delivered without explicit reason)
  if tg_op = 'UPDATE' and old.status = 'delivered' and new.status not in ('delivered', 'cancelled') and v_reason is null then
    v_anomaly := true;
  end if;

  insert into public.order_status_history(
    order_id,
    order_number,
    previous_status,
    new_status,
    changed_by,
    changed_by_email,
    changed_by_role,
    reason,
    notes,
    source,
    is_anomaly,
    metadata
  ) values (
    new.id,
    new.order_number,
    case when tg_op = 'INSERT' then null else old.status end,
    new.status,
    v_uid,
    v_email,
    v_role,
    v_reason,
    v_notes,
    v_source,
    v_anomaly,
    jsonb_build_object(
      'op', tg_op,
      'payment_status', new.payment_status,
      'total', new.total
    )
  );

  return new;
end;
$$;

drop trigger if exists trg_orders_status_guard on public.orders;
create trigger trg_orders_status_guard
  before insert or update of status on public.orders
  for each row
  execute function public._orders_status_guard();

-- 4. Dedicated Owner-Only Cancellation RPC
create or replace function public.cancel_order(
  p_order_id uuid,
  p_reason text,
  p_notes text default null,
  p_source text default 'app_ui'
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.orders%rowtype;
  v_reason text := btrim(coalesce(p_reason, ''));
  v_notes text := nullif(left(btrim(coalesce(p_notes, '')), 1000), '');
  v_source text := coalesce(nullif(btrim(p_source), ''), 'app_ui');
  v_paid numeric := 0;
begin
  if not public.is_owner() then
    return jsonb_build_object(
      'ok', false,
      'message', 'केवल बिज़नेस ओनर / एडमिन ही ऑर्डर रद्द कर सकते हैं। · Only the business owner/admin can cancel an order.'
    );
  end if;

  if char_length(v_reason) < 5 then
    return jsonb_build_object(
      'ok', false,
      'message', 'ऑर्डर रद्द करने का पूरा कारण लिखें (कम से कम 5 अक्षर)। · Enter a cancellation reason (at least 5 characters).'
    );
  end if;

  if v_source not in ('app_ui', 'admin_ui', 'api', 'owner_console') then
    v_source := 'app_ui';
  end if;

  select * into v_order from public.orders where id = p_order_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'message', 'ऑर्डर नहीं मिला · Order not found');
  end if;

  if v_order.status = 'cancelled' then
    return jsonb_build_object('ok', false, 'message', 'यह ऑर्डर पहले से रद्द है · Order is already cancelled');
  end if;

  select coalesce(sum(amount), 0) into v_paid
  from public.customer_payment_submissions
  where order_id = v_order.id and status = 'verified';

  -- Enable transaction-local safeguard token for the trigger
  perform set_config('rfm.allow_cancel', 'on', true);
  perform set_config('rfm.status_source', v_source, true);
  perform set_config('rfm.status_reason', left(v_reason, 500), true);
  perform set_config('rfm.status_notes', coalesce(v_notes, ''), true);

  update public.orders
  set status = 'cancelled',
      cancelled_at = now(),
      cancelled_by = auth.uid(),
      cancellation_reason = left(v_reason, 500),
      cancellation_source = v_source,
      updated_at = now()
  where id = v_order.id;

  return jsonb_build_object(
    'ok', true,
    'order_id', v_order.id,
    'order_number', v_order.order_number,
    'previous_status', v_order.status,
    'new_status', 'cancelled',
    'verified_paid', v_paid,
    'cancelled_at', now()
  );
end;
$$;

-- 5. Owner-Approved Repair RPC for Falsely Cancelled Orders (NEVER automatic)
create or replace function public.restore_falsely_cancelled_order(
  p_order_id uuid,
  p_target_status text,
  p_reason text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.orders%rowtype;
  v_reason text := btrim(coalesce(p_reason, ''));
begin
  if not public.is_owner() then
    return jsonb_build_object('ok', false, 'message', 'Only owner can restore a cancelled order.');
  end if;

  if p_target_status not in (
    'received', 'confirmed', 'design_approved', 'manufacturing',
    'finishing', 'ready_for_delivery', 'out_for_delivery', 'delivered'
  ) then
    return jsonb_build_object('ok', false, 'message', 'Invalid target status.');
  end if;

  if char_length(v_reason) < 5 then
    return jsonb_build_object('ok', false, 'message', 'Provide a repair audit reason (min 5 characters).');
  end if;

  select * into v_order from public.orders where id = p_order_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'message', 'Order not found.');
  end if;

  if v_order.status <> 'cancelled' then
    return jsonb_build_object('ok', false, 'message', 'Order is not currently cancelled.');
  end if;

  perform set_config('rfm.allow_restore', 'on', true);
  perform set_config('rfm.status_source', 'owner_repair', true);
  perform set_config('rfm.status_reason', left(v_reason, 500), true);
  perform set_config('rfm.status_notes', 'Owner-approved restoration from false cancellation', true);

  update public.orders
  set status = p_target_status,
      cancelled_at = null,
      cancelled_by = null,
      cancellation_reason = null,
      cancellation_source = null,
      updated_at = now()
  where id = v_order.id;

  return jsonb_build_object(
    'ok', true,
    'order_id', v_order.id,
    'order_number', v_order.order_number,
    'restored_status', p_target_status
  );
end;
$$;

-- 6. Read-only Order Status Timeline & Anomaly Audit RPC
create or replace function public.order_status_timeline(
  p_order_id uuid default null,
  p_only_anomalies boolean default false,
  p_limit int default 100
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_lim int := least(greatest(coalesce(p_limit, 100), 1), 300);
begin
  if not public.is_admin() then
    raise exception 'Not authorized';
  end if;

  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', h.id,
      'order_id', h.order_id,
      'order_number', h.order_number,
      'previous_status', h.previous_status,
      'new_status', h.new_status,
      'changed_by_email', h.changed_by_email,
      'changed_by_role', h.changed_by_role,
      'changed_at', h.changed_at,
      'reason', h.reason,
      'notes', h.notes,
      'source', h.source,
      'is_anomaly', h.is_anomaly,
      'metadata', h.metadata
    ) order by h.changed_at desc)
    from (
      select *
      from public.order_status_history
      where (p_order_id is null or order_id = p_order_id)
        and (not p_only_anomalies or is_anomaly = true or new_status = 'cancelled')
      order by changed_at desc
      limit v_lim
    ) h
  ), '[]'::jsonb);
end;
$$;

grant execute on function public.cancel_order(uuid, text, text, text) to authenticated;
grant execute on function public.restore_falsely_cancelled_order(uuid, text, text) to authenticated;
grant execute on function public.order_status_timeline(uuid, boolean, int) to authenticated;
