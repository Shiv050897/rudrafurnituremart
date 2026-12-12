-- Order cancellation guard + richer status history (replaces the unapplied
-- 20261208_phase1b file, adapted to the live order_status_history table).
--  * Only cancel_order() (owner, reason >= 5 chars) or cancel_my_order()
--    (customer, before confirmation) can set status = 'cancelled'.
--  * A cancelled order can only be reopened by restore_falsely_cancelled_order().
--  * Recycle-bin restore (rfm.restoring = on) is never blocked.
--  * History rows keep previous status, reason, source and who did it.

alter table public.orders
  add column if not exists cancelled_at timestamptz,
  add column if not exists cancelled_by uuid references auth.users(id) on delete set null,
  add column if not exists cancellation_reason text,
  add column if not exists cancellation_source text;

alter table public.order_status_history
  add column if not exists previous_status text,
  add column if not exists reason text,
  add column if not exists source text not null default 'direct_update',
  add column if not exists changed_by_role text,
  add column if not exists is_anomaly boolean not null default false;

create index if not exists order_status_history_order_idx on public.order_status_history(order_id, created_at desc);

-- BEFORE: only blocks, never writes (the order row may not exist yet on INSERT)
create or replace function public._orders_status_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(current_setting('rfm.restoring', true), '') = 'on' then return new; end if;
  if tg_op = 'UPDATE' and new.status is not distinct from old.status then return new; end if;
  if new.status = 'cancelled' and (tg_op = 'INSERT' or old.status is distinct from 'cancelled') then
    if coalesce(current_setting('rfm.allow_cancel', true), '') <> 'on' then
      raise exception 'Direct order cancellation is blocked. Use the Cancel order button (owner, with a reason).' using errcode = 'P0001';
    end if;
    if char_length(btrim(coalesce(current_setting('rfm.status_reason', true), ''))) < 5 then
      raise exception 'Cancellation reason is mandatory (at least 5 characters).' using errcode = 'P0001';
    end if;
  end if;
  if tg_op = 'UPDATE' and old.status = 'cancelled' and new.status <> 'cancelled'
     and coalesce(current_setting('rfm.allow_restore', true), '') <> 'on' then
    raise exception 'Cancelled orders cannot be reopened from here. The owner can restore it with a reason.' using errcode = 'P0001';
  end if;
  return new;
end $$;

drop trigger if exists trg_orders_status_guard on public.orders;
create trigger trg_orders_status_guard
  before insert or update of status on public.orders
  for each row execute function public._orders_status_guard();

-- AFTER (existing trigger trg_orders_status_log): richer history row
create or replace function public.log_order_status()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := auth.uid(); v_role text; v_reason text := nullif(btrim(coalesce(current_setting('rfm.status_reason', true), '')), '');
        v_source text := coalesce(nullif(current_setting('rfm.status_source', true), ''), case when auth.uid() is null then 'website' else 'app' end);
begin
  if current_setting('rfm.restoring', true) = 'on' then return new; end if;
  if tg_op = 'INSERT' or new.status is distinct from old.status then
    if v_uid is not null then select role into v_role from public.admin_users where user_id = v_uid; end if;
    insert into public.order_status_history (order_id, status, changed_by, previous_status, reason, source, changed_by_role, is_anomaly, note)
    values (new.id, new.status, v_uid, case when tg_op = 'UPDATE' then old.status end, v_reason, v_source,
            coalesce(v_role, case when v_uid is null then 'system' else 'customer' end),
            tg_op = 'UPDATE' and old.status = 'delivered' and new.status not in ('delivered','cancelled') and v_reason is null,
            nullif(btrim(coalesce(current_setting('rfm.status_notes', true), '')), ''));
  end if;
  return new;
end $$;

create or replace function public.cancel_order(p_order_id uuid, p_reason text, p_notes text default null, p_source text default 'app_ui')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_order public.orders%rowtype; v_reason text := btrim(coalesce(p_reason, '')); v_paid numeric := 0;
        v_source text := case when p_source in ('app_ui','admin_ui','api','owner_console') then p_source else 'app_ui' end;
