-- ============================================================================
-- RUDRA WORKS — Smart Workshop & Carpenter Management
-- Parent Brand: Rudra Furniture Mart
-- Additive, idempotent migration preserving all existing tables & records.
-- Enforces strict Manager Approval workflow + 10 structured accounting ledgers
-- + immutable audit trail + role-based Row Level Security (RLS).
-- ============================================================================

-- 1. Role helpers (strictly distinguishing Manager/Admin vs Carpenter)
create or replace function public.rw_user_role()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select au.role from public.admin_users au where au.user_id = auth.uid() limit 1;
$$;

create or replace function public.rw_is_manager()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.admin_users au
    where au.user_id = auth.uid() and au.role in ('admin', 'staff')
  );
$$;

create or replace function public.rw_is_owner()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.admin_users au
    where au.user_id = auth.uid() and au.role = 'admin'
  );
$$;

create or replace function public.rw_is_team()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.admin_users au where au.user_id = auth.uid()
  );
$$;

-- 2. Unique Transaction Sequence: RW-YYYY-00001
create sequence if not exists public.rw_submission_seq start 1;

create or replace function public.rw_next_code(p_date date default null)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_yr text := to_char(coalesce(p_date, (now() at time zone 'Asia/Kolkata')::date), 'YYYY');
  v_n bigint := nextval('public.rw_submission_seq');
begin
  return 'RW-' || v_yr || '-' || lpad(v_n::text, 5, '0');
end;
$$;

-- 3. Expense Categories Master (12 Visual Categories + Raw Material Sub-items)
create table if not exists public.rw_expense_categories (
  code text primary key,
  sort_order smallint not null,
  label_hi text not null,
  label_en text not null,
  ledger_target text not null check (ledger_target in ('raw_material', 'operating_expenses', 'home_expenses', 'project_expenses')),
  is_household boolean not null default false,
  sub_items jsonb not null default '[]'::jsonb,
  is_active boolean not null default true
);

insert into public.rw_expense_categories (code, sort_order, label_hi, label_en, ledger_target, is_household, sub_items) values
  ('raw_material', 1, 'कच्चा माल', 'Raw Material', 'raw_material', false,
    '[
      {"code":"wood","hi":"लकड़ी","en":"Wood"},
      {"code":"plywood","hi":"प्लाईवुड","en":"Plywood"},
      {"code":"mdf","hi":"MDF बोर्ड","en":"MDF"},
      {"code":"hardware","hi":"हार्डवेयर","en":"Hardware"},
      {"code":"nails_screws","hi":"कील और पेंच","en":"Nails & Screws"},
      {"code":"fevicol","hi":"फ़ेविकोल / गोंद","en":"Fevicol & Adhesives"},
      {"code":"paint_polish","hi":"पेंट और पॉलिश","en":"Paint & Polish"},
      {"code":"foam_fabric","hi":"फ़ोम और कपड़ा","en":"Foam & Fabric"},
      {"code":"glass_fittings","hi":"काँच और फ़िटिंग","en":"Glass & Fittings"},
      {"code":"other_material","hi":"अन्य कच्चा माल","en":"Other Materials"}
    ]'::jsonb),
  ('diesel_petrol', 2, 'डीजल / पेट्रोल', 'Diesel / Petrol', 'operating_expenses', false, '[]'::jsonb),
  ('vehicle_rent', 3, 'गाड़ी किराया', 'Vehicle Rent', 'operating_expenses', false, '[]'::jsonb),
  ('loading_unloading', 4, 'सामान चढ़ाना-उतारना', 'Loading / Unloading', 'operating_expenses', false, '[]'::jsonb),
  ('food_refreshments', 5, 'खाना-पानी', 'Food / Refreshments', 'operating_expenses', false, '[]'::jsonb),
  ('home_expenses', 6, 'घर का खर्च', 'Home Expenses', 'home_expenses', true, '[]'::jsonb),
  ('electricity', 7, 'बिजली खर्च', 'Electricity', 'operating_expenses', false, '[]'::jsonb),
  ('machine_repair', 8, 'मशीन मरम्मत', 'Machine Repair', 'operating_expenses', false, '[]'::jsonb),
  ('tools_purchase', 9, 'औजार खरीदना', 'Tools Purchase', 'operating_expenses', false, '[]'::jsonb),
  ('furniture_transport', 10, 'फर्नीचर ढुलाई', 'Furniture Transportation', 'operating_expenses', false, '[]'::jsonb),
  ('customer_site', 11, 'ग्राहक साइट खर्च', 'Customer Site Expenses', 'project_expenses', false, '[]'::jsonb),
  ('other_expenses', 12, 'अन्य खर्च', 'Other Expenses', 'operating_expenses', false, '[]'::jsonb)
