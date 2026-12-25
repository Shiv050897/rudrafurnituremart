// Rudra Furniture Mart — Sole Proprietorship Double-Entry Accounting & Migration Engine
// Pure ESM, zero dependencies. Works in Browser (Admin/MD/Works) and Node.js unit tests.
// Enforces: Double-entry (Dr = Cr), Accrual basis, Sole Proprietorship rules (never Pvt Ltd / LLP / Partnership),
// Opening Balance Sheet strict balance lock, Capital vs Loans vs Revenue separation, Personal asset exclusion,
// Immutable posted vouchers (corrections via reversal), 10-step verified migration, and FY separation.

export const ACCT_STORE_KEY = 'rfm_accounting_v1';

export const r2 = (v) => Math.round((Number(v) || 0) * 100) / 100;
const pos = (v) => Math.max(0, r2(v));
const cleanStr = (v, max = 220) => String(v ?? '').trim().slice(0, max);
const escHtml = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[c]));
export const todayIST = () => new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);
const cleanDate = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v || '').trim()) ? String(v).trim() : '');
const genId = (prefix) => `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;

export function fmtInr(v, showPaise = false) {
  const n = Number(v) || 0;
  const abs = Math.abs(n);
  const str = showPaise
    ? abs.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
    : Math.round(abs).toLocaleString('en-IN');
  return `${n < 0 ? '-' : ''}₹${str}`;
}

// ---------- Indian Financial Year Helpers (Apr 1 – Mar 31) ----------
export function fyFromDate(dateStr = todayIST()) {
  const d = cleanDate(dateStr) || todayIST();
  const y = Number(d.slice(0, 4));
  const m = Number(d.slice(5, 7));
  const startYear = m >= 4 ? y : y - 1;
  return `FY${startYear}-${String(startYear + 1).slice(2)}`;
}

export function fyDateRange(fyKey = '') {
  const m = /^FY(\d{4})-(\d{2})$/.exec(String(fyKey || ''));
  const startYear = m ? Number(m[1]) : Number(fyFromDate().slice(2, 6));
  return {
    fy: `FY${startYear}-${String(startYear + 1).slice(2)}`,
    from: `${startYear}-04-01`,
    to: `${startYear + 1}-03-31`,
  };
}

export function listFinancialYears(centerDate = todayIST()) {
  const curStart = Number(fyFromDate(centerDate).slice(2, 6));
  const out = [];
  for (let y = curStart - 3; y <= curStart + 1; y += 1) {
    out.push(`FY${y}-${String(y + 1).slice(2)}`);
  }
  return out;
}

// ---------- Verified Business Structure (Sole Proprietorship) ----------
export const DEFAULT_BUSINESS_PROFILE = {
  business_name: 'Rudra Furniture Mart',
  legal_constitution: 'Sole Proprietorship', // Strictly NOT Pvt Ltd, LLP or Partnership
  country: 'India',
  state: 'Uttar Pradesh',
  state_code: '09',
  business_activity: 'Furniture manufacturing, furniture retail, carpentry, timber and wood product trading, custom furniture and interior projects.',
  existing_accounting_method: 'Manual registers and existing business records',
  existing_software: 'Rudra Furniture Mart website with Admin Dashboard, Rudra Works and Rudra Manager',
  accounting_approach: 'Double-entry bookkeeping with accrual-based financial reporting',
  opening_entry_policy: 'Opening capital and fixed assets entered manually by the proprietor or authorized accountant',
  proprietor_name: '',
  accountant_name: '',
  accountant_membership_no: '',
  opening_date: fyDateRange(fyFromDate()).from,
  active_fy: fyFromDate(),
  pan_masked: '',
  udyam_no: '',
  tax_config: {
    assessment_year: `AY${Number(fyFromDate().slice(2, 6)) + 1}-${String(Number(fyFromDate().slice(2, 6)) + 2).slice(2)}`,
    regime: 'new', // 'new' | 'old' | 'review_pending'
    presumptive_44ad_applicable: false, // Never assume applicable
    tax_audit_44ab_applicable: false,
    gst_audit_reconcile_required: false,
    tds_applicable: false,
    tcs_applicable: false,
    advance_tax_applicable: false,
    notes: 'Confirm applicable tax regime, deductions, depreciation, TDS/TCS, and audit thresholds with your CA before filing.',
  },
};

export const DISALLOWED_CONSTITUTIONS = ['private limited', 'pvt ltd', 'llp', 'partnership', 'public limited'];

// ---------- Sole Proprietorship Chart of Accounts ----------
export const CHART_OF_ACCOUNTS = [
  // Current Assets
  { code: '1100', name: 'Cash in Hand', group: 'asset', sub_group: 'current_asset', normal: 'dr', obs_bucket: 'assets', cash_flow: 'cash', is_core: true },
  { code: '1110', name: 'Bank Balances', group: 'asset', sub_group: 'current_asset', normal: 'dr', obs_bucket: 'assets', cash_flow: 'cash', is_core: true },
  { code: '1200', name: 'Customer Receivables (Debtors)', group: 'asset', sub_group: 'current_asset', normal: 'dr', obs_bucket: 'assets', cash_flow: 'operating', is_core: true },
  { code: '1300', name: 'Inventory — Raw Material & Timber', group: 'asset', sub_group: 'current_asset', normal: 'dr', obs_bucket: 'assets', cash_flow: 'operating', is_core: true },
  { code: '1310', name: 'Work in Progress (WIP)', group: 'asset', sub_group: 'current_asset', normal: 'dr', obs_bucket: 'assets', cash_flow: 'operating', is_core: true },
  { code: '1320', name: 'Finished Goods Inventory', group: 'asset', sub_group: 'current_asset', normal: 'dr', obs_bucket: 'assets', cash_flow: 'operating', is_core: true },
  { code: '1400', name: 'Input GST Credit (ITC Receivable)', group: 'asset', sub_group: 'current_asset', normal: 'dr', obs_bucket: 'assets', cash_flow: 'operating', is_core: true },
  { code: '1410', name: 'TDS / Advance Tax Receivable', group: 'asset', sub_group: 'current_asset', normal: 'dr', obs_bucket: 'assets', cash_flow: 'operating', is_core: true },
  { code: '1490', name: 'Other Current Business Assets', group: 'asset', sub_group: 'current_asset', normal: 'dr', obs_bucket: 'assets', cash_flow: 'operating', is_core: true },

  // Fixed / Non-Current Business Assets (Personal assets strictly excluded!)
  { code: '1500', name: 'Land (Business)', group: 'asset', sub_group: 'fixed_asset', normal: 'dr', obs_bucket: 'assets', cash_flow: 'investing', is_core: true },
  { code: '1510', name: 'Building (Business)', group: 'asset', sub_group: 'fixed_asset', normal: 'dr', obs_bucket: 'assets', cash_flow: 'investing', is_core: true },
  { code: '1520', name: 'Workshop Premises', group: 'asset', sub_group: 'fixed_asset', normal: 'dr', obs_bucket: 'assets', cash_flow: 'investing', is_core: true },
  { code: '1530', name: 'Machinery', group: 'asset', sub_group: 'fixed_asset', normal: 'dr', obs_bucket: 'assets', cash_flow: 'investing', is_core: true },
  { code: '1540', name: 'Tools & Equipment', group: 'asset', sub_group: 'fixed_asset', normal: 'dr', obs_bucket: 'assets', cash_flow: 'investing', is_core: true },
  { code: '1550', name: 'Vehicles (Business)', group: 'asset', sub_group: 'fixed_asset', normal: 'dr', obs_bucket: 'assets', cash_flow: 'investing', is_core: true },
  { code: '1560', name: 'Furniture & Fixtures (Showroom/Office)', group: 'asset', sub_group: 'fixed_asset', normal: 'dr', obs_bucket: 'assets', cash_flow: 'investing', is_core: true },
  { code: '1590', name: 'Other Business Assets', group: 'asset', sub_group: 'fixed_asset', normal: 'dr', obs_bucket: 'assets', cash_flow: 'investing', is_core: true },
  { code: '1599', name: 'Accumulated Depreciation', group: 'asset', sub_group: 'fixed_asset', normal: 'cr', obs_bucket: 'assets', cash_flow: 'non_cash', is_core: true },

  // Liabilities (Strictly separate from Proprietor Capital!)
  { code: '2100', name: 'Supplier Outstanding (Creditors)', group: 'liability', sub_group: 'current_liability', normal: 'cr', obs_bucket: 'liabilities', cash_flow: 'operating', is_core: true },
  { code: '2110', name: 'Labour & Wages Outstanding', group: 'liability', sub_group: 'current_liability', normal: 'cr', obs_bucket: 'liabilities', cash_flow: 'operating', is_core: true },
  { code: '2120', name: 'Customer Advances', group: 'liability', sub_group: 'current_liability', normal: 'cr', obs_bucket: 'liabilities', cash_flow: 'operating', is_core: true },
  { code: '2130', name: 'Statutory Liabilities (GST / TDS / TCS Payable)', group: 'liability', sub_group: 'current_liability', normal: 'cr', obs_bucket: 'liabilities', cash_flow: 'operating', is_core: true },
  { code: '2190', name: 'Other Business Payables', group: 'liability', sub_group: 'current_liability', normal: 'cr', obs_bucket: 'liabilities', cash_flow: 'operating', is_core: true },
  { code: '2300', name: 'Business Loans (Secured / Bank)', group: 'liability', sub_group: 'loan', normal: 'cr', obs_bucket: 'liabilities', cash_flow: 'financing', is_core: true },
  { code: '2310', name: 'Other Business Borrowings (Unsecured)', group: 'liability', sub_group: 'loan', normal: 'cr', obs_bucket: 'liabilities', cash_flow: 'financing', is_core: true },

  // Sole Proprietorship Capital Accounts (6 Mandatory Accounts)
  { code: '3100', name: 'Proprietor Capital Account', group: 'capital', sub_group: 'capital', normal: 'cr', obs_bucket: 'capital', cash_flow: 'financing', is_core: true, rule: 'Opening & net retained proprietor equity. Capital is NOT revenue.' },
  { code: '3110', name: 'Additional Capital Introduced', group: 'capital', sub_group: 'capital', normal: 'cr', obs_bucket: 'capital', cash_flow: 'financing', is_core: true, rule: 'Money introduced or business expenses paid personally by proprietor. NOT revenue.' },
  { code: '3120', name: 'Interest on Capital (If Applicable)', group: 'capital', sub_group: 'capital', normal: 'cr', obs_bucket: 'capital', cash_flow: 'financing', is_core: true, rule: 'Only when legally supported & authorized by accountant.' },
  { code: '3190', name: 'Opening Capital Adjustment Account', group: 'capital', sub_group: 'capital_adj', normal: 'cr', obs_bucket: 'capital', cash_flow: 'non_cash', is_core: true, restricted: true, rule: 'Restricted to authorized accountant review — never auto-plug unexplained differences.' },
  { code: '3200', name: 'Proprietor Drawings', group: 'capital', sub_group: 'drawings', normal: 'dr', obs_bucket: 'capital', cash_flow: 'financing', is_core: true, rule: 'Money withdrawn by proprietor. NOT an operating expense.' },
  { code: '3210', name: 'Personal Expenses Paid Through Business', group: 'capital', sub_group: 'drawings', normal: 'dr', obs_bucket: 'capital', cash_flow: 'financing', is_core: true, rule: 'Personal expenses paid from business funds MUST be recorded as drawings.' },

  // Revenue (Trading / Operating — EXCLUDING GST & Capital!)
  { code: '4100', name: 'Furniture Sales (Ready-made & Manufactured)', group: 'income', sub_group: 'trading_income', normal: 'cr', cash_flow: 'operating', is_core: true },
  { code: '4110', name: 'Custom Furniture & Interior Project Revenue', group: 'income', sub_group: 'trading_income', normal: 'cr', cash_flow: 'operating', is_core: true },
  { code: '4120', name: 'Timber & Wood Product Trading Sales', group: 'income', sub_group: 'trading_income', normal: 'cr', cash_flow: 'operating', is_core: true },
  { code: '4130', name: 'Repair, Polishing & Installation Income', group: 'income', sub_group: 'trading_income', normal: 'cr', cash_flow: 'operating', is_core: true },
  { code: '4200', name: 'Other Business Income (Scrap / Misc)', group: 'income', sub_group: 'indirect_income', normal: 'cr', cash_flow: 'operating', is_core: true },

  // Direct Costs (Trading Account / COGS)
  { code: '5100', name: 'Timber, Plywood & Raw Material Purchases', group: 'expense', sub_group: 'direct_cost', normal: 'dr', cash_flow: 'operating', is_core: true },
  { code: '5110', name: 'Hardware, Laminates, Adhesives & Upholstery', group: 'expense', sub_group: 'direct_cost', normal: 'dr', cash_flow: 'operating', is_core: true },
  { code: '5120', name: 'Direct Carpentry Labour & Workshop Wages', group: 'expense', sub_group: 'direct_cost', normal: 'dr', cash_flow: 'operating', is_core: true },
  { code: '5130', name: 'Direct Freight, Loading & Unloading', group: 'expense', sub_group: 'direct_cost', normal: 'dr', cash_flow: 'operating', is_core: true },

  // Indirect / Operating Expenses (Profit & Loss Account)
  { code: '5200', name: 'Rent, Workshop & Showroom Expenses', group: 'expense', sub_group: 'operating_expense', normal: 'dr', cash_flow: 'operating', is_core: true },
  { code: '5210', name: 'Electricity, Diesel, Fuel & Vehicle Running', group: 'expense', sub_group: 'operating_expense', normal: 'dr', cash_flow: 'operating', is_core: true },
  { code: '5220', name: 'Machine Repair, Tools & Maintenance', group: 'expense', sub_group: 'operating_expense', normal: 'dr', cash_flow: 'operating', is_core: true },
  { code: '5230', name: 'Food, Refreshments & Staff Welfare', group: 'expense', sub_group: 'operating_expense', normal: 'dr', cash_flow: 'operating', is_core: true },
  { code: '5240', name: 'Advertising, Marketing & Phone/Internet', group: 'expense', sub_group: 'operating_expense', normal: 'dr', cash_flow: 'operating', is_core: true },
  { code: '5250', name: 'Bank Charges & Business Loan Interest', group: 'expense', sub_group: 'finance_cost', normal: 'dr', cash_flow: 'operating', is_core: true },
  { code: '5260', name: 'Depreciation Expense', group: 'expense', sub_group: 'non_cash_expense', normal: 'dr', cash_flow: 'non_cash', is_core: true },
  { code: '5290', name: 'Other Eligible Business Expenses', group: 'expense', sub_group: 'operating_expense', normal: 'dr', cash_flow: 'operating', is_core: true },
];

export const ACCOUNT_MAP = Object.fromEntries(CHART_OF_ACCOUNTS.map((a) => [a.code, a]));

export const REGISTER_INTEGRATION_MAP = [
  { register: 'Daily cash register', module: 'Cash Book', source: 'shop_cashbook', status: 'live', accounts: '1100 / 1110' },
  { register: 'Sales register', module: 'Sales Ledger', source: 'orders + bill_requests + rfm_gst_v1.invoices', status: 'live', accounts: '1200 / 4100–4130 / 2130' },
  { register: 'Purchase register', module: 'Purchase Ledger', source: 'rfm_gst_v1.purchases', status: 'live', accounts: '5100–5110 / 2100 / 1400' },
  { register: 'Expense register', module: 'Expense Ledger', source: 'shop_cashbook (direction = out)', status: 'live', accounts: '5200–5290' },
  { register: 'Customer outstanding register', module: 'Accounts Receivable', source: 'orders - verified payments + shop_dues(they_owe)', status: 'live', accounts: '1200' },
  { register: 'Supplier outstanding register', module: 'Accounts Payable', source: 'shop_dues(we_owe)', status: 'live', accounts: '2100' },
  { register: 'Labour register', module: 'Payroll / Wage Payable', source: 'shop_attendance + shop_worker_payments', status: 'live', accounts: '5120 / 2110' },
  { register: 'Inventory register', module: 'Inventory Accounting', source: 'products + rfm_gst_v1.product_meta', status: 'live', accounts: '1300 / 1310 / 1320' },
  { register: 'Project records', module: 'Project Costing', source: 'projects + rfm_gst_v1.invoices', status: 'live', accounts: '4110 / 1310' },
  { register: 'Bank statement', module: 'Bank Reconciliation', source: 'Migration upload (CSV/Excel/PDF ref)', status: 'upload', accounts: '1110' },
  { register: 'Loan records', module: 'Loan Accounting', source: 'Accounting Loan Register (separate from capital)', status: 'manual', accounts: '2300 / 2310 / 5250' },
];

export const MIGRATION_SOURCE_TYPES = [
  { key: 'cash_register', label: 'Daily Cash Register', default_account: '1100' },
  { key: 'sales_register', label: 'Sales Register', default_account: '4100' },
  { key: 'purchase_register', label: 'Purchase Register', default_account: '5100' },
  { key: 'expense_register', label: 'Expense Register', default_account: '5290' },
  { key: 'customer_outstanding', label: 'Customer Outstanding Records', default_account: '1200' },
  { key: 'supplier_outstanding', label: 'Supplier Outstanding Records', default_account: '2100' },
  { key: 'inventory_register', label: 'Inventory Records', default_account: '1300' },
  { key: 'wage_register', label: 'Wage / Labour Register', default_account: '5120' },
  { key: 'bank_statement', label: 'Bank Statement', default_account: '1110' },
  { key: 'loan_statement', label: 'Loan Statement', default_account: '2300' },
  { key: 'excel_import', label: 'General Excel Workbook', default_account: '5290' },
  { key: 'csv_import', label: 'General CSV Register', default_account: '5290' },
  { key: 'pdf_statement', label: 'PDF Statement (Reference Tracked)', default_account: '1110' },
];

export const VOUCHER_TYPES = [
  { key: 'capital_introduced', label: 'Capital Introduced (Proprietor → Business)' },
  { key: 'drawings', label: 'Proprietor Drawings (Business → Proprietor)' },
  { key: 'personal_expense_business', label: 'Personal Expense Paid Through Business (Drawings)' },
  { key: 'proprietor_paid_expense', label: 'Business Expense Paid Personally by Proprietor' },
  { key: 'loan_received', label: 'Business Loan Received (Separate from Capital)' },
  { key: 'loan_repayment', label: 'Business Loan Repayment (Principal / Interest)' },
  { key: 'interest_on_capital', label: 'Interest on Capital (Accountant Supported)' },
  { key: 'depreciation', label: 'Fixed Asset Depreciation' },
  { key: 'sales_invoice', label: 'Sales / Revenue Accrual' },
  { key: 'purchase_invoice', label: 'Purchase / Direct Cost Accrual' },
  { key: 'receipt', label: 'Customer Receipt' },
  { key: 'payment', label: 'Supplier / Expense Payment' },
  { key: 'opening_balance', label: 'Opening Balance Sheet Entry' },
  { key: 'migration_import', label: 'Approved Migration Import' },
  { key: 'reversal', label: 'Reversal / Correction Voucher' },
  { key: 'journal', label: 'General Double-Entry Journal' },
];

// ---------- Default Opening Balance Sheet Template ----------
export function buildDefaultOpeningBalance() {
  return {
    as_of_date: fyDateRange(fyFromDate()).from,
    fy: fyFromDate(),
    finalized: false,
    finalized_at: '',
    finalized_by: '',
    accountant_notes: '',
    assets: {
      cash_in_hand: 0,
      bank_balances: 0,
      customer_receivables: 0,
      inventory_raw_material: 0,
      work_in_progress: 0,
      finished_goods: 0,
      land: 0,
      building: 0,
      workshop: 0,
      machinery: 0,
      equipment: 0,
      vehicles: 0,
      furniture_and_fixtures: 0,
      other_business_assets: 0,
    },
    liabilities: {
      supplier_outstanding: 0,
      labour_outstanding: 0,
      business_loans: 0,
      other_borrowings: 0,
      customer_advances: 0,
      statutory_liabilities: 0,
      other_business_payables: 0,
    },
    capital: {
      proprietor_opening_capital: 0,
      additional_capital: 0,
      verified_adjustments: 0,
    },
  };
}

export const OBS_LABELS = {
  assets: [
    ['cash_in_hand', 'Cash in hand', '1100'],
    ['bank_balances', 'Bank balances', '1110'],
    ['customer_receivables', 'Customer receivables', '1200'],
    ['inventory_raw_material', 'Inventory (raw materials / timber)', '1300'],
    ['work_in_progress', 'Work in progress (WIP)', '1310'],
    ['finished_goods', 'Finished goods', '1320'],
    ['land', 'Land (business only)', '1500'],
    ['building', 'Building (business only)', '1510'],
    ['workshop', 'Workshop premises', '1520'],
    ['machinery', 'Machinery', '1530'],
    ['equipment', 'Equipment & tools', '1540'],
    ['vehicles', 'Vehicles (business only)', '1550'],
    ['furniture_and_fixtures', 'Furniture and fixtures', '1560'],
    ['other_business_assets', 'Other business assets', '1590'],
  ],
  liabilities: [
    ['supplier_outstanding', 'Supplier outstanding', '2100'],
    ['labour_outstanding', 'Labour outstanding', '2110'],
    ['business_loans', 'Business loans (bank/secured)', '2300'],
    ['other_borrowings', 'Other borrowings (unsecured)', '2310'],
    ['customer_advances', 'Customer advances', '2120'],
    ['statutory_liabilities', 'Statutory liabilities (GST/TDS)', '2130'],
    ['other_business_payables', 'Other business payables', '2190'],
  ],
  capital: [
    ['proprietor_opening_capital', "Proprietor's opening capital", '3100'],
    ['additional_capital', 'Additional capital', '3110'],
    ['verified_adjustments', 'Other verified adjustments (Accountant only)', '3190'],
  ],
};

// Strictly validate Opening Balance Sheet — NEVER auto-plug difference into Proprietor Capital!
export function validateOpeningBalanceSheet(obsRaw) {
  const obs = obsRaw || buildDefaultOpeningBalance();
  const sumObj = (obj) => r2(Object.values(obj || {}).reduce((s, v) => s + (Number(v) || 0), 0));
  const totalAssets = sumObj(obs.assets);
  const totalLiabilities = sumObj(obs.liabilities);
  const totalCapital = sumObj(obs.capital);
  const totalLiabAndCap = r2(totalLiabilities + totalCapital);
  const difference = r2(totalAssets - totalLiabAndCap);
  const isBalanced = Math.abs(difference) < 0.01;
  const hasAnyValue = totalAssets > 0 || totalLiabilities > 0 || totalCapital !== 0;

  return {
    total_assets: totalAssets,
    total_liabilities: totalLiabilities,
    total_capital: totalCapital,
    total_liab_and_cap: totalLiabAndCap,
    difference,
    is_balanced: isBalanced,
    can_finalize: isBalanced && hasAnyValue,
    message: !hasAnyValue
      ? 'Enter verified opening assets, liabilities, and proprietor capital manually.'
      : isBalanced
        ? 'Balanced (Assets = Liabilities + Capital). Ready for accountant finalization.'
        : `Out of balance by ${fmtInr(Math.abs(difference), true)} (${difference > 0 ? 'Assets exceed Liabilities + Capital' : 'Liabilities + Capital exceed Assets'}). Investigate before finalizing — never auto-adjust Proprietor Capital.`,
  };
}

export function buildOpeningVoucherFromSheet(obs, actor = 'accountant') {
  const check = validateOpeningBalanceSheet(obs);
  if (!check.can_finalize) return { ok: false, error: check.message, check };

  const lines = [];
  for (const [k, label, code] of OBS_LABELS.assets) {
    const val = pos(obs.assets?.[k]);
    if (val > 0) lines.push({ account_code: code, account_name: label, dr: val, cr: 0, note: 'Opening balance' });
  }
  for (const [k, label, code] of OBS_LABELS.liabilities) {
    const val = pos(obs.liabilities?.[k]);
    if (val > 0) lines.push({ account_code: code, account_name: label, dr: 0, cr: val, note: 'Opening balance' });
  }
  for (const [k, label, code] of OBS_LABELS.capital) {
    const val = r2(obs.capital?.[k]);
    if (val > 0) lines.push({ account_code: code, account_name: label, dr: 0, cr: val, note: 'Opening balance' });
    else if (val < 0) lines.push({ account_code: code, account_name: label, dr: Math.abs(val), cr: 0, note: 'Opening balance (debit adj.)' });
  }

  return createJournalVoucher({
    voucher_type: 'opening_balance',
    voucher_date: obs.as_of_date || fyDateRange(obs.fy).from,
    narration: `Formal Opening Balance Sheet for ${obs.fy} — verified by ${actor}`,
    source_type: 'opening_balance_sheet',
    source_ref: `OBS-${obs.fy}`,
    lines,
    created_by: actor,
    posted: true,
  });
}

// ---------- Store Normalizer ----------
export function normalizeAccountingStore(raw) {
  const s = raw && typeof raw === 'object' ? raw : {};
  const prof = {
    ...DEFAULT_BUSINESS_PROFILE,
    ...(s.profile && typeof s.profile === 'object' ? s.profile : {}),
    tax_config: {
      ...DEFAULT_BUSINESS_PROFILE.tax_config,
      ...(s.profile?.tax_config && typeof s.profile.tax_config === 'object' ? s.profile.tax_config : {}),
    },
  };
  // Hard safeguard: never allow legal constitution to be changed to Pvt Ltd / LLP / Partnership silently
  if (DISALLOWED_CONSTITUTIONS.some((d) => String(prof.legal_constitution || '').toLowerCase().includes(d))) {
    prof.legal_constitution = 'Sole Proprietorship';
  }
  if (!prof.active_fy) prof.active_fy = fyFromDate();

  const obs = {
    ...buildDefaultOpeningBalance(),
    ...(s.opening_balance && typeof s.opening_balance === 'object' ? s.opening_balance : {}),
    assets: { ...buildDefaultOpeningBalance().assets, ...(s.opening_balance?.assets || {}) },
    liabilities: { ...buildDefaultOpeningBalance().liabilities, ...(s.opening_balance?.liabilities || {}) },
    capital: { ...buildDefaultOpeningBalance().capital, ...(s.opening_balance?.capital || {}) },
  };

  return {
    version: 1,
    updated_at: String(s.updated_at || ''),
    updated_by: String(s.updated_by || ''),
    profile: prof,
    custom_accounts: Array.isArray(s.custom_accounts) ? s.custom_accounts : [],
    opening_balance: obs,
    vouchers: Array.isArray(s.vouchers) ? s.vouchers : [],
    fixed_assets: Array.isArray(s.fixed_assets) ? s.fixed_assets : [],
    loans: Array.isArray(s.loans) ? s.loans : [],
    bank_entries: Array.isArray(s.bank_entries) ? s.bank_entries : [],
    migration_batches: Array.isArray(s.migration_batches) ? s.migration_batches : [],
    tax_payments: Array.isArray(s.tax_payments) ? s.tax_payments : [],
    audit_log: Array.isArray(s.audit_log) ? s.audit_log.slice(0, 600) : [],
  };
}

export function getAllAccounts(store) {
  const custom = Array.isArray(store?.custom_accounts) ? store.custom_accounts : [];
  const map = new Map(CHART_OF_ACCOUNTS.map((a) => [a.code, a]));
  for (const c of custom) {
    if (c?.code && !map.has(c.code)) map.set(c.code, c);
  }
  return [...map.values()].sort((a, b) => String(a.code).localeCompare(String(b.code)));
}

export function pushAudit(store, entry) {
  if (!Array.isArray(store.audit_log)) store.audit_log = [];
  store.audit_log.unshift({
    id: genId('aud'),
    at: new Date().toISOString(),
    action: cleanStr(entry.action, 60),
    entity: cleanStr(entry.entity, 60),
    entity_id: cleanStr(entry.entity_id, 80),
    summary: cleanStr(entry.summary, 300),
    actor: cleanStr(entry.actor || 'admin', 120),
    before: entry.before ?? null,
    after: entry.after ?? null,
  });
  store.audit_log = store.audit_log.slice(0, 600);
}

// ---------- Double-Entry Journal Voucher Engine ----------
export function createJournalVoucher({
  voucher_type = 'journal',
  voucher_date = todayIST(),
  voucher_no = '',
  narration = '',
  lines = [],
  source_type = 'manual',
  source_ref = '',
  file_ref = '',
  row_ref = '',
  project_id = '',
  party_name = '',
  created_by = 'admin',
  posted = true,
  reverses_voucher_id = '',
} = {}) {
  const vDate = cleanDate(voucher_date);
  if (!vDate) return { ok: false, error: 'Valid voucher date (YYYY-MM-DD) is required.' };
  const cleanLines = (Array.isArray(lines) ? lines : [])
    .map((l) => {
      const code = cleanStr(l.account_code, 16);
      const acct = ACCOUNT_MAP[code];
      return {
        account_code: code,
        account_name: cleanStr(l.account_name || acct?.name || code, 140),
        dr: pos(l.dr),
        cr: pos(l.cr),
        note: cleanStr(l.note || '', 160),
      };
    })
    .filter((l) => l.account_code && (l.dr > 0 || l.cr > 0));

  if (cleanLines.length < 2) {
    return { ok: false, error: 'Double-entry voucher requires at least 2 ledger lines (Debit and Credit).' };
  }
  const totalDr = r2(cleanLines.reduce((s, l) => s + l.dr, 0));
  const totalCr = r2(cleanLines.reduce((s, l) => s + l.cr, 0));
  if (Math.abs(totalDr - totalCr) >= 0.01) {
    return { ok: false, error: `Double-entry imbalance: Debit ${fmtInr(totalDr, true)} ≠ Credit ${fmtInr(totalCr, true)}. Difference: ${fmtInr(Math.abs(totalDr - totalCr), true)}.` };
  }

  // Enforce strict rule: Capital/Drawings cannot be disguised as Revenue/Operating Expense
  if (voucher_type === 'capital_introduced' && cleanLines.some((l) => /^4/.test(l.account_code))) {
    return { ok: false, error: 'Capital introduced MUST be credited to Capital (3100/3110), never to Revenue (4xxx).' };
  }
  if ((voucher_type === 'drawings' || voucher_type === 'personal_expense_business') && cleanLines.some((l) => /^5/.test(l.account_code))) {
    return { ok: false, error: 'Proprietor drawings / personal expenses MUST be debited to Drawings (3200/3210), never to Operating Expenses (5xxx).' };
  }
  if (voucher_type === 'loan_received' && cleanLines.some((l) => l.cr > 0 && /^31/.test(l.account_code))) {
    return { ok: false, error: 'Business loans MUST be credited to Loan Liabilities (2300/2310), never to Proprietor Capital (31xx).' };
  }

  const id = genId('vch');
  return {
    ok: true,
    voucher: {
      id,
      voucher_no: cleanStr(voucher_no || `RFM-V-${vDate.replace(/-/g, '').slice(2)}-${id.slice(-4).toUpperCase()}`, 40),
      voucher_type: cleanStr(voucher_type, 40),
      voucher_date: vDate,
      fy: fyFromDate(vDate),
      narration: cleanStr(narration, 320),
      lines: cleanLines,
      total_dr: totalDr,
      total_cr: totalCr,
      source_type: cleanStr(source_type, 40),
      source_ref: cleanStr(source_ref, 120),
      file_ref: cleanStr(file_ref, 160),
      row_ref: cleanStr(row_ref, 40),
      project_id: cleanStr(project_id, 80),
      party_name: cleanStr(party_name, 140),
      status: posted ? 'posted' : 'draft',
      is_locked: Boolean(posted),
      reverses_voucher_id: cleanStr(reverses_voucher_id, 80),
      reversed_by_voucher_id: '',
      created_by: cleanStr(created_by, 120),
      created_at: new Date().toISOString(),
    },
  };
}

// Convenience helper for Proprietorship Rules (capital / drawings / personal / proprietor-paid / loans)
export function createProprietorshipQuickVoucher(kind, {
  amount = 0,
  date = todayIST(),
  mode = 'cash', // 'cash' | 'bank'
  expense_code = '5290',
  interest_amount = 0,
  party_name = '',
  narration = '',
  ref = '',
  actor = 'admin',
} = {}) {
  const amt = pos(amount);
  const intAmt = pos(interest_amount);
  if (amt <= 0 && intAmt <= 0) return { ok: false, error: 'Amount must be greater than zero.' };
  const moneyAcct = mode === 'bank' ? '1110' : '1100';

  if (kind === 'capital_introduced') {
    return createJournalVoucher({
      voucher_type: 'capital_introduced',
      voucher_date: date,
      party_name: party_name || 'Proprietor',
      narration: narration || 'Additional capital introduced by proprietor (NOT revenue)',
      source_ref: ref,
      created_by: actor,
      lines: [
        { account_code: moneyAcct, dr: amt, cr: 0 },
        { account_code: '3110', dr: 0, cr: amt },
      ],
    });
  }
  if (kind === 'drawings') {
    return createJournalVoucher({
      voucher_type: 'drawings',
      voucher_date: date,
      party_name: party_name || 'Proprietor',
      narration: narration || 'Proprietor drawings withdrawn (NOT operating expense)',
      source_ref: ref,
      created_by: actor,
      lines: [
        { account_code: '3200', dr: amt, cr: 0 },
        { account_code: moneyAcct, dr: 0, cr: amt },
      ],
    });
  }
  if (kind === 'personal_expense_business') {
    return createJournalVoucher({
      voucher_type: 'personal_expense_business',
      voucher_date: date,
      party_name: party_name || 'Proprietor',
      narration: narration || 'Personal expense paid through business funds (treated as drawings)',
      source_ref: ref,
      created_by: actor,
      lines: [
        { account_code: '3210', dr: amt, cr: 0 },
        { account_code: moneyAcct, dr: 0, cr: amt },
      ],
    });
  }
  if (kind === 'proprietor_paid_expense') {
    const expCode = /^5/.test(expense_code) && ACCOUNT_MAP[expense_code] ? expense_code : '5290';
    return createJournalVoucher({
      voucher_type: 'proprietor_paid_expense',
      voucher_date: date,
      party_name: party_name || 'Proprietor',
      narration: narration || `Business expense paid personally by proprietor (${ACCOUNT_MAP[expCode]?.name || expCode})`,
      source_ref: ref,
      created_by: actor,
      lines: [
        { account_code: expCode, dr: amt, cr: 0 },
        { account_code: '3110', dr: 0, cr: amt },
      ],
    });
  }
  if (kind === 'loan_received') {
    const loanCode = mode === 'unsecured' ? '2310' : '2300';
    return createJournalVoucher({
      voucher_type: 'loan_received',
      voucher_date: date,
      party_name: party_name || 'Lender / Bank',
      narration: narration || 'Business loan received (kept separate from proprietor capital)',
      source_ref: ref,
      created_by: actor,
      lines: [
        { account_code: '1110', dr: amt, cr: 0 },
        { account_code: loanCode, dr: 0, cr: amt },
      ],
    });
  }
  if (kind === 'loan_repayment') {
    const lines = [];
    const totalOut = r2(amt + intAmt);
    if (amt > 0) lines.push({ account_code: '2300', dr: amt, cr: 0, note: 'Principal repayment' });
    if (intAmt > 0) lines.push({ account_code: '5250', dr: intAmt, cr: 0, note: 'Loan interest' });
    lines.push({ account_code: moneyAcct, dr: 0, cr: totalOut });
    return createJournalVoucher({
      voucher_type: 'loan_repayment',
      voucher_date: date,
      party_name: party_name || 'Lender / Bank',
      narration: narration || `Business loan repayment (Principal ${fmtInr(amt)} + Interest ${fmtInr(intAmt)})`,
      source_ref: ref,
      created_by: actor,
      lines,
    });
  }
  if (kind === 'interest_on_capital') {
    return createJournalVoucher({
      voucher_type: 'interest_on_capital',
      voucher_date: date,
      party_name: party_name || 'Proprietor',
      narration: narration || 'Interest on capital (subject to accountant verification & supporting documentation)',
      source_ref: ref,
      created_by: actor,
      lines: [
        { account_code: '5250', dr: amt, cr: 0, note: 'Interest on capital' },
        { account_code: '3120', dr: 0, cr: amt, note: 'Credited to Interest on Capital' },
      ],
    });
  }
  return { ok: false, error: 'Unsupported proprietorship quick voucher type.' };
}

// Posted vouchers are NEVER mutated or deleted — corrections require a formal Reversal Voucher!
export function reversePostedVoucher(storeRaw, voucherId, reason, actor = 'admin') {
  const store = normalizeAccountingStore(storeRaw);
  const orig = store.vouchers.find((v) => v.id === voucherId);
  if (!orig) return { ok: false, error: 'Voucher not found.' };
  if (orig.reversed_by_voucher_id) return { ok: false, error: 'Voucher is already reversed.' };
  const revLines = (orig.lines || []).map((l) => ({
    account_code: l.account_code,
    account_name: l.account_name,
    dr: l.cr,
    cr: l.dr,
    note: `Reversal of ${orig.voucher_no}`,
  }));
  const rev = createJournalVoucher({
    voucher_type: 'reversal',
    voucher_date: todayIST(),
    narration: `REVERSAL of ${orig.voucher_no}: ${cleanStr(reason || 'Accountant correction', 180)}`,
    source_type: 'reversal',
    source_ref: orig.voucher_no,
    reverses_voucher_id: orig.id,
    created_by: actor,
    lines: revLines,
  });
  if (!rev.ok) return rev;
  orig.reversed_by_voucher_id = rev.voucher.id;
  store.vouchers.unshift(rev.voucher);
  pushAudit(store, {
    action: 'voucher_reversed',
    entity: 'voucher',
    entity_id: orig.id,
    summary: `Reversed ${orig.voucher_no} via ${rev.voucher.voucher_no}: ${cleanStr(reason, 120)}`,
    actor,
    before: { voucher_no: orig.voucher_no, total: orig.total_dr },
    after: { reversal_no: rev.voucher.voucher_no },
  });
  return { ok: true, store, reversal: rev.voucher };
}

// ---------- Fixed Assets & Exclusion of Personal Assets ----------
export function addFixedAsset(storeRaw, input = {}, actor = 'admin') {
  if (input.is_personal_asset) {
    return { ok: false, error: 'Personal assets of the proprietor MUST NOT be included in the business Balance Sheet.' };
  }
  const store = normalizeAccountingStore(storeRaw);
  const cost = pos(input.cost);
  if (cost <= 0) return { ok: false, error: 'Asset cost must be greater than zero.' };
  const assetCode = ['1500', '1510', '1520', '1530', '1540', '1550', '1560', '1590'].includes(input.account_code)
    ? input.account_code
    : '1530';
  const asset = {
    id: genId('fa'),
    name: cleanStr(input.name, 140) || 'Business Asset',
    account_code: assetCode,
    purchase_date: cleanDate(input.purchase_date) || todayIST(),
    cost,
    salvage_value: pos(input.salvage_value),
    dep_method: input.dep_method === 'slm' ? 'slm' : 'wdv',
    dep_rate_pct: Math.min(100, pos(input.dep_rate_pct)),
    accumulated_dep: pos(input.accumulated_dep),
    reference: cleanStr(input.reference, 120),
    is_business_asset: true,
    created_by: actor,
    created_at: new Date().toISOString(),
  };
  store.fixed_assets.unshift(asset);
  pushAudit(store, {
    action: 'fixed_asset_added',
    entity: 'fixed_asset',
    entity_id: asset.id,
    summary: `Added business asset ${asset.name} (${fmtInr(cost)}) under ${ACCOUNT_MAP[assetCode]?.name}`,
    actor,
  });
  return { ok: true, store, asset };
}

export function calculateAssetDepreciation(asset, fullYear = true) {
  const cost = pos(asset?.cost);
  const acc = pos(asset?.accumulated_dep);
  const salvage = pos(asset?.salvage_value);
  const rate = pos(asset?.dep_rate_pct);
  const wdv = Math.max(salvage, r2(cost - acc));
  if (rate <= 0 || wdv <= salvage) return { annual_dep: 0, closing_wdv: wdv };
  const factor = fullYear ? 1 : 0.5; // Half-year IT rule when put to use < 180 days (accountant chooses)
  const rawDep = asset.dep_method === 'slm'
    ? ((cost - salvage) * (rate / 100)) * factor
    : (wdv * (rate / 100)) * factor;
  const dep = r2(Math.min(wdv - salvage, Math.max(0, rawDep)));
  return { annual_dep: dep, closing_wdv: r2(wdv - dep) };
}

// ---------- 10-Step Migration Engine (CSV / Excel Rows -> Verified Journal Entries) ----------
export function parseCsvText(csvText = '') {
  const text = String(csvText || '').replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const rows = [];
  let row = [];
  let cell = '';
  let inQuotes = false;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    const next = text[i + 1];
    if (inQuotes) {
      if (ch === '"' && next === '"') { cell += '"'; i += 1; }
      else if (ch === '"') inQuotes = false;
      else cell += ch;
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',' || ch === '\t') {
      row.push(cell.trim());
      cell = '';
    } else if (ch === '\n') {
      row.push(cell.trim());
      if (row.some((c) => c !== '')) rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  row.push(cell.trim());
  if (row.some((c) => c !== '')) rows.push(row);
  if (!rows.length) return { headers: [], rows: [] };
  return { headers: rows[0], rows: rows.slice(1) };
}

export function normalizeDateFlexible(v) {
  const s = String(v ?? '').trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const dmy = /^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/.exec(s);
  if (dmy) {
    const [, dd, mm, yyyy] = dmy;
    return `${yyyy}-${mm.padStart(2, '0')}-${dd.padStart(2, '0')}`;
  }
  return '';
}

export function parseAmountFlexible(v) {
  const cleaned = String(v ?? '').replace(/[₹$,\s]/g, '');
  const n = Number(cleaned);
  return Number.isFinite(n) ? r2(n) : NaN;
}

export function rowFingerprint(date, amount, ref, desc) {
  return [
    String(date || '').slice(0, 10),
    r2(Math.abs(Number(amount) || 0)).toFixed(2),
    String(ref || '').trim().toLowerCase().replace(/\s+/g, ''),
    String(desc || '').trim().toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 28),
  ].join('|');
}

// Steps 2–7: Validate, detect duplicates, flag missing fields, categorize & build migration preview
export function analyzeMigrationRows({
  file_name = 'manual_register.csv',
  register_type = 'cash_register',
  raw_rows = [],
  headers = [],
  mapping = {},
  existing_vouchers = [],
} = {}) {
  const existingFps = new Set();
  for (const v of existing_vouchers || []) {
    existingFps.add(rowFingerprint(v.voucher_date, v.total_dr, v.source_ref, v.narration));
  }
  const seenBatchFps = new Set();
  const srcMeta = MIGRATION_SOURCE_TYPES.find((t) => t.key === register_type) || MIGRATION_SOURCE_TYPES[0];

  const colIdx = (key) => {
    const val = mapping[key];
    if (val === '' || val === undefined || val === null) return -1;
    if (typeof val === 'number') return val;
    return headers.indexOf(val);
  };
  const iDate = colIdx('date');
  const iDesc = colIdx('description');
  const iAmt = colIdx('amount');
  const iDr = colIdx('debit');
  const iCr = colIdx('credit');
  const iRef = colIdx('reference');
  const iParty = colIdx('party');
  const iAcct = colIdx('account_code');
  const iMode = colIdx('mode');

  const previewRows = [];
  let duplicateCount = 0;
  let errorCount = 0;
  let validCount = 0;
  let totalAmount = 0;

  for (let idx = 0; idx < raw_rows.length; idx += 1) {
    const r = raw_rows[idx];
    const rowNo = idx + 2; // 1-based + header row
    const dateVal = iDate >= 0 ? normalizeDateFlexible(r[iDate]) : '';
    const descVal = iDesc >= 0 ? cleanStr(r[iDesc], 220) : '';
    const refVal = iRef >= 0 ? cleanStr(r[iRef], 80) : '';
    const partyVal = iParty >= 0 ? cleanStr(r[iParty], 120) : '';
    const modeRaw = iMode >= 0 ? String(r[iMode] || '').toLowerCase() : '';
    const moneyAcct = /bank|upi|neft|rtgs|cheque/.test(modeRaw) || register_type === 'bank_statement' ? '1110' : '1100';

    let amt = NaN;
    let direction = 'out';
    if (iDr >= 0 || iCr >= 0) {
      const drN = iDr >= 0 ? parseAmountFlexible(r[iDr]) : 0;
      const crN = iCr >= 0 ? parseAmountFlexible(r[iCr]) : 0;
      if (Number.isFinite(drN) && drN > 0) { amt = drN; direction = 'out'; }
      else if (Number.isFinite(crN) && crN > 0) { amt = crN; direction = 'in'; }
    } else if (iAmt >= 0) {
      const rawA = parseAmountFlexible(r[iAmt]);
      if (Number.isFinite(rawA) && rawA !== 0) {
        amt = Math.abs(rawA);
        direction = rawA < 0 ? 'out' : (['sales_register', 'customer_outstanding'].includes(register_type) ? 'in' : 'out');
      }
    }

    const rawAcct = iAcct >= 0 ? cleanStr(r[iAcct], 16) : '';
    let catCode = ACCOUNT_MAP[rawAcct] ? rawAcct : srcMeta.default_account;
    const lowDesc = descVal.toLowerCase();
    if (!ACCOUNT_MAP[rawAcct]) {
      if (/capital|पूँजी/.test(lowDesc)) catCode = '3110';
      else if (/drawing|personal|आहरण/.test(lowDesc)) catCode = '3200';
      else if (/loan|कर्ज/.test(lowDesc)) catCode = '2300';
      else if (/wage|labour|salary|मजदूरी/.test(lowDesc)) catCode = '5120';
      else if (/timber|plywood|wood|लकड़ी|प्लाई/.test(lowDesc)) catCode = '5100';
      else if (/sale|invoice|बिक्री/.test(lowDesc)) { catCode = '4100'; direction = 'in'; }
      else if (/electric|diesel|fuel|बिजली|डीजल/.test(lowDesc)) catCode = '5210';
      else if (/rent|किराया/.test(lowDesc)) catCode = '5200';
    }

    const issues = [];
    if (!dateVal) issues.push('Missing/invalid date');
    if (!Number.isFinite(amt) || amt <= 0) issues.push('Missing/invalid amount');
    if (!refVal) issues.push('Missing reference (review recommended)');

    const fp = rowFingerprint(dateVal, amt, refVal, descVal || partyVal);
    const isDuplicate = Boolean(dateVal && Number.isFinite(amt) && amt > 0 && (existingFps.has(fp) || seenBatchFps.has(fp)));
    if (isDuplicate) issues.push('Duplicate transaction detected');
    if (dateVal && Number.isFinite(amt) && amt > 0) seenBatchFps.add(fp);

    const hasBlockingError = !dateVal || !Number.isFinite(amt) || amt <= 0 || isDuplicate;
    if (isDuplicate) duplicateCount += 1;
    if (hasBlockingError) errorCount += 1;
    else { validCount += 1; totalAmount = r2(totalAmount + amt); }

    previewRows.push({
      row_no: rowNo,
      date: dateVal,
      description: descVal || `${srcMeta.label} row #${rowNo}`,
      party: partyVal,
      reference: refVal || `${file_name}#R${rowNo}`,
      amount: Number.isFinite(amt) ? amt : 0,
      direction,
      account_code: catCode,
      counter_account_code: moneyAcct,
      fingerprint: fp,
      is_duplicate: isDuplicate,
      has_missing_ref: !refVal,
      status: hasBlockingError ? (isDuplicate ? 'duplicate' : 'error') : 'ready',
      issues,
    });
  }

  return {
    file_name: cleanStr(file_name, 160),
    register_type,
    total_rows: raw_rows.length,
    valid_count: validCount,
    duplicate_count: duplicateCount,
    error_count: errorCount,
    total_amount: totalAmount,
    rows: previewRows,
  };
}

