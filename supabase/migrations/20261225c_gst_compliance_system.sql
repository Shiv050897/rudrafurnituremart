-- GST, HSN Classification, Purchase ITC, Returns & Audit Compliance System
-- for Rudra Furniture Mart (Uttar Pradesh — Seller State Code: 09).
-- Safe & idempotent: extends existing public.products without duplicating it,
-- creates compliance tables with RLS, protects rfm_gst_v1 in site_settings to Admin only,
-- and prevents modifying posted tax invoices (corrections must use Credit/Debit Notes).

-- 1. Extend existing public.products master (no duplicate product system)
ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS product_type text DEFAULT 'finished_goods'
    CHECK (product_type IN ('raw_material', 'semi_finished', 'finished_goods', 'service')),
  ADD COLUMN IF NOT EXISTS material_type text,
  ADD COLUMN IF NOT EXISTS unit_of_measure text DEFAULT 'NOS',
  ADD COLUMN IF NOT EXISTS purchase_price numeric(12,2) DEFAULT 0 CHECK (purchase_price >= 0),
  ADD COLUMN IF NOT EXISTS manufacturing_cost numeric(12,2) DEFAULT 0 CHECK (manufacturing_cost >= 0),
  ADD COLUMN IF NOT EXISTS hsn_code text,
  ADD COLUMN IF NOT EXISTS gst_rate numeric(5,2) CHECK (gst_rate IS NULL OR (gst_rate >= 0 AND gst_rate <= 40)),
  ADD COLUMN IF NOT EXISTS cgst_rate numeric(5,2) CHECK (cgst_rate IS NULL OR (cgst_rate >= 0 AND cgst_rate <= 20)),
  ADD COLUMN IF NOT EXISTS sgst_rate numeric(5,2) CHECK (sgst_rate IS NULL OR (sgst_rate >= 0 AND sgst_rate <= 20)),
  ADD COLUMN IF NOT EXISTS igst_rate numeric(5,2) CHECK (igst_rate IS NULL OR (igst_rate >= 0 AND igst_rate <= 40)),
  ADD COLUMN IF NOT EXISTS tax_inclusive boolean DEFAULT true,
  ADD COLUMN IF NOT EXISTS gst_applicable_from date,
  ADD COLUMN IF NOT EXISTS gst_applicable_until date,
  ADD COLUMN IF NOT EXISTS gst_exemption_status text DEFAULT 'taxable'
    CHECK (gst_exemption_status IN ('taxable', 'concessional', 'exempt', 'nil_rated', 'non_gst')),
  ADD COLUMN IF NOT EXISTS itc_eligibility text DEFAULT 'pending'
    CHECK (itc_eligibility IN ('eligible', 'pending', 'ineligible', 'blocked')),
  ADD COLUMN IF NOT EXISTS gst_verification_status text DEFAULT 'suggested'
    CHECK (gst_verification_status IN ('suggested', 'pending_review', 'verified')),
  ADD COLUMN IF NOT EXISTS gst_notification_ref text;

-- 2. Admin-only DB guard on site_settings key 'rfm_gst_v1'
CREATE OR REPLACE FUNCTION public.rfm_guard_gst_write()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_role text;
BEGIN
  IF (TG_OP = 'DELETE' AND OLD.key = 'rfm_gst_v1') OR
     (TG_OP IN ('INSERT', 'UPDATE') AND NEW.key = 'rfm_gst_v1') THEN
    SELECT lower(role) INTO v_role FROM public.admin_users WHERE user_id = auth.uid();
    IF coalesce(v_role, '') <> 'admin' THEN
      RAISE EXCEPTION 'Only Admin can modify GST configuration, HSN master, or tax rates.';
    END IF;
  END IF;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_gst_write ON public.site_settings;
CREATE TRIGGER trg_guard_gst_write
  BEFORE INSERT OR UPDATE OR DELETE ON public.site_settings
  FOR EACH ROW
  EXECUTE FUNCTION public.rfm_guard_gst_write();

