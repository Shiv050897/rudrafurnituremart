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

// ---------------- Referrals (Customer Referral Leads + Permanent Codes) ----------------
const rs = document.getElementById('sec-referrals');
let refs = [], rFilter = 'all', isOwner = false;
let leads = [], lFilter = 'all', leadsSource = 'inquiries';
const OWNER = { customer: ['🙋', 'Customer', 'ग्राहक'], md: ['👔', 'MD', 'MD'], carpenter: ['🔨', 'Carpenter', 'कारीगर'], admin: ['👑', 'Admin', 'एडमिन'] };
const KIND = { earned: ['✅', 'Earned', 'इनाम मिला'], used_on_bill: ['🧾', 'Used on bill', 'बिल में लगा'], paid_cash: ['💵', 'Paid out', 'नकद दिया'], reversed: ['↩️', 'Reversed', 'वापस'], refund: ['↩️', 'Returned from bill', 'बिल से लौटा'] };

function normPhone10(v) {
  let d = String(v || '').replace(/\D/g, '');
  if (d.length === 12 && d.startsWith('91')) d = d.slice(2);
  if (d.length === 11 && d.startsWith('0')) d = d.slice(1);
  return d;
}
function maskCustName(n) {
  const parts = String(n || '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return 'ग्राहक';
  return parts.length > 1 ? `${parts[0]} ${parts[1][0]}.` : parts[0];
}
async function hashRefPhone(phone) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('rfm-ref:' + phone));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 16);
}
function parseLeadFromInquiry(row) {
  const req = String(row.requirements || '');
  const idx = req.indexOf('[REF_DATA]');
  if (idx === -1) return null;
  try {
    const meta = JSON.parse(req.slice(idx + 10));
    return {
      id: row.id,
      _source: 'inquiries',
      _readable: req.slice(0, idx).trim(),
      referral_code: meta.referral_code || String(row.furniture_type || '').replace(/^Referral Lead\s*·\s*/i, '').trim(),
      referrer_name: meta.referrer_name || '',
      referrer_phone: normPhone10(meta.referrer_phone || ''),
      customer_name: meta.customer_name || row.name || '',
      customer_phone: normPhone10(meta.customer_phone || row.phone || ''),
      furniture_needed: meta.furniture_needed || 'फ़र्नीचर',
      city_area: meta.city_area || '',
      notes: meta.notes || '',
      conversion_status: meta.conversion_status || 'pending',
      payout_status: meta.payout_status || 'unpaid',
      reward_amount: Number(meta.reward_amount) || 0,
      payout_mode: meta.payout_mode || '',
      admin_note: meta.admin_note || '',
      created_at: row.created_at,
    };
  } catch { return null; }
}

async function syncPublicLeadStatuses(list) {
  try {
    const grouped = {};
    for (const l of list) {
      const ph = normPhone10(l.referrer_phone);
      if (!/^[6-9][0-9]{9}$/.test(ph)) continue;
      const h = await hashRefPhone(ph);
      (grouped[h] = grouped[h] || []).push({
        referral_code: l.referral_code,
        customer_name: maskCustName(l.customer_name),
        furniture_needed: l.furniture_needed,
        city_area: l.city_area || '',
        conversion_status: l.conversion_status || 'pending',
        payout_status: l.payout_status || 'unpaid',
        reward_amount: Number(l.reward_amount) || 0,
        payout_mode: l.payout_mode || '',
        admin_note: l.admin_note || '',
        created_at: l.created_at,
      });
    }
    await sb.from('site_settings').upsert({ key: 'referral_lead_statuses', value: grouped }, { onConflict: 'key' });
  } catch (err) { console.warn('Could not sync public referral statuses:', err); }
}

