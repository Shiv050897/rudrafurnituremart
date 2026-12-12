-- SUPERSEDED (12 Dec 2026): never applied; replaced by 20261212c_cancel_guard.sql and
-- 20261212d_projects.sql, which are live. Running this file would break orders, so it stops here.
do $$ begin raise exception 'Superseded file: do not run (see 20261212c/d migrations)'; end $$;

-- ============================================================================
-- ROLLBACK SCRIPT FOR PHASE 2: ERP & PROJECT MANAGEMENT FOUNDATION
-- Safe rollback: drops only newly created Phase 2 triggers, functions, and
-- tables. Existing tables (orders, order_items, shop_cashbook, etc.) are
-- completely untouched.
-- ============================================================================

drop trigger if exists trg_orders_sync_project on public.orders;
drop trigger if exists trg_payments_sync_project on public.customer_payment_submissions;

drop function if exists public._orders_sync_project();
drop function if exists public._payments_sync_project();
drop function if exists public.erp_stage_update(uuid, text, uuid, text, boolean);
drop function if exists public.erp_project_update(uuid, jsonb);
drop function if exists public.erp_project_detail(uuid);
drop function if exists public.erp_projects_list(text, text, uuid, boolean, boolean);
drop function if exists public.backfill_order_projects();
drop function if exists public.ensure_project_for_order(uuid, text, date, uuid);
drop function if exists public._recalc_project_progress(uuid);
drop function if exists public._seed_project_stages(uuid, uuid, text, text);
drop function if exists public.next_project_code(date);
drop function if exists public.default_org_id();

drop table if exists public.project_activity_log;
drop table if exists public.project_stages;
drop table if exists public.project_items;
drop table if exists public.projects;
drop table if exists public.organisations;
drop sequence if exists public.project_code_seq;
