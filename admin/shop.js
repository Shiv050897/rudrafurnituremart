// Rudra Furniture Mart — simple shop management (दुकान का हिसाब)
// Attendance, daily cash book, wages and a monthly summary for a small workshop.
// Data lives in Supabase tables shop_workers, shop_attendance, shop_worker_payments, shop_cashbook.
// Only signed-in admin/staff can read or write them (enforced by database policies).
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.119.0';

const supabase = createClient('https://txueuktoagvcidwdxjxe.supabase.co', 'sb_publishable_cgK84vg1sY7R1TOxGfsYjw_02uy6ulI');
const $ = (s) => document.querySelector(s);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const rupee = (n) => '₹' + Math.round(Number(n) || 0).toLocaleString('en-IN');
const pad = (n) => String(n).padStart(2, '0');
const todayISO = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const monthISO = () => todayISO().slice(0, 7);
const monthStart = (m) => `${m}-01`;
const monthEnd = (m) => { const [y, mo] = m.split('-').map(Number); return `${m}-${pad(new Date(y, mo, 0).getDate())}`; };
const hiDate = (iso) => { const [y, m, d] = iso.split('-').map(Number); return `${d} ${['जन','फ़र','मार्च','अप्रैल','मई','जून','जुलाई','अग','सित','अक्टू','नव','दिस'][m - 1]}`; };
const MODE = { cash: 'नकद', upi: 'UPI', bank: 'बैंक' };
const KIND = { wage: 'मज़दूरी', advance: 'एडवांस', bonus: 'बोनस' };
const MODE_ICON = { cash: '💵', upi: '📱', bank: '🏦' };
// Each category: [icon, Hindi (saved), English helper]
const CATS = {
  in: [['🛋️', 'बिक्री (सामान बिका)', 'Sale'], ['⏩', 'ग्राहक एडवांस', 'Customer advance'], ['💵', 'बाक़ी पैसा मिला', 'Balance received'], ['🔧', 'मरम्मत का काम', 'Repair work'], ['➕', 'अन्य आमदनी', 'Other income']],
  out: [['🪵', 'लकड़ी / प्लाई', 'Wood / ply'], ['🔩', 'हार्डवेयर / कील-पेंच', 'Hardware'], ['🎨', 'पॉलिश / पेंट', 'Polish / paint'], ['🧵', 'फोम / कपड़ा', 'Foam / cloth'], ['🚚', 'ढुलाई / डीज़ल', 'Transport'], ['💡', 'बिजली', 'Electricity'], ['🏠', 'किराया', 'Rent'], ['🛠️', 'औज़ार / मशीन मरम्मत', 'Tools / repair'], ['☕', 'चाय-नाश्ता', 'Tea / snacks'], ['👪', 'घर ख़र्च (मालिक)', 'Owner home use'], ['➖', 'अन्य ख़र्च', 'Other expense']],
};
const QUICK = [100, 500, 1000, 2000, 5000, 10000];
let cashMode = 'cash';

let workers = [];
let attDir = 'in';
let payKind = 'wage';

function toast(text) { const t = $('#toast'); t.textContent = text; t.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('show'), 1800); }
function msg(sel, text, ok) { const n = $(sel); n.textContent = text; n.className = 'msg ' + (ok ? 'ok' : 'bad'); }
function friendly(error) {
  const m = String(error?.message || error || '');
  if (/row-level security|permission|Not authorized/i.test(m)) return 'अनुमति नहीं है। मालिक या मैनेजर के खाते से लॉग इन करें।';
  if (/phone/i.test(m)) return 'मोबाइल नंबर 10 अंकों का होना चाहिए।';
  if (/foreign key|violates.*restrict/i.test(m)) return 'इस कारीगर के भुगतान दर्ज हैं, इसलिए हटा नहीं सकते। “अभी काम कर रहा है” का निशान हटा दें।';
  return 'सेव नहीं हुआ। इंटरनेट देखें और दोबारा कोशिश करें।';
}

