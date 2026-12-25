// Shared GST, HSN Classification, Purchase ITC, Returns & Reconciliation Engine
// for Rudra Furniture Mart (India — Uttar Pradesh default seller state: 09).
// Stored in Supabase site_settings (key: rfm_gst_v1) and designed to align with
// supabase/migrations/20261225c_gst_compliance_system.sql.
// Zero external dependencies so Admin, Management, RUDRA WORKS & Node tests share one source of truth.

export const GST_STORE_KEY = 'rfm_gst_v1';

export const INDIA_STATES = [
  ['09', 'Uttar Pradesh (09)'],
  ['07', 'Delhi (07)'],
  ['06', 'Haryana (06)'],
  ['08', 'Rajasthan (08)'],
  ['10', 'Bihar (10)'],
  ['20', 'Jharkhand (20)'],
  ['23', 'Madhya Pradesh (23)'],
  ['05', 'Uttarakhand (05)'],
  ['03', 'Punjab (03)'],
  ['02', 'Himachal Pradesh (02)'],
  ['01', 'Jammu & Kashmir (01)'],
  ['24', 'Gujarat (24)'],
  ['27', 'Maharashtra (27)'],
  ['22', 'Chhattisgarh (22)'],
  ['19', 'West Bengal (19)'],
  ['21', 'Odisha (21)'],
  ['29', 'Karnataka (29)'],
  ['33', 'Tamil Nadu (33)'],
  ['36', 'Telangana (36)'],
  ['37', 'Andhra Pradesh (37)'],
  ['32', 'Kerala (32)'],
  ['18', 'Assam (18)'],
  ['30', 'Goa (30)'],
  ['04', 'Chandigarh (04)'],
];

export const STATE_NAME_MAP = Object.fromEntries(INDIA_STATES);

export const GSTIN_RE = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;
export const HSN_RE = /^[0-9]{4,8}$/;

export const TRANSACTION_TYPES = [
  { key: 'ready_made_furniture', label: 'Ready-made Furniture Sale', hi: 'तैयार फ़र्नीचर बिक्री', supplyClass: 'goods', reviewRequired: false, note: 'Standard supply of finished goods under applicable furniture HSN (e.g., 9403 / 9401).' },
  { key: 'manufactured_furniture', label: 'Manufactured Furniture Sale', hi: 'कारखाने में निर्मित फ़र्नीचर', supplyClass: 'goods', reviewRequired: false, note: 'In-house manufactured finished goods classified by final tariff description, not raw wood.' },
  { key: 'custom_furniture', label: 'Custom Furniture Order', hi: 'कस्टम फ़र्नीचर ऑर्डर', supplyClass: 'review', reviewRequired: true, note: 'Determine goods vs composite supply based on contract, design, installation & transfer of property.' },
  { key: 'interior_project', label: 'Interior Furnishing Project', hi: 'इंटीरियर फ़र्निशिंग प्रोजेक्ट', supplyClass: 'review', reviewRequired: true, note: 'Do not assume service or goods blindly — verify principal supply & works contract conditions.' },
  { key: 'repair_polishing', label: 'Furniture Repair & Polishing', hi: 'मरम्मत एवं पॉलिश कार्य', supplyClass: 'service', reviewRequired: true, note: 'Verify service SAC (e.g., job work / repair) vs separate material supply in the invoice.' },
  { key: 'installation_fitting', label: 'Installation & Fitting', hi: 'इंस्टॉलेशन एवं फ़िटिंग', supplyClass: 'service', reviewRequired: true, note: 'Check whether bundled with furniture sale (composite principal supply) or billed separately.' },
  { key: 'separate_materials', label: 'Separately Supplied Materials', hi: 'अलग से सप्लाई माल', supplyClass: 'goods', reviewRequired: false, note: 'Bill plywood, laminates, hardware, mattresses, adhesives & cushions under their own HSN.' },
  { key: 'composite_works_contract', label: 'Composite Works Contract', hi: 'कम्पोज़िट वर्क्स कॉन्ट्रैक्ट', supplyClass: 'works_contract', reviewRequired: true, note: 'Works contract / immovable property rules apply; mandatory Accountant / CA verification.' },
];

export const TX_TYPE_MAP = Object.fromEntries(TRANSACTION_TYPES.map((t) => [t.key, t]));

export const PRODUCT_TYPES = [
  { key: 'finished_goods', label: 'Finished Goods (तैयार माल)' },
  { key: 'semi_finished', label: 'Semi-finished (अर्ध-निर्मित)' },
  { key: 'raw_material', label: 'Raw Material (कच्चा माल)' },
  { key: 'service', label: 'Service (सेवा)' },
];

export const UNIT_OPTIONS = ['NOS', 'PCS', 'SET', 'SQFT', 'SQM', 'CFT', 'RFT', 'KG', 'LTR', 'BOX', 'JOB'];

export const EXEMPTION_STATUSES = [
  { key: 'taxable', label: 'Taxable (कर योग्य)' },
  { key: 'concessional', label: 'Concessional (रियायती दर)' },
  { key: 'exempt', label: 'Exempt (कर मुक्त)' },
  { key: 'nil_rated', label: 'Nil Rated (0%)' },
  { key: 'non_gst', label: 'Non-GST' },
];

export const ITC_STATUSES = [
  { key: 'eligible', label: 'Eligible ITC (पात्र)' },
  { key: 'pending', label: 'Pending Review (जाँच बाक़ी)' },
  { key: 'ineligible', label: 'Ineligible (अपात्र)' },
  { key: 'blocked', label: 'Blocked u/s 17(5) (अवरुद्ध)' },
];

export const GSTR2B_STATUSES = [
  { key: 'pending', label: 'Pending Check' },
  { key: 'matched', label: 'Matched in 2B' },
  { key: 'mismatch', label: 'Mismatch' },
  { key: 'missing_in_2b', label: 'Missing in 2B' },
];

export const VERIFICATION_STATUSES = [
  { key: 'suggested', label: 'Suggested (Verify first)' },
  { key: 'pending_review', label: 'Pending Accountant Review' },
  { key: 'verified', label: 'Verified & Approved' },
];

