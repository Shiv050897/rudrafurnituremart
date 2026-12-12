-- SUPERSEDED (12 Dec 2026): never applied; replaced by 20261212c_cancel_guard.sql and
-- 20261212d_projects.sql, which are live. Running this file would break orders, so it stops here.
do $$ begin raise exception 'Superseded file: do not run (see 20261212c/d migrations)'; end $$;

-- ============================================================================
-- ROLLBACK SCRIPT FOR PHASE 1B: CANCELLATION SAFEGUARD
-- Safe rollback: removes guard trigger and RPCs without deleting any orders
-- or historical records.
-- ============================================================================

drop trigger if exists trg_orders_status_guard on public.orders;
drop function if exists public._orders_status_guard();
drop function if exists public.cancel_order(uuid, text, text, text);
drop function if exists public.restore_falsely_cancelled_order(uuid, text, text);
drop function if exists public.order_status_timeline(uuid, boolean, int);

-- Note: order_status_history table and additive audit columns on public.orders
-- are intentionally retained to preserve audit evidence. To drop them completely
-- on a staging environment only, uncomment below:
-- drop trigger if exists trg_order_status_history_immutable on public.order_status_history;
-- drop function if exists public._order_status_history_immutable();
-- drop table if exists public.order_status_history;