// ---------- login ----------
async function start() {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) return lock('यह पेज सिर्फ़ मालिक और मैनेजर के लिए है। पहले एडमिन पैनल में लॉग इन करें।');
  const { data: role } = await supabase.from('admin_users').select('role').eq('user_id', session.user.id).maybeSingle();
  if (!role || !['admin', 'staff'].includes(role.role)) return lock('इस खाते को अनुमति नहीं है।');
  $('#app').hidden = false; $('#logout').hidden = false;
  setupForms();
  await loadWorkers();
  showTab('att');
}
function lock(text) { $('#locked-msg').textContent = text; $('#locked').hidden = false; $('#app').hidden = true; }
$('#logout').addEventListener('click', async () => { await supabase.auth.signOut(); location.href = './'; });
supabase.auth.onAuthStateChange((_e, session) => { if (!session) lock('आप लॉग आउट हो गए हैं।'); });

// ---------- tabs ----------
const loaders = { att: loadAttendance, cash: loadCash, wage: loadWages, month: loadMonth, workers: renderWorkers };
function showTab(name) {
  document.querySelectorAll('.tabs button').forEach((b) => b.classList.toggle('is-on', b.dataset.tab === name));
  document.querySelectorAll('.panel').forEach((p) => { p.hidden = p.id !== 'tab-' + name; });
  loaders[name]?.();
  window.scrollTo({ top: 0 });
}
document.querySelectorAll('.tabs button').forEach((b) => b.addEventListener('click', () => showTab(b.dataset.tab)));

// ---------- workers ----------
async function loadWorkers() {
  const { data, error } = await supabase.from('shop_workers').select('*').order('is_active', { ascending: false }).order('name');
  if (error) { toast(friendly(error)); return; }
  workers = data || [];
}
function renderWorkers() {
  const box = $('#worker-list');
  if (!workers.length) { box.innerHTML = '<div class="empty">अभी कोई कारीगर नहीं जुड़ा। ऊपर फ़ॉर्म से जोड़ें।<br><small>No workers yet. Add one above.</small></div>'; return; }
  box.innerHTML = workers.map((w) => `<div class="item"><div class="item-top"><div><div class="item-name">${esc(w.name)}${w.is_active ? '' : ' <span class="chip">काम छोड़ दिया</span>'}</div><div class="item-sub">${esc(w.work_type)} · ${rupee(w.daily_wage)} रोज़${w.phone ? ' · ' + esc(w.phone) : ''}</div></div><button type="button" class="btn btn-soft btn-small" data-edit="${w.id}">✏️ बदलें <small>Edit</small></button></div></div>`).join('');
  box.querySelectorAll('[data-edit]').forEach((b) => b.addEventListener('click', () => editWorker(b.dataset.edit)));
}
function editWorker(id) {
  const w = workers.find((x) => x.id === id); if (!w) return;
  const f = $('#worker-form');
  f.id.value = w.id; f.name.value = w.name; f.work_type.value = w.work_type; f.daily_wage.value = w.daily_wage; f.phone.value = w.phone || ''; f.is_active.checked = w.is_active;
  $('#worker-save').textContent = 'बदलाव सेव करें'; $('#worker-cancel').hidden = false; f.scrollIntoView({ behavior: 'smooth' });
}
function resetWorkerForm() { const f = $('#worker-form'); f.reset(); f.id.value = ''; f.is_active.checked = true; $('#worker-save').textContent = 'कारीगर जोड़ें'; $('#worker-cancel').hidden = true; }

