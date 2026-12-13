// RUDRA WORKS — Manager Business Control, 4-Tab Approval Queue, 10 Ledgers & Audit Trail
import { t, getLang, money, esc, fmtDate, fmtDateTime } from './i18n.js';
import { REPORT_DEFS, buildReportData, exportReportXLSX, exportAllReportsXLSX, exportReportPDF, renderReportTableHTML, filterLedgers } from './reports.js';

const LEDGER_LIST = [
  { id: 'cash_inflow', hi: '1. कैश आया (Cash Inflow)', en: '1. Cash Inflow Ledger' },
  { id: 'cash_outflow', hi: '2. कैश गया (Cash Outflow)', en: '2. Cash Outflow Ledger' },
  { id: 'customer_receivables', hi: '3. ग्राहक बकाया (Receivables)', en: '3. Customer Receivables' },
  { id: 'supplier_payables', hi: '4. सप्लायर देनदारी (Payables)', en: '4. Supplier Payables' },
  { id: 'carpenter_attendance', hi: '5. कारीगर हाजिरी', en: '5. Carpenter Attendance' },
  { id: 'carpenter_wages', hi: '6. कारीगर मजदूरी', en: '6. Carpenter Wages' },
  { id: 'raw_material', hi: '7. कच्चा माल ख़रीद', en: '7. Raw Material Purchase' },
  { id: 'operating_expenses', hi: '8. दैनिक व्यापार खर्च', en: '8. Daily Operating Expenses' },
  { id: 'home_expenses', hi: '9. घर का खर्च (अलग)', en: '9. Home Expenses (Separate)' },
  { id: 'project_expenses', hi: '10. प्रोजेक्ट खर्च', en: '10. Project-wise Expenses' },
];

