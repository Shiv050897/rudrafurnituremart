// "Coupons" page: create coupon codes, switch them on/off, see every bill each one was used on.
// "Referrals" page: every referral code (customers, MD, carpenters), their referrals, rewards,
// and "Pay cash" for the admin (adds a money-out line in the cash book).
import { sb } from './sb.js?v=1';
const T = (en, hi) => `<span class="L-en">${en}</span><span class="L-hi">${hi}</span>`;
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const rupee = (n) => '₹' + Math.round(Number(n) || 0).toLocaleString('en-IN');
const dshort = (iso) => iso ? new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
const bad = (error, data) => (error ? error.message : data?.message) || 'Could not save';

// ---------------- Coupons ----------------
const cs = document.getElementById('sec-coupons');
let coupons = [], cFilter = 'all';
function couponShell() {
  cs.innerHTML = `<div class="panel-head"><div><div class="kicker">${T('OFFERS · COUPONS', 'ऑफ़र · कूपन')}</div><h2>🎟️ ${T('Coupons', 'कूपन')}</h2></div>
      <button type="button" class="secondary-btn" id="cp-refresh">🔄 ${T('Refresh', 'ताज़ा करें')}</button></div>
    <p class="subtle">${T('Make a code, then type it in the coupon box of the bill form in Rudra Management (website checkout codes are listed here too). Switch a code off any time — bills already made keep their discount.', 'कोड बनाएँ, फिर Rudra Management के बिल फ़ॉर्म में कूपन वाले खाने में लिखें। कोड कभी भी बंद कर सकते हैं — पहले बने बिल की छूट नहीं बदलती।')}</p>
    <form class="cu-add cp-form" id="cp-form" novalidate>
      <input name="code" maxlength="30" placeholder="Code, e.g. DIWALI10 / कोड" autocapitalize="characters" required>
      <select name="discount_type"><option value="fixed">₹ ${T('off (fixed)', 'की छूट')}</option><option value="percent">% ${T('off', 'छूट')}</option></select>
      <input name="value" type="number" min="1" step="1" inputmode="numeric" placeholder="Discount ₹ or % / छूट" required>
      <input name="min_order" type="number" min="0" step="1" inputmode="numeric" placeholder="Minimum bill ₹ (optional) / कम से कम बिल">
      <input name="max_discount" type="number" min="1" step="1" inputmode="numeric" placeholder="Max discount ₹ for % (optional) / ज़्यादा से ज़्यादा">
      <input name="max_uses" type="number" min="1" step="1" inputmode="numeric" placeholder="How many times (blank = no limit) / कितनी बार">
      <label class="cp-date">${T('Last day (optional)', 'आख़िरी दिन (ज़रूरी नहीं)')}<input name="expires_on" type="date"></label>
      <input name="description" maxlength="200" placeholder="Note, e.g. Diwali offer / नोट" class="cp-wide">
      <button type="submit" class="primary-btn">➕ ${T('Create coupon', 'कूपन बनाएँ')}</button><p class="message" id="cp-msg"></p>
    </form>
    <div class="cu-chips" id="cp-chips">${[['all', 'All', 'सभी'], ['on', 'On', 'चालू'], ['off', 'Off', 'बंद'], ['used', 'Used', 'इस्तेमाल हुए']].map(([k, en, hi]) => `<button type="button" data-f="${k}" class="${k === cFilter ? 'on' : ''}">${T(en, hi)}</button>`).join('')}</div>
    <div id="cp-list" class="cu-list"></div>`;
  cs.querySelector('#cp-refresh').addEventListener('click', loadCoupons);
  cs.querySelectorAll('#cp-chips [data-f]').forEach((b) => b.addEventListener('click', () => { cFilter = b.dataset.f; cs.querySelectorAll('#cp-chips [data-f]').forEach((x) => x.classList.toggle('on', x === b)); renderCoupons(); }));
  cs.querySelector('#cp-form').addEventListener('submit', async (e) => {
    e.preventDefault(); const f = e.target; const m = cs.querySelector('#cp-msg');
    const p = Object.fromEntries(new FormData(f).entries());
    const { data, error } = await sb.rpc('coupon_admin_save', { p });
    if (error || !data?.ok) { m.textContent = '⚠️ ' + bad(error, data); return; }
    m.textContent = `✅ ${data.code}`; f.reset(); loadCoupons();
  });
}
function offText(c) {
  return c.discount_type === 'percent' ? `${Number(c.value)}%${c.max_discount ? ` (max ${rupee(c.max_discount)})` : ''}` : rupee(c.value);
}
function renderCoupons() {
  const list = cs.querySelector('#cp-list');
  const now = Date.now();
  const rows = coupons.filter((c) => cFilter === 'all' || (cFilter === 'on' && c.is_active) || (cFilter === 'off' && !c.is_active) || (cFilter === 'used' && c.uses.length));
  list.innerHTML = rows.length ? rows.map((c) => {
    const expired = c.expires_at && new Date(c.expires_at).getTime() < now; const full = c.max_uses && c.used_count >= c.max_uses;
    return `<article class="cu-card ${c.is_active && !expired && !full ? '' : 'off'}">
      <div class="cu-top"><div><b class="cp-code" data-noi18n>${esc(c.code)}</b> <span class="cu-tag">${offText(c)} ${T('off', 'छूट')}</span>
          ${c.is_active ? (expired ? ` <span class="cu-off">${T('Expired', 'समय ख़त्म')}</span>` : full ? ` <span class="cu-off">${T('Used up', 'पूरा इस्तेमाल')}</span>` : '') : ` <span class="cu-off">${T('Off', 'बंद')}</span>`}
          <div class="cu-sub">${[c.min_order > 0 && T(`Min bill ${rupee(c.min_order)}`, `कम से कम ${rupee(c.min_order)}`), T(`Used ${c.used_count}${c.max_uses ? ' / ' + c.max_uses : ''}`, `${c.used_count}${c.max_uses ? ' / ' + c.max_uses : ''} बार`), c.expires_at && T(`Till ${dshort(c.expires_at)}`, `${dshort(c.expires_at)} तक`)].filter(Boolean).join(' · ')}</div>
          ${c.description ? `<p class="cu-note" data-noi18n>📝 ${esc(c.description)}</p>` : ''}</div>
        <div class="cu-money"><b>${rupee(c.total_discount)}</b><small>${T('given', 'छूट दी')}</small></div></div>
      <div class="cu-actions"><button type="button" class="secondary-btn" data-toggle="${c.id}" data-on="${c.is_active ? 0 : 1}">${c.is_active ? '⏸ ' + T('Turn off', 'बंद करें') : '▶️ ' + T('Turn on', 'चालू करें')}</button>
        ${c.uses.length ? `<button type="button" class="secondary-btn" data-uses="${c.id}">🧾 ${T(`Where used (${c.uses.length})`, `कहाँ इस्तेमाल हुआ (${c.uses.length})`)}</button>` : ''}</div>
      <div class="table-wrap" data-uselist="${c.id}" hidden><table class="tbl"><thead><tr><th>${T('Date', 'तारीख़')}</th><th>${T('Order', 'ऑर्डर')}</th><th>${T('Customer', 'ग्राहक')}</th><th>${T('Discount', 'छूट')}</th><th>${T('Bill total', 'बिल')}</th><th>${T('Payment', 'भुगतान')}</th><th>${T('Where', 'कहाँ')}</th></tr></thead>
        <tbody data-noi18n>${c.uses.map((u) => `<tr class="${u.cancelled ? 'cp-cancel' : ''}"><td>${dshort(u.used_at)}</td><td>${esc(u.order_number)}</td><td>${esc(u.customer)}<br><small>${esc(u.phone)}</small></td><td>−${rupee(u.discount)}</td><td>${rupee(u.total)}</td><td>${esc(u.payment_status)}${u.cancelled ? ' · ❌' : ''}</td><td>${u.source === 'website' ? '🌐' : '🏪'}${u.by ? ' ' + esc(u.by) : ''}</td></tr>`).join('')}</tbody></table></div>
    </article>`;
  }).join('') : `<p class="subtle">${T('No coupons yet. Create one above.', 'अभी कोई कूपन नहीं। ऊपर से बनाएँ।')}</p>`;
  list.querySelectorAll('[data-toggle]').forEach((b) => b.addEventListener('click', async () => {
    const { data, error } = await sb.rpc('coupon_admin_toggle', { p_id: b.dataset.toggle, p_active: b.dataset.on === '1' });
    if (error || !data?.ok) { alert(bad(error, data)); return; } loadCoupons();
  }));
  list.querySelectorAll('[data-uses]').forEach((b) => b.addEventListener('click', () => { const t = list.querySelector(`[data-uselist="${b.dataset.uses}"]`); t.hidden = !t.hidden; }));
}
async function loadCoupons() {
  const { data, error } = await sb.rpc('coupon_admin_list');
  if (error) { cs.querySelector('#cp-list').innerHTML = `<p class="message">⚠️ ${esc(error.message)}</p>`; return; }
  coupons = data || []; renderCoupons();
}