// Steps 9–10: Post approved migration batch ONLY after explicit accountant approval!
export function commitApprovedMigrationBatch(storeRaw, preview, {
  accountant_approved = false,
  reconciliation_confirmed = false,
  actor = 'accountant',
  notes = '',
} = {}) {
  if (!accountant_approved) {
    return { ok: false, error: 'Accountant approval is REQUIRED before posting historical migration transactions.' };
  }
  if (!reconciliation_confirmed) {
    return { ok: false, error: 'Opening balance reconciliation confirmation is REQUIRED before importing.' };
  }
  const store = normalizeAccountingStore(storeRaw);
  const readyRows = (preview?.rows || []).filter((r) => r.status === 'ready' && !r.is_duplicate);
  if (!readyRows.length) {
    return { ok: false, error: 'No valid, non-duplicate rows ready to post.' };
  }

  const batchId = genId('mig');
  let postedCount = 0;
  let skippedDuplicates = 0;
  const existingFps = new Set(store.vouchers.map((v) => rowFingerprint(v.voucher_date, v.total_dr, v.source_ref, v.narration)));

  for (const row of readyRows) {
    const fp = rowFingerprint(row.date, row.amount, row.reference, row.description);
    if (existingFps.has(fp)) { skippedDuplicates += 1; continue; }
    const isIn = row.direction === 'in';
    const lines = isIn
      ? [
        { account_code: row.counter_account_code, dr: row.amount, cr: 0 },
        { account_code: row.account_code, dr: 0, cr: row.amount },
      ]
      : [
        { account_code: row.account_code, dr: row.amount, cr: 0 },
        { account_code: row.counter_account_code, dr: 0, cr: row.amount },
      ];
    const vRes = createJournalVoucher({
      voucher_type: 'migration_import',
      voucher_date: row.date,
      narration: `${row.description} [Migrated: ${preview.file_name} Row ${row.row_no}]`,
      source_type: preview.register_type,
      source_ref: row.reference,
      file_ref: preview.file_name,
      row_ref: String(row.row_no),
      party_name: row.party,
      created_by: actor,
      lines,
    });
    if (vRes.ok) {
      store.vouchers.unshift(vRes.voucher);
      existingFps.add(fp);
      postedCount += 1;
    }
  }

  const batch = {
    id: batchId,
    file_name: preview.file_name,
    register_type: preview.register_type,
    total_rows: preview.total_rows,
    posted_count: postedCount,
    duplicate_skipped: (preview.duplicate_count || 0) + skippedDuplicates,
    error_count: preview.error_count || 0,
    total_amount: preview.total_amount,
    accountant_approved: true,
    approved_by: actor,
    approved_at: new Date().toISOString(),
    notes: cleanStr(notes, 240),
  };
  store.migration_batches.unshift(batch);
  pushAudit(store, {
    action: 'migration_batch_posted',
    entity: 'migration_batch',
    entity_id: batchId,
    summary: `Approved & posted ${postedCount} rows from ${preview.file_name} (${preview.register_type}); skipped ${batch.duplicate_skipped} duplicates.`,
    actor,
  });
  return { ok: true, store, batch };
}

