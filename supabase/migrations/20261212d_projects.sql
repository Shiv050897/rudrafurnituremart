-- Projects (Project Management in the Rudra Management app). Replaces the unapplied
-- 20261208_phase2 file with fixes: projects get their items, follow the order's
-- status and payments, survive recycle-bin delete/restore, helpers not public.
-- 1. Organisations
create table if not exists public.organisations (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  legal_name text not null,
  established_year int default 1999,
  address text,
  city text default 'Jaunpur',
  state text default 'Uttar Pradesh',
  pincode text default '222125',
  country text default 'India',
  phone text default '9451713626',
  gstin text,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

insert into public.organisations (code, name, legal_name, established_year, address, city, state, pincode, phone)
values (
  'RFM-MAIN',
  'Rudra Furniture Mart',
  'Rudra Furniture Mart',
  1999,
  'Vishwakarmanagar, Bataubeer, Shahpur Badlapur, Jaunpur',
  'Jaunpur',
  'Uttar Pradesh',
  '222125',
  '9451713626'
)
on conflict (code) do nothing;

alter table public.organisations enable row level security;
drop policy if exists "team read organisations" on public.organisations;
create policy "team read organisations" on public.organisations
  for select to authenticated using (true);

-- Helper: default organisation ID
create or replace function public.default_org_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select id from public.organisations where code = 'RFM-MAIN' limit 1;
$$;

-- 2. Sequential Project Code Generator: RFM-PRJ-YYYY-NNNN
create sequence if not exists public.project_code_seq start 1;

create or replace function public.next_project_code(p_date date default null)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_yr text := to_char(coalesce(p_date, (now() at time zone 'Asia/Kolkata')::date), 'YYYY');
  v_n bigint := nextval('public.project_code_seq');
begin
  return 'RFM-PRJ-' || v_yr || '-' || lpad(v_n::text, 4, '0');
end;
$$;

-- 3. Projects table (one unique project per order; multiple projects per customer)
create table if not exists public.projects (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.organisations(id),
  project_code text not null unique,
  order_id uuid unique references public.orders(id) on delete cascade,
  order_number text,
  customer_name text not null,
  customer_phone text,
  customer_address text,
  customer_city text,
  project_name text not null,
  project_type text not null default 'custom_furniture'
    check (project_type in ('ready_made', 'custom_furniture', 'interior_project', 'repair')),
  priority text not null default 'normal'
    check (priority in ('low', 'normal', 'high', 'urgent')),
  -- Granular manufacturing pipeline status
  status text not null default 'new'
    check (status in (
      'new', 'planning', 'material_procurement', 'material_received',
      'production', 'assembly', 'finishing', 'quality_inspection',
      'ready_for_delivery', 'out_for_delivery', 'completed', 'on_hold', 'cancelled'
    )),
  -- Strictly separate operational vs financial completion (Stage 12 requirement)
  operational_status text not null default 'open'
    check (operational_status in ('open', 'in_progress', 'completed', 'on_hold', 'cancelled')),
  financial_status text not null default 'unpaid'
    check (financial_status in ('unpaid', 'partial', 'settled', 'refunded')),
  project_manager_id uuid references public.shop_workers(id) on delete set null,
  project_manager_name text,
  order_date date not null default ((now() at time zone 'Asia/Kolkata')::date),
  expected_completion_date date,
  actual_completion_date date,
  quoted_value numeric not null default 0 check (quoted_value >= 0),
  approved_order_value numeric not null default 0 check (approved_order_value >= 0),
  estimated_cost numeric not null default 0 check (estimated_cost >= 0),
  actual_material_cost numeric not null default 0 check (actual_material_cost >= 0),
  actual_labour_cost numeric not null default 0 check (actual_labour_cost >= 0),
  actual_other_cost numeric not null default 0 check (actual_other_cost >= 0),
  completion_pct int not null default 0 check (completion_pct between 0 and 100),
  notes text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists projects_org_status_idx on public.projects(organisation_id, status, created_at desc);
create index if not exists projects_customer_phone_idx on public.projects(customer_phone);
create index if not exists projects_expected_date_idx on public.projects(expected_completion_date) where operational_status not in ('completed', 'cancelled');
create index if not exists projects_manager_idx on public.projects(project_manager_id);

-- 4. Project items (linked to order_items with custom manufacturing specs)
create table if not exists public.project_items (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.organisations(id),
  project_id uuid not null references public.projects(id) on delete cascade,
  order_item_id uuid,
  product_name text not null,
  quantity int not null default 1 check (quantity > 0),
  unit_price numeric not null default 0 check (unit_price >= 0),
  line_total numeric not null default 0 check (line_total >= 0),
  dimensions text,
  material text,
  colour_finish text,
  custom_specs text,
  item_status text not null default 'pending'
    check (item_status in ('pending', 'in_progress', 'qc_passed', 'rework', 'completed')),
  created_at timestamptz not null default now()
);

create index if not exists project_items_project_idx on public.project_items(project_id);

-- 5. Configurable 12-Stage Manufacturing Pipeline per Project
create table if not exists public.project_stages (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.organisations(id),
  project_id uuid not null references public.projects(id) on delete cascade,
  stage_order smallint not null check (stage_order between 1 and 20),
  stage_key text not null,
  stage_label_hi text not null,
  stage_label_en text not null,
  project_status_map text not null,
  responsible_role text not null,
  weight smallint not null default 8 check (weight between 0 and 100),
  status text not null default 'pending'
    check (status in ('pending', 'in_progress', 'blocked', 'completed', 'skipped')),
  assigned_worker_id uuid references public.shop_workers(id) on delete set null,
  assigned_worker_name text,
  expected_date date,
  started_at timestamptz,
  completed_at timestamptz,
  approved_by uuid references auth.users(id) on delete set null,
  approved_at timestamptz,
  notes text,
  updated_at timestamptz not null default now(),
  unique (project_id, stage_key)
);

create index if not exists project_stages_proj_order_idx on public.project_stages(project_id, stage_order);
create index if not exists project_stages_worker_idx on public.project_stages(assigned_worker_id);

-- 6. Immutable Project Activity Log
create table if not exists public.project_activity_log (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.organisations(id),
  project_id uuid not null references public.projects(id) on delete cascade,
  stage_key text,
  action text not null,
  previous_status text,
  new_status text,
  actor_id uuid references auth.users(id) on delete set null,
  actor_email text,
  actor_role text not null default 'system',
  remarks text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists project_activity_log_proj_idx on public.project_activity_log(project_id, created_at desc);

alter table public.projects enable row level security;
alter table public.project_items enable row level security;
alter table public.project_stages enable row level security;
alter table public.project_activity_log enable row level security;

drop policy if exists "team read projects" on public.projects;
create policy "team read projects" on public.projects for select to authenticated using ((select public.is_admin()) or exists (select 1 from public.admin_users au where au.user_id = auth.uid()));
drop policy if exists "team read project items" on public.project_items;
create policy "team read project items" on public.project_items for select to authenticated using ((select public.is_admin()) or exists (select 1 from public.admin_users au where au.user_id = auth.uid()));
drop policy if exists "team read project stages" on public.project_stages;
create policy "team read project stages" on public.project_stages for select to authenticated using ((select public.is_admin()) or exists (select 1 from public.admin_users au where au.user_id = auth.uid()));
drop policy if exists "team read project activity" on public.project_activity_log;
create policy "team read project activity" on public.project_activity_log for select to authenticated using ((select public.is_admin()) or exists (select 1 from public.admin_users au where au.user_id = auth.uid()));

-- 7. Seed Configurable 12-Stage Workflow for a Project
create or replace function public._seed_project_stages(
  p_project_id uuid,
  p_org_id uuid,
  p_project_type text default 'custom_furniture',
  p_order_status text default 'confirmed'
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_done_until int := 1;
begin
  -- Map existing legacy order status cleanly to initial stage progress
  v_done_until := case p_order_status
    when 'received' then 0
    when 'confirmed' then 1
    when 'design_approved' then 2
    when 'manufacturing' then 5
    when 'finishing' then 7
    when 'ready_for_delivery' then 9
    when 'out_for_delivery' then 10
    when 'delivered' then 11
    else 1
  end;

  insert into public.project_stages(
    organisation_id, project_id, stage_order, stage_key,
    stage_label_hi, stage_label_en, project_status_map,
    responsible_role, weight, status, completed_at
  )
  select
    p_org_id,
    p_project_id,
    s.ord,
    s.k,
    s.hi,
    s.en,
    s.pmap,
    s.role_name,
    s.wt,
    case
      when p_project_type = 'ready_made' and s.ord in (2, 3, 4, 5, 6, 7, 8) then 'skipped'
      when p_project_type = 'repair' and s.ord in (2, 4, 5, 7) then 'skipped'
      when s.ord <= v_done_until then 'completed'
      when s.ord = v_done_until + 1 and p_order_status <> 'delivered' then 'in_progress'
      else 'pending'
    end,
    case when s.ord <= v_done_until then now() else null end
  from (values
    (1,  'order_confirmation',    'ऑर्डर पक्का करना',          'Order Confirmation',           'new',                  'Sales / Admin',                8),
    (2,  'design_planning',       'डिज़ाइन और नाप-तौल',         'Design & Technical Planning',  'planning',             'Designer / Project Manager',   8),
    (3,  'bom_planning',          'सामग्री सूची (BOM)',         'Material Requirement Planning','planning',             'Storekeeper / Production Mgr', 8),
    (4,  'material_procurement',  'सामग्री ख़रीद',              'Material Procurement',         'material_procurement', 'Purchase Manager / Owner',     8),
    (5,  'material_receipt',      'माल प्राप्ति व जाँच',         'Material Receipt & Inspection','material_received',    'Storekeeper',                  6),
    (6,  'production_carpentry',  'कारपेंटरी व निर्माण',         'Production & Carpentry',       'production',           'Carpenter / Production Mgr',  18),
    (7,  'assembly',              'जोड़ना / असेंबली',           'Assembly',                     'assembly',             'Carpenter / Assembly Team',   10),
    (8,  'finishing',             'पॉलिश / पेंट / फ़िनिशिंग',   'Finishing & Polish',           'finishing',            'Finishing Team',              10),
    (9,  'quality_control',       'क्वालिटी जाँच (QC)',         'Quality Control Inspection',   'quality_inspection',   'Quality Inspector / Owner',    8),
    (10, 'packaging_prep',        'पैकिंग व डिलीवरी तैयारी',    'Packaging & Delivery Prep',    'ready_for_delivery',   'Storekeeper / Delivery Mgr',   5),
    (11, 'delivery_installation', 'डिलीवरी व इंस्टॉलेशन',       'Delivery & Installation',      'out_for_delivery',     'Delivery Team',                7),
    (12, 'closure_settlement',    'अंतिम भुगतान व प्रोजेक्ट बंद', 'Final Payment & Closure',      'completed',            'Accountant / Owner',           4)
  ) as s(ord, k, hi, en, pmap, role_name, wt)
  on conflict (project_id, stage_key) do nothing;
end;
$$;

-- 8. Recalculate Project Weighted Progress & Derived Status (never manual %)
create or replace function public._recalc_project_progress(p_project_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_total_wt numeric := 0;
  v_done_wt numeric := 0;
  v_pct int := 0;
  v_cur_stage record;
  v_proj public.projects%rowtype;
  v_paid numeric := 0;
  v_fin_status text := 'unpaid';
  v_op_status text;
  v_new_status text;
begin
  select * into v_proj from public.projects where id = p_project_id for update;
  if not found then return; end if;

  select
    coalesce(sum(weight) filter (where status <> 'skipped'), 0),
    coalesce(sum(
      case status
        when 'completed' then weight
        when 'in_progress' then weight * 0.4
        else 0
      end
    ) filter (where status <> 'skipped'), 0)
  into v_total_wt, v_done_wt
  from public.project_stages
  where project_id = p_project_id;

  if v_total_wt > 0 then
    v_pct := least(100, greatest(0, round((v_done_wt / v_total_wt) * 100)::int));
  end if;

  -- Determine active stage
  select * into v_cur_stage
  from public.project_stages
  where project_id = p_project_id and status in ('in_progress', 'blocked', 'pending')
  order by case status when 'in_progress' then 0 when 'blocked' then 1 else 2 end, stage_order asc
  limit 1;

  if v_proj.status = 'cancelled' or v_proj.operational_status = 'cancelled' then
    v_new_status := 'cancelled';
    v_op_status := 'cancelled';
  elsif v_proj.operational_status = 'on_hold' then
    v_new_status := 'on_hold';
    v_op_status := 'on_hold';
  elsif not found then
    v_new_status := 'completed';
    v_op_status := 'completed';
    v_pct := 100;
  else
    v_new_status := v_cur_stage.project_status_map;
    v_op_status := case
      when v_cur_stage.stage_order >= 12 then 'completed'
      when v_pct > 0 then 'in_progress'
      else 'open'
    end;
  end if;

  -- Compute financial status strictly from verified payments (never from delivery!)
  if v_proj.order_id is not null then
    select coalesce(sum(amount), 0) into v_paid
    from public.customer_payment_submissions
    where order_id = v_proj.order_id and status = 'verified';
  end if;

  if v_proj.approved_order_value > 0 and v_paid >= v_proj.approved_order_value - 0.01 then
    v_fin_status := 'settled';
  elsif v_paid > 0.01 then
    v_fin_status := 'partial';
  else
    v_fin_status := 'unpaid';
  end if;

  update public.projects
  set completion_pct = v_pct,
      status = v_new_status,
      operational_status = v_op_status,
      financial_status = v_fin_status,
      actual_completion_date = case
        when v_op_status = 'completed' and actual_completion_date is null then (now() at time zone 'Asia/Kolkata')::date
        else actual_completion_date
      end,
      updated_at = now()
  where id = p_project_id;
end;
$$;

-- 9. Project creator (internal; called by triggers and by the team-only wrapper)
create or replace function public._ensure_project_for_order(
  p_order_id uuid, p_project_type text default null, p_expected_date date default null, p_manager_id uuid default null
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_existing uuid; v_order public.orders%rowtype; v_org uuid := public.default_org_id(); v_proj_id uuid; v_code text;
  v_ptype text; v_mgr_name text;
begin
  select id into v_existing from public.projects where order_id = p_order_id;
  if v_existing is not null then return v_existing; end if;
  select * into v_order from public.orders where id = p_order_id;
  if not found then return null; end if;

  v_ptype := coalesce(nullif(p_project_type, ''), case when v_order.status = 'delivered' then 'ready_made' else 'custom_furniture' end);
  if v_ptype not in ('ready_made', 'custom_furniture', 'interior_project', 'repair') then v_ptype := 'custom_furniture'; end if;
  if p_manager_id is not null then select name into v_mgr_name from public.shop_workers where id = p_manager_id; end if;
  v_code := public.next_project_code((v_order.created_at at time zone 'Asia/Kolkata')::date);

  insert into public.projects(
    organisation_id, project_code, order_id, order_number, customer_name, customer_phone, customer_address, customer_city,
    project_name, project_type, status, operational_status, project_manager_id, project_manager_name,
    order_date, expected_completion_date, quoted_value, approved_order_value, notes, created_by
  ) values (
    v_org, v_code, v_order.id, v_order.order_number, coalesce(nullif(btrim(v_order.customer_name), ''), 'Customer'),
    v_order.phone, v_order.address_line, v_order.city, coalesce(nullif(btrim(v_order.customer_name), ''), 'Customer') || ' — Furniture Order',
    v_ptype,
    case when v_order.status = 'cancelled' then 'cancelled' else 'new' end,
    case when v_order.status = 'cancelled' then 'cancelled' when v_order.status = 'delivered' then 'completed' else 'open' end,
    p_manager_id, v_mgr_name,
    (v_order.created_at at time zone 'Asia/Kolkata')::date,
    coalesce(p_expected_date, ((v_order.created_at at time zone 'Asia/Kolkata')::date + 15)),
    coalesce(v_order.total, 0), coalesce(v_order.total, 0), v_order.notes, auth.uid()
  )
  on conflict (order_id) do nothing
  returning id into v_proj_id;

  if v_proj_id is null then
    select id into v_proj_id from public.projects where order_id = p_order_id;
    return v_proj_id;
  end if;

  perform public._sync_project_items(v_proj_id);
  perform public._seed_project_stages(v_proj_id, v_org, v_ptype, v_order.status);
  perform public._recalc_project_progress(v_proj_id);
  insert into public.project_activity_log(organisation_id, project_id, action, new_status, actor_id, actor_role, remarks)
  values (v_org, v_proj_id, 'project_created', v_order.status, auth.uid(), 'system',
          'Automatically created from Order #' || coalesce(v_order.order_number, v_order.id::text));
  return v_proj_id;
end $$;

-- Copy the order's items into the project (keeps specs typed in the project for items that still exist)
create or replace function public._sync_project_items(p_project_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_p public.projects%rowtype; v_first text; v_n int;
begin
  select * into v_p from public.projects where id = p_project_id;
  if not found or v_p.order_id is null then return; end if;
  delete from public.project_items pi
   where pi.project_id = p_project_id
     and (pi.order_item_id is null or not exists (select 1 from public.order_items oi where oi.id = pi.order_item_id and oi.order_id = v_p.order_id));
  update public.project_items pi
     set product_name = oi.product_name, quantity = greatest(coalesce(oi.quantity, 1), 1),
         unit_price = greatest(coalesce(oi.unit_price, 0), 0),
         line_total = greatest(coalesce(oi.line_total, oi.unit_price * oi.quantity, 0), 0),
         dimensions = coalesce(nullif(btrim(concat_ws(' · ', oi.selected_size, oi.custom_dimensions)), ''), pi.dimensions)
    from public.order_items oi
   where pi.project_id = p_project_id and oi.id = pi.order_item_id;
  insert into public.project_items(organisation_id, project_id, order_item_id, product_name, quantity, unit_price, line_total, dimensions)
  select v_p.organisation_id, p_project_id, oi.id, oi.product_name, greatest(coalesce(oi.quantity, 1), 1),
         greatest(coalesce(oi.unit_price, 0), 0), greatest(coalesce(oi.line_total, oi.unit_price * oi.quantity, 0), 0),
         nullif(btrim(concat_ws(' · ', oi.selected_size, oi.custom_dimensions)), '')
    from public.order_items oi
   where oi.order_id = v_p.order_id
     and not exists (select 1 from public.project_items pi where pi.project_id = p_project_id and pi.order_item_id = oi.id);
  select min(product_name), count(*) into v_first, v_n from public.order_items where order_id = v_p.order_id;
  -- name the project after its first item while it still has the placeholder name
  if v_first is not null and v_p.project_name like '% — Furniture Order' then
    update public.projects set project_name = left(v_p.customer_name || ' — ' || v_first || case when v_n > 1 then ' (+' || (v_n - 1) || ')' else '' end, 200)
     where id = p_project_id;
  end if;
end $$;

-- Team-only wrapper used by the app ("🏗️ प्रोजेक्ट" button on an order)
create or replace function public.ensure_project_for_order(
  p_order_id uuid, p_project_type text default null, p_expected_date date default null, p_manager_id uuid default null
)
returns uuid language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.admin_users au where au.user_id = auth.uid()) then raise exception 'Not authorized'; end if;
  return public._ensure_project_for_order(p_order_id, p_project_type, p_expected_date, p_manager_id);
end $$;

-- 10. Keep the project in step with its order. Runs at COMMIT (deferred), so a new
-- website order already has its items, and a recycle-bin restore gets its project back.
create or replace function public._orders_sync_project()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_o public.orders%rowtype; v_p public.projects%rowtype; v_proj_id uuid; v_done int;
begin
  select * into v_o from public.orders where id = new.id;
  if not found then return null; end if;                      -- deleted in the same transaction
  select * into v_p from public.projects where order_id = v_o.id;
  if not found then
    if v_o.status <> 'cancelled' then perform public._ensure_project_for_order(v_o.id); end if;
    return null;
  end if;
  v_proj_id := v_p.id;
  update public.projects
     set approved_order_value = coalesce(v_o.total, approved_order_value),
         customer_name = coalesce(nullif(btrim(v_o.customer_name), ''), customer_name),
         customer_phone = coalesce(v_o.phone, customer_phone),
         customer_address = coalesce(v_o.address_line, customer_address),
         customer_city = coalesce(v_o.city, customer_city),
         order_number = coalesce(v_o.order_number, order_number),
         status = case when v_o.status = 'cancelled' then 'cancelled'
                       when status = 'cancelled' then 'new' else status end,
         operational_status = case when v_o.status = 'cancelled' then 'cancelled'
                                   when operational_status = 'cancelled' then 'open' else operational_status end,
         updated_at = now()
   where id = v_proj_id;
  -- order moved forward in the app → tick the matching workflow stages (never moves back)
  v_done := case v_o.status when 'confirmed' then 1 when 'design_approved' then 2 when 'manufacturing' then 5
                            when 'finishing' then 7 when 'ready_for_delivery' then 9 when 'out_for_delivery' then 10
                            when 'delivered' then 11 else 0 end;
  if v_done > 0 then
    update public.project_stages set status = 'completed', completed_at = coalesce(completed_at, now()), updated_at = now()
     where project_id = v_proj_id and stage_order <= v_done and status in ('pending', 'in_progress', 'blocked');
    if not exists (select 1 from public.project_stages where project_id = v_proj_id and status in ('in_progress', 'blocked')) then
      update public.project_stages set status = 'in_progress', started_at = coalesce(started_at, now()), updated_at = now()
       where id = (select id from public.project_stages where project_id = v_proj_id and status = 'pending' order by stage_order limit 1)
         and v_o.status <> 'delivered';
    end if;
  end if;
  perform public._recalc_project_progress(v_proj_id);
  return null;
end $$;

drop trigger if exists trg_orders_sync_project on public.orders;
create constraint trigger trg_orders_sync_project
  after insert or update on public.orders
  deferrable initially deferred
  for each row execute function public._orders_sync_project();

create or replace function public._order_items_sync_project()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_pid uuid;
begin
  select id into v_pid from public.projects where order_id = coalesce(new.order_id, old.order_id);
  if v_pid is not null then perform public._sync_project_items(v_pid); end if;
  return null;
end $$;

drop trigger if exists trg_order_items_sync_project on public.order_items;
create constraint trigger trg_order_items_sync_project
  after insert or update or delete on public.order_items
  deferrable initially deferred
  for each row execute function public._order_items_sync_project();

-- Payments change the project's money status
create or replace function public._payments_sync_project()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_proj_id uuid;
begin
  select id into v_proj_id from public.projects where order_id = coalesce(new.order_id, old.order_id);
  if v_proj_id is not null then perform public._recalc_project_progress(v_proj_id); end if;
  return null;
end $$;

drop trigger if exists trg_payments_sync_project on public.customer_payment_submissions;
create trigger trg_payments_sync_project
  after insert or update of status, amount or delete on public.customer_payment_submissions
  for each row execute function public._payments_sync_project();

-- 11. Backfill (owner/MD button "पुराने ऑर्डर जोड़ें")
create or replace function public.backfill_order_projects()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_ord record; v_created int := 0;
begin
  if not public.is_admin() then raise exception 'Not authorized'; end if;
  for v_ord in select o.id from public.orders o left join public.projects p on p.order_id = o.id
                where p.id is null and o.status <> 'cancelled' order by o.created_at loop
    if public._ensure_project_for_order(v_ord.id) is not null then v_created := v_created + 1; end if;
  end loop;
  return jsonb_build_object('ok', true, 'created', v_created);
end $$;

-- 12. ERP Projects List RPC (Dashboard with Filters & Live Computed Financials)
create or replace function public.erp_projects_list(
  p_status text default 'all',
  p_search text default null,
  p_worker_id uuid default null,
  p_only_delayed boolean default false,
  p_only_outstanding boolean default false
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_q text := nullif(lower(btrim(coalesce(p_search, ''))), '');
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
begin
  if not (public.is_admin() or exists (select 1 from public.admin_users au where au.user_id = auth.uid())) then
    raise exception 'Not authorized';
  end if;

  return coalesce((
    with enriched as (
      select
        p.*,
        coalesce((
          select sum(c.amount)
          from public.customer_payment_submissions c
          where c.order_id = p.order_id and c.status = 'verified'
        ), 0) as payments_received,
        coalesce((
          select jsonb_agg(jsonb_build_object(
            'name', pi.product_name, 'qty', pi.quantity, 'dimensions', pi.dimensions
          ) order by pi.created_at)
          from public.project_items pi where pi.project_id = p.id
        ), '[]'::jsonb) as items,
        (
          select jsonb_build_object(
            'stage_order', ps.stage_order,
            'stage_key', ps.stage_key,
            'label_hi', ps.stage_label_hi,
            'label_en', ps.stage_label_en,
            'status', ps.status,
            'worker_name', ps.assigned_worker_name
          )
          from public.project_stages ps
          where ps.project_id = p.id and ps.status in ('in_progress', 'blocked', 'pending')
          order by case ps.status when 'in_progress' then 0 when 'blocked' then 1 else 2 end, ps.stage_order asc
          limit 1
        ) as current_stage,
        coalesce((
          select array_agg(distinct ps.assigned_worker_name) filter (where ps.assigned_worker_name is not null)
          from public.project_stages ps where ps.project_id = p.id
        ), array[]::text[]) as assigned_employees,
        (
          p.expected_completion_date is not null
          and p.expected_completion_date < v_today
          and p.operational_status not in ('completed', 'cancelled')
        ) as is_delayed
      from public.projects p
    )
    select jsonb_agg(jsonb_build_object(
      'id', e.id,
      'project_code', e.project_code,
      'order_id', e.order_id,
      'order_number', e.order_number,
      'customer_name', e.customer_name,
      'customer_phone', e.customer_phone,
      'customer_city', e.customer_city,
      'project_name', e.project_name,
      'project_type', e.project_type,
      'priority', e.priority,
      'status', e.status,
      'operational_status', e.operational_status,
      'financial_status', e.financial_status,
      'project_manager_id', e.project_manager_id,
      'project_manager_name', e.project_manager_name,
      'assigned_employees', to_jsonb(e.assigned_employees),
      'order_date', e.order_date,
      'expected_completion_date', e.expected_completion_date,
      'actual_completion_date', e.actual_completion_date,
      'is_delayed', e.is_delayed,
      'quoted_value', e.quoted_value,
      'approved_order_value', e.approved_order_value,
      'estimated_cost', e.estimated_cost,
      'actual_cost', (e.actual_material_cost + e.actual_labour_cost + e.actual_other_cost),
      'payments_received', e.payments_received,
      'pending_payment', greatest(0, e.approved_order_value - e.payments_received),
      'estimated_profit', (e.approved_order_value - e.estimated_cost),
      'actual_profit', (e.approved_order_value - (e.actual_material_cost + e.actual_labour_cost + e.actual_other_cost)),
      'profit_margin_pct', case when e.approved_order_value > 0
        then round(((e.approved_order_value - (e.actual_material_cost + e.actual_labour_cost + e.actual_other_cost)) / e.approved_order_value) * 100, 1)
        else 0 end,
      'completion_pct', e.completion_pct,
      'current_stage', e.current_stage,
      'items', e.items,
      'created_at', e.created_at
    ) order by e.is_delayed desc, (e.operational_status in ('completed', 'cancelled')), e.created_at desc)
    from enriched e
    where (coalesce(p_status, 'all') = 'all' or e.status = p_status)
      and (not coalesce(p_only_delayed, false) or e.is_delayed = true)
      and (not coalesce(p_only_outstanding, false) or (e.approved_order_value - e.payments_received) > 0.01)
      and (p_worker_id is null or e.project_manager_id = p_worker_id or exists (
        select 1 from public.project_stages ps where ps.project_id = e.id and ps.assigned_worker_id = p_worker_id
      ))
      and (v_q is null or (
        lower(e.project_code) like '%' || v_q || '%'
        or lower(coalesce(e.order_number, '')) like '%' || v_q || '%'
        or lower(e.customer_name) like '%' || v_q || '%'
        or lower(coalesce(e.customer_phone, '')) like '%' || v_q || '%'
        or lower(e.project_name) like '%' || v_q || '%'
      ))
  ), '[]'::jsonb);
end;
$$;

-- 13. ERP Single Project Workspace Detail RPC
create or replace function public.erp_project_detail(p_project_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_p public.projects%rowtype;
  v_paid numeric := 0;
  v_actual_cost numeric := 0;
begin
  if not (public.is_admin() or exists (select 1 from public.admin_users au where au.user_id = auth.uid())) then
    raise exception 'Not authorized';
  end if;

  select * into v_p from public.projects where id = p_project_id;
  if not found then
    return jsonb_build_object('ok', false, 'message', 'Project not found');
  end if;

  if v_p.order_id is not null then
    select coalesce(sum(amount), 0) into v_paid
    from public.customer_payment_submissions
    where order_id = v_p.order_id and status = 'verified';
  end if;

  v_actual_cost := v_p.actual_material_cost + v_p.actual_labour_cost + v_p.actual_other_cost;

  return jsonb_build_object(
    'ok', true,
    'project', jsonb_build_object(
      'id', v_p.id,
      'project_code', v_p.project_code,
      'order_id', v_p.order_id,
      'order_number', v_p.order_number,
      'customer_name', v_p.customer_name,
      'customer_phone', v_p.customer_phone,
      'customer_address', v_p.customer_address,
      'customer_city', v_p.customer_city,
      'project_name', v_p.project_name,
      'project_type', v_p.project_type,
      'priority', v_p.priority,
      'status', v_p.status,
      'operational_status', v_p.operational_status,
      'financial_status', v_p.financial_status,
      'project_manager_id', v_p.project_manager_id,
      'project_manager_name', v_p.project_manager_name,
      'order_date', v_p.order_date,
      'expected_completion_date', v_p.expected_completion_date,
      'actual_completion_date', v_p.actual_completion_date,
      'quoted_value', v_p.quoted_value,
      'approved_order_value', v_p.approved_order_value,
      'estimated_cost', v_p.estimated_cost,
      'actual_material_cost', v_p.actual_material_cost,
      'actual_labour_cost', v_p.actual_labour_cost,
      'actual_other_cost', v_p.actual_other_cost,
      'actual_cost', v_actual_cost,
      'payments_received', v_paid,
      'pending_payment', greatest(0, v_p.approved_order_value - v_paid),
      'estimated_profit', v_p.approved_order_value - v_p.estimated_cost,
      'actual_profit', v_p.approved_order_value - v_actual_cost,
      'profit_margin_pct', case when v_p.approved_order_value > 0
        then round(((v_p.approved_order_value - v_actual_cost) / v_p.approved_order_value) * 100, 1)
        else 0 end,
      'completion_pct', v_p.completion_pct,
      'notes', v_p.notes
    ),
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', i.id, 'product_name', i.product_name, 'quantity', i.quantity,
        'unit_price', i.unit_price, 'line_total', i.line_total,
        'dimensions', i.dimensions, 'material', i.material,
        'colour_finish', i.colour_finish, 'custom_specs', i.custom_specs,
        'item_status', i.item_status
      ) order by i.created_at)
      from public.project_items i where i.project_id = v_p.id
    ), '[]'::jsonb),
    'stages', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', s.id, 'stage_order', s.stage_order, 'stage_key', s.stage_key,
        'label_hi', s.stage_label_hi, 'label_en', s.stage_label_en,
        'responsible_role', s.responsible_role, 'weight', s.weight,
        'status', s.status, 'assigned_worker_id', s.assigned_worker_id,
        'assigned_worker_name', s.assigned_worker_name,
        'expected_date', s.expected_date, 'started_at', s.started_at,
        'completed_at', s.completed_at, 'approved_at', s.approved_at,
        'notes', s.notes
      ) order by s.stage_order asc)
      from public.project_stages s where s.project_id = v_p.id
    ), '[]'::jsonb),
    'payments', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', c.id, 'amount', c.amount, 'mode', c.mode, 'status', c.status,
        'ref', c.transaction_reference, 'date', coalesce(c.verified_at, c.submitted_at)
      ) order by coalesce(c.verified_at, c.submitted_at) asc)
      from public.customer_payment_submissions c
      where c.order_id = v_p.order_id and c.status = 'verified'
    ), '[]'::jsonb),
    'activity', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', a.id, 'stage_key', a.stage_key, 'action', a.action,
        'previous_status', a.previous_status, 'new_status', a.new_status,
        'actor_email', a.actor_email, 'actor_role', a.actor_role,
        'remarks', a.remarks, 'created_at', a.created_at
      ) order by a.created_at desc)
      from (
        select * from public.project_activity_log
        where project_id = v_p.id order by created_at desc limit 40
      ) a
    ), '[]'::jsonb)
  );