function refShell() {
  rs.innerHTML = `<div class="panel-head"><div><div class="kicker">${T('OFFERS · REFERRALS', 'ऑफ़र · रेफ़रल')}</div><h2>🤝 ${T('Referrals', 'रेफ़रल')}</h2></div>
      <div class="pic-head-actions"><a class="secondary-btn" href="../refer.html" target="_blank" rel="noopener">↗ ${T('Open Referral Form', 'रेफ़रल फ़ॉर्म खोलें')}</a><button type="button" class="secondary-btn" id="rf-refresh">🔄 ${T('Refresh', 'ताज़ा करें')}</button></div></div>

    <div class="rf-sec-head">
      <h3>📋 ${T('Submitted Customer Referrals', 'ग्राहकों के आए हुए रेफ़रल')}</h3>
      <p class="subtle">${T('Referrers submit buyer details on /refer.html to get a referral code and track status by phone. Mark each lead Converted (Paid or Unpaid) or Not Converted.', 'रेफ़र करने वाले /refer.html पर ग्राहक की जानकारी भरकर कोड पाते हैं और मोबाइल से स्थिति देखते हैं। यहाँ हर रेफ़रल को कन्वर्ट (इनाम दिया / बाक़ी) या कन्वर्ट नहीं हुआ चिह्नित करें।')}</p>
    </div>
    <div class="cu-stats" id="rfl-stats"></div>
    <div class="page-tools"><input type="search" id="rfl-q" placeholder="🔎 Code, referrer, customer, phone / कोड, नाम, मोबाइल"><span class="count" id="rfl-count"></span></div>
    <div class="cu-chips" id="rfl-chips">${[
      ['all', 'All', 'सभी'],
      ['pending', '⏳ Pending', '⏳ विचाराधीन'],
      ['unpaid', '✅ Converted · Unpaid', '✅ कन्वर्ट · इनाम बाक़ी'],
      ['paid', '💚 Converted · Paid', '💚 कन्वर्ट · इनाम दिया'],
      ['not_converted', '❌ Not Converted', '❌ कन्वर्ट नहीं हुआ'],
    ].map(([k, en, hi]) => `<button type="button" data-lf="${k}" class="${k === lFilter ? 'on' : ''}">${T(en, hi)}</button>`).join('')}</div>
    <div id="rfl-list" class="cu-list"></div>

    <details class="rf-codes-fold">
      <summary>🔑 ${T('Permanent Referral Codes (Team & Order-based)', 'स्थायी रेफ़रल कोड (टीम व ऑर्डर वाले)')}</summary>
      <div class="rf-codes-body">
        <div class="cu-stats" id="rf-stats"></div>
        <form class="cu-add" id="rf-form" novalidate>
          <input name="name" maxlength="120" placeholder="Name / नाम" required><input name="phone" maxlength="10" inputmode="numeric" placeholder="Mobile / मोबाइल">
          <select name="type"><option value="customer">🙋 ${T('Customer', 'ग्राहक')}</option><option value="md">👔 MD</option><option value="carpenter">🔨 ${T('Carpenter (no app login)', 'कारीगर (बिना लॉगिन)')}</option></select>
          <button type="submit" class="primary-btn">➕ ${T('Make referral code', 'रेफ़रल कोड बनाएँ')}</button><p class="message" id="rf-msg"></p>
        </form>
        <div class="page-tools"><input type="search" id="rf-q" placeholder="🔎 Code, name, mobile / कोड, नाम, मोबाइल"><span class="count" id="rf-count"></span></div>
        <div class="cu-chips" id="rf-chips">${[['all', 'All', 'सभी'], ['due', 'Reward due', 'इनाम बाक़ी'], ['customer', 'Customers', 'ग्राहक'], ['md', 'MD', 'MD'], ['carpenter', 'Carpenters', 'कारीगर'], ['off', 'Off', 'बंद']].map(([k, en, hi]) => `<button type="button" data-f="${k}" class="${k === rFilter ? 'on' : ''}">${T(en, hi)}</button>`).join('')}</div>
        <div id="rf-list" class="cu-list"></div>
      </div>
    </details>`;
  rs.querySelector('#rf-refresh').addEventListener('click', loadRefs);
  rs.querySelector('#rfl-q').addEventListener('input', renderLeads);
  rs.querySelectorAll('#rfl-chips [data-lf]').forEach((b) => b.addEventListener('click', () => { lFilter = b.dataset.lf; rs.querySelectorAll('#rfl-chips [data-lf]').forEach((x) => x.classList.toggle('on', x === b)); renderLeads(); }));
  rs.querySelector('#rf-q').addEventListener('input', renderRefs);
  rs.querySelectorAll('#rf-chips [data-f]').forEach((b) => b.addEventListener('click', () => { rFilter = b.dataset.f; rs.querySelectorAll('#rf-chips [data-f]').forEach((x) => x.classList.toggle('on', x === b)); renderRefs(); }));
  rs.querySelector('#rf-form').addEventListener('submit', async (e) => {
    e.preventDefault(); const f = e.target; const m = rs.querySelector('#rf-msg');
    const { data, error } = await sb.rpc('referral_admin_create', { p_name: f.name.value, p_phone: f.phone.value || null, p_type: f.type.value });
    if (error || !data?.ok) { m.textContent = '⚠️ ' + bad(error, data); return; }
    m.textContent = `✅ ${data.code}`; f.reset(); loadRefs();
  });
}

