// Admin Portal — Project Management Dashboard & Cancellation Audit Log (Phase 1B & Phase 2)
import { sb } from './sb.js?v=1';

const host = document.getElementById('sec-projects');
const dash = document.getElementById('dashboard');
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const rupee = (n) => '₹' + Math.round(Number(n) || 0).toLocaleString('en-IN');

const ST_LABEL = {
  all: 'All / सब', new: 'New / नया', planning: 'Planning / योजना',
  material_procurement: 'Procurement / ख़रीद', material_received: 'Material Received',
  production: 'Production / निर्माण', assembly: 'Assembly / असेंबली',
  finishing: 'Finishing / पॉलिश', quality_inspection: 'QC / जाँच',
  ready_for_delivery: 'Ready / तैयार', out_for_delivery: 'Out for Delivery',
  completed: 'Completed / पूरा', on_hold: 'On Hold / रुका', cancelled: 'Cancelled / रद्द',
};

let statusFilter = 'all';
let searchQ = '';
let loaded = false;

function renderShell() {
  if (!host || host.dataset.ready) return;
  host.dataset.ready = '1';
  host.innerHTML = `
    <div class="panel-head">
      <div>
        <div class="kicker">ERP PROJECT CONTROL · PHASE 2</div>
        <h2>🏗️ प्रोजेक्ट प्रबंधन <small class="en">Project Management &amp; Cancellation Audit</small></h2>
      </div>
      <div class="inquiry-controls">
        <a href="../app/#projects" target="_blank" rel="noopener" class="primary-btn">🏗️ Full Workspace in Shop App</a>
        <button id="ap-backfill" type="button" class="secondary-btn" hidden>🔗 Sync Existing Orders</button>
        <button id="ap-refresh" type="button" class="secondary-btn">🔄 Refresh</button>
      </div>
    </div>
    <div id="ap-notice" style="display:none;padding:12px 14px;border-radius:12px;background:#FFF8EB;border:1px solid #C49A52;margin-bottom:14px;font-size:13.5px"></div>
    <div id="ap-kpis" class="stats" style="margin-bottom:14px"></div>
    <div style="display:flex;gap:10px;flex-wrap:wrap;margin-bottom:14px">
      <input id="ap-search" type="search" placeholder="Search by Project ID (RFM-PRJ-...), Order ID, customer or phone…" style="flex:1 1 240px;padding:10px 12px;border:1px solid #d5dbe5;border-radius:10px;font:inherit">
      <select id="ap-status" style="padding:10px 12px;border:1px solid #d5dbe5;border-radius:10px;font:inherit">
        ${Object.entries(ST_LABEL).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}
      </select>
    </div>
    <div id="ap-list" class="product-list"><p class="subtle">Loading projects…</p></div>
    <details style="margin-top:22px;border:1px solid #e2e8f0;border-radius:14px;padding:14px;background:#f8fafc">
      <summary style="cursor:pointer;font-weight:700">🛡️ Order Cancellation &amp; Status Audit Log (Immutable History)</summary>
      <div id="ap-audit" style="margin-top:12px"><p class="subtle">Loading audit history…</p></div>
    </details>
  `;
  host.querySelector('#ap-refresh').addEventListener('click', loadAll);
  host.querySelector('#ap-status').addEventListener('change', (e) => { statusFilter = e.target.value; loadAll(); });
  host.querySelector('#ap-search').addEventListener('input', (e) => { searchQ = e.target.value.trim(); loadAll(); });
  host.querySelector('#ap-backfill').addEventListener('click', async (e) => {
    e.currentTarget.disabled = true;
    const { data, error } = await sb.rpc('backfill_order_projects');
    e.currentTarget.disabled = false;
    if (error) { host.querySelector('#ap-notice').style.display = 'block'; host.querySelector('#ap-notice').textContent = error.message; return; }
    host.querySelector('#ap-notice').style.display = 'block';
    host.querySelector('#ap-notice').textContent = `Synced ${data?.created || 0} orders into projects ✓`;
    loadAll();
  });
}