// ---------- Existing Website Register Integration Summary ----------
export function buildLiveRegisterSnapshot({
  orders = [],
  cashbook = [],
  wages = [],
  dues = [],
  projects = [],
  capital = null,
  gstStore = null,
} = {}) {
  const validOrders = (orders || []).filter((o) => String(o.status || '').toLowerCase() !== 'cancelled');
  const totalSalesIncl = r2(validOrders.reduce((s, o) => s + (Number(o.total) || 0), 0));
  const cashIn = r2((cashbook || []).filter((c) => c.direction === 'in').reduce((s, c) => s + (Number(c.amount) || 0), 0));
  const cashOut = r2((cashbook || []).filter((c) => c.direction === 'out').reduce((s, c) => s + (Number(c.amount) || 0), 0));
  const wagesPaid = r2((wages || []).reduce((s, w) => s + (Number(w.amount) || 0), 0));
  const custDue = r2((dues || []).filter((d) => d.kind === 'they_owe' && !d.settled_at).reduce((s, d) => s + Math.max(0, (Number(d.amount) || 0) - (Number(d.paid) || 0)), 0));
  const suppDue = r2((dues || []).filter((d) => d.kind === 'we_owe' && !d.settled_at).reduce((s, d) => s + Math.max(0, (Number(d.amount) || 0) - (Number(d.paid) || 0)), 0));
  const purchaseGst = gstStore?.purchases || [];
  const totalPurchasesExcl = r2(purchaseGst.reduce((s, p) => s + (Number(p.taxable_value) || 0), 0));
  return {
    orders_count: validOrders.length,
    orders_value: totalSalesIncl,
    cashbook_count: (cashbook || []).length,
    cash_in: cashIn,
    cash_out: cashOut,
    wages_count: (wages || []).length,
    wages_paid: wagesPaid,
    customer_dues_open: custDue,
    supplier_dues_open: suppDue,
    projects_count: (projects || []).length,
    capital_current: r2(capital?.current_capital || 0),
    gst_invoices_count: (gstStore?.invoices || []).length,
    gst_purchases_count: purchaseGst.length,
    gst_purchases_taxable: totalPurchasesExcl,
  };
}