end;
$$;

-- 14. ERP Project Metadata & Budget Update RPC
create or replace function public.erp_project_update(p_project_id uuid, p_patch jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_p public.projects%rowtype;
  v_mgr_id uuid;
  v_mgr_name text;
  v_email text;
  v_role text;
begin
  if not public.is_admin() then
    raise exception 'Not authorized';
  end if;

  select * into v_p from public.projects where id = p_project_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'message', 'Project not found');
  end if;

  if p_patch ? 'project_manager_id' then
    v_mgr_id := nullif(p_patch->>'project_manager_id', '')::uuid;
    if v_mgr_id is not null then
      select name into v_mgr_name from public.shop_workers where id = v_mgr_id;
    end if;
  else
    v_mgr_id := v_p.project_manager_id;
    v_mgr_name := v_p.project_manager_name;
  end if;

  update public.projects
  set project_name = coalesce(nullif(left(btrim(p_patch->>'project_name'), 200), ''), project_name),
      project_type = case when p_patch->>'project_type' in ('ready_made','custom_furniture','interior_project','repair') then p_patch->>'project_type' else project_type end,
      priority = case when p_patch->>'priority' in ('low','normal','high','urgent') then p_patch->>'priority' else priority end,
      operational_status = case when p_patch->>'operational_status' in ('open','in_progress','on_hold') then p_patch->>'operational_status' else operational_status end,
      expected_completion_date = case when p_patch ? 'expected_completion_date' then nullif(p_patch->>'expected_completion_date', '')::date else expected_completion_date end,
      estimated_cost = case when p_patch ? 'estimated_cost' then greatest(0, coalesce(nullif(p_patch->>'estimated_cost', '')::numeric, 0)) else estimated_cost end,
      actual_material_cost = case when p_patch ? 'actual_material_cost' then greatest(0, coalesce(nullif(p_patch->>'actual_material_cost', '')::numeric, 0)) else actual_material_cost end,
      actual_labour_cost = case when p_patch ? 'actual_labour_cost' then greatest(0, coalesce(nullif(p_patch->>'actual_labour_cost', '')::numeric, 0)) else actual_labour_cost end,
      actual_other_cost = case when p_patch ? 'actual_other_cost' then greatest(0, coalesce(nullif(p_patch->>'actual_other_cost', '')::numeric, 0)) else actual_other_cost end,
      project_manager_id = v_mgr_id,
      project_manager_name = v_mgr_name,
      notes = case when p_patch ? 'notes' then nullif(left(btrim(p_patch->>'notes'), 2000), '') else notes end,
      updated_at = now()
  where id = v_p.id;

  perform public._recalc_project_progress(v_p.id);

  select email into v_email from auth.users where id = auth.uid();
  select role into v_role from public.admin_users where user_id = auth.uid();

  insert into public.project_activity_log(
    organisation_id, project_id, action, actor_id, actor_email, actor_role, remarks
  ) values (
    v_p.organisation_id, v_p.id, 'project_updated', auth.uid(), v_email, coalesce(v_role, 'staff'),
    coalesce(nullif(p_patch->>'audit_note', ''), 'Project details / budget updated')
  );

  return jsonb_build_object('ok', true, 'id', v_p.id);