// Initial suggested HSN master — MUST be verified against current CBIC notifications before active tax billing.
export const INITIAL_HSN_MASTER = [
  { id: 'hsn_4403', product_label: 'Raw timber / wood in the rough', category: 'Timber & Wood', description: 'Logs and wood in the rough, stripped or roughly squared', hsn_code: '4403', gst_rate: 18, exemption_status: 'taxable', itc_eligibility: 'eligible', verification_status: 'suggested', notification_ref: 'Initial suggested master — verify CBIC Schedule before activation', notes: 'Check exact tariff sub-heading for timber species/treatment.' },
  { id: 'hsn_4407', product_label: 'Sawn timber / wooden planks', category: 'Timber & Wood', description: 'Wood sawn or chipped lengthwise, planks, beams', hsn_code: '4407', gst_rate: 18, exemption_status: 'taxable', itc_eligibility: 'eligible', verification_status: 'suggested', notification_ref: 'Initial suggested master — verify CBIC Schedule before activation', notes: 'Verify thickness/processing & latest notification.' },
  { id: 'hsn_4408', product_label: 'Veneer sheets (general category)', category: 'Veneer & Boards', description: 'Sheets for veneering, plywood or laminated wood', hsn_code: '4408', gst_rate: 18, exemption_status: 'taxable', itc_eligibility: 'eligible', verification_status: 'suggested', notification_ref: 'Initial suggested master — verify CBIC Schedule before activation', notes: 'Do not confuse with agricultural residue concessional boards.' },
  { id: 'hsn_4412', product_label: 'Plywood / block board', category: 'Plywood & Boards', description: 'Plywood, veneered panels, blockboard, flush panel boards', hsn_code: '4412', gst_rate: 18, exemption_status: 'taxable', itc_eligibility: 'eligible', verification_status: 'suggested', notification_ref: 'Initial suggested master — verify CBIC Schedule before activation', notes: 'General plywood/block board must NOT automatically receive 5% concessional rate.' },
  { id: 'hsn_4411', product_label: 'MDF / fibreboard', category: 'Plywood & Boards', description: 'Fibreboard of wood or other ligneous materials (MDF/HDF)', hsn_code: '4411', gst_rate: 18, exemption_status: 'taxable', itc_eligibility: 'eligible', verification_status: 'suggested', notification_ref: 'Initial suggested master — verify CBIC Schedule before activation', notes: 'Do not auto-apply agricultural residue concession to standard MDF.' },
  { id: 'hsn_4410', product_label: 'Particle board / OSB', category: 'Plywood & Boards', description: 'Particle board, oriented strand board (OSB) and similar boards', hsn_code: '4410', gst_rate: 18, exemption_status: 'taxable', itc_eligibility: 'eligible', verification_status: 'suggested', notification_ref: 'Initial suggested master — verify CBIC Schedule before activation', notes: 'Specified agricultural residue boards attract 5% only if notification conditions are met.' },
  { id: 'hsn_4409', product_label: 'Shaped / moulded wood', category: 'Timber & Wood', description: 'Wood continuously shaped (tongued, grooved, beaded, moulded)', hsn_code: '4409', gst_rate: 18, exemption_status: 'taxable', itc_eligibility: 'eligible', verification_status: 'suggested', notification_ref: 'Initial suggested master — verify CBIC Schedule before activation', notes: 'Specified bamboo flooring has separate concessional treatment; general wood flooring does not.' },
  { id: 'hsn_4418', product_label: 'Wooden doors and frames', category: 'Doors & Joinery', description: 'Builders joinery and carpentry of wood, doors, frames, windows', hsn_code: '4418', gst_rate: 18, exemption_status: 'taxable', itc_eligibility: 'eligible', verification_status: 'suggested', notification_ref: 'Initial suggested master — verify CBIC Schedule before activation', notes: 'Specified bamboo building joinery may attract 5%; general wooden doors stay at 18% unless notified.' },
  { id: 'hsn_9401', product_label: 'Wooden chairs and seats', category: 'Seats & Chairs', description: 'Seats, wooden chairs, sofas and parts thereof (excl. medical)', hsn_code: '9401', gst_rate: 18, exemption_status: 'taxable', itc_eligibility: 'eligible', verification_status: 'suggested', notification_ref: 'Initial suggested master — verify CBIC Schedule before activation', notes: 'Bamboo/cane/rattan seats must be checked against specific tariff notification before concessional rate.' },
  { id: 'hsn_9403_main', product_label: 'Wooden beds, tables and wardrobes', category: 'Wooden Furniture', description: 'Beds, dining tables, study tables, wardrobes, almirahs, cabinets', hsn_code: '9403', gst_rate: 18, exemption_status: 'taxable', itc_eligibility: 'eligible', verification_status: 'suggested', notification_ref: 'Initial suggested master — verify CBIC Schedule before activation', notes: 'Classify finished composite product by final tariff description, not wood alone.' },
  { id: 'hsn_9403_other', product_label: 'Other ordinary wooden furniture', category: 'Wooden Furniture', description: 'Other ordinary wooden furniture and parts thereof', hsn_code: '9403', gst_rate: 18, exemption_status: 'taxable', itc_eligibility: 'eligible', verification_status: 'suggested', notification_ref: 'Initial suggested master — verify CBIC Schedule before activation', notes: 'Verify whether bamboo/cane/rattan exception or composite rule applies.' },
  { id: 'hsn_4401_waste', product_label: 'Sawdust, wood chips and specified wood waste', category: 'Wood Waste', description: 'Sawdust, wood chips, particles and specified wood waste/scrap', hsn_code: '4401', gst_rate: 5, exemption_status: 'concessional', itc_eligibility: 'eligible', verification_status: 'suggested', notification_ref: 'Initial suggested master — verify CBIC Schedule before activation', notes: 'Confirm sub-heading; firewood falls under separate exempt classification.' },
  { id: 'hsn_4415', product_label: 'Wooden packing boxes, crates and pallets', category: 'Packaging Wood', description: 'Packing cases, boxes, crates, drums and cable drums/pallets of wood', hsn_code: '4415', gst_rate: 5, exemption_status: 'concessional', itc_eligibility: 'eligible', verification_status: 'suggested', notification_ref: 'Initial suggested master — verify CBIC Schedule before activation', notes: 'Verify CBIC notification for current packing wood rate.' },
  { id: 'hsn_4419', product_label: 'Wooden kitchenware and tableware', category: 'Kitchenware', description: 'Tableware and kitchenware, of wood (not bamboo exception unless verified)', hsn_code: '4419', gst_rate: 5, exemption_status: 'concessional', itc_eligibility: 'eligible', verification_status: 'suggested', notification_ref: 'Initial suggested master — verify CBIC Schedule before activation', notes: 'Confirm exact item qualifies as tableware/kitchenware.' },
  { id: 'hsn_4420', product_label: 'Specified wooden decorative articles', category: 'Decorative Wood', description: 'Wood marquetry, caskets, statuettes and specified decorative articles', hsn_code: '4420', gst_rate: 5, exemption_status: 'concessional', itc_eligibility: 'eligible', verification_status: 'suggested', notification_ref: 'Initial suggested master — verify CBIC Schedule before activation', notes: 'Ordinary furniture does NOT qualify as decorative articles (4420).' },
  { id: 'hsn_4401_firewood', product_label: 'Firewood / fuelwood', category: 'Exempt Wood', description: 'Fuel wood, in logs, in billets, in twigs or similar forms', hsn_code: '4401', gst_rate: 0, exemption_status: 'exempt', itc_eligibility: 'ineligible', verification_status: 'suggested', notification_ref: 'Initial suggested master — verify CBIC Exemption Notification', notes: 'Exempt supply: review common ITC reversal rules u/s 17(2) if mixed with taxable supplies.' },
  { id: 'hsn_4402', product_label: 'Wood charcoal', category: 'Exempt Wood', description: 'Wood charcoal (incl. shell or nut charcoal), agglomerated or not', hsn_code: '4402', gst_rate: 0, exemption_status: 'exempt', itc_eligibility: 'ineligible', verification_status: 'suggested', notification_ref: 'Initial suggested master — verify CBIC Exemption Notification', notes: 'Exempt supply: review common ITC reversal rules u/s 17(2).' },
];

