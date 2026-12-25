-- Rudra Furniture Mart — Final Business Configuration (Sole Proprietorship Double-Entry Accounting & Migration)
-- Idempotent SQL migration. Safe to run multiple times in Supabase SQL Editor.
-- Enforces: Admin-only write access, Sole Proprietorship constitution, immutable posted vouchers,
-- financial year separation, and full migration/audit provenance.

-- 1. Guard site_settings key 'rfm_accounting_v1' so only Admins can write or delete
CREATE OR REPLACE FUNCTION public.guard_accounting_settings_write()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_role text;
BEGIN
  IF (TG_OP = 'DELETE' AND OLD.key = 'rfm_accounting_v1')
     OR (TG_OP IN ('INSERT', 'UPDATE') AND NEW.key = 'rfm_accounting_v1') THEN
    SELECT lower(role) INTO v_role
    FROM public.admin_users
    WHERE user_id = auth.uid()
    LIMIT 1;
    IF COALESCE(v_role, '') <> 'admin' THEN
      RAISE EXCEPTION 'Only Admin / Proprietor can modify accounting books, opening balances, or migrations.';
    END IF;
  END IF;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_accounting_write ON public.site_settings;
CREATE TRIGGER trg_guard_accounting_write
  BEFORE INSERT OR UPDATE OR DELETE ON public.site_settings
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_accounting_settings_write();