begin
  if not public.is_owner() then
    return jsonb_build_object('ok', false, 'message', 'केवल बिज़नेस ओनर / एडमिन ही ऑर्डर रद्द कर सकते हैं। · Only the business owner/admin can cancel an order.');
  end if;
  if char_length(v_reason) < 5 then
    return jsonb_build_object('ok', false, 'message', 'ऑर्डर रद्द करने का पूरा कारण लिखें (कम से कम 5 अक्षर)। · Enter a cancellation reason (at least 5 characters).');
  end if;
  select * into v_order from public.orders where id = p_order_id for update;
  if not found then return jsonb_build_object('ok', false, 'message', 'ऑर्डर नहीं मिला · Order not found'); end if;
  if v_order.status = 'cancelled' then return jsonb_build_object('ok', false, 'message', 'यह ऑर्डर पहले से रद्द है · Order is already cancelled'); end if;
  select coalesce(sum(amount), 0) into v_paid from public.customer_payment_submissions where order_id = v_order.id and status = 'verified';
  perform set_config('rfm.allow_cancel', 'on', true);
  perform set_config('rfm.status_source', v_source, true);
  perform set_config('rfm.status_reason', left(v_reason, 500), true);
  perform set_config('rfm.status_notes', coalesce(left(btrim(coalesce(p_notes, '')), 500), ''), true);
  update public.orders set status = 'cancelled', cancelled_at = now(), cancelled_by = auth.uid(),
         cancellation_reason = left(v_reason, 500), cancellation_source = v_source, updated_at = now()
   where id = v_order.id;
  perform set_config('rfm.allow_cancel', 'off', true);
  return jsonb_build_object('ok', true, 'order_id', v_order.id, 'order_number', v_order.order_number,
    'previous_status', v_order.status, 'new_status', 'cancelled', 'verified_paid', v_paid, 'cancelled_at', now());
end $$;

-- Customer cancels own order online (only before it is confirmed) — keeps working under the guard
create or replace function public.cancel_my_order(p_order_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform set_config('rfm.allow_cancel', 'on', true);
  perform set_config('rfm.status_source', 'customer_online', true);
  perform set_config('rfm.status_reason', 'Cancelled by customer online', true);
  update public.orders set status = 'cancelled', cancelled_at = now(), cancelled_by = auth.uid(),
         cancellation_reason = 'Cancelled by customer online', cancellation_source = 'customer_online'
   where id = p_order_id and user_id = (select auth.uid()) and status in ('received', 'confirmed');
  if not found then raise exception 'This order can no longer be cancelled online. Please call us.'; end if;
  perform set_config('rfm.allow_cancel', 'off', true);
end $$;

create or replace function public.restore_falsely_cancelled_order(p_order_id uuid, p_target_status text, p_reason text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_order public.orders%rowtype; v_reason text := btrim(coalesce(p_reason, ''));
begin
  if not public.is_owner() then return jsonb_build_object('ok', false, 'message', 'Only owner can restore a cancelled order.'); end if;
  if p_target_status not in ('received','confirmed','design_approved','manufacturing','finishing','ready_for_delivery','out_for_delivery','delivered') then
    return jsonb_build_object('ok', false, 'message', 'Invalid target status.');
  end if;
  if char_length(v_reason) < 5 then return jsonb_build_object('ok', false, 'message', 'Provide a reason (min 5 characters).'); end if;
  select * into v_order from public.orders where id = p_order_id for update;
  if not found then return jsonb_build_object('ok', false, 'message', 'Order not found.'); end if;
  if v_order.status <> 'cancelled' then return jsonb_build_object('ok', false, 'message', 'Order is not currently cancelled.'); end if;
  perform set_config('rfm.allow_restore', 'on', true);
  perform set_config('rfm.status_source', 'owner_repair', true);
  perform set_config('rfm.status_reason', left(v_reason, 500), true);
  update public.orders set status = p_target_status, cancelled_at = null, cancelled_by = null,
         cancellation_reason = null, cancellation_source = null, updated_at = now()
   where id = v_order.id;
  perform set_config('rfm.allow_restore', 'off', true);
  return jsonb_build_object('ok', true, 'order_id', v_order.id, 'order_number', v_order.order_number, 'restored_status', p_target_status);
end $$;

create or replace function public.order_status_timeline(p_order_id uuid default null, p_only_anomalies boolean default false, p_limit int default 100)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_lim int := least(greatest(coalesce(p_limit, 100), 1), 300);
begin
  if not public.is_admin() then raise exception 'Not authorized'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', h.id, 'order_id', h.order_id, 'order_number', o.order_number,
      'previous_status', h.previous_status, 'new_status', h.status, 'changed_by_email', u.email,
      'changed_by_role', coalesce(h.changed_by_role, 'system'), 'changed_at', h.created_at, 'reason', h.reason,
      'notes', h.note, 'source', h.source, 'is_anomaly', h.is_anomaly) order by h.created_at desc)
    from (select * from public.order_status_history
           where (p_order_id is null or order_id = p_order_id)
             and (not p_only_anomalies or is_anomaly or status = 'cancelled')
           order by created_at desc limit v_lim) h
    left join public.orders o on o.id = h.order_id
    left join auth.users u on u.id = h.changed_by
  ), '[]'::jsonb);
end $$;

revoke execute on function public._orders_status_guard() from public, anon, authenticated;
revoke execute on function public.cancel_order(uuid, text, text, text) from public, anon;
revoke execute on function public.restore_falsely_cancelled_order(uuid, text, text) from public, anon;
revoke execute on function public.order_status_timeline(uuid, boolean, int) from public, anon;
grant execute on function public.cancel_order(uuid, text, text, text) to authenticated;
grant execute on function public.restore_falsely_cancelled_order(uuid, text, text) to authenticated;
grant execute on function public.order_status_timeline(uuid, boolean, int) to authenticated;