async function loadAll() {
  if (!host || dash?.hidden) return;
  renderShell();
  const list = host.querySelector('#ap-list');
  const kpis = host.querySelector('#ap-kpis');
  const notice = host.querySelector('#ap-notice');
  const backfillBtn = host.querySelector('#ap-backfill');

  const { data, error } = await sb.rpc('erp_projects_list', {
    p_status: statusFilter,
    p_search: searchQ || null,
    p_worker_id: null,
    p_only_delayed: false,
    p_only_outstanding: false,
  });

  if (error) {
    const missing = /42883|pgrst202|could not find|does not exist/i.test(String(error.message || error.code || ''));
    notice.style.display = 'block';
    notice.innerHTML = missing
      ? '<b>SQL Migration Pending:</b> Run <code>supabase/migrations/20261208_phase1b_cancellation_safeguard.sql</code> and <code>supabase/migrations/20261208_phase2_erp_projects_foundation.sql</code> in Supabase SQL Editor to activate live ERP projects &amp; cancellation protection.'
      : esc(error.message);
    list.innerHTML = '<p class="subtle">Projects will appear automatically once the Phase 2 SQL migration is applied.</p>';
    kpis.innerHTML = '';
  } else {
    notice.style.display = 'none';
    backfillBtn.hidden = false;
    const rows = Array.isArray(data) ? data : [];
    const active = rows.filter((p) => !['completed', 'cancelled'].includes(p.operational_status)).length;
    const delayed = rows.filter((p) => p.is_delayed).length;
    const totalVal = rows.filter((p) => p.status !== 'cancelled').reduce((s, p) => s + Number(p.approved_order_value || 0), 0);
    const pendingPay = rows.filter((p) => p.status !== 'cancelled').reduce((s, p) => s + Number(p.pending_payment || 0), 0);
    kpis.innerHTML = `
      <article><span>Active Projects</span><strong>${active}</strong></article>
      <article><span>Delayed</span><strong style="${delayed ? 'color:#B91C1C' : ''}">${delayed}</strong></article>
      <article><span>Approved Value</span><strong>${rupee(totalVal)}</strong></article>
      <article><span>Customer Pending</span><strong>${rupee(pendingPay)}</strong></article>
    `;
    list.innerHTML = rows.length
      ? rows.map((p) => `<article class="inquiry-row order-row">
          <div>
            <h3>🏗️ ${esc(p.project_code)} · ${esc(p.project_name)}</h3>
            <p>Order <b>#${esc(p.order_number || '—')}</b> · ${esc(p.customer_name)} (${esc(p.customer_phone || '—')}) · Progress: <b>${p.completion_pct}%</b></p>
            <p>Status: <b>${esc(ST_LABEL[p.status] || p.status)}</b> · Operational: <b>${esc(p.operational_status)}</b> · Financial: <b>${esc(p.financial_status)}</b>${p.is_delayed ? ' · <span style="color:#B91C1C;font-weight:700">⚠️ DELAYED</span>' : ''}</p>
            <p>Value: <b>${rupee(p.approved_order_value)}</b> · Received: <b>${rupee(p.payments_received)}</b> · Pending: <b>${rupee(p.pending_payment)}</b> · Cost: <b>${rupee(p.actual_cost)}</b> · Net Profit: <b>${rupee(p.actual_profit)} (${p.profit_margin_pct}%)</b></p>
          </div>
          <div class="inquiry-controls">
            <a href="../app/#projects" target="_blank" rel="noopener" class="secondary-btn">Open Workspace ↗</a>
          </div>
        </article>`).join('')
      : '<p class="subtle">No projects match this filter.</p>';
  }

  // Load immutable order cancellation & status audit log
  const auditBox = host.querySelector('#ap-audit');
  const { data: hist, error: herr } = await sb.rpc('order_status_timeline', { p_order_id: null, p_only_anomalies: false, p_limit: 50 });
  if (herr) {
    auditBox.innerHTML = '<p class="subtle">Run Phase 1B cancellation safeguard SQL to enable immutable order status &amp; cancellation timeline.</p>';
  } else {
    const items = Array.isArray(hist) ? hist : [];
    auditBox.innerHTML = items.length
      ? items.map((h) => `<div style="padding:8px 10px;border-bottom:1px solid #e2e8f0;font-size:13px">
          <b>#${esc(h.order_number || '—')}</b>: <span>${esc(h.previous_status || 'NEW')} → <b>${esc(h.new_status)}</b></span>
          ${h.is_anomaly ? ' <span style="background:#FEE2E2;color:#B91C1C;padding:1px 6px;border-radius:6px;font-weight:700">⚠️ ANOMALY</span>' : ''}
          <br><small style="color:#64748b">${esc(h.changed_by_email || h.changed_by_role)} · Source: ${esc(h.source)} · ${new Date(h.changed_at).toLocaleString('en-IN')}${h.reason ? ` · Reason: ${esc(h.reason)}` : ''}</small>
        </div>`).join('')
      : '<p class="subtle">No status transitions logged yet.</p>';
  }
}

function boot() {
  if (!dash || dash.hidden || loaded) return;
  loaded = true;
  loadAll();
}
if (dash) {
  new MutationObserver(boot).observe(dash, { attributes: true, attributeFilter: ['hidden'] });
  boot();
}
window.addEventListener('hashchange', () => {
  if (location.hash === '#sec-projects' && !dash?.hidden) loadAll();
});