-- 3. Normalized HSN Master (effective-dated, initial entries marked 'suggested')
CREATE TABLE IF NOT EXISTS public.gst_hsn_master (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_label text NOT NULL,
  category text,
  description text,
  hsn_code text NOT NULL CHECK (hsn_code ~ '^[0-9]{4,8}$'),
  gst_rate numeric(5,2) NOT NULL DEFAULT 0 CHECK (gst_rate >= 0 AND gst_rate <= 40),
  cgst_rate numeric(5,2) NOT NULL DEFAULT 0,
  sgst_rate numeric(5,2) NOT NULL DEFAULT 0,
  igst_rate numeric(5,2) NOT NULL DEFAULT 0,
  tax_inclusive boolean NOT NULL DEFAULT true,
  applicable_from date NOT NULL DEFAULT DATE '2026-04-01',
  applicable_until date,
  exemption_status text NOT NULL DEFAULT 'taxable'
    CHECK (exemption_status IN ('taxable', 'concessional', 'exempt', 'nil_rated', 'non_gst')),
  itc_eligibility text NOT NULL DEFAULT 'pending'
    CHECK (itc_eligibility IN ('eligible', 'pending', 'ineligible', 'blocked')),
  verification_status text NOT NULL DEFAULT 'suggested'
    CHECK (verification_status IN ('suggested', 'pending_review', 'verified')),
  notification_ref text,
  notes text,
  is_active boolean NOT NULL DEFAULT true,
  verified_by uuid,
  verified_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 4. Purchase GST & ITC Register
CREATE TABLE IF NOT EXISTS public.gst_purchases (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  supplier_name text NOT NULL,
  supplier_gstin text,
  supplier_state_code text DEFAULT '09',
  invoice_number text NOT NULL,
  invoice_date date NOT NULL,
  hsn_code text,
  description text,
  category text,
  project_id uuid,
  taxable_value numeric(14,2) NOT NULL DEFAULT 0 CHECK (taxable_value >= 0),
  cgst numeric(14,2) NOT NULL DEFAULT 0 CHECK (cgst >= 0),
  sgst numeric(14,2) NOT NULL DEFAULT 0 CHECK (sgst >= 0),
  igst numeric(14,2) NOT NULL DEFAULT 0 CHECK (igst >= 0),
  total_amount numeric(14,2) NOT NULL DEFAULT 0 CHECK (total_amount >= 0),
  itc_eligibility text NOT NULL DEFAULT 'pending'
    CHECK (itc_eligibility IN ('eligible', 'pending', 'ineligible', 'blocked')),
  statutory_check_confirmed boolean NOT NULL DEFAULT false,
  gstr2b_status text NOT NULL DEFAULT 'pending'
    CHECK (gstr2b_status IN ('pending', 'matched', 'mismatch', 'missing_in_2b')),
  gstr2b_note text,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 5. Posted Sales Tax Invoices (immutable once locked)
CREATE TABLE IF NOT EXISTS public.gst_invoices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_number text UNIQUE NOT NULL,
  invoice_date date NOT NULL,
  order_id uuid,
  project_id uuid,
  transaction_type text NOT NULL,
  supply_class text NOT NULL DEFAULT 'goods',
  customer_name text NOT NULL,
  customer_gstin text,
  seller_state_code text NOT NULL DEFAULT '09',
  place_of_supply_code text NOT NULL DEFAULT '09',
  is_inter_state boolean NOT NULL DEFAULT false,
  lines jsonb NOT NULL DEFAULT '[]'::jsonb,
  taxable_total numeric(14,2) NOT NULL DEFAULT 0,
  cgst_total numeric(14,2) NOT NULL DEFAULT 0,
  sgst_total numeric(14,2) NOT NULL DEFAULT 0,
  igst_total numeric(14,2) NOT NULL DEFAULT 0,
  gst_total numeric(14,2) NOT NULL DEFAULT 0,
  grand_total numeric(14,2) NOT NULL DEFAULT 0,
  needs_accountant_review boolean NOT NULL DEFAULT false,
  review_reasons jsonb NOT NULL DEFAULT '[]'::jsonb,
  is_locked boolean NOT NULL DEFAULT true,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE OR REPLACE FUNCTION public.rfm_block_posted_invoice_edit()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'DELETE' AND OLD.is_locked THEN
    RAISE EXCEPTION 'Posted tax invoice cannot be deleted. Issue a Credit Note instead.';
  END IF;
  IF TG_OP = 'UPDATE' AND OLD.is_locked THEN
    RAISE EXCEPTION 'Posted tax invoice is immutable. Issue a Credit Note or Debit Note for corrections.';
  END IF;
  RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS trg_immutable_gst_invoice ON public.gst_invoices;
CREATE TRIGGER trg_immutable_gst_invoice
  BEFORE UPDATE OR DELETE ON public.gst_invoices
  FOR EACH ROW
  EXECUTE FUNCTION public.rfm_block_posted_invoice_edit();

-- 6. Credit & Debit Notes Register
CREATE TABLE IF NOT EXISTS public.gst_credit_debit_notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  note_number text UNIQUE NOT NULL,
  note_type text NOT NULL CHECK (note_type IN ('credit', 'debit')),
  note_date date NOT NULL,
  original_invoice_id uuid REFERENCES public.gst_invoices(id),
  original_invoice_number text NOT NULL,
  reason text NOT NULL,
  taxable_value numeric(14,2) NOT NULL DEFAULT 0 CHECK (taxable_value >= 0),
  cgst numeric(14,2) NOT NULL DEFAULT 0 CHECK (cgst >= 0),
  sgst numeric(14,2) NOT NULL DEFAULT 0 CHECK (sgst >= 0),
  igst numeric(14,2) NOT NULL DEFAULT 0 CHECK (igst >= 0),
  total_amount numeric(14,2) NOT NULL DEFAULT 0 CHECK (total_amount >= 0),
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 7. Immutable GST Audit Log
CREATE TABLE IF NOT EXISTS public.gst_audit_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id uuid,
  actor_email text,
  action text NOT NULL,
  entity text NOT NULL,
  entity_id text,
  summary text NOT NULL,
  before_data jsonb,
  after_data jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 8. Row-Level Security (Team read; Admin write only)
ALTER TABLE public.gst_hsn_master ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.gst_purchases ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.gst_invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.gst_credit_debit_notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.gst_audit_log ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['gst_hsn_master', 'gst_purchases', 'gst_invoices', 'gst_credit_debit_notes', 'gst_audit_log'] LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', t || '_team_read', t);
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR SELECT TO authenticated USING (EXISTS (SELECT 1 FROM public.admin_users au WHERE au.user_id = auth.uid() AND lower(au.role) IN (''admin'', ''staff'', ''senior_carpenter'')))',
      t || '_team_read', t
    );
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', t || '_admin_write', t);
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR ALL TO authenticated USING (EXISTS (SELECT 1 FROM public.admin_users au WHERE au.user_id = auth.uid() AND lower(au.role) = ''admin'')) WITH CHECK (EXISTS (SELECT 1 FROM public.admin_users au WHERE au.user_id = auth.uid() AND lower(au.role) = ''admin''))',
      t || '_admin_write', t
    );
  END LOOP;
