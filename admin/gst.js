// Rudra Furniture Mart — Admin GST, HSN Classification, Purchase ITC, Returns & Reconciliation Console
// Mounted inside #sec-gst in /admin/index.html. Powered by /shared/gst.js (single source of truth).
import { sb } from './sb.js?v=1';
import { broadcastRwCrossTab } from '../shared/rw-live.js?v=7';
import {
  INDIA_STATES,
  STATE_NAME_MAP,
  GSTIN_RE,
  HSN_RE,
  TRANSACTION_TYPES,
  TX_TYPE_MAP,
  PRODUCT_TYPES,
  UNIT_OPTIONS,
  EXEMPTION_STATUSES,
  ITC_STATUSES,
  GSTR2B_STATUSES,
  VERIFICATION_STATUSES,
  normalizeGstStore,
  fetchGstStore,
  saveGstStore,
  applyHsnRateRevision,
  buildPurchaseEntry,
  calculateInvoiceGst,
  suggestHsnForProduct,
  buildGstReports,
  getEffectiveHsnEntry,
  toCsv,
  fmtInr,
  r2,
  todayIST,
} from '../shared/gst.js?v=1';

const host = document.getElementById('sec-gst');
const dash = document.getElementById('dashboard');
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

let store = normalizeGstStore(null);
let products = [];
let orders = [];
let projects = [];
let activeTab = 'reports'; // 'reports' | 'hsn' | 'products' | 'invoices' | 'purchases' | 'notes' | 'config'
let reportSub = 'gstr1'; // 'gstr1' | 'gstr3b' | 'gstr2b' | 'hsn' | 'product' | 'project' | 'sales' | 'purchase' | 'input' | 'output' | 'notes'
let periodType = 'monthly';
let periodValue = todayIST().slice(0, 7);
let actorEmail = '';
let statusMsg = '';
let statusOk = true;
let loaded = false;
let prodSearch = '';
let hsnSearch = '';
let editHsnId = '';
let reviseMode = false;
let draftLines = [];
let previewInvoiceHtml = '';

function notify(msg, ok = true) {
  statusMsg = msg;
  statusOk = ok;
  const el = host?.querySelector('#gst-flash');
  if (el) {
    el.textContent = msg;
    el.className = `gst-flash ${ok ? 'is-ok' : 'is-err'}`;
    el.hidden = !msg;
  }
}

function broadcastGstChange() {
  try {
    const ev = { type: 'rw:gst', source: 'admin', ts: Date.now() };
    window.dispatchEvent(new CustomEvent('rfm:gst-changed', { detail: ev }));
    broadcastRwCrossTab(ev);
  } catch { /* non-blocking */ }
}