function leadBadgeHtml(l) {
  if (l.conversion_status === 'converted' && l.payout_status === 'paid') {
    return `<span class="pp ok">💚 ${T('Converted · Paid', 'कन्वर्ट · इनाम दिया')}${l.reward_amount ? ' (' + rupee(l.reward_amount) + ')' : ''}</span>`;
  }
  if (l.conversion_status === 'converted') {
    return `<span class="pp info">✅ ${T('Converted · Unpaid', 'कन्वर्ट · इनाम बाक़ी')}${l.reward_amount ? ' (' + rupee(l.reward_amount) + ')' : ''}</span>`;
  }
  if (l.conversion_status === 'not_converted') {
    return `<span class="pp warn">❌ ${T('Not Converted', 'कन्वर्ट नहीं हुआ')}</span>`;
  }
  return `<span class="pp muted">⏳ ${T('Pending', 'विचाराधीन')}</span>`;
}

async function updateLeadStatus(lead, opts) {
  const conv = opts.conversion_status;
  const pay = conv === 'converted' && opts.payout_status === 'paid' ? 'paid' : 'unpaid';
  const reward = conv === 'converted' ? Math.max(0, Math.round(Number(opts.reward_amount) || 0)) : 0;
  const mode = pay === 'paid' && ['cash', 'upi'].includes(opts.payout_mode) ? opts.payout_mode : null;
  const note = String(opts.admin_note ?? lead.admin_note ?? '').trim().slice(0, 300);
  const addCashbook = !!opts.add_cashbook;

  if (lead._source === 'table') {
    const { data, error } = await sb.rpc('referral_lead_admin_update', {
      p_id: lead.id,
      p_conversion_status: conv,
      p_payout_status: pay,
      p_reward_amount: reward,
      p_payout_mode: mode,
      p_admin_note: note || null,
      p_add_cashbook: addCashbook,
    });
    if (error || !data?.ok) { alert('Could not update referral: ' + bad(error, data)); return; }
  } else {
    const meta = {
      v: 1,
      referral_code: lead.referral_code,
      referrer_name: lead.referrer_name,
      referrer_phone: lead.referrer_phone,
      customer_name: lead.customer_name,
      customer_phone: lead.customer_phone,
      furniture_needed: lead.furniture_needed,
      city_area: lead.city_area || '',
      notes: lead.notes || '',
      conversion_status: conv,
      payout_status: pay,
      reward_amount: reward,
      payout_mode: mode || '',
      admin_note: note,
    };
    const inqStatus = conv === 'converted' ? 'closed' : conv === 'not_converted' ? 'closed' : 'new';
    const nextReq = `${lead._readable || ''}\n[REF_DATA]${JSON.stringify(meta)}`;
    const { error } = await sb.from('custom_inquiries').update({ status: inqStatus, requirements: nextReq }).eq('id', lead.id);
    if (error) { alert('Could not update referral: ' + error.message); return; }

    if (addCashbook && pay === 'paid' && lead.payout_status !== 'paid' && reward > 0) {
      const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
      await sb.from('shop_cashbook').insert({
        entry_date: today,
        direction: 'out',
        category: 'रेफ़रल इनाम',
        amount: reward,
        mode: mode || 'cash',
        party: (lead.referrer_name || 'Referrer').slice(0, 120),
        note: (`रेफ़रल कोड ${lead.referral_code} · ग्राहक: ${lead.customer_name}${note ? ' · ' + note : ''}`).slice(0, 300),
      });
    }
  }

  // Update local Express mirror if present
  try {
    fetch(`/api/referral-leads/${encodeURIComponent(lead.referral_code)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ conversion_status: conv, payout_status: pay, reward_amount: reward, payout_mode: mode || '', admin_note: note }),
    }).catch(() => {});
  } catch {}

  await loadLeads();
}

function renderLeads() {
  const q = (rs.querySelector('#rfl-q')?.value || '').trim().toLowerCase();
  const cPending = leads.filter((l) => l.conversion_status === 'pending').length;
  const cUnpaid = leads.filter((l) => l.conversion_status === 'converted' && l.payout_status !== 'paid').length;
  const cPaid = leads.filter((l) => l.conversion_status === 'converted' && l.payout_status === 'paid');
  const cLost = leads.filter((l) => l.conversion_status === 'not_converted').length;
  const sumPaid = cPaid.reduce((s, l) => s + (Number(l.reward_amount) || 0), 0);

  rs.querySelector('#rfl-stats').innerHTML = [
    ['📋', leads.length, 'Total Leads', 'कुल रेफ़रल'],
    ['⏳', cPending, 'Pending', 'विचाराधीन'],
    ['✅', cUnpaid, 'Converted · Unpaid', 'कन्वर्ट · बाक़ी'],
    ['💚', cPaid.length, 'Converted · Paid', 'कन्वर्ट · दिया'],
    ['❌', cLost, 'Not Converted', 'नहीं बिका'],
    ['💵', rupee(sumPaid), 'Reward Paid', 'कुल इनाम दिया'],
  ].map(([ic, v, en, hi]) => `<div><span>${ic}</span><b>${v}</b><small>${T(en, hi)}</small></div>`).join('');

  const rows = leads.filter((l) => {
    if (lFilter === 'pending' && l.conversion_status !== 'pending') return false;
    if (lFilter === 'unpaid' && !(l.conversion_status === 'converted' && l.payout_status !== 'paid')) return false;
    if (lFilter === 'paid' && !(l.conversion_status === 'converted' && l.payout_status === 'paid')) return false;
    if (lFilter === 'not_converted' && l.conversion_status !== 'not_converted') return false;
    if (q && ![l.referral_code, l.referrer_name, l.referrer_phone, l.customer_name, l.customer_phone, l.furniture_needed, l.city_area].join(' ').toLowerCase().includes(q)) return false;
    return true;
  });

  rs.querySelector('#rfl-count').innerHTML = T(`${rows.length} of ${leads.length}`, `${leads.length} में से ${rows.length}`);
  const list = rs.querySelector('#rfl-list');
  list.innerHTML = rows.length ? rows.map((l) => `
    <article class="cu-card rfl-card">
      <div class="cu-top">
        <div>
          <b class="cp-code" data-noi18n>${esc(l.referral_code)}</b> ${leadBadgeHtml(l)}
          <div class="rfl-people" data-noi18n>
            <span><b>${T('Customer', 'ग्राहक')}:</b> ${esc(l.customer_name)} · 📱 <a href="tel:+91${esc(l.customer_phone)}">${esc(l.customer_phone)}</a> · ${esc(l.furniture_needed)}${l.city_area ? ' · ' + esc(l.city_area) : ''}</span>
            <span><b>${T('Referred by', 'रेफ़रर')}:</b> ${esc(l.referrer_name)} · 📱 <a href="tel:+91${esc(l.referrer_phone)}">${esc(l.referrer_phone)}</a></span>
          </div>
          ${l.notes ? `<p class="cu-note" data-noi18n>📝 ${esc(l.notes)}</p>` : ''}
          ${l.admin_note ? `<p class="cu-note rfl-anote" data-noi18n>🏷️ ${esc(l.admin_note)}</p>` : ''}
        </div>
        <div class="cu-money">
          <small>${dshort(l.created_at)}</small>
          ${l.conversion_status === 'converted' && l.reward_amount ? `<b>${rupee(l.reward_amount)}</b><small>${l.payout_status === 'paid' ? (l.payout_mode ? l.payout_mode.toUpperCase() + ' · Paid' : 'Paid') : 'Unpaid'}</small>` : ''}
        </div>
      </div>
      <div class="cu-actions">
        ${!(l.conversion_status === 'converted' && l.payout_status === 'paid') ? `<button type="button" class="primary-btn" data-lpayopen="${esc(l.id)}">💵 ${T('Converted · Mark Paid', 'कन्वर्ट · इनाम दिया')}</button>` : ''}
        ${!(l.conversion_status === 'converted' && l.payout_status !== 'paid') ? `<button type="button" class="secondary-btn" data-lconv="${esc(l.id)}">✅ ${T('Converted · Unpaid', 'कन्वर्ट · इनाम बाक़ी')}</button>` : ''}
        ${l.conversion_status !== 'not_converted' ? `<button type="button" class="secondary-btn del-btn" data-llost="${esc(l.id)}">❌ ${T('Not Converted', 'कन्वर्ट नहीं हुआ')}</button>` : ''}
        ${l.conversion_status !== 'pending' ? `<button type="button" class="secondary-btn" data-lpend="${esc(l.id)}">↩️ ${T('Pending', 'विचाराधीन')}</button>` : ''}
        <a class="secondary-btn" target="_blank" rel="noopener" href="https://wa.me/91${esc(l.customer_phone)}?text=${encodeURIComponent(`नमस्ते ${l.customer_name} जी 🙏 रुद्र फ़र्नीचर मार्ट (शाहपुर बदलापुर, जौनपुर) से बात कर रहे हैं। ${l.referrer_name} जी ने आपको ${l.furniture_needed} के लिए रेफ़र किया है (कोड: ${l.referral_code}) — ₹5,000+ ख़रीद पर ₹500 छूट मिलेगी।`)}">💬 ${T('WhatsApp Buyer', 'ग्राहक को WhatsApp')}</a>
        <a class="secondary-btn" target="_blank" rel="noopener" href="https://wa.me/91${esc(l.referrer_phone)}?text=${encodeURIComponent(`नमस्ते ${l.referrer_name} जी 🙏 आपके रेफ़रल कोड ${l.referral_code} (${l.customer_name}) की ताज़ा स्थिति आप rudrafurnituremart.com/refer.html#track पर देख सकते हैं।`)}">💬 ${T('WhatsApp Referrer', 'रेफ़रर को WhatsApp')}</a>
      </div>
      <form class="rf-pay" data-lpayform="${esc(l.id)}" hidden>
        <input name="amount" type="number" min="0" step="1" inputmode="numeric" value="${l.reward_amount || 500}" placeholder="Reward ₹" required>
        <select name="mode"><option value="cash">💵 ${T('Cash', 'नकद')}</option><option value="upi">📱 UPI</option></select>
        <input name="note" maxlength="200" value="${esc(l.admin_note || '')}" placeholder="Note / नोट (optional)">
        <label class="rfl-cb"><input type="checkbox" name="cashbook" checked> ${T('Add to cash book', 'हिसाब में जोड़ें')}</label>
        <button type="submit" class="primary-btn">✔ ${T('Save as Paid', 'इनाम दिया सेव करें')}</button>
      </form>
    </article>
  `).join('') : `<p class="subtle">${T('No customer referral leads yet. Share rudrafurnituremart.com/refer.html so referrers can submit buyer details.', 'अभी कोई ग्राहक रेफ़रल नहीं आया है।')}</p>`;

  const byId = (id) => leads.find((x) => x.id === id);
  list.querySelectorAll('[data-lpayopen]').forEach((b) => b.addEventListener('click', () => {
    const f = list.querySelector(`[data-lpayform="${b.dataset.lpayopen}"]`);
    if (f) { f.hidden = !f.hidden; if (!f.hidden) f.amount.focus(); }
  }));
  list.querySelectorAll('[data-lpayform]').forEach((f) => f.addEventListener('submit', async (e) => {
    e.preventDefault();
    const l = byId(f.dataset.lpayform);
    if (!l) return;
    await updateLeadStatus(l, {
      conversion_status: 'converted',
      payout_status: 'paid',
      reward_amount: Number(f.amount.value) || 0,
      payout_mode: f.mode.value,
      admin_note: f.note.value,
      add_cashbook: f.cashbook.checked,
    });
  }));
  list.querySelectorAll('[data-lconv]').forEach((b) => b.addEventListener('click', async () => {
    const l = byId(b.dataset.lconv);
    if (!l) return;
    const amtStr = window.prompt(`Mark ${l.referral_code} (${l.customer_name}) as Converted (Unpaid).\nReward amount (₹) to show as pending:`, String(l.reward_amount || 500));
    if (amtStr === null) return;
    await updateLeadStatus(l, { conversion_status: 'converted', payout_status: 'unpaid', reward_amount: Number(amtStr) || 0 });
  }));
  list.querySelectorAll('[data-llost]').forEach((b) => b.addEventListener('click', async () => {
    const l = byId(b.dataset.llost);
    if (!l) return;
    const reason = window.prompt(`Mark ${l.referral_code} (${l.customer_name}) as Not Converted?\nOptional note for referrer (leave blank for none):`, l.admin_note || '');
    if (reason === null) return;
    await updateLeadStatus(l, { conversion_status: 'not_converted', payout_status: 'unpaid', reward_amount: 0, admin_note: reason });
  }));
  list.querySelectorAll('[data-lpend]').forEach((b) => b.addEventListener('click', async () => {
    const l = byId(b.dataset.lpend);
    if (!l) return;
    await updateLeadStatus(l, { conversion_status: 'pending', payout_status: 'unpaid', reward_amount: 0 });
  }));
}

async function loadLeads() {
  const map = new Map();
  // 1) Try native referral_leads table RPC
  const rpc = await sb.rpc('referral_lead_admin_list');
  if (!rpc.error && Array.isArray(rpc.data)) {
    leadsSource = 'table';
    rpc.data.forEach((x) => map.set(x.referral_code, { ...x, _source: 'table' }));
  }
  // 2) Also load any leads submitted via custom_inquiries fallback
  const inq = await sb.from('custom_inquiries').select('id,name,phone,furniture_type,requirements,status,created_at').ilike('furniture_type', 'Referral Lead%').order('created_at', { ascending: false }).limit(200);
  if (!inq.error && Array.isArray(inq.data)) {
    inq.data.forEach((row) => {
      const parsed = parseLeadFromInquiry(row);
      if (parsed && !map.has(parsed.referral_code)) map.set(parsed.referral_code, parsed);
    });
  }
  leads = [...map.values()].sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0));
  renderLeads();
  if (leads.length) syncPublicLeadStatuses(leads);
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
        <select name="mode"><option value="cash">💵 ${T('Cash', 'नकद')}</option><option value="upi">📱 UPI</option></select>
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
  const [{ data, error }, { data: own }] = await Promise.all([sb.rpc('referral_admin_list'), sb.rpc('is_owner'), loadLeads()]);
  isOwner = !!own;
  if (error) { rs.querySelector('#rf-list').innerHTML = `<p class="message">⚠️ ${esc(error.message)}</p>`; return; }
  refs = data || []; renderRefs();
}

// Build once; load data whenever the page is opened
if (cs) couponShell();
if (rs) refShell();
let last = '';
function onPage() {
  const dash = document.getElementById('dashboard');
  if (dash?.hidden) return;
  const p = document.body.dataset.page; if (p === last) return; last = p;
  if (p === 'coupons') loadCoupons(); else if (p === 'referrals') loadRefs();
}
new MutationObserver(onPage).observe(document.body, { attributes: true, attributeFilter: ['data-page'] });
const dashEl = document.getElementById('dashboard');
if (dashEl) new MutationObserver(onPage).observe(dashEl, { attributes: true, attributeFilter: ['hidden'] });
onPage();