// ---------- attendance ----------
async function loadAttendance() {
  const day = $('#att-date').value;
  const active = workers.filter((w) => w.is_active);
  const box = $('#att-list');
  if (!active.length) { box.innerHTML = '<div class="empty">👥 पहले “कारीगर” बटन दबाकर अपने कारीगर जोड़ें।<br><small>First add workers in the Workers tab.</small></div>'; $('#att-summary').innerHTML = ''; return; }
  const { data, error } = await supabase.from('shop_attendance').select('worker_id,status,overtime_hours').eq('work_date', day);
  if (error) { toast(friendly(error)); return; }
  const map = Object.fromEntries((data || []).map((a) => [a.worker_id, a]));
  box.innerHTML = active.map((w) => {
    const a = map[w.id] || {};
    const b = (s, label) => `<button type="button" data-w="${w.id}" data-s="${s}" class="${a.status === s ? 'is-on' : ''}">${label}</button>`;
    return `<div class="item"><div class="item-top"><div><div class="item-name">${esc(w.name)}</div><div class="item-sub">${esc(w.work_type)} · ${rupee(w.daily_wage)} रोज़</div></div></div>
      <div class="att-btns">${b('present', '<span class="ic">✅</span>हाज़िर<small>Present</small>')}${b('half', '<span class="ic">🌗</span>आधा दिन<small>Half day</small>')}${b('absent', '<span class="ic">❌</span>नहीं आया<small>Absent</small>')}${b('paid_leave', '<span class="ic">🏖️</span>छुट्टी<small>Paid leave</small>')}</div>
      <label class="ot">⏱ ओवरटाइम घंटे <small>Overtime hours</small> <input type="number" min="0" max="12" step="0.5" inputmode="decimal" data-ot="${w.id}" value="${a.overtime_hours ? Number(a.overtime_hours) : ''}" placeholder="0"></label></div>`;
  }).join('');
  box.querySelectorAll('.att-btns button').forEach((btn) => btn.addEventListener('click', () => markAttendance(btn.dataset.w, btn.dataset.s)));
  box.querySelectorAll('[data-ot]').forEach((inp) => inp.addEventListener('change', () => saveOvertime(inp.dataset.ot, inp.value)));
  summariseAttendance(map, active.length);
}
function summariseAttendance(map, total) {
  const c = { present: 0, half: 0, absent: 0, paid_leave: 0 };
  Object.values(map).forEach((a) => { if (c[a.status] != null) c[a.status]++; });
  const left = total - Object.keys(map).filter((id) => workers.some((w) => w.id === id && w.is_active)).length;
  $('#att-summary').innerHTML = `<span class="chip in">✅ ${c.present}</span><span class="chip half">🌗 ${c.half}</span><span class="chip out">❌ ${c.absent}</span><span class="chip leave">🏖️ ${c.paid_leave}</span>${left > 0 ? `<span class="chip">⏳ बाक़ी / Left ${left}</span>` : '<span class="chip in">सबकी हाज़िरी लग गई / All done</span>'}`;
}
async function markAttendance(workerId, status) {
  const day = $('#att-date').value;
  const ot = document.querySelector(`[data-ot="${workerId}"]`)?.value;
  const { error } = await supabase.from('shop_attendance').upsert({ worker_id: workerId, work_date: day, status, overtime_hours: status === 'present' || status === 'half' ? Number(ot) || 0 : 0 }, { onConflict: 'worker_id,work_date' });
  if (error) { toast(friendly(error)); return; }
  toast('सेव हो गया ✓');
  loadAttendance();
}
async function saveOvertime(workerId, value) {
  const day = $('#att-date').value;
  const { data } = await supabase.from('shop_attendance').select('status').eq('worker_id', workerId).eq('work_date', day).maybeSingle();
  if (!data) { toast('पहले हाज़िरी लगाएँ, फिर ओवरटाइम'); return; }
  const { error } = await supabase.from('shop_attendance').update({ overtime_hours: Math.min(12, Math.max(0, Number(value) || 0)) }).eq('worker_id', workerId).eq('work_date', day);
  if (error) { toast(friendly(error)); return; }
  toast('ओवरटाइम सेव ✓');
}
$('#att-all-present').addEventListener('click', async () => {
  const day = $('#att-date').value;
  const { data } = await supabase.from('shop_attendance').select('worker_id').eq('work_date', day);
  const done = new Set((data || []).map((a) => a.worker_id));
  const rows = workers.filter((w) => w.is_active && !done.has(w.id)).map((w) => ({ worker_id: w.id, work_date: day, status: 'present' }));
  if (!rows.length) { toast('सबकी हाज़िरी पहले से लगी है'); return; }
  const { error } = await supabase.from('shop_attendance').insert(rows);
  if (error) { toast(friendly(error)); return; }
  toast(`${rows.length} लोगों को हाज़िर लगाया ✓`);
  loadAttendance();
});

