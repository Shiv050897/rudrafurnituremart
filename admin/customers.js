// "Customers" page: one promotional database of every customer (orders, enquiries, bills,
// website accounts, addresses, reviews, and people added by hand), grouped by mobile number.
// Search, filter, add, tag, mark "don't promote", download Excel/CSV, copy numbers/emails,
// and send a WhatsApp offer one by one from the admin's own WhatsApp.
import { sb } from './sb.js?v=1';
const T = (en, hi) => `<span class="L-en">${en}</span><span class="L-hi">${hi}</span>`;
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const rupee = (n) => '₹' + Math.round(Number(n) || 0).toLocaleString('en-IN');
const dshort = (iso) => iso ? new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
const SRC = { order: ['🛒', 'Order', 'ऑर्डर'], enquiry: ['📝', 'Enquiry', 'पूछताछ'], bill: ['🧾', 'Bill', 'बिल'], account: ['🙋', 'Website account', 'वेबसाइट खाता'], address: ['🏠', 'Address', 'पता'], review: ['⭐', 'Review', 'राय'], manual: ['✍️', 'Added by hand', 'हाथ से जोड़ा'] };
const FILTERS = [
  ['all', 'All', 'सभी'], ['promo', 'Can promote', 'प्रचार भेज सकते'], ['buyers', 'Bought', 'ख़रीदार'], ['enquiry', 'Enquiry only', 'सिर्फ़ पूछताछ'],
  ['vip', 'VIP ₹50k+', 'VIP ₹50 हज़ार+'], ['recent', 'Last 90 days', 'पिछले 90 दिन'], ['old', 'Not seen 6 months', '6 महीने से नहीं आए'],
  ['email', 'Has email', 'ईमेल वाले'], ['nopromo', "Don't contact", 'संपर्क न करें'],
];
const sec = document.getElementById('sec-customers');
let filter = 'all', rows = [], timer = null;
const DEFAULT_MSG = 'नमस्ते {name} जी 🙏\nरुद्र फ़र्नीचर मार्ट, जौनपुर की तरफ़ से ख़ास ऑफ़र — इस महीने हर पलंग, सोफ़ा और अलमारी पर विशेष छूट! 🎉\nदुकान पर आएँ या WhatsApp करें: 94517 13626\nवेबसाइट: rudrafurnituremart.com';
let msgText = (() => { try { return localStorage.getItem('rfm-promo-msg') || DEFAULT_MSG; } catch { return DEFAULT_MSG; } })();