function downloadCsv(filename, csvText) {
  const blob = new Blob(['\uFEFF' + csvText], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function loadAll() {
  if (!host) return;
  const [st, prodRes, ordRes, projRes, sessRes] = await Promise.all([
    fetchGstStore(sb),
    sb.from('products').select('id,name,category_id,material,description,price,is_active,categories(name)').order('name').limit(500),
    sb.from('orders').select('id,order_number,customer_name,phone,city,state,total,delivery_charge,discount,status,payment_status,created_at,order_items(product_name,quantity,unit_price,line_total)').order('created_at', { ascending: false }).limit(300),
    sb.from('projects').select('id,project_code,project_name,customer_name').order('created_at', { ascending: false }).limit(200),
    sb.auth.getSession(),
  ]);
  store = st;
  products = prodRes?.data || [];
  orders = ordRes?.data || [];
  projects = projRes?.data || [];
  actorEmail = sessRes?.data?.session?.user?.email || '';
  periodType = store.config.filing_frequency || 'monthly';
  if (periodType === 'quarterly' && !/Q[1-4]/.test(periodValue)) {
    const now = todayIST();
    const y = Number(now.slice(0, 4)) - (Number(now.slice(5, 7)) < 4 ? 1 : 0);
    const m = Number(now.slice(5, 7));
    const q = m >= 4 && m <= 6 ? 1 : m >= 7 && m <= 9 ? 2 : m >= 10 ? 3 : 4;
    periodValue = `${y}-Q${q}`;
  }
  if (!draftLines.length) {
    draftLines = [{ name: '', hsn_code: '', quantity: 1, unit_price: '', discount: 0, gst_rate: 18, tax_mode: store.config.default_tax_mode || 'inclusive', exemption_status: 'taxable', verification_status: 'suggested' }];
  }
  loaded = true;
  render();
}

function verBadge(st) {
  if (st === 'verified') return '<span class="gst-badge is-ok">✅ Verified</span>';
  if (st === 'pending_review') return '<span class="gst-badge is-warn">🔎 Review Req.</span>';
  return '<span class="gst-badge is-muted">💡 Suggested</span>';
}

function itcBadge(st) {
  if (st === 'eligible') return '<span class="gst-badge is-ok">Eligible</span>';
  if (st === 'blocked') return '<span class="gst-badge is-err">Blocked 17(5)</span>';
  if (st === 'ineligible') return '<span class="gst-badge is-err">Ineligible</span>';
  return '<span class="gst-badge is-warn">Pending</span>';
}

function g2bBadge(st) {
  if (st === 'matched') return '<span class="gst-badge is-ok">Matched 2B</span>';
  if (st === 'mismatch') return '<span class="gst-badge is-warn">Mismatch</span>';
  if (st === 'missing_in_2b') return '<span class="gst-badge is-err">Missing in 2B</span>';
  return '<span class="gst-badge is-muted">Pending</span>';
}

function renderReportsTab() {
  const rep = buildGstReports(store, { periodType, periodValue });
  const s = rep.summary;
  const subTabs = [
    ['gstr1', 'GSTR-1 Prep'],
    ['gstr3b', 'GSTR-3B Prep'],
    ['gstr2b', 'GSTR-2B Recon'],
    ['hsn', 'HSN Summary'],
    ['product', 'Product GST'],
    ['project', 'Project GST'],
    ['sales', 'Sales Register'],
    ['purchase', 'Purchase Register'],
    ['input', 'Input GST'],
    ['output', 'Output GST'],
    ['notes', 'Credit/Debit Notes'],
  ];

  let tableHtml = '';
  if (reportSub === 'gstr1') {
    tableHtml = `
      <div class="gst-mini-kpis">
        <div><small>B2B Invoices</small><b>${rep.gstr1.b2b.length}</b></div>
        <div><small>B2C Large (&gt;1L Inter-state)</small><b>${rep.gstr1.b2c_large.length}</b></div>
        <div><small>B2C Small</small><b>${rep.gstr1.b2c_small.length}</b></div>
        <div><small>CDNR / Notes</small><b>${rep.gstr1.cdnr.length}</b></div>
      </div>
      <div class="gst-table-wrap"><table class="gst-table">
        <thead><tr><th>Invoice</th><th>Date</th><th>Customer</th><th>Bucket</th><th>POS</th><th>Taxable</th><th>CGST</th><th>SGST</th><th>IGST</th><th>Total</th><th>Status</th></tr></thead>
        <tbody>${rep.sales_register.length ? rep.sales_register.map((i) => {
          const isB2b = GSTIN_RE.test(String(i.customer_gstin || '').toUpperCase());
          const isB2cl = !isB2b && i.is_inter_state && Number(i.grand_total) > 100000;
          return `<tr>
            <td><b>${esc(i.invoice_number)}</b></td>
            <td>${esc(i.invoice_date)}</td>
            <td>${esc(i.customer_name)}${i.customer_gstin ? `<br><small>${esc(i.customer_gstin)}</small>` : ''}</td>
            <td>${isB2b ? 'B2B' : isB2cl ? 'B2CL' : 'B2CS'}</td>
            <td>${esc(i.place_of_supply_code)}</td>
            <td class="num">${fmtInr(i.taxable_total, true)}</td>
            <td class="num">${fmtInr(i.cgst_total, true)}</td>
            <td class="num">${fmtInr(i.sgst_total, true)}</td>
            <td class="num">${fmtInr(i.igst_total, true)}</td>
            <td class="num"><b>${fmtInr(i.grand_total, true)}</b></td>
            <td>${i.needs_accountant_review ? '<span class="gst-badge is-warn">Review</span>' : '<span class="gst-badge is-ok">OK</span>'}</td>
          </tr>`;
        }).join('') : '<tr><td colspan="11" class="gst-empty-cell">No sales tax invoices in this period yet.</td></tr>'}</tbody>
      </table></div>`;
  } else if (reportSub === 'gstr3b') {
    const g3 = rep.gstr3b;
    tableHtml = `
      <div class="gst-table-wrap"><table class="gst-table">
        <thead><tr><th>GSTR-3B Section</th><th>Taxable Value</th><th>IGST</th><th>CGST</th><th>SGST</th><th>Total Tax</th></tr></thead>
        <tbody>
          <tr><td><b>3.1 Outward Taxable Supplies</b> (net of CN/DN)</td><td class="num">${fmtInr(g3.outward_taxable, true)}</td><td class="num">${fmtInr(g3.outward_igst, true)}</td><td class="num">${fmtInr(g3.outward_cgst, true)}</td><td class="num">${fmtInr(g3.outward_sgst, true)}</td><td class="num"><b>${fmtInr(s.gst_collected, true)}</b></td></tr>
          <tr><td><b>4(A) Eligible ITC Available</b> (statutory confirmed)</td><td class="num">${fmtInr(rep.itc_buckets.eligible.taxable, true)}</td><td class="num">${fmtInr(g3.eligible_itc_igst, true)}</td><td class="num">${fmtInr(g3.eligible_itc_cgst, true)}</td><td class="num">${fmtInr(g3.eligible_itc_sgst, true)}</td><td class="num gst-ok"><b>${fmtInr(s.eligible_itc, true)}</b></td></tr>
          <tr><td><b>4(D) Ineligible / Blocked ITC u/s 17(5)</b></td><td class="num">${fmtInr(r2(rep.itc_buckets.ineligible.taxable + rep.itc_buckets.blocked.taxable), true)}</td><td class="num">${fmtInr(r2(rep.itc_buckets.ineligible.igst + rep.itc_buckets.blocked.igst), true)}</td><td class="num">${fmtInr(r2(rep.itc_buckets.ineligible.cgst + rep.itc_buckets.blocked.cgst), true)}</td><td class="num">${fmtInr(r2(rep.itc_buckets.ineligible.sgst + rep.itc_buckets.blocked.sgst), true)}</td><td class="num gst-err">${fmtInr(s.total_ineligible_itc, true)}</td></tr>
          <tr><td><b>Pending ITC Verification</b> (not claimed)</td><td class="num">${fmtInr(rep.itc_buckets.pending.taxable, true)}</td><td class="num">${fmtInr(rep.itc_buckets.pending.igst, true)}</td><td class="num">${fmtInr(rep.itc_buckets.pending.cgst, true)}</td><td class="num">${fmtInr(rep.itc_buckets.pending.sgst, true)}</td><td class="num">${fmtInr(s.pending_itc, true)}</td></tr>
          <tr class="gst-total-row"><td colspan="5"><b>Net Cash GST Payable (Output − Eligible ITC)</b>${s.excess_itc_carry > 0 ? ` · Excess ITC carry-forward: ${fmtInr(s.excess_itc_carry, true)}` : ''}</td><td class="num"><b>${fmtInr(s.net_gst_payable, true)}</b></td></tr>
        </tbody>
      </table></div>`;
  } else if (reportSub === 'gstr2b') {
    tableHtml = `
      <div class="gst-mini-kpis">
        <div><small>Matched in 2B</small><b class="gst-ok">${rep.gstr2b_counts.matched}</b></div>
        <div><small>Mismatch</small><b class="gst-warn">${rep.gstr2b_counts.mismatch}</b></div>
        <div><small>Missing in 2B</small><b class="gst-err">${rep.gstr2b_counts.missing_in_2b}</b></div>
        <div><small>Pending Check</small><b>${rep.gstr2b_counts.pending}</b></div>
      </div>
      <div class="gst-table-wrap"><table class="gst-table">
        <thead><tr><th>Date</th><th>Supplier</th><th>GSTIN</th><th>Inv #</th><th>HSN</th><th>Total GST</th><th>ITC Class</th><th>2B Status</th></tr></thead>
        <tbody>${rep.purchase_register.length ? rep.purchase_register.map((p) => `<tr>
          <td>${esc(p.invoice_date)}</td><td>${esc(p.supplier_name)}</td><td>${esc(p.supplier_gstin || '—')}</td>
          <td>${esc(p.invoice_number)}</td><td>${esc(p.hsn_code || '—')}</td>
          <td class="num"><b>${fmtInr(p.total_gst, true)}</b></td>
          <td>${itcBadge(p.itc_eligibility)}</td><td>${g2bBadge(p.gstr2b_status)}</td>
        </tr>`).join('') : '<tr><td colspan="8" class="gst-empty-cell">No supplier purchases logged in this period.</td></tr>'}</tbody>
      </table></div>`;
  } else if (reportSub === 'hsn') {
    tableHtml = `<div class="gst-table-wrap"><table class="gst-table">
      <thead><tr><th>HSN/SAC</th><th>Rate %</th><th>Qty</th><th>Taxable Value</th><th>CGST</th><th>SGST</th><th>IGST</th><th>Total GST</th><th>Total Value</th></tr></thead>
      <tbody>${rep.hsn_summary.length ? rep.hsn_summary.map((h) => `<tr>
        <td><b>${esc(h.hsn_code)}</b></td><td class="num">${h.rate}%</td><td class="num">${h.qty}</td>
        <td class="num">${fmtInr(h.taxable, true)}</td><td class="num">${fmtInr(h.cgst, true)}</td>
        <td class="num">${fmtInr(h.sgst, true)}</td><td class="num">${fmtInr(h.igst, true)}</td>
        <td class="num"><b>${fmtInr(h.total_gst, true)}</b></td><td class="num"><b>${fmtInr(h.total_value, true)}</b></td>
      </tr>`).join('') : '<tr><td colspan="9" class="gst-empty-cell">No HSN data in this period.</td></tr>'}</tbody>
    </table></div>`;
  } else if (reportSub === 'product') {
    tableHtml = `<div class="gst-table-wrap"><table class="gst-table">
      <thead><tr><th>Product</th><th>HSN</th><th>Qty</th><th>Sales excl. GST</th><th>GST Collected</th><th>Sales incl. GST</th></tr></thead>
      <tbody>${rep.product_summary.length ? rep.product_summary.map((p) => `<tr>
        <td><b>${esc(p.product)}</b></td><td>${esc(p.hsn_code)}</td><td class="num">${p.qty}</td>
        <td class="num">${fmtInr(p.taxable, true)}</td><td class="num">${fmtInr(p.gst, true)}</td><td class="num"><b>${fmtInr(p.total, true)}</b></td>
      </tr>`).join('') : '<tr><td colspan="6" class="gst-empty-cell">No product GST data in this period.</td></tr>'}</tbody>
    </table></div>`;
  } else if (reportSub === 'project') {
    tableHtml = `<div class="gst-table-wrap"><table class="gst-table">
      <thead><tr><th>Project / Group</th><th>Invoices</th><th>Taxable Value</th><th>GST</th><th>Total incl. GST</th></tr></thead>
      <tbody>${rep.project_summary.length ? rep.project_summary.map((p) => `<tr>
        <td><b>${esc(p.project)}</b></td><td class="num">${p.invoices}</td>
        <td class="num">${fmtInr(p.taxable, true)}</td><td class="num">${fmtInr(p.gst, true)}</td><td class="num"><b>${fmtInr(p.total, true)}</b></td>
      </tr>`).join('') : '<tr><td colspan="5" class="gst-empty-cell">No project-linked GST invoices in this period.</td></tr>'}</tbody>
    </table></div>`;
  } else if (reportSub === 'sales' || reportSub === 'output') {
    tableHtml = `<div class="gst-table-wrap"><table class="gst-table">
      <thead><tr><th>Inv #</th><th>Date</th><th>Tx Type</th><th>Customer</th><th>Taxable</th><th>CGST</th><th>SGST</th><th>IGST</th><th>Total GST</th><th>Grand Total</th></tr></thead>
      <tbody>${rep.sales_register.length ? rep.sales_register.map((i) => `<tr>
        <td><b>${esc(i.invoice_number)}</b></td><td>${esc(i.invoice_date)}</td><td>${esc(TX_TYPE_MAP[i.transaction_type]?.label || i.transaction_type)}</td>
        <td>${esc(i.customer_name)}</td><td class="num">${fmtInr(i.taxable_total, true)}</td>
        <td class="num">${fmtInr(i.cgst_total, true)}</td><td class="num">${fmtInr(i.sgst_total, true)}</td><td class="num">${fmtInr(i.igst_total, true)}</td>
        <td class="num"><b>${fmtInr(i.gst_total, true)}</b></td><td class="num"><b>${fmtInr(i.grand_total, true)}</b></td>
      </tr>`).join('') : '<tr><td colspan="10" class="gst-empty-cell">No sales tax invoices in this period.</td></tr>'}</tbody>
    </table></div>`;
  } else if (reportSub === 'purchase' || reportSub === 'input') {
    tableHtml = `<div class="gst-table-wrap"><table class="gst-table">
      <thead><tr><th>Inv #</th><th>Date</th><th>Supplier</th><th>GSTIN</th><th>HSN</th><th>Taxable</th><th>CGST</th><th>SGST</th><th>IGST</th><th>Total</th><th>ITC</th></tr></thead>
      <tbody>${rep.purchase_register.length ? rep.purchase_register.map((p) => `<tr>
        <td><b>${esc(p.invoice_number)}</b></td><td>${esc(p.invoice_date)}</td><td>${esc(p.supplier_name)}</td>
        <td>${esc(p.supplier_gstin || '—')}</td><td>${esc(p.hsn_code || '—')}</td>
        <td class="num">${fmtInr(p.taxable_value, true)}</td><td class="num">${fmtInr(p.cgst, true)}</td>
        <td class="num">${fmtInr(p.sgst, true)}</td><td class="num">${fmtInr(p.igst, true)}</td>
        <td class="num"><b>${fmtInr(p.total_amount, true)}</b></td><td>${itcBadge(p.itc_eligibility)}</td>
      </tr>`).join('') : '<tr><td colspan="11" class="gst-empty-cell">No supplier purchases logged in this period.</td></tr>'}</tbody>
    </table></div>`;
  } else {
    tableHtml = `<div class="gst-table-wrap"><table class="gst-table">
      <thead><tr><th>Note #</th><th>Type</th><th>Date</th><th>Original Inv #</th><th>Reason</th><th>Taxable</th><th>CGST</th><th>SGST</th><th>IGST</th><th>Total</th></tr></thead>
      <tbody>${rep.credit_debit_notes.length ? rep.credit_debit_notes.map((nt) => `<tr>
        <td><b>${esc(nt.note_number)}</b></td><td>${nt.note_type === 'credit' ? 'Credit Note' : 'Debit Note'}</td>
        <td>${esc(nt.note_date)}</td><td>${esc(nt.original_invoice_number)}</td><td>${esc(nt.reason)}</td>
        <td class="num">${fmtInr(nt.taxable_value, true)}</td><td class="num">${fmtInr(nt.cgst, true)}</td>
        <td class="num">${fmtInr(nt.sgst, true)}</td><td class="num">${fmtInr(nt.igst, true)}</td><td class="num"><b>${fmtInr(nt.total_amount, true)}</b></td>
      </tr>`).join('') : '<tr><td colspan="10" class="gst-empty-cell">No Credit or Debit Notes in this period.</td></tr>'}</tbody>
    </table></div>`;
  }

  const fyStart = Number(todayIST().slice(0, 4)) - (Number(todayIST().slice(5, 7)) < 4 ? 1 : 0);
  const qOpts = [fyStart - 1, fyStart].flatMap((y) => [1, 2, 3, 4].map((q) => `${y}-Q${q}`));

  return `
    <div class="gst-disclaimer">
      ℹ️ <b>Preparation Report Only — Not Filed.</b> Return status is never marked "filed" until an authorized GST filing integration confirms submission.
      GST amounts are kept separate from business revenue and expenses.
    </div>
    <div class="gst-period-bar">
      <select id="gst-period-type">
        <option value="monthly" ${periodType === 'monthly' ? 'selected' : ''}>Monthly</option>
        <option value="quarterly" ${periodType === 'quarterly' ? 'selected' : ''}>Quarterly (FY)</option>
      </select>
      ${periodType === 'monthly'
        ? `<input type="month" id="gst-period-val" value="${esc(periodValue.slice(0, 7))}">`
        : `<select id="gst-period-val">${qOpts.map((q) => `<option value="${q}" ${periodValue === q ? 'selected' : ''}>${q}</option>`).join('')}</select>`}
      <button type="button" class="secondary-btn" id="gst-export-csv">📥 Export ${esc(reportSub.toUpperCase())} CSV</button>
    </div>
    <div class="gst-kpis">
      <div class="gst-kpi"><small>Sales excl. GST</small><strong>${fmtInr(s.sales_excl_gst, true)}</strong><span>${s.invoice_count} invoice(s)</span></div>
      <div class="gst-kpi is-warn"><small>GST Collected (Output)</small><strong>${fmtInr(s.gst_collected, true)}</strong><span>CGST ${fmtInr(s.output_cgst)} · SGST ${fmtInr(s.output_sgst)} · IGST ${fmtInr(s.output_igst)}</span></div>
      <div class="gst-kpi"><small>Sales incl. GST</small><strong>${fmtInr(s.sales_incl_gst, true)}</strong><span>${s.review_flagged_count ? `⚠️ ${s.review_flagged_count} flagged for review` : 'All clear'}</span></div>
      <div class="gst-kpi is-ok"><small>Eligible ITC</small><strong>${fmtInr(s.eligible_itc, true)}</strong><span>Pending: ${fmtInr(s.pending_itc)}</span></div>
      <div class="gst-kpi is-err"><small>Ineligible / Blocked ITC</small><strong>${fmtInr(s.total_ineligible_itc, true)}</strong><span>Inelig ${fmtInr(s.ineligible_itc)} · 17(5) ${fmtInr(s.blocked_itc)}</span></div>
      <div class="gst-kpi ${s.net_gst_payable > 0 ? 'is-err' : 'is-ok'}"><small>Net GST Payable</small><strong>${fmtInr(s.net_gst_payable, true)}</strong><span>${s.excess_itc_carry > 0 ? `Excess ITC: ${fmtInr(s.excess_itc_carry)}` : rep.range.label}</span></div>
    </div>
    <div class="gst-subtabs">
      ${subTabs.map(([k, lbl]) => `<button type="button" data-gst-sub="${k}" class="${reportSub === k ? 'is-on' : ''}">${lbl}</button>`).join('')}
    </div>
    ${tableHtml}
  `;
}

function renderHsnTab() {
  const q = hsnSearch.trim().toLowerCase();
  const list = (store.hsn_master || []).filter((h) => !q || `${h.product_label} ${h.hsn_code} ${h.category} ${h.description}`.toLowerCase().includes(q));
  const editing = editHsnId ? store.hsn_master.find((h) => h.id === editHsnId) : null;

  return `
    <div class="gst-disclaimer">
      ⚠️ <b>Classification Safety:</b> Initial 17 HSN rows are starting suggestions — verify against current CBIC notifications &amp; tariff descriptions before activating. Never apply a blanket wood rate to bamboo/cane/rattan, agri-residue boards, mattresses, cushions, laminates, adhesives, hardware, or composite works.
    </div>
    <div class="gst-card">
      <h3>${editing ? (reviseMode ? `🕒 Revise Effective-Dated Rate · HSN ${esc(editing.hsn_code)}` : `✏️ Edit HSN Entry · ${esc(editing.hsn_code)}`) : '➕ Add New HSN / SAC Classification'}</h3>
      <form id="gst-hsn-form" class="gst-form-grid">
        <input type="hidden" name="id" value="${esc(editing?.id || '')}">
        <label>Product / Supply Label<input name="product_label" required value="${esc(editing?.product_label || '')}" placeholder="e.g. Wooden beds, tables and wardrobes"></label>
        <label>Category<input name="category" value="${esc(editing?.category || '')}" placeholder="e.g. Wooden Furniture"></label>
        <label>HSN / SAC Code (4–8 digits)<input name="hsn_code" required pattern="[0-9]{4,8}" value="${esc(editing?.hsn_code || '')}" placeholder="e.g. 9403"></label>
        <label>GST Rate %<input name="gst_rate" type="number" step="0.25" min="0" max="40" value="${esc(editing?.gst_rate ?? 18)}"></label>
        <label>Exemption / Concession<select name="exemption_status">${EXEMPTION_STATUSES.map((e) => `<option value="${e.key}" ${editing?.exemption_status === e.key ? 'selected' : ''}>${e.label}</option>`).join('')}</select></label>
        <label>ITC Eligibility<select name="itc_eligibility">${ITC_STATUSES.map((e) => `<option value="${e.key}" ${editing?.itc_eligibility === e.key ? 'selected' : ''}>${e.label}</option>`).join('')}</select></label>
        <label>Tax Mode<select name="tax_mode"><option value="inclusive" ${editing?.tax_mode !== 'exclusive' ? 'selected' : ''}>Tax-inclusive</option><option value="exclusive" ${editing?.tax_mode === 'exclusive' ? 'selected' : ''}>Tax-exclusive</option></select></label>
        <label>Applicable From<input name="applicable_from" type="date" value="${esc(reviseMode ? todayIST() : (editing?.applicable_from || '2026-04-01'))}" required></label>
        <label>Applicable Until (optional)<input name="applicable_until" type="date" value="${esc(reviseMode ? '' : (editing?.applicable_until || ''))}"></label>
        <label>Verification Status<select name="verification_status">${VERIFICATION_STATUSES.map((v) => `<option value="${v.key}" ${editing?.verification_status === v.key ? 'selected' : ''}>${v.label}</option>`).join('')}</select></label>
        <label class="gst-wide">CBIC Notification Reference (dated)<input name="notification_ref" value="${esc(editing?.notification_ref || '')}" placeholder="e.g. Notification No. 01/2017-CT(Rate) as amended dated …"></label>
        <label class="gst-wide">Description / Tariff Notes<input name="description" value="${esc(editing?.description || '')}" placeholder="Exact tariff description or exception notes"></label>
        <div class="gst-wide gst-row-btns">
          <button type="submit" class="primary-btn">${reviseMode ? '🕒 Save New Rate Version (Keep History)' : '💾 Save HSN Classification'}</button>
          ${editing ? '<button type="button" class="secondary-btn" id="gst-hsn-cancel">Cancel</button>' : ''}
        </div>
      </form>
    </div>
    <div class="gst-period-bar">
      <input type="search" id="gst-hsn-search" value="${esc(hsnSearch)}" placeholder="Search HSN code, product or category…">
    </div>
    <div class="gst-table-wrap"><table class="gst-table">
      <thead><tr><th>Product / Tariff Item</th><th>HSN</th><th>Rate (C+S / I)</th><th>Effective</th><th>Exemption</th><th>ITC</th><th>Status</th><th>Actions</th></tr></thead>
      <tbody>${list.map((h) => `<tr>
        <td><b>${esc(h.product_label)}</b><br><small>${esc(h.category)}${h.notification_ref ? ` · ${esc(h.notification_ref)}` : ''}</small>${h.notes ? `<br><small class="gst-warn">${esc(h.notes)}</small>` : ''}</td>
        <td><b>${esc(h.hsn_code)}</b></td>
        <td class="num"><b>${h.gst_rate}%</b><br><small>${h.cgst_rate}+${h.sgst_rate} / ${h.igst_rate}</small></td>
        <td><small>${esc(h.applicable_from || '—')}${h.applicable_until ? `<br>to ${esc(h.applicable_until)}` : ' → open'}</small></td>
        <td>${esc(h.exemption_status)}</td>
        <td>${itcBadge(h.itc_eligibility)}</td>
        <td>${verBadge(h.verification_status)}</td>
        <td class="gst-act-col">
          ${h.verification_status !== 'verified' ? `<button type="button" class="gst-sm-btn is-ok" data-hsn-verify="${esc(h.id)}">✓ Verify</button>` : ''}
          <button type="button" class="gst-sm-btn" data-hsn-edit="${esc(h.id)}">Edit</button>
          <button type="button" class="gst-sm-btn is-warn" data-hsn-revise="${esc(h.id)}">Revise Rate</button>
        </td>
      </tr>`).join('')}</tbody>
    </table></div>
  `;
}

function renderProductsTab() {
  const q = prodSearch.trim().toLowerCase();
  const list = products.filter((p) => !q || `${p.name} ${p.categories?.name || ''} ${p.material || ''}`.toLowerCase().includes(q));
  return `
    <div class="gst-disclaimer">
      ℹ️ Directly linked to your existing <b>Products</b> catalogue (no duplicate product database). Use <b>Suggest</b> for an initial HSN/GST recommendation, then confirm &amp; mark <b>Verified</b> before using on a Tax Invoice.
    </div>
    <div class="gst-period-bar">
      <input type="search" id="gst-prod-search" value="${esc(prodSearch)}" placeholder="Search products by name, category or material…">
    </div>
    <div class="gst-table-wrap"><table class="gst-table">
      <thead><tr><th>Product (Existing Master)</th><th>Type &amp; Unit</th><th>Cost / Sell ₹</th><th>HSN</th><th>GST % &amp; Mode</th><th>ITC</th><th>Status</th><th>Save</th></tr></thead>
      <tbody>${list.length ? list.map((p) => {
        const pm = store.product_meta?.[p.id] || {};
        return `<tr data-pm-row="${esc(p.id)}">
          <td><b>${esc(p.name)}</b><br><small>${esc(p.categories?.name || '—')} · ${esc(pm.material_type || p.material || '—')}</small>${pm.suggestion_note ? `<br><small class="gst-warn">${esc(pm.suggestion_note)}</small>` : ''}</td>
          <td>
            <select data-pm="product_type" class="gst-in-sm">${PRODUCT_TYPES.map((t) => `<option value="${t.key}" ${(pm.product_type || 'finished_goods') === t.key ? 'selected' : ''}>${t.label.split(' ')[0]}</option>`).join('')}</select>
            <select data-pm="unit_of_measure" class="gst-in-sm">${UNIT_OPTIONS.map((u) => `<option value="${u}" ${(pm.unit_of_measure || 'NOS') === u ? 'selected' : ''}>${u}</option>`).join('')}</select>
          </td>
          <td>
            <input data-pm="purchase_price" type="number" min="0" step="1" class="gst-in-sm" value="${esc(pm.purchase_price ?? '')}" placeholder="Buy ₹">
            <input data-pm="manufacturing_cost" type="number" min="0" step="1" class="gst-in-sm" value="${esc(pm.manufacturing_cost ?? '')}" placeholder="Mfg ₹">
            <small>Sell: ${fmtInr(pm.selling_price ?? p.price ?? 0)}</small>
          </td>
          <td><input data-pm="hsn_code" maxlength="8" class="gst-in-sm" value="${esc(pm.hsn_code || '')}" placeholder="HSN"></td>
          <td>
            <input data-pm="gst_rate" type="number" min="0" max="40" step="0.25" class="gst-in-sm" value="${esc(pm.gst_rate ?? '')}" placeholder="%">
            <select data-pm="tax_mode" class="gst-in-sm"><option value="inclusive" ${pm.tax_mode !== 'exclusive' ? 'selected' : ''}>Incl.</option><option value="exclusive" ${pm.tax_mode === 'exclusive' ? 'selected' : ''}>Excl.</option></select>
          </td>
          <td><select data-pm="itc_eligibility" class="gst-in-sm">${ITC_STATUSES.map((e) => `<option value="${e.key}" ${(pm.itc_eligibility || 'pending') === e.key ? 'selected' : ''}>${e.key}</option>`).join('')}</select></td>
          <td>
            <select data-pm="verification_status" class="gst-in-sm">${VERIFICATION_STATUSES.map((v) => `<option value="${v.key}" ${(pm.verification_status || 'suggested') === v.key ? 'selected' : ''}>${v.key}</option>`).join('')}</select>
          </td>
          <td class="gst-act-col">
            <button type="button" class="gst-sm-btn" data-pm-suggest="${esc(p.id)}">Suggest</button>
            <button type="button" class="gst-sm-btn is-ok" data-pm-save="${esc(p.id)}">Save</button>
          </td>
        </tr>`;
      }).join('') : '<tr><td colspan="8" class="gst-empty-cell">No products loaded yet.</td></tr>'}</tbody>
    </table></div>
  `;
}

function renderInvoicesTab() {
  const txOpts = TRANSACTION_TYPES.map((t) => `<option value="${t.key}">${esc(t.label)} · ${esc(t.hi)}</option>`).join('');
  const projOpts = `<option value="">Direct Sale (No Project)</option>` + projects.map((p) => `<option value="${esc(p.id)}" data-code="${esc(p.project_code || '')}">${esc(p.project_code || p.project_name)} · ${esc(p.customer_name || '')}</option>`).join('');
  const ordOpts = `<option value="">— Import from existing order (optional) —</option>` + orders.slice(0, 60).map((o) => `<option value="${esc(o.id)}">${esc(o.order_number)} · ${esc(o.customer_name)} (${fmtInr(o.total)})</option>`).join('');

  return `
    <div class="gst-card">
      <h3>🧾 Create Tax Invoice (Immutable Once Posted)</h3>
      <div class="gst-period-bar">
        <select id="gst-inv-import">${ordOpts}</select>
      </div>
      <form id="gst-inv-form">
        <div class="gst-form-grid">
          <label>Invoice Date<input name="invoice_date" type="date" value="${todayIST()}" required></label>
          <label>Transaction Type<select name="transaction_type" id="gst-tx-type">${txOpts}</select></label>
          <label>Customer Name<input name="customer_name" required placeholder="Customer / Company name"></label>
          <label>Customer GSTIN (B2B optional)<input name="customer_gstin" maxlength="15" style="text-transform:uppercase" placeholder="e.g. 09ABCDE1234F1Z5"></label>
          <label>Place of Supply (State)<select name="place_of_supply_code">${INDIA_STATES.map(([c, l]) => `<option value="${c}" ${c === store.config.state_code ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
          <label>Linked Project<select name="project_id">${projOpts}</select></label>
          <label>Delivery Charge (₹)<input name="delivery_charge" type="number" min="0" step="0.01" value="0"></label>
          <label>Delivery GST %<input name="delivery_gst_rate" type="number" min="0" max="40" step="0.25" value="0"></label>
        </div>
        <div id="gst-tx-note" class="gst-disclaimer" style="margin-top:8px"></div>
        <div id="gst-lines-box">
          ${draftLines.map((ln, idx) => `
            <div class="gst-line-row" data-ln-idx="${idx}">
              <input data-ln="name" value="${esc(ln.name)}" placeholder="Item / Service description" required>
              <input data-ln="hsn_code" maxlength="8" value="${esc(ln.hsn_code)}" placeholder="HSN/SAC">
              <input data-ln="quantity" type="number" min="0.01" step="0.01" value="${esc(ln.quantity)}" placeholder="Qty">
              <input data-ln="unit_price" type="number" min="0" step="0.01" value="${esc(ln.unit_price)}" placeholder="Rate ₹">
              <input data-ln="gst_rate" type="number" min="0" max="40" step="0.25" value="${esc(ln.gst_rate)}" placeholder="GST %">
              <select data-ln="tax_mode"><option value="inclusive" ${ln.tax_mode !== 'exclusive' ? 'selected' : ''}>Incl.</option><option value="exclusive" ${ln.tax_mode === 'exclusive' ? 'selected' : ''}>Excl.</option></select>
              <button type="button" class="gst-sm-btn" data-ln-del="${idx}" ${draftLines.length <= 1 ? 'disabled' : ''}>✕</button>
            </div>
          `).join('')}
        </div>
        <div class="gst-row-btns" style="margin:8px 0">
          <button type="button" class="secondary-btn" id="gst-add-line">➕ Add Line</button>
          <button type="button" class="secondary-btn" id="gst-calc-preview">🧮 Preview GST Breakdown</button>
          <button type="submit" class="primary-btn">🔒 Post Immutable Tax Invoice</button>
        </div>
        <div id="gst-inv-preview"></div>
      </form>
    </div>
    ${previewInvoiceHtml ? `<div class="gst-card" id="gst-print-box"><div class="gst-row-btns"><button type="button" class="primary-btn" id="gst-do-print">🖨️ Print</button><button type="button" class="secondary-btn" id="gst-close-print">Close Preview</button></div>${previewInvoiceHtml}</div>` : ''}
    <div class="gst-table-wrap"><table class="gst-table">
      <thead><tr><th>Invoice #</th><th>Date</th><th>Customer</th><th>Type</th><th>POS</th><th>Taxable</th><th>GST</th><th>Grand Total</th><th>Review</th><th>View</th></tr></thead>
      <tbody>${(store.invoices || []).length ? [...store.invoices].reverse().map((i) => `<tr>
        <td><b>${esc(i.invoice_number)}</b></td><td>${esc(i.invoice_date)}</td>
        <td>${esc(i.customer_name)}</td><td><small>${esc(TX_TYPE_MAP[i.transaction_type]?.label || i.transaction_type)}</small></td>
        <td>${esc(i.place_of_supply_code)}${i.is_inter_state ? ' (IGST)' : ' (C+S)'}</td>
        <td class="num">${fmtInr(i.taxable_total, true)}</td><td class="num">${fmtInr(i.gst_total, true)}</td>
        <td class="num"><b>${fmtInr(i.grand_total, true)}</b></td>
        <td>${i.needs_accountant_review ? '<span class="gst-badge is-warn">🔎 Review</span>' : '<span class="gst-badge is-ok">🔒 Posted</span>'}</td>
        <td><button type="button" class="gst-sm-btn" data-inv-view="${esc(i.id)}">View</button></td>
      </tr>`).join('') : '<tr><td colspan="10" class="gst-empty-cell">No tax invoices posted yet.</td></tr>'}</tbody>
    </table></div>
  `;
}

function renderPurchasesTab() {
  const projOpts = `<option value="">General Shop Stock</option>` + projects.map((p) => `<option value="${esc(p.project_code || p.id)}">${esc(p.project_code || p.project_name)}</option>`).join('');
  return `
    <div class="gst-card">
      <h3>🛒 Record Supplier Purchase &amp; ITC Eligibility</h3>
      <div class="gst-disclaimer">⚠️ Never claim ITC solely because GST appears on a purchase invoice. ITC stays <b>Pending</b> until the statutory eligibility check is explicitly confirmed and GSTR-2B is verified.</div>
      <form id="gst-pur-form" class="gst-form-grid">
        <label>Supplier Name<input name="supplier_name" required placeholder="e.g. Bharat Timber Traders"></label>
        <label>Supplier GSTIN<input name="supplier_gstin" maxlength="15" style="text-transform:uppercase" placeholder="e.g. 09ABCDE1234F1Z5"></label>
        <label>Supplier Invoice #<input name="invoice_number" required placeholder="INV-101"></label>
        <label>Invoice Date<input name="invoice_date" type="date" value="${todayIST()}" required></label>
        <label>HSN Code<input name="hsn_code" maxlength="8" placeholder="e.g. 4412"></label>
        <label>Taxable Value (₹)<input name="taxable_value" type="number" min="0" step="0.01" required></label>
        <label>GST Rate %<input name="gst_rate" type="number" min="0" max="40" step="0.25" value="18"></label>
        <label>ITC Classification<select name="itc_eligibility">${ITC_STATUSES.map((s) => `<option value="${s.key}" ${s.key === 'pending' ? 'selected' : ''}>${s.label}</option>`).join('')}</select></label>
        <label>GSTR-2B Status<select name="gstr2b_status">${GSTR2B_STATUSES.map((s) => `<option value="${s.key}">${s.label}</option>`).join('')}</select></label>
        <label>Project Link<select name="project_id">${projOpts}</select></label>
        <label class="gst-wide">Item Description<input name="description" placeholder="e.g. Commercial Plywood 18mm"></label>
        <label class="gst-wide gst-check"><input type="checkbox" name="statutory_check_confirmed"> I confirm statutory ITC conditions (invoice possession, goods received, supplier filed, not blocked u/s 17(5)).</label>
        <div class="gst-wide"><button type="submit" class="primary-btn">💾 Save Purchase Entry</button></div>
      </form>
    </div>
    <div class="gst-table-wrap"><table class="gst-table">
      <thead><tr><th>Date</th><th>Supplier</th><th>Inv #</th><th>HSN</th><th>Taxable</th><th>C+S / I</th><th>Total</th><th>ITC Class</th><th>GSTR-2B</th></tr></thead>
      <tbody>${(store.purchases || []).length ? [...store.purchases].reverse().map((p) => `<tr>
        <td>${esc(p.invoice_date)}</td>
        <td><b>${esc(p.supplier_name)}</b><br><small>${esc(p.supplier_gstin || 'Unregistered')}</small></td>
        <td>${esc(p.invoice_number)}</td><td>${esc(p.hsn_code || '—')}</td>
        <td class="num">${fmtInr(p.taxable_value, true)}</td>
        <td class="num">${p.igst > 0 ? `I:${fmtInr(p.igst, true)}` : `C:${fmtInr(p.cgst)} S:${fmtInr(p.sgst)}`}</td>
        <td class="num"><b>${fmtInr(p.total_amount, true)}</b></td>
        <td><select data-pur-itc="${esc(p.id)}" class="gst-in-sm">${ITC_STATUSES.map((s) => `<option value="${s.key}" ${p.itc_eligibility === s.key ? 'selected' : ''}>${s.key}</option>`).join('')}</select></td>
        <td><select data-pur-2b="${esc(p.id)}" class="gst-in-sm">${GSTR2B_STATUSES.map((s) => `<option value="${s.key}" ${p.gstr2b_status === s.key ? 'selected' : ''}>${s.key}</option>`).join('')}</select></td>
      </tr>`).join('') : '<tr><td colspan="9" class="gst-empty-cell">No supplier purchases logged yet.</td></tr>'}</tbody>
    </table></div>
  `;
}

function renderNotesTab() {
  const invOpts = (store.invoices || []).map((i) => `<option value="${esc(i.id)}">${esc(i.invoice_number)} · ${esc(i.customer_name)} (${fmtInr(i.grand_total)})</option>`).join('');
  return `
    <div class="gst-card">
      <h3>📝 Issue Credit / Debit Note (Legally Adjust Posted Invoice)</h3>
      <p class="subtle">Posted tax invoices cannot be altered. Always use a linked Credit Note (reduces liability) or Debit Note (increases liability).</p>
      <form id="gst-note-form" class="gst-form-grid">
        <label>Note Type<select name="note_type"><option value="credit">Credit Note (Reduce Tax/Value)</option><option value="debit">Debit Note (Increase Tax/Value)</option></select></label>
        <label>Note Date<input name="note_date" type="date" value="${todayIST()}" required></label>
        <label>Original Posted Invoice<select name="original_invoice_id" required><option value="">Select invoice…</option>${invOpts}</select></label>
        <label>Taxable Adjustment (₹)<input name="taxable_value" type="number" min="0.01" step="0.01" required></label>
        <label>GST Rate %<input name="gst_rate" type="number" min="0" max="40" step="0.25" value="18"></label>
        <label>Reason<input name="reason" required placeholder="e.g. Sales return / price revision / post-sale discount"></label>
        <div class="gst-wide"><button type="submit" class="primary-btn">✔ Issue Note</button></div>
      </form>
    </div>
    <div class="gst-table-wrap"><table class="gst-table">
      <thead><tr><th>Note #</th><th>Type</th><th>Date</th><th>Original Inv #</th><th>Reason</th><th>Taxable</th><th>Total GST</th><th>Total</th></tr></thead>
      <tbody>${(store.notes || []).length ? [...store.notes].reverse().map((nt) => `<tr>
        <td><b>${esc(nt.note_number)}</b></td><td>${nt.note_type === 'credit' ? 'Credit Note' : 'Debit Note'}</td>
        <td>${esc(nt.note_date)}</td><td>${esc(nt.original_invoice_number)}</td><td>${esc(nt.reason)}</td>
        <td class="num">${fmtInr(nt.taxable_value, true)}</td><td class="num">${fmtInr(r2(nt.cgst + nt.sgst + nt.igst), true)}</td><td class="num"><b>${fmtInr(nt.total_amount, true)}</b></td>
      </tr>`).join('') : '<tr><td colspan="8" class="gst-empty-cell">No Credit or Debit Notes issued yet.</td></tr>'}</tbody>
    </table></div>
  `;
}

function renderConfigTab() {
  const c = store.config;
  return `
    <div class="gst-card">
      <h3>⚙️ Business GST Registration &amp; Filing Settings (Admin Only)</h3>
      <form id="gst-cfg-form" class="gst-form-grid">
        <label>Legal Name<input name="legal_name" required value="${esc(c.legal_name)}"></label>
        <label>Trade Name<input name="trade_name" value="${esc(c.trade_name)}"></label>
        <label>GSTIN (15 characters)<input name="gstin" maxlength="15" style="text-transform:uppercase" value="${esc(c.gstin)}" placeholder="e.g. 09ABCDE1234F1Z5"></label>
        <label>Seller State<select name="state_code">${INDIA_STATES.map(([k, l]) => `<option value="${k}" ${c.state_code === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
        <label>Registration Status<select name="registration_status">
          <option value="unregistered" ${c.registration_status === 'unregistered' ? 'selected' : ''}>Unregistered</option>
          <option value="registered" ${c.registration_status === 'registered' ? 'selected' : ''}>Regular Registered</option>
          <option value="composition" ${c.registration_status === 'composition' ? 'selected' : ''}>Composition</option>
          <option value="suspended" ${c.registration_status === 'suspended' ? 'selected' : ''}>Suspended</option>
        </select></label>
        <label>Tax Scheme<select name="tax_scheme">
          <option value="regular" ${c.tax_scheme === 'regular' ? 'selected' : ''}>Regular</option>
          <option value="composition" ${c.tax_scheme === 'composition' ? 'selected' : ''}>Composition</option>
          <option value="exempt_only" ${c.tax_scheme === 'exempt_only' ? 'selected' : ''}>Exempt Only</option>
        </select></label>
        <label>Filing Frequency<select name="filing_frequency">
          <option value="monthly" ${c.filing_frequency === 'monthly' ? 'selected' : ''}>Monthly</option>
          <option value="quarterly" ${c.filing_frequency === 'quarterly' ? 'selected' : ''}>Quarterly (QRMP)</option>
        </select></label>
        <label>Default Pricing Mode<select name="default_tax_mode">
          <option value="inclusive" ${c.default_tax_mode !== 'exclusive' ? 'selected' : ''}>Tax-inclusive</option>
          <option value="exclusive" ${c.default_tax_mode === 'exclusive' ? 'selected' : ''}>Tax-exclusive</option>
        </select></label>
        <label>Invoice Prefix<input name="invoice_prefix" maxlength="16" value="${esc(c.invoice_prefix)}"></label>
        <label>Accountant / CA Name<input name="accountant_name" value="${esc(c.accountant_name)}" placeholder="CA / Tax advisor name"></label>
        <label class="gst-wide">Registered Business Address<input name="address" value="${esc(c.address)}"></label>
        <label class="gst-wide gst-check"><input type="checkbox" name="gst_enabled" ${c.gst_enabled ? 'checked' : ''}> Enable GST calculation on new bills (requires valid GSTIN)</label>
        <div class="gst-wide"><button type="submit" class="primary-btn">💾 Save GST Configuration</button></div>
      </form>
    </div>
    <div class="gst-card">
      <h3>🛡️ Immutable GST Audit Log (${(store.audit_log || []).length})</h3>
      <div class="gst-table-wrap"><table class="gst-table">
        <thead><tr><th>Timestamp</th><th>Actor</th><th>Action</th><th>Summary</th></tr></thead>
        <tbody>${(store.audit_log || []).length ? store.audit_log.slice(0, 80).map((a) => `<tr>
          <td><small>${esc(new Date(a.at).toLocaleString('en-IN'))}</small></td>
          <td><small>${esc(a.actor)}</small></td>
          <td><span class="gst-badge is-muted">${esc(a.action)}</span></td>
          <td>${esc(a.summary)}</td>
        </tr>`).join('') : '<tr><td colspan="4" class="gst-empty-cell">No audit entries yet.</td></tr>'}</tbody>
      </table></div>
    </div>
  `;
}

function buildInvoicePrintHtml(inv) {
  const c = store.config;
  const rows = (inv.lines || []).map((l, i) => `
    <tr>
      <td>${i + 1}</td><td>${esc(l.name)}</td><td>${esc(l.hsn_code || '—')}</td>
      <td class="num">${l.quantity}</td><td class="num">${fmtInr(l.unit_price, true)}</td>
      <td class="num">${fmtInr(l.taxable_value, true)}</td>
      <td class="num">${inv.is_inter_state ? `IGST ${l.igst_rate}%: ${fmtInr(l.igst, true)}` : `C ${l.cgst_rate}%: ${fmtInr(l.cgst, true)} / S ${l.sgst_rate}%: ${fmtInr(l.sgst, true)}`}</td>
      <td class="num"><b>${fmtInr(l.line_total, true)}</b></td>
    </tr>`).join('');
  return `
    <div class="gst-inv-doc">
      <div class="gst-inv-head">
        <div><h2>${esc(c.legal_name)}</h2><p>${esc(c.address)}<br>GSTIN: <b>${esc(c.gstin || 'UNREGISTERED')}</b> · State: ${esc(STATE_NAME_MAP[c.state_code] || c.state_code)}</p></div>
        <div style="text-align:right"><h3>TAX INVOICE</h3><b>${esc(inv.invoice_number)}</b><br>Date: ${esc(inv.invoice_date)}<br>${inv.needs_accountant_review ? '<span class="gst-badge is-warn">Accountant Review Required</span>' : '<span class="gst-badge is-ok">Posted &amp; Locked</span>'}</div>
      </div>
      <p><b>Bill To:</b> ${esc(inv.customer_name)} ${inv.customer_gstin ? `· GSTIN: ${esc(inv.customer_gstin)}` : ''} · <b>Place of Supply:</b> ${esc(STATE_NAME_MAP[inv.place_of_supply_code] || inv.place_of_supply_code)} · <b>Type:</b> ${esc(TX_TYPE_MAP[inv.transaction_type]?.label || inv.transaction_type)}</p>
      <div class="gst-table-wrap"><table class="gst-table">
        <thead><tr><th>#</th><th>Item</th><th>HSN</th><th>Qty</th><th>Rate</th><th>Taxable</th><th>GST</th><th>Total</th></tr></thead>
        <tbody>${rows}</tbody>
      </table></div>
      <div style="text-align:right;margin-top:8px;font-size:13.5px">
        Taxable Total: <b>${fmtInr(inv.taxable_total, true)}</b> · CGST: <b>${fmtInr(inv.cgst_total, true)}</b> · SGST: <b>${fmtInr(inv.sgst_total, true)}</b> · IGST: <b>${fmtInr(inv.igst_total, true)}</b><br>
        <span style="font-size:16px">Grand Total: <b>${fmtInr(inv.grand_total, true)}</b></span>
      </div>
      ${inv.needs_accountant_review && inv.review_reasons?.length ? `<div class="gst-disclaimer" style="margin-top:8px"><b>Accountant Review Notes:</b> ${inv.review_reasons.map(esc).join(' | ')}</div>` : ''}
    </div>`;
}

function render() {
  if (!host) return;
  const tabs = [
    ['reports', '📊 Reports & Returns'],
    ['hsn', '📚 HSN & Rate Master'],
    ['products', '🛋️ Products GST'],
    ['invoices', '🧾 Tax Invoices'],
    ['purchases', '🛒 Purchase ITC'],
    ['notes', '📝 Credit / Debit Notes'],
    ['config', '⚙️ Config & Audit'],
  ];

  let body = '';
  if (activeTab === 'reports') body = renderReportsTab();
  else if (activeTab === 'hsn') body = renderHsnTab();
  else if (activeTab === 'products') body = renderProductsTab();
  else if (activeTab === 'invoices') body = renderInvoicesTab();
  else if (activeTab === 'purchases') body = renderPurchasesTab();
  else if (activeTab === 'notes') body = renderNotesTab();
  else body = renderConfigTab();

  host.innerHTML = `
    <div class="panel-head">
      <div>
        <div class="kicker">TAX &amp; STATUTORY COMPLIANCE · INDIA (UP 09)</div>
        <h2>🧾 GST, HSN एवं टैक्स अनुपालन <small class="en">GST Compliance Console</small></h2>
      </div>
      <div class="inquiry-controls">
        <button type="button" class="secondary-btn" id="gst-refresh">🔄 Refresh</button>
      </div>
    </div>
    <p id="gst-flash" class="gst-flash ${statusOk ? 'is-ok' : 'is-err'}" ${statusMsg ? '' : 'hidden'} role="status">${esc(statusMsg)}</p>
    <div class="gst-tabs" role="tablist">
      ${tabs.map(([k, lbl]) => `<button type="button" data-gst-tab="${k}" class="${activeTab === k ? 'is-on' : ''}">${lbl}</button>`).join('')}
    </div>
    <div class="gst-body">${body}</div>
  `;

  bindEvents();
}

function readDraftLinesFromDom() {
  host.querySelectorAll('.gst-line-row').forEach((row) => {
    const idx = Number(row.dataset.lnIdx);
    if (!draftLines[idx]) return;
    draftLines[idx].name = row.querySelector('[data-ln="name"]')?.value || '';
    draftLines[idx].hsn_code = row.querySelector('[data-ln="hsn_code"]')?.value || '';
    draftLines[idx].quantity = Number(row.querySelector('[data-ln="quantity"]')?.value) || 1;
    draftLines[idx].unit_price = row.querySelector('[data-ln="unit_price"]')?.value ?? '';
    draftLines[idx].gst_rate = Number(row.querySelector('[data-ln="gst_rate"]')?.value) || 0;
    draftLines[idx].tax_mode = row.querySelector('[data-ln="tax_mode"]')?.value || 'inclusive';
  });
}

function bindEvents() {
  host.querySelector('#gst-refresh')?.addEventListener('click', loadAll);
  host.querySelectorAll('[data-gst-tab]').forEach((b) => b.addEventListener('click', () => { activeTab = b.dataset.gstTab; render(); }));
  host.querySelectorAll('[data-gst-sub]').forEach((b) => b.addEventListener('click', () => { reportSub = b.dataset.gstSub; render(); }));

  // Period selector & CSV export
  host.querySelector('#gst-period-type')?.addEventListener('change', (e) => {
    periodType = e.target.value;
    if (periodType === 'quarterly') {
      const now = todayIST();
      const y = Number(now.slice(0, 4)) - (Number(now.slice(5, 7)) < 4 ? 1 : 0);
      const m = Number(now.slice(5, 7));
      const q = m >= 4 && m <= 6 ? 1 : m >= 7 && m <= 9 ? 2 : m >= 10 ? 3 : 4;
      periodValue = `${y}-Q${q}`;
    } else {
      periodValue = todayIST().slice(0, 7);
    }
    render();
  });
  host.querySelector('#gst-period-val')?.addEventListener('change', (e) => { periodValue = e.target.value; render(); });
  host.querySelector('#gst-export-csv')?.addEventListener('click', () => {
    const rep = buildGstReports(store, { periodType, periodValue });
    let csv = '';
    if (reportSub === 'hsn') {
      csv = toCsv(['HSN/SAC', 'Rate %', 'Qty', 'Taxable Value', 'CGST', 'SGST', 'IGST', 'Total GST', 'Total Value'], rep.hsn_summary.map((h) => [h.hsn_code, h.rate, h.qty, h.taxable, h.cgst, h.sgst, h.igst, h.total_gst, h.total_value]));
    } else if (reportSub === 'purchase' || reportSub === 'input' || reportSub === 'gstr2b') {
      csv = toCsv(['Date', 'Supplier', 'GSTIN', 'Invoice #', 'HSN', 'Taxable', 'CGST', 'SGST', 'IGST', 'Total', 'ITC', 'GSTR-2B'], rep.purchase_register.map((p) => [p.invoice_date, p.supplier_name, p.supplier_gstin, p.invoice_number, p.hsn_code, p.taxable_value, p.cgst, p.sgst, p.igst, p.total_amount, p.itc_eligibility, p.gstr2b_status]));
    } else if (reportSub === 'product') {
      csv = toCsv(['Product', 'HSN', 'Qty', 'Sales excl. GST', 'GST Collected', 'Sales incl. GST'], rep.product_summary.map((p) => [p.product, p.hsn_code, p.qty, p.taxable, p.gst, p.total]));
    } else if (reportSub === 'project') {
      csv = toCsv(['Project', 'Invoices', 'Taxable', 'GST', 'Total'], rep.project_summary.map((p) => [p.project, p.invoices, p.taxable, p.gst, p.total]));
    } else if (reportSub === 'notes') {
      csv = toCsv(['Note #', 'Type', 'Date', 'Original Inv #', 'Reason', 'Taxable', 'CGST', 'SGST', 'IGST', 'Total'], rep.credit_debit_notes.map((n) => [n.note_number, n.note_type, n.note_date, n.original_invoice_number, n.reason, n.taxable_value, n.cgst, n.sgst, n.igst, n.total_amount]));
    } else {
      csv = toCsv(['Invoice #', 'Date', 'Customer', 'GSTIN', 'POS', 'Inter-state', 'Taxable', 'CGST', 'SGST', 'IGST', 'Total GST', 'Grand Total', 'Review Required'], rep.sales_register.map((i) => [i.invoice_number, i.invoice_date, i.customer_name, i.customer_gstin, i.place_of_supply_code, i.is_inter_state, i.taxable_total, i.cgst_total, i.sgst_total, i.igst_total, i.gst_total, i.grand_total, i.needs_accountant_review]));
    }
    downloadCsv(`RFM_GST_${reportSub}_${rep.range.key}.csv`, csv);
    notify(`Exported ${reportSub.toUpperCase()} preparation CSV for ${rep.range.key}.`);
  });

  // HSN master events
  host.querySelector('#gst-hsn-search')?.addEventListener('input', (e) => { hsnSearch = e.target.value; render(); });
  host.querySelector('#gst-hsn-cancel')?.addEventListener('click', () => { editHsnId = ''; reviseMode = false; render(); });
  host.querySelectorAll('[data-hsn-edit]').forEach((b) => b.addEventListener('click', () => { editHsnId = b.dataset.hsnEdit; reviseMode = false; render(); host.scrollIntoView({ behavior: 'smooth' }); }));
  host.querySelectorAll('[data-hsn-revise]').forEach((b) => b.addEventListener('click', () => { editHsnId = b.dataset.hsnRevise; reviseMode = true; render(); host.scrollIntoView({ behavior: 'smooth' }); }));
  host.querySelectorAll('[data-hsn-verify]').forEach((b) => b.addEventListener('click', async () => {
    const h = store.hsn_master.find((x) => x.id === b.dataset.hsnVerify);
    if (!h) return;
    const rev = applyHsnRateRevision(store, { ...h, verification_status: 'verified' }, { actor: actorEmail });
    if (!rev.ok) { notify(rev.error, false); return; }
    const res = await saveGstStore(sb, rev.store, { actorEmail });
    if (!res.ok) { notify(res.error, false); return; }
    store = res.store; notify(`HSN ${h.hsn_code} (${h.product_label}) marked Verified ✓`); broadcastGstChange(); render();
  }));
  host.querySelector('#gst-hsn-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const entry = Object.fromEntries(fd.entries());
    const rev = applyHsnRateRevision(store, entry, { actor: actorEmail, createNewVersion: reviseMode });
    if (!rev.ok) { notify(rev.error, false); return; }
    const res = await saveGstStore(sb, rev.store, { actorEmail });
    if (!res.ok) { notify(res.error, false); return; }
    store = res.store; editHsnId = ''; reviseMode = false;
    notify(reviseMode ? 'New effective-dated rate version saved; prior invoices untouched.' : 'HSN classification saved ✓');
    broadcastGstChange(); render();
  });

  // Products GST events
  host.querySelector('#gst-prod-search')?.addEventListener('input', (e) => { prodSearch = e.target.value; render(); });
  host.querySelectorAll('[data-pm-suggest]').forEach((b) => b.addEventListener('click', () => {
    const id = b.dataset.pmSuggest;
    const p = products.find((x) => x.id === id);
    if (!p) return;
    const sug = suggestHsnForProduct({ name: p.name, category: p.categories?.name || '', material: p.material || '', description: p.description || '' }, store.hsn_master);
    const row = host.querySelector(`[data-pm-row="${CSS.escape(id)}"]`);
    if (row) {
      if (sug.hsn_code) row.querySelector('[data-pm="hsn_code"]').value = sug.hsn_code;
      if (sug.gst_rate != null) row.querySelector('[data-pm="gst_rate"]').value = sug.gst_rate;
      if (sug.itc_eligibility) row.querySelector('[data-pm="itc_eligibility"]').value = sug.itc_eligibility;
      row.querySelector('[data-pm="verification_status"]').value = sug.verification_status;
    }
    notify(`${p.name}: ${sug.reason}`, sug.matched);
  }));
  host.querySelectorAll('[data-pm-save]').forEach((b) => b.addEventListener('click', async () => {
    const id = b.dataset.pmSave;
    const p = products.find((x) => x.id === id);
    const row = host.querySelector(`[data-pm-row="${CSS.escape(id)}"]`);
    if (!p || !row) return;
    const hsn = row.querySelector('[data-pm="hsn_code"]').value.trim().replace(/\D/g, '');
    if (hsn && !HSN_RE.test(hsn)) { notify('HSN code must be 4–8 digits.', false); return; }
    const rateVal = row.querySelector('[data-pm="gst_rate"]').value;
    const rate = rateVal === '' ? null : Math.max(0, Math.min(40, r2(rateVal)));
    const next = normalizeGstStore(store);
    next.product_meta[id] = {
      ...(next.product_meta[id] || {}),
      product_name: p.name,
      category: p.categories?.name || '',
      material_type: p.material || '',
      product_type: row.querySelector('[data-pm="product_type"]').value,
      unit_of_measure: row.querySelector('[data-pm="unit_of_measure"]').value,
      purchase_price: r2(row.querySelector('[data-pm="purchase_price"]').value || 0),
      manufacturing_cost: r2(row.querySelector('[data-pm="manufacturing_cost"]').value || 0),
      selling_price: r2(p.price || 0),
      hsn_code: hsn,
      gst_rate: rate,
      cgst_rate: rate == null ? null : r2(rate / 2),
      sgst_rate: rate == null ? null : r2(rate / 2),
      igst_rate: rate,
      tax_mode: row.querySelector('[data-pm="tax_mode"]').value,
      itc_eligibility: row.querySelector('[data-pm="itc_eligibility"]').value,
      verification_status: row.querySelector('[data-pm="verification_status"]').value,
      active: p.is_active !== false,
      updated_at: new Date().toISOString(),
    };
    const res = await saveGstStore(sb, next, {
      actorEmail,
      audit: { action: 'product_gst_updated', entity: 'product', entity_id: id, summary: `${p.name}: HSN ${hsn || '—'}, GST ${rate ?? '—'}% [${next.product_meta[id].verification_status}]` },
    });
    if (!res.ok) { notify(res.error, false); return; }
    store = res.store;
    // Best-effort sync to existing products columns when SQL migration is applied
    if (hsn || rate != null) {
      sb.from('products').update({ hsn_code: hsn || null, gst_rate: rate }).eq('id', id).then(() => {}).catch(() => {});
    }
    notify(`Saved GST/HSN settings for ${p.name} ✓`);
    broadcastGstChange();
  }));

  // Invoices events
  const updateTxNote = () => {
    const sel = host.querySelector('#gst-tx-type');
    const note = host.querySelector('#gst-tx-note');
    if (!sel || !note) return;
    const t = TX_TYPE_MAP[sel.value];
    if (t) note.innerHTML = `${t.reviewRequired ? '⚠️ <b>Accountant Review Flagged:</b> ' : 'ℹ️ '}${esc(t.note)}`;
  };
  updateTxNote();
  host.querySelector('#gst-tx-type')?.addEventListener('change', updateTxNote);
  host.querySelector('#gst-add-line')?.addEventListener('click', () => {
    readDraftLinesFromDom();
    draftLines.push({ name: '', hsn_code: '', quantity: 1, unit_price: '', discount: 0, gst_rate: 18, tax_mode: store.config.default_tax_mode || 'inclusive', exemption_status: 'taxable', verification_status: 'suggested' });
    render();
  });
  host.querySelectorAll('[data-ln-del]').forEach((b) => b.addEventListener('click', () => {
    readDraftLinesFromDom();
    draftLines.splice(Number(b.dataset.lnDel), 1);
    render();
  }));
  host.querySelector('#gst-inv-import')?.addEventListener('change', (e) => {
    const o = orders.find((x) => x.id === e.target.value);
    if (!o) return;
    const f = host.querySelector('#gst-inv-form');
    if (f) {
      f.customer_name.value = o.customer_name || '';
      f.delivery_charge.value = Number(o.delivery_charge || 0);
    }
    draftLines = (o.order_items || []).map((it) => {
      const sug = suggestHsnForProduct({ name: it.product_name }, store.hsn_master);
      return {
        name: it.product_name,
        hsn_code: sug.hsn_code || '',
        quantity: Number(it.quantity) || 1,
        unit_price: Number(it.unit_price) || 0,
        discount: 0,
        gst_rate: sug.gst_rate ?? 0,
        tax_mode: store.config.default_tax_mode || 'inclusive',
        exemption_status: sug.exemption_status || 'taxable',
        verification_status: sug.verification_status || 'suggested',
      };
    });
    if (!draftLines.length) draftLines = [{ name: o.customer_name, hsn_code: '', quantity: 1, unit_price: Number(o.total) || 0, discount: 0, gst_rate: 0, tax_mode: 'inclusive', exemption_status: 'taxable', verification_status: 'pending_review' }];
    render();
    notify(`Loaded items from ${o.order_number}. Confirm HSN/GST rates before posting.`);
  });
  const computeFormInvoice = (form) => {
    readDraftLinesFromDom();
    const fd = new FormData(form);
    const invDate = fd.get('invoice_date') || todayIST();
    // Lookup effective-dated HSN rate status for each line
    const lines = draftLines.map((ln) => {
      const eff = getEffectiveHsnEntry(store.hsn_master, ln.hsn_code, invDate);
      return { ...ln, verification_status: eff?.verification_status || ln.verification_status || 'pending_review', exemption_status: eff?.exemption_status || 'taxable' };
    });
    return {
      fd,
      calc: calculateInvoiceGst({
        lines,
        sellerStateCode: store.config.state_code,
        placeOfSupplyCode: fd.get('place_of_supply_code'),
        transactionType: fd.get('transaction_type'),
        deliveryCharge: fd.get('delivery_charge'),
        deliveryGstRate: fd.get('delivery_gst_rate'),
        deliveryTaxMode: store.config.default_tax_mode,
      }),
    };
  };
  host.querySelector('#gst-calc-preview')?.addEventListener('click', () => {
    const form = host.querySelector('#gst-inv-form');
    const prev = host.querySelector('#gst-inv-preview');
    if (!form || !prev) return;
    const { calc } = computeFormInvoice(form);
    prev.innerHTML = `<div class="gst-card" style="background:#f8fafc">
      <b>Preview:</b> Taxable ${fmtInr(calc.taxable_total, true)} · CGST ${fmtInr(calc.cgst_total, true)} · SGST ${fmtInr(calc.sgst_total, true)} · IGST ${fmtInr(calc.igst_total, true)} · <b>Grand Total ${fmtInr(calc.grand_total, true)}</b>
      ${calc.needs_accountant_review ? `<br><small class="gst-warn">⚠️ Flagged for Accountant Review: ${calc.review_reasons.map(esc).join(' | ')}</small>` : ''}
    </div>`;
  });
  host.querySelector('#gst-inv-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const { fd, calc } = computeFormInvoice(e.currentTarget);
    const cGstin = String(fd.get('customer_gstin') || '').trim().toUpperCase();
    if (cGstin && !GSTIN_RE.test(cGstin)) { notify('Invalid customer GSTIN format (15 characters).', false); return; }
    const projSel = e.currentTarget.querySelector('select[name="project_id"]');
    const projCode = projSel?.selectedOptions?.[0]?.dataset?.code || '';
    const seq = (store.invoices?.length || 0) + 1;
    const fy = String(fd.get('invoice_date') || todayIST()).slice(2, 4);
    const invNo = `${store.config.invoice_prefix || 'RFM'}/${fy}/${String(seq).padStart(4, '0')}`;
    const posted = {
      id: `ginv_${Date.now().toString(36)}`,
      invoice_number: invNo,
      invoice_date: fd.get('invoice_date') || todayIST(),
      customer_name: String(fd.get('customer_name') || '').trim(),
      customer_gstin: cGstin,
      project_id: fd.get('project_id') || '',
      project_code: projCode,
      ...calc,
      is_locked: true,
      status: 'posted',
      created_at: new Date().toISOString(),
      created_by: actorEmail,
    };
    const next = normalizeGstStore(store);
    next.invoices.push(posted);
    const res = await saveGstStore(sb, next, {
      actorEmail,
      audit: { action: 'invoice_posted', entity: 'invoice', entity_id: posted.id, summary: `Posted ${invNo} (${posted.customer_name}) Total ${fmtInr(posted.grand_total, true)} · GST ${fmtInr(posted.gst_total, true)}${posted.needs_accountant_review ? ' [Review Flagged]' : ''}` },
    });
    if (!res.ok) { notify(res.error, false); return; }
    store = res.store;
    previewInvoiceHtml = buildInvoicePrintHtml(posted);
    draftLines = [{ name: '', hsn_code: '', quantity: 1, unit_price: '', discount: 0, gst_rate: 18, tax_mode: store.config.default_tax_mode || 'inclusive', exemption_status: 'taxable', verification_status: 'suggested' }];
    notify(`Tax Invoice ${invNo} posted & locked ✓`);
    broadcastGstChange(); render();
  });
  host.querySelectorAll('[data-inv-view]').forEach((b) => b.addEventListener('click', () => {
    const inv = (store.invoices || []).find((x) => x.id === b.dataset.invView);
    if (!inv) return;
    previewInvoiceHtml = buildInvoicePrintHtml(inv);
    render();
    host.querySelector('#gst-print-box')?.scrollIntoView({ behavior: 'smooth' });
  }));
  host.querySelector('#gst-do-print')?.addEventListener('click', () => window.print());
  host.querySelector('#gst-close-print')?.addEventListener('click', () => { previewInvoiceHtml = ''; render(); });

  // Purchases events
  host.querySelector('#gst-pur-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const built = buildPurchaseEntry({ ...Object.fromEntries(fd.entries()), statutory_check_confirmed: fd.has('statutory_check_confirmed') }, store.config.state_code);
    if (!built.ok) { notify(built.error, false); return; }
    const next = normalizeGstStore(store);
    next.purchases.push(built.entry);
    const res = await saveGstStore(sb, next, {
      actorEmail,
      audit: { action: 'purchase_added', entity: 'purchase', entity_id: built.entry.id, summary: `${built.entry.supplier_name} #${built.entry.invoice_number} GST ${fmtInr(built.entry.total_gst, true)} [${built.entry.itc_eligibility}]` },
    });
    if (!res.ok) { notify(res.error, false); return; }
    store = res.store;
    notify(`Purchase saved. ITC status: ${built.entry.itc_eligibility}${fd.get('itc_eligibility') === 'eligible' && !fd.has('statutory_check_confirmed') ? ' (kept pending until statutory box confirmed)' : ''}`);
    broadcastGstChange(); render();
  });
  host.querySelectorAll('[data-pur-itc]').forEach((sel) => sel.addEventListener('change', async () => {
    const next = normalizeGstStore(store);
    const p = next.purchases.find((x) => x.id === sel.dataset.purItc);
    if (!p) return;
    p.itc_eligibility = sel.value;
    p.statutory_check_confirmed = sel.value === 'eligible';
    const res = await saveGstStore(sb, next, { actorEmail, audit: { action: 'itc_status_changed', entity: 'purchase', entity_id: p.id, summary: `${p.supplier_name} #${p.invoice_number} → ITC ${sel.value}` } });
    if (!res.ok) { notify(res.error, false); return; }
    store = res.store; notify('ITC classification updated ✓'); broadcastGstChange();
  }));
  host.querySelectorAll('[data-pur-2b]').forEach((sel) => sel.addEventListener('change', async () => {
    const next = normalizeGstStore(store);
    const p = next.purchases.find((x) => x.id === sel.dataset.pur2b);
    if (!p) return;
    p.gstr2b_status = sel.value;
    const res = await saveGstStore(sb, next, { actorEmail, audit: { action: 'gstr2b_updated', entity: 'purchase', entity_id: p.id, summary: `${p.supplier_name} #${p.invoice_number} → GSTR-2B ${sel.value}` } });
    if (!res.ok) { notify(res.error, false); return; }
    store = res.store; notify('GSTR-2B status updated ✓'); broadcastGstChange();
  }));

  // Credit / Debit Notes
  host.querySelector('#gst-note-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const orig = (store.invoices || []).find((i) => i.id === fd.get('original_invoice_id'));
    if (!orig) { notify('Select an original posted invoice.', false); return; }
    const taxable = r2(fd.get('taxable_value'));
    const rate = Math.max(0, Math.min(40, r2(fd.get('gst_rate'))));
    const tax = r2((taxable * rate) / 100);
    const cgst = orig.is_inter_state ? 0 : r2(tax / 2);
    const sgst = orig.is_inter_state ? 0 : r2(tax - cgst);
    const igst = orig.is_inter_state ? tax : 0;
    const seq = (store.notes?.length || 0) + 1;
    const noteType = fd.get('note_type') === 'debit' ? 'debit' : 'credit';
    const nt = {
      id: `gnt_${Date.now().toString(36)}`,
      note_number: `${noteType === 'credit' ? 'CN' : 'DN'}/${String(seq).padStart(4, '0')}`,
      note_type: noteType,
      note_date: fd.get('note_date') || todayIST(),
      original_invoice_id: orig.id,
      original_invoice_number: orig.invoice_number,
      reason: String(fd.get('reason') || '').trim(),
      taxable_value: taxable,
      gst_rate: rate,
      cgst, sgst, igst,
      total_amount: r2(taxable + tax),
      created_by: actorEmail,
      created_at: new Date().toISOString(),
    };
    const next = normalizeGstStore(store);
    next.notes.push(nt);
    const res = await saveGstStore(sb, next, { actorEmail, audit: { action: `${noteType}_note_issued`, entity: 'note', entity_id: nt.id, summary: `${nt.note_number} against ${orig.invoice_number}: ${fmtInr(nt.total_amount, true)}` } });
    if (!res.ok) { notify(res.error, false); return; }
    store = res.store; notify(`${nt.note_number} issued against ${orig.invoice_number} ✓`); broadcastGstChange(); render();
  });

  // Config save
  host.querySelector('#gst-cfg-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const gstin = String(fd.get('gstin') || '').trim().toUpperCase();
    const enabled = fd.has('gst_enabled');
    if (gstin && !GSTIN_RE.test(gstin)) { notify('Please enter a valid 15-character GSTIN.', false); return; }
    if (enabled && !GSTIN_RE.test(gstin)) { notify('Valid GSTIN is required before enabling GST on new bills.', false); return; }
    const next = normalizeGstStore(store);
    next.config = {
      ...next.config,
      legal_name: String(fd.get('legal_name') || '').trim(),
      trade_name: String(fd.get('trade_name') || '').trim(),
      gstin,
      state_code: fd.get('state_code') || '09',
      registration_status: fd.get('registration_status') || 'unregistered',
      tax_scheme: fd.get('tax_scheme') || 'regular',
      filing_frequency: fd.get('filing_frequency') || 'monthly',
      default_tax_mode: fd.get('default_tax_mode') || 'inclusive',
      invoice_prefix: String(fd.get('invoice_prefix') || 'RFM').trim(),
      accountant_name: String(fd.get('accountant_name') || '').trim(),
      address: String(fd.get('address') || '').trim(),
      gst_enabled: enabled,
    };
    const res = await saveGstStore(sb, next, {
      actorEmail,
      audit: { action: 'config_updated', entity: 'config', summary: `GSTIN ${gstin || '—'}, State ${next.config.state_code}, Scheme ${next.config.tax_scheme}, Filing ${next.config.filing_frequency}, Enabled ${enabled}` },
    });
    if (!res.ok) { notify(res.error, false); return; }
    store = res.store; periodType = store.config.filing_frequency;
    notify('GST configuration saved & logged in audit trail ✓'); broadcastGstChange(); render();
  });
}

function maybeBoot() {
  if (!dash || dash.hidden || !host) return;
  if (!loaded) loadAll();
}
if (dash) {
  new MutationObserver(maybeBoot).observe(dash, { attributes: true, attributeFilter: ['hidden'] });
  maybeBoot();
}
window.addEventListener('rfm:gst-remote', () => { if (loaded && !dash?.hidden) loadAll(); });
window.addEventListener('hashchange', () => { if (location.hash === '#sec-gst' && !dash?.hidden) loadAll(); });