// ---------- cash book ----------
function fillCategories() {
  const f = $('#cash-form'); f.category.value = '';
  $('#cat-tiles').innerHTML = CATS[attDir].map(([icon, hi, en]) => `<button type="button" class="tile" data-cat="${esc(hi)}"><span class="ic">${icon}</span>${esc(hi)}<small>${esc(en)}</small></button>`).join('');
  $('#cat-tiles').querySelectorAll('.tile').forEach((t) => t.addEventListener('click', () => {
    f.category.value = t.dataset.cat;
    $('#cat-tiles').querySelectorAll('.tile').forEach((x) => x.classList.toggle('is-on', x === t));
    f.amount.focus();
  }));
}
async function loadCash() {
  const m = $('#cash-month').value;
  const { data, error } = await supabase.from('shop_cashbook').select('*').gte('entry_date', monthStart(m)).lte('entry_date', monthEnd(m)).order('entry_date', { ascending: false }).order('created_at', { ascending: false });
  if (error) { toast(friendly(error)); return; }
  const rows = data || [];
  const tin = rows.filter((r) => r.direction === 'in').reduce((s, r) => s + Number(r.amount), 0);
  const tout = rows.filter((r) => r.direction === 'out').reduce((s, r) => s + Number(r.amount), 0);
  $('#cash-totals').innerHTML = `<div class="tot in"><span>⬇️ आया · In</span><b>${rupee(tin)}</b></div><div class="tot out"><span>⬆️ गया · Out</span><b>${rupee(tout)}</b></div><div class="tot"><span>बचा · Left</span><b>${rupee(tin - tout)}</b></div>`;
  const box = $('#cash-list');
  if (!rows.length) { box.innerHTML = '<div class="empty">इस महीने अभी कोई हिसाब नहीं लिखा।<br><small>No entries this month.</small></div>'; return; }
  box.innerHTML = rows.map((r) => `<div class="item"><div class="item-top"><div><div class="item-name">${esc(r.category)}</div><div class="item-sub">${hiDate(r.entry_date)} · ${MODE_ICON[r.mode] || ''} ${MODE[r.mode] || r.mode}${r.party ? ' · ' + esc(r.party) : ''}${r.note ? ' · ' + esc(r.note) : ''}</div></div><div style="text-align:right"><div class="${r.direction === 'in' ? 'amt-in' : 'amt-out'}">${r.direction === 'in' ? '+' : '−'}${rupee(r.amount)}</div>${r.worker_payment_id ? '<span class="item-sub">मज़दूरी से</span>' : `<button type="button" class="del" data-del="${r.id}">🗑 हटाएँ</button>`}</div></div></div>`).join('');
  box.querySelectorAll('[data-del]').forEach((b) => b.addEventListener('click', async () => {
    if (!confirm('यह एंट्री हटा दें?')) return;
    const { error: e } = await supabase.from('shop_cashbook').delete().eq('id', b.dataset.del);
    if (e) { toast(friendly(e)); return; }
    toast('हटा दिया'); loadCash();
  }));
}