function shell() {
  sec.innerHTML = `<div class="panel-head"><div><div class="kicker">${T('PROMOTION · CUSTOMER DATABASE', 'प्रचार · ग्राहकों की सूची')}</div><h2>📇 ${T('Customers database', 'ग्राहकों का डेटाबेस')}</h2></div>
      <button type="button" class="secondary-btn" id="cu-refresh">🔄 ${T('Refresh', 'ताज़ा करें')}</button></div>
    <p class="subtle">${T('Every customer from orders, enquiries, bills, website accounts, addresses and reviews — joined by mobile number, updated by itself. Add walk-in customers by hand. Only send offers to people who are happy to get them; mark the rest "Don\'t contact".', 'ऑर्डर, पूछताछ, बिल, वेबसाइट खाते, पते और राय — सब ग्राहक एक जगह, मोबाइल नंबर से जुड़े, अपने आप अपडेट। दुकान पर आए ग्राहक हाथ से जोड़ें। ऑफ़र सिर्फ़ उन्हें भेजें जो लेना चाहते हैं; बाक़ी को “संपर्क न करें” करें।')}</p>
    <div class="cu-stats" id="cu-stats"></div>
    <div class="page-tools"><input type="search" id="cu-q" placeholder="🔎 Name, mobile, email, city, tag / नाम, मोबाइल, ईमेल, शहर, टैग"><span class="count" id="cu-count"></span></div>
    <div class="cu-chips" id="cu-chips">${FILTERS.map(([k, en, hi]) => `<button type="button" data-f="${k}" class="${k === filter ? 'on' : ''}">${T(en, hi)} <b data-n="${k}"></b></button>`).join('')}</div>
    <div class="cu-bulk">
      <button type="button" class="primary-btn" id="cu-csv">⬇️ ${T('Download Excel (CSV)', 'Excel (CSV) डाउनलोड')}</button>
      <button type="button" class="secondary-btn" id="cu-copy-ph">📋 ${T('Copy mobile numbers', 'मोबाइल नंबर कॉपी')}</button>
      <button type="button" class="secondary-btn" id="cu-copy-em">📧 ${T('Copy emails', 'ईमेल कॉपी')}</button>
      <button type="button" class="secondary-btn" id="cu-wa-open">💬 ${T('WhatsApp offer', 'WhatsApp ऑफ़र')}</button>
      <button type="button" class="secondary-btn" id="cu-sync-csv">📲 ${T('Synced phone contacts (CSV)', 'सिंक किए फ़ोन संपर्क (CSV)')} <b id="cu-sync-n"></b></button>
      <button type="button" class="secondary-btn" id="cu-add-open">➕ ${T('Add customer', 'ग्राहक जोड़ें')}</button>
    </div>
    <form class="cu-add" id="cu-add" hidden novalidate>
      <input name="name" maxlength="120" placeholder="Name / नाम"><input name="phone" maxlength="10" inputmode="numeric" placeholder="Mobile / मोबाइल"><input name="email" type="email" placeholder="Email (optional) / ईमेल">
      <input name="city" maxlength="80" placeholder="City / शहर"><input name="tags" maxlength="120" placeholder="Tags: VIP, wholesale / टैग"><input name="note" maxlength="300" placeholder="Note: interested in sofa / नोट">
      <button type="submit" class="primary-btn">✔ ${T('Save customer', 'ग्राहक सेव करें')}</button><p class="message" id="cu-add-msg"></p>
    </form>
    <div class="cu-wa" id="cu-wa" hidden>
      <label>${T('Offer message — {name} becomes the customer\'s name', 'ऑफ़र का मैसेज — {name} की जगह ग्राहक का नाम आएगा')}<textarea id="cu-msg" rows="5" maxlength="900"></textarea></label>
      <p class="subtle">${T('Tap each "Send" — WhatsApp opens with the message ready, from your own phone. Only customers who can be promoted (with a mobile) are listed. Sent ones turn green.', 'हर “भेजें” दबाएँ — आपके फ़ोन का WhatsApp मैसेज तैयार करके खुलेगा। सिर्फ़ वे ग्राहक दिखते हैं जिन्हें प्रचार भेज सकते हैं। भेजे गए हरे हो जाते हैं।')}</p>
      <div id="cu-wa-list" class="cu-wa-list"></div>
    </div>
    <div id="cu-list" class="cu-list"></div>`;
  sec.querySelector('#cu-msg').value = msgText;
  sec.querySelector('#cu-msg').addEventListener('input', (e) => { msgText = e.target.value; try { localStorage.setItem('rfm-promo-msg', msgText); } catch { /* off */ } waList(); });
  sec.querySelector('#cu-refresh').addEventListener('click', load);
  sec.querySelector('#cu-q').addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(load, 300); });
  sec.querySelectorAll('#cu-chips [data-f]').forEach((b) => b.addEventListener('click', () => { filter = b.dataset.f; sec.querySelectorAll('#cu-chips [data-f]').forEach((x) => x.classList.toggle('on', x === b)); load(); }));
  sec.querySelector('#cu-csv').addEventListener('click', csv);
  sec.querySelector('#cu-sync-csv').addEventListener('click', syncCsv);
  sec.querySelector('#cu-copy-ph').addEventListener('click', () => copy(rows.filter((r) => r.phone && r.allow_promo).map((r) => r.phone).join('\n'), 'numbers'));
  sec.querySelector('#cu-copy-em').addEventListener('click', () => copy(rows.filter((r) => r.email && r.allow_promo).map((r) => r.email).join(', '), 'emails'));
  sec.querySelector('#cu-wa-open').addEventListener('click', () => { const w = sec.querySelector('#cu-wa'); w.hidden = !w.hidden; if (!w.hidden) waList(); });
  sec.querySelector('#cu-add-open').addEventListener('click', () => { const f = sec.querySelector('#cu-add'); f.hidden = !f.hidden; if (!f.hidden) f.name.focus(); });
  sec.querySelector('#cu-add').addEventListener('submit', async (e) => {
    e.preventDefault(); const f = e.target; const m = sec.querySelector('#cu-add-msg');
    const { data, error } = await sb.rpc('customer_contact_save', { p_phone: f.phone.value, p_email: f.email.value || null, p_name: f.name.value || null, p_city: f.city.value || null, p_address: null, p_tags: tags(f.tags.value), p_note: f.note.value || null, p_allow: true });
    if (error || !data?.ok) { m.textContent = error?.message || data.message; return; }
    m.textContent = '✅ Saved / सेव हो गया'; f.reset(); load();
  });
}
const tags = (s) => { const t = String(s || '').split(',').map((x) => x.trim()).filter(Boolean).slice(0, 10); return t.length ? t : null; };
async function copy(text, what) {
  if (!text) { alert('Nothing to copy / कॉपी करने को कुछ नहीं'); return; }
  try { await navigator.clipboard.writeText(text); alert(`✅ ${text.split(/[\n,]/).length} ${what} copied / कॉपी हो गए`); }
  catch { prompt('Copy / कॉपी करें:', text); }
}