end;
$$;

-- 15. ERP Stage Update RPC (Automatically recalculates weighted progress & logs trail)
create or replace function public.erp_stage_update(
  p_stage_id uuid,
  p_status text default null,
  p_worker_id uuid default null,
  p_notes text default null,
  p_approve boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_s public.project_stages%rowtype;
  v_p public.projects%rowtype;
  v_wname text;
  v_new_status text;
  v_email text;
  v_role text;
begin
  if not (public.is_admin() or exists (select 1 from public.admin_users au where au.user_id = auth.uid())) then
    raise exception 'Not authorized';
  end if;

  select * into v_s from public.project_stages where id = p_stage_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'message', 'Stage not found');
  end if;

  select * into v_p from public.projects where id = v_s.project_id;
  if v_p.status = 'cancelled' then
    return jsonb_build_object('ok', false, 'message', 'Cancelled project stages cannot be updated.');
  end if;

  v_new_status := coalesce(nullif(p_status, ''), v_s.status);
  if v_new_status not in ('pending', 'in_progress', 'blocked', 'completed', 'skipped') then
    return jsonb_build_object('ok', false, 'message', 'Invalid stage status');
  end if;

  if p_worker_id is not null then
    select name into v_wname from public.shop_workers where id = p_worker_id;
  end if;

  update public.project_stages
  set status = v_new_status,
      assigned_worker_id = coalesce(p_worker_id, assigned_worker_id),
      assigned_worker_name = coalesce(v_wname, assigned_worker_name),
      notes = case when p_notes is not null then nullif(left(btrim(p_notes), 1000), '') else notes end,
      started_at = case when v_new_status = 'in_progress' and started_at is null then now() else started_at end,
      completed_at = case when v_new_status = 'completed' then coalesce(completed_at, now()) when v_new_status <> 'completed' then null else completed_at end,
      approved_by = case when p_approve and public.is_admin() then auth.uid() else approved_by end,
      approved_at = case when p_approve and public.is_admin() then now() else approved_at end,
      updated_at = now()
  where id = v_s.id;

  -- Advance next pending stage to in_progress when current stage completes
  if v_new_status = 'completed' then
    update public.project_stages
    set status = 'in_progress', started_at = coalesce(started_at, now()), updated_at = now()
    where id = (
      select id from public.project_stages
      where project_id = v_s.project_id and stage_order > v_s.stage_order and status = 'pending'
      order by stage_order asc limit 1
    );
  end if;

  perform public._recalc_project_progress(v_s.project_id);

  select email into v_email from auth.users where id = auth.uid();
  select role into v_role from public.admin_users where user_id = auth.uid();

  insert into public.project_activity_log(
    organisation_id, project_id, stage_key, action, previous_status, new_status,
    actor_id, actor_email, actor_role, remarks
  ) values (
    v_s.organisation_id, v_s.project_id, v_s.stage_key,
    case when p_approve then 'stage_approved' else 'stage_updated' end,
    v_s.status, v_new_status,
    auth.uid(), v_email, coalesce(v_role, 'staff'),
    coalesce(nullif(btrim(coalesce(p_notes, '')), ''), v_s.stage_label_en || ' → ' || v_new_status)
  );

  return jsonb_build_object('ok', true, 'project_id', v_s.project_id);
