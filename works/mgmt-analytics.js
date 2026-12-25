// RUDRA WORKS — Complete Rudra Management Analytics Suite (Read-Only for Rudra Chief / Admin / MD)
// Mirrors every analytics view from Rudra Management (/app/):
//   1. Order Analytics      (ऑर्डर एनालिटिक्स)
//   2. Wage Analytics       (मज़दूरी एनालिटिक्स)
//   3. Monthly Summary      (महीने का हिसाब)
//   4. Workers KPI          (कारीगर KPI)
//   5. Work Report          (रोज़ का काम)
import { buildCapitalBannerHtml } from '../shared/capital.js?v=1';

const ORDER_STEPS = [
  ['received', '📥', 'मिला', 'Received'],
  ['confirmed', '✅', 'पक्का', 'Confirmed'],
  ['design', '📐', 'डिज़ाइन', 'Design'],
  ['in_production', '🔨', 'बन रहा है', 'In Production'],
  ['polishing', '✨', 'पॉलिश', 'Polishing'],
  ['ready', '📦', 'तैयार', 'Ready'],
  ['out_for_delivery', '🚚', 'रास्ते में', 'Out for Delivery'],
  ['delivered', '🏠', 'पहुँचा', 'Delivered'],
];
const STEP_MAP = Object.fromEntries(ORDER_STEPS.map((s) => [s[0], s]));
const PAY_ST = {
  paid: '✅ पूरा भुगतान',
  partial: '🌗 आधे पैसे',
  pending: '⏳ बाक़ी',
  refunded: '↩️ लौटाए',
};
const MODE_HI = { cash: '💵 नकद', upi: '📱 UPI', bank: '🏦 बैंक', card: '💳 कार्ड' };
const KIND_HI = { wage: 'मज़दूरी', advance: 'अग्रिम', bonus: 'बोनस' };