async function load() {
  const list = sec.querySelector('#cu-list'); list.innerHTML = `<p class="subtle">${T('Loading…', 'लोड हो रहा है…')}</p>`;
  const { data, error } = await sb.rpc('customer_database', { p_q: sec.querySelector('#cu-q').value.trim() || null, p_filter: filter, p_limit: 5000, p_offset: 0 });
  if (error) { list.innerHTML = `<p class="message">${esc(error.message)}</p>`; return; }
  rows = data.rows || []; const s = data.stats || {};
  sb.from('synced_contacts').select('id', { count: 'exact', head: true }).then(({ count }) => { const n = sec.querySelector('#cu-sync-n'); if (n) n.textContent = count ? `(${count})` : ''; });
  sec.querySelector('#cu-stats').innerHTML = [
    ['📇', s.all, 'Customers', 'कुल ग्राहक'], ['📱', s.phone, 'With mobile', 'मोबाइल वाले'], ['📧', s.email, 'With email', 'ईमेल वाले'],
    ['🛒', s.buyers, 'Bought', 'ख़रीदार'], ['📝', s.enquiry, 'Enquiry only', 'सिर्फ़ पूछताछ'], ['💰', rupee(s.spent), 'Total business', 'कुल बिक्री'],
  ].map(([ic, n, en, hi]) => `<div><span>${ic}</span><b>${n ?? 0}</b><small>${T(en, hi)}</small></div>`).join('');
  sec.querySelector('#cu-count').textContent = `${data.total} ${data.total === 1 ? 'customer' : 'customers'}`;
  if (!rows.length) { list.innerHTML = `<p class="subtle">${T('No customers here yet. They appear by themselves when orders, enquiries or bills come in — or add one above.', 'अभी यहाँ कोई ग्राहक नहीं। ऑर्डर, पूछताछ या बिल आते ही अपने आप जुड़ते हैं — या ऊपर से जोड़ें।')}</p>`; return; }
  list.innerHTML = rows.slice(0, 400).map((r, i) => `<article class="cu-card ${r.allow_promo ? '' : 'off'}">
      <div class="cu-top"><div><b data-noi18n>${esc(r.name || r.phone || r.email)}</b>${r.allow_promo ? '' : ` <span class="cu-off">🚫 ${T("Don't contact", 'संपर्क न करें')}</span>`}
        <div class="cu-sub" data-noi18n>${[r.phone && `📱 ${esc(r.phone)}`, r.email && `📧 ${esc(r.email)}`, r.city && `📍 ${esc(r.city)}`].filter(Boolean).join(' · ')}</div></div>
        <div class="cu-money">${r.orders ? `<b>${rupee(r.spent)}</b><small>${r.orders} ${T(r.orders === 1 ? 'order' : 'orders', 'ऑर्डर')}</small>` : `<small>${r.enquiries ? `${r.enquiries} ${T('enquiry', 'पूछताछ')}` : T('No order yet', 'अभी ऑर्डर नहीं')}</small>`}</div></div>
      <div class="cu-meta">${(r.sources || []).map((k) => `<span class="cu-src">${SRC[k]?.[0] || ''} ${T(SRC[k]?.[1] || k, SRC[k]?.[2] || k)}</span>`).join('')}
        ${(r.interests || []).length ? `<span class="cu-src" data-noi18n>❤️ ${esc(r.interests.join(', '))}</span>` : ''}
        ${(r.tags || []).map((t) => `<span class="cu-tag" data-noi18n>🏷️ ${esc(t)}</span>`).join('')}
        <span class="cu-date">${T('Last', 'आख़िरी')}: ${dshort(r.last_seen)} · ${T('First', 'पहली बार')}: ${dshort(r.first_seen)}</span></div>
      ${r.note ? `<p class="cu-note" data-noi18n>📝 ${esc(r.note)}</p>` : ''}
      <div class="cu-actions">
        ${r.phone ? `<a class="secondary-btn" href="tel:${r.phone}">📞 ${T('Call', 'कॉल')}</a>` : ''}
        ${r.phone && r.allow_promo ? `<a class="secondary-btn" target="_blank" rel="noopener" href="${wa(r)}">💬 WhatsApp</a>` : ''}
        <button type="button" class="secondary-btn" data-edit="${i}">✏️ ${T('Tags & note', 'टैग और नोट')}</button>
        <button type="button" class="secondary-btn" data-promo="${i}">${r.allow_promo ? `🚫 ${T("Don't contact", 'संपर्क न करें')}` : `✅ ${T('Allow offers', 'ऑफ़र भेज सकते')}`}</button>
      </div></article>`).join('') + (rows.length > 400 ? `<p class="subtle">${T(`Showing 400 of ${rows.length} — download Excel to see all.`, `${rows.length} में से 400 दिख रहे — सब देखने के लिए Excel डाउनलोड करें।`)}</p>` : '');
  list.querySelectorAll('[data-promo]').forEach((b) => b.addEventListener('click', async () => {
    const r = rows[b.dataset.promo];
    const { data: d, error: e } = await sb.rpc('customer_contact_save', { p_phone: r.phone, p_email: r.email, p_name: r.name, p_city: null, p_address: null, p_tags: null, p_note: null, p_allow: !r.allow_promo });
    if (e || !d?.ok) { alert(e?.message || d.message); return; } load();
  }));
  list.querySelectorAll('[data-edit]').forEach((b) => b.addEventListener('click', async () => {
    const r = rows[b.dataset.edit];
    const t = prompt('Tags, separated by commas (e.g. VIP, wholesale) / टैग, कॉमा लगाकर:', (r.tags || []).join(', ')); if (t === null) return;
    const n = prompt('Note / नोट:', r.note || ''); if (n === null) return;
    const { data: d, error: e } = await sb.rpc('customer_contact_save', { p_phone: r.phone, p_email: r.email, p_name: r.name, p_city: null, p_address: null, p_tags: tags(t) || [], p_note: n, p_allow: null });
    if (e || !d?.ok) { alert(e?.message || d.message); return; } load();
  }));
  if (!sec.querySelector('#cu-wa').hidden) waList();
}
const wa = (r) => `https://wa.me/91${r.phone}?text=${encodeURIComponent(msgText.replaceAll('{name}', r.name || ''))}`;
function waList() {
  const box = sec.querySelector('#cu-wa-list'); const sendable = rows.filter((r) => r.phone && r.allow_promo);
  let sent; try { sent = new Set(JSON.parse(sessionStorage.getItem('rfm-promo-sent') || '[]')); } catch { sent = new Set(); }
  box.innerHTML = sendable.length ? sendable.slice(0, 500).map((r) => `<div class="${sent.has(r.phone) ? 'sent' : ''}"><span data-noi18n>${esc(r.name || '')} · ${esc(r.phone)}</span><a class="primary-btn" target="_blank" rel="noopener" data-ph="${r.phone}" href="${wa(r)}">💬 ${T('Send', 'भेजें')}</a></div>`).join('')
    : `<p class="subtle">${T('No customers with a mobile who can get offers in this list.', 'इस सूची में ऑफ़र भेजने लायक मोबाइल वाला कोई ग्राहक नहीं।')}</p>`;
  box.querySelectorAll('[data-ph]').forEach((a) => a.addEventListener('click', () => { sent.add(a.dataset.ph); try { sessionStorage.setItem('rfm-promo-sent', JSON.stringify([...sent])); } catch { /* off */ } a.parentElement.classList.add('sent'); }));
}
// Phone contacts synced from the app are kept separately; download them as their own file.
async function syncCsv() {
  const all = []; for (let from = 0; ; from += 1000) {
    const { data, error } = await sb.from('synced_contacts').select('name,phone,email,source,synced_at,made_customer').order('name').range(from, from + 999);
    if (error) { alert(error.message); return; } all.push(...(data || [])); if (!data || data.length < 1000) break;
  }
  if (!all.length) { alert('No synced contacts yet — sync them from the Rudra Management app (📲 सिंक किए संपर्क). / अभी कोई संपर्क सिंक नहीं हुआ।'); return; }
  const q = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const lines = [['Name', 'Mobile', 'Email', 'From', 'Synced on', 'In customer list'].map(q).join(','), ...all.map((r) => [r.name, r.phone ? "'" + r.phone : '', r.email, r.source === 'file' ? 'Contacts file' : 'Phone', dshort(r.synced_at), r.made_customer ? 'Yes' : 'No'].map(q).join(','))];
  const blob = new Blob(['\ufeff' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `rudra-synced-contacts-${new Date().toISOString().slice(0, 10)}.csv`; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
function csv() {
  if (!rows.length) { alert('Nothing to download / कुछ नहीं'); return; }
  const head = ['Name', 'Mobile', 'Email', 'City', 'Address', 'Orders', 'Total spent', 'Enquiries', 'Interested in', 'Tags', 'Note', 'Can promote', 'First seen', 'Last seen', 'Found in'];
  const q = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const lines = rows.map((r) => [r.name, r.phone ? "'" + r.phone : '', r.email, r.city, r.address, r.orders, Math.round(r.spent || 0), r.enquiries, (r.interests || []).join('; '), (r.tags || []).join('; '), r.note, r.allow_promo ? 'Yes' : 'No', dshort(r.first_seen), dshort(r.last_seen), (r.sources || []).join('; ')].map(q).join(','));
  const blob = new Blob(['﻿' + [head.map(q).join(','), ...lines].join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `rudra-customers-${filter}-${new Date().toISOString().slice(0, 10)}.csv`; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

let started = false;
async function check() {
  if (document.getElementById('dashboard').hidden || started) return;
  const { data: { session } } = await sb.auth.getSession(); if (!session) return;
  started = true; shell(); load();
}
new MutationObserver(check).observe(document.getElementById('dashboard'), { attributes: true, attributeFilter: ['hidden'] });
window.addEventListener('hashchange', () => { if (location.hash === '#sec-customers' && started) load(); });
check();