on conflict (code) do update set
  label_hi = excluded.label_hi,
  label_en = excluded.label_en,
  ledger_target = excluded.ledger_target,
  is_household = excluded.is_household,
  sub_items = excluded.sub_items;

-- 4. Suppliers / Creditors Payables Master
create table if not exists public.rw_creditors (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 140),
  phone text,
  creditor_type text not null default 'supplier'
    check (creditor_type in ('supplier', 'material_supplier', 'vehicle_rent', 'carpenter_arrears', 'borrowed_money', 'other')),
  opening_due numeric not null default 0 check (opening_due >= 0),
  paid_total numeric not null default 0 check (paid_total >= 0),
  note text,
  is_active boolean not null default true,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists rw_creditors_active_idx on public.rw_creditors(is_active, name);

-- 5. Pending & Reviewed Carpenter Submissions (Single Source of Intake)
-- Carpenters ONLY write here; official ledgers NEVER update until Manager approves.
create table if not exists public.rw_submissions (
  id uuid primary key default gen_random_uuid(),
  rw_code text not null unique,
  entry_group text not null check (entry_group in ('money_in', 'money_out')),
  sub_type text not null check (sub_type in (
    'money_received',
    'customer_recovery',
    'attendance_wages',
    'daily_expenses',
    'dues_paid'
  )),
  status text not null default 'pending' check (status in (
    'pending',
    'approved',
    'rejected',
    'correction_requested'
  )),
  entry_date date not null default ((now() at time zone 'Asia/Kolkata')::date),
  total_amount numeric not null default 0 check (total_amount >= 0),
  payment_mode text default 'cash' check (payment_mode in ('cash', 'upi', 'bank', 'mixed')),
  summary_title text not null,
  notes text,
  voice_note text,
  attachments jsonb not null default '[]'::jsonb,
  -- Immutable snapshot of the original carpenter submission (never overwritten)
  original_payload jsonb not null,
  -- Latest payload (matches original_payload unless resubmitted after correction request)
  current_payload jsonb not null,
  revision_count int not null default 1 check (revision_count >= 1),
  submitted_by uuid references auth.users(id) on delete set null,
  submitted_by_email text,
  submitted_by_name text,
  reviewed_by uuid references auth.users(id) on delete set null,
  reviewed_by_email text,
  reviewed_at timestamptz,
  review_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists rw_submissions_status_date_idx on public.rw_submissions(status, entry_date desc, created_at desc);
create index if not exists rw_submissions_submitter_idx on public.rw_submissions(submitted_by, created_at desc);
create index if not exists rw_submissions_date_idx on public.rw_submissions(entry_date desc);

-- 6. Normalized Submission Line Items
create table if not exists public.rw_submission_items (
  id uuid primary key default gen_random_uuid(),
  submission_id uuid not null references public.rw_submissions(id) on delete cascade,
  item_kind text not null,
  category_code text,
  sub_item_code text,
  label text not null,
  amount numeric not null default 0 check (amount >= 0),
  paid_amount numeric not null default 0 check (paid_amount >= 0),
  due_before numeric,
  due_after numeric,
  payment_mode text default 'cash',
  party_name text,
  party_phone text,
  worker_id uuid references public.shop_workers(id) on delete set null,
  attendance_status text check (attendance_status is null or attendance_status in ('present', 'absent', 'half_day', 'leave')),
  overtime_hours numeric default 0,
  overtime_pay numeric default 0,
  order_id uuid references public.orders(id) on delete set null,
  project_id uuid references public.projects(id) on delete set null,
  creditor_id uuid references public.rw_creditors(id) on delete set null,
  note text,
  created_at timestamptz not null default now()
);

create index if not exists rw_submission_items_sub_idx on public.rw_submission_items(submission_id);
create index if not exists rw_submission_items_worker_idx on public.rw_submission_items(worker_id);

-- 7. Official Approved-Only Accounting Ledger Entries (10 Structured Ledgers)
create table if not exists public.rw_ledger_entries (
  id uuid primary key default gen_random_uuid(),
  submission_id uuid not null references public.rw_submissions(id) on delete restrict,
  rw_code text not null,
  ledger_name text not null check (ledger_name in (
    'cash_inflow',
    'cash_outflow',
    'customer_receivables',
    'supplier_payables',
    'carpenter_attendance',
    'carpenter_wages',
    'raw_material',
    'operating_expenses',
    'home_expenses',
    'project_expenses'
  )),
  entry_date date not null,
  direction text not null check (direction in ('in', 'out', 'memo')),
  amount numeric not null default 0 check (amount >= 0),
  is_new_revenue boolean not null default false,
  is_fresh_expense boolean not null default false,
  is_household boolean not null default false,
  payment_mode text default 'cash',
  category_code text,
  sub_item_code text,
  party_name text,
  worker_id uuid references public.shop_workers(id) on delete set null,
  order_id uuid references public.orders(id) on delete set null,
  project_id uuid references public.projects(id) on delete set null,
  creditor_id uuid references public.rw_creditors(id) on delete set null,
  description text,
  metadata jsonb not null default '{}'::jsonb,
  approved_by uuid references auth.users(id) on delete set null,
  approved_at timestamptz not null default now()
);

create index if not exists rw_ledger_name_date_idx on public.rw_ledger_entries(ledger_name, entry_date desc);
create index if not exists rw_ledger_submission_idx on public.rw_ledger_entries(submission_id);

-- 8. Immutable Approval & Audit Log
create table if not exists public.rw_approval_logs (
  id uuid primary key default gen_random_uuid(),
  submission_id uuid not null references public.rw_submissions(id) on delete cascade,
  rw_code text not null,
  action text not null check (action in (
    'submitted',
    'approved',
    'rejected',
    'correction_requested',
    'resubmitted',
    'admin_override'
  )),
  previous_status text,
  new_status text,
  actor_id uuid references auth.users(id) on delete set null,
  actor_email text,
  actor_role text not null,
  reason text,
  payload_snapshot jsonb,
  created_at timestamptz not null default now()
);

create index if not exists rw_approval_logs_sub_idx on public.rw_approval_logs(submission_id, created_at desc);

-- 9. Row Level Security (Database-Level Approval Enforcement)
alter table public.rw_expense_categories enable row level security;
alter table public.rw_creditors enable row level security;
alter table public.rw_submissions enable row level security;
alter table public.rw_submission_items enable row level security;
alter table public.rw_ledger_entries enable row level security;
alter table public.rw_approval_logs enable row level security;

-- Categories: all authenticated team members can read
drop policy if exists "rw team read categories" on public.rw_expense_categories;
create policy "rw team read categories" on public.rw_expense_categories
  for select to authenticated using (public.rw_is_team());

-- Creditors: team can read active creditors; only manager/admin can modify directly
drop policy if exists "rw team read creditors" on public.rw_creditors;
create policy "rw team read creditors" on public.rw_creditors
  for select to authenticated using (public.rw_is_team());

drop policy if exists "rw manager manage creditors" on public.rw_creditors;
create policy "rw manager manage creditors" on public.rw_creditors
  for all to authenticated using (public.rw_is_manager()) with check (public.rw_is_manager());

-- Submissions: carpenters read ONLY own submissions; managers/admins read ALL
drop policy if exists "rw read submissions" on public.rw_submissions;
create policy "rw read submissions" on public.rw_submissions
  for select to authenticated
  using (public.rw_is_manager() or submitted_by = auth.uid());

-- Carpenters can ONLY insert rows with status = 'pending' and their own submitted_by
drop policy if exists "rw insert pending submissions" on public.rw_submissions;
create policy "rw insert pending submissions" on public.rw_submissions
  for insert to authenticated
  with check (
    public.rw_is_team()
    and status = 'pending'
    and submitted_by = auth.uid()
    and reviewed_by is null
  );

-- Direct updates to rw_submissions blocked for carpenters (resubmits go through RPC; approvals strictly manager-only)
drop policy if exists "rw manager update submissions" on public.rw_submissions;
create policy "rw manager update submissions" on public.rw_submissions
  for update to authenticated
  using (public.rw_is_manager())
  with check (public.rw_is_manager());

-- Submission items follow parent submission visibility
drop policy if exists "rw read submission items" on public.rw_submission_items;
create policy "rw read submission items" on public.rw_submission_items
  for select to authenticated
  using (
    public.rw_is_manager()
    or exists (
      select 1 from public.rw_submissions s
      where s.id = submission_id and s.submitted_by = auth.uid()
    )
  );

-- Official ledgers: STRICTLY Manager/Admin read only (carpenters NEVER read/write official business ledgers)
drop policy if exists "rw manager read ledgers" on public.rw_ledger_entries;
create policy "rw manager read ledgers" on public.rw_ledger_entries
  for select to authenticated using (public.rw_is_manager());

-- Audit logs: managers/admins see all; carpenters see only logs on their own submissions
drop policy if exists "rw read audit logs" on public.rw_approval_logs;
create policy "rw read audit logs" on public.rw_approval_logs
  for select to authenticated
  using (
    public.rw_is_manager()
    or exists (
      select 1 from public.rw_submissions s
      where s.id = submission_id and s.submitted_by = auth.uid()
    )
  );

-- 10. Atomic Manager Review RPC (Database-Enforced RBAC)
create or replace function public.rw_review_submission(
  p_submission_id uuid,
  p_action text,
  p_reason text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_sub public.rw_submissions%rowtype;
  v_role text := public.rw_user_role();
  v_email text;
  v_new_status text;
  v_reason text := nullif(left(btrim(coalesce(p_reason, '')), 500), '');
begin
  if v_role not in ('admin', 'staff') then
    raise exception 'Only Manager or Admin can approve, reject, or request corrections.';
  end if;

  if p_action not in ('approve', 'reject', 'request_correction') then
    return jsonb_build_object('ok', false, 'message', 'Invalid review action');
  end if;

  if p_action in ('reject', 'request_correction') and v_reason is null then
    return jsonb_build_object('ok', false, 'message', 'Reason is mandatory for reject or correction request.');
  end if;

  select * into v_sub from public.rw_submissions where id = p_submission_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'message', 'Submission not found');
  end if;

  if v_sub.status not in ('pending', 'correction_requested') then
    return jsonb_build_object('ok', false, 'message', 'Submission already finalized with status: ' || v_sub.status);
  end if;

  select email into v_email from auth.users where id = auth.uid();

  v_new_status := case p_action
    when 'approve' then 'approved'
    when 'reject' then 'rejected'
    else 'correction_requested'
  end;

  update public.rw_submissions
  set status = v_new_status,
      reviewed_by = auth.uid(),
      reviewed_by_email = v_email,
      reviewed_at = now(),
      review_reason = v_reason,
      updated_at = now()
  where id = v_sub.id;

  insert into public.rw_approval_logs(
    submission_id, rw_code, action, previous_status, new_status,
    actor_id, actor_email, actor_role, reason, payload_snapshot
  ) values (
    v_sub.id, v_sub.rw_code,
    case p_action when 'approve' then 'approved' when 'reject' then 'rejected' else 'correction_requested' end,
    v_sub.status, v_new_status,
    auth.uid(), v_email, v_role, v_reason, v_sub.current_payload
  );

  return jsonb_build_object('ok', true, 'id', v_sub.id, 'rw_code', v_sub.rw_code, 'status', v_new_status);
end;
$$;

revoke all on function public.rw_review_submission(uuid, text, text) from public, anon;
grant execute on function public.rw_review_submission(uuid, text, text) to authenticated;