// ---------- wages ----------
async function loadWages() {
  const m = $('#wage-month').value;
  const [{ data, error }, pays] = await Promise.all([
    supabase.rpc('shop_wage_summary', { p_month: monthStart(m) }),
    supabase.from('shop_worker_payments').select('id,worker_id,paid_on,amount,kind,mode,note').gte('paid_on', monthStart(m)).lte('paid_on', monthEnd(m)).order('paid_on', { ascending: false }),
  ]);
  if (error) { toast(friendly(error)); return; }
  const list = data || [];
  const box = $('#wage-list');
  if (!list.length) box.innerHTML = '<div class="empty">इस महीने का कोई हिसाब नहीं। पहले हाज़िरी लगाएँ।<br><small>Mark attendance first.</small></div>';
  else box.innerHTML = list.map((w) => {
    const due = Number(w.due); const cls = due > 0 ? 'pos' : due === 0 ? 'zero' : 'neg';
    const dueText = due > 0 ? `देना बाक़ी ${rupee(due)}<small>To pay</small>` : due === 0 ? 'हिसाब पूरा ✓<small>Settled</small>' : `ज़्यादा दिया ${rupee(-due)}<small>Overpaid</small>`;
    return `<div class="item"><div class="item-top"><div><div class="item-name">${esc(w.name)}</div><div class="item-sub">${esc(w.work_type)} · ${rupee(w.daily_wage)} रोज़</div></div><div class="due ${cls}">${dueText}</div></div>
      <div class="wage-grid"><div>✅ पूरे दिन<small>Full days</small><b>${w.full_days}</b></div><div>🌗 आधे दिन<small>Half days</small><b>${w.half_days}</b></div><div>🏖️ छुट्टी · ⏱ OT<small>Leave · overtime</small><b>${w.leave_days} · ${Number(w.ot_hours)}घं</b></div><div>💰 कमाई<small>Earned</small><b>${rupee(w.earned)}</b></div><div>⏩ एडवांस<small>Advance</small><b>${rupee(w.advance)}</b></div><div>💵 मज़दूरी दी<small>Paid</small><b>${rupee(w.wage_paid)}</b></div></div>
      <div class="row-btns" style="margin-top:10px"><button type="button" class="btn btn-main btn-small" data-pay="${w.id}" data-name="${esc(w.name)}" data-due="${Math.max(0, due)}">💵 पैसे दें <small>Pay</small></button></div></div>`;
  }).join('');
  box.querySelectorAll('[data-pay]').forEach((b) => b.addEventListener('click', () => openPay(b.dataset.pay, b.dataset.name, b.dataset.due)));
  const payBox = $('#pay-list');
  const prow = pays.data || [];
  if (!prow.length) { payBox.innerHTML = '<div class="empty">इस महीने अभी कोई भुगतान नहीं।<br><small>No payments this month.</small></div>'; return; }
  const name = (id) => workers.find((w) => w.id === id)?.name || '';
  payBox.innerHTML = prow.map((p) => `<div class="item"><div class="item-top"><div><div class="item-name">${esc(name(p.worker_id))} · ${KIND[p.kind]}</div><div class="item-sub">${hiDate(p.paid_on)} · ${MODE[p.mode]}${p.note ? ' · ' + esc(p.note) : ''}</div></div><div style="text-align:right"><div class="amt-out">${rupee(p.amount)}</div><button type="button" class="del" data-delpay="${p.id}">🗑 हटाएँ</button></div></div></div>`).join('');
  payBox.querySelectorAll('[data-delpay]').forEach((b) => b.addEventListener('click', async () => {
    if (!confirm('यह भुगतान हटा दें? “रोज़ का हिसाब” से भी हट जाएगा।')) return;
    const { error: e } = await supabase.from('shop_worker_payments').delete().eq('id', b.dataset.delpay);
    if (e) { toast(friendly(e)); return; }
    toast('हटा दिया'); loadWages();
  }));
}
function openPay(workerId, name, due) {
  const f = $('#pay-form'); f.reset(); f.worker_id.value = workerId; f.paid_on.value = todayISO();
  if (Number(due) > 0) f.amount.value = due;
  setPayKind('wage'); $('#pay-title').textContent = `${name} को पैसे दें`; $('#pay-msg').textContent = '';
  $('#pay-sheet').hidden = false; f.amount.focus();
}
function setPayKind(k) { payKind = k; document.querySelectorAll('#pay-form [data-kind]').forEach((b) => b.classList.toggle('is-on', b.dataset.kind === k)); }