// ---------- Full Sole Proprietorship Financial Reports Engine (All 17 Reports) ----------
export function buildAccountingReports(storeRaw, { fy = '', gstReports = null, liveSnapshot = null } = {}) {
  const store = normalizeAccountingStore(storeRaw);
  const selectedFy = fy || store.profile.active_fy || fyFromDate();
  const range = fyDateRange(selectedFy);

  // Exclude reversed vouchers' net effect cleanly by keeping both original & reversal in ledger (full audit trail!)
  const vouchers = (store.vouchers || [])
    .filter((v) => v && v.status === 'posted' && v.voucher_date >= range.from && v.voucher_date <= range.to)
    .sort((a, b) => String(a.voucher_date).localeCompare(String(b.voucher_date)) || String(a.created_at).localeCompare(String(b.created_at)));

  // Ledger aggregator
  const ledgerMap = new Map();
  const ensureAcct = (code, name = '') => {
    if (!ledgerMap.has(code)) {
      const meta = ACCOUNT_MAP[code] || { code, name: name || code, group: 'expense', sub_group: 'other', normal: 'dr' };
      ledgerMap.set(code, { ...meta, code, name: meta.name || name || code, dr_total: 0, cr_total: 0, net_dr: 0, net_cr: 0, entries: [] });
    }
    return ledgerMap.get(code);
  };
  for (const a of getAllAccounts(store)) ensureAcct(a.code, a.name);

  for (const v of vouchers) {
    for (const l of v.lines || []) {
      const acc = ensureAcct(l.account_code, l.account_name);
      acc.dr_total = r2(acc.dr_total + (Number(l.dr) || 0));
      acc.cr_total = r2(acc.cr_total + (Number(l.cr) || 0));
      acc.entries.push({
        voucher_id: v.id,
        voucher_no: v.voucher_no,
        voucher_type: v.voucher_type,
        date: v.voucher_date,
        narration: v.narration,
        party: v.party_name,
        source_ref: v.source_ref,
        file_ref: v.file_ref,
        row_ref: v.row_ref,
        dr: Number(l.dr) || 0,
        cr: Number(l.cr) || 0,
      });
    }
  }

  // Compute Trial Balance
  const trialRows = [];
  let tbTotalDr = 0;
  let tbTotalCr = 0;
  for (const acc of ledgerMap.values()) {
    const diff = r2(acc.dr_total - acc.cr_total);
    acc.net_dr = diff > 0 ? diff : 0;
    acc.net_cr = diff < 0 ? Math.abs(diff) : 0;
    if (acc.dr_total > 0 || acc.cr_total > 0) {
      tbTotalDr = r2(tbTotalDr + acc.net_dr);
      tbTotalCr = r2(tbTotalCr + acc.net_cr);
      trialRows.push({
        code: acc.code,
        name: acc.name,
        group: acc.group,
        sub_group: acc.sub_group,
        dr_total: acc.dr_total,
        cr_total: acc.cr_total,
        closing_dr: acc.net_dr,
        closing_cr: acc.net_cr,
      });
    }
  }
  trialRows.sort((a, b) => a.code.localeCompare(b.code));
  const netBal = (code) => {
    const a = ledgerMap.get(code);
    if (!a) return 0;
    return a.normal === 'cr' ? r2(a.cr_total - a.dr_total) : r2(a.dr_total - a.cr_total);
  };
  const sumSubGroup = (sub, normal = 'dr') => r2(
    [...ledgerMap.values()]
      .filter((a) => a.sub_group === sub)
      .reduce((s, a) => s + (normal === 'cr' ? a.cr_total - a.dr_total : a.dr_total - a.cr_total), 0)
  );

  // 1. Trading Account (Gross Profit)
  const tradingSales = sumSubGroup('trading_income', 'cr');
  const directCosts = sumSubGroup('direct_cost', 'dr');
  const closingInv = r2(netBal('1300') + netBal('1310') + netBal('1320'));
  const grossProfit = r2(tradingSales - directCosts);

  // 2. Profit & Loss Account (Accrual, GST separate!)
  const indirectIncome = sumSubGroup('indirect_income', 'cr');
  const opExpenses = r2(
    sumSubGroup('operating_expense', 'dr') +
    sumSubGroup('finance_cost', 'dr') +
    sumSubGroup('non_cash_expense', 'dr')
  );
  const netProfit = r2(grossProfit + indirectIncome - opExpenses);

  // 3. Capital & Drawings Account (Proprietorship)
  const openingCap = netBal('3100');
  const addCap = netBal('3110');
  const intOnCap = netBal('3120');
  const capAdj = netBal('3190');
  const drawings = netBal('3200');
  const personalExp = netBal('3210');
  const totalDrawings = r2(drawings + personalExp);
  const closingCapital = r2(openingCap + addCap + intOnCap + capAdj + netProfit - totalDrawings);

  // 4. Balance Sheet (Excludes personal assets, Loans separate from Capital!)
  const bsAssets = [...ledgerMap.values()]
    .filter((a) => a.group === 'asset')
    .map((a) => ({ code: a.code, name: a.name, sub_group: a.sub_group, amount: a.code === '1599' ? -Math.abs(netBal(a.code)) : netBal(a.code) }))
    .filter((a) => Math.abs(a.amount) >= 0.01);
  const totalAssets = r2(bsAssets.reduce((s, a) => s + a.amount, 0));

  const bsLiabilities = [...ledgerMap.values()]
    .filter((a) => a.group === 'liability')
    .map((a) => ({ code: a.code, name: a.name, sub_group: a.sub_group, amount: netBal(a.code) }))
    .filter((a) => Math.abs(a.amount) >= 0.01);
  const totalLoans = r2(netBal('2300') + netBal('2310'));
  const totalLiabilities = r2(bsLiabilities.reduce((s, a) => s + a.amount, 0));
  const bsDiff = r2(totalAssets - (totalLiabilities + closingCapital));

  // 5. Cash Flow Statement (Simple Indirect / Direct from posted cash & bank vouchers)
  let cfOperating = 0;
  let cfInvesting = 0;
  let cfFinancing = 0;
  for (const v of vouchers) {
    const cashLine = (v.lines || []).filter((l) => l.account_code === '1100' || l.account_code === '1110');
    const netCash = r2(cashLine.reduce((s, l) => s + (Number(l.dr) || 0) - (Number(l.cr) || 0), 0));
    if (!netCash || v.voucher_type === 'opening_balance') continue;
    const otherCodes = (v.lines || []).filter((l) => l.account_code !== '1100' && l.account_code !== '1110').map((l) => l.account_code);
    if (otherCodes.some((c) => /^3|^23/.test(c))) cfFinancing = r2(cfFinancing + netCash);
    else if (otherCodes.some((c) => /^15/.test(c))) cfInvesting = r2(cfInvesting + netCash);
    else cfOperating = r2(cfOperating + netCash);
  }
  const cashBookEntries = ledgerMap.get('1100')?.entries || [];
  const bankBookEntries = ledgerMap.get('1110')?.entries || [];

  // 6. Fixed Asset Register + Projected Depreciation
  const fixedAssets = (store.fixed_assets || []).map((a) => {
    const dep = calculateAssetDepreciation(a, true);
    return { ...a, ...dep, book_value_now: r2(Math.max(0, pos(a.cost) - pos(a.accumulated_dep))) };
  });
  const totalAssetDep = r2(fixedAssets.reduce((s, a) => s + a.annual_dep, 0));

  // 7. Project Profitability
  const projMap = new Map();
  for (const v of vouchers) {
    if (!v.project_id) continue;
    if (!projMap.has(v.project_id)) projMap.set(v.project_id, { project: v.project_id, revenue: 0, cost: 0, profit: 0 });
    const p = projMap.get(v.project_id);
    for (const l of v.lines || []) {
      if (/^4/.test(l.account_code)) p.revenue = r2(p.revenue + (l.cr - l.dr));
      if (/^5/.test(l.account_code)) p.cost = r2(p.cost + (l.dr - l.cr));
    }
    p.profit = r2(p.revenue - p.cost);
  }

  // 8. Income-Tax Computation Support (Preparatory — never claims universally applicable!)
  const taxCfg = store.profile.tax_config || DEFAULT_BUSINESS_PROFILE.tax_config;
  const totalTaxPaid = r2((store.tax_payments || []).filter((t) => fyFromDate(t.date) === selectedFy).reduce((s, t) => s + pos(t.amount), 0));
  const taxableBusinessIncome = r2(Math.max(0, netProfit));

  return {
    fy: selectedFy,
    range,
    profile: store.profile,
    trial_balance: { rows: trialRows, total_dr: tbTotalDr, total_cr: tbTotalCr, balanced: Math.abs(tbTotalDr - tbTotalCr) < 0.01 },
    trading: { sales: tradingSales, direct_costs: directCosts, closing_inventory: closingInv, gross_profit: grossProfit },
    pnl: { gross_profit: grossProfit, indirect_income: indirectIncome, operating_expenses: opExpenses, net_profit: netProfit },
    capital_account: {
      opening_capital: openingCap,
      additional_capital: addCap,
      interest_on_capital: intOnCap,
      accountant_adjustment: capAdj,
      net_profit: netProfit,
      drawings,
      personal_expenses_paid: personalExp,
      total_drawings: totalDrawings,
      closing_capital: closingCapital,
    },
    balance_sheet: {
      assets: bsAssets,
      total_assets: totalAssets,
      liabilities: bsLiabilities,
      total_loans_separate: totalLoans,
      total_liabilities: totalLiabilities,
      closing_capital: closingCapital,
      total_liab_and_cap: r2(totalLiabilities + closingCapital),
      difference: bsDiff,
      balanced: Math.abs(bsDiff) < 0.01,
    },
    cash_flow: {
      operating: cfOperating,
      investing: cfInvesting,
      financing: cfFinancing,
      net_change: r2(cfOperating + cfInvesting + cfFinancing),
      closing_cash: netBal('1100'),
      closing_bank: netBal('1110'),
    },
    day_book: vouchers,
    cash_book: cashBookEntries,
    bank_book: bankBookEntries,
    general_ledger: [...ledgerMap.values()].filter((a) => a.entries.length > 0).sort((a, b) => a.code.localeCompare(b.code)),
    receivables_payables: {
      receivables_ledger: netBal('1200'),
      payables_ledger: netBal('2100'),
      labour_payable_ledger: netBal('2110'),
      customer_advances_ledger: netBal('2120'),
      live: liveSnapshot,
    },
    fixed_assets: { items: fixedAssets, projected_annual_dep: totalAssetDep },
    inventory_valuation: {
      raw_material: netBal('1300'),
      work_in_progress: netBal('1310'),
      finished_goods: netBal('1320'),
      total: closingInv,
    },
    project_profitability: [...projMap.values()],
    gst_summary: gstReports?.summary || null,
    tax_computation: {
      status: 'PREPARATION_ONLY',
      disclaimer: 'Support schedule only. Confirm applicable tax regime, deductions, depreciation, TDS/TCS, and audit limits with your CA before filing.',
      regime: taxCfg.regime,
      assessment_year: taxCfg.assessment_year,
      business_net_profit: netProfit,
      depreciation_register_estimate: totalAssetDep,
      estimated_business_income: taxableBusinessIncome,
      tax_paid_recorded: totalTaxPaid,
      flags: {
        presumptive_44ad_applicable: Boolean(taxCfg.presumptive_44ad_applicable),
        tax_audit_44ab_applicable: Boolean(taxCfg.tax_audit_44ab_applicable),
        tds_applicable: Boolean(taxCfg.tds_applicable),
        tcs_applicable: Boolean(taxCfg.tcs_applicable),
        advance_tax_applicable: Boolean(taxCfg.advance_tax_applicable),
      },
    },
  };
}

