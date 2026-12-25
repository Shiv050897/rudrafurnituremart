// Admin overview: today's work, money, orders pipeline, sales chart, things that need attention.
// Reads with the signed-in owner's own permissions (database policies apply).
import { sb } from './sb.js?v=1';
import { fetchCapital, mountCapitalManager, computeCapitalMetrics } from '../shared/capital.js?v=1';
import { fetchGstStore, buildGstLiabilityBannerHtml } from '../shared/gst.js?v=1';
import { fetchAccountingStore, buildAccountingBannerHtml } from '../shared/accounting.js?v=1';
import { broadcastRwCrossTab } from '../shared/rw-live.js?v=7';

const $ = (s) => document.querySelector(s);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const T = (en, hi) => `<span class="L-en">${en}</span><span class="L-hi">${hi}</span>`;
const rupee = (n) => '₹' + Math.round(Number(n) || 0).toLocaleString('en-IN');
const pad = (n) => String(n).padStart(2, '0');
const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const APP = '../app/';
const STEPS = [
  ['received', 'New', 'नया', '#6B7080'], ['confirmed', 'Confirmed', 'पक्का', '#2F6FDB'], ['design_approved', 'Design OK', 'डिज़ाइन तय', '#7C5CC4'],
  ['manufacturing', 'Making', 'बन रहा', '#C98A16'], ['finishing', 'Finishing', 'फ़िनिशिंग', '#B8642E'], ['ready_for_delivery', 'Ready', 'तैयार', '#0F7B6C'],
  ['out_for_delivery', 'On the way', 'रास्ते में', '#0E8FA8'],
];
const STEP = Object.fromEntries([...STEPS, ['delivered', 'Delivered', 'पहुँच गया', '#15803D'], ['cancelled', 'Cancelled', 'रद्द', '#D2553F']].map((s) => [s[0], s]));
const PAY = { pending: ['Unpaid', 'बाक़ी', 'warn'], partial: ['Part paid', 'आधा', 'info'], paid: ['Paid', 'पैसे मिले', 'ok'], refunded: ['Refunded', 'लौटाए', 'muted'] };

function skeleton() {
  $('#sec-overview').innerHTML = `
  <div class="ov-head">
    <div><div class="kicker">OVERVIEW</div><h1 id="ov-hello"></h1><p class="subtle" id="ov-date"></p></div>
    <div class="ov-actions">
      <a class="qa" href="#sec-payments">💳 ${T('Verify payments', 'भुगतान जाँचें')}</a>
      <a class="qa" href="${APP}#orders" target="_blank" rel="noopener">💵 ${T('Record payment', 'पैसे दर्ज करें')}</a>
      <a class="qa" href="#sec-add">➕ ${T('Add product', 'सामान जोड़ें')}</a>
      <a class="qa" href="#sec-pictures">🖼️ ${T('Website pictures', 'वेबसाइट की फ़ोटो')}</a>
      <a class="qa" href="${APP}#att" target="_blank" rel="noopener">✅ ${T('Attendance', 'हाज़िरी')}</a>
      <a class="qa" href="${APP}#cash" target="_blank" rel="noopener">💰 ${T('Cash book', 'हिसाब')}</a>
      <a class="qa" href="${APP}#export" target="_blank" rel="noopener">📤 ${T('Export', 'डाउनलोड')}</a>
      <a class="qa" href="#sec-apps">📲 ${T('Download apps', 'ऐप डाउनलोड')}</a>
      <button class="qa ghost" type="button" id="ov-refresh">🔄 ${T('Refresh', 'ताज़ा करें')}</button>
    </div>
  </div>
  <div class="ov-capital-slot card" id="ov-capital-card"></div>
  <div class="ov-gst-slot" id="ov-gst-slot"></div>
  <div class="ov-acct-slot" id="ov-acct-slot"></div>
  <div class="kpis" id="ov-kpis">${'<div class="kpi skel"></div>'.repeat(8)}</div>
  <div class="ov-grid">
    <article class="card ov-chart"><div class="card-h"><h3>${T('Money received · last 14 days', 'मिला पैसा · पिछले 14 दिन')}</h3><span class="chip" id="ov-14"></span></div><div class="bars" id="ov-bars"></div></article>
    <article class="card ov-attn"><div class="card-h"><h3>${T('Needs attention', 'ध्यान दें')}</h3></div><div id="ov-attn" class="attn"></div></article>
    <article class="card ov-pnl" id="ov-pnl-card"><div id="ov-pnl-mount" data-noi18n><div class="pnl-loading">${T('Loading Monthly Profit & Loss chart…', 'मासिक लाभ-हानि चार्ट लोड हो रहा है…')}</div></div></article>
    <article class="card ov-pipe"><div class="card-h"><h3>${T('Orders in progress', 'चल रहे ऑर्डर')}</h3><span class="chip" id="ov-open"></span></div><div id="ov-pipe"></div></article>
    <article class="card ov-cash"><div class="card-h"><h3>${T('Cash book · this month', 'हिसाब · इस महीने')}</h3></div><div id="ov-cash"></div></article>
    <article class="card ov-recent"><div class="card-h"><h3>${T('Latest orders', 'नए ऑर्डर')}</h3><a href="#sec-orders" class="link">${T('All orders →', 'सारे ऑर्डर →')}</a></div><div id="ov-recent" class="table-wrap"></div></article>
  </div>`;
  $('#ov-refresh').addEventListener('click', load);
}