// ---------- month summary ----------
async function loadMonth() {
  const m = $('#sum-month').value;
  const [{ data, error }, wages] = await Promise.all([
    supabase.rpc('shop_month_summary', { p_month: monthStart(m) }),
    supabase.rpc('shop_wage_summary', { p_month: monthStart(m) }),
  ]);
  if (error) { $('#sum-box').innerHTML = `<div class="empty">${esc(friendly(error))}</div>`; return; }
  const s = data; const w = wages.data || [];
  const earned = w.reduce((a, x) => a + Number(x.earned), 0), due = w.reduce((a, x) => a + Math.max(0, Number(x.due)), 0);
  const cat = (dir) => (s.by_category || []).filter((c) => c.direction === dir).map((c) => `<tr><td>${esc(c.category)}</td><td>${rupee(c.total)}</td></tr>`).join('') || '<tr><td>—</td><td></td></tr>';
  $('#sum-box').innerHTML = `
    <div class="sum-big">
      <div class="tot in"><span>⬇️ कुल पैसा आया · Money in</span><b>${rupee(s.money_in)}</b></div>
      <div class="tot out"><span>⬆️ कुल पैसा गया · Money out</span><b>${rupee(s.money_out)}</b></div>
      <div class="tot"><span>💰 बचत · Saving</span><b>${rupee(s.money_in - s.money_out)}</b></div>
      <div class="tot"><span>💵 नकद में बदलाव · Cash change</span><b>${rupee(s.cash_change)}</b></div>
    </div>
    <h2>⬇️ कहाँ से आया <small class="en">Money in by type</small></h2><table class="cat">${cat('in')}</table>
    <h2>⬆️ कहाँ गया <small class="en">Money out by type</small></h2><table class="cat">${cat('out')}</table>
    <h2>👷 कारीगर <small class="en">Workers</small></h2>
    <div class="sum-big"><div class="tot"><span>कुल हाज़िरी (दिन) · Work days</span><b>${Number(s.attendance_days)}</b></div><div class="tot"><span>बनी मज़दूरी · Wages earned</span><b>${rupee(earned)}</b></div><div class="tot out"><span>मज़दूरी बाक़ी · Wages due</span><b>${rupee(due)}</b></div></div>
    <h2>🛒 ऑर्डर <small class="en">Orders</small></h2>
    <div class="sum-big"><div class="tot"><span>इस महीने ऑर्डर · Orders</span><b>${s.orders_count}</b></div><div class="tot"><span>ऑर्डर की रक़म · Order value</span><b>${rupee(s.orders_value)}</b></div><div class="tot out"><span>ग्राहकों से लेना बाक़ी · To collect</span><b>${rupee(s.unpaid_orders_value)}</b></div></div>
    <p class="hint">“बचत” सिर्फ़ यहाँ लिखे हिसाब से बनती है। <span class="en">Saving counts only entries written here.</span></p>`;
}

