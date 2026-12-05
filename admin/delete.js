// Owner: find and delete any record (orders, enquiries, work, bills, reviews, products, workers,
// cash entries, wage payments, attendance). Everything goes to the recycle bin for 90 days.
import { sb } from './sb.js?v=1';
const T = (en, hi) => `<span class="L-en">${en}</span><span class="L-hi">${hi}</span>`;
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const TYPES = [
  ['orders', '🛒', 'Orders', 'ऑर्डर'], ['custom_inquiries', '📝', 'Enquiries', 'पूछताछ'], ['work_assignments', '🔨', 'Work / tasks', 'काम'],
  ['bill_requests', '🧾', 'Bills', 'बिल'], ['customer_reviews', '⭐', 'Reviews', 'राय'], ['products', '🛋️', 'Products', 'सामान'],
  ['shop_workers', '👷', 'Workers', 'कारीगर'], ['shop_cashbook', '💰', 'Cash book entries', 'हिसाब'], ['shop_worker_payments', '💵', 'Wage payments', 'मज़दूरी'],
  ['shop_attendance', '✅', 'Attendance', 'हाज़िरी'],
];
const NAME = Object.fromEntries(TYPES.map((t) => [t[0], t]));
const sec = document.getElementById('sec-delete');
let type = 'orders', timer = null;
function shell() {
  sec.innerHTML = `<div class="panel-head"><div><div class="kicker">${T('DELETE DATA · ADMIN ONLY', 'डेटा हटाएँ · सिर्फ़ एडमिन')}</div><h2>🗑️ ${T('Delete data', 'डेटा हटाएँ')}</h2></div></div>
    <p class="subtle">${T('Choose what to delete, search, and tap Delete. Anything can be deleted — even orders with verified payments; their payments, bills and cash entries go with them. Deleted items stay in the recycle bin below for 90 days and can be restored together.', 'क्या हटाना है चुनें, खोजें और “हटाएँ” दबाएँ। कुछ भी हट सकता है — पक्के भुगतान वाले ऑर्डर भी; उनके भुगतान, बिल और हिसाब की एंट्री साथ में हटती हैं। हटाई चीज़ें नीचे रीसायकल बिन में 90 दिन रहती हैं और सब एक साथ वापस आ सकती हैं।')}</p>
    <div class="del-types">${TYPES.map(([k, ic, en, hi]) => `<button type="button" data-type="${k}" class="${k === type ? 'on' : ''}">${ic} ${T(en, hi)}</button>`).join('')}</div>
    <div class="page-tools"><input type="search" id="del-q" placeholder="🔎 Search name, mobile, order no., date / 🔎 नाम, मोबाइल, ऑर्डर नंबर, तारीख़ खोजें"><span class="count" id="del-count"></span></div>
    <div id="del-list" class="product-list"></div>
    <h3 class="del-bin-h">♻️ ${T('Recycle bin', 'रीसायकल बिन')}</h3>
    <div id="del-bin" class="product-list"></div>`;
  sec.querySelectorAll('[data-type]').forEach((b) => b.addEventListener('click', () => { type = b.dataset.type; sec.querySelectorAll('[data-type]').forEach((x) => x.classList.toggle('on', x === b)); find(); }));
  sec.querySelector('#del-q').addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(find, 300); });
}
async function find() {
  const list = sec.querySelector('#del-list'); list.innerHTML = `<p class="subtle">${T('Loading…', 'लोड हो रहा है…')}</p>`;
  const { data, error } = await sb.rpc('owner_find', { p_table: type, p_q: sec.querySelector('#del-q').value.trim() || null });
  if (error || !data?.ok) { list.innerHTML = `<p class="message">${esc(error?.message || data?.message)}</p>`; return; }
  const rows = data.rows;
  sec.querySelector('#del-count').innerHTML = T(`${rows.length} shown`, `${rows.length} दिख रहे`);
  list.innerHTML = rows.map((r) => `<article class="inquiry-row"><div><h3>${esc(r.label)}</h3><p>${esc(r.sub || '')}</p><small>📅 ${r.dt ? new Date(r.dt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : ''}</small></div>
    <div class="inquiry-controls"><button type="button" class="secondary-btn del-btn" data-del="${r.id}" data-label="${esc(r.label)}">🗑️ ${T('Delete', 'हटाएँ')}</button></div></article>`).join('') || `<p class="subtle">${T('Nothing found.', 'कुछ नहीं मिला।')}</p>`;
  list.querySelectorAll('[data-del]').forEach((b) => b.addEventListener('click', async () => {
    const reason = prompt(`Delete "${b.dataset.label}"? It stays in the recycle bin for 90 days.\nReason (optional): / “${b.dataset.label}” हटाएँ? 90 दिन बिन में रहेगा।\nकारण (ज़रूरी नहीं):`, '');
    if (reason === null) return;
    b.disabled = true;
    const { data: r, error: e } = await sb.rpc('owner_delete', { p_table: type, p_id: b.dataset.del, p_reason: reason.trim() || null });
    if (e || !r?.ok) { b.disabled = false; alert(e?.message || r?.message); return; }
    b.closest('article').remove(); bin();
  }));
}
async function bin() {
  const box = sec.querySelector('#del-bin');
  const { data, error } = await sb.rpc('bin_list');
  if (error) { box.innerHTML = `<p class="message">${esc(error.message)}</p>`; return; }
  box.innerHTML = (data || []).map((r) => { const t = NAME[r.table_name] || ['', '📄', r.table_name, r.table_name]; return `<article class="inquiry-row"><div><h3>${t[1]} ${esc(r.label || '')}</h3><p>${T(t[2], t[3])}${r.reason ? ' · 📝 ' + esc(r.reason) : ''}</p><small>🗑️ ${new Date(r.deleted_at).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}${r.deleted_by ? ' · ' + esc(r.deleted_by) : ''} · ⏳ ${T(`${r.days_left} days left`, `${r.days_left} दिन बाक़ी`)}</small></div>
    <div class="inquiry-controls"><button type="button" class="primary-btn" data-restore="${r.id}">♻️ ${T('Restore', 'वापस लाएँ')}</button></div></article>`; }).join('') || `<p class="subtle">${T('The bin is empty.', 'बिन ख़ाली है।')}</p>`;
  box.querySelectorAll('[data-restore]').forEach((b) => b.addEventListener('click', async () => {
    b.disabled = true;
    const { data: r, error: e } = await sb.rpc('owner_restore', { p_bin: Number(b.dataset.restore) });
    if (e || !r?.ok) { b.disabled = false; alert(e?.message || r?.message); return; }
    bin(); find();
  }));
}
let started = false;
async function check() {
  if (document.getElementById('dashboard').hidden || started) return;
  const { data: { session } } = await sb.auth.getSession(); if (!session) return;
  const { data: owner } = await sb.rpc('is_owner'); if (!owner) return;
  started = true; shell(); find(); bin();
}
new MutationObserver(check).observe(document.getElementById('dashboard'), { attributes: true, attributeFilter: ['hidden'] });
window.addEventListener('hashchange', () => { if (location.hash === '#sec-delete' && started) { find(); bin(); } });
check();