// ---------------- Referrals ----------------
const rs = document.getElementById('sec-referrals');
let refs = [], rFilter = 'all', isOwner = false;
const OWNER = { customer: ['🙋', 'Customer', 'ग्राहक'], md: ['👔', 'MD', 'MD'], carpenter: ['🔨', 'Carpenter', 'कारीगर'], admin: ['👑', 'Admin', 'एडमिन'] };
const KIND = { earned: ['✅', 'Earned', 'इनाम मिला'], used_on_bill: ['🧾', 'Used on bill', 'बिल में लगा'], paid_cash: ['💵', 'Paid out', 'नकद दिया'], reversed: ['↩️', 'Reversed', 'वापस'], refund: ['↩️', 'Returned from bill', 'बिल से लौटा'] };
function refShell() {
  rs.innerHTML = `<div class="panel-head"><div><div class="kicker">${T('OFFERS · REFERRALS', 'ऑफ़र · रेफ़रल')}</div><h2>🤝 ${T('Referrals', 'रेफ़रल')}</h2></div>
      <button type="button" class="secondary-btn" id="rf-refresh">🔄 ${T('Refresh', 'ताज़ा करें')}</button></div>
    <p class="subtle">${T('A new customer gets ₹500 off a bill of ₹5,000 or more. When that order is fully paid, the code owner earns ₹500 (referrals 1–2), ₹750 (3–5) and ₹1,000 (6 onward). Rewards can be used on their next bill (same mobile number) or paid here in cash. Customers get their code on rudrafurnituremart.com/refer.html; MD and carpenters see theirs in the app.', 'नए ग्राहक को ₹5,000+ के बिल पर ₹500 छूट। उसका पूरा भुगतान होते ही कोड वाले को इनाम: 1–2 पर ₹500, 3–5 पर ₹750, 6 से आगे ₹1,000। इनाम अगले बिल में (उसी मोबाइल से) लगता है या यहाँ से नकद दें। ग्राहक अपना कोड वेबसाइट के refer.html पेज से लेते हैं; MD और कारीगर ऐप में देखते हैं।')}</p>
    <div class="cu-stats" id="rf-stats"></div>
    <form class="cu-add" id="rf-form" novalidate>
      <input name="name" maxlength="120" placeholder="Name / नाम" required><input name="phone" maxlength="10" inputmode="numeric" placeholder="Mobile / मोबाइल">
      <select name="type"><option value="customer">🙋 ${T('Customer', 'ग्राहक')}</option><option value="md">👔 MD</option><option value="carpenter">🔨 ${T('Carpenter (no app login)', 'कारीगर (बिना लॉगिन)')}</option></select>
      <button type="submit" class="primary-btn">➕ ${T('Make referral code', 'रेफ़रल कोड बनाएँ')}</button><p class="message" id="rf-msg"></p>
    </form>
    <div class="page-tools"><input type="search" id="rf-q" placeholder="🔎 Code, name, mobile / कोड, नाम, मोबाइल"><span class="count" id="rf-count"></span></div>
    <div class="cu-chips" id="rf-chips">${[['all', 'All', 'सभी'], ['due', 'Reward due', 'इनाम बाक़ी'], ['customer', 'Customers', 'ग्राहक'], ['md', 'MD', 'MD'], ['carpenter', 'Carpenters', 'कारीगर'], ['off', 'Off', 'बंद']].map(([k, en, hi]) => `<button type="button" data-f="${k}" class="${k === rFilter ? 'on' : ''}">${T(en, hi)}</button>`).join('')}</div>
    <div id="rf-list" class="cu-list"></div>`;
  rs.querySelector('#rf-refresh').addEventListener('click', loadRefs);
  rs.querySelector('#rf-q').addEventListener('input', renderRefs);
  rs.querySelectorAll('#rf-chips [data-f]').forEach((b) => b.addEventListener('click', () => { rFilter = b.dataset.f; rs.querySelectorAll('#rf-chips [data-f]').forEach((x) => x.classList.toggle('on', x === b)); renderRefs(); }));
  rs.querySelector('#rf-form').addEventListener('submit', async (e) => {
    e.preventDefault(); const f = e.target; const m = rs.querySelector('#rf-msg');
    const { data, error } = await sb.rpc('referral_admin_create', { p_name: f.name.value, p_phone: f.phone.value || null, p_type: f.type.value });
    if (error || !data?.ok) { m.textContent = '⚠️ ' + bad(error, data); return; }
    m.textContent = `✅ ${data.code}`; f.reset(); loadRefs();
  });
}
function renderRefs() {
  const q = rs.querySelector('#rf-q').value.trim().toLowerCase();
  const tot = refs.reduce((a, r) => ({ codes: a.codes + 1, done: a.done + r.qualified, wait: a.wait + r.pending, earned: a.earned + Number(r.earned), due: a.due + Math.max(0, Number(r.balance)), paid: a.paid + Number(r.paid) }), { codes: 0, done: 0, wait: 0, earned: 0, due: 0, paid: 0 });
  rs.querySelector('#rf-stats').innerHTML = [['🔑', tot.codes, 'Codes', 'कोड'], ['✅', tot.done, 'Paid referrals', 'पूरे रेफ़रल'], ['⏳', tot.wait, 'Waiting for payment', 'भुगतान बाक़ी'], ['🏆', rupee(tot.earned), 'Rewards earned', 'कुल इनाम'], ['💰', rupee(tot.due), 'Reward due', 'इनाम बाक़ी'], ['💵', rupee(tot.paid), 'Paid in cash', 'नकद दिया']]
    .map(([i, v, en, hi]) => `<div><span>${i}</span><b>${v}</b><small>${T(en, hi)}</small></div>`).join('');
  const rows = refs.filter((r) => (rFilter === 'all' || (rFilter === 'due' && r.balance > 0) || (rFilter === 'off' && !r.is_active) || r.owner_type === rFilter)
    && (!q || [r.code, r.name, r.phone].join(' ').toLowerCase().includes(q)));
  rs.querySelector('#rf-count').innerHTML = T(`${rows.length} of ${refs.length}`, `${refs.length} में से ${rows.length}`);
  const list = rs.querySelector('#rf-list');
  list.innerHTML = rows.length ? rows.map((r) => `<article class="cu-card ${r.is_active ? '' : 'off'}">
      <div class="cu-top"><div><b class="cp-code" data-noi18n>${esc(r.code)}</b> <span class="cu-src">${OWNER[r.owner_type][0]} ${T(OWNER[r.owner_type][1], OWNER[r.owner_type][2])}</span>${r.is_active ? '' : ` <span class="cu-off">${T('Off', 'बंद')}</span>`}
          <div class="cu-sub" data-noi18n>${esc(r.name)}${r.phone ? ' · 📱 ' + esc(r.phone) : ''}</div>
          <div class="cu-sub">${T(`${r.qualified} paid · ${r.pending} waiting · next reward ${rupee(r.next_reward)}`, `${r.qualified} पूरे · ${r.pending} बाक़ी · अगला इनाम ${rupee(r.next_reward)}`)}</div></div>
        <div class="cu-money"><b>${rupee(r.balance)}</b><small>${T('reward due', 'इनाम बाक़ी')}</small><small>${T(`earned ${rupee(r.earned)} · used ${rupee(r.used)} · cash ${rupee(r.paid)}`, `कमाया ${rupee(r.earned)} · बिल ${rupee(r.used)} · नकद ${rupee(r.paid)}`)}</small></div></div>
      <div class="cu-actions">
        ${isOwner && r.balance > 0 ? `<button type="button" class="primary-btn" data-pay="${r.id}">💵 ${T('Pay reward', 'इनाम दें')}</button>` : ''}
        <button type="button" class="secondary-btn" data-more="${r.id}">📋 ${T('Referrals & history', 'रेफ़रल और हिसाब')}</button>
        <a class="secondary-btn" target="_blank" rel="noopener" href="https://wa.me/${r.phone ? '91' + r.phone : ''}?text=${encodeURIComponent(`नमस्ते ${r.name} जी 🙏 रुद्र फ़र्नीचर मार्ट का आपका रेफ़रल कोड: ${r.code}\nदोस्त को ₹5,000+ की ख़रीद पर ₹500 छूट, और आपको हर पूरे रेफ़रल पर ₹500 से ₹1,000 इनाम।\nhttps://rudrafurnituremart.com/refer.html?code=${r.code}`)}">💬 WhatsApp</a>
        ${isOwner ? `<button type="button" class="secondary-btn" data-rtoggle="${r.id}" data-on="${r.is_active ? 0 : 1}">${r.is_active ? '⏸ ' + T('Turn off', 'बंद करें') : '▶️ ' + T('Turn on', 'चालू करें')}</button>` : ''}
      </div>
      <form class="rf-pay" data-payform="${r.id}" hidden><input name="amount" type="number" min="1" step="1" inputmode="numeric" value="${Math.max(0, Math.round(r.balance))}" required>
        <select name="mode"><option value="cash">💵 ${T('Cash', 'नकद')}</option><option value="upi">📱 UPI</option><option value="bank">🏦 ${T('Bank', 'बैंक')}</option></select>
        <input name="note" maxlength="200" placeholder="Note / नोट"><button type="submit" class="primary-btn">✔ ${T('Paid', 'दे दिया')}</button></form>
      <div data-detail="${r.id}" hidden>
        <div class="table-wrap"><table class="tbl"><thead><tr><th>${T('Date', 'तारीख़')}</th><th>${T('Friend', 'दोस्त')}</th><th>${T('Order', 'ऑर्डर')}</th><th>${T('Status', 'स्थिति')}</th><th>${T('Reward', 'इनाम')}</th></tr></thead>
          <tbody data-noi18n>${(r.referrals || []).map((x) => `<tr><td>${dshort(x.date)}</td><td>${esc(x.friend)}<br><small>${esc(x.phone || '')}</small></td><td>${esc(x.order_number || '')}<br><small>${rupee(x.order_total)} · ${esc(x.payment_status)}</small></td><td>${x.status === 'qualified' ? '✅ #' + x.seq : x.status === 'cancelled' ? '❌' : '⏳'}</td><td>${x.reward ? rupee(x.reward) : '—'}</td></tr>`).join('') || '<tr><td colspan="5">—</td></tr>'}</tbody></table></div>
        <div class="table-wrap"><table class="tbl"><thead><tr><th>${T('Date', 'तारीख़')}</th><th>${T('Entry', 'प्रविष्टि')}</th><th>${T('Amount', 'रक़म')}</th><th>${T('Note', 'नोट')}</th></tr></thead>
          <tbody>${(r.ledger || []).map((l) => `<tr><td>${dshort(l.date)}</td><td>${KIND[l.kind][0]} ${T(KIND[l.kind][1], KIND[l.kind][2])}${l.mode ? ' · ' + esc(l.mode) : ''}</td><td class="${l.amount > 0 ? 'pos' : ''}">${l.amount > 0 ? '+' : '−'}${rupee(Math.abs(l.amount))}</td><td data-noi18n>${esc(l.note || '')}${l.order_number ? ' · ' + esc(l.order_number) : ''}</td></tr>`).join('') || '<tr><td colspan="4">—</td></tr>'}</tbody></table></div>
      </div>
    </article>`).join('') : `<p class="subtle">${T('No referral codes yet.', 'अभी कोई रेफ़रल कोड नहीं।')}</p>`;
  list.querySelectorAll('[data-more]').forEach((b) => b.addEventListener('click', () => { const d = list.querySelector(`[data-detail="${b.dataset.more}"]`); d.hidden = !d.hidden; }));
  list.querySelectorAll('[data-pay]').forEach((b) => b.addEventListener('click', () => { const f = list.querySelector(`[data-payform="${b.dataset.pay}"]`); f.hidden = !f.hidden; if (!f.hidden) f.amount.focus(); }));
  list.querySelectorAll('[data-payform]').forEach((f) => f.addEventListener('submit', async (e) => {
    e.preventDefault(); const r = refs.find((x) => x.id === f.dataset.payform);
    if (!confirm(`${r.name} (${r.code}) — ${rupee(f.amount.value)} ${f.mode.value.toUpperCase()}?\nThis is added to the cash book as money out. / यह हिसाब में "पैसा गया" में जुड़ेगा।`)) return;
    const { data, error } = await sb.rpc('referral_payout', { p_id: r.id, p_amount: Number(f.amount.value), p_mode: f.mode.value, p_note: f.note.value || null });
    if (error || !data?.ok) { alert(bad(error, data)); return; } loadRefs();
  }));
  list.querySelectorAll('[data-rtoggle]').forEach((b) => b.addEventListener('click', async () => {
    const { data, error } = await sb.rpc('referral_admin_toggle', { p_id: b.dataset.rtoggle, p_active: b.dataset.on === '1' });
    if (error || !data?.ok) { alert(bad(error, data)); return; } loadRefs();
  }));
}
async function loadRefs() {
  const [{ data, error }, { data: own }] = await Promise.all([sb.rpc('referral_admin_list'), sb.rpc('is_owner')]);
  isOwner = !!own;
  if (error) { rs.querySelector('#rf-list').innerHTML = `<p class="message">⚠️ ${esc(error.message)}</p>`; return; }
  refs = data || []; renderRefs();
}

// Build once; load data whenever the page is opened
if (cs) couponShell();
if (rs) refShell();
let last = '';
function onPage() {
  const p = document.body.dataset.page; if (p === last) return; last = p;
  if (p === 'coupons') loadCoupons(); else if (p === 'referrals') loadRefs();
}
new MutationObserver(onPage).observe(document.body, { attributes: true, attributeFilter: ['data-page'] });
onPage();