-- 2. Normalized Sole Proprietorship Chart of Accounts
CREATE TABLE IF NOT EXISTS public.acct_accounts (
  code text PRIMARY KEY,
  name text NOT NULL,
  account_group text NOT NULL CHECK (account_group IN ('asset', 'liability', 'capital', 'income', 'expense')),
  sub_group text NOT NULL,
  normal_balance text NOT NULL CHECK (normal_balance IN ('dr', 'cr')),
  is_restricted boolean NOT NULL DEFAULT false,
  rule_note text DEFAULT '',
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Seed core Sole Proprietorship accounts (6 mandatory capital/drawings accounts + key control accounts)
INSERT INTO public.acct_accounts (code, name, account_group, sub_group, normal_balance, is_restricted, rule_note) VALUES
  ('1100', 'Cash in Hand', 'asset', 'current_asset', 'dr', false, ''),
  ('1110', 'Bank Balances', 'asset', 'current_asset', 'dr', false, ''),
  ('1200', 'Customer Receivables (Debtors)', 'asset', 'current_asset', 'dr', false, ''),
  ('1300', 'Inventory — Raw Material & Timber', 'asset', 'current_asset', 'dr', false, ''),
  ('1310', 'Work in Progress (WIP)', 'asset', 'current_asset', 'dr', false, ''),
  ('1320', 'Finished Goods Inventory', 'asset', 'current_asset', 'dr', false, ''),
  ('1400', 'Input GST Credit (ITC Receivable)', 'asset', 'current_asset', 'dr', false, ''),
  ('1410', 'TDS / Advance Tax Receivable', 'asset', 'current_asset', 'dr', false, ''),
  ('1490', 'Other Current Business Assets', 'asset', 'current_asset', 'dr', false, ''),
  ('1500', 'Land (Business)', 'asset', 'fixed_asset', 'dr', false, 'Business asset only — exclude personal assets'),
  ('1510', 'Building (Business)', 'asset', 'fixed_asset', 'dr', false, 'Business asset only'),
  ('1520', 'Workshop Premises', 'asset', 'fixed_asset', 'dr', false, ''),
  ('1530', 'Machinery', 'asset', 'fixed_asset', 'dr', false, ''),
  ('1540', 'Tools & Equipment', 'asset', 'fixed_asset', 'dr', false, ''),
  ('1550', 'Vehicles (Business)', 'asset', 'fixed_asset', 'dr', false, 'Business vehicle only'),
  ('1560', 'Furniture & Fixtures (Showroom/Office)', 'asset', 'fixed_asset', 'dr', false, ''),
  ('1590', 'Other Business Assets', 'asset', 'fixed_asset', 'dr', false, ''),
  ('1599', 'Accumulated Depreciation', 'asset', 'fixed_asset', 'cr', false, ''),
  ('2100', 'Supplier Outstanding (Creditors)', 'liability', 'current_liability', 'cr', false, ''),
  ('2110', 'Labour & Wages Outstanding', 'liability', 'current_liability', 'cr', false, ''),
  ('2120', 'Customer Advances', 'liability', 'current_liability', 'cr', false, ''),
  ('2130', 'Statutory Liabilities (GST / TDS / TCS Payable)', 'liability', 'current_liability', 'cr', false, ''),
  ('2190', 'Other Business Payables', 'liability', 'current_liability', 'cr', false, ''),
  ('2300', 'Business Loans (Secured / Bank)', 'liability', 'loan', 'cr', false, 'Separate from proprietor capital'),
  ('2310', 'Other Business Borrowings (Unsecured)', 'liability', 'loan', 'cr', false, 'Separate from proprietor capital'),
  ('3100', 'Proprietor Capital Account', 'capital', 'capital', 'cr', false, 'Capital is NOT business revenue'),
  ('3110', 'Additional Capital Introduced', 'capital', 'capital', 'cr', false, 'Includes business expenses paid personally'),
  ('3120', 'Interest on Capital (If Applicable)', 'capital', 'capital', 'cr', true, 'Requires authorized accountant support'),
  ('3190', 'Opening Capital Adjustment Account', 'capital', 'capital_adj', 'cr', true, 'Restricted to accountant review — never auto-plug'),
  ('3200', 'Proprietor Drawings', 'capital', 'drawings', 'dr', false, 'Drawings are NOT operating expenses'),
  ('3210', 'Personal Expenses Paid Through Business', 'capital', 'drawings', 'dr', false, 'Must be treated as drawings'),
  ('4100', 'Furniture Sales (Ready-made & Manufactured)', 'income', 'trading_income', 'cr', false, ''),
  ('4110', 'Custom Furniture & Interior Project Revenue', 'income', 'trading_income', 'cr', false, ''),
  ('4120', 'Timber & Wood Product Trading Sales', 'income', 'trading_income', 'cr', false, ''),
  ('4130', 'Repair, Polishing & Installation Income', 'income', 'trading_income', 'cr', false, ''),
  ('4200', 'Other Business Income', 'income', 'indirect_income', 'cr', false, ''),
  ('5100', 'Timber, Plywood & Raw Material Purchases', 'expense', 'direct_cost', 'dr', false, ''),
  ('5110', 'Hardware, Laminates, Adhesives & Upholstery', 'expense', 'direct_cost', 'dr', false, ''),
  ('5120', 'Direct Carpentry Labour & Workshop Wages', 'expense', 'direct_cost', 'dr', false, ''),
  ('5130', 'Direct Freight, Loading & Unloading', 'expense', 'direct_cost', 'dr', false, ''),
  ('5200', 'Rent, Workshop & Showroom Expenses', 'expense', 'operating_expense', 'dr', false, ''),
  ('5210', 'Electricity, Diesel, Fuel & Vehicle Running', 'expense', 'operating_expense', 'dr', false, ''),
  ('5220', 'Machine Repair, Tools & Maintenance', 'expense', 'operating_expense', 'dr', false, ''),
  ('5230', 'Food, Refreshments & Staff Welfare', 'expense', 'operating_expense', 'dr', false, ''),
  ('5240', 'Advertising, Marketing & Phone/Internet', 'expense', 'operating_expense', 'dr', false, ''),
  ('5250', 'Bank Charges & Business Loan Interest', 'expense', 'finance_cost', 'dr', false, ''),
  ('5260', 'Depreciation Expense', 'expense', 'non_cash_expense', 'dr', false, ''),
  ('5290', 'Other Eligible Business Expenses', 'expense', 'operating_expense', 'dr', false, '')
ON CONFLICT (code) DO NOTHING;

-- 3. Immutable Double-Entry Journal Vouchers & Lines
CREATE TABLE IF NOT EXISTS public.acct_journal_vouchers (
  id text PRIMARY KEY,
  voucher_no text NOT NULL UNIQUE,
  voucher_type text NOT NULL,
  voucher_date date NOT NULL,
  fy text NOT NULL,
  narration text NOT NULL DEFAULT '',
  total_dr numeric(14,2) NOT NULL CHECK (total_dr >= 0),
  total_cr numeric(14,2) NOT NULL CHECK (total_cr = total_dr),
  source_type text NOT NULL DEFAULT 'manual',
  source_ref text DEFAULT '',
  file_ref text DEFAULT '',
  row_ref text DEFAULT '',
  project_id text DEFAULT '',
  party_name text DEFAULT '',
  status text NOT NULL DEFAULT 'posted' CHECK (status IN ('draft', 'posted')),
  is_locked boolean NOT NULL DEFAULT true,
  reverses_voucher_id text DEFAULT '',
  reversed_by_voucher_id text DEFAULT '',
  created_by text NOT NULL DEFAULT 'admin',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.acct_journal_lines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  voucher_id text NOT NULL REFERENCES public.acct_journal_vouchers(id) ON DELETE RESTRICT,
  account_code text NOT NULL REFERENCES public.acct_accounts(code),
  account_name text NOT NULL,
  dr numeric(14,2) NOT NULL DEFAULT 0 CHECK (dr >= 0),
  cr numeric(14,2) NOT NULL DEFAULT 0 CHECK (cr >= 0),
  note text DEFAULT ''
);

CREATE OR REPLACE FUNCTION public.prevent_posted_voucher_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF OLD.is_locked = true AND OLD.status = 'posted' THEN
    IF TG_OP = 'DELETE' THEN
      RAISE EXCEPTION 'Posted journal vouchers are immutable. Issue a Reversal Voucher instead.';
    END IF;
    IF NEW.total_dr <> OLD.total_dr OR NEW.total_cr <> OLD.total_cr OR NEW.voucher_date <> OLD.voucher_date OR NEW.narration <> OLD.narration THEN
      RAISE EXCEPTION 'Posted journal vouchers cannot be altered. Issue a Reversal Voucher instead.';
    END IF;
  END IF;
  RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS trg_immutable_acct_voucher ON public.acct_journal_vouchers;
CREATE TRIGGER trg_immutable_acct_voucher
  BEFORE UPDATE OR DELETE ON public.acct_journal_vouchers
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_posted_voucher_mutation();

-- 4. Formal Opening Balance Sheet Snapshots
CREATE TABLE IF NOT EXISTS public.acct_opening_balances (
  fy text PRIMARY KEY,
  as_of_date date NOT NULL,
  assets jsonb NOT NULL DEFAULT '{}'::jsonb,
  liabilities jsonb NOT NULL DEFAULT '{}'::jsonb,
  capital jsonb NOT NULL DEFAULT '{}'::jsonb,
  total_assets numeric(14,2) NOT NULL DEFAULT 0,
  total_liabilities numeric(14,2) NOT NULL DEFAULT 0,
  total_capital numeric(14,2) NOT NULL DEFAULT 0,
  finalized boolean NOT NULL DEFAULT false,
  finalized_by text DEFAULT '',
  finalized_at timestamptz,
  CONSTRAINT chk_obs_balanced CHECK (NOT finalized OR (total_assets = total_liabilities + total_capital))
);

-- 5. Migration Batches (File/Register Provenance) & Fixed Assets & Audit Log
CREATE TABLE IF NOT EXISTS public.acct_migration_batches (
  id text PRIMARY KEY,
  file_name text NOT NULL,
  register_type text NOT NULL,
  total_rows integer NOT NULL DEFAULT 0,
  posted_count integer NOT NULL DEFAULT 0,
  duplicate_skipped integer NOT NULL DEFAULT 0,
  error_count integer NOT NULL DEFAULT 0,
  total_amount numeric(14,2) NOT NULL DEFAULT 0,
  accountant_approved boolean NOT NULL DEFAULT false,
  approved_by text DEFAULT '',
  approved_at timestamptz,
  notes text DEFAULT ''
);

CREATE TABLE IF NOT EXISTS public.acct_fixed_assets (
  id text PRIMARY KEY,
  name text NOT NULL,
  account_code text NOT NULL REFERENCES public.acct_accounts(code),
  purchase_date date NOT NULL,
  cost numeric(14,2) NOT NULL CHECK (cost > 0),
  salvage_value numeric(14,2) NOT NULL DEFAULT 0,
  dep_method text NOT NULL CHECK (dep_method IN ('wdv', 'slm')),
  dep_rate_pct numeric(6,2) NOT NULL DEFAULT 0,
  accumulated_dep numeric(14,2) NOT NULL DEFAULT 0,
  reference text DEFAULT '',
  is_business_asset boolean NOT NULL DEFAULT true CHECK (is_business_asset = true),
  created_by text DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.acct_audit_log (
  id text PRIMARY KEY,
  action text NOT NULL,
  entity text NOT NULL,
  entity_id text DEFAULT '',
  summary text NOT NULL,
  actor text NOT NULL,
  before_data jsonb,
  after_data jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 6. RLS Policies (Authenticated team read, Admin-only write)
DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'acct_accounts',
    'acct_journal_vouchers',
    'acct_journal_lines',
    'acct_opening_balances',
    'acct_migration_batches',
    'acct_fixed_assets',
    'acct_audit_log'
  ] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY;', t);
    EXECUTE format('DROP POLICY IF EXISTS acct_team_read_%I ON public.%I;', t, t);
    EXECUTE format(
      'CREATE POLICY acct_team_read_%I ON public.%I FOR SELECT USING (EXISTS (SELECT 1 FROM public.admin_users au WHERE au.user_id = auth.uid()));',
      t, t
    );
    EXECUTE format('DROP POLICY IF EXISTS acct_admin_write_%I ON public.%I;', t, t);
    EXECUTE format(
      'CREATE POLICY acct_admin_write_%I ON public.%I FOR ALL USING (EXISTS (SELECT 1 FROM public.admin_users au WHERE au.user_id = auth.uid() AND lower(au.role) = ''admin'')) WITH CHECK (EXISTS (SELECT 1 FROM public.admin_users au WHERE au.user_id = auth.uid() AND lower(au.role) = ''admin''));',
      t, t
    );
  END LOOP;
END $$;