// Separate classification rule warnings (never blindly merge into wood furniture rates)
export const SPECIAL_CLASSIFICATION_ALERTS = [
  { keywords: ['agri', 'agro', 'bagasse', 'wheat straw', 'coir board', 'rice husk', 'agricultural residue'], reason: 'Specified boards made from agricultural residues may attract 5% — verify exact CBIC notification & lab/composition proof before applying.' },
  { keywords: ['bamboo', 'cane', 'rattan', 'बांस', 'बेंत'], reason: 'Bamboo/cane/rattan furniture, flooring or joinery may have specific concessional rates — verify tariff description & notification conditions first.' },
  { keywords: ['mattress', 'गद्दा', 'foam', 'कुशन', 'cushion', 'pillow', 'takia'], reason: 'Mattresses, cushions & foam have their own separate HSN classification (do NOT copy wooden bed HSN 9403).' },
  { keywords: ['upholstery', 'fabric', 'cloth', 'leather', 'rexine', 'कपड़ा', 'रेक्ज़ीन'], reason: 'Upholstery fabrics/leather supplied separately require their own textile/leather HSN classification.' },
  { keywords: ['laminate', 'sunmica', 'mica', 'माइका', 'लैमिनेट', 'edge band', 'pvc'], reason: 'Laminates & PVC sheets supplied separately have their own HSN classification.' },
  { keywords: ['fevicol', 'adhesive', 'glue', 'polish', 'varnish', 'paint', 'thinner', 'sealer', 'पुट्टी', 'पॉलिश', 'पेंट'], reason: 'Adhesives, paints, polish & thinners supplied separately must use their own chemical/coating HSN.' },
  { keywords: ['hinge', 'handle', 'channel', 'screw', 'nail', 'lock', 'fitting', 'hardware', 'कब्जा', 'कील', 'पेंच', 'हैंडल', 'लॉक'], reason: 'Hardware, hinges, screws & fittings supplied separately require their own metal/hardware HSN.' },
  { keywords: ['interior', 'modular kitchen', 'turnkey', 'works contract', 'इंटीरियर', 'किचन'], reason: 'Interior projects / composite works contracts require legal classification review (goods vs service vs works contract) by your Accountant/CA.' },
  { keywords: ['repair', 'polishing', 'refurbish', 'fitting service', 'installation', 'मरम्मत', 'पॉलिश काम', 'इंस्टॉलेशन'], reason: 'Repair, polishing & installation services require applicable service SAC confirmation (not wooden goods HSN).' },
];