end;
$$;

-- Permissions: helpers are internal; dashboards and updates only for the signed-in team
revoke execute on function public.next_project_code(date) from public, anon, authenticated;
revoke execute on function public._seed_project_stages(uuid, uuid, text, text) from public, anon, authenticated;
revoke execute on function public._recalc_project_progress(uuid) from public, anon, authenticated;
revoke execute on function public._ensure_project_for_order(uuid, text, date, uuid) from public, anon, authenticated;
revoke execute on function public._sync_project_items(uuid) from public, anon, authenticated;
revoke execute on function public._orders_sync_project() from public, anon, authenticated;
revoke execute on function public._order_items_sync_project() from public, anon, authenticated;
revoke execute on function public._payments_sync_project() from public, anon, authenticated;
revoke execute on function public.ensure_project_for_order(uuid, text, date, uuid) from public, anon;
revoke execute on function public.backfill_order_projects() from public, anon;
revoke execute on function public.erp_projects_list(text, text, uuid, boolean, boolean) from public, anon;
revoke execute on function public.erp_project_detail(uuid) from public, anon;
revoke execute on function public.erp_project_update(uuid, jsonb) from public, anon;
revoke execute on function public.erp_stage_update(uuid, text, uuid, text, boolean) from public, anon;
grant execute on function public.ensure_project_for_order(uuid, text, date, uuid) to authenticated;
grant execute on function public.backfill_order_projects() to authenticated;
grant execute on function public.erp_projects_list(text, text, uuid, boolean, boolean) to authenticated;
grant execute on function public.erp_project_detail(uuid) to authenticated;
grant execute on function public.erp_project_update(uuid, jsonb) to authenticated;
grant execute on function public.erp_stage_update(uuid, text, uuid, text, boolean) to authenticated;

-- Create projects for existing (not cancelled) orders
do $$
declare v_ord record;
begin
  for v_ord in select o.id from public.orders o left join public.projects p on p.order_id = o.id
                where p.id is null and o.status <> 'cancelled' order by o.created_at loop
    perform public._ensure_project_for_order(v_ord.id);
  end loop;
end $$;
