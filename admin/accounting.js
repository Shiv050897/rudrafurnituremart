// Rudra Furniture Mart — Admin Sole Proprietorship Accounting & Migration Console
// Mounts inside #sec-accounting. Zero window.alert/confirm/prompt.
// Enforces Sole Proprietorship rules, balanced Opening BS lock, immutable vouchers,
// 10-step verified manual register migration, live website register integration, and 17 reports.

import { sb } from './sb.js?v=1';
import {
  DEFAULT_BUSINESS_PROFILE,
  CHART_OF_ACCOUNTS,
  ACCOUNT_MAP,
  REGISTER_INTEGRATION_MAP,
  MIGRATION_SOURCE_TYPES,
  VOUCHER_TYPES,
  OBS_LABELS,
  fyFromDate,
  listFinancialYears,
  normalizeAccountingStore,
  getAllAccounts,
  validateOpeningBalanceSheet,
  buildOpeningVoucherFromSheet,
  createJournalVoucher,
  createProprietorshipQuickVoucher,
  reversePostedVoucher,
  addFixedAsset,
  parseCsvText,
  analyzeMigrationRows,
  commitApprovedMigrationBatch,
  buildLiveRegisterSnapshot,
  buildAccountingReports,
  fetchAccountingStore,
  saveAccountingStore,
  pushAudit,
  toCsv,
  fmtInr,
  r2,
  todayIST,
} from '../shared/accounting.js?v=1';
import { fetchGstStore, buildGstReports } from '../shared/gst.js?v=1';
import { fetchCapital } from '../shared/capital.js?v=1';

const $ = (s) => document.querySelector(s);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[c]));

let store = normalizeAccountingStore(null);
let gstStore = null;
let liveSnapshot = null;
let actorEmail = '';
let tab = 'overview'; // 'overview' | 'vouchers' | 'migration' | 'assets' | 'registers' | 'reports' | 'settings'
let reportView = 'trading';
let selectedFy = fyFromDate();
let flash = null; // { ok: bool, text: string }
let loaded = false;
let busy = false;
let reverseArmId = '';
let voucherLines = [
  { account_code: '5290', dr: '', cr: '' },
  { account_code: '1100', dr: '', cr: '' },
];

// 10-Step Migration Wizard state
let mig = {
  step: 1,
  file_name: '',
  file_type: '',
  register_type: 'cash_register',
  headers: [],
  raw_rows: [],
  mapping: { date: '', description: '', amount: '', debit: '', credit: '', reference: '', party: '', account_code: '', mode: '' },
  preview: null,
  reconciliation_confirmed: false,
  accountant_approved: false,
  notes: '',
};

function setFlash(ok, text) {
  flash = { ok, text };
  render();
  clearTimeout(setFlash._t);
  setFlash._t = setTimeout(() => { flash = null; renderFlashOnly(); }, 6500);
}

function renderFlashOnly() {
  const el = $('#acct-flash');
  if (!el) return;
  if (!flash) { el.innerHTML = ''; return; }
  el.innerHTML = `<div class="gst-flash ${flash.ok ? 'is-ok' : 'is-err'}">${esc(flash.text)}</div>`;
}