export function createManagerController(ctx) {
  const mState = {
    section: 'overview', // overview | approvals | ledgers | reports | workers | audit
    approvalTab: 'pending', // pending | approved | rejected | correction_requested
    selectedLedger: 'cash_inflow',
    selectedReport: 'daily_cash',
    datePreset: 'all', // all | today | yesterday | week | month | custom
    from: '',
    to: '',
    worker: '',
    category: '',
    search: '',
  };

  function getActiveDateFilters() {
    const today = ctx.state.today || new Date().toISOString().slice(0, 10);
    const d = new Date(today + 'T00:00:00');
    if (mState.datePreset === 'today') return { from: today, to: today };
    if (mState.datePreset === 'yesterday') {
      const y = new Date(d.getTime() - 86400000).toISOString().slice(0, 10);
      return { from: y, to: y };
    }
    if (mState.datePreset === 'week') {
      const w = new Date(d.getTime() - 6 * 86400000).toISOString().slice(0, 10);
      return { from: w, to: today };
    }
    if (mState.datePreset === 'month') {
      return { from: today.slice(0, 7) + '-01', to: today };
    }
    if (mState.datePreset === 'custom') return { from: mState.from, to: mState.to };
    return { from: '', to: '' };
  }

  function currentFilterObj() {
    const df = getActiveDateFilters();
    return { from: df.from, to: df.to, worker: mState.worker, category: mState.category, search: mState.search };
  }

  function statusLabel(st) {
    if (st === 'approved') return t('stApproved');
    if (st === 'rejected') return t('stRejected');
    if (st === 'correction_requested') return t('stCorrection');
    return t('stPending');
  }

  function renderSubmissionPayload(sub) {
    const p = sub.current_payload || {};
    const hi = getLang() === 'hi';
    if (sub.sub_type === 'money_received') {
      return (p.sources || []).map((s) => `
        <div style="display:flex;justify-content:space-between;padding:4px 0;border-bottom:1px dashed #E7DCCA">
          <span><b>${esc(s.source === 'furniture_sale' ? (hi ? 'फ़र्नीचर बिक्री' : 'Furniture Sale') : s.source === 'other_income' ? (hi ? 'अन्य आमदनी' : 'Other Income') : (hi ? 'ग्राहक से पैसा' : 'Customer Payment'))}</b>${s.customer_name ? ` · ${esc(s.customer_name)}` : ''}${s.customer_phone ? ` (${esc(s.customer_phone)})` : ''}${s.note ? ` — ${esc(s.note)}` : ''}</span>
          <span class="num"><b>${money(s.amount)}</b> · ${esc(String(s.payment_mode || 'cash').toUpperCase())}</span>
        </div>
      `).join('');
    }
    if (sub.sub_type === 'customer_recovery') {
      return `
        <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-top:6px">
          <div class="rw-summary-cell"><small>${t('prevOutstanding')}</small><strong>${money(p.previous_outstanding)}</strong></div>
          <div class="rw-summary-cell"><small>${t('receivedToday')}</small><strong style="color:var(--in)">${money(p.received_today)}</strong></div>
          <div class="rw-summary-cell"><small>${t('remainingOutstanding')}</small><strong>${money(p.remaining_outstanding)}</strong></div>
        </div>
        ${p.order_label ? `<div class="rw-hint">${hi ? 'ऑर्डर / प्रोजेक्ट' : 'Order / Project'}: <b>${esc(p.order_label)}</b></div>` : ''}
      `;
    }
    if (sub.sub_type === 'attendance_wages') {
      return `
        <div style="margin-top:6px">
          ${(p.workers || []).map((w) => `
            <div style="display:flex;justify-content:space-between;padding:4px 0;border-bottom:1px dashed #E7DCCA;font-size:14px">
              <span><b>${esc(w.worker_name)}</b> · ${esc(w.attendance_status)}${Number(w.overtime_hours) > 0 ? ` (+${w.overtime_hours}h OT)` : ''}</span>
              <span class="num">${hi ? 'बना' : 'Wage'} ${money(w.wage_earned)} · ${hi ? 'दिया' : 'Paid'} <b>${money(w.paid_today)}</b> · ${hi ? 'बाक़ी' : 'Rem'} ${money(w.remaining_payable)}</span>
            </div>
          `).join('')}
        </div>
      `;
    }
    if (sub.sub_type === 'daily_expenses') {
      return (p.expenses || []).map((e) => `
        <div style="display:flex;justify-content:space-between;padding:4px 0;border-bottom:1px dashed #E7DCCA;font-size:14px">
          <span>
            <b>${esc(hi ? (e.category_hi || e.category_code) : (e.category_en || e.category_code))}</b>
            ${e.is_household ? ` <span style="color:var(--warn)">[${hi ? 'घर खर्च' : 'Household'}]</span>` : ''}
            ${e.sub_item_label ? ` · ${esc(e.sub_item_label)}` : ''}
            ${e.description ? ` — ${esc(e.description)}` : ''}
            ${e.paid_to ? ` (${esc(e.paid_to)})` : ''}
            ${e.customer_project_label ? ` · 📁 ${esc(e.customer_project_label)}` : ''}
          </span>
          <span class="num"><b>${money(e.amount)}</b> · ${esc(String(e.payment_mode || 'cash').toUpperCase())}</span>
        </div>
      `).join('');
    }
    if (sub.sub_type === 'dues_paid') {
      return `
        <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-top:6px">
          <div class="rw-summary-cell"><small>${t('prevOutstanding')}</small><strong>${money(p.previous_outstanding)}</strong></div>
          <div class="rw-summary-cell"><small>${t('amountPaidToday')}</small><strong style="color:var(--out)">${money(p.amount_paid)}</strong></div>
          <div class="rw-summary-cell"><small>${t('remainingOutstanding')}</small><strong>${money(p.remaining_outstanding)}</strong></div>
        </div>
        <div class="rw-hint">${hi ? 'प्रकार' : 'Type'}: <b>${esc(p.liability_type)}</b> · ${esc(p.creditor_name)}</div>
      `;
    }
    return '';
  }

  function renderFilterBar() {
    const hi = getLang() === 'hi';
    const workers = ctx.state.workers || [];
    const cats = ctx.state.categories || [];
    return `
      <div class="rw-filter-bar">
        <select id="mgr-f-preset" aria-label="Date range">
          <option value="all" ${mState.datePreset === 'all' ? 'selected' : ''}>${t('allDates')}</option>
          <option value="today" ${mState.datePreset === 'today' ? 'selected' : ''}>${t('today')}</option>
          <option value="yesterday" ${mState.datePreset === 'yesterday' ? 'selected' : ''}>${t('yesterday')}</option>
          <option value="week" ${mState.datePreset === 'week' ? 'selected' : ''}>${t('thisWeek')}</option>
          <option value="month" ${mState.datePreset === 'month' ? 'selected' : ''}>${t('thisMonth')}</option>
          <option value="custom" ${mState.datePreset === 'custom' ? 'selected' : ''}>${t('customRange')}</option>
        </select>
        ${mState.datePreset === 'custom' ? `
          <input type="date" id="mgr-f-from" value="${esc(mState.from)}">
          <input type="date" id="mgr-f-to" value="${esc(mState.to)}">
        ` : ''}
        <select id="mgr-f-worker">
          <option value="">${hi ? 'सभी कारीगर' : 'All Workers'}</option>
          ${workers.map((w) => `<option value="${esc(w.id)}" ${mState.worker === w.id ? 'selected' : ''}>${esc(w.name)}</option>`).join('')}
        </select>
        <select id="mgr-f-cat">
          <option value="">${hi ? 'सभी श्रेणियाँ' : 'All Categories'}</option>
          ${cats.map((c) => `<option value="${esc(c.code)}" ${mState.category === c.code ? 'selected' : ''}>${esc(hi ? c.hi : c.en)}</option>`).join('')}
        </select>
        <input type="search" id="mgr-f-search" placeholder="${hi ? 'खोजें (ID, नाम, नोट)...' : 'Search ID, party, note...'}" value="${esc(mState.search)}" style="flex:1;min-width:160px">
      </div>
    `;
  }

  function renderOverview() {
    const k = ctx.state.kpis || {};
    const hi = getLang() === 'hi';
    const pendingList = (ctx.state.submissions || []).filter((s) => s.status === 'pending');

    return `
      ${pendingList.length > 0 ? `
        <div class="rw-offline-bar" style="background:var(--out-soft);border-color:var(--out-line);color:var(--out-dark)">
          <span>🔔 ${hi ? `${pendingList.length} एंट्री आपकी मंज़ूरी के लिए रुकी हैं। मंज़ूर करने पर ही आधिकारिक खाते अपडेट होंगे।` : `${pendingList.length} worker submissions waiting for your approval before updating official accounts.`}</span>
          <button type="button" class="rw-btn out sm" data-mgr-nav="approvals">${hi ? 'मंज़ूरी देखें' : 'Review Now'}</button>
        </div>
      ` : ''}

      <div class="rw-kpi-grid">
        <div class="rw-kpi">
          <div class="rw-kpi-lbl">${hi ? 'आज पैसा आया (मंज़ूर)' : "Today's Money In"}</div>
          <div class="rw-kpi-val in num">${money(k.today_money_in)}</div>
        </div>
        <div class="rw-kpi">
          <div class="rw-kpi-lbl">${hi ? 'आज पैसा गया (मंज़ूर)' : "Today's Money Out"}</div>
          <div class="rw-kpi-val out num">${money(k.today_money_out)}</div>
        </div>
        <div class="rw-kpi">
          <div class="rw-kpi-lbl">${hi ? 'आज का नेट कैश' : "Today's Net Cash"}</div>
          <div class="rw-kpi-val num">${money(k.today_net_cash)}</div>
        </div>
        <div class="rw-kpi" style="cursor:pointer" data-mgr-nav="approvals">
          <div class="rw-kpi-lbl">${hi ? 'मंज़ूरी बाक़ी' : 'Pending Approvals'}</div>
          <div class="rw-kpi-val warn num">${k.pending_approvals || 0}</div>
        </div>
        <div class="rw-kpi">
          <div class="rw-kpi-lbl">${hi ? 'ग्राहक बकाया (लेना है)' : 'Total Customer Dues'}</div>
          <div class="rw-kpi-val in num">${money(k.total_customer_dues)}</div>
        </div>
        <div class="rw-kpi">
          <div class="rw-kpi-lbl">${hi ? 'सप्लायर बकाया (देना है)' : 'Total Supplier Dues'}</div>
          <div class="rw-kpi-val out num">${money(k.total_supplier_dues)}</div>
        </div>
        <div class="rw-kpi">
          <div class="rw-kpi-lbl">${hi ? 'कारीगर मजदूरी बाक़ी' : 'Carpenter Wage Payables'}</div>
          <div class="rw-kpi-val warn num">${money(k.carpenter_wage_payables)}</div>
        </div>
        <div class="rw-kpi">
          <div class="rw-kpi-lbl">${hi ? 'मासिक दुकान खर्च' : 'Monthly Biz Expenses'}</div>
          <div class="rw-kpi-val num">${money(k.monthly_business_expenses)}</div>
          <div class="rw-hint" style="margin:2px 0 0">${hi ? 'घर खर्च (अलग)' : 'Home (Sep)'}: ${money(k.monthly_home_expenses)}</div>
        </div>
      </div>

      <div class="rw-card">
        <div class="rw-card-head">
          <h2>${hi ? 'मंज़ूरी के लिए नवीनतम एंट्री' : 'Latest Pending Submissions'}</h2>
          <button type="button" class="rw-btn soft sm" data-mgr-nav="approvals">${hi ? 'सभी देखें' : 'View All'}</button>
        </div>
        ${pendingList.length ? pendingList.slice(0, 5).map(renderApprovalCard).join('') : `<div class="rw-empty">${hi ? 'अभी कोई एंट्री मंज़ूरी के लिए बाक़ी नहीं है।' : 'No pending submissions right now.'}</div>`}
      </div>
    `;
  }

  function renderApprovalCard(sub) {
    const hi = getLang() === 'hi';
    const isIn = sub.entry_group === 'money_in';
    const canReview = sub.status === 'pending' || sub.status === 'correction_requested';
    const canAdminFix = ctx.state.user?.isAdmin && sub.status === 'approved';
    return `
      <article class="rw-entry-row" data-sub-id="${esc(sub.id)}">
        <div class="rw-entry-top">
          <div>
            <div class="rw-entry-code">${esc(sub.rw_code)} · ${fmtDate(sub.entry_date)} · ${fmtDateTime(sub.created_at)}</div>
            <div style="font-size:17px;font-weight:800;margin:2px 0">${esc(sub.summary_title)}</div>
            <div style="font-size:13px;color:var(--ink-soft)">
              👷 <b>${esc(sub.submitted_by_name || sub.submitted_by_email)}</b> ·
              <span class="rw-status ${esc(sub.status)}">${esc(statusLabel(sub.status))}</span>
              ${sub.revision_count > 1 ? ` · Rev #${sub.revision_count}` : ''}
            </div>
          </div>
          <div class="rw-entry-amt ${isIn ? 'in' : 'out'}">${isIn ? '+' : '-'}${money(sub.total_amount)}</div>
        </div>

        <div style="margin-top:10px">${renderSubmissionPayload(sub)}</div>

        ${sub.notes ? `<div class="rw-hint">📝 ${esc(sub.notes)}</div>` : ''}
        ${sub.voice_note ? `<div class="rw-hint">🎙️ ${esc(sub.voice_note)}</div>` : ''}

        ${(sub.attachments || []).length ? `
          <div class="rw-thumbs" style="margin-top:8px">
            ${sub.attachments.map((url) => `<div class="rw-thumb"><img src="${esc(url)}" alt="Receipt" data-zoom-img="${esc(url)}"></div>`).join('')}
          </div>
        ` : ''}

        ${sub.review_reason ? `<div class="rw-reason-box">${hi ? 'कारण / टिप्पणी' : 'Reason'}: ${esc(sub.review_reason)} ${sub.reviewed_by_email ? `(${esc(sub.reviewed_by_email)})` : ''}</div>` : ''}

        <div class="rw-btn-row" style="margin-top:12px">
          ${canReview ? `
            <button type="button" class="rw-btn in sm" data-review-act="approve" data-id="${esc(sub.id)}">✅ ${t('approve')}</button>
            <button type="button" class="rw-btn warn sm" data-review-act="request_correction" data-id="${esc(sub.id)}">✏️ ${t('reqCorrection')}</button>
            <button type="button" class="rw-btn danger sm" data-review-act="reject" data-id="${esc(sub.id)}">✖ ${t('reject')}</button>
          ` : ''}
          <button type="button" class="rw-btn soft sm" data-view-audit="${esc(sub.id)}">📜 ${hi ? 'इतिहास' : 'Audit Trail'}</button>
          ${canAdminFix ? `<button type="button" class="rw-btn soft sm" data-admin-fix="${esc(sub.id)}">👑 ${hi ? 'एडमिन सुधार' : 'Admin Override'}</button>` : ''}
        </div>
      </article>
    `;
  }

  function renderApprovals() {
    const hi = getLang() === 'hi';
    const subs = ctx.state.submissions || [];
    const counts = {
      pending: subs.filter((s) => s.status === 'pending').length,
      approved: subs.filter((s) => s.status === 'approved').length,
      rejected: subs.filter((s) => s.status === 'rejected').length,
      correction_requested: subs.filter((s) => s.status === 'correction_requested').length,
    };
    const f = currentFilterObj();
    const list = subs.filter((s) => {
      if (s.status !== mState.approvalTab) return false;
      if (f.from && s.entry_date < f.from) return false;
      if (f.to && s.entry_date > f.to) return false;
      if (f.search) {
        const q = f.search.toLowerCase();
        const hay = `${s.rw_code} ${s.summary_title} ${s.submitted_by_name} ${s.notes || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    return `
      ${renderFilterBar()}
      <div class="rw-tabs-4">
        <button type="button" class="rw-tab-btn ${mState.approvalTab === 'pending' ? 'active' : ''}" data-app-tab="pending">${hi ? 'मंज़ूरी बाक़ी' : 'Pending'} (${counts.pending})</button>
        <button type="button" class="rw-tab-btn ${mState.approvalTab === 'approved' ? 'active' : ''}" data-app-tab="approved">${hi ? 'मंज़ूर रिकॉर्ड' : 'Approved'} (${counts.approved})</button>
        <button type="button" class="rw-tab-btn ${mState.approvalTab === 'rejected' ? 'active' : ''}" data-app-tab="rejected">${hi ? 'अस्वीकृत' : 'Rejected'} (${counts.rejected})</button>
        <button type="button" class="rw-tab-btn ${mState.approvalTab === 'correction_requested' ? 'active' : ''}" data-app-tab="correction_requested">${hi ? 'सुधार माँगा गया' : 'Corrections'} (${counts.correction_requested})</button>
      </div>
      ${list.length ? list.map(renderApprovalCard).join('') : `<div class="rw-empty">${hi ? 'इस सूची में कोई एंट्री नहीं है।' : 'No entries in this tab.'}</div>`}
    `;
  }

  function renderLedgers() {
    const hi = getLang() === 'hi';
    const f = currentFilterObj();
    const rows = filterLedgers(ctx.state.ledgers || [], f)
      .filter((l) => l.ledger_name === mState.selectedLedger)
      .sort((a, b) => String(b.entry_date).localeCompare(String(a.entry_date)));
    const totalAmt = rows.reduce((s, l) => s + (Number(l.amount) || 0), 0);

    return `
      ${renderFilterBar()}
      <div class="rw-card">
        <div class="rw-card-head">
          <h2>${hi ? 'आधिकारिक 10 खाते (केवल मंज़ूर)' : '10 Official Accounting Ledgers (Approved Only)'}</h2>
          <strong class="num" style="font-size:18px">${hi ? 'योग' : 'Total'}: ${money(totalAmt)}</strong>
        </div>
        <div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:14px">
          ${LEDGER_LIST.map((l) => `
            <button type="button" class="rw-btn sm ${mState.selectedLedger === l.id ? 'primary' : 'soft'}" data-ledger-id="${l.id}">
              ${esc(hi ? l.hi : l.en)}
            </button>
          `).join('')}
        </div>
        ${rows.length ? `
          <div class="rw-table-wrap">
            <table class="rw-table">
              <thead>
                <tr>
                  <th>${hi ? 'तारीख़' : 'Date'}</th>
                  <th>ID</th>
                  <th>${hi ? 'व्यक्ति / पक्ष' : 'Party / Worker'}</th>
                  <th>${hi ? 'विवरण' : 'Description'}</th>
                  <th>${hi ? 'तरीका' : 'Mode'}</th>
                  <th class="num">${hi ? 'रक़म' : 'Amount'}</th>
                </tr>
              </thead>
              <tbody>
                ${rows.map((r) => `
                  <tr>
                    <td>${fmtDate(r.entry_date)}</td>
                    <td class="num">${esc(r.rw_code)}</td>
                    <td>${esc(r.party_name || '—')}</td>
                    <td>${esc(r.description || r.category_code || '—')}</td>
                    <td>${esc(String(r.payment_mode || '—').toUpperCase())}</td>
                    <td class="num"><b>${money(r.amount)}</b></td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        ` : `<div class="rw-empty">${hi ? 'इस खाते में अभी कोई मंज़ूर प्रविष्टि नहीं है।' : 'No approved entries in this ledger yet.'}</div>`}
      </div>
    `;
  }

  function renderReports() {
    const hi = getLang() === 'hi';
    const f = currentFilterObj();
    const rep = buildReportData(mState.selectedReport, ctx.state, f);

    return `
      ${renderFilterBar()}
      <div class="rw-card">
        <div class="rw-card-head">
          <h2>${esc(rep.title)}</h2>
          <div class="rw-btn-row">
            <button type="button" class="rw-btn in sm" id="mgr-exp-xlsx">📊 Excel (.xlsx)</button>
            <button type="button" class="rw-btn primary sm" id="mgr-exp-pdf">📄 PDF</button>
            <button type="button" class="rw-btn soft sm" id="mgr-exp-all">📦 ${hi ? 'सभी 10 रिपोर्ट (Excel)' : 'All 10 Reports (Excel)'}</button>
          </div>
        </div>
        <div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:12px">
          ${REPORT_DEFS.map((d) => `
            <button type="button" class="rw-btn sm ${mState.selectedReport === d.id ? 'primary' : 'soft'}" data-rep-id="${d.id}">
              ${esc(hi ? d.hi : d.en)}
            </button>
          `).join('')}
        </div>
        <p class="rw-hint" style="font-weight:700;color:var(--walnut)">${esc(rep.summary)}</p>
        ${renderReportTableHTML(rep)}
      </div>
    `;
  }

  function renderWorkers() {
    const hi = getLang() === 'hi';
    const workers = ctx.state.workers || [];
    return `
      <div class="rw-card">
        <div class="rw-card-head">
          <h2>${hi ? 'कारीगर और रोज़ की मजदूरी प्रबंधन' : 'Worker & Daily Wage Management'}</h2>
          <button type="button" class="rw-btn primary sm" id="mgr-add-worker">+ ${hi ? 'नया कारीगर जोड़ें' : 'Add Worker'}</button>
        </div>
        <p class="rw-hint">${hi ? 'मजदूरी दर केवल मैनेजर/एडमिन बदल सकते हैं। कारीगर ऐप में यह सुरक्षित (लॉक) रहती है।' : 'Daily wage rates are controlled exclusively by Managers/Admins and cannot be edited by carpenters.'}</p>
        <div class="rw-table-wrap">
          <table class="rw-table">
            <thead>
              <tr>
                <th>${hi ? 'नाम' : 'Name'}</th>
                <th>${hi ? 'काम / भूमिका' : 'Role'}</th>
                <th>${hi ? 'मोबाइल' : 'Phone'}</th>
                <th class="num">${hi ? 'रोज़ की मजदूरी' : 'Daily Wage'}</th>
                <th>${hi ? 'स्थिति' : 'Status'}</th>
                <th>${hi ? 'कार्रवाई' : 'Action'}</th>
              </tr>
            </thead>
            <tbody>
              ${workers.map((w) => `
                <tr>
                  <td><b>${esc(w.name)}</b></td>
                  <td>${esc(w.role || 'कारीगर')}</td>
                  <td class="num">${esc(w.phone || '—')}</td>
                  <td class="num"><b>${money(w.daily_wage)}</b></td>
                  <td><span class="rw-status ${w.active ? 'approved' : 'rejected'}">${w.active ? (hi ? 'सक्रिय' : 'Active') : (hi ? 'बंद' : 'Inactive')}</span></td>
                  <td>
                    <button type="button" class="rw-btn soft sm" data-edit-worker="${esc(w.id)}">${hi ? 'दर बदलें' : 'Edit Wage'}</button>
                    <button type="button" class="rw-btn soft sm" data-toggle-worker="${esc(w.id)}" data-active="${w.active ? '1' : '0'}">${w.active ? (hi ? 'बंद करें' : 'Deactivate') : (hi ? 'चालू करें' : 'Activate')}</button>
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;
  }

  function renderAudit() {
    const hi = getLang() === 'hi';
    const logs = ctx.state.audit_logs || [];
    return `
      <div class="rw-card">
        <div class="rw-card-head">
          <h2>${hi ? 'संपूर्ण ऑडिट रिकॉर्ड (अपूरणीय इतिहास)' : 'Immutable Audit & Approval Trail'}</h2>
        </div>
        ${logs.length ? `
          <div class="rw-table-wrap">
            <table class="rw-table">
              <thead>
                <tr>
                  <th>${hi ? 'समय' : 'Time'}</th>
                  <th>ID</th>
                  <th>${hi ? 'कार्रवाई' : 'Action'}</th>
                  <th>${hi ? 'द्वारा' : 'Actor'}</th>
                  <th>${hi ? 'कारण / टिप्पणी' : 'Reason'}</th>
                </tr>
              </thead>
              <tbody>
                ${logs.map((l) => `
                  <tr>
                    <td>${fmtDateTime(l.created_at)}</td>
                    <td class="num"><b>${esc(l.rw_code)}</b></td>
                    <td>${esc(l.action)} (${esc(l.previous_status || 'new')} → ${esc(l.new_status || '—')})</td>
                    <td>${esc(l.actor_name || l.actor_email || '—')} [${esc(l.actor_role)}]</td>
                    <td>${esc(l.reason || '—')}</td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        ` : `<div class="rw-empty">${hi ? 'अभी कोई ऑडिट रिकॉर्ड नहीं है।' : 'No audit events yet.'}</div>`}
      </div>
    `;
  }

  function render() {
    const k = ctx.state.kpis || {};
    const body =
      mState.section === 'approvals' ? renderApprovals() :
      mState.section === 'ledgers' ? renderLedgers() :
      mState.section === 'reports' ? renderReports() :
      mState.section === 'workers' ? renderWorkers() :
      mState.section === 'audit' ? renderAudit() :
      renderOverview();

    return `
      <div class="rw-mgr-layout">
        <aside class="rw-mgr-nav">
          <button type="button" class="${mState.section === 'overview' ? 'active' : ''}" data-mgr-nav="overview"><span>📊 ${t('overview')}</span></button>
          <button type="button" class="${mState.section === 'approvals' ? 'active' : ''}" data-mgr-nav="approvals">
            <span>✅ ${t('approvals')}</span>
            ${k.pending_approvals > 0 ? `<span class="rw-mgr-badge">${k.pending_approvals}</span>` : ''}
          </button>
          <button type="button" class="${mState.section === 'ledgers' ? 'active' : ''}" data-mgr-nav="ledgers"><span>📒 ${t('ledgers')}</span></button>
          <button type="button" class="${mState.section === 'reports' ? 'active' : ''}" data-mgr-nav="reports"><span>📑 ${t('reports')}</span></button>
          <button type="button" class="${mState.section === 'workers' ? 'active' : ''}" data-mgr-nav="workers"><span>👷 ${t('workersTab')}</span></button>
          <button type="button" class="${mState.section === 'audit' ? 'active' : ''}" data-mgr-nav="audit"><span>🛡️ ${t('auditTab')}</span></button>
        </aside>
        <section>${body}</section>
      </div>
    `;
  }

  function bind(root) {
    root.querySelectorAll('[data-mgr-nav]').forEach((b) => {
      b.addEventListener('click', () => { mState.section = b.dataset.mgrNav; ctx.render(); });
    });
    root.querySelectorAll('[data-app-tab]').forEach((b) => {
      b.addEventListener('click', () => { mState.approvalTab = b.dataset.appTab; ctx.render(); });
    });
    root.querySelectorAll('[data-ledger-id]').forEach((b) => {
      b.addEventListener('click', () => { mState.selectedLedger = b.dataset.ledgerId; ctx.render(); });
    });
    root.querySelectorAll('[data-rep-id]').forEach((b) => {
      b.addEventListener('click', () => { mState.selectedReport = b.dataset.repId; ctx.render(); });
    });

    const preset = root.querySelector('#mgr-f-preset');
    if (preset) preset.addEventListener('change', () => { mState.datePreset = preset.value; ctx.render(); });
    const fFrom = root.querySelector('#mgr-f-from');
    if (fFrom) fFrom.addEventListener('change', () => { mState.from = fFrom.value; ctx.render(); });
    const fTo = root.querySelector('#mgr-f-to');
    if (fTo) fTo.addEventListener('change', () => { mState.to = fTo.value; ctx.render(); });
    const fWorker = root.querySelector('#mgr-f-worker');
    if (fWorker) fWorker.addEventListener('change', () => { mState.worker = fWorker.value; ctx.render(); });
    const fCat = root.querySelector('#mgr-f-cat');
    if (fCat) fCat.addEventListener('change', () => { mState.category = fCat.value; ctx.render(); });
    const fSearch = root.querySelector('#mgr-f-search');
    if (fSearch) fSearch.addEventListener('input', () => { mState.search = fSearch.value; ctx.render(); });

    // Exports
    root.querySelector('#mgr-exp-xlsx')?.addEventListener('click', () => {
      exportReportXLSX(mState.selectedReport, ctx.state, currentFilterObj());
      ctx.toast('Excel डाउनलोड शुरू हो गया · Excel downloaded');
    });
    root.querySelector('#mgr-exp-all')?.addEventListener('click', () => {
      exportAllReportsXLSX(ctx.state, currentFilterObj());
      ctx.toast('सभी 10 रिपोर्ट Excel में डाउनलोड हो गईं');
    });
    root.querySelector('#mgr-exp-pdf')?.addEventListener('click', async () => {
      try {
        await exportReportPDF(mState.selectedReport, ctx.state, currentFilterObj());
        ctx.toast('PDF डाउनलोड हो गया · PDF downloaded');
      } catch (e) {
        ctx.toast('PDF बनाने में समस्या: ' + e.message);
      }
    });

    // Review Actions
    root.querySelectorAll('[data-review-act]').forEach((b) => {
      b.addEventListener('click', () => {
        const action = b.dataset.reviewAct;
        const id = b.dataset.id;
        const sub = (ctx.state.submissions || []).find((s) => s.id === id);
        if (!sub) return;
        if (action === 'approve') {
          ctx.openModal({
            title: getLang() === 'hi' ? `एंट्री मंज़ूर करें? (${sub.rw_code})` : `Approve ${sub.rw_code}?`,
            html: `<p>${getLang() === 'hi' ? 'मंज़ूर करने पर यह एंट्री आधिकारिक खातों (Ledgers) और रिपोर्ट में जुड़ जाएगी।' : 'Approving will post this entry to official accounting ledgers and reports.'}</p>
              <div class="rw-field"><label>${getLang() === 'hi' ? 'टिप्पणी (वैकल्पिक)' : 'Optional Note'}</label><input id="m-rev-reason" placeholder="..."></div>
              <div class="rw-btn-row"><button type="button" class="rw-btn in full" id="m-rev-go">✅ ${t('approve')}</button></div>`,
            onBind: (el) => {
              el.querySelector('#m-rev-go').addEventListener('click', async () => {
                const reason = el.querySelector('#m-rev-reason').value.trim();
                const res = await ctx.api(`/api/rw/submissions/${encodeURIComponent(id)}/review`, { method: 'POST', body: { action: 'approve', reason } });
                if (res.ok) { ctx.closeModal(); ctx.toast(`✅ ${sub.rw_code} मंज़ूर हो गई!`); await ctx.refresh(); }
                else ctx.toast(res.error || 'Error');
              });
            },
          });
        } else {
          const isReject = action === 'reject';
          ctx.openModal({
            title: isReject ? `${t('reject')} · ${sub.rw_code}` : `${t('reqCorrection')} · ${sub.rw_code}`,
            html: `<div class="rw-field"><label>${getLang() === 'hi' ? 'कारण लिखें (अनिवार्य)' : 'Reason (Mandatory)'}</label><textarea id="m-rev-reason" rows="3" placeholder="${isReject ? 'अस्वीकृत करने का कारण...' : 'कारीगर को क्या सुधारना है...'}"></textarea></div>
              <div class="rw-btn-row"><button type="button" class="rw-btn ${isReject ? 'danger' : 'warn'} full" id="m-rev-go">${isReject ? t('reject') : t('reqCorrection')}</button></div>`,
            onBind: (el) => {
              el.querySelector('#m-rev-go').addEventListener('click', async () => {
                const reason = el.querySelector('#m-rev-reason').value.trim();
                if (!reason) return ctx.toast('कारण लिखना ज़रूरी है · Reason required');
                const res = await ctx.api(`/api/rw/submissions/${encodeURIComponent(id)}/review`, { method: 'POST', body: { action, reason } });
                if (res.ok) { ctx.closeModal(); ctx.toast(`${sub.rw_code} अपडेट हो गई`); await ctx.refresh(); }
                else ctx.toast(res.error || 'Error');
              });
            },
          });
        }
      });
    });

    // Audit trail modal
    root.querySelectorAll('[data-view-audit]').forEach((b) => {
      b.addEventListener('click', () => {
        const id = b.dataset.viewAudit;
        const sub = (ctx.state.submissions || []).find((s) => s.id === id);
        const logs = (ctx.state.audit_logs || []).filter((l) => l.submission_id === id);
        ctx.openModal({
          title: `📜 Audit Trail · ${sub?.rw_code || ''}`,
          html: `
            <p class="rw-hint">${getLang() === 'hi' ? 'मूल प्रविष्टि सुरक्षित है और कभी मिटती नहीं।' : 'Original submission snapshot is preserved immutably.'}</p>
            ${logs.map((l) => `
              <div class="rw-subitem-box" style="margin-bottom:8px">
                <div><b>${esc(l.action.toUpperCase())}</b> · ${fmtDateTime(l.created_at)}</div>
                <div style="font-size:13px;color:var(--ink-soft)">${esc(l.actor_name || l.actor_email)} (${esc(l.actor_role)})</div>
                ${l.reason ? `<div style="margin-top:4px;font-weight:700">${esc(l.reason)}</div>` : ''}
              </div>
            `).join('')}
          `,
        });
      });
    });

    // Admin exceptional override modal
    root.querySelectorAll('[data-admin-fix]').forEach((b) => {
      b.addEventListener('click', () => {
        const id = b.dataset.adminFix;
        const sub = (ctx.state.submissions || []).find((s) => s.id === id);
        if (!sub) return;
        ctx.openModal({
          title: `👑 Admin Override · ${sub.rw_code}`,
          html: `
            <p class="rw-hint">Original submitted data remains preserved in audit history.</p>
            <div class="rw-field"><label>Entry Date</label><input type="date" id="adm-date" value="${esc(sub.entry_date)}"></div>
            <div class="rw-field"><label>Mandatory Audit Reason</label><textarea id="adm-reason" rows="2" placeholder="Why is this approved entry being corrected?"></textarea></div>
            <button type="button" class="rw-btn primary full" id="adm-save">Save Admin Correction</button>
          `,
          onBind: (el) => {
            el.querySelector('#adm-save').addEventListener('click', async () => {
              const reason = el.querySelector('#adm-reason').value.trim();
              if (!reason) return ctx.toast('Reason is required');
              const res = await ctx.api(`/api/rw/admin-correction/${encodeURIComponent(id)}`, {
                method: 'POST',
                body: { entry_date: el.querySelector('#adm-date').value, payload: sub.current_payload, reason },
              });
              if (res.ok) { ctx.closeModal(); ctx.toast('Admin correction logged'); await ctx.refresh(); }
              else ctx.toast(res.error || 'Error');
            });
          },
        });
      });
    });

    // Zoom image
    root.querySelectorAll('[data-zoom-img]').forEach((img) => {
      img.addEventListener('click', () => {
        ctx.openModal({
          title: getLang() === 'hi' ? 'रसीद फ़ोटो' : 'Receipt Photo',
          html: `<img src="${esc(img.dataset.zoomImg)}" alt="Receipt" style="width:100%;border-radius:12px">`,
        });
      });
    });

    // Worker management
    root.querySelector('#mgr-add-worker')?.addEventListener('click', () => {
      ctx.openModal({
        title: getLang() === 'hi' ? 'नया कारीगर जोड़ें' : 'Add Worker',
        html: `
          <div class="rw-field"><label>${getLang() === 'hi' ? 'नाम' : 'Worker Name'}</label><input id="w-name"></div>
          <div class="rw-field"><label>${getLang() === 'hi' ? 'रोज़ की मजदूरी (₹)' : 'Daily Wage Rate (₹)'}</label><input type="number" inputmode="decimal" id="w-wage" placeholder="700"></div>
          <div class="rw-field"><label>${getLang() === 'hi' ? 'मोबाइल (वैकल्पिक)' : 'Phone (Optional)'}</label><input type="tel" id="w-phone"></div>
          <div class="rw-field"><label>${getLang() === 'hi' ? 'काम / भूमिका' : 'Role'}</label><input id="w-role" value="कारीगर"></div>
          <button type="button" class="rw-btn primary full" id="w-save">${t('submit')}</button>
        `,
        onBind: (el) => {
          el.querySelector('#w-save').addEventListener('click', async () => {
            const res = await ctx.api('/api/rw/workers', {
              method: 'POST',
              body: {
                name: el.querySelector('#w-name').value.trim(),
                daily_wage: Number(el.querySelector('#w-wage').value),
                phone: el.querySelector('#w-phone').value.trim(),
                role: el.querySelector('#w-role').value.trim(),
              },
            });
            if (res.ok) { ctx.closeModal(); ctx.toast('कारीगर जुड़ गया · Worker added'); await ctx.refresh(); }
            else ctx.toast(res.error || 'Error');
          });
        },
      });
    });

    root.querySelectorAll('[data-edit-worker]').forEach((b) => {
      b.addEventListener('click', () => {
        const w = (ctx.state.workers || []).find((x) => x.id === b.dataset.editWorker);
        if (!w) return;
        ctx.openModal({
          title: `${esc(w.name)} · ${getLang() === 'hi' ? 'मजदूरी दर बदलें' : 'Update Daily Wage'}`,
          html: `
            <div class="rw-field"><label>${getLang() === 'hi' ? 'रोज़ की मजदूरी (₹)' : 'Daily Wage Rate (₹)'}</label><input type="number" inputmode="decimal" id="ew-wage" value="${Number(w.daily_wage) || 0}"></div>
            <button type="button" class="rw-btn primary full" id="ew-save">${getLang() === 'hi' ? 'सेव करें' : 'Save Rate'}</button>
          `,
          onBind: (el) => {
            el.querySelector('#ew-save').addEventListener('click', async () => {
              const res = await ctx.api(`/api/rw/workers/${encodeURIComponent(w.id)}`, {
                method: 'PATCH',
                body: { daily_wage: Number(el.querySelector('#ew-wage').value) },
              });
              if (res.ok) { ctx.closeModal(); ctx.toast('मजदूरी दर अपडेट हुई'); await ctx.refresh(); }
              else ctx.toast(res.error || 'Error');
            });
          },
        });
      });
    });

    root.querySelectorAll('[data-toggle-worker]').forEach((b) => {
      b.addEventListener('click', async () => {
        const id = b.dataset.toggleWorker;
        const active = b.dataset.active !== '1';
        const res = await ctx.api(`/api/rw/workers/${encodeURIComponent(id)}`, { method: 'PATCH', body: { active } });
        if (res.ok) { ctx.toast(active ? 'कारीगर सक्रिय हुआ' : 'कारीगर बंद किया गया'); await ctx.refresh(); }
        else ctx.toast(res.error || 'Error');
      });
    });
  }

  return { render, bind, mState };
}