let capMgr = null;
let lastCapStats = {};

async function load() {
  const now = new Date(); const h = now.getHours();
  $('#ov-hello').innerHTML = h < 12 ? T('Good morning', 'सुप्रभात') + ' 🌅' : h < 17 ? T('Good afternoon', 'नमस्ते') + ' 🙏' : T('Good evening', 'शुभ संध्या') + ' 🌇';
  $('#ov-date').textContent = now.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const today = iso(now), monthStart = iso(new Date(now.getFullYear(), now.getMonth(), 1));
  const yearAgoStart = iso(new Date(now.getFullYear(), now.getMonth() - 11, 1));
  const since = new Date(now); since.setDate(since.getDate() - 13); since.setHours(0, 0, 0, 0);
  const [ord, pays, pend, enq, bills, cash, wages, att, wk, rev, capitalState, gstState, acctState, sessRes] = await Promise.all([
    sb.from('orders').select('id,order_number,customer_name,city,total,status,payment_status,created_at').order('created_at', { ascending: false }).limit(2000),
    sb.from('customer_payment_submissions').select('amount,verified_at').eq('status', 'verified').gte('verified_at', new Date(Math.min(since, new Date(now.getFullYear(), now.getMonth(), 1))).toISOString()),
    sb.from('customer_payment_submissions').select('amount').eq('status', 'pending'),
    sb.from('custom_inquiries').select('id', { count: 'exact', head: true }).eq('status', 'new'),
    sb.from('bill_requests').select('id', { count: 'exact', head: true }).eq('request_status', 'pending'),
    sb.from('shop_cashbook').select('direction,amount,entry_date').gte('entry_date', yearAgoStart).limit(5000),
    sb.from('shop_worker_payments').select('amount,paid_on').gte('paid_on', yearAgoStart).limit(5000),
    sb.from('shop_attendance').select('worker_id', { count: 'exact', head: true }).eq('work_date', today),
    sb.from('shop_workers').select('id', { count: 'exact', head: true }).eq('is_active', true),
    sb.from('customer_reviews').select('id', { count: 'exact', head: true }).eq('is_approved', false),
    fetchCapital(sb),
    fetchGstStore(sb),
    fetchAccountingStore(sb),
    sb.auth.getSession(),
  ]);
  if (ord.error) { $('#ov-kpis').innerHTML = `<p class="message">${esc(ord.error.message)}</p>`; return; }
  const orders = ord.data || [], verified = pays.data || [], pending = pend.data || [], cbAll = cash.data || [], wageAll = wages.data || [];
  const actorEmail = sessRes?.data?.session?.user?.email || '';
  const cb = cbAll.filter((r) => r.entry_date && r.entry_date.slice(0, 10) >= monthStart);
  const inMonth = (d) => d && d.slice(0, 10) >= monthStart;
  const recvMonth = verified.filter((p) => inMonth(new Date(p.verified_at).toISOString())).reduce((s, p) => s + Number(p.amount), 0);
  const ordMonth = orders.filter((o) => o.created_at.slice(0, 10) >= monthStart);
  const open = orders.filter((o) => STEPS.some((s) => s[0] === o.status));
  const ready = orders.filter((o) => o.status === 'ready_for_delivery').length;
  const unpaidOpen = open.filter((o) => o.payment_status !== 'paid').length;
  const pendAmt = pending.reduce((s, p) => s + Number(p.amount || 0), 0);
  const cIn = cb.filter((r) => r.direction === 'in'), cOut = cb.filter((r) => r.direction === 'out');
  const tIn = cIn.filter((r) => r.entry_date === today).reduce((s, r) => s + Number(r.amount), 0);
  const tOut = cOut.filter((r) => r.entry_date === today).reduce((s, r) => s + Number(r.amount), 0);
  const mIn = cIn.reduce((s, r) => s + Number(r.amount), 0), mOut = cOut.reduce((s, r) => s + Number(r.amount), 0);
  const workers = wk.count || 0, marked = att.count || 0;

  const kpi = (ic, tone, label, val, sub, href, ext) => `<a class="kpi ${tone}" href="${href}"${ext ? ' target="_blank" rel="noopener"' : ''}><span class="kpi-ic">${ic}</span><span class="kpi-l">${label}</span><strong>${val}</strong><span class="kpi-s">${sub}</span></a>`;
  $('#ov-kpis').innerHTML = [
    kpi('💰', 'gold', T('Received this month', 'इस महीने मिला'), rupee(recvMonth), T(`${verified.filter((p) => inMonth(new Date(p.verified_at).toISOString())).length} payments`, `${verified.filter((p) => inMonth(new Date(p.verified_at).toISOString())).length} भुगतान`), '#sec-payments'),
    kpi('🛒', 'navy', T('Orders this month', 'इस महीने के ऑर्डर'), ordMonth.length, T(`${rupee(ordMonth.reduce((s, o) => s + Number(o.total), 0))} value`, `${rupee(ordMonth.reduce((s, o) => s + Number(o.total), 0))} का`), '#sec-orders'),
    kpi('🔨', 'amber', T('Orders in progress', 'चल रहे ऑर्डर'), open.length, T(`${ready} ready for delivery`, `${ready} डिलीवरी को तैयार`), '#sec-orders'),
    kpi('💳', pending.length ? 'coral' : 'teal', T('Payments to verify', 'जाँचने वाले भुगतान'), pending.length, pending.length ? rupee(pendAmt) : T('All clear', 'सब ठीक'), '#sec-payments'),
    kpi('📝', enq.count ? 'coral' : 'teal', T('New enquiries', 'नई पूछताछ'), enq.count || 0, enq.count ? T('Call them today', 'आज कॉल करें') : T('All answered', 'सबसे बात हो गई'), '#sec-enquiries'),
    kpi('🧾', bills.count ? 'coral' : 'teal', T('Bills to approve', 'पास करने वाले बिल'), bills.count || 0, T(`${unpaidOpen} open orders unpaid`, `${unpaidOpen} चालू ऑर्डर बिना पैसे`), '#sec-bills'),
    kpi('📒', 'teal', T('Cash today', 'आज का हिसाब'), rupee(tIn - tOut), T(`In ${rupee(tIn)} · Out ${rupee(tOut)}`, `आया ${rupee(tIn)} · गया ${rupee(tOut)}`), APP + '#cash', true),
    kpi('👷', workers && marked < workers ? 'amber' : 'teal', T('Attendance today', 'आज की हाज़िरी'), `${marked}/${workers}`, workers && marked < workers ? T(`${workers - marked} not marked`, `${workers - marked} बाक़ी`) : T('Done', 'पूरी'), APP + '#att', true),
  ].join('');

  // 14-day bars
  const days = [...Array(14)].map((_, i) => { const d = new Date(since); d.setDate(since.getDate() + i); return iso(d); });
  const byDay = Object.fromEntries(days.map((d) => [d, 0]));
  verified.forEach((p) => { const d = iso(new Date(p.verified_at)); if (d in byDay) byDay[d] += Number(p.amount); });
  const max = Math.max(1, ...Object.values(byDay)); const total14 = Object.values(byDay).reduce((a, b) => a + b, 0);
  $('#ov-14').textContent = rupee(total14);
  $('#ov-bars').innerHTML = days.map((d) => { const v = byDay[d]; const dt = new Date(d + 'T00:00'); return `<div class="bar${d === today ? ' today' : ''}" title="${dt.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}: ${rupee(v)}"><i style="height:${Math.max(v ? 4 : 1, Math.round((v / max) * 100))}%"></i><span>${dt.getDate()}</span></div>`; }).join('');

  const mWages = wageAll.filter((r) => inMonth(r.paid_on)).reduce((s, r) => s + Number(r.amount || 0), 0);
  const mNetWithWages = mIn - mOut - mWages;
  const capMetrics = computeCapitalMetrics(capitalState, {
    netProfit: mNetWithWages,
    totalIn: mIn,
    totalOut: mOut + mWages,
    orderValue: ordMonth.reduce((s, o) => s + Number(o.total || 0), 0),
    collected: recvMonth,
  });
  lastCapStats = { netProfit: mNetWithWages };

  const capHost = $('#ov-capital-card');
  if (capHost) {
    if (!capMgr) {
      capMgr = mountCapitalManager(capHost, sb, {
        isAdmin: true,
        actorEmail,
        initialCapital: capitalState,
        getStats: () => lastCapStats,
        onUpdated: (nextCap) => {
          broadcastRwCrossTab({ type: 'rw:capital', source: 'admin', current_capital: nextCap.current_capital });
          window.dispatchEvent(new CustomEvent('rfm:capital-changed', { detail: nextCap }));
          load();
        },
      });
    } else {
      capMgr.setCapital(capitalState);
    }
  }

  const gstSlot = $('#ov-gst-slot');
  if (gstSlot && gstState) {
    const lang = document.documentElement.dataset.lang || 'en';
    gstSlot.innerHTML = buildGstLiabilityBannerHtml(gstState, { lang }) +
      `<div style="padding:0 4px 6px"><a class="gst-strip-link" href="#sec-gst">🧾 ${T('Open GST, HSN & Returns Compliance Console →', 'GST, HSN व रिटर्न कंसोल खोलें →')}</a></div>`;
  }

  const acctSlot = $('#ov-acct-slot');
  if (acctSlot && acctState) {
    const lang = document.documentElement.dataset.lang || 'en';
    acctSlot.innerHTML = buildAccountingBannerHtml(acctState, { lang }) +
      `<div style="padding:0 4px 8px"><a class="gst-strip-link" href="#sec-accounting">📚 ${T('Open Sole Proprietorship Accounting, Migration & Reports →', 'एक्ल स्वामित्व लेखा, माइग्रेशन व रिपोर्ट खोलें →')}</a></div>`;
  }

  // Recharts Monthly Profit & Loss Chart
  const pnlMount = $('#ov-pnl-mount');
  if (pnlMount) {
    import('./pnl-chart.js?v=2')
      .then((mod) => {
        mod.renderMonthlyPnlChart(pnlMount, {
          cashbookRows: cbAll,
          wageRows: wageAll,
          orderRows: orders,
          capital: capitalState,
          error: cash.error?.message || '',
        });
      })
      .catch((err) => {
        pnlMount.innerHTML = `<div class="pnl-empty">${esc(err?.message || 'Could not load Recharts Monthly P&L chart')}</div>`;
      });
  }

  // attention
  const items = [];
  if (pending.length) items.push(['💳', 'coral', T(`${pending.length} UPI payments waiting — ${rupee(pendAmt)}`, `${pending.length} UPI भुगतान जाँच के लिए — ${rupee(pendAmt)}`), '#sec-payments']);
  if (enq.count) items.push(['📝', 'coral', T(`${enq.count} new enquiries — call quickly to win the sale`, `${enq.count} नई पूछताछ — जल्दी कॉल करें`), '#sec-enquiries']);
  if (bills.count) items.push(['🧾', 'amber', T(`${bills.count} bill requests to approve`, `${bills.count} बिल पास करने हैं`), '#sec-bills']);
  if (ready) items.push(['🚚', 'teal', T(`${ready} orders ready — plan delivery`, `${ready} ऑर्डर तैयार — डिलीवरी करें`), '#sec-orders']);
  if (rev.count) items.push(['⭐', 'amber', T(`${rev.count} reviews waiting to be published`, `${rev.count} राय वेबसाइट पर डालनी है`), '#sec-reviews']);
  if (workers && marked < workers) items.push(['👷', 'amber', T(`Attendance not marked for ${workers - marked} workers`, `${workers - marked} कारीगरों की हाज़िरी बाक़ी`), APP + '#att']);
  if (unpaidOpen) items.push(['⏳', 'navy', T(`${unpaidOpen} open orders not fully paid`, `${unpaidOpen} चालू ऑर्डर का पूरा पैसा बाक़ी`), '#sec-orders']);
  $('#ov-attn').innerHTML = items.length ? items.map(([ic, tone, txt, href]) => `<a class="attn-i ${tone}" href="${href}"${href.startsWith('#') ? '' : ' target="_blank" rel="noopener"'}><span>${ic}</span><span>${txt}</span><b>›</b></a>`).join('')
    : `<div class="empty-ok">🎉 ${T('Nothing pending. Great work!', 'कुछ बाक़ी नहीं। बढ़िया!')}</div>`;

  // pipeline
  $('#ov-open').textContent = open.length;
  const cnt = Object.fromEntries(STEPS.map((s) => [s[0], 0])); open.forEach((o) => cnt[o.status]++);
  const tot = Math.max(1, open.length);
  $('#ov-pipe').innerHTML = `<div class="stack">${STEPS.filter((s) => cnt[s[0]]).map((s) => `<i style="width:${(cnt[s[0]] / tot) * 100}%;background:${s[3]}" title="${s[1]}: ${cnt[s[0]]}"></i>`).join('') || '<i style="width:100%;background:#E6E2D9"></i>'}</div>
    <ul class="legend">${STEPS.map((s) => `<li><span class="dot" style="background:${s[3]}"></span>${T(s[1], s[2])}<b>${cnt[s[0]]}</b></li>`).join('')}</ul>`;

  // cash
  const net = mIn - mOut; const pct = mIn ? Math.min(100, Math.round((mOut / mIn) * 100)) : 0;
  const capLine = capMetrics.configured
    ? `<div class="cap-inline-note">🏦 ${T(`Base Capital ${rupee(capMetrics.baseCapital)} → Now ${rupee(capMetrics.closingCapital)} (${capMetrics.roiPct > 0 ? '+' : ''}${capMetrics.roiPct}% ROI)`, `आधार पूँजी ${rupee(capMetrics.baseCapital)} → अब ${rupee(capMetrics.closingCapital)} (${capMetrics.roiPct > 0 ? '+' : ''}${capMetrics.roiPct}% ROI)`)}</div>`
    : '';
  $('#ov-cash').innerHTML = `${capLine}<div class="cash-row"><div><span>${T('Money in', 'आया')}</span><strong class="pos">${rupee(mIn)}</strong></div><div><span>${T('Money out', 'गया')}</span><strong class="neg">${rupee(mOut)}</strong></div><div><span>${T('Balance', 'बचा')}</span><strong>${rupee(net)}</strong></div></div>
    <div class="meter"><i style="width:${pct}%"></i></div><p class="subtle small">${T(`Spent ${pct}% of money received this month`, `इस महीने आए पैसे का ${pct}% ख़र्च हुआ`)}</p>
    <a class="link" href="${APP}#month" target="_blank" rel="noopener">${T('Full monthly summary →', 'पूरा महीने का हिसाब →')}</a>`;

  // recent orders
  $('#ov-recent').innerHTML = orders.length ? `<table class="tbl"><thead><tr><th>${T('Order', 'ऑर्डर')}</th><th>${T('Customer', 'ग्राहक')}</th><th>${T('Status', 'स्टेटस')}</th><th>${T('Payment', 'भुगतान')}</th><th class="r">${T('Amount', 'रक़म')}</th></tr></thead><tbody>${orders.slice(0, 8).map((o) => { const s = STEP[o.status] || STEP.received; const p = PAY[o.payment_status] || PAY.pending; return `<tr><td><b>#${esc(o.order_number)}</b><small>${new Date(o.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}</small></td><td>${esc(o.customer_name)}<small>${esc(o.city || '')}</small></td><td><span class="st" style="--c:${s[3]}">${T(s[1], s[2])}</span></td><td><span class="pp ${p[2]}">${T(p[0], p[1])}</span></td><td class="r"><b>${rupee(o.total)}</b></td></tr>`; }).join('')}</tbody></table>`
    : `<div class="empty-ok">${T('No orders yet.', 'अभी कोई ऑर्डर नहीं।')}</div>`;
}

let started = false;
let lastLoadSkip = false;
window.addEventListener('rfm:capital-remote', () => { if (started && !$('#dashboard').hidden) load(); });
window.addEventListener('rfm:gst-remote', () => { if (started && !$('#dashboard').hidden) load(); });
window.addEventListener('rfm:gst-changed', () => { if (started && !$('#dashboard').hidden) load(); });
window.addEventListener('rfm:accounting-remote', () => { if (started && !$('#dashboard').hidden) load(); });
window.addEventListener('rfm:accounting-changed', () => { if (started && !$('#dashboard').hidden) load(); });
document.addEventListener('langchange', () => { if (capMgr) capMgr.rerender(); });
async function check() {
  const dash = $('#dashboard'); if (dash.hidden) return;
  const { data: { session } } = await sb.auth.getSession(); if (!session) return;
  if (!started) { started = true; skeleton(); }
  if (!lastLoadSkip) load();
}
new MutationObserver(check).observe($('#dashboard'), { attributes: true, attributeFilter: ['hidden'] });
check();