// ---------- Persistence & Role Guards (Admin-only writes) ----------
export async function verifyAccountingAdmin(sb) {
  try {
    const { data: uData } = await sb.auth.getUser();
    const user = uData?.user;
    if (!user) return { ok: false, email: '', role: '', error: 'Sign in required' };
    let role = '';
    const { data: row } = await sb.from('admin_users').select('role').eq('user_id', user.id).maybeSingle();
    role = String(row?.role || '').toLowerCase();
    if (!role) {
      const { data: rpcRole } = await sb.rpc('my_role');
      if (typeof rpcRole === 'string') role = rpcRole.toLowerCase();
    }
    if (role !== 'admin') {
      return { ok: false, email: user.email || '', role, error: 'Only Admin / Proprietor can modify accounting books, opening balances, or post migrations.' };
    }
    return { ok: true, email: user.email || '', role };
  } catch (err) {
    return { ok: false, email: '', role: '', error: err?.message || 'Role check failed' };
  }
}

export async function fetchAccountingStore(sb) {
  try {
    const { data, error } = await sb
      .from('site_settings')
      .select('value')
      .eq('key', ACCT_STORE_KEY)
      .maybeSingle();
    if (error || !data?.value) return normalizeAccountingStore(null);
    return normalizeAccountingStore(data.value);
  } catch {
    return normalizeAccountingStore(null);
  }
}

