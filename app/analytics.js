// Rudra Management — Wage Analytics & Order Analytics modal sheets.
// Used from Attendance (right top corner + Check Wages Paid) and Orders (right top corner).
import { buildCapitalBannerHtml } from '../shared/capital.js?v=1';

export function createAnalyticsModule(ctx) {
  const {
    supabase, $, esc, rupee, toast, friendly,
    getWorkers, editOrder, showTab,
    getCapital, isAdmin,
    todayISO, monthISO, monthStart, monthEnd, hiDate,
    DAY_HI, MODE, MODE_ICON, KIND, STEP, ORDER_STEPS, PAYST,
    wageForAtt, workerWageForAtt, isContractWorker, baseWorkType, parseContractJob, isStatusLog,
    openWagesFor,
  } = ctx;

  const shiftDaysISO = (days) => {
    const d = new Date();
    d.setDate(d.getDate() + days);
    const p = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  };

  // ==================== WAGE ANALYTICS ====================
  let wageState = { period: 'month', date: todayISO(), workerId: '', focusPaid: false };
  let wageBound = false;

  function bindWageSheet() {
    if (wageBound) return;
    wageBound = true;
    const sheet = $('#wage-analytics-sheet');
    if (!sheet) return;
    $('#wa-close')?.addEventListener('click', closeWageAnalytics);
    sheet.addEventListener('click', (e) => { if (e.target === sheet) closeWageAnalytics(); });
    sheet.querySelectorAll('[data-wap]').forEach((b) => {
      b.addEventListener('click', () => {
        wageState.period = b.dataset.wap;
        wageState.focusPaid = false;
        renderWageAnalytics();
      });
    });
    $('#wa-worker')?.addEventListener('change', (e) => {
      wageState.workerId = e.target.value;
      renderWageAnalytics();
    });
    $('#wa-open-full')?.addEventListener('click', () => {
      const { period, date, workerId } = wageState;
      closeWageAnalytics();
      if (openWagesFor) {
        openWagesFor({
          mode: period === 'day' || period === 'today' ? 'day' : period === '30d' ? 'range' : 'month',
          date: period === 'today' ? todayISO() : date,
          from: period === '30d' ? shiftDaysISO(-29) : null,
          to: period === '30d' ? todayISO() : null,
          workerId,
        });
      } else {
        showTab('wage');
      }
    });
  }

  function closeWageAnalytics() {
    const sheet = $('#wage-analytics-sheet');
    if (sheet) sheet.hidden = true;
  }

  function populateWageWorkers() {
    const sel = $('#wa-worker');
    if (!sel) return;
    const workers = getWorkers() || [];
    sel.innerHTML = '<option value="">👷 सभी कारीगर · All workers</option>' +
      workers.map((w) => `<option value="${esc(w.id)}">${esc(w.name)}${w.work_type ? ` · ${esc(w.work_type)}` : ''}${w.is_active ? '' : ' (बंद)'}</option>`).join('');
    sel.value = wageState.workerId || '';
  }

  function wagePeriodRange() {
    const p = wageState.period;
    if (p === 'today') {
      const d = todayISO();
      return { from: d, to: d, label: `आज · ${hiDate(d)}` };
    }
    if (p === 'day') {
      const d = wageState.date || todayISO();
      return { from: d, to: d, label: `चुनी तारीख़ · ${hiDate(d)}` };
    }
    if (p === '30d') {
      const from = shiftDaysISO(-29);
      const to = todayISO();
      return { from, to, label: `पिछले 30 दिन · ${hiDate(from)} – ${hiDate(to)}` };
    }
    const m = (wageState.date || todayISO()).slice(0, 7) || monthISO();
    return { from: monthStart(m), to: monthEnd(m), label: `महीना · ${hiDate(monthStart(m))} – ${hiDate(monthEnd(m))}` };
  }

  async function renderWageAnalytics() {
    const sheet = $('#wage-analytics-sheet');
    const body = $('#wa-body');
    if (!sheet || !body) return;

    sheet.querySelectorAll('[data-wap]').forEach((b) => {
      b.classList.toggle('is-on', b.dataset.wap === wageState.period);
    });
    const dayBtn = sheet.querySelector('[data-wap="day"]');
    if (dayBtn) {
      dayBtn.innerHTML = `📆 ${hiDate(wageState.date || todayISO())}<small>Selected date</small>`;
    }
    populateWageWorkers();

    const { from, to, label } = wagePeriodRange();
    if ($('#wa-sub')) {
      const wName = wageState.workerId ? (getWorkers() || []).find((w) => w.id === wageState.workerId)?.name : '';
      $('#wa-sub').textContent = label + (wName ? ` · ${wName}` : ' · सभी कारीगर');
    }

    body.innerHTML = '<div class="empty">📊 मज़दूरी एनालिटिक्स लोड हो रहा है…<br><small>Loading wage analytics…</small></div>';

    const [attRes, payRes, logRes] = await Promise.all([
      supabase.from('shop_attendance')
        .select('worker_id,work_date,status,overtime_hours')
        .gte('work_date', from)
        .lte('work_date', to)
        .order('work_date', { ascending: false })
        .limit(5000),
      supabase.from('shop_worker_payments')
        .select('id,worker_id,paid_on,amount,kind,mode,note')
        .gte('paid_on', from)
        .lte('paid_on', to)
        .order('paid_on', { ascending: false })
        .limit(5000),
      supabase.from('daily_work_log')
        .select('worker_id,work_date,work,qty')
        .gte('work_date', from)
        .lte('work_date', to)
        .limit(5000),
    ]);

    const err = attRes.error || payRes.error || logRes.error;
    if (err) {
      body.innerHTML = `<div class="empty">${esc(friendly(err))}</div>`;
      return;
    }

    const workers = getWorkers() || [];
    const wMap = new Map();
    workers.forEach((w) => {
      const contract = isContractWorker ? isContractWorker(w) : false;
      wMap.set(w.id, {
        id: w.id,
        name: w.name,
        work_type: w.work_type || '',
        role: baseWorkType ? baseWorkType(w) : (w.work_type || ''),
        is_contract: contract,
        daily_wage: Number(w.daily_wage) || 0,
        is_active: !!w.is_active,
        days: 0,
        present: 0,
        half: 0,
        leave: 0,
        absent: 0,
        ot: 0,
        jobs: 0,
        earned: 0,
        wagePaid: 0,
        advance: 0,
        bonus: 0,
        paidCount: 0,
      });
    });

    const attRows = wageState.workerId
      ? (attRes.data || []).filter((a) => a.worker_id === wageState.workerId)
      : (attRes.data || []);
    const payRows = wageState.workerId
      ? (payRes.data || []).filter((p) => p.worker_id === wageState.workerId)
      : (payRes.data || []);
    const logRows = (logRes.data || []).filter((l) => {
      if (isStatusLog && isStatusLog(l)) return false;
      return !wageState.workerId || l.worker_id === wageState.workerId;
    });

    attRows.forEach((a) => {
      const w = wMap.get(a.worker_id);
      if (!w) return;
      if (a.status === 'present') { w.present++; w.days += 1; }
      else if (a.status === 'half') { w.half++; w.days += 0.5; }
      else if (a.status === 'paid_leave') { w.leave++; w.days += 1; }
      else if (a.status === 'absent') { w.absent++; }
      if (!w.is_contract && (a.status === 'present' || a.status === 'half')) w.ot += Number(a.overtime_hours) || 0;
      w.earned += workerWageForAtt ? workerWageForAtt(a, w) : wageForAtt(a, w.daily_wage);
    });

    logRows.forEach((l) => {
      const w = wMap.get(l.worker_id);
      if (!w || !parseContractJob) return;
      const p = parseContractJob(l);
      if (!p.isPriced) return;
      w.jobs += p.count;
      w.earned += p.total;
    });

    let cashPaid = 0, upiPaid = 0, otherPaid = 0;
    let totalWageKind = 0, totalAdvance = 0, totalBonus = 0;
    payRows.forEach((p) => {
      const amt = Number(p.amount) || 0;
      if (p.mode === 'cash') cashPaid += amt;
      else if (p.mode === 'upi') upiPaid += amt;
      else otherPaid += amt;

      if (p.kind === 'advance') totalAdvance += amt;
      else if (p.kind === 'bonus') totalBonus += amt;
      else totalWageKind += amt;

      const w = wMap.get(p.worker_id);
      if (w) {
        w.paidCount++;
        if (p.kind === 'advance') w.advance += amt;
        else if (p.kind === 'bonus') w.bonus += amt;
        else w.wagePaid += amt;
      }
    });

    const list = [...wMap.values()]
      .filter((w) => {
        if (wageState.workerId) return w.id === wageState.workerId;
        return w.is_active || w.earned > 0 || w.wagePaid > 0 || w.advance > 0 || w.bonus > 0;
      })
      .map((w) => {
        const earned = Math.round(w.earned);
        const paid = Math.round(w.wagePaid + w.advance);
        const bonus = Math.round(w.bonus);
        const due = earned - paid;
        return { ...w, earned, paid, bonus, due };
      });

    const totEarned = list.reduce((s, w) => s + w.earned, 0);
    const totPaid = Math.round(totalWageKind + totalAdvance);
    const totDisbursed = Math.round(totalWageKind + totalAdvance + totalBonus);
    const totDue = list.reduce((s, w) => s + Math.max(0, w.due), 0);
    const totOverpaid = list.reduce((s, w) => s + Math.max(0, -w.due), 0);
    const totDays = list.reduce((s, w) => s + w.days, 0);
    const totJobs = list.reduce((s, w) => s + w.jobs, 0);
    const totOt = list.reduce((s, w) => s + w.ot, 0);
    const payPct = totEarned > 0 ? Math.min(100, Math.round((totPaid / totEarned) * 100)) : (totPaid > 0 ? 100 : 0);
    const nameOf = (id) => workers.find((w) => w.id === id)?.name || 'कारीगर';

    const paidSectionHtml = `
      <div class="an-sec" id="wa-paid-sec">
        <div class="an-sec-head">
          <h3>💵 दिए गए पैसे (भुगतान सूची) <small>Wages Paid (${payRows.length} · ${rupee(totDisbursed)})</small></h3>
        </div>
        ${payRows.length ? `
          <div class="an-list">
            ${payRows.map((p, idx) => {
              const dow = DAY_HI[new Date(p.paid_on + 'T12:00:00').getDay()] || '';
              return `<div class="an-row">
                <span class="row-sno">${idx + 1}</span>
                <div class="an-row-main">
                  <b>${esc(nameOf(p.worker_id))} · ${KIND[p.kind] || esc(p.kind)}</b>
                  <small>📅 ${hiDate(p.paid_on)} (${dow}) · ${MODE_ICON[p.mode] || ''} ${MODE[p.mode] || esc(p.mode)}${p.note ? ` · 📝 ${esc(p.note)}` : ''}</small>
                </div>
                <div class="an-row-r out">${rupee(p.amount)}</div>
              </div>`;
            }).join('')}
          </div>` : `<div class="empty" style="padding:14px">इस अवधि में कोई भुगतान दर्ज नहीं।<br><small>No wages paid recorded in this period.</small></div>`}
      </div>`;

    const workerSectionHtml = `
      <div class="an-sec">
        <div class="an-sec-head">
          <h3>👷 कारीगरवार मज़दूरी विश्लेषण <small>Worker-wise Breakdown (${list.length})</small></h3>
        </div>
        ${list.length ? `
          <div class="an-list">
            ${list.map((w, idx) => {
              const dueCls = w.due > 0 ? 'out' : 'in';
              const dueLbl = w.due > 0 ? `बाक़ी ${rupee(w.due)}` : w.due === 0 ? 'हिसाब पूरा ✓' : `ज़्यादा ${rupee(-w.due)}`;
              const barPct = w.earned > 0 ? Math.min(100, Math.round((w.paid / w.earned) * 100)) : (w.paid > 0 ? 100 : 0);
              const subLine = w.is_contract
                ? `ठेका · ${esc(w.role)} · ${rupee(w.daily_wage)}/काम · 🔨 ${w.jobs} काम · ✅ ${w.days} दिन`
                : `${esc(w.role)} · ${rupee(w.daily_wage)}/दिन · ✅ ${w.days} दिन${w.ot ? ` · ⏱ +${Number(w.ot)}घं OT` : ''}`;
              return `<div class="an-worker-card">
                <div class="an-row" style="padding:0;border:0;background:transparent">
                  <span class="row-sno">${idx + 1}</span>
                  <div class="an-row-main">
                    <b>${esc(w.name)}</b>
                    <small>${subLine}</small>
                  </div>
                  <div class="an-row-r ${dueCls}">
                    <b>${dueLbl}</b>
                    <small>दिया ${rupee(w.paid + w.bonus)}</small>
                  </div>
                </div>
                <div class="an-mini-stats">
                  <span>कमाई <b>${rupee(w.earned)}</b></span>
                  <span>मज़दूरी <b>${rupee(w.wagePaid)}</b></span>
                  <span>एडवांस <b>${rupee(w.advance)}</b></span>
                  ${w.bonus ? `<span>बोनस <b>${rupee(w.bonus)}</b></span>` : ''}
                </div>
                <div class="an-prog"><i style="width:${barPct}%"></i></div>
                <div class="an-w-foot">
                  <small>${barPct}% भुगतान हुआ · ${w.paidCount} एंट्री</small>
                  <button type="button" class="an-link-btn" data-wa-jump="${esc(w.id)}">👷 पूरा खाता खोलें →</button>
                </div>
              </div>`;
            }).join('')}
          </div>` : '<div class="empty" style="padding:14px">कोई कारीगर डेटा नहीं।</div>'}
      </div>`;

    body.innerHTML = `
      <div class="an-kpis">
        <div class="an-kpi">
          <small>💰 कुल कमाई · Earned</small>
          <b>${rupee(totEarned)}</b>
          <em>${totDays} दिन${totJobs ? ` · 🔨 ${totJobs} काम` : ''}${totOt ? ` · ${Number(totOt)}घं OT` : ''}</em>
        </div>
        <div class="an-kpi is-ok">
          <small>💵 कुल दिया · Total Paid</small>
          <b>${rupee(totDisbursed)}</b>
          <em>मज़दूरी ${rupee(totalWageKind)} · एडवांस ${rupee(totalAdvance)}${totalBonus ? ` · बोनस ${rupee(totalBonus)}` : ''}</em>
        </div>
        <div class="an-kpi ${totDue > 0 ? 'is-warn' : 'is-ok'}">
          <small>📌 देना बाक़ी · Net Due</small>
          <b>${rupee(totDue)}</b>
          <em>${totOverpaid > 0 ? `ज़्यादा दिया ${rupee(totOverpaid)}` : (totDue > 0 ? `${list.filter((w) => w.due > 0).length} कारीगरों का बाक़ी` : 'सबका हिसाब पूरा ✓')}</em>
        </div>
        <div class="an-kpi">
          <small>💳 माध्यम · Cash vs UPI</small>
          <b>${rupee(cashPaid)} / ${rupee(upiPaid)}</b>
          <em>💵 नकद · 📱 UPI${otherPaid ? ` · अन्य ${rupee(otherPaid)}` : ''}</em>
        </div>
      </div>

      <div class="an-bar-card">
        <div class="an-bar-head">
          <span>मज़दूरी भुगतान प्रतिशत · Payout Progress</span>
          <b>${payPct}%</b>
        </div>
        <div class="an-prog big"><i style="width:${payPct}%"></i></div>
      </div>

      ${wageState.focusPaid ? paidSectionHtml + workerSectionHtml : workerSectionHtml + paidSectionHtml}
    `;

    body.querySelectorAll('[data-wa-jump]').forEach((b) => {
      b.addEventListener('click', () => {
        const wid = b.dataset.waJump;
        const { period, date } = wageState;
        closeWageAnalytics();
        if (openWagesFor) {
          openWagesFor({
            mode: period === 'day' || period === 'today' ? 'day' : period === '30d' ? 'range' : 'month',
            date: period === 'today' ? todayISO() : date,
            from: period === '30d' ? shiftDaysISO(-29) : null,
            to: period === '30d' ? todayISO() : null,
            workerId: wid,
          });
        } else {
          showTab('wage');
        }
      });
    });

    if (wageState.focusPaid) {
      $('#wa-paid-sec')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  function openWageAnalytics({ period = 'month', date = null, workerId = '', focusPaid = false } = {}) {
    bindWageSheet();
    wageState = {
      period,
      date: date || $('#att-date')?.value || todayISO(),
      workerId: workerId || '',
      focusPaid: !!focusPaid,
    };
    const sheet = $('#wage-analytics-sheet');
    if (sheet) sheet.hidden = false;
    renderWageAnalytics();
  }

  // ==================== ORDER ANALYTICS ====================
  let ordPeriod = 'all';
  let ordBound = false;

  function bindOrderSheet() {
    if (ordBound) return;
    ordBound = true;
    const sheet = $('#ord-analytics-sheet');
    if (!sheet) return;
    $('#oa-close')?.addEventListener('click', closeOrderAnalytics);
    sheet.addEventListener('click', (e) => { if (e.target === sheet) closeOrderAnalytics(); });
    sheet.querySelectorAll('[data-oap]').forEach((b) => {
      b.addEventListener('click', () => {
        ordPeriod = b.dataset.oap;
        renderOrderAnalytics();
      });
    });
  }

  function closeOrderAnalytics() {
    const sheet = $('#ord-analytics-sheet');
    if (sheet) sheet.hidden = true;
  }

  function orderPeriodFilter() {
    const t = todayISO();
    if (ordPeriod === 'today') {
      return { fromISO: `${t}T00:00:00+05:30`, label: `आज · ${hiDate(t)}` };
    }
    if (ordPeriod === 'month') {
      const ms = monthStart(monthISO());
      return { fromISO: `${ms}T00:00:00+05:30`, label: `इस महीने · ${hiDate(ms)} से आज` };
    }
    if (ordPeriod === '30d') {
      const f = shiftDaysISO(-29);
      return { fromISO: `${f}T00:00:00+05:30`, label: `पिछले 30 दिन · ${hiDate(f)} से आज` };
    }
    return { fromISO: null, label: 'सभी ऑर्डर · All Orders (ताज़ा 500 तक)' };
  }

  async function renderOrderAnalytics() {
    const sheet = $('#ord-analytics-sheet');
    const body = $('#oa-body');
    if (!sheet || !body) return;

    sheet.querySelectorAll('[data-oap]').forEach((b) => {
      b.classList.toggle('is-on', b.dataset.oap === ordPeriod);
    });

    const { fromISO, label } = orderPeriodFilter();
    if ($('#oa-sub')) $('#oa-sub').textContent = label;
    body.innerHTML = '<div class="empty">📊 ऑर्डर एनालिटिक्स लोड हो रहा है…<br><small>Loading order analytics…</small></div>';

    let q = supabase
      .from('orders')
      .select('id,order_number,customer_name,phone,city,total,status,payment_status,created_at,order_items(product_name,quantity,unit_price,line_total),customer_payment_submissions(amount,status,mode)')
      .order('created_at', { ascending: false })
      .limit(500);
    if (fromISO) q = q.gte('created_at', fromISO);

    const { data, error } = await q;
    if (error) {
      body.innerHTML = `<div class="empty">${esc(friendly(error))}</div>`;
      return;
    }

    const orders = data || [];
    if (!orders.length) {
      body.innerHTML = '<div class="empty">इस अवधि में कोई ऑर्डर नहीं मिला।<br><small>No orders found in this period.</small></div>';
      return;
    }

    const totalOrders = orders.length;
    const cancelledOrders = orders.filter((o) => o.status === 'cancelled');
    const validOrders = orders.filter((o) => o.status !== 'cancelled');
    const deliveredOrders = validOrders.filter((o) => o.status === 'delivered');
    const activeOrders = validOrders.filter((o) => o.status !== 'delivered');

    let totalValue = 0;
    let totalCollected = 0;
    let totalPending = 0;
    let verifiedCash = 0;
    let verifiedUpi = 0;
    let verifiedOther = 0;
    let pendingVerifyAmt = 0;
    let pendingVerifyCount = 0;

    const stageCounts = {};
    const stageValues = {};
    const payStatusCounts = { paid: 0, partial: 0, pending: 0, refunded: 0 };
    const payStatusValues = { paid: 0, partial: 0, pending: 0, refunded: 0 };
    const productStats = new Map();
    const pendingOrders = [];

    validOrders.forEach((o) => {
      const ordTotal = Number(o.total) || 0;
      totalValue += ordTotal;

      const subs = o.customer_payment_submissions || [];
      let paid = 0;
      subs.forEach((s) => {
        const amt = Number(s.amount) || 0;
        if (s.status === 'verified') {
          paid += amt;
          if (s.mode === 'cash') verifiedCash += amt;
          else if (s.mode === 'upi') verifiedUpi += amt;
          else verifiedOther += amt;
        } else if (s.status === 'pending') {
          pendingVerifyAmt += amt;
          pendingVerifyCount++;
        }
      });

      const bal = Math.max(0, ordTotal - paid);
      totalCollected += paid;
      totalPending += bal;

      if (bal > 0.01) {
        pendingOrders.push({
          id: o.id,
          order_number: o.order_number,
          customer_name: o.customer_name,
          city: o.city,
          total: ordTotal,
          paid,
          bal,
          status: o.status,
          created_at: o.created_at,
        });
      }

      const st = o.status || 'received';
      stageCounts[st] = (stageCounts[st] || 0) + 1;
      stageValues[st] = (stageValues[st] || 0) + ordTotal;

      const ps = o.payment_status || (bal <= 0.01 && ordTotal > 0 ? 'paid' : paid > 0 ? 'partial' : 'pending');
      payStatusCounts[ps] = (payStatusCounts[ps] || 0) + 1;
      payStatusValues[ps] = (payStatusValues[ps] || 0) + ordTotal;

      (o.order_items || []).forEach((it) => {
        const key = String(it.product_name || 'सामान').trim();
        const prev = productStats.get(key) || { name: key, qty: 0, revenue: 0, orders: 0 };
        const qn = Number(it.quantity) || 1;
        const rev = Number(it.line_total) || (Number(it.unit_price) || 0) * qn;
        prev.qty += qn;
        prev.revenue += rev;
        prev.orders += 1;
        productStats.set(key, prev);
      });
    });

    const cancelledValue = cancelledOrders.reduce((s, o) => s + (Number(o.total) || 0), 0);
    const collectPct = totalValue > 0 ? Math.min(100, Math.round((totalCollected / totalValue) * 100)) : 0;
    const avgOrder = validOrders.length ? Math.round(totalValue / validOrders.length) : 0;

    const topProducts = [...productStats.values()]
      .sort((a, b) => b.revenue - a.revenue || b.qty - a.qty)
      .slice(0, 10);

    pendingOrders.sort((a, b) => b.bal - a.bal);
    const topPending = pendingOrders.slice(0, 10);

    const stageList = (ORDER_STEPS || [])
      .filter((s) => s[0] !== 'cancelled')
      .map((s) => ({
        key: s[0],
        icon: s[1],
        hi: s[2],
        en: s[3],
        count: stageCounts[s[0]] || 0,
        val: stageValues[s[0]] || 0,
      }))
      .filter((s) => s.count > 0);
    const maxStageCount = Math.max(1, ...stageList.map((s) => s.count));

    const payBreakdown = [
      { key: 'paid', label: PAYST?.paid || '✅ पूरा भुगतान', cls: 'in' },
      { key: 'partial', label: PAYST?.partial || '🌗 आधे पैसे', cls: 'warn' },
      { key: 'pending', label: PAYST?.pending || '⏳ बाक़ी', cls: 'out' },
      { key: 'refunded', label: PAYST?.refunded || '↩️ वापस', cls: '' },
    ].filter((x) => (payStatusCounts[x.key] || 0) > 0);

    const capBannerHtml = buildCapitalBannerHtml(typeof getCapital === 'function' ? getCapital() : null, {
      mode: 'orders',
      orderValue: totalValue,
      collected: totalCollected,
      receivables: totalPending,
      isAdmin: typeof isAdmin === 'function' ? Boolean(isAdmin()) : false,
    });

    body.innerHTML = `
      ${capBannerHtml}
      <div class="an-kpis">
        <div class="an-kpi">
          <small>🛒 कुल ऑर्डर · Total Orders</small>
          <b>${totalOrders}</b>
          <em>चालू ${activeOrders.length} · पहुँचे ${deliveredOrders.length}${cancelledOrders.length ? ` · रद्द ${cancelledOrders.length}` : ''}</em>
        </div>
        <div class="an-kpi">
          <small>💰 कुल ऑर्डर मूल्य · Total Value</small>
          <b>${rupee(totalValue)}</b>
          <em>औसत ऑर्डर ${rupee(avgOrder)}${cancelledValue ? ` · रद्द ${rupee(cancelledValue)}` : ''}</em>
        </div>
        <div class="an-kpi is-ok">
          <small>✅ कुल वसूली · Collected</small>
          <b>${rupee(totalCollected)}</b>
          <em>💵 ${rupee(verifiedCash)} · 📱 ${rupee(verifiedUpi)}${verifiedOther ? ` · अन्य ${rupee(verifiedOther)}` : ''}</em>
        </div>
        <div class="an-kpi ${totalPending > 0 ? 'is-warn' : 'is-ok'}">
          <small>⏳ कुल बाक़ी · Pending Balance</small>
          <b>${rupee(totalPending)}</b>
          <em>${pendingOrders.length} ऑर्डर में बाक़ी${pendingVerifyCount ? ` · जाँच बाक़ी ${pendingVerifyCount} (${rupee(pendingVerifyAmt)})` : ''}</em>
        </div>
      </div>

      <div class="an-bar-card">
        <div class="an-bar-head">
          <span>कुल वसूली दर · Collection Rate (${rupee(totalCollected)} / ${rupee(totalValue)})</span>
          <b>${collectPct}%</b>
        </div>
        <div class="an-prog big"><i style="width:${collectPct}%"></i></div>
      </div>

      <div class="an-sec">
        <div class="an-sec-head">
          <h3>📦 स्थिति के अनुसार ऑर्डर <small>Orders by Stage</small></h3>
        </div>
        <div class="an-stages">
          ${stageList.map((s, idx) => `
            <div class="an-stage-row">
              <div class="an-stage-top">
                <span><span class="row-sno sm">${idx + 1}</span> ${s.icon} <b>${esc(s.hi)}</b> <small>${esc(s.en)}</small></span>
                <span><b>${s.count}</b> ऑर्डर · ${rupee(s.val)}</span>
              </div>
              <div class="an-prog"><i style="width:${Math.max(6, Math.round((s.count / maxStageCount) * 100))}%"></i></div>
            </div>
          `).join('') || '<div class="empty" style="padding:12px">कोई सक्रिय ऑर्डर नहीं।</div>'}
          ${cancelledOrders.length ? `
            <div class="an-stage-row is-dim">
              <div class="an-stage-top">
                <span>❌ <b>रद्द</b> <small>Cancelled</small></span>
                <span><b>${cancelledOrders.length}</b> ऑर्डर · ${rupee(cancelledValue)}</span>
              </div>
            </div>` : ''}
        </div>
      </div>

      <div class="an-sec">
        <div class="an-sec-head">
          <h3>💳 भुगतान स्थिति <small>Payment Status Breakdown</small></h3>
        </div>
        <div class="an-pay-grid">
          ${payBreakdown.map((p) => `
            <div class="an-pay-pill ${p.cls}">
              <small>${p.label}</small>
              <b>${payStatusCounts[p.key]} ऑर्डर</b>
              <em>${rupee(payStatusValues[p.key])}</em>
            </div>
          `).join('')}
        </div>
      </div>

      ${topProducts.length ? `
        <div class="an-sec">
          <div class="an-sec-head">
            <h3>🛋️ सबसे ज़्यादा बिकने वाला सामान <small>Top Furniture Items (Top ${topProducts.length})</small></h3>
          </div>
          <div class="an-list">
            ${topProducts.map((p, idx) => `
              <div class="an-row">
                <span class="row-sno">${idx + 1}</span>
                <div class="an-row-main">
                  <b>${esc(p.name)}</b>
                  <small>${p.qty} नग · ${p.orders} ऑर्डर में</small>
                </div>
                <div class="an-row-r">${rupee(p.revenue)}</div>
              </div>
            `).join('')}
          </div>
        </div>` : ''}

      ${topPending.length ? `
        <div class="an-sec">
          <div class="an-sec-head">
            <h3>📌 सबसे ज़्यादा बाक़ी वाले ऑर्डर <small>Top Pending Balances (${pendingOrders.length})</small></h3>
          </div>
          <div class="an-list">
            ${topPending.map((o, idx) => {
              const st = STEP?.[o.status];
              return `<div class="an-row">
                <span class="row-sno">${idx + 1}</span>
                <div class="an-row-main">
                  <b>${esc(o.customer_name)}</b>
                  <small>#${esc(o.order_number)}${o.city ? ` · ${esc(o.city)}` : ''}${st ? ` · ${st[1]} ${st[2]}` : ''} · कुल ${rupee(o.total)}</small>
                </div>
                <div class="an-row-r out">
                  <b>${rupee(o.bal)}</b>
                  <button type="button" class="an-link-btn" data-oa-ord="${esc(o.id)}">✏️ खोलें</button>
                </div>
              </div>`;
            }).join('')}
          </div>
        </div>` : ''}
    `;

    body.querySelectorAll('[data-oa-ord]').forEach((b) => {
      b.addEventListener('click', () => {
        const oid = b.dataset.oaOrd;
        closeOrderAnalytics();
        editOrder?.(oid);
      });
    });
  }

  function openOrderAnalytics({ period = 'all' } = {}) {
    bindOrderSheet();
    ordPeriod = period;
    const sheet = $('#ord-analytics-sheet');
    if (sheet) sheet.hidden = false;
    renderOrderAnalytics();
  }

  function closeAny() {
    let closed = false;
    const ws = $('#wage-analytics-sheet');
    if (ws && !ws.hidden) { ws.hidden = true; closed = true; }
    const os = $('#ord-analytics-sheet');
    if (os && !os.hidden) { os.hidden = true; closed = true; }
    return closed;
  }

  return {
    openWageAnalytics,
    closeWageAnalytics,
    openOrderAnalytics,
    closeOrderAnalytics,
    closeAny,
  };
}
