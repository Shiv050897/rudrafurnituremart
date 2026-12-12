// ============================================================================
// RUDRA FURNITURE MART — PROJECT MANAGEMENT MODULE (Phase 2)
// Dashboard + Detailed Project Workspace + 12-Stage Configurable Workflow
// + Live Project Financial Report (separate Operational vs Financial Status)
// ============================================================================

const PROJ_STATUS = {
  all:                  ['📋', 'सब', 'All', ''],
  new:                  ['🆕', 'नया', 'New', 'st-new'],
  planning:             ['📐', 'योजना / डिज़ाइन', 'Planning', 'st-plan'],
  material_procurement: ['🛒', 'माल ख़रीद', 'Procurement', 'st-proc'],
  material_received:    ['📦', 'माल आया', 'Material received', 'st-mat'],
  production:           ['🔨', 'निर्माण', 'Production', 'st-prod'],
  assembly:             ['🪛', 'असेंबली', 'Assembly', 'st-prod'],
  finishing:            ['🎨', 'पॉलिश / फ़िनिशिंग', 'Finishing', 'st-fin'],
  quality_inspection:   ['🔍', 'क्वालिटी जाँच', 'QC Inspection', 'st-qc'],
  ready_for_delivery:   ['🎁', 'डिलीवरी तैयार', 'Ready', 'st-ready'],
  out_for_delivery:     ['🚚', 'रास्ते में', 'Out for delivery', 'st-ready'],
  completed:            ['✅', 'पूरा हुआ', 'Completed', 'st-done'],
  on_hold:              ['⏸️', 'रुका हुआ', 'On hold', 'st-hold'],
  cancelled:            ['❌', 'रद्द', 'Cancelled', 'st-can'],
};

const PROJ_TYPES = {
  custom_furniture: '🛠️ कस्टम फ़र्नीचर · Custom Furniture',
  ready_made:       '🛋️ तैयार सामान · Ready-made',
  interior_project: '🏠 इंटीरियर प्रोजेक्ट · Interior Project',
  repair:           '🔧 मरम्मत / सुधार · Repair / Modification',
};

const PRIORITIES = {
  low:    ['🟢', 'कम', 'Low'],
  normal: ['🔵', 'सामान्य', 'Normal'],
  high:   ['🟠', 'ज़रूरी', 'High'],
  urgent: ['🔴', 'अति ज़रूरी', 'Urgent'],
};

const FIN_STATUS = {
  unpaid:   ['⏳', 'पैसे बाक़ी', 'Unpaid', 'warn'],
  partial:  ['🌗', 'आधे पैसे', 'Partial', 'warn'],
  settled:  ['✅', 'हिसाब पूरा', 'Settled', 'ok'],
  refunded: ['↩️', 'लौटाए', 'Refunded', ''],
};

const OP_STATUS = {
  open:        ['🆕', 'खुला', 'Open'],
  in_progress: ['🔨', 'काम जारी', 'In Progress'],
  completed:   ['🏁', 'काम पूरा', 'Work Done'],
  on_hold:     ['⏸️', 'रुका हुआ', 'On Hold'],
  cancelled:   ['❌', 'रद्द', 'Cancelled'],
};

const STAGE_ST = {
  pending:     ['⬜', 'बाक़ी', 'Pending'],
  in_progress: ['🔵', 'चल रहा', 'In Progress'],
  blocked:     ['⛔', 'रुका / समस्या', 'Blocked'],
  completed:   ['✅', 'पूरा', 'Completed'],
  skipped:     ['⏭️', 'लागू नहीं', 'Skipped'],
};

const ORDER_TO_PROJ_STATUS = {
  received: 'new',
  confirmed: 'planning',
  design_approved: 'material_procurement',
  manufacturing: 'production',
  finishing: 'finishing',
  ready_for_delivery: 'ready_for_delivery',
  out_for_delivery: 'out_for_delivery',
  delivered: 'completed',
  cancelled: 'cancelled',
};

function isMissingRpc(err) {
  const m = String(err?.message || err?.code || '').toLowerCase();
  return m.includes('42883') || m.includes('pgrst202') || m.includes('could not find the function') || m.includes('does not exist');
}