export async function saveAccountingStore(sb, nextStore, { actorEmail = '', audit = null } = {}) {
  const perm = await verifyAccountingAdmin(sb);
  if (!perm.ok) return { ok: false, error: perm.error };
  const store = normalizeAccountingStore(nextStore);
  const nowIso = new Date().toISOString();
  const actor = cleanStr(actorEmail || perm.email, 120) || 'admin';
  store.updated_at = nowIso;
  store.updated_by = actor;
  if (audit) pushAudit(store, { ...audit, actor });
  const { error } = await sb
    .from('site_settings')
    .upsert({ key: ACCT_STORE_KEY, value: store }, { onConflict: 'key' });
  if (error) return { ok: false, error: error.message || 'Could not save accounting records.' };
  return { ok: true, store };
}

export function toCsv(headers, rows) {
  const escCell = (v) => {
    const s = String(v ?? '');
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [
    headers.map(escCell).join(','),
    ...rows.map((r) => r.map(escCell).join(',')),
  ].join('\r\n');
}

export function buildAccountingBannerHtml(storeRaw, { lang = 'hi' } = {}) {
  const store = normalizeAccountingStore(storeRaw);
  const rep = buildAccountingReports(store);
  const obsCheck = validateOpeningBalanceSheet(store.opening_balance);
  const isEn = lang === 'en';
  const obsPill = store.opening_balance.finalized
    ? (isEn ? '✅ Opening BS Finalized' : '✅ प्रारंभिक चिट्ठा पक्का')
    : (obsCheck.is_balanced && obsCheck.total_assets > 0
      ? (isEn ? '⚠️ Opening BS Ready to Finalize' : '⚠️ सत्यापन को तैयार')
      : (isEn ? '⏳ Opening BS Pending' : '⏳ प्रारंभिक चिट्ठा बाक़ी'));
  return `
    <div class="cap-banner acct-strip">
      <div class="cap-banner-head">
        <span class="cap-banner-title">📚 ${isEn ? `Sole Proprietorship Accounts (${rep.fy})` : `एकल स्वामित्व खाता (${rep.fy})`}</span>
        <span class="cap-banner-lock">${escHtml(obsPill)}</span>
      </div>
      <div class="cap-banner-grid">
        <div class="cap-cell">
          <small>${isEn ? 'Closing Capital' : 'समापन पूँजी'}</small>
          <b class="num">${fmtInr(rep.capital_account.closing_capital)}</b>
        </div>
        <div class="cap-cell is-warn">
          <small>${isEn ? 'Drawings (excl. from Exp)' : 'आहरण (खर्च नहीं)'}</small>
          <b class="num">${fmtInr(rep.capital_account.total_drawings)}</b>
        </div>
        <div class="cap-cell">
          <small>${isEn ? 'Business Loans (Separate)' : 'व्यापारिक ऋण (अलग)'}</small>
          <b class="num">${fmtInr(rep.balance_sheet.total_loans_separate)}</b>
        </div>
        <div class="cap-cell is-hero ${rep.pnl.net_profit >= 0 ? 'is-ok' : 'is-bad'}">
          <small>${isEn ? 'Accrual Net Profit' : 'शुद्ध लाभ (Accrual)'}</small>
          <b class="num">${fmtInr(rep.pnl.net_profit)}</b>
        </div>
      </div>
      <div class="cap-banner-foot">
        <span>${isEn ? `Vouchers: ${rep.day_book.length} · Migrations: ${store.migration_batches.length} · Trial Balance: ${rep.trial_balance.balanced ? 'Balanced' : 'Check!'}` : `वाउचर: ${rep.day_book.length} · माइग्रेशन: ${store.migration_batches.length} · तलपट: ${rep.trial_balance.balanced ? 'बराबर' : 'जाँचें!'}`}</span>
        <span>${isEn ? 'Double-Entry · Sole Proprietorship (UP)' : 'दोहरा लेखा · एकल स्वामित्व (UP)'}</span>
      </div>
    </div>
  `;
}
