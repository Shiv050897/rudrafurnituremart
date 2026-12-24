// Rudra Management — Customer ID helpers & Multi-Person Running Khata / Dues Ledger
// Supports unlimited persons, unlimited repeated purchases, installments/payments,
// previous dues, and repeated borrowings with reasons & custom dates, running balance
// after every transaction, cashbook sync, WhatsApp statement, and fresh order + bill flow.

const KHATA_KEY = 'shop_khata_ledger_v1';
const KHATA_CACHE = 'rfm-khata-cache-v1';
const CUST_ID_RE = /\[CUST_ID:(RFM-C-[A-Z0-9-]+)\]/i;

const DAY_HI_SHORT = ['रवि', 'सोम', 'मंगल', 'बुध', 'गुरु', 'शुक्र', 'शनि'];
const MODE_HI = { cash: 'नकद', upi: 'UPI', bank: 'बैंक' };
const MODE_IC = { cash: '💵', upi: '📱', bank: '🏦' };

const ENTRY_TYPES = {
  borrow:   { ic: '💸', hi: 'उधार / कर्ज़ लिया', short: 'उधार', en: 'Borrow', sign: 1, cls: 'is-borrow', askReason: 'किस कारण / काम के लिए उधार लिया? / Reason for borrowing *' },
  purchase: { ic: '🛒', hi: 'ख़रीद / सामान लिया', short: 'ख़रीद', en: 'Purchase', sign: 1, cls: 'is-purch', askReason: 'क्या सामान ख़रीदा? / Items purchased (e.g. पलंग 6x6, मेज़)' },
  payment:  { ic: '💵', hi: 'किस्त / पैसा मिला', short: 'किस्त', en: 'Installment / Paid', sign: -1, cls: 'is-pay', askReason: 'UTR / नोट (वैकल्पिक) / Note or UTR (optional)' },
  due:      { ic: '⏳', hi: 'बक़ाया जोड़ा', short: 'बक़ाया', en: 'Due added', sign: 1, cls: 'is-due', askReason: 'किस बात का बक़ाया? / Details of due' },
};

function cleanPhone10(v) {
  const d = String(v || '').replace(/\D/g, '').slice(-10);
  return /^[6-9]\d{9}$/.test(d) ? d : '';
}

function hash6(str) {
  let h = 2166136261;
  const s = String(str || '').toLowerCase().trim();
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36).toUpperCase().padStart(6, '0').slice(0, 6);
}

export function makeCustomerId(phone, name, email) {
  const ph = cleanPhone10(phone);
  if (ph) return `RFM-C-${ph.slice(-6)}`;
  const seed = String(email || '').trim().toLowerCase() || String(name || '').trim().toLowerCase() || 'WALKIN';
  return `RFM-C-${hash6(seed)}`;
}

export function extractCustomerId(o) {
  if (!o) return '';
  if (o.customer_id && /^RFM-C-[A-Z0-9-]+$/i.test(String(o.customer_id).trim())) {
    return String(o.customer_id).trim().toUpperCase();
  }
  const src = String(o.internal_notes || o.notes || '');
  const m = src.match(CUST_ID_RE);
  if (m) return m[1].toUpperCase();
  const nm = o.customer_name || o.name || '';
  const ph = cleanPhone10(o.phone);
  if (!ph && !nm && !o.email) return '';
  return makeCustomerId(ph, nm, o.email);
}