export function createProjectModule(ctx) {
  const { supabase, $, esc, rupee, toast, friendly, isOwner, getWorkers, editOrder, openRecord, showTab, callBtns, MODE } = ctx;

  let projectsCache = [];
  let projectByOrderMap = new Map();
  let currentFilter = 'all';
  let onlyDelayed = false;
  let onlyOutstanding = false;
  let workerFilter = '';
  let searchQuery = '';
  let activeProjectId = null;
  let schemaReady = true;
  let searchTimer = null;
  let initialized = false;

  const fmtDate = (d) => {
    if (!d) return '—';
    const dt = new Date(String(d).slice(0, 10) + 'T12:00:00');
    if (Number.isNaN(dt.getTime())) return esc(d);
    return dt.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
  };

  function bindControls() {
    if (initialized) return;
    initialized = true;

    const chips = $('#prj-chips');
    if (chips) {
      chips.innerHTML = Object.entries(PROJ_STATUS)
        .map(([k, [ic, hi, en]]) => `<button type="button" data-pst="${k}" class="${k === currentFilter ? 'is-on' : ''}">${ic} ${hi}<small>${en}</small></button>`)
        .join('');
      chips.querySelectorAll('[data-pst]').forEach((b) => b.addEventListener('click', () => {
        currentFilter = b.dataset.pst;
        chips.querySelectorAll('[data-pst]').forEach((x) => x.classList.toggle('is-on', x.dataset.pst === currentFilter));
        loadProjects();
      }));
    }

    $('#prj-search')?.addEventListener('input', (e) => {
      searchQuery = e.target.value.trim();
      clearTimeout(searchTimer);
      searchTimer = setTimeout(loadProjects, 220);
    });

    $('#prj-worker')?.addEventListener('change', (e) => {
      workerFilter = e.target.value;
      loadProjects();
    });

    $('#prj-delayed')?.addEventListener('click', (e) => {
      onlyDelayed = !onlyDelayed;
      e.currentTarget.classList.toggle('is-on', onlyDelayed);
      loadProjects();
    });

    $('#prj-unpaid')?.addEventListener('click', (e) => {
      onlyOutstanding = !onlyOutstanding;
      e.currentTarget.classList.toggle('is-on', onlyOutstanding);
      loadProjects();
    });

    $('#prj-refresh')?.addEventListener('click', () => {
      if (activeProjectId) openWorkspace(activeProjectId);
      else loadProjects();
    });

    $('#prj-backfill')?.addEventListener('click', async () => {
      const btn = $('#prj-backfill');
      btn.disabled = true;
      const { data, error } = await supabase.rpc('backfill_order_projects');
      btn.disabled = false;
      if (error) { toast(friendly(error)); return; }
      toast(`✅ ${data?.created || 0} नए प्रोजेक्ट लिंक हुए · Linked ${data?.created || 0} orders`);
      loadProjects();
    });

    $('#prj-ws-back')?.addEventListener('click', () => {
      activeProjectId = null;
      $('#prj-workspace').hidden = true;
      $('#prj-dashboard').hidden = false;
      loadProjects();
    });
  }

  function populateWorkerDropdown() {
    const sel = $('#prj-worker');
    if (!sel) return;
    const workers = getWorkers() || [];
    const cur = sel.value;
    sel.innerHTML = `<option value="">👷 सभी कारीगर / All employees</option>` +
      workers.map((w) => `<option value="${esc(w.id)}">${esc(w.name)}${w.work_type ? ` (${esc(w.work_type)})` : ''}</option>`).join('');
    sel.value = cur;
  }

  // Fallback read-only projection from existing orders table if Phase 2 SQL hasn't been executed yet
  async function loadLegacyOrderProjection() {
    const { data, error } = await supabase
      .from('orders')
      .select('id,order_number,customer_name,phone,city,total,status,payment_status,created_at,order_items(product_name,quantity),customer_payment_submissions(amount,status)')
      .order('created_at', { ascending: false })
      .limit(120);
    if (error) return [];
    return (data || []).map((o, idx) => {
      const paid = (o.customer_payment_submissions || [])
        .filter((p) => p.status === 'verified')
        .reduce((s, p) => s + Number(p.amount || 0), 0);
      const tot = Number(o.total || 0);
      const st = ORDER_TO_PROJ_STATUS[o.status] || 'new';
      const pctMap = { new: 8, planning: 20, material_procurement: 32, production: 55, finishing: 75, ready_for_delivery: 88, out_for_delivery: 94, completed: 100, cancelled: 0 };
      const fin = tot > 0 && paid >= tot - 0.01 ? 'settled' : paid > 0.01 ? 'partial' : 'unpaid';
      const firstItem = o.order_items?.[0]?.product_name || 'Furniture Order';
      return {
        id: o.id,
        _preview: true,
        project_code: `PRJ-${String(o.order_number || '').replace(/^RFM-/i, '') || (idx + 1)}`,
        order_id: o.id,
        order_number: o.order_number,
        customer_name: o.customer_name,
        customer_phone: o.phone,
        customer_city: o.city,
        project_name: `${o.customer_name} — ${firstItem}`,
        project_type: o.status === 'delivered' ? 'ready_made' : 'custom_furniture',
        priority: 'normal',
        status: st,
        operational_status: st === 'completed' ? 'completed' : st === 'cancelled' ? 'cancelled' : 'in_progress',
        financial_status: fin,
        project_manager_name: null,
        assigned_employees: [],
        order_date: String(o.created_at || '').slice(0, 10),
        expected_completion_date: null,
        is_delayed: false,
        approved_order_value: tot,
        estimated_cost: 0,
        actual_cost: 0,
        payments_received: paid,
        pending_payment: Math.max(0, tot - paid),
        actual_profit: tot,
        profit_margin_pct: tot > 0 ? 100 : 0,
        completion_pct: pctMap[st] ?? 10,
        items: (o.order_items || []).map((i) => ({ name: i.product_name, qty: i.quantity })),
        current_stage: null,
      };
    }).filter((p) => {
      if (currentFilter !== 'all' && p.status !== currentFilter) return false;
      if (onlyOutstanding && !(p.pending_payment > 0.01)) return false;
      if (searchQuery) {
        const q = searchQuery.toLowerCase();
        if (![p.project_code, p.order_number, p.customer_name, p.customer_phone, p.project_name].some((v) => String(v || '').toLowerCase().includes(q))) return false;
      }
      return true;
    });
  }

  async function refreshProjectOrderMap() {
    try {
      const { data, error } = await supabase
        .from('projects')
        .select('id,order_id,project_code,status,completion_pct,operational_status,financial_status')
        .limit(300);
      if (!error && Array.isArray(data)) {
        schemaReady = true;
        projectByOrderMap = new Map(data.filter((x) => x.order_id).map((x) => [x.order_id, x]));
      }
    } catch { /* ignore when schema not yet applied */ }
    return projectByOrderMap;
  }

  async function loadProjects() {
    bindControls();
    populateWorkerDropdown();
    const listBox = $('#prj-list');
    const kpiBox = $('#prj-kpis');
    const setupBox = $('#prj-setup-note');
    if (!listBox) return;

    if (activeProjectId) {
      await openWorkspace(activeProjectId);
      return;
    }

    $('#prj-workspace').hidden = true;
    $('#prj-dashboard').hidden = false;
    listBox.innerHTML = '<div class="empty">प्रोजेक्ट लोड हो रहे हैं… <small>Loading projects…</small></div>';

    let rows = [];
    const { data, error } = await supabase.rpc('erp_projects_list', {
      p_status: currentFilter,
      p_search: searchQuery || null,
      p_worker_id: workerFilter || null,
      p_only_delayed: onlyDelayed,
      p_only_outstanding: onlyOutstanding,
    });

    if (error && isMissingRpc(error)) {
      schemaReady = false;
      if (setupBox) {
        setupBox.hidden = false;
        setupBox.innerHTML = `<b>🛠️ ERP डेटाबेस माइग्रेशन बाक़ी है · Phase 1B &amp; 2 SQL Migration Required</b>
          <p class="hint" style="margin:6px 0 0">नीचे आपके मौजूदा ऑर्डर का लाइव प्रोजेक्ट प्रिव्यू दिख रहा है। पूरे 12-स्टेज वर्कफ़्लो, ऑटो-प्रोजेक्ट ID (<code>RFM-PRJ-2026-0001</code>), कॉस्ट/प्रॉफ़िट और कैंसलेशन गार्ड चालू करने के लिए Supabase SQL Editor में ये 2 फ़ाइलें चलाएँ:<br>
          <code>supabase/migrations/20261208_phase1b_cancellation_safeguard.sql</code><br>
          <code>supabase/migrations/20261208_phase2_erp_projects_foundation.sql</code></p>`;
      }
      if ($('#prj-backfill')) $('#prj-backfill').hidden = true;
      rows = await loadLegacyOrderProjection();
    } else if (error) {
      listBox.innerHTML = `<div class="empty">${esc(friendly(error))}</div>`;
      return;
    } else {
      schemaReady = true;
      if (setupBox) setupBox.hidden = true;
      if ($('#prj-backfill')) $('#prj-backfill').hidden = !isOwner();
      rows = Array.isArray(data) ? data : [];
      projectByOrderMap = new Map(rows.filter((x) => x.order_id).map((x) => [x.order_id, x]));
    }

    projectsCache = rows;

    // KPI Summary
    const activeCount = rows.filter((p) => !['completed', 'cancelled'].includes(p.operational_status)).length;
    const delayedCount = rows.filter((p) => p.is_delayed).length;
    const totalValue = rows.filter((p) => p.status !== 'cancelled').reduce((s, p) => s + Number(p.approved_order_value || 0), 0);
    const totalPending = rows.filter((p) => p.status !== 'cancelled').reduce((s, p) => s + Number(p.pending_payment || 0), 0);
    const costed = rows.filter((p) => p.status !== 'cancelled' && Number(p.actual_cost || 0) > 0);
    const totalProfit = costed.reduce((s, p) => s + Number(p.approved_order_value || 0) - Number(p.actual_cost || 0), 0);

    if (kpiBox) {
      kpiBox.innerHTML = `
        <div class="prj-kpi"><small>चालू प्रोजेक्ट · Active</small><b>${activeCount}</b></div>
        <div class="prj-kpi ${delayedCount ? 'is-warn' : ''}"><small>देरी वाले · Delayed</small><b>${delayedCount}</b></div>
        <div class="prj-kpi"><small>कुल ऑर्डर मूल्य · Value</small><b>${rupee(totalValue)}</b></div>
        <div class="prj-kpi ${totalPending > 0 ? 'is-warn' : 'is-ok'}"><small>बाक़ी पैसा · Receivable</small><b>${rupee(totalPending)}</b></div>
        ${schemaReady ? `<div class="prj-kpi is-ok"><small>मुनाफ़ा (लागत भरे ${costed.length}) · Net Profit</small><b>${costed.length ? rupee(totalProfit) : '—'}</b></div>` : ''}
      `;
    }

    if (!rows.length) {
      listBox.innerHTML = `<div class="empty">इस फ़िल्टर में कोई प्रोजेक्ट नहीं मिला।<br><small>No projects match this filter.</small></div>`;
      return;
    }

    listBox.innerHTML = rows.map((p, idx) => {
      const st = PROJ_STATUS[p.status] || PROJ_STATUS.new;
      const fin = FIN_STATUS[p.financial_status] || FIN_STATUS.unpaid;
      const op = OP_STATUS[p.operational_status] || OP_STATUS.open;
      const pri = PRIORITIES[p.priority] || PRIORITIES.normal;
      const itemsText = (p.items || []).map((i) => `${esc(i.name)} × ${i.qty}`).join(', ');
      const pct = Number(p.completion_pct || 0);
      const curStage = p.current_stage ? `${p.current_stage.stage_order}. ${esc(p.current_stage.label_hi)}` : (p.status === 'completed' ? 'सभी चरण पूरे ✓' : '');
      const emps = [p.project_manager_name, ...(p.assigned_employees || [])].filter(Boolean);
      const uniqEmps = [...new Set(emps)];

      return `<article class="item prj-card ${p.is_delayed ? 'is-delayed' : ''} ${p.status === 'cancelled' ? 'dim' : ''}" data-pid="${esc(p.id)}">
        <div class="item-top">
          <div>
            <div class="prj-badges">
              <span class="row-sno">${idx + 1}</span>
              <span class="prj-code">🏗️ ${esc(p.project_code)}</span>
              ${p.order_number ? `<span class="ord-uid-pill">🆔 #${esc(p.order_number)}</span>` : ''}
              ${p.priority && p.priority !== 'normal' ? `<span class="pill">${pri[0]} ${pri[1]}</span>` : ''}
              ${p.is_delayed ? `<span class="pill err">⚠️ देरी · Delayed</span>` : ''}
            </div>
            <div class="item-name" style="margin-top:6px">${esc(p.project_name)}</div>
            <div class="item-sub">👤 ${esc(p.customer_name)}${p.customer_city ? ` · 📍 ${esc(p.customer_city)}` : ''} · 📅 ${fmtDate(p.order_date)}${p.expected_completion_date ? ` → 🎯 ${fmtDate(p.expected_completion_date)}` : ''}</div>
          </div>
          <div class="amt">${rupee(p.approved_order_value)}</div>
        </div>
        ${itemsText ? `<div class="item-sub">🛋️ ${itemsText}</div>` : ''}
        <div class="status-line">
          <span class="pill big ${st[3]}">${st[0]} ${st[1]}<small>${st[2]}</small></span>
          <span class="pill">${op[0]} ${op[1]}</span>
          <span class="pill ${fin[3]}">${fin[0]} ${fin[1]}<small>${fin[2]}</small></span>
        </div>
        <div class="prj-prog-wrap">
          <div class="prj-prog-head">
            <span>${curStage || 'प्रगति · Progress'}</span>
            <b>${pct}%</b>
          </div>
          <div class="progress"><i style="width:${pct}%"></i></div>
        </div>
        <div class="prj-fin-strip">
          <span>💰 मिला: <b class="in">${rupee(p.payments_received)}</b></span>
          <span>⏳ बाक़ी: <b class="${p.pending_payment > 0.01 ? 'out' : 'in'}">${rupee(p.pending_payment)}</b></span>
          ${schemaReady ? (Number(p.actual_cost) > 0
            ? `<span>🧾 ख़र्च: <b>${rupee(p.actual_cost)}</b></span><span>📈 लाभ: <b class="${p.actual_profit >= 0 ? 'in' : 'out'}">${rupee(p.actual_profit)} (${p.profit_margin_pct}%)</b></span>`
            : `<span>🧾 लागत अभी नहीं भरी · <small>Costs not entered</small></span>`) : ''}
        </div>
        ${uniqEmps.length ? `<div class="item-sub">👷 ${uniqEmps.map(esc).join(', ')}</div>` : ''}
        <div class="row-btns">
          ${p._preview
            ? `<button type="button" class="btn btn-main small" data-open-ord="${esc(p.order_id)}">✏️ ऑर्डर खोलें<small>Open Order</small></button>`
            : `<button type="button" class="btn btn-main small" data-open-prj="${esc(p.id)}">🏗️ प्रोजेक्ट खोलें<small>Open Workspace</small></button>`}
          ${p.customer_phone ? callBtns(p.customer_phone, `नमस्ते ${p.customer_name} जी, रुद्र फ़र्नीचर मार्ट से। आपके प्रोजेक्ट ${p.project_code} के बारे में।`) : ''}
        </div>
      </article>`;
    }).join('');

    listBox.querySelectorAll('[data-open-prj]').forEach((b) => b.addEventListener('click', () => openWorkspace(b.dataset.openPrj)));
    listBox.querySelectorAll('[data-open-ord]').forEach((b) => b.addEventListener('click', () => editOrder(b.dataset.openOrd)));
  }

  async function openWorkspace(projectId) {
    bindControls();
    activeProjectId = projectId;
    $('#prj-dashboard').hidden = true;
    $('#prj-workspace').hidden = false;
    const body = $('#prj-ws-body');
    body.innerHTML = '<div class="empty">प्रोजेक्ट विवरण लोड हो रहा है… <small>Loading project workspace…</small></div>';

    const { data, error } = await supabase.rpc('erp_project_detail', { p_project_id: projectId });
    if (error || !data?.ok) {
      body.innerHTML = `<div class="empty">${esc(error ? friendly(error) : (data?.message || 'प्रोजेक्ट नहीं मिला'))}</div>`;
      return;
    }

    const p = data.project;
    const stages = data.stages || [];
    const items = data.items || [];
    const payments = data.payments || [];
    const activity = data.activity || [];
    const workers = getWorkers() || [];
    const st = PROJ_STATUS[p.status] || PROJ_STATUS.new;
    const fin = FIN_STATUS[p.financial_status] || FIN_STATUS.unpaid;
    const op = OP_STATUS[p.operational_status] || OP_STATUS.open;
    const pct = Number(p.completion_pct || 0);

    const workerOpts = (selId) => `<option value="">— चुनें / Assign —</option>` +
      workers.map((w) => `<option value="${esc(w.id)}" ${w.id === selId ? 'selected' : ''}>${esc(w.name)}${w.work_type ? ` (${esc(w.work_type)})` : ''}</option>`).join('');

    body.innerHTML = `
      <div class="card prj-ws-hero">
        <div class="prj-badges">
          <span class="prj-code">🏗️ ${esc(p.project_code)}</span>
          ${p.order_number ? `<span class="ord-uid-pill">🆔 #${esc(p.order_number)}</span>` : ''}
          <span class="pill ${st[3]}">${st[0]} ${st[1]}</span>
          <span class="pill">${op[0]} ${op[1]}</span>
          <span class="pill ${fin[3]}">${fin[0]} ${fin[1]}</span>
        </div>
        <h2 style="margin:10px 0 4px">${esc(p.project_name)}</h2>
        <div class="item-sub">👤 ${esc(p.customer_name)}${p.customer_phone ? ` · 📱 ${esc(p.customer_phone)}` : ''}${p.customer_city ? ` · 📍 ${esc(p.customer_city)}` : ''}</div>
        <div class="item-sub">📅 ऑर्डर: ${fmtDate(p.order_date)} · 🎯 लक्ष्य तारीख़: <b>${fmtDate(p.expected_completion_date)}</b>${p.actual_completion_date ? ` · 🏁 पूरा: ${fmtDate(p.actual_completion_date)}` : ''}</div>
        <div class="prj-prog-wrap" style="margin-top:10px">
          <div class="prj-prog-head"><span>कुल निर्माण प्रगति · Weighted Progress</span><b>${pct}%</b></div>
          <div class="progress"><i style="width:${pct}%"></i></div>
        </div>
        <div class="row-btns" style="margin-top:10px">
          ${p.customer_phone ? callBtns(p.customer_phone, `नमस्ते ${p.customer_name} जी, रुद्र फ़र्नीचर मार्ट से। आपके प्रोजेक्ट ${p.project_code} के बारे में।`) : ''}
          ${p.order_id ? `<button type="button" class="btn btn-soft small" id="ws-edit-ord">✏️ ऑर्डर / बिल<small>Edit Order</small></button>` : ''}
          ${p.order_id && p.pending_payment > 0.01 && p.status !== 'cancelled' ? `<button type="button" class="btn btn-main small" id="ws-add-pay">💵 किस्त दर्ज करें<small>Record Payment</small></button>` : ''}
          <button type="button" class="btn btn-soft small" id="ws-print-pnl">🖨️ P&amp;L रिपोर्ट<small>Print Report</small></button>
          ${p.status !== 'cancelled' && p.operational_status !== 'completed' ? (p.operational_status === 'on_hold'
            ? `<button type="button" class="btn btn-main small" id="ws-hold" data-to="in_progress">▶️ काम फिर शुरू<small>Resume project</small></button>`
            : `<button type="button" class="btn btn-soft small" id="ws-hold" data-to="on_hold">⏸️ काम रोकें<small>Put on hold</small></button>`) : ''}
        </div>
      </div>

      <!-- Financial & Profitability Overview -->
      <div class="card prj-ws-fin">
        <div class="ob-card-head">
          <h3>📊 प्रोजेक्ट हिसाब और मुनाफ़ा <small class="en">Project Financials &amp; Profitability</small></h3>
          ${Number(p.actual_cost) > 0 ? `<span class="pill ${p.actual_profit >= 0 ? 'ok' : 'err'}">मार्जिन ${p.profit_margin_pct}%</span>` : `<span class="pill warn">लागत भरें · Enter costs</span>`}
        </div>
        <div class="prj-pnl-grid">
          <div><small>तय ऑर्डर मूल्य · Revenue</small><b>${rupee(p.approved_order_value)}</b></div>
          <div><small>मिला पैसा · Cash Received</small><b class="in">${rupee(p.payments_received)}</b></div>
          <div><small>ग्राहक पर बाक़ी · Receivable</small><b class="${p.pending_payment > 0.01 ? 'out' : 'in'}">${rupee(p.pending_payment)}</b></div>
          <div><small>अनुमानित लागत · Est. Cost</small><b>${rupee(p.estimated_cost)}</b></div>
          <div><small>वास्तविक लागत · Actual Cost</small><b>${rupee(p.actual_cost)}</b></div>
          <div><small>शुद्ध लाभ · Net Profit</small><b class="${p.actual_profit >= 0 ? 'in' : 'out'}">${Number(p.actual_cost) > 0 ? rupee(p.actual_profit) : '—'}</b></div>
        </div>
        ${p.operational_status === 'completed' && p.pending_payment > 0.01 ? `<p class="hint" style="color:#B45309;font-weight:600;margin-top:8px">⚠️ सामान डिलीवर / काम पूरा हो चुका है, लेकिन ग्राहक पर ${rupee(p.pending_payment)} बाक़ी है — वित्तीय स्थिति “${fin[1]}” रहेगी।</p>` : ''}
        ${payments.length ? `<details class="ord-inst-mini" style="margin-top:8px"><summary>💳 प्राप्त किस्तें (${payments.length} · ${rupee(p.payments_received)})</summary><ul>${payments.map((x, idx) => `<li><span>#${idx + 1} · ${fmtDate(x.date)} · ${MODE[x.mode] || x.mode}${x.ref ? ` · ${esc(x.ref)}` : ''}</span><b>${rupee(x.amount)}</b></li>`).join('')}</ul></details>` : ''}
      </div>

      <!-- Furniture Items -->
      <div class="card">
        <h3>🛋️ प्रोजेक्ट का सामान <small class="en">Furniture Items (${items.length})</small></h3>
        <div class="prj-items-list">
          ${items.map((i, idx) => `<div class="prj-item-row">
            <div><span class="row-sno sm">${idx + 1}</span><b>${esc(i.product_name)} × ${i.quantity}</b>${i.dimensions ? `<small>📐 ${esc(i.dimensions)}</small>` : ''}${i.material || i.colour_finish ? `<small>🪵 ${esc(i.material || '')} ${esc(i.colour_finish || '')}</small>` : ''}</div>
            <b>${rupee(i.line_total || (i.unit_price * i.quantity))}</b>
          </div>`).join('') || '<p class="hint">कोई आइटम दर्ज नहीं।</p>'}
        </div>
      </div>

      <!-- 12-Stage Configurable Manufacturing Workflow -->
      <div class="card">
        <h3>⚙️ 12-चरणीय निर्माण प्रक्रिया <small class="en">Manufacturing Workflow Stages</small></h3>
        <div class="prj-stages">
          ${stages.map((s) => {
            const sst = STAGE_ST[s.status] || STAGE_ST.pending;
            const isSkipped = s.status === 'skipped';
            return `<details class="prj-stage st-${esc(s.status)}" ${s.status === 'in_progress' || s.status === 'blocked' ? 'open' : ''}>
              <summary>
                <span class="stg-num">${s.stage_order}</span>
                <span class="stg-info">
                  <b>${esc(s.label_hi)} <small class="en">${esc(s.label_en)}</small></b>
                  <small>${esc(s.responsible_role)}${s.assigned_worker_name ? ` · 👷 ${esc(s.assigned_worker_name)}` : ''} · वज़न ${s.weight}%</small>
                </span>
                <span class="pill ${s.status === 'completed' ? 'ok' : s.status === 'blocked' ? 'err' : s.status === 'in_progress' ? 'warn' : ''}">${sst[0]} ${sst[1]}</span>
              </summary>
              <div class="stg-body" data-stg="${esc(s.id)}">
                ${p.status !== 'cancelled' ? `
                <div class="stg-actions">
                  <button type="button" class="btn btn-soft small ${s.status === 'in_progress' ? 'is-on' : ''}" data-stg-act="in_progress">🔵 शुरू / In Progress</button>
                  <button type="button" class="btn btn-main small ${s.status === 'completed' ? 'is-on' : ''}" data-stg-act="completed">✅ पूरा / Complete</button>
                  <button type="button" class="btn btn-soft small ${s.status === 'blocked' ? 'is-on' : ''}" data-stg-act="blocked">⛔ रुका / Blocked</button>
                  <button type="button" class="btn btn-soft small ${isSkipped ? 'is-on' : ''}" data-stg-act="skipped">⏭️ छोड़ें / Skip</button>
                </div>
                <div class="row" style="margin-top:8px">
                  <label>👷 ज़िम्मेदार कारीगर <small>Assigned employee</small><select class="stg-worker">${workerOpts(s.assigned_worker_id)}</select></label>
                  <label>📝 चरण नोट <small>Stage remarks</small><input class="stg-note" value="${esc(s.notes || '')}" maxlength="300" placeholder="काम / क्वालिटी / माल की जानकारी"></label>
                </div>
                <div class="row-btns" style="margin-top:8px">
                  <button type="button" class="btn btn-soft small" data-stg-save>💾 बदलाव सेव करें<small>Save assignment &amp; note</small></button>
                  ${!s.approved_at ? `<button type="button" class="btn btn-soft small" data-stg-approve>👑 सुपरवाइज़र मंज़ूरी<small>Approve stage</small></button>` : `<span class="pill ok">👑 मंज़ूर ✓ ${fmtDate(s.approved_at)}</span>`}
                </div>` : '<p class="hint">रद्द प्रोजेक्ट के चरण बदले नहीं जा सकते।</p>'}
              </div>
            </details>`;
          }).join('')}
        </div>
      </div>

      <!-- Project Settings, Manager & Cost Allocation (Collapsible) -->
      ${p.status !== 'cancelled' ? `
      <details class="card prj-edit-card">
        <summary><b>🛠️ प्रोजेक्ट सेटिंग, मैनेजर और लागत भरें</b> <small class="en">Edit project manager, deadline, type &amp; costs</small></summary>
        <form id="ws-meta-form" class="form" style="margin-top:12px" novalidate>
          <div class="row">
            <label>प्रोजेक्ट प्रकार <small>Project type</small>
              <select name="project_type">${Object.entries(PROJ_TYPES).map(([k, v]) => `<option value="${k}" ${p.project_type === k ? 'selected' : ''}>${v}</option>`).join('')}</select>
            </label>
            <label>प्राथमिकता <small>Priority</small>
              <select name="priority">${Object.entries(PRIORITIES).map(([k, [ic, hi, en]]) => `<option value="${k}" ${p.priority === k ? 'selected' : ''}>${ic} ${hi} / ${en}</option>`).join('')}</select>
            </label>
          </div>
          <div class="row">
            <label>🎯 संभावित पूरा होने की तारीख़ <small>Expected completion date</small><input type="date" name="expected_completion_date" value="${esc(p.expected_completion_date || '')}"></label>
            <label>👷 प्रोजेक्ट मैनेजर <small>Project manager</small><select name="project_manager_id">${workerOpts(p.project_manager_id)}</select></label>
          </div>
          <div class="row">
            <label>📊 अनुमानित लागत ₹ <small>Estimated cost</small><input type="number" name="estimated_cost" min="0" step="1" value="${Number(p.estimated_cost || 0)}"></label>
            <label>🪵 सामग्री लागत ₹ <small>Material cost — stock used for this order is added automatically</small><input type="number" name="actual_material_cost" min="0" step="1" value="${Number(p.actual_material_cost || 0)}"></label>
          </div>
          <div class="row">
            <label>👷 कारीगर मज़दूरी ₹ <small>Actual labour cost</small><input type="number" name="actual_labour_cost" min="0" step="1" value="${Number(p.actual_labour_cost || 0)}"></label>
            <label>🚚 ट्रांसपोर्ट व अन्य ख़र्च ₹ <small>Other / delivery cost</small><input type="number" name="actual_other_cost" min="0" step="1" value="${Number(p.actual_other_cost || 0)}"></label>
          </div>
          <label>📝 प्रोजेक्ट नोट्स <small>Project notes</small><textarea name="notes" rows="2" maxlength="1000">${esc(p.notes || '')}</textarea></label>
          <button type="submit" class="btn btn-main btn-big">✔ प्रोजेक्ट विवरण व लागत सेव करें<small>Save project details &amp; costs</small></button>
        </form>
      </details>` : ''}

      <!-- Activity Log -->
      <details class="card">
        <summary><b>📜 प्रोजेक्ट गतिविधि इतिहास (${activity.length})</b> <small class="en">Immutable Activity Log</small></summary>
        <div class="prj-log-list" style="margin-top:10px">
          ${activity.map((a) => `<div class="prj-log-row">
            <div><b>${esc(a.remarks || a.action)}</b><small>${esc(a.actor_email || a.actor_role)} · ${new Date(a.created_at).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}</small></div>
            ${a.new_status ? `<span class="pill">${esc(a.previous_status ? `${a.previous_status} → ${a.new_status}` : a.new_status)}</span>` : ''}
          </div>`).join('') || '<p class="hint">अभी कोई गतिविधि दर्ज नहीं।</p>'}
        </div>
      </details>
    `;

    // Bind workspace events
    $('#ws-edit-ord')?.addEventListener('click', () => editOrder(p.order_id));
    $('#ws-add-pay')?.addEventListener('click', () => openRecord({
      rec: p.order_id, bal: p.pending_payment, name: p.customer_name, no: p.order_number,
    }));
    $('#ws-print-pnl')?.addEventListener('click', () => printProjectReport(p, items, payments));
    $('#ws-hold')?.addEventListener('click', async (ev) => {
      const to = ev.currentTarget.dataset.to;
      ev.currentTarget.disabled = true;
      const { data: r, error: e } = await supabase.rpc('erp_project_update', { p_project_id: projectId, p_patch: { operational_status: to, audit_note: to === 'on_hold' ? 'Project put on hold' : 'Project resumed' } });
      if (e || !r?.ok) { ev.currentTarget.disabled = false; toast(e ? friendly(e) : (r?.message || 'नहीं हुआ')); return; }
      toast(to === 'on_hold' ? '⏸️ प्रोजेक्ट रोका गया' : '▶️ प्रोजेक्ट फिर शुरू');
      openWorkspace(projectId);
    });

    // Stage buttons
    body.querySelectorAll('.stg-body').forEach((stgEl) => {
      const stgId = stgEl.dataset.stg;
      const getInputs = () => ({
        worker: stgEl.querySelector('.stg-worker')?.value || null,
        note: stgEl.querySelector('.stg-note')?.value ?? null,
      });

      stgEl.querySelectorAll('[data-stg-act]').forEach((btn) => btn.addEventListener('click', async () => {
        const { worker, note } = getInputs();
        btn.disabled = true;
        const { data: r, error: e } = await supabase.rpc('erp_stage_update', {
          p_stage_id: stgId,
          p_status: btn.dataset.stgAct,
          p_worker_id: worker,
          p_notes: note,
          p_approve: false,
        });
        btn.disabled = false;
        if (e || !r?.ok) { toast(e ? friendly(e) : (r?.message || 'अपडेट नहीं हुआ')); return; }
        toast('✅ चरण अपडेट हो गया · Stage updated');
        openWorkspace(projectId);
      }));

      stgEl.querySelector('[data-stg-save]')?.addEventListener('click', async (ev) => {
        const { worker, note } = getInputs();
        ev.currentTarget.disabled = true;
        const { data: r, error: e } = await supabase.rpc('erp_stage_update', {
          p_stage_id: stgId, p_status: null, p_worker_id: worker, p_notes: note, p_approve: false,
        });
        ev.currentTarget.disabled = false;
        if (e || !r?.ok) { toast(e ? friendly(e) : (r?.message || 'सेव नहीं हुआ')); return; }
        toast('💾 चरण विवरण सेव ✓');
        openWorkspace(projectId);
      });

      stgEl.querySelector('[data-stg-approve]')?.addEventListener('click', async (ev) => {
        const { worker, note } = getInputs();
        ev.currentTarget.disabled = true;
        const { data: r, error: e } = await supabase.rpc('erp_stage_update', {
          p_stage_id: stgId, p_status: 'completed', p_worker_id: worker, p_notes: note, p_approve: true,
        });
        ev.currentTarget.disabled = false;
        if (e || !r?.ok) { toast(e ? friendly(e) : (r?.message || 'मंज़ूरी नहीं हुई')); return; }
        toast('👑 चरण पास व मंज़ूर ✓');
        openWorkspace(projectId);
      });
    });

    // Meta & cost form
    $('#ws-meta-form')?.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const f = ev.target;
      const btn = f.querySelector('[type=submit]');
      btn.disabled = true;
      const patch = {
        project_type: f.project_type.value,
        priority: f.priority.value,
        expected_completion_date: f.expected_completion_date.value || null,
        project_manager_id: f.project_manager_id.value || null,
        estimated_cost: Number(f.estimated_cost.value || 0),
        actual_material_cost: Number(f.actual_material_cost.value || 0),
        actual_labour_cost: Number(f.actual_labour_cost.value || 0),
        actual_other_cost: Number(f.actual_other_cost.value || 0),
        notes: f.notes.value.trim(),
        audit_note: 'Project settings & cost breakdown updated',
      };
      const { data: r, error: e } = await supabase.rpc('erp_project_update', { p_project_id: projectId, p_patch: patch });
      btn.disabled = false;
      if (e || !r?.ok) { toast(e ? friendly(e) : (r?.message || 'सेव नहीं हुआ')); return; }
      toast('✅ प्रोजेक्ट व लागत अपडेट हो गई');
      openWorkspace(projectId);
    });
  }

  function printProjectReport(p, items, payments) {
    const html = `<!doctype html><html><head><meta charset="utf-8"><title>${esc(p.project_code)} — Financial Report</title>
      <style>body{font:14px Arial,sans-serif;color:#2b1e15;max-width:780px;margin:24px auto;padding:0 16px}
      header{background:#3b2618;color:#f8ecd6;padding:20px;border-radius:10px;border-bottom:4px solid #c49a52}
      header h1{margin:0;color:#e8c982;font-size:22px}
      table{width:100%;border-collapse:collapse;margin:16px 0}th,td{padding:9px;border-bottom:1px solid #e4d8c5;text-align:left}
      th{background:#f6efe3}.r{text-align:right}.tot td{font-weight:700;background:#fbf6ec;font-size:15px}
      @media print{body{margin:0}}</style></head><body>
      <header><h1>RUDRA FURNITURE MART — PROJECT FINANCIAL REPORT</h1>
      <div>Project: <b>${esc(p.project_code)}</b> · Order: <b>#${esc(p.order_number || '—')}</b> · Est. 1999</div></header>
      <p><b>Customer:</b> ${esc(p.customer_name)} (${esc(p.customer_phone || '—')}) · ${esc(p.customer_city || '')}<br>
      <b>Project:</b> ${esc(p.project_name)} · <b>Order Date:</b> ${fmtDate(p.order_date)} · <b>Progress:</b> ${p.completion_pct}%<br>
      <b>Operational Status:</b> ${esc(p.operational_status)} · <b>Financial Status:</b> ${esc(p.financial_status)}</p>
      <h3>Furniture Items</h3>
      <table><thead><tr><th>Item</th><th>Qty</th><th class="r">Amount</th></tr></thead><tbody>
      ${items.map((i) => `<tr><td>${esc(i.product_name)}${i.dimensions ? ` (${esc(i.dimensions)})` : ''}</td><td>${i.quantity}</td><td class="r">${rupee(i.line_total || i.unit_price * i.quantity)}</td></tr>`).join('')}
      </tbody></table>
      <h3>Profit &amp; Loss Summary</h3>
      <table><tbody>
        <tr><td>Approved Project Revenue</td><td class="r"><b>${rupee(p.approved_order_value)}</b></td></tr>
        <tr><td>Material Cost</td><td class="r">${rupee(p.actual_material_cost)}</td></tr>
        <tr><td>Carpenter &amp; Finishing Labour</td><td class="r">${rupee(p.actual_labour_cost)}</td></tr>
        <tr><td>Transportation &amp; Other Expenses</td><td class="r">${rupee(p.actual_other_cost)}</td></tr>
        <tr class="tot"><td>Total Actual Project Cost</td><td class="r">${rupee(p.actual_cost)}</td></tr>
        <tr class="tot"><td>Project Net Profit (${p.profit_margin_pct}% Margin)</td><td class="r">${rupee(p.actual_profit)}</td></tr>
        <tr><td>Customer Payments Received (${payments.length} receipt(s))</td><td class="r">${rupee(p.payments_received)}</td></tr>
        <tr><td>Customer Outstanding Balance</td><td class="r"><b>${rupee(p.pending_payment)}</b></td></tr>
      </tbody></table>
      <p style="font-size:12px;color:#7a6c5e">Generated from Rudra Furniture Mart ERP · ${new Date().toLocaleString('en-IN')}</p>
      </body></html>`;
    const blob = new Blob([html], { type: 'text/html' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${p.project_code}-financial-report.html`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    toast('📄 प्रोजेक्ट P&L रिपोर्ट डाउनलोड हो गई ✓');
  }

  async function openProjectByOrder(orderId) {
    let proj = projectByOrderMap.get(orderId);
    if (!proj) {
      await refreshProjectOrderMap();
      proj = projectByOrderMap.get(orderId);
    }
    if (!proj && schemaReady) {
      const { data: pid } = await supabase.rpc('ensure_project_for_order', { p_order_id: orderId });
      if (pid) proj = { id: pid };
    }
    if (proj?.id) {
      activeProjectId = proj.id;
      showTab('projects');
    } else {
      activeProjectId = null;
      showTab('projects');
    }
  }

  return {
    loadProjects,
    openWorkspace,
    openProjectByOrder,
    refreshProjectOrderMap,
    getProjectForOrder: (orderId) => projectByOrderMap.get(orderId) || null,
    isSchemaReady: () => schemaReady,
  };
}