END $$;

-- 9. Seed initial 17 HSN classifications as 'suggested' (idempotent)
INSERT INTO public.gst_hsn_master (product_label, category, hsn_code, gst_rate, cgst_rate, sgst_rate, igst_rate, exemption_status, itc_eligibility, verification_status, notification_ref)
SELECT v.product_label, v.category, v.hsn_code, v.gst_rate, v.gst_rate/2, v.gst_rate/2, v.gst_rate, v.exemption_status, v.itc_eligibility, 'suggested', 'Initial suggested master — verify CBIC notification before activation'
FROM (VALUES
  ('Raw timber / wood in the rough', 'Timber & Wood', '4403', 18.00, 'taxable', 'eligible'),
  ('Sawn timber / wooden planks', 'Timber & Wood', '4407', 18.00, 'taxable', 'eligible'),
  ('Veneer sheets (general category)', 'Veneer & Boards', '4408', 18.00, 'taxable', 'eligible'),
  ('Plywood / block board', 'Plywood & Boards', '4412', 18.00, 'taxable', 'eligible'),
  ('MDF / fibreboard', 'Plywood & Boards', '4411', 18.00, 'taxable', 'eligible'),
  ('Particle board / OSB', 'Plywood & Boards', '4410', 18.00, 'taxable', 'eligible'),
  ('Shaped / moulded wood', 'Timber & Wood', '4409', 18.00, 'taxable', 'eligible'),
  ('Wooden doors and frames', 'Doors & Joinery', '4418', 18.00, 'taxable', 'eligible'),
  ('Wooden chairs and seats', 'Seats & Chairs', '9401', 18.00, 'taxable', 'eligible'),
  ('Wooden beds, tables and wardrobes', 'Wooden Furniture', '9403', 18.00, 'taxable', 'eligible'),
  ('Other ordinary wooden furniture', 'Wooden Furniture', '9403', 18.00, 'taxable', 'eligible'),
  ('Sawdust, wood chips and specified wood waste', 'Wood Waste', '4401', 5.00, 'concessional', 'eligible'),
  ('Wooden packing boxes, crates and pallets', 'Packaging Wood', '4415', 5.00, 'concessional', 'eligible'),
  ('Wooden kitchenware and tableware', 'Kitchenware', '4419', 5.00, 'concessional', 'eligible'),
  ('Specified wooden decorative articles', 'Decorative Wood', '4420', 5.00, 'concessional', 'eligible'),
  ('Firewood / fuelwood', 'Exempt Wood', '4401', 0.00, 'exempt', 'ineligible'),
  ('Wood charcoal', 'Exempt Wood', '4402', 0.00, 'exempt', 'ineligible')
) AS v(product_label, category, hsn_code, gst_rate, exemption_status, itc_eligibility)
WHERE NOT EXISTS (
  SELECT 1 FROM public.gst_hsn_master m
  WHERE m.hsn_code = v.hsn_code AND m.product_label = v.product_label
);