// ---------- forms ----------
function setupForms() {
  $('#att-date').value = todayISO();
  $('#att-date').max = todayISO();
  $('#cash-month').value = $('#wage-month').value = $('#sum-month').value = monthISO();
  $('#att-date').addEventListener('change', loadAttendance);
  $('#cash-month').addEventListener('change', loadCash);
  $('#wage-month').addEventListener('change', loadWages);
  $('#sum-month').addEventListener('change', loadMonth);

  const cf = $('#cash-form'); cf.entry_date.value = todayISO(); fillCategories();
  $('#cash-quick').innerHTML = QUICK.map((q) => `<button type="button" data-q="${q}">+${q.toLocaleString('en-IN')}</button>`).join('') + '<button type="button" data-q="0" class="clear">✖ साफ़</button>';
  $('#cash-quick').querySelectorAll('[data-q]').forEach((b) => b.addEventListener('click', () => { const q = Number(b.dataset.q); cf.amount.value = q ? (Number(cf.amount.value) || 0) + q : ''; }));
  $('#cash-mode').querySelectorAll('[data-mode]').forEach((b) => b.addEventListener('click', () => { cashMode = b.dataset.mode; $('#cash-mode').querySelectorAll('[data-mode]').forEach((x) => x.classList.toggle('is-on', x === b)); }));
  cf.querySelectorAll('[data-dir]').forEach((b) => b.addEventListener('click', () => { attDir = b.dataset.dir; cf.querySelectorAll('[data-dir]').forEach((x) => x.classList.toggle('is-on', x === b)); fillCategories(); }));
  cf.addEventListener('submit', async (e) => {
    e.preventDefault();
    const amount = Number(cf.amount.value);
    if (!cf.category.value) { msg('#cash-msg', '👆 पहले बताएँ किस काम का पैसा है। / Choose what it was for.'); $('#cat-tiles').scrollIntoView({ behavior: 'smooth', block: 'center' }); return; }
    if (!(amount > 0)) { msg('#cash-msg', 'सही रक़म लिखें। / Enter the amount.'); cf.amount.focus(); return; }
    const btn = cf.querySelector('[type=submit]'); btn.disabled = true;
    const { error } = await supabase.from('shop_cashbook').insert({ direction: attDir, category: cf.category.value, amount, mode: cashMode, entry_date: cf.entry_date.value || todayISO(), party: cf.party.value.trim() || null, note: cf.note.value.trim() || null });
    btn.disabled = false;
    if (error) { msg('#cash-msg', friendly(error)); return; }
    msg('#cash-msg', `सेव हो गया ✓ ${attDir === 'in' ? 'आया' : 'गया'} ${rupee(amount)}`, true);
    cf.amount.value = ''; cf.party.value = ''; cf.note.value = ''; fillCategories();
    $('#cash-month').value = cf.entry_date.value.slice(0, 7); loadCash();
  });

  const wf = $('#worker-form');
  $('#worker-cancel').addEventListener('click', resetWorkerForm);
  wf.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!wf.name.value.trim()) { msg('#worker-msg', 'नाम लिखें। / Enter the name.'); wf.name.focus(); return; }
    if (wf.daily_wage.value === '' || Number(wf.daily_wage.value) < 0) { msg('#worker-msg', 'रोज़ की मज़दूरी लिखें। / Enter the daily wage.'); wf.daily_wage.focus(); return; }
    const phone = wf.phone.value.replace(/\D/g, '').slice(-10);
    if (phone && !/^[6-9]\d{9}$/.test(phone)) { msg('#worker-msg', 'मोबाइल नंबर 10 अंकों का होना चाहिए।'); return; }
    const row = { name: wf.name.value.trim(), work_type: wf.work_type.value, daily_wage: Number(wf.daily_wage.value) || 0, phone: phone || null, is_active: wf.is_active.checked };
    const id = wf.id.value;
    const { error } = id ? await supabase.from('shop_workers').update(row).eq('id', id) : await supabase.from('shop_workers').insert(row);
    if (error) { msg('#worker-msg', friendly(error)); return; }
    msg('#worker-msg', id ? 'बदलाव सेव हो गया ✓' : `${row.name} जुड़ गए ✓`, true);
    resetWorkerForm(); await loadWorkers(); renderWorkers();
  });

  const pf = $('#pay-form');
  pf.querySelectorAll('[data-kind]').forEach((b) => b.addEventListener('click', () => setPayKind(b.dataset.kind)));
  $('#pay-cancel').addEventListener('click', () => { $('#pay-sheet').hidden = true; });
  pf.addEventListener('submit', async (e) => {
    e.preventDefault();
    const amount = Number(pf.amount.value);
    if (!(amount > 0)) { msg('#pay-msg', 'सही रक़म लिखें। / Enter the amount.'); pf.amount.focus(); return; }
    const { error } = await supabase.from('shop_worker_payments').insert({ worker_id: pf.worker_id.value, amount, kind: payKind, mode: pf.mode.value, paid_on: pf.paid_on.value || todayISO(), note: pf.note.value.trim() || null });
    if (error) { msg('#pay-msg', friendly(error)); return; }
    $('#pay-sheet').hidden = true; toast(`${KIND[payKind]} ${rupee(amount)} सेव ✓`); loadWages();
  });
}

start();