export function stripCustomerIdTag(text) {
  return String(text || '')
    .replace(/\s*\[CUST_ID:RFM-C-[A-Z0-9-]+\]\s*/gi, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

export function upsertCustomerIdTag(text, cid) {
  const clean = stripCustomerIdTag(text);
  const validCid = /^RFM-C-[A-Z0-9-]+$/i.test(String(cid || '').trim())
    ? String(cid).trim().toUpperCase()
    : '';
  if (!validCid) return clean || null;
  return clean ? `${clean}\n[CUST_ID:${validCid}]` : `[CUST_ID:${validCid}]`;
}

function genId(prefix) {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

function normalizeLedger(raw) {
  let obj = raw;
  if (typeof obj === 'string') {
    try { obj = JSON.parse(obj); } catch { obj = null; }
  }
  const persons = Array.isArray(obj?.persons) ? obj.persons : [];
  const entries = Array.isArray(obj?.entries) ? obj.entries : [];
  return {
    persons: persons.map((p) => ({
      id: String(p.id || genId('kp')),
      customer_id: String(p.customer_id || makeCustomerId(p.phone, p.name, p.email)).toUpperCase(),
      name: String(p.name || '').trim(),
      phone: cleanPhone10(p.phone),
      email: String(p.email || '').trim(),
      city: String(p.city || '').trim(),
      address: String(p.address || '').trim(),
      pincode: String(p.pincode || '').trim(),
      note: String(p.note || '').trim(),
      created_at: p.created_at || new Date().toISOString(),
    })).filter((p) => p.name),
    entries: entries.map((e) => ({
      id: String(e.id || genId('ke')),
      person_id: String(e.person_id || ''),
      type: ENTRY_TYPES[e.type] ? e.type : 'due',
      amount: Math.max(0, Math.round(Number(e.amount) || 0)),
      date: /^\d{4}-\d{2}-\d{2}$/.test(String(e.date || '')) ? String(e.date) : new Date().toISOString().slice(0, 10),
      reason: String(e.reason || '').trim(),
      mode: MODE_HI[e.mode] ? e.mode : 'cash',
      note: String(e.note || '').trim(),
      order_number: String(e.order_number || '').trim(),
      synced_cashbook: !!e.synced_cashbook,
      created_at: e.created_at || new Date().toISOString(),
      updated_at: e.updated_at || null,
    })).filter((e) => e.person_id && e.amount > 0),
    updated_at: obj?.updated_at || new Date().toISOString(),
  };
}

function computePersonStats(personId, entries) {
  const list = entries
    .filter((e) => e.person_id === personId)
    .sort((a, b) => a.date.localeCompare(b.date) || String(a.created_at).localeCompare(String(b.created_at)) || a.id.localeCompare(b.id));
  let purchased = 0;
  let borrowed = 0;
  let dues = 0;
  let paid = 0;
  let running = 0;
  const typeCounts = { borrow: 0, purchase: 0, payment: 0, due: 0 };
  const rows = list.map((e) => {
    const meta = ENTRY_TYPES[e.type] || ENTRY_TYPES.due;
    if (e.type === 'purchase') purchased += e.amount;
    else if (e.type === 'borrow') borrowed += e.amount;
    else if (e.type === 'due') dues += e.amount;
    else if (e.type === 'payment') paid += e.amount;
    typeCounts[e.type] = (typeCounts[e.type] || 0) + 1;
    running += meta.sign * e.amount;
    return { ...e, type_seq: typeCounts[e.type], running_after: running };
  });
  const lastDate = rows.length ? rows[rows.length - 1].date : '';
  return {
    purchased,
    borrowed,
    dues,
    paid,
    typeCounts,
    totalDebit: purchased + borrowed + dues,
    balance: running,
    count: rows.length,
    lastDate,
    rows,
  };
}

export function createKhataModule(ctx) {
  const {
    supabase, $, esc, rupee, hiDate, todayISO, toast, msg, friendly,
    isOwner, showTab, startFreshOrderForCustomer, editOrder,
  } = ctx;

  let ledger = { persons: [], entries: [], updated_at: null };
  let loadedOnce = false;
  let activePersonId = null;
  let filterMode = 'all'; // 'all' | 'due' | 'clear'
  let searchQuery = '';
  let sortNewestFirst = true;
  let activeTxType = null; // null | 'borrow' | 'payment' | 'purchase' | 'due'
  let editingEntryId = null;
  let editingPerson = false;
  let showAddPersonForm = false;
  let showImportCustomerBox = false;
  let importSearchSeq = 0;
  let importSearchTimer = null;
  let personOrdersCache = new Map();

  function readLocalCache() {
    try {
      const raw = localStorage.getItem(KHATA_CACHE);
      if (raw) return normalizeLedger(JSON.parse(raw));
    } catch { /* ignore */ }
    return null;
  }

  function writeLocalCache(data) {
    try { localStorage.setItem(KHATA_CACHE, JSON.stringify(data)); } catch { /* ignore */ }
  }

  async function fetchLedger(force = false) {
    if (!force && loadedOnce) return ledger;
    const cached = readLocalCache();
    if (cached && !loadedOnce) ledger = cached;
    const { data, error } = await supabase
      .from('site_settings')
      .select('value')
      .eq('key', KHATA_KEY)
      .maybeSingle();
    if (!error && data?.value) {
      ledger = normalizeLedger(data.value);
      writeLocalCache(ledger);
    } else if (!cached) {
      ledger = normalizeLedger({ persons: [], entries: [] });
    }
    loadedOnce = true;
    return ledger;
  }

  async function saveLedger() {
    ledger.updated_at = new Date().toISOString();
    writeLocalCache(ledger);
    const { error } = await supabase
      .from('site_settings')
      .upsert({ key: KHATA_KEY, value: ledger }, { onConflict: 'key' });
    if (error) {
      toast('⚠️ सर्वर पर सेव नहीं हुआ: ' + friendly(error));
      return false;
    }
    return true;
  }

  function fmtDateWithDay(iso) {
    if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return '—';
    const d = new Date(iso + 'T12:00:00');
    const dow = isNaN(d.getTime()) ? '' : DAY_HI_SHORT[d.getDay()];
    return `${hiDate(iso)} ${iso.slice(0, 4)}${dow ? ` (${dow})` : ''}`;
  }

  function renderLinkedOrdersSlot(person) {
    const slot = $('#kh-linked-orders-slot');
    if (!slot || !person) return;
    const linkedOrders = personOrdersCache.get(person.id) || [];
    if (!linkedOrders.length) {
      slot.innerHTML = '';
      return;
    }
    slot.innerHTML = `
      <details class="card kh-orders-fold">
        <summary><b>🛒 इस ग्राहक के बिल / ऑर्डर (${linkedOrders.length})</b> <small>Past orders &amp; bills for ${esc(person.customer_id)}</small></summary>
        <div class="kh-ord-list">
          ${linkedOrders.map((o) => {
            const oPaid = (o.customer_payment_submissions || []).filter((p) => p.status === 'verified').reduce((s, p) => s + Number(p.amount || 0), 0);
            const oBal = Math.max(0, Number(o.total || 0) - oPaid);
            const its = (o.order_items || []).map((i) => `${i.product_name} × ${i.quantity}`).join(', ');
            return `<div class="kh-ord-row">
              <div>
                <b>🆔 #${esc(o.order_number)} · 📅 ${hiDate(String(o.created_at || '').slice(0, 10))}</b>
                <small>${its ? esc(its) : 'ऑर्डर आइटम'}</small>
                <small>कुल ${rupee(o.total)} · मिला ${rupee(oPaid)} · <b>${oBal > 0.009 ? `बाक़ी ${rupee(oBal)}` : '✅ पूरा'}</b></small>
              </div>
              <button type="button" class="btn btn-soft small" data-kh-open-ord="${o.id}">📋 खोलें</button>
            </div>`;
          }).join('')}
        </div>
      </details>`;
    slot.querySelectorAll('[data-kh-open-ord]').forEach((b) => b.addEventListener('click', () => {
      editOrder(b.dataset.khOpenOrd, { expandEdit: false });
    }));
  }

  async function fetchLinkedOrdersForPerson(person) {
    if (!person) return [];
    const key = person.id;
    const cid = person.customer_id;
    const ph = cleanPhone10(person.phone);
    const filters = [];
    if (ph) filters.push(`phone.eq.${ph}`);
    if (cid) filters.push(`internal_notes.ilike.%[CUST_ID:${cid}]%`);
    if (!filters.length && person.name) {
      const cleanNm = person.name.replace(/[%,()]/g, '');
      if (cleanNm.length >= 2) filters.push(`customer_name.ilike.%${cleanNm}%`);
    }
    if (!filters.length) return [];
    const { data, error } = await supabase
      .from('orders')
      .select('id,order_number,customer_name,phone,total,payment_status,status,created_at,internal_notes,order_items(product_name,quantity),customer_payment_submissions(amount,status)')
      .or(filters.join(','))
      .order('created_at', { ascending: false })
      .limit(15);
    if (error) return [];
    const matched = (data || []).filter((o) => {
      if (ph && cleanPhone10(o.phone) === ph) return true;
      if (cid && extractCustomerId(o) === cid) return true;
      return !ph && String(o.customer_name || '').trim().toLowerCase() === person.name.toLowerCase();
    });
    personOrdersCache.set(key, matched);
    return matched;
  }

  function renderDashboard() {
    const root = $('#khata-root');
    if (!root) return;

    const enriched = ledger.persons.map((p) => ({
      person: p,
      stats: computePersonStats(p.id, ledger.entries),
    }));

    const totPersons = enriched.length;
    const totDue = enriched.reduce((s, x) => s + Math.max(0, x.stats.balance), 0);
    const totDebit = enriched.reduce((s, x) => s + x.stats.totalDebit, 0);
    const totPaid = enriched.reduce((s, x) => s + x.stats.paid, 0);

    const q = searchQuery.trim().toLowerCase();
    const filtered = enriched
      .filter(({ person: p, stats: st }) => {
        if (filterMode === 'due' && !(st.balance > 0)) return false;
        if (filterMode === 'clear' && st.balance > 0) return false;
        if (!q) return true;
        return [p.name, p.phone, p.customer_id, p.city, p.address, p.note]
          .some((v) => String(v || '').toLowerCase().includes(q));
      })
      .sort((a, b) => {
        if ((b.stats.balance > 0) !== (a.stats.balance > 0)) return (b.stats.balance > 0 ? 1 : 0) - (a.stats.balance > 0 ? 1 : 0);
        const da = a.stats.lastDate || a.person.created_at || '';
        const db = b.stats.lastDate || b.person.created_at || '';
        return db.localeCompare(da);
      });

    root.innerHTML = `
      <div class="head kh-head">
        <div>
          <h1>📒 खाता / उधार बही <small class="en">Multi-Person Khata, Dues &amp; Repeat Borrowing</small></h1>
        </div>
        <div class="head-actions">
          <button type="button" class="btn btn-soft small" id="kh-refresh">🔄 ताज़ा<small>Refresh</small></button>
        </div>
      </div>

      <div class="kh-kpis">
        <div class="kh-kpi is-due"><span>⚖️ कुल लेना बाक़ी <small>Total Remaining</small></span><b>${rupee(totDue)}</b></div>
        <div class="kh-kpi is-people"><span>👥 कुल लोग <small>Total Persons</small></span><b>${totPersons}</b></div>
        <div class="kh-kpi is-debit"><span>🛒+💸 कुल ख़रीद व उधार <small>Total Debits</small></span><b>${rupee(totDebit)}</b></div>
        <div class="kh-kpi is-paid"><span>💵 कुल जमा / किस्तें <small>Total Paid</small></span><b>${rupee(totPaid)}</b></div>
      </div>

      <div class="kh-top-actions">
        <button type="button" class="btn btn-main kh-big-cta" id="kh-toggle-add">
          <span>${showAddPersonForm ? '✖ फ़ॉर्म बंद करें' : '➕ नया व्यक्ति / उधार जोड़ें'}</span>
          <small>${showAddPersonForm ? 'Close form' : 'Add person or new borrow'}</small>
        </button>
        <button type="button" class="btn btn-soft kh-big-cta" id="kh-toggle-import">
          <span>${showImportCustomerBox ? '✖ खोज बंद करें' : '🔎 पुराने ग्राहक से जोड़ें'}</span>
          <small>${showImportCustomerBox ? 'Close search' : 'Pick by Customer ID / Name'}</small>
        </button>
      </div>

      <div class="card kh-form-card" id="kh-add-box" ${showAddPersonForm ? '' : 'hidden'}>
        <h2>➕ नया व्यक्ति या पुराने व्यक्ति का नया उधार जोड़ें <small class="en">Add new person (or append new borrow/purchase if already exists)</small></h2>
        <form id="kh-add-person-form" class="form" novalidate>
          <div class="ob-grid2">
            <label class="ob-fld">👤 पूरा नाम * <small>Full Name</small><input name="name" maxlength="120" required autocomplete="off" placeholder="जैसे: सुरेश यादव"></label>
            <label class="ob-fld">📱 मोबाइल <small>Optional · ज़रूरी नहीं</small><input name="phone" type="tel" inputmode="numeric" maxlength="10" autocomplete="off" placeholder="10 अंकों का नंबर"></label>
          </div>
          <div class="ob-grid2">
            <label class="ob-fld">📍 शहर / गाँव <small>City / Village</small><input name="city" maxlength="80" autocomplete="off" placeholder="Jaunpur"></label>
            <label class="ob-fld">🏠 पता <small>Address (optional)</small><input name="address" maxlength="200" autocomplete="off" placeholder="गाँव / मोहल्ला"></label>
          </div>
          <label class="ob-fld">📝 नोट <small>Person note (optional)</small><input name="note" maxlength="240" autocomplete="off" placeholder="जैसे: पुराना ग्राहक / रिश्तेदार"></label>
          <div class="kh-open-bal-box">
            <p class="kh-sub-lbl">💰 पहली एंट्री (उधार / ख़रीद / बक़ाया — खाता खुलने के बाद जितनी बार चाहें नया उधार, ख़रीद और किस्तें जोड़ सकते हैं) <small>First entry with date — unlimited repeat borrows &amp; installments inside profile</small></p>
            <div class="ob-grid2">
              <label class="ob-fld">प्रकार <small>Type</small>
                <select name="open_type" class="recv-select">
                  <option value="borrow">💸 उधार / कर्ज़ लिया · Borrowed</option>
                  <option value="purchase">🛒 ख़रीद / सामान · Purchase</option>
                  <option value="due">⏳ पुराना बक़ाया · Previous Due</option>
                </select>
              </label>
              <label class="ob-fld">रक़म ₹ <small>Amount (optional)</small><input name="open_amount" type="number" inputmode="numeric" min="0" step="1" placeholder="0"></label>
            </div>
            <div class="ob-grid2">
              <label class="ob-fld">📅 तारीख़ <small>Date</small><input name="open_date" type="date" value="${todayISO()}"></label>
              <label class="ob-fld">📝 कारण / विवरण <small>Reason / Items</small><input name="open_reason" maxlength="240" autocomplete="off" placeholder="जैसे: घर काम के लिए उधार / 1 पलंग का बक़ाया"></label>
            </div>
          </div>
          <div class="row-btns two">
            <button type="submit" class="btn btn-main">✔ सेव करें व खाता खोलें<small>Save &amp; open Khata</small></button>
            <button type="button" class="btn btn-soft" id="kh-add-cancel">✖ रद्द करें<small>Cancel</small></button>
          </div>
          <p class="msg" id="kh-add-msg" role="status"></p>
        </form>
      </div>

      <div class="card kh-form-card" id="kh-import-box" ${showImportCustomerBox ? '' : 'hidden'}>
        <h2>🔎 पुराने ग्राहक / Customer ID से खाता खोलें <small class="en">Import from existing customers or orders</small></h2>
        <input type="search" id="kh-import-q" class="cu-search" placeholder="🆔 Customer ID (RFM-C-...), Order ID (RFM-...), नाम या मोबाइल लिखें" autocomplete="off">
        <div id="kh-import-results" class="kh-import-results">
          <p class="hint" style="margin:6px 0 0">नाम, मोबाइल या ID के कम से कम 2 अक्षर लिखें।</p>
        </div>
      </div>

      <div class="card kh-filter-bar">
        <input type="search" id="kh-search" class="cu-search" value="${esc(searchQuery)}" placeholder="🔎 नाम, मोबाइल या Customer ID (RFM-C-...) से खोजें / Search person" autocomplete="off">
        <div class="kh-filter-chips" role="group" aria-label="खाता फ़िल्टर">
          <button type="button" data-kf="all" class="${filterMode === 'all' ? 'is-on' : ''}">👥 सभी (${totPersons})</button>
          <button type="button" data-kf="due" class="${filterMode === 'due' ? 'is-on' : ''}">⏳ बाक़ी वाले (${enriched.filter((x) => x.stats.balance > 0).length})</button>
          <button type="button" data-kf="clear" class="${filterMode === 'clear' ? 'is-on' : ''}">✅ चुकता (${enriched.filter((x) => x.stats.balance <= 0).length})</button>
        </div>
      </div>

      <div class="list kh-person-list" id="kh-person-list">
        ${filtered.length ? filtered.map(({ person: p, stats: st }, idx) => {
          const balCls = st.balance > 0 ? 'is-due' : st.balance === 0 ? 'is-clear' : 'is-adv';
          const balLbl = st.balance > 0 ? `${rupee(st.balance)}<small>लेना बाक़ी</small>`
            : st.balance === 0 ? '₹0 ✓<small>चुकता</small>'
            : `${rupee(-st.balance)}<small>एडवांस जमा</small>`;
          return `<div class="item kh-pcard" data-nofold>
            <div class="kh-pcard-top" data-kh-open="${esc(p.id)}" role="button" tabindex="0">
              <div class="kh-pcard-who">
                <div class="kh-pcard-title">
                  <span class="row-sno">${idx + 1}</span>
                  <b>${esc(p.name)}</b>
                </div>
                <div class="kh-pcard-meta">
                  <span class="kh-cid-pill">🆔 ${esc(p.customer_id)}</span>
                  ${p.phone ? `<span>📱 ${esc(p.phone)}</span>` : ''}
                  ${p.city ? `<span>📍 ${esc(p.city)}</span>` : ''}
                </div>
              </div>
              <div class="kh-pcard-bal ${balCls}">${balLbl}</div>
            </div>
            <div class="kh-pcard-strip">
              <span>💸 उधार (${st.typeCounts.borrow}) <b>${rupee(st.borrowed)}</b></span>
              <span>🛒 ख़रीद (${st.typeCounts.purchase}) <b>${rupee(st.purchased)}</b></span>
              ${st.dues > 0 ? `<span>⏳ बक़ाया <b>${rupee(st.dues)}</b></span>` : ''}
              <span class="is-ok">💵 किस्त (${st.typeCounts.payment}) <b>${rupee(st.paid)}</b></span>
              <span class="kh-pcard-dt">${st.count ? `${st.count} एंट्री · 📅 ${hiDate(st.lastDate)}` : 'कोई एंट्री नहीं'}</span>
            </div>
            <div class="kh-pcard-btns">
              <button type="button" class="btn btn-main small" data-kh-open="${esc(p.id)}">📂 खाता खोलें<small>Full Ledger</small></button>
              <button type="button" class="btn btn-soft small kh-qbtn-borrow" data-kh-quick="${esc(p.id)}" data-qtype="borrow">💸 नया उधार<small>+Add Borrow</small></button>
              <button type="button" class="btn btn-soft small kh-qbtn-pay" data-kh-quick="${esc(p.id)}" data-qtype="payment">💵 किस्त लें<small>+Installment</small></button>
              <button type="button" class="btn btn-soft small kh-qbtn-purch" data-kh-quick="${esc(p.id)}" data-qtype="purchase">🛒 फिर ख़रीद<small>+Purchase</small></button>
              <button type="button" class="btn btn-soft small kh-qbtn-ord" data-kh-neword="${esc(p.id)}">🆕 नया ऑर्डर<small>Fresh bill</small></button>
            </div>
          </div>`;
        }).join('') : `<div class="empty">${q || filterMode !== 'all'
          ? 'इस खोज / फ़िल्टर में कोई व्यक्ति नहीं मिला।<br><small>No matching persons found.</small>'
          : 'अभी खाते में कोई व्यक्ति नहीं है। ऊपर <b>“➕ नया व्यक्ति / उधार जोड़ें”</b> या <b>“🔎 पुराने ग्राहक से जोड़ें”</b> दबाएँ — जितने चाहें उतने लोगों का खाता रख सकते हैं।<br><small>Add as many persons as you want to track repeated purchases, dues, installments, and borrowings with dates.</small>'}</div>`}
      </div>
    `;

    $('#kh-refresh')?.addEventListener('click', () => loadKhata(true));
    $('#kh-toggle-add')?.addEventListener('click', () => {
      showAddPersonForm = !showAddPersonForm;
      if (showAddPersonForm) showImportCustomerBox = false;
      renderDashboard();
      if (showAddPersonForm) $('#kh-add-person-form [name="name"]')?.focus();
    });
    $('#kh-add-cancel')?.addEventListener('click', () => { showAddPersonForm = false; renderDashboard(); });
    $('#kh-toggle-import')?.addEventListener('click', () => {
      showImportCustomerBox = !showImportCustomerBox;
      if (showImportCustomerBox) showAddPersonForm = false;
      renderDashboard();
      if (showImportCustomerBox) $('#kh-import-q')?.focus();
    });
    $('#kh-search')?.addEventListener('input', (ev) => {
      searchQuery = ev.target.value;
      renderDashboard();
      const inp = $('#kh-search');
      if (inp) { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); }
    });
    root.querySelectorAll('[data-kf]').forEach((b) => b.addEventListener('click', () => {
      filterMode = b.dataset.kf;
      renderDashboard();
    }));

    $('#kh-add-person-form')?.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const f = ev.target;
      const name = f.name.value.trim();
      const rawPhone = f.phone.value.trim();
      const phone = cleanPhone10(rawPhone);
      if (!name) { msg('#kh-add-msg', 'व्यक्ति का नाम लिखें। / Enter person name.'); f.name.focus(); return; }
      if (rawPhone && !phone) { msg('#kh-add-msg', 'मोबाइल 10 अंकों का सही नंबर लिखें या खाली छोड़ दें।'); f.phone.focus(); return; }
      const cid = makeCustomerId(phone, name, '');
      const openAmt = Math.round(Number(f.open_amount.value) || 0);
      const oType = ENTRY_TYPES[f.open_type.value] ? f.open_type.value : 'borrow';
      const oDate = /^\d{4}-\d{2}-\d{2}$/.test(f.open_date.value) ? f.open_date.value : todayISO();
      const oReason = f.open_reason.value.trim();

      const existing = ledger.persons.find((p) =>
        (phone && p.phone === phone)
        || (p.customer_id === cid && p.name.toLowerCase() === name.toLowerCase())
        || (!phone && p.name.toLowerCase() === name.toLowerCase())
      );

      let targetPerson = existing;
      if (!targetPerson) {
        targetPerson = {
          id: genId('kp'),
          customer_id: cid,
          name,
          phone,
          email: '',
          city: f.city.value.trim(),
          address: f.address.value.trim(),
          pincode: '',
          note: f.note.value.trim(),
          created_at: new Date().toISOString(),
        };
        ledger.persons.push(targetPerson);
      }

      if (openAmt > 0) {
        ledger.entries.push({
          id: genId('ke'),
          person_id: targetPerson.id,
          type: oType,
          amount: openAmt,
          date: oDate,
          reason: oReason || (oType === 'due' ? 'पुराना बक़ाया' : oType === 'borrow' ? 'उधार लिया' : 'सामान ख़रीद'),
          mode: 'cash',
          note: '',
          order_number: '',
          synced_cashbook: false,
          created_at: new Date().toISOString(),
          updated_at: null,
        });
      }

      const ok = await saveLedger();
      if (!ok) return;
      showAddPersonForm = false;
      if (existing) {
        toast(openAmt > 0
          ? `✅ ${existing.name} के खाते में नया ${ENTRY_TYPES[oType].short} ${rupee(openAmt)} जुड़ गया`
          : `ℹ️ ${existing.name} का खाता खुल गया — नीचे से नया उधार / ख़रीद / किस्त जोड़ें`);
      } else {
        toast(`✅ ${name} का खाता बन गया (${cid})`);
      }
      openPersonDetail(targetPerson.id, openAmt > 0 ? null : 'borrow');
    });

    $('#kh-import-q')?.addEventListener('input', (ev) => {
      clearTimeout(importSearchTimer);
      importSearchTimer = setTimeout(() => searchExistingCustomersForImport(ev.target.value), 240);
    });

    root.querySelectorAll('[data-kh-open]').forEach((el) => {
      const go = () => openPersonDetail(el.dataset.khOpen);
      el.addEventListener('click', go);
      if (el.getAttribute('role') === 'button') {
        el.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); go(); } });
      }
    });
    root.querySelectorAll('[data-kh-quick]').forEach((b) => b.addEventListener('click', () => {
      openPersonDetail(b.dataset.khQuick, b.dataset.qtype);
    }));
    root.querySelectorAll('[data-kh-neword]').forEach((b) => b.addEventListener('click', () => {
      const p = ledger.persons.find((x) => x.id === b.dataset.khNeword);
      if (!p) return;
      startFreshOrderForCustomer({
        customer_id: p.customer_id,
        name: p.name,
        phone: p.phone,
        email: p.email,
        address: p.address,
        city: p.city,
        pincode: p.pincode,
      });
    }));
  }

  async function searchExistingCustomersForImport(rawQuery) {
    const box = $('#kh-import-results');
    if (!box) return;
    const q = String(rawQuery || '').trim().replace(/[%,()]/g, '');
    if (q.length < 2) {
      box.innerHTML = '<p class="hint" style="margin:6px 0 0">नाम, मोबाइल या ID के कम से कम 2 अक्षर लिखें।</p>';
      return;
    }
    const seq = ++importSearchSeq;
    box.innerHTML = '<p class="hint" style="margin:6px 0 0">⏳ खोज रहे हैं…</p>';
    const [ordRes, custRes] = await Promise.all([
      supabase.from('orders')
        .select('customer_name,phone,email,address_line,city,pincode,order_number,internal_notes,created_at')
        .or(`customer_name.ilike.%${q}%,phone.ilike.%${q}%,order_number.ilike.%${q}%,internal_notes.ilike.%${q}%`)
        .order('created_at', { ascending: false })
        .limit(20),
      supabase.rpc('customer_database', { p_q: q, p_filter: 'all', p_limit: 15, p_offset: 0 }),
    ]);
    if (seq !== importSearchSeq) return;
    const seen = new Map();
    const pushCand = (c) => {
      const name = String(c.name || '').trim();
      const ph = cleanPhone10(c.phone);
      const cid = c.customer_id || makeCustomerId(ph, name, c.email);
      if (!name && !ph) return;
      const key = ph || cid;
      if (seen.has(key)) return;
      seen.set(key, {
        customer_id: cid,
        name: name || ph,
        phone: ph,
        email: String(c.email || '').trim(),
        address: String(c.address || '').trim(),
        city: String(c.city || '').trim(),
        pincode: String(c.pincode || '').trim(),
        order_number: c.order_number || '',
      });
    };
    for (const r of (ordRes.data || [])) {
      pushCand({
        customer_id: extractCustomerId(r),
        name: r.customer_name,
        phone: r.phone,
        email: r.email,
        address: r.address_line,
        city: r.city,
        pincode: r.pincode,
        order_number: r.order_number,
      });
    }
    for (const r of (custRes.data?.rows || [])) {
      pushCand({
        customer_id: makeCustomerId(r.phone, r.name, r.email),
        name: r.name,
        phone: r.phone,
        email: r.email,
        city: r.city,
      });
    }
    const list = [...seen.values()].slice(0, 12);
    if (!list.length) {
      box.innerHTML = `<div class="empty" style="margin-top:8px">“${esc(rawQuery)}” से कोई पुराना ग्राहक नहीं मिला।</div>`;
      return;
    }
    box.innerHTML = list.map((c, idx) => {
      const already = ledger.persons.find((p) => (c.phone && p.phone === c.phone) || p.customer_id === c.customer_id);
      return `<div class="kh-imp-row">
        <div>
          <b>🙋 ${esc(c.name)}</b> <span class="kh-cid-pill">🆔 ${esc(c.customer_id)}</span>
          <small>${[c.phone && `📱 ${esc(c.phone)}`, c.city && `📍 ${esc(c.city)}`, c.order_number && `#${esc(c.order_number)}`].filter(Boolean).join(' · ')}</small>
        </div>
        <button type="button" class="btn ${already ? 'btn-soft' : 'btn-main'} small" data-imp-idx="${idx}">
          ${already ? '📂 खाता खोलें' : '➕ खाते में जोड़ें'}
        </button>
      </div>`;
    }).join('');
    box.querySelectorAll('[data-imp-idx]').forEach((b) => b.addEventListener('click', async () => {
      const c = list[Number(b.dataset.impIdx)];
      if (!c) return;
      showImportCustomerBox = false;
      await openKhataForCustomer(c, { navigate: false });
    }));
  }

  function buildWhatsAppStatement(person, stats) {
    const recent = stats.rows.slice(-10).map((r) => {
      const m = ENTRY_TYPES[r.type] || ENTRY_TYPES.due;
      const sign = m.sign > 0 ? '+' : '−';
      return `• ${hiDate(r.date)}: ${m.short} #${r.type_seq} ${sign}${rupee(r.amount)}${r.reason ? ` (${r.reason})` : ''} → बाक़ी ${rupee(r.running_after)}`;
    }).join('\n');
    const balLine = stats.balance > 0
      ? `⚖️ अभी कुल बाक़ी: *${rupee(stats.balance)}*`
      : stats.balance === 0
        ? '✅ पूरा हिसाब चुकता (₹0 बाक़ी)'
        : `✅ एडवांस जमा: *${rupee(-stats.balance)}*`;
    return [
      `नमस्ते ${person.name} जी 🙏`,
      `रुद्र फ़र्नीचर मार्ट, जौनपुर — आपका खाता विवरण (ID: ${person.customer_id}):`,
      '',
      `🛒 कुल ख़रीद (${stats.typeCounts.purchase} बार): ${rupee(stats.purchased)}`,
      `💸 कुल उधार (${stats.typeCounts.borrow} बार): ${rupee(stats.borrowed)}${stats.dues > 0 ? ` · बक़ाया: ${rupee(stats.dues)}` : ''}`,
      `💵 कुल जमा / किस्तें (${stats.typeCounts.payment} बार): ${rupee(stats.paid)}`,
      balLine,
      recent ? `\n📋 लेन-देन विवरण:\n${recent}` : '',
      '\nधन्यवाद! 📞 94517 13626',
    ].filter((x) => x !== '').join('\n');
  }

  function focusTxForm() {
    setTimeout(() => {
      const form = $('#kh-tx-form');
      if (form) {
        form.scrollIntoView({ behavior: 'smooth', block: 'center' });
        form.querySelector('[name="amount"]')?.focus();
      }
    }, 50);
  }

  async function openPersonDetail(personId, preselectTx = null) {
    activePersonId = personId;
    activeTxType = preselectTx || null;
    editingEntryId = null;
    editingPerson = false;
    renderPersonDetail();
    if (activeTxType) focusTxForm();
    const person = ledger.persons.find((p) => p.id === personId);
    if (person) {
      await fetchLinkedOrdersForPerson(person);
      // Only patch the linked orders slot — never re-render the whole form and lose user input!
      if (activePersonId === personId) renderLinkedOrdersSlot(person);
    }
  }

  function renderPersonDetail() {
    const root = $('#khata-root');
    if (!root) return;
    const person = ledger.persons.find((p) => p.id === activePersonId);
    if (!person) {
      activePersonId = null;
      renderDashboard();
      return;
    }
    const stats = computePersonStats(person.id, ledger.entries);
    const balCls = stats.balance > 0 ? 'is-due' : stats.balance === 0 ? 'is-clear' : 'is-adv';
    const balText = stats.balance > 0 ? rupee(stats.balance) : stats.balance === 0 ? '₹0 ✓' : `−${rupee(-stats.balance)}`;
    const balSub = stats.balance > 0 ? 'लेना बाक़ी · Remaining Balance' : stats.balance === 0 ? 'चुकता · Settled' : 'एडवांस जमा · Advance';
    const waText = buildWhatsAppStatement(person, stats);
    const waHref = person.phone
      ? `https://wa.me/91${person.phone}?text=${encodeURIComponent(waText)}`
      : `https://wa.me/?text=${encodeURIComponent(waText)}`;

    const txMeta = activeTxType ? ENTRY_TYPES[activeTxType] : null;
    const nextSeqNum = activeTxType ? (stats.typeCounts[activeTxType] || 0) + 1 : 1;
    const editEntry = editingEntryId ? ledger.entries.find((e) => e.id === editingEntryId) : null;
    const displayRows = sortNewestFirst ? [...stats.rows].reverse() : stats.rows;

    root.innerHTML = `
      <div class="kh-detail-top">
        <button type="button" class="btn btn-soft small" id="kh-back">← सभी खाते<small>All persons</small></button>
        <div class="kh-detail-top-r">
          <button type="button" class="btn btn-soft small" id="kh-edit-person">✏️ विवरण<small>Edit</small></button>
          ${isOwner() ? '<button type="button" class="btn btn-soft small btn-danger-soft" id="kh-del-person">🗑️ हटाएँ<small>Admin</small></button>' : ''}
        </div>
      </div>

      <div class="card kh-hero">
        <div class="kh-hero-main">
          <div>
            <div class="kh-hero-name-row">
              <h2>${esc(person.name)}</h2>
              <button type="button" class="kh-cid-pill is-copy" id="kh-copy-cid" title="Customer ID कॉपी करें">🆔 ${esc(person.customer_id)} 📋</button>
            </div>
            <div class="kh-hero-sub">
              ${[person.phone && `📱 ${esc(person.phone)}`, person.city && `📍 ${esc(person.city)}`, person.address && `🏠 ${esc(person.address)}`].filter(Boolean).join(' · ') || 'मोबाइल / पता दर्ज नहीं'}
            </div>
            ${person.note ? `<div class="kh-hero-note">📝 ${esc(person.note)}</div>` : ''}
          </div>
          <div class="kh-hero-bal ${balCls}">
            <span>${balSub}</span>
            <b>${balText}</b>
          </div>
        </div>

        <div class="kh-hero-actions">
          <button type="button" class="btn btn-main small" id="kh-fresh-order">🆕 नया ऑर्डर / बिल<small>Fresh Order &amp; Bill</small></button>
          <a class="btn btn-soft small kh-wa-btn" href="${waHref}" target="_blank" rel="noopener">💬 WhatsApp खाता<small>Send statement</small></a>
          ${person.phone ? `<a class="btn btn-soft small" href="tel:${esc(person.phone)}">📞 कॉल<small>Call</small></a>` : ''}
        </div>
      </div>

      ${editingPerson ? `
      <div class="card kh-form-card">
        <h3>✏️ व्यक्ति की जानकारी बदलें <small>Edit person details</small></h3>
        <form id="kh-edit-person-form" class="form" novalidate>
          <div class="ob-grid2">
            <label class="ob-fld">👤 नाम *<input name="name" maxlength="120" value="${esc(person.name)}"></label>
            <label class="ob-fld">📱 मोबाइल<input name="phone" type="tel" inputmode="numeric" maxlength="10" value="${esc(person.phone)}"></label>
          </div>
          <div class="ob-grid2">
            <label class="ob-fld">📍 शहर / गाँव<input name="city" maxlength="80" value="${esc(person.city)}"></label>
            <label class="ob-fld">📧 ईमेल<input name="email" type="email" maxlength="120" value="${esc(person.email)}"></label>
          </div>
          <label class="ob-fld">🏠 पता<input name="address" maxlength="200" value="${esc(person.address)}"></label>
          <label class="ob-fld">📝 नोट<input name="note" maxlength="240" value="${esc(person.note)}"></label>
          <div class="row-btns two">
            <button type="submit" class="btn btn-main">✔ सेव करें<small>Save</small></button>
            <button type="button" class="btn btn-soft" id="kh-ep-cancel">✖ बंद<small>Cancel</small></button>
          </div>
        </form>
      </div>` : ''}

      <div class="kh-kpis kh-kpis-person">
        <div class="kh-kpi is-borrow"><span>💸 कुल उधार (${stats.typeCounts.borrow} बार) <small>Total Borrowed</small></span><b>${rupee(stats.borrowed)}</b></div>
        <div class="kh-kpi is-purch"><span>🛒 कुल ख़रीद (${stats.typeCounts.purchase} बार) <small>Purchases${stats.dues ? ` + बक़ाया ${rupee(stats.dues)}` : ''}</small></span><b>${rupee(stats.purchased + stats.dues)}</b></div>
        <div class="kh-kpi is-paid"><span>💵 कुल जमा / किस्त (${stats.typeCounts.payment} बार) <small>Installments Paid</small></span><b>${rupee(stats.paid)}</b></div>
        <div class="kh-kpi ${balCls}"><span>⚖️ अभी बाक़ी <small>Remaining Balance</small></span><b>${balText}</b></div>
      </div>

      <div class="card kh-tx-bar">
        <div class="kh-tx-bar-head">
          <h3>➕ ${esc(person.name)} के लिए नया लेन-देन जोड़ें <small>Add unlimited repeat borrows, purchases, installments, or dues — each with date &amp; reason</small></h3>
        </div>
        <div class="kh-tx-btns" role="group" aria-label="लेन-देन का प्रकार">
          <button type="button" data-tx-type="borrow" class="kh-tx-btn is-borrow ${activeTxType === 'borrow' ? 'is-on' : ''}">
            <span>💸</span>
            <b>${stats.typeCounts.borrow ? `फिर नया उधार (#${stats.typeCounts.borrow + 1})` : 'नया उधार जोड़ें'}</b>
            <small>Borrow again (+₹) · ${stats.typeCounts.borrow} दर्ज</small>
          </button>
          <button type="button" data-tx-type="payment" class="kh-tx-btn is-pay ${activeTxType === 'payment' ? 'is-on' : ''}">
            <span>💵</span>
            <b>${stats.typeCounts.payment ? `नई किस्त (#${stats.typeCounts.payment + 1})` : 'किस्त / पैसा मिला'}</b>
            <small>Paid installment (−₹) · ${stats.typeCounts.payment} दर्ज</small>
          </button>
          <button type="button" data-tx-type="purchase" class="kh-tx-btn is-purch ${activeTxType === 'purchase' ? 'is-on' : ''}">
            <span>🛒</span>
            <b>${stats.typeCounts.purchase ? `दोबारा ख़रीद (#${stats.typeCounts.purchase + 1})` : 'नई ख़रीद जोड़ें'}</b>
            <small>Purchase again (+₹) · ${stats.typeCounts.purchase} दर्ज</small>
          </button>
          <button type="button" data-tx-type="due" class="kh-tx-btn is-due ${activeTxType === 'due' ? 'is-on' : ''}">
            <span>⏳</span>
            <b>${stats.typeCounts.due ? `और बक़ाया (#${stats.typeCounts.due + 1})` : 'बक़ाया जोड़ें'}</b>
            <small>Add due (+₹) · ${stats.typeCounts.due} दर्ज</small>
          </button>
        </div>

        ${txMeta ? `
        <form id="kh-tx-form" class="form kh-tx-form ${txMeta.cls}" novalidate>
          <div class="kh-tx-form-title">
            <b>${txMeta.ic} ${txMeta.short} #${nextSeqNum} — ${esc(person.name)} <small>${txMeta.en} #${nextSeqNum}</small></b>
            <button type="button" class="btn btn-soft small" id="kh-tx-close">✖ बंद</button>
          </div>
          <div class="ob-grid2">
            <label class="ob-fld">💰 रक़म ₹ * <small>Amount</small>
              <input name="amount" class="amount" type="number" inputmode="numeric" min="1" step="1" placeholder="₹" value="${activeTxType === 'payment' && stats.balance > 0 ? Math.round(stats.balance) : ''}">
            </label>
            <label class="ob-fld">📅 तारीख़ * <small>Date</small>
              <input name="date" type="date" value="${todayISO()}">
            </label>
          </div>
          <label class="ob-fld">📝 ${txMeta.askReason}
            <input name="reason" maxlength="260" autocomplete="off" placeholder="${activeTxType === 'borrow' ? 'जैसे: मेडिकल / शादी / घर ख़र्च / माल के लिए उधार' : activeTxType === 'purchase' ? 'जैसे: 1 सोफ़ा सेट, 2 कुर्सी' : activeTxType === 'payment' ? 'जैसे: किस्त / UPI UTR' : 'जैसे: पिछला बक़ाया'}">
          </label>
          ${(activeTxType === 'payment' || activeTxType === 'borrow') ? `
          <div class="ob-grid2">
            <label class="ob-fld">💳 माध्यम <small>Mode</small>
              <select name="mode" class="recv-select">
                <option value="cash">💵 नकद / Cash</option>
                <option value="upi">📱 UPI / ऑनलाइन</option>
                <option value="bank">🏦 बैंक / Bank</option>
              </select>
            </label>
            <label class="ob-fld">🗒️ अतिरिक्त नोट <small>Extra note (optional)</small>
              <input name="note" maxlength="200" autocomplete="off" placeholder="ज़रूरी नहीं / optional">
            </label>
          </div>
          <label class="check kh-cb-sync">
            <input type="checkbox" name="sync_cash" checked>
            <span>💰 रोज़ के हिसाब (Cashbook) में भी जोड़ें <small>${activeTxType === 'payment' ? 'Adds as Money In (पैसा आया)' : 'Adds as Money Out (पैसा गया)'}</small></span>
          </label>` : `
          <label class="ob-fld">🗒️ अतिरिक्त नोट <small>Extra note (optional)</small>
            <input name="note" maxlength="200" autocomplete="off" placeholder="ज़रूरी नहीं / optional">
          </label>`}
          <div class="row-btns two">
            <button type="submit" class="btn btn-main" data-save-mode="close">✔ ${txMeta.short} #${nextSeqNum} सेव करें<small>Save &amp; update balance</small></button>
            <button type="submit" class="btn btn-soft kh-save-more-btn" data-save-mode="more">➕ सेव + एक और ${txMeta.short}<small>Save &amp; add another</small></button>
          </div>
          <p class="msg" id="kh-tx-msg" role="status"></p>
        </form>` : ''}
      </div>

      ${editEntry ? `
      <div class="card kh-form-card kh-edit-entry-card" id="kh-edit-entry-box">
        <div class="kh-tx-form-title">
          <b>✏️ एंट्री बदलें <small>Edit Entry (Date, Type, Amount, Reason)</small></b>
          <button type="button" class="btn btn-soft small" id="kh-ee-cancel">✖ बंद</button>
        </div>
        <form id="kh-edit-entry-form" class="form" novalidate>
          <div class="ob-grid2">
            <label class="ob-fld">प्रकार <small>Type</small>
              <select name="type" class="recv-select">
                <option value="borrow" ${editEntry.type === 'borrow' ? 'selected' : ''}>💸 उधार / कर्ज़ लिया (+₹)</option>
                <option value="payment" ${editEntry.type === 'payment' ? 'selected' : ''}>💵 किस्त / पैसा मिला (−₹)</option>
                <option value="purchase" ${editEntry.type === 'purchase' ? 'selected' : ''}>🛒 दोबारा ख़रीद (+₹)</option>
                <option value="due" ${editEntry.type === 'due' ? 'selected' : ''}>⏳ बक़ाया जोड़ा (+₹)</option>
              </select>
            </label>
            <label class="ob-fld">💰 रक़म ₹ * <small>Amount</small>
              <input name="amount" type="number" inputmode="numeric" min="1" step="1" value="${editEntry.amount}">
            </label>
          </div>
          <div class="ob-grid2">
            <label class="ob-fld">📅 तारीख़ * <small>Date</small>
              <input name="date" type="date" value="${esc(editEntry.date)}">
            </label>
            <label class="ob-fld">💳 माध्यम <small>Mode</small>
              <select name="mode" class="recv-select">
                <option value="cash" ${editEntry.mode === 'cash' ? 'selected' : ''}>💵 नकद / Cash</option>
                <option value="upi" ${editEntry.mode === 'upi' ? 'selected' : ''}>📱 UPI</option>
                <option value="bank" ${editEntry.mode === 'bank' ? 'selected' : ''}>🏦 बैंक</option>
              </select>
            </label>
          </div>
          <label class="ob-fld">📝 कारण / सामान विवरण <small>Reason / Items</small>
            <input name="reason" maxlength="260" value="${esc(editEntry.reason)}">
          </label>
          <label class="ob-fld">🗒️ अतिरिक्त नोट <small>Note</small>
            <input name="note" maxlength="200" value="${esc(editEntry.note)}">
          </label>
          <div class="row-btns two">
            <button type="submit" class="btn btn-main">✔ बदलाव सेव करें<small>Save changes</small></button>
            <button type="button" class="btn btn-soft" id="kh-ee-cancel2">✖ रद्द करें<small>Cancel</small></button>
          </div>
          <p class="msg" id="kh-ee-msg" role="status"></p>
        </form>
      </div>` : ''}

      <div id="kh-linked-orders-slot"></div>

      <div class="card kh-ledger-card">
        <div class="kh-ledger-head">
          <h3>📜 पूरा खाता इतिहास (${stats.count}) <small>Chronological running balance</small></h3>
          ${stats.count > 1 ? `<button type="button" class="btn btn-soft small" id="kh-sort-toggle">${sortNewestFirst ? '⬇️ नया पहले' : '⬆️ पुराना पहले'}</button>` : ''}
        </div>
        ${displayRows.length ? `<div class="kh-timeline">
          ${displayRows.map((r) => {
            const m = ENTRY_TYPES[r.type] || ENTRY_TYPES.due;
            const sign = m.sign > 0 ? '+' : '−';
            const rBalCls = r.running_after > 0 ? 'is-due' : r.running_after === 0 ? 'is-clear' : 'is-adv';
            return `<div class="kh-entry ${m.cls}">
              <div class="kh-entry-top">
                <div class="kh-entry-l">
                  <span class="kh-etype-badge ${m.cls}">${m.ic} ${m.short} #${r.type_seq}</span>
                  <span class="kh-edate">📅 ${fmtDateWithDay(r.date)}</span>
                </div>
                <div class="kh-eamt ${m.sign > 0 ? 'is-plus' : 'is-minus'}">${sign}${rupee(r.amount)}</div>
              </div>
              ${r.reason ? `<div class="kh-ereason"><b>${r.type === 'borrow' ? 'उधार का कारण:' : r.type === 'purchase' ? 'सामान:' : 'विवरण:'}</b> ${esc(r.reason)}</div>` : ''}
              <div class="kh-emeta">
                <span>${(r.type === 'payment' || r.type === 'borrow') ? `${MODE_IC[r.mode] || '💵'} ${MODE_HI[r.mode] || r.mode}` : m.en}${r.note ? ` · 🗒️ ${esc(r.note)}` : ''}${r.synced_cashbook ? ' · 💰 हिसाब में जुड़ा' : ''}</span>
                <span class="kh-ebal ${rBalCls}">बाक़ी: <b>${r.running_after > 0 ? rupee(r.running_after) : r.running_after === 0 ? '₹0 ✓' : `एडवांस ${rupee(-r.running_after)}`}</b></span>
              </div>
              <div class="kh-eacts">
                <button type="button" class="del is-edit" data-kh-edit-entry="${esc(r.id)}">✏️ तारीख़ / रक़म बदलें</button>
                ${isOwner() ? `<button type="button" class="del" data-kh-del-entry="${esc(r.id)}">🗑️ हटाएँ</button>` : ''}
              </div>
            </div>`;
          }).join('')}
        </div>
        <div class="kh-ledger-foot">
          <button type="button" class="btn btn-soft small kh-qbtn-borrow" data-tx-foot="borrow">➕ फिर नया उधार जोड़ें<small>Add another borrow</small></button>
          <button type="button" class="btn btn-soft small kh-qbtn-pay" data-tx-foot="payment">➕ नई किस्त जोड़ें<small>Add installment</small></button>
          <button type="button" class="btn btn-soft small kh-qbtn-purch" data-tx-foot="purchase">➕ दोबारा ख़रीद<small>Add purchase</small></button>
        </div>` : `<div class="empty">अभी इस व्यक्ति का कोई लेन-देन दर्ज नहीं है। ऊपर से <b>💸 नया उधार</b>, <b>💵 किस्त</b>, <b>🛒 दोबारा ख़रीद</b> या <b>⏳ बक़ाया</b> जोड़ें।<br><small>No entries yet — record repeated borrows, purchases, dues, or installments above.</small></div>`}
      </div>
    `;

    renderLinkedOrdersSlot(person);

    $('#kh-back')?.addEventListener('click', () => {
      activePersonId = null;
      activeTxType = null;
      editingEntryId = null;
      editingPerson = false;
      renderDashboard();
    });
    $('#kh-copy-cid')?.addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(person.customer_id); toast(`📋 कॉपी हुआ: ${person.customer_id}`); }
      catch { toast(person.customer_id); }
    });
    $('#kh-fresh-order')?.addEventListener('click', () => {
      startFreshOrderForCustomer({
        customer_id: person.customer_id,
        name: person.name,
        phone: person.phone,
        email: person.email,
        address: person.address,
        city: person.city,
        pincode: person.pincode,
      });
    });
    $('#kh-edit-person')?.addEventListener('click', () => {
      editingPerson = !editingPerson;
      renderPersonDetail();
    });
    $('#kh-ep-cancel')?.addEventListener('click', () => { editingPerson = false; renderPersonDetail(); });
    $('#kh-edit-person-form')?.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const f = ev.target;
      const nm = f.name.value.trim();
      const rawPh = f.phone.value.trim();
      const ph = cleanPhone10(rawPh);
      if (!nm) { toast('नाम लिखें'); f.name.focus(); return; }
      if (rawPh && !ph) { toast('सही 10 अंकों का मोबाइल लिखें या खाली छोड़ दें'); f.phone.focus(); return; }
      person.name = nm;
      person.phone = ph;
      person.city = f.city.value.trim();
      person.email = f.email.value.trim();
      person.address = f.address.value.trim();
      person.note = f.note.value.trim();
      if (await saveLedger()) {
        editingPerson = false;
        toast('✅ व्यक्ति की जानकारी अपडेट हुई');
        renderPersonDetail();
      }
    });
    $('#kh-del-person')?.addEventListener('click', async () => {
      if (!isOwner()) return;
      if (!confirm(`👑 एडमिन: "${person.name}" और उनके सभी ${stats.count} लेन-देन स्थायी रूप से हटाएँ?\nPermanently delete this person and all their ledger entries?`)) return;
      ledger.persons = ledger.persons.filter((p) => p.id !== person.id);
      ledger.entries = ledger.entries.filter((e) => e.person_id !== person.id);
      if (await saveLedger()) {
        toast('🗑️ खाता हटाया गया');
        activePersonId = null;
        renderDashboard();
      }
    });

    root.querySelectorAll('[data-tx-type]').forEach((b) => b.addEventListener('click', () => {
      activeTxType = activeTxType === b.dataset.txType ? null : b.dataset.txType;
      editingEntryId = null;
      renderPersonDetail();
      if (activeTxType) focusTxForm();
    }));
    root.querySelectorAll('[data-tx-foot]').forEach((b) => b.addEventListener('click', () => {
      activeTxType = b.dataset.txFoot;
      editingEntryId = null;
      renderPersonDetail();
      focusTxForm();
    }));
    $('#kh-tx-close')?.addEventListener('click', () => { activeTxType = null; renderPersonDetail(); });

    $('#kh-tx-form')?.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const f = ev.target;
      const keepOpen = ev.submitter?.dataset?.saveMode === 'more';
      const txTypeNow = activeTxType;
      const amount = Math.round(Number(f.amount.value) || 0);
      const date = (f.date.value || '').trim();
      const reason = (f.reason?.value || '').trim();
      const mode = f.mode?.value || 'cash';
      const note = (f.note?.value || '').trim();
      const syncCash = !!f.sync_cash?.checked;
      if (!(amount > 0)) { msg('#kh-tx-msg', 'सही रक़म (₹) लिखें। / Enter amount.'); f.amount.focus(); return; }
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) { msg('#kh-tx-msg', 'तारीख़ चुनें। / Pick date.'); f.date.focus(); return; }
      if (txTypeNow === 'borrow' && !reason) {
        msg('#kh-tx-msg', 'उधार लेने का कारण लिखें। / Please write the reason for borrowing.');
        f.reason.focus();
        return;
      }

      const submitBtns = [...f.querySelectorAll('[type="submit"]')];
      submitBtns.forEach((b) => { b.disabled = true; });
      let cashSynced = false;
      if (syncCash && (txTypeNow === 'payment' || txTypeNow === 'borrow')) {
        const direction = txTypeNow === 'payment' ? 'in' : 'out';
        const category = txTypeNow === 'payment' ? 'बकाया / किस्त मिला' : 'उधार दिया';
        const cbNote = [reason, note, `ID:${person.customer_id}`].filter(Boolean).join(' · ').slice(0, 280);
        const { error: cbErr } = await supabase.from('shop_cashbook').insert({
          direction,
          category,
          amount,
          mode: mode === 'bank' ? 'upi' : mode,
          entry_date: date,
          party: person.name,
          note: cbNote || null,
        });
        if (!cbErr) cashSynced = true;
      }

      ledger.entries.push({
        id: genId('ke'),
        person_id: person.id,
        type: txTypeNow,
        amount,
        date,
        reason,
        mode,
        note,
        order_number: '',
        synced_cashbook: cashSynced,
        created_at: new Date().toISOString(),
        updated_at: null,
      });

      const saved = await saveLedger();
      submitBtns.forEach((b) => { b.disabled = false; });
      if (!saved) return;
      const m = ENTRY_TYPES[txTypeNow];
      activeTxType = keepOpen ? txTypeNow : null;
      toast(`✅ ${m.short} ${rupee(amount)} सेव हो गया${cashSynced ? ' · 💰 हिसाब में जुड़ा' : ''}${keepOpen ? ` — अगला ${m.short} लिखें` : ''}`);
      renderPersonDetail();
      if (txTypeNow === 'payment' && person.phone) {
        const paidStats = computePersonStats(person.id, ledger.entries);
        const receipt = [
          '*RUDRA FURNITURE MART · रुद्र फ़र्नीचर मार्ट*',
          '✅ *भुगतान प्राप्त हुआ / Payment received*',
          '',
          'नमस्ते ' + person.name + ' जी 🙏',
          'Customer ID: ' + person.customer_id,
          'Installment received: ' + rupee(amount),
          'Payment date: ' + hiDate(date),
          'Total paid so far: ' + rupee(paidStats.paid),
          'Remaining balance: ' + (paidStats.balance > 0 ? rupee(paidStats.balance) : '₹0 (Settled)'),
          reason ? 'Note: ' + reason : '',
          '',
          'आपके भुगतान के लिए धन्यवाद!',
          'Rudra Furniture Mart · Jaunpur · Since 1999 · 94517 13626'
        ].filter(Boolean).join('\\n');
        const wa = document.createElement('a');
        wa.className = 'btn btn-main small';
        wa.href = 'https://wa.me/91' + person.phone + '?text=' + encodeURIComponent(receipt);
        wa.target = '_blank'; wa.rel = 'noopener noreferrer';
        wa.textContent = '💬 WhatsApp payment receipt';
        document.querySelector('.kh-hero-actions')?.append(wa);
      }
      if (keepOpen) focusTxForm();
    });

    $('#kh-sort-toggle')?.addEventListener('click', () => {
      sortNewestFirst = !sortNewestFirst;
      renderPersonDetail();
    });

    root.querySelectorAll('[data-kh-edit-entry]').forEach((b) => b.addEventListener('click', () => {
      editingEntryId = b.dataset.khEditEntry;
      activeTxType = null;
      renderPersonDetail();
      setTimeout(() => $('#kh-edit-entry-box')?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 50);
    }));
    const closeEe = () => { editingEntryId = null; renderPersonDetail(); };
    $('#kh-ee-cancel')?.addEventListener('click', closeEe);
    $('#kh-ee-cancel2')?.addEventListener('click', closeEe);
    $('#kh-edit-entry-form')?.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const entry = ledger.entries.find((e) => e.id === editingEntryId);
      if (!entry) return;
      const f = ev.target;
      const amt = Math.round(Number(f.amount.value) || 0);
      const dt = (f.date.value || '').trim();
      const tp = ENTRY_TYPES[f.type.value] ? f.type.value : entry.type;
      if (!(amt > 0)) { msg('#kh-ee-msg', 'सही रक़म लिखें।'); f.amount.focus(); return; }
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dt)) { msg('#kh-ee-msg', 'तारीख़ चुनें।'); f.date.focus(); return; }
      entry.type = tp;
      entry.amount = amt;
      entry.date = dt;
      entry.mode = MODE_HI[f.mode.value] ? f.mode.value : 'cash';
      entry.reason = f.reason.value.trim();
      entry.note = f.note.value.trim();
      entry.updated_at = new Date().toISOString();
      if (await saveLedger()) {
        editingEntryId = null;
        toast('✅ एंट्री अपडेट हुई · नया बाक़ी हिसाब तैयार');
        renderPersonDetail();
      }
    });

    root.querySelectorAll('[data-kh-del-entry]').forEach((b) => b.addEventListener('click', async () => {
      if (!isOwner()) return;
      const entry = ledger.entries.find((e) => e.id === b.dataset.khDelEntry);
      if (!entry) return;
      const m = ENTRY_TYPES[entry.type] || ENTRY_TYPES.due;
      if (!confirm(`👑 एडमिन: ${hiDate(entry.date)} की "${m.hi} ${rupee(entry.amount)}" एंट्री हटाएँ?\nDelete this entry?`)) return;
      ledger.entries = ledger.entries.filter((e) => e.id !== entry.id);
      if (await saveLedger()) {
        toast('🗑️ एंट्री हटाई गई');
        renderPersonDetail();
      }
    }));
  }

  async function loadKhata(force = false) {
    await fetchLedger(force);
    if (activePersonId && ledger.persons.some((p) => p.id === activePersonId)) {
      renderPersonDetail();
      if (activeTxType) focusTxForm();
    } else {
      activePersonId = null;
      renderDashboard();
    }
  }

  async function openKhataForCustomer(cust, opts = { navigate: true }) {
    await fetchLedger(false);
    const ph = cleanPhone10(cust.phone);
    const name = String(cust.name || cust.customer_name || ph || 'ग्राहक').trim();
    const cid = (cust.customer_id && /^RFM-C-/i.test(cust.customer_id))
      ? cust.customer_id.toUpperCase()
      : makeCustomerId(ph, name, cust.email);

    let person = ledger.persons.find((p) =>
      (ph && p.phone === ph)
      || p.customer_id === cid
      || (!ph && p.name.toLowerCase() === name.toLowerCase())
    );
    let createdNew = false;
    if (!person) {
      person = {
        id: genId('kp'),
        customer_id: cid,
        name,
        phone: ph,
        email: String(cust.email || '').trim(),
        city: String(cust.city || '').trim(),
        address: String(cust.address || cust.address_line || '').trim(),
        pincode: String(cust.pincode || '').trim(),
        note: String(cust.note || '').trim(),
        created_at: new Date().toISOString(),
      };
      ledger.persons.push(person);
      createdNew = true;
    }

    // Optional initial seed entry when coming from Cashbook #dues-box for the first time
    if (createdNew && Number(cust.seedAmount) > 0) {
      ledger.entries.push({
        id: genId('ke'),
        person_id: person.id,
        type: ENTRY_TYPES[cust.seedType] ? cust.seedType : 'due',
        amount: Math.round(Number(cust.seedAmount)),
        date: /^\d{4}-\d{2}-\d{2}$/.test(String(cust.seedDate || '')) ? String(cust.seedDate) : todayISO(),
        reason: String(cust.seedReason || 'पिछला बक़ाया').trim(),
        mode: 'cash',
        note: '',
        order_number: '',
        synced_cashbook: false,
        created_at: new Date().toISOString(),
        updated_at: null,
      });
    }

    if (createdNew) {
      await saveLedger();
      toast(`📒 ${name} का खाता जुड़ गया (${cid})`);
    }
    activePersonId = person.id;
    activeTxType = opts.preselectTx || null;
    editingEntryId = null;
    editingPerson = false;
    if (opts.navigate !== false) {
      showTab('khata');
    } else {
      await openPersonDetail(person.id, opts.preselectTx || null);
    }
  }

  async function searchKhataPersons(q) {
    await fetchLedger(false);
    const term = String(q || '').trim().toLowerCase();
    if (!term) return [];
    return ledger.persons.filter((p) =>
      [p.name, p.phone, p.customer_id, p.city].some((v) => String(v || '').toLowerCase().includes(term))
    ).slice(0, 8);
  }

  return {
    loadKhata,
    openKhataForCustomer,
    searchKhataPersons,
    getPersons: () => ledger.persons,
  };
}