const n = (v) => Number(v) || 0;
const pad = (x) => String(x).padStart(2, '0');
const monthStart = (ym) => `${ym}-01`;
const monthEnd = (ym) => {
  const [y, m] = String(ym).split('-').map(Number);
  if (!y || !m) return `${ym}-31`;
  const last = new Date(y, m, 0).getDate();
  return `${y}-${pad(m)}-${pad(last)}`;
};
const shiftDays = (iso, days) => {
  const d = new Date(`${iso}T12:00:00`);
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
const shiftYm = (ym, delta) => {
  const [y, m] = String(ym).split('-').map(Number);
  const d = new Date(y, (m || 1) - 1 + delta, 1);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
};
const isContractWorker = (w) => /ठेका|contract/i.test(String(w?.work_type || w?.role || ''));
const isStatusLog = (l) => /^\s*(?:STATUS|ATT)\b/i.test(String(l?.work || ''));

function parseContractJob(l) {
  const txt = String(l?.work || '');
  const m = txt.match(/(?:₹|rs\.?)\s*([0-9]+(?:\.[0-9]+)?)/i);
  if (!m) return { isPriced: false, count: 0, total: 0 };
  const rate = n(m[1]);
  const qty = Math.max(1, n(l?.qty) || 1);
  return { isPriced: rate > 0, count: qty, total: rate * qty };
}

function workerWageForAtt(a, w) {
  if (isContractWorker(w)) return 0;
  const dw = n(w?.daily_wage);
  let base = 0;
  if (a.status === 'present' || a.status === 'paid_leave') base = dw;
  else if (a.status === 'half' || a.status === 'half_day') base = dw * 0.5;
  const otHrs = (a.status === 'present' || a.status === 'half' || a.status === 'half_day') ? n(a.overtime_hours) : 0;
  const otPay = dw > 0 ? Math.round((dw / 8) * otHrs) : 0;
  return Math.round(base + otPay);
}

function ensureAnState(state) {
  if (!state.mgmtAn) {
    state.mgmtAn = {
      subTab: 'orders', // 'orders' | 'wages' | 'month' | 'kpi' | 'work'
      ordPeriod: 'all', // 'all' | 'month' | 'today' | '30d'
      wagePeriod: 'month', // 'month' | 'day' | 'today' | '30d'
      wageDate: state.today,
      wageMonth: state.today.slice(0, 7),
      wageWorkerId: '',
      sumMonth: state.today.slice(0, 7),
      kpiMonth: state.today.slice(0, 7),
      workMode: 'day', // 'day' | 'month'
      workDay: state.today,
      workMonth: state.today.slice(0, 7),
      loading: false,
      error: '',
      cacheKey: '',
      data: null,
    };
  }
  return state.mgmtAn;
}

function getRequestKey(an, today) {
  if (an.subTab === 'orders') return `orders:${an.ordPeriod}:${today}`;
  if (an.subTab === 'wages') return `wages:${an.wagePeriod}:${an.wageDate}:${an.wageMonth}:${today}`;
  if (an.subTab === 'month') return `month:${an.sumMonth}`;
  if (an.subTab === 'kpi') return `kpi:${an.kpiMonth}`;
  return `work:${an.workMode}:${an.workDay}:${an.workMonth}`;
}

function getQueryString(an, today) {
  const p = new URLSearchParams();
  p.set('section', an.subTab);
  if (an.subTab === 'orders') {
    p.set('period', an.ordPeriod);
    if (an.ordPeriod === 'today') p.set('from', today);
    else if (an.ordPeriod === 'month') p.set('from', monthStart(today.slice(0, 7)));
    else if (an.ordPeriod === '30d') p.set('from', shiftDays(today, -29));
  } else if (an.subTab === 'wages') {
    let from = monthStart(an.wageMonth || today.slice(0, 7));
    let to = monthEnd(an.wageMonth || today.slice(0, 7));
    if (an.wagePeriod === 'today') { from = today; to = today; }
    else if (an.wagePeriod === 'day') { from = an.wageDate || today; to = an.wageDate || today; }
    else if (an.wagePeriod === '30d') { from = shiftDays(today, -29); to = today; }
    p.set('from', from);
    p.set('to', to);
    p.set('month', (an.wageMonth || today.slice(0, 7)));
  } else if (an.subTab === 'month') {
    const ym = an.sumMonth || today.slice(0, 7);
    p.set('month', ym);
    p.set('from', monthStart(ym));
    p.set('to', monthEnd(ym));
  } else if (an.subTab === 'kpi') {
    const ym = an.kpiMonth || today.slice(0, 7);
    p.set('month', ym);
    p.set('from', monthStart(ym));
    p.set('to', monthEnd(ym));
  } else {
    const isDay = an.workMode === 'day';
    const d = an.workDay || today;
    const ym = an.workMonth || today.slice(0, 7);
    p.set('mode', an.workMode);
    p.set('from', isDay ? d : monthStart(ym));
    p.set('to', isDay ? d : monthEnd(ym));
  }
  return p.toString();
}

export async function ensureMgmtAnalyticsData(ctx, { force = false } = {}) {
  const { state, api, render } = ctx;
  const an = ensureAnState(state);
  const key = getRequestKey(an, state.today);
  if (!force && an.cacheKey === key && an.data && !an.loading) return;
  if (an.loading && an.cacheKey === key) return;

  an.cacheKey = key;
  an.loading = true;
  an.error = '';
  render();

  const res = await api(`/api/rw/management-analytics?${getQueryString(an, state.today)}`);
  // Ignore stale responses if the user switched tabs while loading
  if (an.cacheKey !== key) return;
  an.loading = false;
  if (!res || !res.ok) {
    an.error = res?.error || 'एनालिटिक्स लोड नहीं हुआ — फिर कोशिश करें';
    an.data = null;
  } else {
    an.data = res;
  }
  render();
}

function renderOrderAnalyticsBody(an, data, state, esc, money, fmtDate) {
  const orders = Array.isArray(data?.orders) ? data.orders : [];
  if (!orders.length) {
    return `<div class="rw-empty">इस अवधि में कोई ऑर्डर नहीं मिला।</div>`;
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

  for (const o of validOrders) {
    const ordTotal = n(o.total);
    totalValue += ordTotal;
    const subs = Array.isArray(o.customer_payment_submissions) ? o.customer_payment_submissions : (Array.isArray(o.payments) ? o.payments : []);
    let paid = 0;
    if (subs.length) {
      for (const s of subs) {
        const amt = n(s.amount);
        if (s.status === 'verified') {
          paid += amt;
          if (s.mode === 'cash') verifiedCash += amt;
          else if (s.mode === 'upi') verifiedUpi += amt;
          else verifiedOther += amt;
        } else if (s.status === 'pending') {
          pendingVerifyAmt += amt;
          pendingVerifyCount++;
        }
      }
    } else {
      paid = n(o.paid);
    }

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

    const items = Array.isArray(o.order_items) ? o.order_items : (Array.isArray(o.items) ? o.items : []);
    for (const it of items) {
      const key = String(it.product_name || it.name || 'सामान').trim();
      const prev = productStats.get(key) || { name: key, qty: 0, revenue: 0, orders: 0 };
      const qn = n(it.quantity || it.qty) || 1;
      const rev = n(it.line_total) || n(it.unit_price || it.price) * qn;
      prev.qty += qn;
      prev.revenue += rev;
      prev.orders += 1;
      productStats.set(key, prev);
    }
  }

  const cancelledValue = cancelledOrders.reduce((s, o) => s + n(o.total), 0);
  const collectPct = totalValue > 0 ? Math.min(100, Math.round((totalCollected / totalValue) * 100)) : 0;
  const avgOrder = validOrders.length ? Math.round(totalValue / validOrders.length) : 0;

  const topProducts = [...productStats.values()]
    .sort((a, b) => b.revenue - a.revenue || b.qty - a.qty)
    .slice(0, 10);
  pendingOrders.sort((a, b) => b.bal - a.bal);
  const topPending = pendingOrders.slice(0, 10);

  const stageList = ORDER_STEPS
    .map((s) => ({ key: s[0], icon: s[1], hi: s[2], en: s[3], count: stageCounts[s[0]] || 0, val: stageValues[s[0]] || 0 }))
    .filter((s) => s.count > 0);
  const maxStage = Math.max(1, ...stageList.map((s) => s.count));

  const payBreakdown = ['paid', 'partial', 'pending', 'refunded']
    .filter((k) => (payStatusCounts[k] || 0) > 0)
    .map((k) => ({ key: k, label: PAY_ST[k], count: payStatusCounts[k], val: payStatusValues[k] }));

  const capBannerHtml = buildCapitalBannerHtml(state?.capital, {
    mode: 'orders',
    orderValue: totalValue,
    collected: totalCollected,
    receivables: totalPending,
    isAdmin: Boolean(state?.user?.isAdmin),
  });

  return `
    ${capBannerHtml}
    <section class="rw-analytics-grid">
      <div class="rw-kpi-card">
        <div class="rw-kpi-lbl">🛒 कुल ऑर्डर</div>
        <div class="rw-kpi-val num">${totalOrders}</div>
        <div class="rw-kpi-sub">चालू ${activeOrders.length} · पहुँचे ${deliveredOrders.length}${cancelledOrders.length ? ` · रद्द ${cancelledOrders.length}` : ''}</div>
      </div>
      <div class="rw-kpi-card">
        <div class="rw-kpi-lbl">💰 कुल ऑर्डर मूल्य</div>
        <div class="rw-kpi-val num">${money(totalValue)}</div>
        <div class="rw-kpi-sub">औसत ऑर्डर ${money(avgOrder)}${cancelledValue ? ` · रद्द ${money(cancelledValue)}` : ''}</div>
      </div>
      <div class="rw-kpi-card ok">
        <div class="rw-kpi-lbl">✅ कुल वसूली</div>
        <div class="rw-kpi-val num">${money(totalCollected)}</div>
        <div class="rw-kpi-sub">💵 ${money(verifiedCash)} · 📱 ${money(verifiedUpi)}${verifiedOther ? ` · अन्य ${money(verifiedOther)}` : ''}</div>
      </div>
      <div class="rw-kpi-card ${totalPending > 0 ? 'warn' : 'ok'}">
        <div class="rw-kpi-lbl">⏳ कुल बाक़ी</div>
        <div class="rw-kpi-val num">${money(totalPending)}</div>
        <div class="rw-kpi-sub">${pendingOrders.length} ऑर्डर बाक़ी${pendingVerifyCount ? ` · जाँच बाक़ी ${pendingVerifyCount} (${money(pendingVerifyAmt)})` : ''}</div>
      </div>
    </section>

    <div class="rw-card">
      <div class="rw-ma-barhead">
        <span>कुल वसूली दर (${money(totalCollected)} / ${money(totalValue)})</span>
        <b>${collectPct}%</b>
      </div>
      <div class="rw-ma-prog"><i style="width:${collectPct}%"></i></div>
    </div>

    <section class="rw-card">
      <h3 class="rw-ma-h">📦 स्थिति के अनुसार ऑर्डर</h3>
      ${stageList.length ? stageList.map((s) => `
        <div class="rw-ma-stage">
          <div class="rw-ma-barhead">
            <span>${s.icon} <b>${esc(s.hi)}</b> <small>${esc(s.en)}</small></span>
            <span><b>${s.count}</b> · ${money(s.val)}</span>
          </div>
          <div class="rw-ma-prog sm"><i style="width:${Math.max(6, Math.round((s.count / maxStage) * 100))}%"></i></div>
        </div>
      `).join('') : '<div class="rw-empty">कोई सक्रिय ऑर्डर नहीं।</div>'}
      ${cancelledOrders.length ? `<div class="rw-hint" style="margin-top:8px">❌ रद्द ऑर्डर: <b>${cancelledOrders.length}</b> (${money(cancelledValue)})</div>` : ''}
    </section>

    ${payBreakdown.length ? `
      <section class="rw-card">
        <h3 class="rw-ma-h">💳 भुगतान स्थिति</h3>
        <div class="rw-ma-paygrid">
          ${payBreakdown.map((p) => `
            <div class="rw-ma-paypill ${p.key}">
              <small>${p.label}</small>
              <b>${p.count} ऑर्डर</b>
              <em>${money(p.val)}</em>
            </div>
          `).join('')}
        </div>
      </section>` : ''}

    ${topProducts.length ? `
      <section class="rw-card">
        <h3 class="rw-ma-h">🛋️ सबसे ज़्यादा बिकने वाला सामान (Top ${topProducts.length})</h3>
        <div class="rw-ma-list">
          ${topProducts.map((p, i) => `
            <div class="rw-ma-row">
              <span class="rw-ma-sno">${i + 1}</span>
              <div class="rw-ma-main">
                <b>${esc(p.name)}</b>
                <small>${p.qty} नग · ${p.orders} ऑर्डर में</small>
              </div>
              <div class="rw-ma-amt">${money(p.revenue)}</div>
            </div>
          `).join('')}
        </div>
      </section>` : ''}

    ${topPending.length ? (() => {
      const serialMap = new Map(
        [...orders]
          .sort((a, b) => String(a.created_at || '').localeCompare(String(b.created_at || '')) || String(a.id || '').localeCompare(String(b.id || '')))
          .map((ord, idx) => [String(ord.id), idx + 1])
      );
      return `
      <section class="rw-card">
        <h3 class="rw-ma-h">📌 सबसे ज़्यादा बाक़ी वाले ऑर्डर (${pendingOrders.length})</h3>
        <div class="rw-ma-list">
          ${topPending.map((o, i) => {
            const st = STEP_MAP[o.status];
            const sno = serialMap.get(String(o.id)) || (i + 1);
            return `
              <div class="rw-ma-row">
                <span class="rw-ma-sno">${i + 1}</span>
                <div class="rw-ma-main">
                  <b>R${sno} ${esc(o.customer_name || 'ग्राहक')}</b>
                  <small>#${esc(o.order_number || '')}${o.city ? ` · ${esc(o.city)}` : ''}${st ? ` · ${st[1]} ${st[2]}` : ''} · कुल ${money(o.total)}</small>
                </div>
                <div class="rw-ma-amt out">
                  <b>${money(o.bal)}</b>
                  <button type="button" class="rw-mini-link" data-ord-open-tab="${esc(o.id)}">खोलें →</button>
                </div>
              </div>`;
          }).join('')}
        </div>
      </section>`;
    })() : ''}
  `;
}

function renderWageAnalyticsBody(an, data, state, esc, money, fmtDate) {
  const workers = Array.isArray(data?.workers) && data.workers.length ? data.workers : (state.workers || []);
  const wMap = new Map();
  for (const w of workers) {
    wMap.set(w.id, {
      id: w.id,
      name: w.name,
      work_type: w.work_type || w.role || '',
      is_contract: isContractWorker(w),
      daily_wage: n(w.daily_wage),
      days: 0, present: 0, half: 0, leave: 0, absent: 0, ot: 0, jobs: 0,
      earned: 0, wagePaid: 0, advance: 0, bonus: 0, paidCount: 0,
    });
  }

  const widFilter = an.wageWorkerId || '';
  const attRows = (Array.isArray(data?.attendance) ? data.attendance : []).filter((a) => !widFilter || a.worker_id === widFilter);
  const payRows = (Array.isArray(data?.worker_payments) ? data.worker_payments : []).filter((p) => !widFilter || p.worker_id === widFilter);
  const logRows = (Array.isArray(data?.work_logs) ? data.work_logs : []).filter((l) => !isStatusLog(l) && (!widFilter || l.worker_id === widFilter));

  for (const a of attRows) {
    const w = wMap.get(a.worker_id);
    if (!w) continue;
    if (a.status === 'present') { w.present++; w.days += 1; }
    else if (a.status === 'half' || a.status === 'half_day') { w.half++; w.days += 0.5; }
    else if (a.status === 'paid_leave') { w.leave++; w.days += 1; }
    else if (a.status === 'absent') { w.absent++; }
    if (!w.is_contract && (a.status === 'present' || a.status === 'half' || a.status === 'half_day')) {
      w.ot += n(a.overtime_hours);
    }
    w.earned += workerWageForAtt(a, w);
  }

  for (const l of logRows) {
    const w = wMap.get(l.worker_id);
    if (!w) continue;
    const job = parseContractJob(l);
    if (job.isPriced) {
      w.jobs += job.count;
      w.earned += job.total;
    }
  }

  let cashPaid = 0, upiPaid = 0, otherPaid = 0;
  let totalWageKind = 0, totalAdvance = 0, totalBonus = 0;
  for (const p of payRows) {
    const amt = n(p.amount);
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
  }

  const list = [...wMap.values()]
    .filter((w) => (!widFilter || w.id === widFilter) && (w.days > 0 || w.absent > 0 || w.earned > 0 || w.wagePaid > 0 || w.advance > 0 || w.bonus > 0 || w.jobs > 0))
    .sort((a, b) => (b.wagePaid + b.advance + b.bonus) - (a.wagePaid + a.advance + a.bonus) || b.earned - a.earned);

  const totalEarned = list.reduce((s, w) => s + w.earned, 0);
  const totalPaid = totalWageKind + totalAdvance + totalBonus;
  const totalDue = Math.max(0, totalEarned - (totalWageKind + totalAdvance));
  const totalDays = list.reduce((s, w) => s + w.days, 0);
  const totalOt = list.reduce((s, w) => s + w.ot, 0);
  const payPct = totalEarned > 0 ? Math.min(100, Math.round(((totalWageKind + totalAdvance) / totalEarned) * 100)) : (totalPaid > 0 ? 100 : 0);

  return `
    <div class="rw-field" style="margin-bottom:10px">
      <select id="an-wage-worker">
        <option value="">👷 सभी कारीगर · All workers</option>
        ${workers.map((w) => `<option value="${esc(w.id)}" ${w.id === widFilter ? 'selected' : ''}>${esc(w.name)}${w.work_type || w.role ? ` · ${esc(w.work_type || w.role)}` : ''}</option>`).join('')}
      </select>
    </div>

    <section class="rw-analytics-grid">
      <div class="rw-kpi-card">
        <div class="rw-kpi-lbl">🔨 बनी मज़दूरी</div>
        <div class="rw-kpi-val num">${money(totalEarned)}</div>
        <div class="rw-kpi-sub">${totalDays} दिन काम${totalOt ? ` · ${totalOt}h OT` : ''}</div>
      </div>
      <div class="rw-kpi-card ok">
        <div class="rw-kpi-lbl">✅ कुल मज़दूरी दी</div>
        <div class="rw-kpi-val num">${money(totalPaid)}</div>
        <div class="rw-kpi-sub">💵 ${money(cashPaid)} · 📱 ${money(upiPaid)}${otherPaid ? ` · अन्य ${money(otherPaid)}` : ''}</div>
      </div>
      <div class="rw-kpi-card ${totalDue > 0 ? 'warn' : 'ok'}">
        <div class="rw-kpi-lbl">⏳ मज़दूरी बाक़ी</div>
        <div class="rw-kpi-val num">${money(totalDue)}</div>
        <div class="rw-kpi-sub">वेतन ${money(totalWageKind)}${totalAdvance ? ` · अग्रिम ${money(totalAdvance)}` : ''}${totalBonus ? ` · बोनस ${money(totalBonus)}` : ''}</div>
      </div>
      <div class="rw-kpi-card">
        <div class="rw-kpi-lbl">📊 भुगतान प्रतिशत</div>
        <div class="rw-kpi-val num">${payPct}%</div>
        <div class="rw-kpi-sub">${payRows.length} भुगतान एंट्री</div>
      </div>
    </section>

    <div class="rw-card">
      <div class="rw-ma-barhead"><span>मज़दूरी भुगतान प्रगति</span><b>${payPct}%</b></div>
      <div class="rw-ma-prog"><i style="width:${payPct}%"></i></div>
    </div>

    <section class="rw-card">
      <h3 class="rw-ma-h">👷 कारीगर के अनुसार (${list.length})</h3>
      ${list.length ? `<div class="rw-ma-list">
        ${list.map((w, i) => {
          const paid = w.wagePaid + w.advance + w.bonus;
          const due = Math.max(0, w.earned - (w.wagePaid + w.advance));
          return `
            <div class="rw-ma-row">
              <span class="rw-ma-sno">${i + 1}</span>
              <div class="rw-ma-main">
                <b>${esc(w.name)}</b>
                <small>✅${w.present} 🌗${w.half} 🏖${w.leave} ❌${w.absent}${w.ot ? ` · OT ${w.ot}h` : ''}${w.jobs ? ` · ${w.jobs} काम` : ''}</small>
                <small>बनी: ${money(w.earned)} · दी: ${money(paid)}</small>
              </div>
              <div class="rw-ma-amt ${due > 0 ? 'out' : 'in'}">${due > 0 ? `बाक़ी ${money(due)}` : 'चुका ✓'}</div>
            </div>`;
        }).join('')}
      </div>` : '<div class="rw-empty">इस अवधि में हाज़िरी या भुगतान का डेटा नहीं मिला।</div>'}
    </section>

    ${payRows.length ? `
      <section class="rw-card">
        <h3 class="rw-ma-h">💸 दिए गए भुगतान (${payRows.length})</h3>
        <div class="rw-ma-list">
          ${payRows.slice(0, 60).map((p) => {
            const w = wMap.get(p.worker_id);
            return `
              <div class="rw-ma-row">
                <div class="rw-ma-main">
                  <b>${esc(w?.name || 'कारीगर')} · ${esc(KIND_HI[p.kind] || p.kind || 'मज़दूरी')}</b>
                  <small>${fmtDate(p.paid_on)} · ${esc(MODE_HI[p.mode] || p.mode || 'नकद')}${p.note ? ` · ${esc(p.note)}` : ''}</small>
                </div>
                <div class="rw-ma-amt in">${money(p.amount)}</div>
              </div>`;
          }).join('')}
        </div>
      </section>` : ''}
  `;
}

function renderMonthSummaryBody(an, data, state, esc, money) {
  const s = data?.month_summary || {};
  const wages = Array.isArray(data?.wage_summary) ? data.wage_summary : [];
  const moneyIn = n(s.money_in);
  const moneyOut = n(s.money_out);
  const saving = moneyIn - moneyOut;
  const cashChange = n(s.cash_change);
  const attDays = n(s.attendance_days);
  const earned = wages.reduce((a, x) => a + n(x.earned), 0);
  const paid = wages.reduce((a, x) => a + n(x.wage_paid) + n(x.advance), 0);
  const due = wages.reduce((a, x) => a + Math.max(0, n(x.due)), 0);
  const byCat = Array.isArray(s.by_category) ? s.by_category : [];
  const catRows = (dir) => {
    const rows = byCat.filter((c) => c.direction === dir);
    return rows.length
      ? rows.map((c) => `<tr><td>${esc(c.category)}</td><td class="num" style="text-align:right;font-weight:800">${money(c.total)}</td></tr>`).join('')
      : `<tr><td colspan="2" style="color:var(--ink-soft)">कोई एंट्री नहीं</td></tr>`;
  };

  const capBannerHtml = buildCapitalBannerHtml(state?.capital || null, {
    netProfit: saving,
    totalIn: moneyIn,
    totalOut: moneyOut,
    periodLabel: 'इस माह बचत (Saving)',
    isAdmin: Boolean(state?.user?.isAdmin),
  });

  return `
    ${capBannerHtml}
    <section class="rw-analytics-grid">
      <div class="rw-kpi-card ok">
        <div class="rw-kpi-lbl">⬇️ कुल पैसा आया</div>
        <div class="rw-kpi-val num">${money(moneyIn)}</div>
      </div>
      <div class="rw-kpi-card warn">
        <div class="rw-kpi-lbl">⬆️ कुल पैसा गया</div>
        <div class="rw-kpi-val num">${money(moneyOut)}</div>
      </div>
      <div class="rw-kpi-card ${saving >= 0 ? 'ok' : 'warn'}">
        <div class="rw-kpi-lbl">💰 बचत (Saving)</div>
        <div class="rw-kpi-val num">${saving < 0 ? '-' : ''}${money(Math.abs(saving))}</div>
      </div>
      <div class="rw-kpi-card">
        <div class="rw-kpi-lbl">💵 नकद में बदलाव</div>
        <div class="rw-kpi-val num">${cashChange < 0 ? '-' : ''}${money(Math.abs(cashChange))}</div>
      </div>
    </section>

    <section class="rw-card">
      <h3 class="rw-ma-h">⬇️ कहाँ से आया (Money In)</h3>
      <table class="rw-ma-table"><tbody>${catRows('in')}</tbody></table>
    </section>

    <section class="rw-card">
      <h3 class="rw-ma-h">⬆️ कहाँ गया (Money Out)</h3>
      <table class="rw-ma-table"><tbody>${catRows('out')}</tbody></table>
    </section>

    <section class="rw-card">
      <h3 class="rw-ma-h">👷 कारीगर (Workers)</h3>
      <div class="rw-analytics-grid" style="margin:0">
        <div class="rw-kpi-card"><div class="rw-kpi-lbl">कुल हाज़िरी (दिन)</div><div class="rw-kpi-val num">${attDays}</div></div>
        <div class="rw-kpi-card"><div class="rw-kpi-lbl">बनी मज़दूरी</div><div class="rw-kpi-val num">${money(earned)}</div></div>
        <div class="rw-kpi-card ok"><div class="rw-kpi-lbl">दी गई मज़दूरी</div><div class="rw-kpi-val num">${money(paid)}</div></div>
        <div class="rw-kpi-card ${due > 0 ? 'warn' : 'ok'}"><div class="rw-kpi-lbl">मज़दूरी बाक़ी</div><div class="rw-kpi-val num">${money(due)}</div></div>
      </div>
    </section>

    <section class="rw-card">
      <h3 class="rw-ma-h">🛒 ऑर्डर (Orders)</h3>
      <div class="rw-analytics-grid" style="margin:0">
        <div class="rw-kpi-card"><div class="rw-kpi-lbl">इस महीने ऑर्डर</div><div class="rw-kpi-val num">${n(s.orders_count)}</div></div>
        <div class="rw-kpi-card"><div class="rw-kpi-lbl">ऑर्डर मूल्य</div><div class="rw-kpi-val num">${money(s.orders_value)}</div></div>
        <div class="rw-kpi-card warn"><div class="rw-kpi-lbl">लेना बाक़ी</div><div class="rw-kpi-val num">${money(s.unpaid_orders_value)}</div></div>
      </div>
    </section>
  `;
}

function renderKpiBody(data, esc) {
  const kpi = data?.kpi || {};
  const list = Array.isArray(kpi.workers) ? kpi.workers : [];
  const s = kpi.settings || {};
  if (!list.length) return `<div class="rw-empty">इस महीने KPI डेटा उपलब्ध नहीं है।</div>`;

  return `
    ${s.start ? `<div class="rw-hint" style="margin-bottom:10px">समय पर = ${esc(s.start)} + ${n(s.grace)} मिनट · स्कोर: हाज़िरी 40 + समय पर आना 35 + OT 15 + काम समय पर 10</div>` : ''}
    ${list.map((w, i) => {
      const pct = w.with_time ? Math.round((n(w.on_time) / n(w.with_time)) * 100) : null;
      const sc = n(w.score);
      const tag = i === 0 && sc >= 75 ? '⭐ इनाम के लायक' : sc >= 85 ? '👍 बहुत अच्छा' : sc < 60 ? '⚠️ ध्यान दें' : '';
      const medal = i < 3 ? `${['🥇', '🥈', '🥉'][i]} ` : '';
      return `
        <section class="rw-card" style="padding:12px">
          <div class="rw-ma-barhead" style="margin-bottom:6px">
            <div>
              <b style="font-size:15px">${medal}${esc(w.name)}</b>
              <div style="font-size:12px;color:var(--ink-soft)">${esc(w.work_type || '')}${tag ? ` · <b>${tag}</b>` : ''}</div>
            </div>
            <div style="font-size:20px;font-weight:800;color:var(--walnut-deep)">${sc}<small style="font-size:12px;color:var(--ink-soft)">/100</small></div>
          </div>
          <div class="rw-ma-prog sm" style="margin-bottom:8px"><i style="width:${Math.min(100, sc)}%"></i></div>
          <div class="rw-ma-kpigrid">
            <div><small>✅ दिन काम</small><b>${n(w.worked)}</b></div>
            <div><small>⏰ समय पर</small><b>${pct == null ? '—' : pct + '%'}</b></div>
            <div><small>🐢 देर से</small><b>${n(w.late)}</b></div>
            <div><small>🕘 औसत आना</small><b>${esc(w.avg_in || '—')}</b></div>
            <div><small>🕕 औसत जाना</small><b>${esc(w.avg_out || '—')}</b></div>
            <div><small>🏃 जल्दी गए</small><b>${n(w.early_leave)}</b></div>
            <div><small>❌ नहीं आए</small><b>${n(w.absent)}</b></div>
            <div><small>⏱ OT घंटे</small><b>${n(w.ot)}</b></div>
            <div><small>🔨 काम पूरे</small><b>${n(w.tasks_done)}${w.tasks_done ? ` (${n(w.tasks_on_time)} समय पर)` : ''}</b></div>
          </div>
        </section>`;
    }).join('')}
  `;
}

function renderWorkReportBody(an, data, esc, fmtDate) {
  const rep = data?.work_report || {};
  const tasks = Array.isArray(rep.tasks) ? rep.tasks : [];
  const steps = Array.isArray(rep.steps) ? rep.steps : [];
  const attArr = Array.isArray(rep.attendance) ? rep.attendance : [];
  const workers = Array.isArray(rep.workers) ? rep.workers : [];

  if (an.workMode === 'day') {
    const att = attArr[0];
    return `
      <section class="rw-card">
        <h3 class="rw-ma-h">📅 ${fmtDate(an.workDay)}</h3>
        <div style="font-size:14px;font-weight:700;margin-bottom:10px">
          👷 हाज़िर: <b>${n(att?.present)}</b>${n(att?.half) ? ` · आधा दिन: <b>${n(att.half)}</b>` : ''}${n(att?.absent) ? ` · नहीं आए: <b>${n(att.absent)}</b>` : ''}
        </div>
        <h4 class="rw-ma-subh">🔨 पूरे हुए काम (${tasks.length})</h4>
        ${tasks.length ? tasks.map((t) => `
          <div class="rw-ma-row">
            <div class="rw-ma-main">
              <b>✅ ${esc(t.time || '')} · ${esc(t.worker || '—')} — ${esc(t.title || t.work || '')}</b>
              <small>${t.order_number ? `#${esc(t.order_number)} · ` : ''}${t.late ? '⚠️ देर · ' : ''}${esc(t.note || '')}</small>
            </div>
          </div>
        `).join('') : '<div class="rw-hint">इस दिन कोई काम पूरा नहीं दर्ज।</div>'}
        <h4 class="rw-ma-subh" style="margin-top:12px">📦 ऑर्डर आगे बढ़े (${steps.length})</h4>
        ${steps.length ? steps.map((s) => {
          const st = STEP_MAP[s.status];
          return `<div class="rw-ma-row"><div class="rw-ma-main"><b>➡️ ${esc(s.time || '')} · #${esc(s.order_number || '')} → ${st ? `${st[1]} ${st[2]}` : esc(s.status || '')}</b></div></div>`;
        }).join('') : '<div class="rw-hint">कोई ऑर्डर स्टेप नहीं बदला।</div>'}
      </section>`;
  }

  const per = {};
  for (const w of workers) per[w.name] = { done: 0, late: 0 };
  for (const t of tasks) {
    const k = t.worker || '—';
    per[k] = per[k] || { done: 0, late: 0 };
    per[k].done++;
    if (t.late) per[k].late++;
  }
  const rows = Object.entries(per).sort((a, b) => b[1].done - a[1].done);
  return `
    <section class="rw-card">
      <h3 class="rw-ma-h">👷 कारीगर के हिसाब से काम (${an.workMonth})</h3>
      <table class="rw-ma-table">
        <thead><tr><th style="text-align:left">कारीगर</th><th style="text-align:right">पूरे</th><th style="text-align:right">देर से</th></tr></thead>
        <tbody>
          ${rows.length ? rows.map(([name, v]) => `<tr><td>${esc(name)}</td><td class="num" style="text-align:right;font-weight:800">${v.done}</td><td class="num" style="text-align:right">${v.late}</td></tr>`).join('') : '<tr><td colspan="3">कोई रिकॉर्ड नहीं।</td></tr>'}
        </tbody>
      </table>
      <div class="rw-hint" style="margin-top:8px">कुल काम पूरे: <b>${tasks.length}</b> · ऑर्डर कदम: <b>${steps.length}</b></div>
    </section>
  `;
}

export function renderMgmtAnalyticsView(ctx) {
  const { state, esc, money, fmtDate } = ctx;
  const an = ensureAnState(state);
  const pills = [
    ['orders', '🛒 ऑर्डर'],
    ['wages', '👷 मज़दूरी'],
    ['month', '📅 महीना'],
    ['kpi', '🏆 KPI'],
    ['work', '📋 काम'],
  ];

  let controlsHtml = '';
  if (an.subTab === 'orders') {
    controlsHtml = `
      <div class="rw-ma-chips">
        ${[['all', '📦 सभी'], ['month', '📅 इस महीने'], ['today', '⚡ आज'], ['30d', '🗓️ 30 दिन']].map(([k, lbl]) => `
          <button type="button" class="${an.ordPeriod === k ? 'active' : ''}" data-ma-ordp="${k}">${lbl}</button>
        `).join('')}
      </div>`;
  } else if (an.subTab === 'wages') {
    controlsHtml = `
      <div class="rw-ma-chips">
        ${[['month', '📅 महीना'], ['day', '📆 तारीख़'], ['today', '⚡ आज'], ['30d', '🗓️ 30 दिन']].map(([k, lbl]) => `
          <button type="button" class="${an.wagePeriod === k ? 'active' : ''}" data-ma-wagep="${k}">${lbl}</button>
        `).join('')}
      </div>
      ${an.wagePeriod === 'month' ? `
        <div class="rw-date-nav">
          <button type="button" class="rw-nav-step" data-ma-wshift="-1">◀</button>
          <input type="month" id="ma-wage-month" value="${esc(an.wageMonth)}">
          <button type="button" class="rw-nav-step" data-ma-wshift="1">▶</button>
        </div>` : an.wagePeriod === 'day' ? `
        <div class="rw-date-nav">
          <input type="date" id="ma-wage-date" value="${esc(an.wageDate)}" style="flex:1">
        </div>` : ''}`;
  } else if (an.subTab === 'month') {
    controlsHtml = `
      <div class="rw-date-nav">
        <button type="button" class="rw-nav-step" data-ma-mshift="-1">◀</button>
        <input type="month" id="ma-sum-month" value="${esc(an.sumMonth)}">
        <button type="button" class="rw-nav-step" data-ma-mshift="1">▶</button>
      </div>`;
  } else if (an.subTab === 'kpi') {
    controlsHtml = `
      <div class="rw-date-nav">
        <button type="button" class="rw-nav-step" data-ma-kshift="-1">◀</button>
        <input type="month" id="ma-kpi-month" value="${esc(an.kpiMonth)}">
        <button type="button" class="rw-nav-step" data-ma-kshift="1">▶</button>
      </div>`;
  } else {
    controlsHtml = `
      <div class="rw-ma-chips">
        <button type="button" class="${an.workMode === 'day' ? 'active' : ''}" data-ma-wmode="day">📅 दिन</button>
        <button type="button" class="${an.workMode === 'month' ? 'active' : ''}" data-ma-wmode="month">🗓️ महीना</button>
      </div>
      <div class="rw-date-nav">
        ${an.workMode === 'day'
          ? `<input type="date" id="ma-work-day" value="${esc(an.workDay)}" style="flex:1">`
          : `<input type="month" id="ma-work-month" value="${esc(an.workMonth)}" style="flex:1">`}
      </div>`;
  }

  let bodyHtml = '';
  if (an.loading) {
    bodyHtml = `<div class="rw-card rw-empty">📊 एनालिटिक्स लोड हो रहा है…</div>`;
  } else if (an.error) {
    bodyHtml = `<div class="rw-card rw-empty" style="color:var(--danger)">${esc(an.error)}<br><button type="button" class="rw-btn soft sm" id="ma-retry" style="margin-top:8px">🔄 फिर कोशिश करें</button></div>`;
  } else if (an.data) {
    if (an.subTab === 'orders') bodyHtml = renderOrderAnalyticsBody(an, an.data, state, esc, money, fmtDate);
    else if (an.subTab === 'wages') bodyHtml = renderWageAnalyticsBody(an, an.data, state, esc, money, fmtDate);
    else if (an.subTab === 'month') bodyHtml = renderMonthSummaryBody(an, an.data, state, esc, money);
    else if (an.subTab === 'kpi') bodyHtml = renderKpiBody(an.data, esc);
    else bodyHtml = renderWorkReportBody(an, an.data, esc, fmtDate);
  } else {
    bodyHtml = `<div class="rw-card rw-empty">📊 डेटा तैयार हो रहा है…</div>`;
  }

  return `
    <div class="rw-view-head">
      <h1 class="rw-view-title">📊 मैनेजमेंट एनालिटिक्स</h1>
      <button type="button" class="rw-btn soft sm" id="ma-refresh">🔄 ताज़ा</button>
    </div>
    <div class="rw-ma-tabs" role="tablist" aria-label="एनालिटिक्स प्रकार">
      ${pills.map(([k, lbl]) => `
        <button type="button" class="${an.subTab === k ? 'active' : ''}" data-ma-tab="${k}">${lbl}</button>
      `).join('')}
    </div>
    ${controlsHtml}
    ${bodyHtml}
  `;
}

export function bindMgmtAnalyticsView(root, ctx) {
  const { state, render } = ctx;
  const an = ensureAnState(state);

  // Kick off initial fetch cleanly if not cached yet
  const key = getRequestKey(an, state.today);
  if (an.cacheKey !== key && !an.loading) {
    ensureMgmtAnalyticsData(ctx);
  }

  root.querySelector('#ma-refresh')?.addEventListener('click', () => ensureMgmtAnalyticsData(ctx, { force: true }));
  root.querySelector('#ma-retry')?.addEventListener('click', () => ensureMgmtAnalyticsData(ctx, { force: true }));

  root.querySelectorAll('[data-ma-tab]').forEach((b) => {
    b.addEventListener('click', () => {
      an.subTab = b.dataset.maTab;
      ensureMgmtAnalyticsData(ctx);
    });
  });

  root.querySelectorAll('[data-ma-ordp]').forEach((b) => {
    b.addEventListener('click', () => {
      an.ordPeriod = b.dataset.maOrdp;
      ensureMgmtAnalyticsData(ctx);
    });
  });

  root.querySelectorAll('[data-ma-wagep]').forEach((b) => {
    b.addEventListener('click', () => {
      an.wagePeriod = b.dataset.maWagep;
      ensureMgmtAnalyticsData(ctx);
    });
  });
  root.querySelector('#ma-wage-month')?.addEventListener('change', (e) => {
    an.wageMonth = e.target.value || state.today.slice(0, 7);
    ensureMgmtAnalyticsData(ctx);
  });
  root.querySelector('#ma-wage-date')?.addEventListener('change', (e) => {
    an.wageDate = e.target.value || state.today;
    ensureMgmtAnalyticsData(ctx);
  });
  root.querySelectorAll('[data-ma-wshift]').forEach((b) => {
    b.addEventListener('click', () => {
      an.wageMonth = shiftYm(an.wageMonth || state.today.slice(0, 7), Number(b.dataset.maWshift));
      ensureMgmtAnalyticsData(ctx);
    });
  });
  root.querySelector('#an-wage-worker')?.addEventListener('change', (e) => {
    an.wageWorkerId = e.target.value || '';
    render();
  });

  root.querySelector('#ma-sum-month')?.addEventListener('change', (e) => {
    an.sumMonth = e.target.value || state.today.slice(0, 7);
    ensureMgmtAnalyticsData(ctx);
  });
  root.querySelectorAll('[data-ma-mshift]').forEach((b) => {
    b.addEventListener('click', () => {
      an.sumMonth = shiftYm(an.sumMonth || state.today.slice(0, 7), Number(b.dataset.maMshift));
      ensureMgmtAnalyticsData(ctx);
    });
  });

  root.querySelector('#ma-kpi-month')?.addEventListener('change', (e) => {
    an.kpiMonth = e.target.value || state.today.slice(0, 7);
    ensureMgmtAnalyticsData(ctx);
  });
  root.querySelectorAll('[data-ma-kshift]').forEach((b) => {
    b.addEventListener('click', () => {
      an.kpiMonth = shiftYm(an.kpiMonth || state.today.slice(0, 7), Number(b.dataset.maKshift));
      ensureMgmtAnalyticsData(ctx);
    });
  });

  root.querySelectorAll('[data-ma-wmode]').forEach((b) => {
    b.addEventListener('click', () => {
      an.workMode = b.dataset.maWmode;
      ensureMgmtAnalyticsData(ctx);
    });
  });
  root.querySelector('#ma-work-day')?.addEventListener('change', (e) => {
    an.workDay = e.target.value || state.today;
    ensureMgmtAnalyticsData(ctx);
  });
  root.querySelector('#ma-work-month')?.addEventListener('change', (e) => {
    an.workMonth = e.target.value || state.today.slice(0, 7);
    ensureMgmtAnalyticsData(ctx);
  });
}