function downloadCsv(filename, headers, rows) {
  const blob = new Blob(['\uFEFF' + toCsv(headers, rows)], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}

function notifyChanged() {
  window.dispatchEvent(new CustomEvent('rfm:accounting-changed', { detail: { updated_at: store.updated_at } }));
}

async function loadData() {
  if (busy) return;
  busy = true;
  try {
    const [sessRes, acctRes, gstRes, capRes, ordRes, cbRes, wgRes, dueRes, prjRes] = await Promise.all([
      sb.auth.getSession(),
      fetchAccountingStore(sb),
      fetchGstStore(sb),
      fetchCapital(sb),
      sb.from('orders').select('id,total,status').limit(2000),
      sb.from('shop_cashbook').select('id,direction,amount,entry_date').limit(3000),
      sb.from('shop_worker_payments').select('id,amount,paid_on').limit(3000),
      sb.from('shop_dues').select('id,kind,amount,paid,settled_at').limit(1000),
      sb.from('projects').select('id').limit(500),
    ]);
    actorEmail = sessRes?.data?.session?.user?.email || '';
    store = normalizeAccountingStore(acctRes);
    gstStore = gstRes;
    selectedFy = store.profile.active_fy || fyFromDate();
    liveSnapshot = buildLiveRegisterSnapshot({
      orders: ordRes?.data || [],
      cashbook: cbRes?.data || [],
      wages: wgRes?.data || [],
      dues: dueRes?.data || [],
      projects: prjRes?.data || [],
      capital: capRes,
      gstStore,
    });
    loaded = true;
    render();
  } catch (err) {
    setFlash(false, err?.message || 'Failed to load accounting records.');
  } finally {
    busy = false;
  }
}

function acctOptionsHtml(selected = '', filterPrefix = '') {
  return getAllAccounts(store)
    .filter((a) => !filterPrefix || a.code.startsWith(filterPrefix))
    .map((a) => `<option value="${esc(a.code)}"${a.code === selected ? ' selected' : ''}>${esc(a.code)} · ${esc(a.name)}</option>`)
    .join('');
}

function buildGstRepForFy() {
  if (!gstStore) return null;
  const startMonth = `${selectedFy.slice(2, 6)}-04`;
  return buildGstReports(gstStore, { periodType: 'monthly', periodValue: startMonth });
}

function renderOverviewTab(rep) {
  const obs = store.opening_balance;
  const check = validateOpeningBalanceSheet(obs);
  const inputRow = (bucket, [key, label, code]) => `
    <label>${esc(label)} <small class="subtle">(${code})</small>
      <input type="number" step="0.01" min="${bucket === 'capital' && key === 'verified_adjustments' ? '-999999999' : '0'}"
        data-obs="${bucket}.${key}" value="${esc(obs[bucket]?.[key] ?? 0)}" ${obs.finalized ? 'readonly' : ''}>
    </label>`;

  return `
    <div class="gst-disclaimer">
      <b>Verified Business Structure:</b> ${esc(store.profile.business_name)} ·
      <span class="gst-badge is-ok">${esc(store.profile.legal_constitution)}</span> ·
      ${esc(store.profile.state)}, ${esc(store.profile.country)} · Double-Entry Accrual Accounting ·
      <b>Not a Pvt Ltd / LLP / Partnership.</b>
    </div>

    <div class="gst-kpis">
      <div class="gst-kpi"><small>Proprietor Capital (3100+3110)</small><b class="num">${fmtInr(rep.capital_account.closing_capital)}</b></div>
      <div class="gst-kpi is-warn"><small>Drawings &amp; Personal Exp (32xx)</small><b class="num">${fmtInr(rep.capital_account.total_drawings)}</b></div>
      <div class="gst-kpi"><small>Business Loans (Separate 23xx)</small><b class="num">${fmtInr(rep.balance_sheet.total_loans_separate)}</b></div>
      <div class="gst-kpi ${rep.pnl.net_profit >= 0 ? 'is-ok' : 'is-err'}"><small>Accrual Net Profit (${esc(selectedFy)})</small><b class="num">${fmtInr(rep.pnl.net_profit)}</b></div>
      <div class="gst-kpi ${rep.trial_balance.balanced ? 'is-ok' : 'is-err'}"><small>Trial Balance</small><b>${rep.trial_balance.balanced ? '✅ Balanced' : '⚠️ Check'}</b></div>
    </div>

    <div class="gst-card">
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px">
        <h3>📋 Formal Opening Balance Sheet — ${esc(obs.fy)}</h3>
        <span class="gst-badge ${obs.finalized ? 'is-ok' : (check.is_balanced && check.total_assets > 0 ? 'is-warn' : 'is-err')}">
          ${obs.finalized ? `✅ Finalized by ${esc(obs.finalized_by || 'Accountant')}` : (check.can_finalize ? '⚠️ Balanced — Ready to Finalize' : '🔒 Unbalanced / Draft')}
        </span>
      </div>
      <p class="subtle" style="margin:4px 0 10px">Enter verified business balances manually. Personal assets must <b>never</b> be added. The system strictly blocks finalization unless Assets = Liabilities + Capital and never auto-plugs differences into Proprietor Capital.</p>

      <div class="acct-obs-meta gst-form-grid" style="margin-bottom:10px">
        <label>As-of Date <input type="date" id="obs-date" value="${esc(obs.as_of_date)}" ${obs.finalized ? 'readonly' : ''}></label>
        <label>Accountant Notes <input type="text" id="obs-notes" maxlength="240" value="${esc(obs.accountant_notes || '')}" placeholder="Verification / register reference" ${obs.finalized ? 'readonly' : ''}></label>
      </div>

      <div class="acct-obs-grid">
        <div class="acct-obs-col">
          <h4>🟢 Assets <span class="num">(${fmtInr(check.total_assets, true)})</span></h4>
          <div class="gst-form-grid">${OBS_LABELS.assets.map((it) => inputRow('assets', it)).join('')}</div>
        </div>
        <div class="acct-obs-col">
          <h4>🟠 Liabilities <span class="num">(${fmtInr(check.total_liabilities, true)})</span></h4>
          <div class="gst-form-grid">${OBS_LABELS.liabilities.map((it) => inputRow('liabilities', it)).join('')}</div>
          <h4 style="margin-top:14px">🔵 Proprietor Capital <span class="num">(${fmtInr(check.total_capital, true)})</span></h4>
          <div class="gst-form-grid">${OBS_LABELS.capital.map((it) => inputRow('capital', it)).join('')}</div>
        </div>
      </div>

      <div class="gst-flash ${check.is_balanced && check.total_assets > 0 ? 'is-ok' : 'is-err'}" style="margin-top:12px" id="obs-balance-bar">
        Assets: <b class="num">${fmtInr(check.total_assets, true)}</b> ·
        Liabilities + Capital: <b class="num">${fmtInr(check.total_liab_and_cap, true)}</b> ·
        Difference: <b class="num">${fmtInr(check.difference, true)}</b> — ${esc(check.message)}
      </div>

      ${obs.finalized ? `
        <p class="subtle">Opening Balance Sheet is locked (${esc(obs.finalized_at?.slice(0, 10) || '')}). Any correction must be posted via an Accountant Reversal or Adjusting Journal Voucher.</p>
      ` : `
        <div class="gst-row-btns" style="margin-top:10px">
          <button type="button" class="secondary-btn" id="obs-save-draft">💾 Save Draft</button>
          <button type="button" class="primary-btn" id="obs-finalize" ${check.can_finalize ? '' : 'disabled'}>✅ Verify &amp; Finalize Opening Balance Sheet</button>
        </div>
      `}
    </div>

    <div class="gst-card">
      <h3>⚖️ Mandatory Sole Proprietorship Rules (Enforced Automatically)</h3>
      <ul class="acct-rules-list">
        <li>Money introduced by proprietor is credited to <b>Capital (3100/3110)</b> — never Revenue.</li>
        <li>Money withdrawn by proprietor is debited to <b>Drawings (3200)</b> — never Operating Expense.</li>
        <li>Personal expenses paid through business funds are debited to <b>Personal Expenses (3210)</b> — treated as Drawings.</li>
        <li>Business expenses paid personally by proprietor are debited to the <b>Expense</b> and credited to <b>Additional Capital (3110)</b>.</li>
        <li>Proprietor's personal assets are <b>excluded</b> from the business Balance Sheet.</li>
        <li>Business loans (<b>2300/2310</b>) are strictly separate from Proprietor Capital (<b>31xx</b>).</li>
      </ul>
    </div>`;
}

function renderVouchersTab() {
  const vouchers = [...(store.vouchers || [])].filter((v) => v.fy === selectedFy);
  return `
    <div class="gst-card">
      <h3>⚡ Quick Proprietorship Entries (Rule-Enforced)</h3>
      <form id="acct-quick-form" class="gst-form-grid">
        <label>Transaction Type
          <select name="kind" id="acct-quick-kind">
            <option value="capital_introduced">Capital Introduced (Dr Cash/Bank · Cr 3110)</option>
            <option value="drawings">Proprietor Drawings (Dr 3200 · Cr Cash/Bank)</option>
            <option value="personal_expense_business">Personal Expense Paid via Business (Dr 3210 · Cr Cash/Bank)</option>
            <option value="proprietor_paid_expense">Business Expense Paid Personally (Dr Expense · Cr 3110)</option>
            <option value="loan_received">Business Loan Received (Dr Bank · Cr 2300/2310)</option>
            <option value="loan_repayment">Business Loan Repayment (Dr 2300 + 5250 · Cr Cash/Bank)</option>
            <option value="interest_on_capital">Interest on Capital — Accountant Supported (Dr 5250 · Cr 3120)</option>
          </select>
        </label>
        <label>Date <input type="date" name="date" value="${todayIST()}" required></label>
        <label>Amount / Principal ₹ <input type="number" name="amount" min="0" step="0.01" required></label>
        <label>Interest ₹ (for loan repay) <input type="number" name="interest_amount" min="0" step="0.01" value="0"></label>
        <label>Mode / Loan Type
          <select name="mode">
            <option value="cash">Cash (1100)</option>
            <option value="bank">Bank / UPI (1110)</option>
            <option value="unsecured">Unsecured Borrowing (2310)</option>
          </select>
        </label>
        <label>Expense Account (if paid personally)
          <select name="expense_code">${acctOptionsHtml('5290', '5')}</select>
        </label>
        <label>Party / Reference <input type="text" name="ref" maxlength="80" placeholder="Receipt / Bank Ref / Lender"></label>
        <label class="gst-wide">Narration / Supporting Note <input type="text" name="narration" maxlength="220" placeholder="Clear description for accountant & audit trail"></label>
        <div class="gst-wide gst-row-btns">
          <button type="submit" class="primary-btn">✔ Post Rule-Verified Voucher</button>
        </div>
      </form>
    </div>

    <div class="gst-card">
      <h3>📝 General Double-Entry Journal Voucher</h3>
      <form id="acct-jv-form">
        <div class="gst-form-grid" style="margin-bottom:8px">
          <label>Date <input type="date" name="voucher_date" value="${todayIST()}" required></label>
          <label>Voucher Type
            <select name="voucher_type">${VOUCHER_TYPES.map((t) => `<option value="${esc(t.key)}"${t.key === 'journal' ? ' selected' : ''}>${esc(t.label)}</option>`).join('')}</select>
          </label>
          <label>Party Name <input type="text" name="party_name" maxlength="120"></label>
          <label>Project ID (optional) <input type="text" name="project_id" maxlength="80" placeholder="RFM-PRJ-..."></label>
          <label>Source Ref <input type="text" name="source_ref" maxlength="100"></label>
          <label class="gst-wide">Narration <input type="text" name="narration" maxlength="260" required></label>
        </div>
        <div id="acct-jv-lines">
          ${voucherLines.map((ln, idx) => `
            <div class="acct-jv-line">
              <select data-jvl="${idx}.account_code">${acctOptionsHtml(ln.account_code)}</select>
              <input type="number" step="0.01" min="0" placeholder="Debit ₹" data-jvl="${idx}.dr" value="${esc(ln.dr)}">
              <input type="number" step="0.01" min="0" placeholder="Credit ₹" data-jvl="${idx}.cr" value="${esc(ln.cr)}">
              <button type="button" class="gst-sm-btn" data-jv-del="${idx}" ${voucherLines.length <= 2 ? 'disabled' : ''}>✖</button>
            </div>`).join('')}
        </div>
        <div class="gst-row-btns" style="margin-top:8px">
          <button type="button" class="secondary-btn" id="acct-jv-addline">+ Add Line</button>
          <button type="submit" class="primary-btn">🔒 Post Immutable Voucher</button>
        </div>
      </form>
    </div>

    <div class="gst-card">
      <h3>📜 Posted Vouchers — ${esc(selectedFy)} (${vouchers.length})</h3>
      <p class="subtle">Posted vouchers cannot be edited or deleted. Use <b>Reverse</b> to create a formal audit-safe reversal entry.</p>
      <div class="gst-table-wrap">
        <table class="gst-table">
          <thead><tr><th>Date</th><th>Voucher #</th><th>Type</th><th>Narration / Provenance</th><th>Dr = Cr</th><th>Status / Action</th></tr></thead>
          <tbody>
            ${vouchers.length ? vouchers.slice(0, 120).map((v) => `
              <tr>
                <td>${esc(v.voucher_date)}</td>
                <td><b>${esc(v.voucher_no)}</b>${v.reverses_voucher_id ? '<br><small class="gst-warn">Reversal</small>' : ''}</td>
                <td>${esc(v.voucher_type)}</td>
                <td>${esc(v.narration)}${v.file_ref ? `<br><small class="subtle">📄 ${esc(v.file_ref)} Row ${esc(v.row_ref)}</small>` : ''}</td>
                <td class="num"><b>${fmtInr(v.total_dr, true)}</b></td>
                <td>
                  ${v.reversed_by_voucher_id
                    ? '<span class="gst-badge is-muted">Reversed</span>'
                    : (reverseArmId === v.id
                      ? `<div class="gst-act-col"><input type="text" class="gst-in-sm" id="rev-reason" placeholder="Reason"><button type="button" class="gst-sm-btn is-warn" data-rev-confirm="${esc(v.id)}">Confirm Reverse</button><button type="button" class="gst-sm-btn" data-rev-cancel>Cancel</button></div>`
                      : `<span class="gst-badge is-ok">🔒 Posted</span> <button type="button" class="gst-sm-btn" data-rev-arm="${esc(v.id)}">↩ Reverse</button>`)}
                </td>
              </tr>`).join('') : '<tr><td colspan="6" class="gst-empty-cell">No vouchers posted in this financial year yet.</td></tr>'}
          </tbody>
        </table>
      </div>
    </div>

    <div class="gst-card">
      <h3>🕵️ Transaction &amp; Change Audit Log (${store.audit_log.length})</h3>
      <div class="gst-table-wrap">
        <table class="gst-table">
          <thead><tr><th>Timestamp</th><th>Action</th><th>Summary</th><th>Actor</th></tr></thead>
          <tbody>
            ${store.audit_log.length ? store.audit_log.slice(0, 40).map((a) => `
              <tr>
                <td>${esc((a.at || '').replace('T', ' ').slice(0, 19))}</td>
                <td><b>${esc(a.action)}</b></td>
                <td>${esc(a.summary)}</td>
                <td>${esc(a.actor)}</td>
              </tr>`).join('') : '<tr><td colspan="4" class="gst-empty-cell">No audit events yet.</td></tr>'}
          </tbody>
        </table>
      </div>
    </div>`;
}

function renderMigrationTab() {
  const hdrOpts = (sel) => `<option value="">— Not mapped —</option>` +
    mig.headers.map((h) => `<option value="${esc(h)}"${h === sel ? ' selected' : ''}>${esc(h)}</option>`).join('');

  return `
    <div class="gst-card">
      <h3>📥 10-Step Manual Accounting Record Migration</h3>
      <p class="subtle">Upload Excel (.xlsx/.xls), CSV/TSV, or attach a PDF statement reference. Historical records are <b>never posted automatically</b> — review duplicates, missing fields, and opening balance reconciliation first.</p>
      <div class="acct-steps">
        ${['1. Upload', '2. Structure', '3. Map Columns', '4. Duplicates', '5. Missing Data', '6. Categorize', '7. Preview', '8. Reconcile', '9. CA Approval', '10. Import']
          .map((lbl, i) => `<span class="acct-step ${mig.step === i + 1 ? 'is-on' : (mig.step > i + 1 ? 'is-done' : '')}">${lbl}</span>`).join('')}
      </div>

      <div class="gst-form-grid" style="margin-top:12px">
        <label>Source Register / Record Type
          <select id="mig-reg-type">${MIGRATION_SOURCE_TYPES.map((t) => `<option value="${esc(t.key)}"${mig.register_type === t.key ? ' selected' : ''}>${esc(t.label)}</option>`).join('')}</select>
        </label>
        <label>Upload Excel (.xlsx/.xls), CSV, or PDF Reference
          <input type="file" id="mig-file" accept=".csv,.tsv,.xlsx,.xls,.pdf">
        </label>
      </div>

      ${mig.file_name ? `
        <div class="gst-flash is-ok" style="margin-top:10px">
          📄 File loaded: <b>${esc(mig.file_name)}</b> · ${mig.raw_rows.length} data rows · ${mig.headers.length} columns
          ${mig.file_type === 'pdf' ? ' (PDF tracked as statement reference — convert lines to CSV/Excel to post double-entry vouchers)' : ''}
        </div>
      ` : ''}

      ${mig.headers.length ? `
        <div style="margin-top:12px">
          <h4>Step 2 &amp; 3: Preview Structure &amp; Map Columns</h4>
          <div class="gst-form-grid">
            <label>Date column * <select data-mig-map="date">${hdrOpts(mig.mapping.date)}</select></label>
            <label>Description / Narration <select data-mig-map="description">${hdrOpts(mig.mapping.description)}</select></label>
            <label>Single Amount column <select data-mig-map="amount">${hdrOpts(mig.mapping.amount)}</select></label>
            <label>OR Debit column <select data-mig-map="debit">${hdrOpts(mig.mapping.debit)}</select></label>
            <label>OR Credit column <select data-mig-map="credit">${hdrOpts(mig.mapping.credit)}</select></label>
            <label>Reference / Bill # <select data-mig-map="reference">${hdrOpts(mig.mapping.reference)}</select></label>
            <label>Party / Customer / Supplier <select data-mig-map="party">${hdrOpts(mig.mapping.party)}</select></label>
            <label>Payment Mode (Cash/Bank) <select data-mig-map="mode">${hdrOpts(mig.mapping.mode)}</select></label>
            <label>Ledger Account Code <select data-mig-map="account_code">${hdrOpts(mig.mapping.account_code)}</select></label>
          </div>
          <div class="gst-row-btns" style="margin-top:10px">
            <button type="button" class="primary-btn" id="mig-run-analyze">🔎 Run Steps 4–7 (Detect Duplicates, Errors &amp; Preview)</button>
            <button type="button" class="secondary-btn" id="mig-reset">↺ Clear Wizard</button>
          </div>
        </div>
      ` : ''}

      ${mig.preview ? `
        <div style="margin-top:14px">
          <div class="gst-mini-kpis">
            <div class="gst-kpi"><small>Total Rows</small><b>${mig.preview.total_rows}</b></div>
            <div class="gst-kpi is-ok"><small>Ready to Post</small><b>${mig.preview.valid_count}</b></div>
            <div class="gst-kpi is-warn"><small>Duplicates Blocked</small><b>${mig.preview.duplicate_count}</b></div>
            <div class="gst-kpi is-err"><small>Missing / Errors</small><b>${mig.preview.error_count}</b></div>
            <div class="gst-kpi"><small>Ready Total</small><b class="num">${fmtInr(mig.preview.total_amount, true)}</b></div>
          </div>

          <div class="gst-table-wrap" style="margin-top:8px">
            <table class="gst-table">
              <thead><tr><th>Row</th><th>Date</th><th>Description</th><th>Ref</th><th>Amount</th><th>Ledger (Dr/Cr)</th><th>Status / Issues</th></tr></thead>
              <tbody>
                ${mig.preview.rows.slice(0, 120).map((r) => `
                  <tr>
                    <td>#${r.row_no}</td>
                    <td>${esc(r.date || '—')}</td>
                    <td>${esc(r.description)}</td>
                    <td>${esc(r.reference)}</td>
                    <td class="num">${fmtInr(r.amount, true)} (${r.direction === 'in' ? 'IN' : 'OUT'})</td>
                    <td>${esc(r.account_code)} ↔ ${esc(r.counter_account_code)}</td>
                    <td>
                      <span class="gst-badge ${r.status === 'ready' ? 'is-ok' : (r.status === 'duplicate' ? 'is-warn' : 'is-err')}">${esc(r.status.toUpperCase())}</span>
                      ${r.issues.length ? `<br><small class="subtle">${esc(r.issues.join(' · '))}</small>` : ''}
                    </td>
                  </tr>`).join('')}
              </tbody>
            </table>
          </div>

          <div class="gst-form-grid" style="margin-top:12px">
            <label class="gst-wide gst-check">
              <input type="checkbox" id="mig-chk-recon"${mig.reconciliation_confirmed ? ' checked' : ''}>
              <span><b>Step 8 — Reconcile Opening Balances:</b> I have checked the preview totals against the original manual register / bank / loan statement.</span>
            </label>
            <label class="gst-wide gst-check">
              <input type="checkbox" id="mig-chk-approve"${mig.accountant_approved ? ' checked' : ''}>
              <span><b>Step 9 — Authorized Accountant Approval:</b> I approve posting the <b>${mig.preview.valid_count}</b> valid non-duplicate rows (original file &amp; row references preserved).</span>
            </label>
            <label class="gst-wide">Approval / Reconciliation Notes <input type="text" id="mig-notes" maxlength="220" value="${esc(mig.notes)}" placeholder="e.g. Verified against physical cash book pages 1–42"></label>
            <div class="gst-wide gst-row-btns">
              <button type="button" class="primary-btn" id="mig-commit" ${(mig.reconciliation_confirmed && mig.accountant_approved && mig.preview.valid_count > 0) ? '' : 'disabled'}>✅ Step 10: Post Approved Migration Batch</button>
            </div>
          </div>
        </div>
      ` : ''}
    </div>

    <div class="gst-card">
      <h3>📚 Migration History &amp; File Provenance (${store.migration_batches.length})</h3>
      <div class="gst-table-wrap">
        <table class="gst-table">
          <thead><tr><th>File</th><th>Register</th><th>Posted</th><th>Duplicates Skipped</th><th>Errors</th><th>Total</th><th>Approved By</th></tr></thead>
          <tbody>
            ${store.migration_batches.length ? store.migration_batches.map((b) => `
              <tr>
                <td><b>${esc(b.file_name)}</b>${b.notes ? `<br><small class="subtle">${esc(b.notes)}</small>` : ''}</td>
                <td>${esc(b.register_type)}</td>
                <td class="gst-ok">${b.posted_count}</td>
                <td class="gst-warn">${b.duplicate_skipped}</td>
                <td class="gst-err">${b.error_count}</td>
                <td class="num">${fmtInr(b.total_amount, true)}</td>
                <td>${esc(b.approved_by)}<br><small class="subtle">${esc((b.approved_at || '').slice(0, 10))}</small></td>
              </tr>`).join('') : '<tr><td colspan="7" class="gst-empty-cell">No migration batches imported yet.</td></tr>'}
          </tbody>
        </table>
      </div>
    </div>`;
}

function renderAssetsTab(rep) {
  return `
    <div class="gst-card">
      <h3>🏭 Add Business Fixed Asset (Personal Assets Excluded)</h3>
      <p class="subtle">Only assets used for <b>Rudra Furniture Mart</b> belong in the Balance Sheet. Never include personal household assets.</p>
      <form id="acct-asset-form" class="gst-form-grid">
        <label>Asset Name * <input name="name" required maxlength="120" placeholder="e.g. Heavy Thickness Planer"></label>
        <label>Asset Class
          <select name="account_code">${acctOptionsHtml('1530', '15')}</select>
        </label>
        <label>Purchase Date <input type="date" name="purchase_date" value="${todayIST()}"></label>
        <label>Cost ₹ * <input type="number" name="cost" min="1" step="0.01" required></label>
        <label>Salvage Value ₹ <input type="number" name="salvage_value" min="0" step="0.01" value="0"></label>
        <label>Accumulated Dep. ₹ <input type="number" name="accumulated_dep" min="0" step="0.01" value="0"></label>
        <label>Method <select name="dep_method"><option value="wdv">WDV (Written Down Value)</option><option value="slm">SLM (Straight Line)</option></select></label>
        <label>Annual Rate % <input type="number" name="dep_rate_pct" min="0" max="100" step="0.5" value="15"></label>
        <label>Bill / Invoice Ref <input name="reference" maxlength="100"></label>
        <div class="gst-wide gst-row-btns">
          <button type="submit" class="primary-btn">➕ Add Business Asset</button>
        </div>
      </form>
    </div>

    <div class="gst-card">
      <h3>📋 Fixed Asset Register (${rep.fixed_assets.items.length})</h3>
      <div class="gst-table-wrap">
        <table class="gst-table">
          <thead><tr><th>Asset</th><th>Class</th><th>Acquired</th><th>Cost</th><th>Acc. Dep.</th><th>Method / Rate</th><th>Projected Dep.</th><th>Closing WDV</th></tr></thead>
          <tbody>
            ${rep.fixed_assets.items.length ? rep.fixed_assets.items.map((a) => `
              <tr>
                <td><b>${esc(a.name)}</b>${a.reference ? `<br><small class="subtle">${esc(a.reference)}</small>` : ''}</td>
                <td>${esc(ACCOUNT_MAP[a.account_code]?.name || a.account_code)}</td>
                <td>${esc(a.purchase_date)}</td>
                <td class="num">${fmtInr(a.cost, true)}</td>
                <td class="num">${fmtInr(a.accumulated_dep, true)}</td>
                <td>${esc(a.dep_method.toUpperCase())} @ ${a.dep_rate_pct}%</td>
                <td class="num">${fmtInr(a.annual_dep, true)}</td>
                <td class="num"><b>${fmtInr(a.closing_wdv, true)}</b></td>
              </tr>`).join('') : '<tr><td colspan="8" class="gst-empty-cell">No fixed assets recorded yet.</td></tr>'}
          </tbody>
        </table>
      </div>
      ${rep.fixed_assets.projected_annual_dep > 0 ? `
        <div class="gst-row-btns" style="margin-top:10px">
          <button type="button" class="secondary-btn" id="acct-post-dep">🧾 Post Annual Depreciation Voucher (${fmtInr(rep.fixed_assets.projected_annual_dep, true)})</button>
        </div>
      ` : ''}
    </div>

    <div class="gst-card">
      <h3>🏦 Business Loans vs Proprietor Capital Summary</h3>
      <div class="gst-mini-kpis">
        <div class="gst-kpi"><small>Secured / Bank Loans (2300)</small><b class="num">${fmtInr(rep.balance_sheet.liabilities.find((l) => l.code === '2300')?.amount || 0, true)}</b></div>
        <div class="gst-kpi"><small>Unsecured Borrowings (2310)</small><b class="num">${fmtInr(rep.balance_sheet.liabilities.find((l) => l.code === '2310')?.amount || 0, true)}</b></div>
        <div class="gst-kpi is-ok"><small>Proprietor Closing Capital</small><b class="num">${fmtInr(rep.capital_account.closing_capital, true)}</b></div>
      </div>
      <p class="subtle">Record loan receipts and principal/interest repayments from the <b>Vouchers &amp; Capital</b> tab so loans always stay separate from proprietor equity.</p>
    </div>`;
}

function renderRegistersTab() {
  const s = liveSnapshot || {};
  return `
    <div class="gst-card">
      <h3>🔗 Existing Website Register → Accounting Integration Map</h3>
      <p class="subtle">Live data already captured by the Website, Rudra Manager, and RUDRA WORKS flows directly into accounting — employees do <b>not</b> need to enter it twice.</p>
      <div class="gst-table-wrap">
        <table class="gst-table">
          <thead><tr><th>Existing Register</th><th>Accounting Module</th><th>Live Source</th><th>Ledger Codes</th><th>Status</th></tr></thead>
          <tbody>
            ${REGISTER_INTEGRATION_MAP.map((r) => `
              <tr>
                <td><b>${esc(r.register)}</b></td>
                <td>${esc(r.module)}</td>
                <td><code>${esc(r.source)}</code></td>
                <td>${esc(r.accounts)}</td>
                <td><span class="gst-badge ${r.status === 'live' ? 'is-ok' : (r.status === 'upload' ? 'is-warn' : 'is-muted')}">${esc(r.status.toUpperCase())}</span></td>
              </tr>`).join('')}
          </tbody>
        </table>
      </div>
    </div>

    <div class="gst-card">
      <h3>📊 Live Operational Snapshot (Read-Only Source Feed)</h3>
      <div class="gst-kpis">
        <div class="gst-kpi"><small>Live Orders (Sales)</small><b>${s.orders_count || 0}</b><small class="num">${fmtInr(s.orders_value || 0)}</small></div>
        <div class="gst-kpi"><small>Cash Book Entries</small><b>${s.cashbook_count || 0}</b><small class="num">In ${fmtInr(s.cash_in || 0)} · Out ${fmtInr(s.cash_out || 0)}</small></div>
        <div class="gst-kpi"><small>Wages Paid</small><b>${s.wages_count || 0}</b><small class="num">${fmtInr(s.wages_paid || 0)}</small></div>
        <div class="gst-kpi is-warn"><small>Open Receivables (Dues)</small><b class="num">${fmtInr(s.customer_dues_open || 0)}</b></div>
        <div class="gst-kpi is-err"><small>Open Payables (Suppliers)</small><b class="num">${fmtInr(s.supplier_dues_open || 0)}</b></div>
        <div class="gst-kpi"><small>GST Purchases</small><b>${s.gst_purchases_count || 0}</b><small class="num">${fmtInr(s.gst_purchases_taxable || 0)} excl. GST</small></div>
        <div class="gst-kpi"><small>Active Projects</small><b>${s.projects_count || 0}</b></div>
        <div class="gst-kpi is-ok"><small>Current Capital Base</small><b class="num">${fmtInr(s.capital_current || 0)}</b></div>
      </div>
    </div>`;
}

function renderReportsTab(rep) {
  const VIEWS = [
    ['trading', 'Trading'],
    ['pnl', 'P&L Account'],
    ['bs', 'Balance Sheet'],
    ['cf', 'Cash Flow'],
    ['capital', 'Capital & Drawings'],
    ['tb', 'Trial Balance'],
    ['gl', 'General Ledger'],
    ['daybook', 'Day Book'],
    ['cashbank', 'Cash / Bank Book'],
    ['rp', 'Receivables / Payables'],
    ['inv', 'Inventory'],
    ['projects', 'Project Profit'],
    ['gst', 'GST Summary'],
    ['tax', 'Income-Tax Support'],
  ];

  let body = '';
  if (reportView === 'trading') {
    body = `<h4>Trading Account (${esc(rep.fy)})</h4>
      <div class="gst-mini-kpis">
        <div class="gst-kpi"><small>Trading Sales (Excl. GST)</small><b class="num">${fmtInr(rep.trading.sales, true)}</b></div>
        <div class="gst-kpi is-warn"><small>Direct Costs / COGS</small><b class="num">${fmtInr(rep.trading.direct_costs, true)}</b></div>
        <div class="gst-kpi"><small>Closing Inventory</small><b class="num">${fmtInr(rep.trading.closing_inventory, true)}</b></div>
        <div class="gst-kpi ${rep.trading.gross_profit >= 0 ? 'is-ok' : 'is-err'}"><small>Gross Profit / Loss</small><b class="num">${fmtInr(rep.trading.gross_profit, true)}</b></div>
      </div>`;
  } else if (reportView === 'pnl') {
    body = `<h4>Profit &amp; Loss Account — Accrual Basis (${esc(rep.fy)})</h4>
      <p class="subtle">GST, Proprietor Capital, and Drawings are strictly excluded from Business Revenue and Operating Expenses.</p>
      <div class="gst-mini-kpis">
        <div class="gst-kpi"><small>Gross Profit</small><b class="num">${fmtInr(rep.pnl.gross_profit, true)}</b></div>
        <div class="gst-kpi"><small>Indirect Business Income</small><b class="num">${fmtInr(rep.pnl.indirect_income, true)}</b></div>
        <div class="gst-kpi is-warn"><small>Operating &amp; Finance Expenses</small><b class="num">${fmtInr(rep.pnl.operating_expenses, true)}</b></div>
        <div class="gst-kpi ${rep.pnl.net_profit >= 0 ? 'is-ok' : 'is-err'}"><small>Net Profit (Transferred to Capital)</small><b class="num">${fmtInr(rep.pnl.net_profit, true)}</b></div>
      </div>`;
  } else if (reportView === 'bs') {
    body = `<h4>Balance Sheet — Sole Proprietorship (${esc(rep.fy)})</h4>
      <div class="gst-flash ${rep.balance_sheet.balanced ? 'is-ok' : 'is-err'}">Assets: ${fmtInr(rep.balance_sheet.total_assets, true)} · Liabilities + Capital: ${fmtInr(rep.balance_sheet.total_liab_and_cap, true)} · Diff: ${fmtInr(rep.balance_sheet.difference, true)}</div>
      <div class="acct-obs-grid">
        <div class="gst-table-wrap"><table class="gst-table"><thead><tr><th>Business Assets (Personal Excluded)</th><th style="text-align:right">Amount ₹</th></tr></thead><tbody>
          ${rep.balance_sheet.assets.map((a) => `<tr><td>${esc(a.code)} · ${esc(a.name)}</td><td class="num" style="text-align:right">${fmtInr(a.amount, true)}</td></tr>`).join('') || '<tr><td colspan="2" class="gst-empty-cell">No asset balances yet.</td></tr>'}
          <tr class="gst-total-row"><td>Total Assets</td><td class="num" style="text-align:right">${fmtInr(rep.balance_sheet.total_assets, true)}</td></tr>
        </tbody></table></div>
        <div class="gst-table-wrap"><table class="gst-table"><thead><tr><th>Liabilities &amp; Proprietor Capital</th><th style="text-align:right">Amount ₹</th></tr></thead><tbody>
          ${rep.balance_sheet.liabilities.map((l) => `<tr><td>${esc(l.code)} · ${esc(l.name)}</td><td class="num" style="text-align:right">${fmtInr(l.amount, true)}</td></tr>`).join('')}
          <tr><td><b>3100–3210 · Proprietor Closing Capital</b></td><td class="num" style="text-align:right"><b>${fmtInr(rep.balance_sheet.closing_capital, true)}</b></td></tr>
          <tr class="gst-total-row"><td>Total Liabilities + Capital</td><td class="num" style="text-align:right">${fmtInr(rep.balance_sheet.total_liab_and_cap, true)}</td></tr>
        </tbody></table></div>
      </div>`;
  } else if (reportView === 'cf') {
    body = `<h4>Cash Flow Statement (${esc(rep.fy)})</h4>
      <div class="gst-mini-kpis">
        <div class="gst-kpi"><small>Operating Activities</small><b class="num">${fmtInr(rep.cash_flow.operating, true)}</b></div>
        <div class="gst-kpi"><small>Investing (Fixed Assets)</small><b class="num">${fmtInr(rep.cash_flow.investing, true)}</b></div>
        <div class="gst-kpi"><small>Financing (Capital/Drawings/Loans)</small><b class="num">${fmtInr(rep.cash_flow.financing, true)}</b></div>
        <div class="gst-kpi is-ok"><small>Closing Cash + Bank</small><b class="num">${fmtInr(rep.cash_flow.closing_cash + rep.cash_flow.closing_bank, true)}</b></div>
      </div>`;
  } else if (reportView === 'capital') {
    const c = rep.capital_account;
    body = `<h4>Proprietor Capital &amp; Drawings Account (${esc(rep.fy)})</h4>
      <div class="gst-table-wrap"><table class="gst-table"><tbody>
        <tr><td>Opening Proprietor Capital (3100)</td><td class="num" style="text-align:right">${fmtInr(c.opening_capital, true)}</td></tr>
        <tr><td>Add: Additional Capital Introduced (3110)</td><td class="num gst-ok" style="text-align:right">+${fmtInr(c.additional_capital, true)}</td></tr>
        <tr><td>Add: Interest on Capital (3120, if applicable)</td><td class="num" style="text-align:right">+${fmtInr(c.interest_on_capital, true)}</td></tr>
        <tr><td>Add/Less: Opening Capital Adjustment (3190, CA only)</td><td class="num" style="text-align:right">${fmtInr(c.accountant_adjustment, true)}</td></tr>
        <tr><td>Add: Net Profit for ${esc(rep.fy)}</td><td class="num" style="text-align:right">${fmtInr(c.net_profit, true)}</td></tr>
        <tr><td>Less: Proprietor Drawings (3200)</td><td class="num gst-err" style="text-align:right">-${fmtInr(c.drawings, true)}</td></tr>
        <tr><td>Less: Personal Expenses Paid via Business (3210)</td><td class="num gst-err" style="text-align:right">-${fmtInr(c.personal_expenses_paid, true)}</td></tr>
        <tr class="gst-total-row"><td>Closing Proprietor Capital</td><td class="num" style="text-align:right">${fmtInr(c.closing_capital, true)}</td></tr>
      </tbody></table></div>`;
  } else if (reportView === 'tb') {
    body = `<h4>Trial Balance (${esc(rep.fy)}) — ${rep.trial_balance.balanced ? '✅ Balanced' : '⚠️ Imbalance'}</h4>
      <div class="gst-table-wrap"><table class="gst-table"><thead><tr><th>Code</th><th>Account</th><th>Debit Bal ₹</th><th>Credit Bal ₹</th></tr></thead><tbody>
        ${rep.trial_balance.rows.map((r) => `<tr><td>${esc(r.code)}</td><td>${esc(r.name)}</td><td class="num">${r.closing_dr ? fmtInr(r.closing_dr, true) : '—'}</td><td class="num">${r.closing_cr ? fmtInr(r.closing_cr, true) : '—'}</td></tr>`).join('') || '<tr><td colspan="4" class="gst-empty-cell">No posted activity in this FY.</td></tr>'}
        <tr class="gst-total-row"><td colspan="2">Totals</td><td class="num">${fmtInr(rep.trial_balance.total_dr, true)}</td><td class="num">${fmtInr(rep.trial_balance.total_cr, true)}</td></tr>
      </tbody></table></div>`;
  } else if (reportView === 'gl') {
    body = `<h4>General Ledger (${rep.general_ledger.length} active accounts)</h4>` +
      (rep.general_ledger.map((a) => `<details class="gst-ed-box"><summary>${esc(a.code)} · ${esc(a.name)} <span>Dr ${fmtInr(a.dr_total, true)} / Cr ${fmtInr(a.cr_total, true)}</span></summary>
        <div class="gst-table-wrap" style="margin-top:8px"><table class="gst-table"><thead><tr><th>Date</th><th>Voucher</th><th>Narration</th><th>Dr ₹</th><th>Cr ₹</th></tr></thead><tbody>
          ${a.entries.map((e) => `<tr><td>${esc(e.date)}</td><td>${esc(e.voucher_no)}</td><td>${esc(e.narration)}</td><td class="num">${e.dr ? fmtInr(e.dr, true) : '—'}</td><td class="num">${e.cr ? fmtInr(e.cr, true) : '—'}</td></tr>`).join('')}
        </tbody></table></div></details>`).join('') || '<p class="subtle">No ledger entries yet.</p>');
  } else if (reportView === 'daybook') {
    body = `<h4>Day Book (${rep.day_book.length} posted vouchers)</h4>
      <div class="gst-table-wrap"><table class="gst-table"><thead><tr><th>Date</th><th>Voucher</th><th>Type</th><th>Narration</th><th>Amount ₹</th></tr></thead><tbody>
        ${rep.day_book.map((v) => `<tr><td>${esc(v.voucher_date)}</td><td>${esc(v.voucher_no)}</td><td>${esc(v.voucher_type)}</td><td>${esc(v.narration)}</td><td class="num">${fmtInr(v.total_dr, true)}</td></tr>`).join('') || '<tr><td colspan="5" class="gst-empty-cell">No vouchers yet.</td></tr>'}
      </tbody></table></div>`;
  } else if (reportView === 'cashbank') {
    body = `<h4>Cash Book (1100) — ${rep.cash_book.length} entries · Bank Book (1110) — ${rep.bank_book.length} entries</h4>
      <div class="gst-mini-kpis">
        <div class="gst-kpi"><small>Closing Cash in Hand (1100)</small><b class="num">${fmtInr(rep.cash_flow.closing_cash, true)}</b></div>
        <div class="gst-kpi"><small>Closing Bank Balance (1110)</small><b class="num">${fmtInr(rep.cash_flow.closing_bank, true)}</b></div>
      </div>
      <div class="gst-table-wrap"><table class="gst-table"><thead><tr><th>Book</th><th>Date</th><th>Voucher</th><th>Narration</th><th>In (Dr)</th><th>Out (Cr)</th></tr></thead><tbody>
        ${[...rep.cash_book.map((e) => ({ ...e, bk: 'Cash' })), ...rep.bank_book.map((e) => ({ ...e, bk: 'Bank' }))]
          .sort((a, b) => String(b.date).localeCompare(String(a.date)))
          .map((e) => `<tr><td>${e.bk}</td><td>${esc(e.date)}</td><td>${esc(e.voucher_no)}</td><td>${esc(e.narration)}</td><td class="num gst-ok">${e.dr ? fmtInr(e.dr, true) : '—'}</td><td class="num gst-err">${e.cr ? fmtInr(e.cr, true) : '—'}</td></tr>`).join('') || '<tr><td colspan="6" class="gst-empty-cell">No cash/bank entries yet.</td></tr>'}
      </tbody></table></div>`;
  } else if (reportView === 'rp') {
    const rp = rep.receivables_payables;
    body = `<h4>Receivables &amp; Payables</h4>
      <div class="gst-mini-kpis">
        <div class="gst-kpi"><small>Ledger Receivables (1200)</small><b class="num">${fmtInr(rp.receivables_ledger, true)}</b></div>
        <div class="gst-kpi is-warn"><small>Live Open Customer Dues</small><b class="num">${fmtInr(rp.live?.customer_dues_open || 0, true)}</b></div>
        <div class="gst-kpi"><small>Ledger Payables (2100)</small><b class="num">${fmtInr(rp.payables_ledger, true)}</b></div>
        <div class="gst-kpi is-err"><small>Live Open Supplier Dues</small><b class="num">${fmtInr(rp.live?.supplier_dues_open || 0, true)}</b></div>
        <div class="gst-kpi"><small>Labour Payable (2110)</small><b class="num">${fmtInr(rp.labour_payable_ledger, true)}</b></div>
        <div class="gst-kpi"><small>Customer Advances (2120)</small><b class="num">${fmtInr(rp.customer_advances_ledger, true)}</b></div>
      </div>`;
  } else if (reportView === 'inv') {
    const iv = rep.inventory_valuation;
    body = `<h4>Inventory Valuation (${esc(rep.fy)})</h4>
      <div class="gst-mini-kpis">
        <div class="gst-kpi"><small>Raw Material &amp; Timber (1300)</small><b class="num">${fmtInr(iv.raw_material, true)}</b></div>
        <div class="gst-kpi"><small>Work in Progress (1310)</small><b class="num">${fmtInr(iv.work_in_progress, true)}</b></div>
        <div class="gst-kpi"><small>Finished Goods (1320)</small><b class="num">${fmtInr(iv.finished_goods, true)}</b></div>
        <div class="gst-kpi is-ok"><small>Total Inventory Value</small><b class="num">${fmtInr(iv.total, true)}</b></div>
      </div>`;
  } else if (reportView === 'projects') {
    body = `<h4>Project Profitability</h4>
      <div class="gst-table-wrap"><table class="gst-table"><thead><tr><th>Project ID</th><th>Revenue ₹</th><th>Cost ₹</th><th>Profit ₹</th></tr></thead><tbody>
        ${rep.project_profitability.map((p) => `<tr><td><b>${esc(p.project)}</b></td><td class="num">${fmtInr(p.revenue, true)}</td><td class="num">${fmtInr(p.cost, true)}</td><td class="num"><b>${fmtInr(p.profit, true)}</b></td></tr>`).join('') || '<tr><td colspan="4" class="gst-empty-cell">Tag vouchers with Project ID to track ledger profitability.</td></tr>'}
      </tbody></table></div>`;
  } else if (reportView === 'gst') {
    const gs = rep.gst_summary;
    body = `<h4>GST Reports Integration</h4>
      ${gs ? `<div class="gst-mini-kpis">
        <div class="gst-kpi"><small>Sales excl. GST</small><b class="num">${fmtInr(gs.sales_excl_gst, true)}</b></div>
        <div class="gst-kpi is-warn"><small>Output GST Collected</small><b class="num">${fmtInr(gs.gst_collected, true)}</b></div>
        <div class="gst-kpi is-ok"><small>Eligible ITC</small><b class="num">${fmtInr(gs.eligible_itc, true)}</b></div>
        <div class="gst-kpi"><small>Net GST Payable</small><b class="num">${fmtInr(gs.net_gst_payable, true)}</b></div>
      </div>` : ''}
      <a class="gst-strip-link" href="#sec-gst">🧾 Open full GST, HSN, Purchase ITC &amp; GSTR-1/3B/2B Console →</a>`;
  } else if (reportView === 'tax') {
    const tc = rep.tax_computation;
    body = `<h4>Income-Tax Computation Support — ${esc(tc.assessment_year)}</h4>
      <div class="gst-disclaimer">${esc(tc.disclaimer)}</div>
      <div class="gst-mini-kpis">
        <div class="gst-kpi"><small>Configured Regime</small><b>${esc(String(tc.regime || '').toUpperCase())}</b></div>
        <div class="gst-kpi"><small>Business Net Profit</small><b class="num">${fmtInr(tc.business_net_profit, true)}</b></div>
        <div class="gst-kpi"><small>Asset Register Dep. Est.</small><b class="num">${fmtInr(tc.depreciation_register_estimate, true)}</b></div>
        <div class="gst-kpi"><small>Tax Payments Recorded</small><b class="num">${fmtInr(tc.tax_paid_recorded, true)}</b></div>
      </div>
      <p class="subtle">Applicable flags (never assumed): 44AD=${tc.flags.presumptive_44ad_applicable ? 'Yes' : 'No'} · 44AB Audit=${tc.flags.tax_audit_44ab_applicable ? 'Yes' : 'No'} · TDS=${tc.flags.tds_applicable ? 'Yes' : 'No'} · TCS=${tc.flags.tcs_applicable ? 'Yes' : 'No'} · Advance Tax=${tc.flags.advance_tax_applicable ? 'Yes' : 'No'}</p>`;
  }

  return `
    <div class="gst-card">
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px">
        <h3>📈 Proprietorship Financial Reports (${esc(rep.fy)})</h3>
        <div class="gst-row-btns">
          <button type="button" class="secondary-btn" id="acct-export-tb">⬇ Export Trial Balance CSV</button>
          <button type="button" class="secondary-btn" id="acct-export-daybook">⬇ Export Day Book CSV</button>
        </div>
      </div>
      <div class="gst-subtabs">
        ${VIEWS.map(([k, l]) => `<button type="button" data-acct-rep="${k}" class="${reportView === k ? 'is-on' : ''}">${esc(l)}</button>`).join('')}
      </div>
      ${body}
    </div>`;
}

function renderSettingsTab() {
  const p = store.profile;
  const tc = p.tax_config || DEFAULT_BUSINESS_PROFILE.tax_config;
  return `
    <div class="gst-card">
      <h3>⚙️ Sole Proprietorship Business Profile &amp; Tax Settings</h3>
      <form id="acct-profile-form" class="gst-form-grid">
        <label>Business Name <input name="business_name" value="${esc(p.business_name)}" required></label>
        <label>Legal Constitution (Locked) <input value="Sole Proprietorship" readonly></label>
        <label>State <input value="${esc(p.state)} (${esc(p.state_code)})" readonly></label>
        <label>Proprietor Name <input name="proprietor_name" value="${esc(p.proprietor_name)}" maxlength="120"></label>
        <label>Authorized Accountant / CA Name <input name="accountant_name" value="${esc(p.accountant_name)}" maxlength="120"></label>
        <label>CA Membership No. <input name="accountant_membership_no" value="${esc(p.accountant_membership_no)}" maxlength="40"></label>
        <label>Masked PAN (optional) <input name="pan_masked" value="${esc(p.pan_masked)}" maxlength="20" placeholder="XXXXX1234X"></label>
        <label>Udyam Registration (optional) <input name="udyam_no" value="${esc(p.udyam_no)}" maxlength="40"></label>
        <label>Active Financial Year
          <select name="active_fy">${listFinancialYears().map((fy) => `<option value="${fy}"${fy === p.active_fy ? ' selected' : ''}>${fy}</option>`).join('')}</select>
        </label>
        <label>Assessment Year <input name="assessment_year" value="${esc(tc.assessment_year)}" maxlength="20"></label>
        <label>Income-Tax Regime
          <select name="regime">
            <option value="new"${tc.regime === 'new' ? ' selected' : ''}>New Regime (115BAC)</option>
            <option value="old"${tc.regime === 'old' ? ' selected' : ''}>Old Regime</option>
            <option value="review_pending"${tc.regime === 'review_pending' ? ' selected' : ''}>Pending CA Review</option>
          </select>
        </label>
        <label class="gst-wide">Business Activity <textarea name="business_activity" rows="2">${esc(p.business_activity)}</textarea></label>
        <label class="gst-check"><input type="checkbox" name="presumptive_44ad_applicable"${tc.presumptive_44ad_applicable ? ' checked' : ''}> Sec 44AD Applicable</label>
        <label class="gst-check"><input type="checkbox" name="tax_audit_44ab_applicable"${tc.tax_audit_44ab_applicable ? ' checked' : ''}> Tax Audit (44AB) Applicable</label>
        <label class="gst-check"><input type="checkbox" name="tds_applicable"${tc.tds_applicable ? ' checked' : ''}> TDS Applicable</label>
        <label class="gst-check"><input type="checkbox" name="tcs_applicable"${tc.tcs_applicable ? ' checked' : ''}> TCS Applicable</label>
        <label class="gst-check"><input type="checkbox" name="advance_tax_applicable"${tc.advance_tax_applicable ? ' checked' : ''}> Advance Tax Applicable</label>
        <div class="gst-wide gst-row-btns"><button type="submit" class="primary-btn">💾 Save Business &amp; Tax Settings</button></div>
      </form>
    </div>`;
}

function render() {
  const host = $('#sec-accounting');
  if (!host) return;
  const rep = buildAccountingReports(store, { fy: selectedFy, gstReports: buildGstRepForFy(), liveSnapshot });

  host.innerHTML = `
    <div class="panel-head">
      <div>
        <div class="kicker">SOLE PROPRIETORSHIP · DOUBLE-ENTRY ACCRUAL ACCOUNTING</div>
        <h2>📚 Business Accounting &amp; Migration Console <small class="en">Rudra Furniture Mart · Uttar Pradesh, India</small></h2>
      </div>
      <div class="inquiry-controls">
        <select id="acct-fy-select" class="gst-in-sm" aria-label="Financial Year">
          ${listFinancialYears().map((fy) => `<option value="${fy}"${fy === selectedFy ? ' selected' : ''}>${fy}</option>`).join('')}
        </select>
        <button type="button" class="secondary-btn" id="acct-refresh">🔄 Refresh</button>
      </div>
    </div>

    <div id="acct-flash"></div>

    <div class="gst-tabs">
      <button type="button" data-acct-tab="overview" class="${tab === 'overview' ? 'is-on' : ''}">📋 Opening BS &amp; Overview</button>
      <button type="button" data-acct-tab="vouchers" class="${tab === 'vouchers' ? 'is-on' : ''}">✍️ Vouchers &amp; Capital</button>
      <button type="button" data-acct-tab="migration" class="${tab === 'migration' ? 'is-on' : ''}">📥 10-Step Migration</button>
      <button type="button" data-acct-tab="assets" class="${tab === 'assets' ? 'is-on' : ''}">🏭 Assets &amp; Loans</button>
      <button type="button" data-acct-tab="registers" class="${tab === 'registers' ? 'is-on' : ''}">🔗 Live Registers</button>
      <button type="button" data-acct-tab="reports" class="${tab === 'reports' ? 'is-on' : ''}">📈 Reports (17)</button>
      <button type="button" data-acct-tab="settings" class="${tab === 'settings' ? 'is-on' : ''}">⚙️ Profile &amp; Tax</button>
    </div>

    <div class="gst-body">
      ${tab === 'overview' ? renderOverviewTab(rep) : ''}
      ${tab === 'vouchers' ? renderVouchersTab() : ''}
      ${tab === 'migration' ? renderMigrationTab() : ''}
      ${tab === 'assets' ? renderAssetsTab(rep) : ''}
      ${tab === 'registers' ? renderRegistersTab() : ''}
      ${tab === 'reports' ? renderReportsTab(rep) : ''}
      ${tab === 'settings' ? renderSettingsTab() : ''}
    </div>`;

  renderFlashOnly();
  bindEvents(host, rep);
}

function bindEvents(host, rep) {
  host.querySelector('#acct-refresh')?.addEventListener('click', loadData);
  host.querySelector('#acct-fy-select')?.addEventListener('change', (e) => {
    selectedFy = e.target.value;
    render();
  });
  host.querySelectorAll('[data-acct-tab]').forEach((b) => {
    b.addEventListener('click', () => { tab = b.dataset.acctTab; render(); });
  });
  host.querySelectorAll('[data-acct-rep]').forEach((b) => {
    b.addEventListener('click', () => { reportView = b.dataset.acctRep; render(); });
  });

  // Opening Balance Sheet live validation
  const refreshObsLive = () => {
    const check = validateOpeningBalanceSheet(store.opening_balance);
    const bar = host.querySelector('#obs-balance-bar');
    if (bar) {
      bar.className = `gst-flash ${check.is_balanced && check.total_assets > 0 ? 'is-ok' : 'is-err'}`;
      bar.innerHTML = `Assets: <b class="num">${fmtInr(check.total_assets, true)}</b> · Liabilities + Capital: <b class="num">${fmtInr(check.total_liab_and_cap, true)}</b> · Difference: <b class="num">${fmtInr(check.difference, true)}</b> — ${esc(check.message)}`;
    }
    const finBtn = host.querySelector('#obs-finalize');
    if (finBtn) finBtn.disabled = !check.can_finalize;
  };
  host.querySelectorAll('[data-obs]').forEach((inp) => {
    inp.addEventListener('input', () => {
      const [bucket, key] = inp.dataset.obs.split('.');
      store.opening_balance[bucket][key] = Number(inp.value) || 0;
      refreshObsLive();
    });
  });
  host.querySelector('#obs-date')?.addEventListener('change', (e) => {
    store.opening_balance.as_of_date = e.target.value;
    store.opening_balance.fy = fyFromDate(e.target.value);
  });
  host.querySelector('#obs-notes')?.addEventListener('input', (e) => {
    store.opening_balance.accountant_notes = e.target.value;
  });
  host.querySelector('#obs-save-draft')?.addEventListener('click', async () => {
    const res = await saveAccountingStore(sb, store, {
      actorEmail,
      audit: { action: 'obs_draft_saved', entity: 'opening_balance', entity_id: store.opening_balance.fy, summary: 'Saved Opening Balance Sheet draft' },
    });
    if (!res.ok) { setFlash(false, res.error); return; }
    store = res.store; notifyChanged();
    setFlash(true, 'Opening Balance Sheet draft saved.');
  });
  host.querySelector('#obs-finalize')?.addEventListener('click', async () => {
    const built = buildOpeningVoucherFromSheet(store.opening_balance, actorEmail || 'admin');
    if (!built.ok) { setFlash(false, built.error); return; }
    const next = normalizeAccountingStore(store);
    next.opening_balance.finalized = true;
    next.opening_balance.finalized_at = new Date().toISOString();
    next.opening_balance.finalized_by = actorEmail || 'admin';
    next.vouchers.unshift(built.voucher);
    const res = await saveAccountingStore(sb, next, {
      actorEmail,
      audit: { action: 'obs_finalized', entity: 'opening_balance', entity_id: next.opening_balance.fy, summary: `Finalized balanced Opening Balance Sheet (${fmtInr(built.voucher.total_dr, true)})` },
    });
    if (!res.ok) { setFlash(false, res.error); return; }
    store = res.store; notifyChanged();
    setFlash(true, `Opening Balance Sheet finalized & locked via ${built.voucher.voucher_no}.`);
  });

  // Quick Proprietorship Voucher
  host.querySelector('#acct-quick-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const built = createProprietorshipQuickVoucher(String(fd.get('kind')), {
      date: String(fd.get('date')),
      amount: Number(fd.get('amount') || 0),
      interest_amount: Number(fd.get('interest_amount') || 0),
      mode: String(fd.get('mode') || 'cash'),
      expense_code: String(fd.get('expense_code') || '5290'),
      ref: String(fd.get('ref') || ''),
      narration: String(fd.get('narration') || ''),
      actor: actorEmail || 'admin',
    });
    if (!built.ok) { setFlash(false, built.error); return; }
    const next = normalizeAccountingStore(store);
    next.vouchers.unshift(built.voucher);
    const res = await saveAccountingStore(sb, next, {
      actorEmail,
      audit: { action: 'voucher_posted', entity: 'voucher', entity_id: built.voucher.id, summary: `${built.voucher.voucher_no} (${built.voucher.voucher_type}) ${fmtInr(built.voucher.total_dr, true)}` },
    });
    if (!res.ok) { setFlash(false, res.error); return; }
    store = res.store; notifyChanged();
    setFlash(true, `Posted ${built.voucher.voucher_no} (${fmtInr(built.voucher.total_dr, true)}).`);
  });

  // General Double-Entry Voucher
  host.querySelectorAll('[data-jvl]').forEach((el) => {
    el.addEventListener('input', () => {
      const [idx, field] = el.dataset.jvl.split('.');
      voucherLines[Number(idx)][field] = el.value;
    });
  });
  host.querySelector('#acct-jv-addline')?.addEventListener('click', () => {
    voucherLines.push({ account_code: '1100', dr: '', cr: '' });
    render();
  });
  host.querySelectorAll('[data-jv-del]').forEach((btn) => {
    btn.addEventListener('click', () => {
      voucherLines.splice(Number(btn.dataset.jvDel), 1);
      render();
    });
  });
  host.querySelector('#acct-jv-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const built = createJournalVoucher({
      voucher_date: String(fd.get('voucher_date')),
      voucher_type: String(fd.get('voucher_type')),
      party_name: String(fd.get('party_name') || ''),
      project_id: String(fd.get('project_id') || ''),
      source_ref: String(fd.get('source_ref') || ''),
      narration: String(fd.get('narration') || ''),
      lines: voucherLines,
      created_by: actorEmail || 'admin',
    });
    if (!built.ok) { setFlash(false, built.error); return; }
    const next = normalizeAccountingStore(store);
    next.vouchers.unshift(built.voucher);
    const res = await saveAccountingStore(sb, next, {
      actorEmail,
      audit: { action: 'voucher_posted', entity: 'voucher', entity_id: built.voucher.id, summary: `${built.voucher.voucher_no}: ${built.voucher.narration}` },
    });
    if (!res.ok) { setFlash(false, res.error); return; }
    store = res.store;
    voucherLines = [{ account_code: '5290', dr: '', cr: '' }, { account_code: '1100', dr: '', cr: '' }];
    notifyChanged();
    setFlash(true, `Posted immutable voucher ${built.voucher.voucher_no}.`);
  });

  // Reversal workflow
  host.querySelectorAll('[data-rev-arm]').forEach((b) => b.addEventListener('click', () => { reverseArmId = b.dataset.revArm; render(); }));
  host.querySelector('[data-rev-cancel]')?.addEventListener('click', () => { reverseArmId = ''; render(); });
  host.querySelector('[data-rev-confirm]')?.addEventListener('click', async (e) => {
    const id = e.target.dataset.revConfirm;
    const reason = host.querySelector('#rev-reason')?.value?.trim() || 'Accountant correction';
    const rv = reversePostedVoucher(store, id, reason, actorEmail || 'admin');
    if (!rv.ok) { setFlash(false, rv.error); return; }
    const res = await saveAccountingStore(sb, rv.store, { actorEmail });
    if (!res.ok) { setFlash(false, res.error); return; }
    store = res.store; reverseArmId = ''; notifyChanged();
    setFlash(true, `Issued reversal voucher ${rv.reversal.voucher_no}.`);
  });

  // Migration wizard
  host.querySelector('#mig-reg-type')?.addEventListener('change', (e) => { mig.register_type = e.target.value; });
  host.querySelector('#mig-file')?.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    mig.file_name = file.name;
    mig.preview = null;
    mig.reconciliation_confirmed = false;
    mig.accountant_approved = false;
    const ext = file.name.split('.').pop().toLowerCase();
    try {
      if (ext === 'pdf') {
        mig.file_type = 'pdf';
        mig.headers = [];
        mig.raw_rows = [];
        mig.step = 2;
        setFlash(true, `PDF "${file.name}" logged as source reference. Convert tabular lines to CSV/Excel to run double-entry row validation.`);
        return;
      }
      if (ext === 'xlsx' || ext === 'xls') {
        mig.file_type = 'xlsx';
        const XLSX = await import('https://esm.sh/xlsx@0.18.5');
        const buf = await file.arrayBuffer();
        const wb = XLSX.read(buf, { type: 'array' });
        const sheet = wb.Sheets[wb.SheetNames[0]];
        const matrix = XLSX.utils.sheet_to_json(sheet, { header: 1, raw: false });
        mig.headers = (matrix[0] || []).map((c) => String(c ?? '').trim());
        mig.raw_rows = matrix.slice(1).filter((r) => Array.isArray(r) && r.some((c) => String(c ?? '').trim() !== ''));
      } else {
        mig.file_type = 'csv';
        const txt = await file.text();
        const parsed = parseCsvText(txt);
        mig.headers = parsed.headers;
        mig.raw_rows = parsed.rows;
      }
      // Best-effort auto-map suggestions (user reviews & confirms before posting)
      const findHdr = (re) => mig.headers.find((h) => re.test(h)) || '';
      mig.mapping = {
        date: findHdr(/date|तारीख/i),
        description: findHdr(/desc|narration|particular|detail|विवरण/i),
        amount: findHdr(/^amt|^amount|total|रक़म|रकम/i),
        debit: findHdr(/debit|\bdr\b|withdrawal|paid/i),
        credit: findHdr(/credit|\bcr\b|deposit|received/i),
        reference: findHdr(/ref|bill|inv|voucher|cheque|utr/i),
        party: findHdr(/party|name|customer|supplier|vendor/i),
        account_code: findHdr(/account|ledger|code/i),
        mode: findHdr(/mode|cash|bank|upi/i),
      };
      mig.step = 3;
      render();
    } catch (err) {
      setFlash(false, err?.message || 'Could not parse uploaded file.');
    }
  });
  host.querySelectorAll('[data-mig-map]').forEach((sel) => {
    sel.addEventListener('change', () => { mig.mapping[sel.dataset.migMap] = sel.value; });
  });
  host.querySelector('#mig-run-analyze')?.addEventListener('click', () => {
    mig.preview = analyzeMigrationRows({
      file_name: mig.file_name,
      register_type: mig.register_type,
      headers: mig.headers,
      raw_rows: mig.raw_rows,
      mapping: mig.mapping,
      existing_vouchers: store.vouchers,
    });
    mig.step = 7;
    render();
  });
  host.querySelector('#mig-reset')?.addEventListener('click', () => {
    mig = { step: 1, file_name: '', file_type: '', register_type: 'cash_register', headers: [], raw_rows: [], mapping: { date: '', description: '', amount: '', debit: '', credit: '', reference: '', party: '', account_code: '', mode: '' }, preview: null, reconciliation_confirmed: false, accountant_approved: false, notes: '' };
    render();
  });
  host.querySelector('#mig-chk-recon')?.addEventListener('change', (e) => { mig.reconciliation_confirmed = e.target.checked; if (mig.reconciliation_confirmed) mig.step = Math.max(mig.step, 8); render(); });
  host.querySelector('#mig-chk-approve')?.addEventListener('change', (e) => { mig.accountant_approved = e.target.checked; if (mig.accountant_approved) mig.step = 9; render(); });
  host.querySelector('#mig-notes')?.addEventListener('input', (e) => { mig.notes = e.target.value; });
  host.querySelector('#mig-commit')?.addEventListener('click', async () => {
    const out = commitApprovedMigrationBatch(store, mig.preview, {
      accountant_approved: mig.accountant_approved,
      reconciliation_confirmed: mig.reconciliation_confirmed,
      actor: actorEmail || 'accountant',
      notes: mig.notes,
    });
    if (!out.ok) { setFlash(false, out.error); return; }
    const res = await saveAccountingStore(sb, out.store, { actorEmail });
    if (!res.ok) { setFlash(false, res.error); return; }
    store = res.store;
    mig.step = 10;
    const posted = out.batch.posted_count;
    mig.preview = null; mig.raw_rows = []; mig.headers = []; mig.file_name = '';
    mig.reconciliation_confirmed = false; mig.accountant_approved = false;
    notifyChanged();
    setFlash(true, `Migration approved & posted ${posted} double-entry vouchers with original file/row references preserved.`);
  });

  // Fixed Assets & Depreciation
  host.querySelector('#acct-asset-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const out = addFixedAsset(store, Object.fromEntries(fd.entries()), actorEmail || 'admin');
    if (!out.ok) { setFlash(false, out.error); return; }
    const res = await saveAccountingStore(sb, out.store, { actorEmail });
    if (!res.ok) { setFlash(false, res.error); return; }
    store = res.store; notifyChanged();
    setFlash(true, `Added business asset "${out.asset.name}".`);
  });
  host.querySelector('#acct-post-dep')?.addEventListener('click', async () => {
    const totalDep = r2(rep.fixed_assets.projected_annual_dep);
    if (totalDep <= 0) return;
    const built = createJournalVoucher({
      voucher_type: 'depreciation',
      voucher_date: todayIST(),
      narration: `Annual depreciation per Fixed Asset Register (${selectedFy})`,
      source_ref: `DEP-${selectedFy}`,
      created_by: actorEmail || 'admin',
      lines: [
        { account_code: '5260', dr: totalDep, cr: 0 },
        { account_code: '1599', dr: 0, cr: totalDep },
      ],
    });
    if (!built.ok) { setFlash(false, built.error); return; }
    const next = normalizeAccountingStore(store);
    next.fixed_assets = next.fixed_assets.map((a) => {
      const calc = rep.fixed_assets.items.find((x) => x.id === a.id);
      return calc ? { ...a, accumulated_dep: r2((Number(a.accumulated_dep) || 0) + calc.annual_dep) } : a;
    });
    next.vouchers.unshift(built.voucher);
    const res = await saveAccountingStore(sb, next, {
      actorEmail,
      audit: { action: 'depreciation_posted', entity: 'voucher', entity_id: built.voucher.id, summary: `Posted depreciation ${fmtInr(totalDep, true)}` },
    });
    if (!res.ok) { setFlash(false, res.error); return; }
    store = res.store; notifyChanged();
    setFlash(true, `Posted depreciation voucher ${built.voucher.voucher_no}.`);
  });

  // CSV Exports
  host.querySelector('#acct-export-tb')?.addEventListener('click', () => {
    downloadCsv(`RFM-TrialBalance-${selectedFy}.csv`, ['Code', 'Account', 'Group', 'Debit Closing', 'Credit Closing'],
      rep.trial_balance.rows.map((r) => [r.code, r.name, r.group, r.closing_dr, r.closing_cr]));
  });
  host.querySelector('#acct-export-daybook')?.addEventListener('click', () => {
    downloadCsv(`RFM-DayBook-${selectedFy}.csv`, ['Date', 'Voucher #', 'Type', 'Narration', 'Party', 'Total Dr=Cr', 'File Ref', 'Row Ref'],
      rep.day_book.map((v) => [v.voucher_date, v.voucher_no, v.voucher_type, v.narration, v.party_name, v.total_dr, v.file_ref, v.row_ref]));
  });

  // Profile & Tax Settings
  host.querySelector('#acct-profile-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const next = normalizeAccountingStore(store);
    next.profile.business_name = String(fd.get('business_name') || 'Rudra Furniture Mart').trim();
    next.profile.legal_constitution = 'Sole Proprietorship';
    next.profile.proprietor_name = String(fd.get('proprietor_name') || '').trim();
    next.profile.accountant_name = String(fd.get('accountant_name') || '').trim();
    next.profile.accountant_membership_no = String(fd.get('accountant_membership_no') || '').trim();
    next.profile.pan_masked = String(fd.get('pan_masked') || '').trim();
    next.profile.udyam_no = String(fd.get('udyam_no') || '').trim();
    next.profile.active_fy = String(fd.get('active_fy') || fyFromDate());
    next.profile.business_activity = String(fd.get('business_activity') || '').trim();
    next.profile.tax_config = {
      ...next.profile.tax_config,
      assessment_year: String(fd.get('assessment_year') || '').trim(),
      regime: String(fd.get('regime') || 'new'),
      presumptive_44ad_applicable: fd.has('presumptive_44ad_applicable'),
      tax_audit_44ab_applicable: fd.has('tax_audit_44ab_applicable'),
      tds_applicable: fd.has('tds_applicable'),
      tcs_applicable: fd.has('tcs_applicable'),
      advance_tax_applicable: fd.has('advance_tax_applicable'),
    };
    const res = await saveAccountingStore(sb, next, {
      actorEmail,
      audit: { action: 'profile_updated', entity: 'profile', entity_id: 'business', summary: 'Updated Sole Proprietorship profile & tax regime settings' },
    });
    if (!res.ok) { setFlash(false, res.error); return; }
    store = res.store; selectedFy = store.profile.active_fy; notifyChanged();
    setFlash(true, 'Sole Proprietorship profile & income-tax settings saved.');
  });
}

window.addEventListener('rfm:accounting-remote', () => {
  if (loaded && !$('#sec-accounting')?.classList.contains('page-off')) loadData();
});

async function checkBoot() {
  const dash = $('#dashboard');
  if (!dash || dash.hidden) return;
  const { data: { session } } = await sb.auth.getSession();
  if (!session) return;
  if (!loaded) loadData();
}

const dashEl = $('#dashboard');
if (dashEl) new MutationObserver(checkBoot).observe(dashEl, { attributes: true, attributeFilter: ['hidden'] });
checkBoot();