export const r2 = (v) => Math.round((Number(v) || 0) * 100) / 100;
const pos = (v) => Math.max(0, r2(v));
const cleanStr = (v, max = 220) => String(v ?? '').trim().slice(0, max);
const escHtml = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[c]));
export const todayIST = () => new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);
const cleanDate = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v || '').trim()) ? String(v).trim() : todayIST());
const genId = (prefix) => `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;

export function fmtInr(v, showPaise = false) {
  const n = Number(v) || 0;
  const abs = Math.abs(n);
  const str = showPaise
    ? abs.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
    : Math.round(abs).toLocaleString('en-IN');
  return `${n < 0 ? '-' : ''}₹${str}`;
}

export function normalizeConfig(raw) {
  const c = raw && typeof raw === 'object' ? raw : {};
  const stateCode = STATE_NAME_MAP[String(c.state_code || '09')] ? String(c.state_code || '09') : '09';
  return {
    legal_name: cleanStr(c.legal_name || 'Rudra Furniture Mart', 160),
    trade_name: cleanStr(c.trade_name || 'Rudra Furniture Mart', 160),
    gstin: cleanStr(c.gstin || '', 15).toUpperCase(),
    state_code: stateCode,
    address: cleanStr(c.address || 'Vishwakarma Nagar, Bataubeer, Shahpur Badlapur, Jaunpur, UP 222125', 260),
    registration_status: ['registered', 'unregistered', 'composition', 'suspended'].includes(c.registration_status) ? c.registration_status : 'unregistered',
    tax_scheme: ['regular', 'composition', 'exempt_only'].includes(c.tax_scheme) ? c.tax_scheme : 'regular',
    filing_frequency: c.filing_frequency === 'quarterly' ? 'quarterly' : 'monthly',
    gst_enabled: Boolean(c.gst_enabled),
    default_tax_mode: c.default_tax_mode === 'exclusive' ? 'exclusive' : 'inclusive',
    default_itc_policy: ['eligible', 'pending', 'ineligible', 'blocked'].includes(c.default_itc_policy) ? c.default_itc_policy : 'pending',
    invoice_prefix: cleanStr(c.invoice_prefix || 'RFM', 16).replace(/[^A-Za-z0-9/-]/g, '') || 'RFM',
    accountant_name: cleanStr(c.accountant_name || '', 120),
    accountant_note: cleanStr(c.accountant_note || '', 260),
    updated_at: String(c.updated_at || ''),
    updated_by: cleanStr(c.updated_by || '', 120),
  };
}

export function buildDefaultHsnEntry(src) {
  const rate = src.exemption_status === 'exempt' || src.exemption_status === 'nil_rated' || src.exemption_status === 'non_gst'
    ? 0
    : Math.max(0, Math.min(40, r2(src.gst_rate ?? 0)));
  return {
    id: cleanStr(src.id || genId('hsn'), 64),
    product_label: cleanStr(src.product_label, 160),
    category: cleanStr(src.category, 80),
    description: cleanStr(src.description, 280),
    hsn_code: cleanStr(src.hsn_code, 8).replace(/\D/g, ''),
    gst_rate: rate,
    cgst_rate: r2(rate / 2),
    sgst_rate: r2(rate / 2),
    igst_rate: rate,
    tax_mode: src.tax_mode === 'exclusive' ? 'exclusive' : 'inclusive',
    applicable_from: src.applicable_from ? cleanDate(src.applicable_from) : '2026-04-01',
    applicable_until: src.applicable_until && /^\d{4}-\d{2}-\d{2}$/.test(src.applicable_until) ? src.applicable_until : '',
    exemption_status: EXEMPTION_STATUSES.some((e) => e.key === src.exemption_status) ? src.exemption_status : 'taxable',
    itc_eligibility: ITC_STATUSES.some((i) => i.key === src.itc_eligibility) ? src.itc_eligibility : 'pending',
    verification_status: VERIFICATION_STATUSES.some((v) => v.key === src.verification_status) ? src.verification_status : 'suggested',
    notification_ref: cleanStr(src.notification_ref, 200),
    notes: cleanStr(src.notes, 280),
    active: src.active !== false,
    verified_by: cleanStr(src.verified_by || '', 120),
    verified_at: String(src.verified_at || ''),
    created_at: String(src.created_at || new Date().toISOString()),
  };
}

export function normalizeGstStore(raw) {
  const s = raw && typeof raw === 'object' ? raw : {};
  const hsnMaster = Array.isArray(s.hsn_master) && s.hsn_master.length
    ? s.hsn_master.map(buildDefaultHsnEntry)
    : INITIAL_HSN_MASTER.map(buildDefaultHsnEntry);
  return {
    version: 1,
    config: normalizeConfig(s.config),
    hsn_master: hsnMaster,
    product_meta: s.product_meta && typeof s.product_meta === 'object' ? { ...s.product_meta } : {},
    purchases: Array.isArray(s.purchases) ? s.purchases : [],
    invoices: Array.isArray(s.invoices) ? s.invoices : [],
    notes: Array.isArray(s.notes) ? s.notes : [],
    audit_log: Array.isArray(s.audit_log) ? s.audit_log : [],
    updated_at: String(s.updated_at || ''),
    updated_by: cleanStr(s.updated_by || '', 120),
  };
}

// ---------- Core GST Calculation Engine ----------
export function isInterStateSupply(sellerStateCode, placeOfSupplyCode) {
  const s = String(sellerStateCode || '09').padStart(2, '0');
  const p = String(placeOfSupplyCode || s).padStart(2, '0');
  return s !== p;
}

export function calculateLineGst({
  quantity = 1,
  unitPrice = 0,
  discount = 0,
  gstRate = 0,
  taxMode = 'inclusive', // 'inclusive' | 'exclusive'
  sellerStateCode = '09',
  placeOfSupplyCode = '09',
  exemptionStatus = 'taxable',
} = {}) {
  const qty = Math.max(0, Number(quantity) || 0);
  const price = Math.max(0, Number(unitPrice) || 0);
  const disc = Math.max(0, Number(discount) || 0);
  const grossBeforeTaxRule = Math.max(0, r2(qty * price - disc));

  const isExemptLike = ['exempt', 'nil_rated', 'non_gst'].includes(exemptionStatus);
  const effectiveRate = isExemptLike ? 0 : Math.max(0, Math.min(40, r2(gstRate)));
  const interState = isInterStateSupply(sellerStateCode, placeOfSupplyCode);

  let taxableValue = grossBeforeTaxRule;
  let totalGst = 0;
  let lineTotal = grossBeforeTaxRule;

  if (effectiveRate > 0) {
    if (taxMode === 'inclusive') {
      taxableValue = r2(grossBeforeTaxRule / (1 + effectiveRate / 100));
      totalGst = r2(grossBeforeTaxRule - taxableValue);
      lineTotal = grossBeforeTaxRule;
    } else {
      taxableValue = grossBeforeTaxRule;
      totalGst = r2((taxableValue * effectiveRate) / 100);
      lineTotal = r2(taxableValue + totalGst);
    }
  }

  let cgstRate = 0;
  let sgstRate = 0;
  let igstRate = 0;
  let cgst = 0;
  let sgst = 0;
  let igst = 0;

  if (effectiveRate > 0) {
    if (interState) {
      igstRate = effectiveRate;
      igst = totalGst;
    } else {
      cgstRate = r2(effectiveRate / 2);
      sgstRate = r2(effectiveRate / 2);
      cgst = r2(totalGst / 2);
      sgst = r2(totalGst - cgst); // Guarantee exact paise match: cgst + sgst === totalGst
    }
  }

  return {
    quantity: qty,
    unit_price: price,
    discount: disc,
    tax_mode: taxMode === 'exclusive' ? 'exclusive' : 'inclusive',
    exemption_status: exemptionStatus || 'taxable',
    is_inter_state: interState,
    gst_rate: effectiveRate,
    cgst_rate: cgstRate,
    sgst_rate: sgstRate,
    igst_rate: igstRate,
    taxable_value: taxableValue,
    cgst,
    sgst,
    igst,
    total_gst: totalGst,
    line_total: lineTotal,
  };
}

export function calculateInvoiceGst({
  lines = [],
  sellerStateCode = '09',
  placeOfSupplyCode = '09',
  transactionType = 'ready_made_furniture',
  deliveryCharge = 0,
  deliveryGstRate = 0,
  deliveryTaxMode = 'inclusive',
} = {}) {
  const txMeta = TX_TYPE_MAP[transactionType] || TX_TYPE_MAP.ready_made_furniture;
  const computedLines = (Array.isArray(lines) ? lines : []).map((ln) => {
    const calc = calculateLineGst({
      quantity: ln.quantity ?? ln.qty ?? 1,
      unitPrice: ln.unit_price ?? ln.rate ?? 0,
      discount: ln.discount ?? 0,
      gstRate: ln.gst_rate ?? 0,
      taxMode: ln.tax_mode || 'inclusive',
      sellerStateCode,
      placeOfSupplyCode,
      exemptionStatus: ln.exemption_status || 'taxable',
    });
    return {
      ...ln,
      hsn_code: cleanStr(ln.hsn_code, 8).replace(/\D/g, ''),
      name: cleanStr(ln.name || ln.product_name || 'Item', 160),
      ...calc,
    };
  });

  const deliv = pos(deliveryCharge);
  let delivCalc = { taxable_value: 0, cgst: 0, sgst: 0, igst: 0, total_gst: 0, line_total: 0 };
  if (deliv > 0) {
    delivCalc = calculateLineGst({
      quantity: 1,
      unitPrice: deliv,
      gstRate: deliveryGstRate,
      taxMode: deliveryTaxMode,
      sellerStateCode,
      placeOfSupplyCode,
      exemptionStatus: deliveryGstRate > 0 ? 'taxable' : 'nil_rated',
    });
  }

  const taxableTotal = r2(computedLines.reduce((s, l) => s + l.taxable_value, 0) + delivCalc.taxable_value);
  const cgstTotal = r2(computedLines.reduce((s, l) => s + l.cgst, 0) + delivCalc.cgst);
  const sgstTotal = r2(computedLines.reduce((s, l) => s + l.sgst, 0) + delivCalc.sgst);
  const igstTotal = r2(computedLines.reduce((s, l) => s + l.igst, 0) + delivCalc.igst);
  const gstTotal = r2(cgstTotal + sgstTotal + igstTotal);
  const grandTotal = r2(computedLines.reduce((s, l) => s + l.line_total, 0) + delivCalc.line_total);

  const hasMissingHsn = computedLines.some((l) => !HSN_RE.test(l.hsn_code) && l.gst_rate > 0);
  const hasUnverifiedLine = computedLines.some((l) => l.verification_status && l.verification_status !== 'verified');
  const needsReview = Boolean(txMeta.reviewRequired || hasMissingHsn || hasUnverifiedLine);

  const reviewReasons = [];
  if (txMeta.reviewRequired) reviewReasons.push(`${txMeta.label}: ${txMeta.note}`);
  if (hasMissingHsn) reviewReasons.push('One or more taxable lines are missing a valid 4–8 digit HSN/SAC code.');
  if (hasUnverifiedLine) reviewReasons.push('One or more items use an unverified/suggested HSN classification.');

  return {
    transaction_type: txMeta.key,
    transaction_label: txMeta.label,
    supply_class: txMeta.supplyClass,
    seller_state_code: String(sellerStateCode || '09').padStart(2, '0'),
    place_of_supply_code: String(placeOfSupplyCode || sellerStateCode || '09').padStart(2, '0'),
    is_inter_state: isInterStateSupply(sellerStateCode, placeOfSupplyCode),
    lines: computedLines,
    delivery_charge: deliv,
    delivery_tax: delivCalc,
    taxable_total: taxableTotal,
    cgst_total: cgstTotal,
    sgst_total: sgstTotal,
    igst_total: igstTotal,
    gst_total: gstTotal,
    grand_total: grandTotal,
    needs_accountant_review: needsReview,
    review_reasons: reviewReasons,
  };
}

// Lookup effective HSN entry from master as of invoiceDate (preserves historical rates!)
export function getEffectiveHsnEntry(hsnMaster = [], hsnCode = '', asOfDate = todayIST()) {
  const code = cleanStr(hsnCode, 8).replace(/\D/g, '');
  if (!code) return null;
  const d = cleanDate(asOfDate);
  const matches = (Array.isArray(hsnMaster) ? hsnMaster : [])
    .filter((h) => h && h.active !== false && String(h.hsn_code) === code)
    .filter((h) => (!h.applicable_from || h.applicable_from <= d) && (!h.applicable_until || h.applicable_until >= d))
    .sort((a, b) => String(b.applicable_from || '').localeCompare(String(a.applicable_from || '')));
  return matches[0] || null;
}

// ---------- Safe HSN / GST Suggestion Engine (NEVER invents HSN codes!) ----------
export function suggestHsnForProduct({ name = '', category = '', material = '', description = '', product_type = '' } = {}, hsnMaster = INITIAL_HSN_MASTER) {
  const hay = `${name} ${category} ${material} ${description} ${product_type}`.toLowerCase();

  // First check special exception / non-wood-blanket alerts
  for (const alert of SPECIAL_CLASSIFICATION_ALERTS) {
    if (alert.keywords.some((kw) => hay.includes(kw))) {
      return {
        matched: false,
        hsn_code: '',
        gst_rate: null,
        exemption_status: 'taxable',
        verification_status: 'pending_review',
        needs_verification: true,
        reason: alert.reason,
      };
    }
  }

  const pick = (id, hsn, rate, ex = 'taxable', reason = '') => {
    const found = (hsnMaster || []).find((x) => x.id === id) || (hsnMaster || []).find((x) => String(x.hsn_code) === hsn && x.active !== false);
    const finalRate = found ? found.gst_rate : rate;
    return {
      matched: true,
      hsn_code: found?.hsn_code || hsn,
      gst_rate: finalRate,
      cgst_rate: r2(finalRate / 2),
      sgst_rate: r2(finalRate / 2),
      igst_rate: finalRate,
      exemption_status: found?.exemption_status || ex,
      itc_eligibility: found?.itc_eligibility || (ex === 'exempt' ? 'ineligible' : 'pending'),
      verification_status: 'suggested',
      needs_verification: true,
      reason: reason || `Suggested from initial HSN master (${found?.product_label || hsn}). Confirm exact tariff description & notification before activating on tax invoices.`,
    };
  };

  if (/charcoal|कोयला/.test(hay)) return pick('hsn_4402', '4402', 0, 'exempt');
  if (/firewood|fuelwood|जलावन/.test(hay)) return pick('hsn_4401_firewood', '4401', 0, 'exempt');
  if (/sawdust|wood\s*chip|wood\s*waste|बुरादा|छीलन/.test(hay)) return pick('hsn_4401_waste', '4401', 5, 'concessional');
  if (/packing|crate|pallet|बॉक्स|पैकिंग/.test(hay)) return pick('hsn_4415', '4415', 5, 'concessional');
  if (/kitchenware|tableware|cutting\s*board|चम्मच|बर्तन|चकला|बेलन/.test(hay)) return pick('hsn_4419', '4419', 5, 'concessional');
  if (/decorative|statuette|showpiece|handicraft|मूर्ति|सजावटी/.test(hay)) return pick('hsn_4420', '4420', 5, 'concessional');
  if (/plywood|block\s*board|प्लाईवुड|प्लाई|ब्लॉकबोर्ड/.test(hay)) return pick('hsn_4412', '4412', 18);
  if (/\bmdf\b|hdf|fibreboard|फाइबरबोर्ड/.test(hay)) return pick('hsn_4411', '4411', 18);
  if (/particle\s*board|\bosb\b/.test(hay)) return pick('hsn_4410', '4410', 18);
  if (/veneer|वीनियर/.test(hay)) return pick('hsn_4408', '4408', 18);
  if (/moulded|shaped\s*wood|beading|मोल्डिंग/.test(hay)) return pick('hsn_4409', '4409', 18);
  if (/sawn|plank|takar|पट्टी|पटरा/.test(hay)) return pick('hsn_4407', '4407', 18);
  if (/raw\s*timber|log|गोल\s*लकड़ी|लट्ठा/.test(hay)) return pick('hsn_4403', '4403', 18);
  if (/door|chaukhat|window|frame|दरवाज़ा|दरवाजा|चौखट|खिड़की|पल्ला|jangla/.test(hay)) return pick('hsn_4418', '4418', 18);
  if (/chair|stool|bench|seat|sofa|कुर्सी|सोफ़ा|सोफा|स्टूल|बेंच/.test(hay)) return pick('hsn_9401', '9401', 18);
  if (/bed|table|wardrobe|almirah|almari|cabinet|dressing|bookshelf|tv\s*unit|desk|diwan|counter|rack|बेड|पलंग|मेज़|टेबल|अलमारी|ड्रेसिंग|दीवान|काउंटर|रैक/.test(hay)) {
    return pick('hsn_9403_main', '9403', 18);
  }
  if (/furniture|फ़र्नीचर|फर्नीचर/.test(hay)) return pick('hsn_9403_other', '9403', 18);

  return {
    matched: false,
    hsn_code: '',
    gst_rate: null,
    exemption_status: 'taxable',
    verification_status: 'pending_review',
    needs_verification: true,
    reason: 'No verified HSN match found — do NOT guess or invent an HSN code. Assign manually or flag for Accountant verification.',
  };
}

// ---------- Role Verification & Supabase Persistence ----------
export async function verifyGstAdmin(sb) {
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
      return { ok: false, email: user.email || '', role, error: 'Only Admin can modify GST settings, HSN master, or approve tax rates.' };
    }
    return { ok: true, email: user.email || '', role };
  } catch (err) {
    return { ok: false, email: '', role: '', error: err?.message || 'Permission check failed' };
  }
}

export async function fetchGstStore(sb) {
  try {
    const { data, error } = await sb
      .from('site_settings')
      .select('value')
      .eq('key', GST_STORE_KEY)
      .maybeSingle();
    if (error || !data?.value) return normalizeGstStore(null);
    return normalizeGstStore(data.value);
  } catch {
    return normalizeGstStore(null);
  }
}

function pushAudit(store, { action, entity, entity_id = '', summary = '', actor = '', before = null, after = null }) {
  const entry = {
    id: genId('gaud'),
    at: new Date().toISOString(),
    actor: cleanStr(actor, 120) || 'admin',
    action: cleanStr(action, 60),
    entity: cleanStr(entity, 40),
    entity_id: cleanStr(entity_id, 80),
    summary: cleanStr(summary, 280),
    before,
    after,
  };
  store.audit_log = [entry, ...(store.audit_log || [])].slice(0, 400);
}

export async function saveGstStore(sb, nextStore, { actorEmail = '', audit = null } = {}) {
  const perm = await verifyGstAdmin(sb);
  if (!perm.ok) return { ok: false, error: perm.error };
  const store = normalizeGstStore(nextStore);
  const nowIso = new Date().toISOString();
  const actor = cleanStr(actorEmail || perm.email, 120) || 'admin';
  store.updated_at = nowIso;
  store.updated_by = actor;
  if (audit) pushAudit(store, { ...audit, actor });
  const { error } = await sb
    .from('site_settings')
    .upsert({ key: GST_STORE_KEY, value: store }, { onConflict: 'key' });
  if (error) return { ok: false, error: error.message || 'Could not save GST data' };
  return { ok: true, store };
}

// Effective-dated HSN rate update: preserves historical record, never alters posted invoices!
export function applyHsnRateRevision(storeRaw, entryInput, { actor = 'admin', createNewVersion = false } = {}) {
  const store = normalizeGstStore(storeRaw);
  const nowIso = new Date().toISOString();
  const effFrom = cleanDate(entryInput.applicable_from);
  const cleanCode = cleanStr(entryInput.hsn_code, 8).replace(/\D/g, '');
  if (!HSN_RE.test(cleanCode)) {
    return { ok: false, error: 'HSN/SAC code must be 4 to 8 numeric digits.' };
  }

  if (createNewVersion && entryInput.id) {
    const idx = store.hsn_master.findIndex((h) => h.id === entryInput.id);
    const prev = idx >= 0 ? store.hsn_master[idx] : null;
    if (prev) {
      // Close old effective window the day before new rate starts (preserves full history)
      const prevEnd = new Date(effFrom + 'T00:00:00Z');
      prevEnd.setUTCDate(prevEnd.getUTCDate() - 1);
      const prevUntil = prevEnd.toISOString().slice(0, 10);
      store.hsn_master[idx] = {
        ...prev,
        applicable_until: prevUntil >= (prev.applicable_from || '2000-01-01') ? prevUntil : prev.applicable_from,
        active: true,
      };
    }
    const created = buildDefaultHsnEntry({
      ...entryInput,
      id: genId('hsn'),
      hsn_code: cleanCode,
      applicable_from: effFrom,
      applicable_until: entryInput.applicable_until || '',
      created_at: nowIso,
      verified_by: entryInput.verification_status === 'verified' ? actor : '',
      verified_at: entryInput.verification_status === 'verified' ? nowIso : '',
    });
    store.hsn_master.unshift(created);
    pushAudit(store, {
      action: 'hsn_rate_revised',
      entity: 'hsn_master',
      entity_id: created.id,
      summary: `Revised HSN ${created.hsn_code} (${created.product_label}) from ${prev?.gst_rate ?? '—'}% to ${created.gst_rate}% effective ${effFrom}. Prior invoices unchanged.`,
      actor,
      before: prev ? { gst_rate: prev.gst_rate, from: prev.applicable_from, notification_ref: prev.notification_ref } : null,
      after: { gst_rate: created.gst_rate, from: created.applicable_from, notification_ref: created.notification_ref, status: created.verification_status },
    });
    return { ok: true, store, entry: created };
  }

  const existingIdx = entryInput.id ? store.hsn_master.findIndex((h) => h.id === entryInput.id) : -1;
  const built = buildDefaultHsnEntry({
    ...entryInput,
    hsn_code: cleanCode,
    applicable_from: effFrom,
    verified_by: entryInput.verification_status === 'verified' ? actor : (entryInput.verified_by || ''),
    verified_at: entryInput.verification_status === 'verified' ? nowIso : (entryInput.verified_at || ''),
  });
  const before = existingIdx >= 0 ? { ...store.hsn_master[existingIdx] } : null;
  if (existingIdx >= 0) store.hsn_master[existingIdx] = built;
  else store.hsn_master.unshift(built);
  pushAudit(store, {
    action: before ? 'hsn_updated' : 'hsn_created',
    entity: 'hsn_master',
    entity_id: built.id,
    summary: `${before ? 'Updated' : 'Added'} HSN ${built.hsn_code} (${built.product_label}) @ ${built.gst_rate}% [${built.verification_status}]`,
    actor,
    before,
    after: { gst_rate: built.gst_rate, status: built.verification_status, notification_ref: built.notification_ref },
  });
  return { ok: true, store, entry: built };
}

// ---------- Purchase GST & ITC Ledger Helper ----------
export function buildPurchaseEntry(input = {}, sellerStateCode = '09') {
  const gstin = cleanStr(input.supplier_gstin, 15).toUpperCase();
  if (gstin && !GSTIN_RE.test(gstin)) {
    return { ok: false, error: 'Invalid Supplier GSTIN format (15 characters).' };
  }
  const hsn = cleanStr(input.hsn_code, 8).replace(/\D/g, '');
  if (hsn && !HSN_RE.test(hsn)) {
    return { ok: false, error: 'HSN code must be 4–8 numeric digits.' };
  }
  const posCode = gstin ? gstin.slice(0, 2) : String(input.supplier_state_code || sellerStateCode || '09');
  const calc = calculateLineGst({
    quantity: 1,
    unitPrice: pos(input.taxable_value),
    gstRate: pos(input.gst_rate),
    taxMode: 'exclusive',
    sellerStateCode,
    placeOfSupplyCode: posCode,
    exemptionStatus: input.exemption_status || 'taxable',
  });
  const useManual = input.use_manual_tax === true;
  const cgst = useManual ? pos(input.cgst) : calc.cgst;
  const sgst = useManual ? pos(input.sgst) : calc.sgst;
  const igst = useManual ? pos(input.igst) : calc.igst;
  const totalTax = r2(cgst + sgst + igst);
  const taxable = pos(input.taxable_value);
  const totalAmt = r2(taxable + totalTax);

  // Never auto-claim ITC solely because GST appears on purchase invoice!
  let itcStatus = ITC_STATUSES.some((s) => s.key === input.itc_eligibility) ? input.itc_eligibility : 'pending';
  if (itcStatus === 'eligible' && !input.statutory_check_confirmed) {
    itcStatus = 'pending';
  }
  const gstr2bStatus = GSTR2B_STATUSES.some((s) => s.key === input.gstr2b_status) ? input.gstr2b_status : 'pending';

  return {
    ok: true,
    entry: {
      id: cleanStr(input.id || genId('pur'), 64),
      supplier_name: cleanStr(input.supplier_name, 140) || 'Supplier',
      supplier_gstin: gstin,
      supplier_state_code: posCode,
      invoice_number: cleanStr(input.invoice_number, 60),
      invoice_date: cleanDate(input.invoice_date),
      hsn_code: hsn,
      description: cleanStr(input.description, 220),
      category: cleanStr(input.category || 'Raw Material', 80),
      project_id: cleanStr(input.project_id || '', 80),
      gst_rate: r2(input.gst_rate),
      taxable_value: taxable,
      cgst,
      sgst,
      igst,
      total_gst: totalTax,
      total_amount: totalAmt,
      itc_eligibility: itcStatus,
      statutory_check_confirmed: Boolean(input.statutory_check_confirmed),
      gstr2b_status: gstr2bStatus,
      gstr2b_note: cleanStr(input.gstr2b_note || '', 180),
      created_at: String(input.created_at || new Date().toISOString()),
    },
  };
}

// ---------- Period Helper (Monthly / Quarterly) ----------
export function periodRange(periodType = 'monthly', periodValue = '') {
  const today = todayIST();
  if (periodType === 'quarterly') {
    // Format: 2026-Q1 (Apr-Jun FY), 2026-Q2 (Jul-Sep), 2026-Q3 (Oct-Dec), 2026-Q4 (Jan-Mar)
    const m = /^(\d{4})-Q([1-4])$/.exec(String(periodValue || ''));
    let fyYear = Number(today.slice(0, 4));
    const curMonth = Number(today.slice(5, 7));
    if (curMonth < 4) fyYear -= 1;
    let q = curMonth >= 4 && curMonth <= 6 ? 1 : curMonth >= 7 && curMonth <= 9 ? 2 : curMonth >= 10 ? 3 : 4;
    if (m) { fyYear = Number(m[1]); q = Number(m[2]); }
    const ranges = {
      1: [`${fyYear}-04-01`, `${fyYear}-06-30`, `Q1 FY${fyYear}-${String(fyYear + 1).slice(2)} (Apr–Jun)`],
      2: [`${fyYear}-07-01`, `${fyYear}-09-30`, `Q2 FY${fyYear}-${String(fyYear + 1).slice(2)} (Jul–Sep)`],
      3: [`${fyYear}-10-01`, `${fyYear}-12-31`, `Q3 FY${fyYear}-${String(fyYear + 1).slice(2)} (Oct–Dec)`],
      4: [`${fyYear + 1}-01-01`, `${fyYear + 1}-03-31`, `Q4 FY${fyYear}-${String(fyYear + 1).slice(2)} (Jan–Mar)`],
    };
    const [from, to, label] = ranges[q];
    return { periodType: 'quarterly', key: `${fyYear}-Q${q}`, from, to, label };
  }
  const ym = /^\d{4}-\d{2}$/.test(String(periodValue || '')) ? String(periodValue) : today.slice(0, 7);
  const [y, mo] = ym.split('-').map(Number);
  const lastDay = new Date(Date.UTC(y, mo, 0)).getUTCDate();
  return {
    periodType: 'monthly',
    key: ym,
    from: `${ym}-01`,
    to: `${ym}-${String(lastDay).padStart(2, '0')}`,
    label: `${ym} (Monthly)`,
  };
}

// ---------- Comprehensive GST Reports & Reconciliation Engine ----------
export function buildGstReports(storeRaw, { periodType = 'monthly', periodValue = '' } = {}) {
  const store = normalizeGstStore(storeRaw);
  const range = periodRange(periodType, periodValue);
  const inRange = (d) => {
    const s = String(d || '').slice(0, 10);
    return s >= range.from && s <= range.to;
  };

  const invoices = (store.invoices || []).filter((inv) => inv && inv.status !== 'void' && inRange(inv.invoice_date));
  const notes = (store.notes || []).filter((nt) => nt && inRange(nt.note_date));
  const purchases = (store.purchases || []).filter((p) => p && inRange(p.invoice_date));

  const noteSign = (nt) => (nt.note_type === 'credit' ? -1 : 1);

  const salesTaxable = r2(
    invoices.reduce((s, i) => s + Number(i.taxable_total || 0), 0) +
    notes.reduce((s, nt) => s + noteSign(nt) * Number(nt.taxable_value || 0), 0)
  );
  const outCgst = r2(
    invoices.reduce((s, i) => s + Number(i.cgst_total || 0), 0) +
    notes.reduce((s, nt) => s + noteSign(nt) * Number(nt.cgst || 0), 0)
  );
  const outSgst = r2(
    invoices.reduce((s, i) => s + Number(i.sgst_total || 0), 0) +
    notes.reduce((s, nt) => s + noteSign(nt) * Number(nt.sgst || 0), 0)
  );
  const outIgst = r2(
    invoices.reduce((s, i) => s + Number(i.igst_total || 0), 0) +
    notes.reduce((s, nt) => s + noteSign(nt) * Number(nt.igst || 0), 0)
  );
  const outputGst = r2(outCgst + outSgst + outIgst);
  const salesInclGst = r2(salesTaxable + outputGst);

  const itcBuckets = {
    eligible: { taxable: 0, cgst: 0, sgst: 0, igst: 0, total: 0, count: 0 },
    pending: { taxable: 0, cgst: 0, sgst: 0, igst: 0, total: 0, count: 0 },
    ineligible: { taxable: 0, cgst: 0, sgst: 0, igst: 0, total: 0, count: 0 },
    blocked: { taxable: 0, cgst: 0, sgst: 0, igst: 0, total: 0, count: 0 },
  };
  const gstr2bCounts = { matched: 0, mismatch: 0, missing_in_2b: 0, pending: 0 };

  for (const p of purchases) {
    const bucketKey = itcBuckets[p.itc_eligibility] ? p.itc_eligibility : 'pending';
    const b = itcBuckets[bucketKey];
    b.taxable = r2(b.taxable + Number(p.taxable_value || 0));
    b.cgst = r2(b.cgst + Number(p.cgst || 0));
    b.sgst = r2(b.sgst + Number(p.sgst || 0));
    b.igst = r2(b.igst + Number(p.igst || 0));
    b.total = r2(b.total + Number(p.total_gst || 0));
    b.count += 1;
    const g2 = gstr2bCounts[p.gstr2b_status] !== undefined ? p.gstr2b_status : 'pending';
    gstr2bCounts[g2] += 1;
  }

  // Only statutory-confirmed & eligible ITC is offset against output tax!
  const eligibleItc = itcBuckets.eligible.total;
  const ineligibleItc = r2(itcBuckets.ineligible.total + itcBuckets.blocked.total);
  const netGstPayable = r2(Math.max(0, outputGst - eligibleItc));
  const excessItcCarry = r2(Math.max(0, eligibleItc - outputGst));

  // HSN-wise & Product-wise summaries
  const hsnMap = new Map();
  const productMap = new Map();
  const projectMap = new Map();

  for (const inv of invoices) {
    const projKey = cleanStr(inv.project_code || inv.project_id || 'Unlinked / Direct Sales', 80);
    if (!projectMap.has(projKey)) projectMap.set(projKey, { project: projKey, invoices: 0, taxable: 0, gst: 0, total: 0 });
    const pr = projectMap.get(projKey);
    pr.invoices += 1;
    pr.taxable = r2(pr.taxable + Number(inv.taxable_total || 0));
    pr.gst = r2(pr.gst + Number(inv.gst_total || 0));
    pr.total = r2(pr.total + Number(inv.grand_total || 0));

    for (const ln of Array.isArray(inv.lines) ? inv.lines : []) {
      const hKey = `${ln.hsn_code || 'UNSET'}|${Number(ln.gst_rate || 0)}`;
      if (!hsnMap.has(hKey)) hsnMap.set(hKey, { hsn_code: ln.hsn_code || 'UNSET', rate: Number(ln.gst_rate || 0), qty: 0, taxable: 0, cgst: 0, sgst: 0, igst: 0, total_gst: 0, total_value: 0 });
      const hm = hsnMap.get(hKey);
      hm.qty = r2(hm.qty + Number(ln.quantity || 0));
      hm.taxable = r2(hm.taxable + Number(ln.taxable_value || 0));
      hm.cgst = r2(hm.cgst + Number(ln.cgst || 0));
      hm.sgst = r2(hm.sgst + Number(ln.sgst || 0));
      hm.igst = r2(hm.igst + Number(ln.igst || 0));
      hm.total_gst = r2(hm.total_gst + Number(ln.total_gst || 0));
      hm.total_value = r2(hm.total_value + Number(ln.line_total || 0));

      const pKey = cleanStr(ln.name || 'Item', 120);
      if (!productMap.has(pKey)) productMap.set(pKey, { product: pKey, hsn_code: ln.hsn_code || '—', qty: 0, taxable: 0, gst: 0, total: 0 });
      const pm = productMap.get(pKey);
      pm.qty = r2(pm.qty + Number(ln.quantity || 0));
      pm.taxable = r2(pm.taxable + Number(ln.taxable_value || 0));
      pm.gst = r2(pm.gst + Number(ln.total_gst || 0));
      pm.total = r2(pm.total + Number(ln.line_total || 0));
    }
  }

  // GSTR-1 Buckets (Preparation only — NEVER marked filed!)
  const b2bInvoices = invoices.filter((i) => GSTIN_RE.test(String(i.customer_gstin || '').toUpperCase()));
  const b2cLarge = invoices.filter((i) => !GSTIN_RE.test(String(i.customer_gstin || '').toUpperCase()) && i.is_inter_state && Number(i.grand_total || 0) > 100000);
  const b2cSmall = invoices.filter((i) => !GSTIN_RE.test(String(i.customer_gstin || '').toUpperCase()) && !(i.is_inter_state && Number(i.grand_total || 0) > 100000));

  return {
    range,
    filing_status: 'PREPARATION_ONLY',
    filing_disclaimer: 'Preparation report only. Not filed on the GST portal — verify with your CA/Accountant before submission.',
    summary: {
      sales_excl_gst: salesTaxable,
      output_cgst: outCgst,
      output_sgst: outSgst,
      output_igst: outIgst,
      gst_collected: outputGst,
      sales_incl_gst: salesInclGst,
      eligible_itc: eligibleItc,
      pending_itc: itcBuckets.pending.total,
      ineligible_itc: itcBuckets.ineligible.total,
      blocked_itc: itcBuckets.blocked.total,
      total_ineligible_itc: ineligibleItc,
      net_gst_payable: netGstPayable,
      excess_itc_carry: excessItcCarry,
      invoice_count: invoices.length,
      review_flagged_count: invoices.filter((i) => i.needs_accountant_review).length,
      purchase_count: purchases.length,
      note_count: notes.length,
    },
    itc_buckets: itcBuckets,
    gstr2b_counts: gstr2bCounts,
    gstr1: {
      b2b: b2bInvoices,
      b2c_large: b2cLarge,
      b2c_small: b2cSmall,
      cdnr: notes,
    },
    gstr3b: {
      outward_taxable: salesTaxable,
      outward_cgst: outCgst,
      outward_sgst: outSgst,
      outward_igst: outIgst,
      eligible_itc_cgst: itcBuckets.eligible.cgst,
      eligible_itc_sgst: itcBuckets.eligible.sgst,
      eligible_itc_igst: itcBuckets.eligible.igst,
      ineligible_itc_total: ineligibleItc,
      net_payable_total: netGstPayable,
      excess_itc_carry: excessItcCarry,
    },
    sales_register: invoices,
    purchase_register: purchases,
    credit_debit_notes: notes,
    hsn_summary: [...hsnMap.values()].sort((a, b) => String(a.hsn_code).localeCompare(String(b.hsn_code))),
    product_summary: [...productMap.values()].sort((a, b) => b.total - a.total),
    project_summary: [...projectMap.values()].sort((a, b) => b.total - a.total),
  };
}

// RFC-4180 CSV builder for CA / GST portal preparation sheets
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

export function buildGstLiabilityBannerHtml(storeRaw, { lang = 'hi', periodType = 'monthly', periodValue = '' } = {}) {
  const rep = buildGstReports(storeRaw, { periodType, periodValue });
  const s = rep.summary;
  const isEn = lang === 'en';
  const cfg = normalizeGstStore(storeRaw).config;
  const statusPill = cfg.gst_enabled && GSTIN_RE.test(cfg.gstin)
    ? (isEn ? `✅ GST Active · ${escHtml(cfg.gstin)}` : `✅ GST चालू · ${escHtml(cfg.gstin)}`)
    : (isEn ? '⚠️ Setup / Verify GSTIN' : '⚠️ GSTIN जाँच बाक़ी');
  return `
    <div class="cap-banner gst-strip">
      <div class="cap-banner-head">
        <span class="cap-banner-title">🧾 ${isEn ? `GST Liability (${rep.range.key})` : `GST हिसाब (${rep.range.key}) — राजस्व से अलग`}</span>
        <span class="cap-banner-lock">${statusPill}</span>
      </div>
      <div class="cap-banner-grid">
        <div class="cap-cell">
          <small>${isEn ? 'Sales excl. GST' : 'बिक्री (GST रहित)'}</small>
          <b class="num">${fmtInr(s.sales_excl_gst)}</b>
        </div>
        <div class="cap-cell is-warn">
          <small>${isEn ? 'GST Collected (Output)' : 'GST वसूला (Output)'}</small>
          <b class="num">${fmtInr(s.gst_collected)}</b>
        </div>
        <div class="cap-cell is-ok">
          <small>${isEn ? 'Eligible ITC' : 'पात्र ITC'}</small>
          <b class="num">${fmtInr(s.eligible_itc)}</b>
        </div>
        <div class="cap-cell is-hero ${s.net_gst_payable > 0 ? 'is-bad' : 'is-ok'}">
          <small>${isEn ? 'Net GST Payable' : 'शुद्ध देय GST'}</small>
          <b class="num">${fmtInr(s.net_gst_payable)}</b>
        </div>
      </div>
      <div class="cap-banner-foot">
        <span>${isEn ? `Sales incl. GST: ${fmtInr(s.sales_incl_gst)} · Ineligible/Blocked ITC: ${fmtInr(s.total_ineligible_itc)} · Pending ITC: ${fmtInr(s.pending_itc)}` : `कुल बिक्री (GST सहित): ${fmtInr(s.sales_incl_gst)} · अपात्र/ब्लॉक ITC: ${fmtInr(s.total_ineligible_itc)} · जाँच बाक़ी ITC: ${fmtInr(s.pending_itc)}`}</span>
        <span>${isEn ? 'Preparation only (Not filed)' : 'तैयारी रिपोर्ट (फ़ाइल नहीं हुई)'}</span>
      </div>
    </div>
  `;
}
