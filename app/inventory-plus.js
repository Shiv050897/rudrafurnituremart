// ============================================================================
// RUDRA MANAGEMENT — INVENTORY PLUS
//  🛋️ Showroom stock (ready furniture on the website / in the shop)
//  🏪 Suppliers: purchase bills with many items, payments, dues, ledger
//  📋 Stock count: count all workshop material at once, differences fixed together
// The workshop material screens (buy list, stock, daily log, recipes) stay in app.js.
// ============================================================================

const CAT_HI = { wood: '🪵 लकड़ी · Wood', ply: '🟫 प्लाई / बोर्ड · Ply & boards', hardware: '🔩 हार्डवेयर · Hardware', polish: '🎨 पॉलिश / पेंट · Polish', foam: '🧵 फोम / कपड़ा · Foam & fabric', glass: '🪟 काँच · Glass', accessory: '✨ एक्सेसरी · Accessories', other: '📦 अन्य · Other' };
const MODE_HI = { cash: '💵 नकद', upi: '📱 UPI', bank: '🏦 बैंक' };
const P_KIND = { in: ['⬇️ आया', 'in'], sale: ['🛒 बिका', 'out'], return: ['↩️ वापस', 'in'], adjust: ['⚖️ सुधार', ''] };

export function createInventoryPlus(ctx) {
  const { supabase, $, esc, rupee, toast, friendly, isOwner, todayISO, hiDate, qn, getInv, reloadInv } = ctx;
  const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
  const dshort = (d) => (d ? new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) : '');
  const phone10 = (p) => String(p || '').replace(/\D/g, '').slice(-10);

  // ------------------------------------------------------------------ showroom
  let showFilter = 'all', showQuery = '', products = [];
  async function renderShowroom(box) {
    box.innerHTML = '<div class="empty">⏳</div>';
    const { data, error } = await supabase.rpc('inv_products_list');
    if (error) { box.innerHTML = `<div class="empty">${esc(friendly(error))}</div>`; return; }
    products = data || [];
    drawShowroom(box);
  }
  function stockPill(p) {
    if (p.stock_qty == null) return '<span class="pill">🛠️ ऑर्डर पर बनता<small>Made to order</small></span>';
    if (p.stock_qty <= 0) return '<span class="pill bad">🚫 ख़त्म<small>Out of stock</small></span>';
    if (p.stock_qty <= p.low_stock_at) return `<span class="pill warn">⚡ सिर्फ़ ${p.stock_qty}<small>Low</small></span>`;
    return `<span class="pill ok">✓ ${p.stock_qty} रखे हैं<small>In stock</small></span>`;
  }
  function drawShowroom(box) {
    const tracked = products.filter((p) => p.stock_qty != null);
    const out = tracked.filter((p) => p.stock_qty <= 0), low = tracked.filter((p) => p.stock_qty > 0 && p.stock_qty <= p.low_stock_at);
    const q = showQuery.toLowerCase();
    const list = products.filter((p) => (showFilter === 'all' || (showFilter === 'tracked' && p.stock_qty != null) || (showFilter === 'low' && p.stock_qty != null && p.stock_qty <= p.low_stock_at)
        || (showFilter === 'untracked' && p.stock_qty == null)) && (!q || [p.name, p.category].some((v) => String(v || '').toLowerCase().includes(q))));
    const chip = (k, t) => `<button type="button" data-sf="${k}" class="${showFilter === k ? 'is-on' : ''}">${t}</button>`;
    box.innerHTML = `<div class="card inv-total"><p>शोरूम / तैयार सामान <small class="en">Ready furniture in the shop</small></p>
        <b>${tracked.length} <small style="font-size:.5em">गिने जा रहे · tracked</small></b>
        <p class="hint">${out.length ? `🚫 ${out.length} ख़त्म · ` : ''}${low.length ? `⚡ ${low.length} कम · ` : ''}ऑर्डर होते ही स्टॉक घटता है, रद्द होने पर वापस आता है। वेबसाइट पर “ख़त्म / सिर्फ़ 1 बचा” अपने-आप दिखता है और स्टॉक से ज़्यादा ऑर्डर नहीं होता।
        <span class="en">Orders reduce stock, cancellations return it; the website shows Out of stock / Last one automatically and blocks overselling. Products not tracked are made to order.</span></p></div>
      <div class="card inv-filter"><input id="sr-q" type="search" placeholder="🔎 सामान ढूँढें · Search products" value="${esc(showQuery)}">
        <div class="toggle seg" style="margin-top:8px">${chip('all', 'सब · All')}${chip('tracked', 'गिनती वाले · Tracked')}${chip('low', '⚡ कम/ख़त्म · Low')}${chip('untracked', 'ऑर्डर पर · Made to order')}</div></div>
      <div class="list">${list.length ? list.map((p, i) => `<div class="item inv-item ${p.stock_qty != null && p.stock_qty <= 0 ? 'now' : p.stock_qty != null && p.stock_qty <= p.low_stock_at ? 'soon' : ''}" data-nofold>
          <div class="item-top"><div style="display:flex;gap:10px;align-items:flex-start">${p.image ? `<img src="${esc(p.image)}" alt="" loading="lazy" style="width:54px;height:54px;object-fit:cover;border-radius:10px;flex:none">` : ''}
            <div><div class="item-name"><span class="row-sno">${i + 1}</span>${esc(p.name)}</div>
            <div class="item-sub">${esc(p.category || '')}${p.price ? ` · ${rupee(p.price)}` : ''}${num(p.open_orders) ? ` · 📦 ${p.open_orders} चालू ऑर्डर में` : ''}${num(p.sold30) ? ` · 30 दिन में ${p.sold30} बिके` : ''}</div></div></div>${stockPill(p)}</div>
          <div class="row-btns">${p.stock_qty == null
            ? `<button type="button" class="btn btn-soft small" data-sact="track" data-pid="${p.id}">▶️ स्टॉक गिनें<small>Start tracking</small></button>`
            : `<button type="button" class="btn btn-main small" data-sact="in" data-pid="${p.id}">⬇️ आया<small>Stock in</small></button>
               <button type="button" class="btn btn-soft small" data-sact="set" data-pid="${p.id}">⚖️ गिनती<small>Set count</small></button>
               <button type="button" class="btn btn-soft small" data-sact="hist" data-pid="${p.id}">📒<small>History</small></button>
               <button type="button" class="btn btn-soft small" data-sact="untrack" data-pid="${p.id}">🛠️<small>Made to order</small></button>`}</div>
          <div class="sr-slot" data-slot="${p.id}"></div></div>`).join('')
        : '<div class="empty">कुछ नहीं मिला · Nothing here</div>'}</div>`;
    $('#sr-q').addEventListener('input', (e) => { showQuery = e.target.value; clearTimeout(drawShowroom.t); drawShowroom.t = setTimeout(() => { drawShowroom(box); const s = $('#sr-q'); s.focus(); s.setSelectionRange(s.value.length, s.value.length); }, 250); });
    box.querySelectorAll('[data-sf]').forEach((b) => b.addEventListener('click', () => { showFilter = b.dataset.sf; drawShowroom(box); }));
    box.querySelectorAll('[data-sact]').forEach((b) => b.addEventListener('click', () => showAction(box, b.dataset.sact, products.find((x) => x.id === b.dataset.pid))));
  }
  async function showAction(box, act, p) {
    const slot = box.querySelector(`[data-slot="${p.id}"]`);
    if (act === 'hist') {
      slot.innerHTML = '<div class="empty">⏳</div>';
      const { data, error } = await supabase.rpc('inv_product_history', { p_product: p.id });
      if (error) { slot.innerHTML = `<p class="msg bad">${esc(friendly(error))}</p>`; return; }
      slot.innerHTML = `<div class="sr-hist">${(data || []).map((m) => `<p class="inv-sumrow"><span>${(P_KIND[m.kind] || [m.kind])[0]} · ${dshort(m.date)}${m.order_number ? ` · #${esc(m.order_number)}` : ''}${m.note && !m.order_number ? ` · ${esc(m.note)}` : ''}</span><b class="${m.delta > 0 ? 'in' : 'out'}">${m.delta > 0 ? '+' : '−'}${Math.abs(m.delta)}</b></p>`).join('') || '<p class="hint">अभी कुछ नहीं · Nothing yet</p>'}</div>`;
      return;
    }
    if (act === 'untrack') {
      if (!confirm(`${p.name}\nस्टॉक गिनना बंद करें? वेबसाइट पर यह “ऑर्डर पर बनता है” दिखेगा।\nStop tracking stock (made to order)?`)) return;
      return saveShow(box, p, 'untrack', null);
    }
    const label = { track: ['अभी कितने रखे हैं?', 'How many are in the shop now?'], in: ['कितने आए?', 'How many came in?'], set: ['गिनकर कितने हैं?', 'How many did you count?'] }[act];
    slot.innerHTML = `<form class="form sr-form"><label>${label[0]} <small>${label[1]}</small><input name="q" type="number" inputmode="numeric" min="0" step="1" value="${act === 'set' ? p.stock_qty : ''}" required></label>
      ${act !== 'in' ? `<label>कितने बचने पर “कम” दिखे <small>Show “low” at</small><input name="low" type="number" inputmode="numeric" min="0" step="1" value="${p.low_stock_at ?? 1}"></label>` : ''}
      <label>नोट <small>Note</small><input name="note" maxlength="200"></label>
      <div class="row-btns two"><button type="submit" class="btn btn-main small">✔ सेव<small>Save</small></button><button type="button" class="btn btn-soft small" data-x>✖<small>Close</small></button></div></form>`;
    const f = slot.querySelector('form'); f.q.focus();
    f.querySelector('[data-x]').addEventListener('click', () => { slot.innerHTML = ''; });
    f.addEventListener('submit', (e) => { e.preventDefault(); saveShow(box, p, act, Number(f.q.value), f.note.value.trim(), f.low ? Number(f.low.value) : null); });
  }
  async function saveShow(box, p, act, q, note = '', low = null) {
    const kind = act === 'set' ? 'set' : act;
    if ((kind === 'in' && !(q > 0)) || ((kind === 'track' || kind === 'set') && !(q >= 0))) { toast('संख्या लिखें · Enter a number'); return; }
    const { data, error } = await supabase.rpc('inv_product_stock', { p_product: p.id, p_kind: kind, p_qty: Number.isFinite(q) ? Math.round(q) : null, p_note: note || null, p_low: Number.isFinite(low) ? Math.round(low) : null });
    if (error || !data?.ok) { toast(error ? friendly(error) : data.message); return; }
    toast(data.stock_qty == null ? `🛠️ ${p.name}: ऑर्डर पर बनता` : `✅ ${p.name}: अब ${data.stock_qty}`);
    renderShowroom(box);
  }

  // ------------------------------------------------------------------ suppliers
  let sups = { suppliers: [], total_due: 0 };
  async function renderSuppliers(box, opts = {}) {
    box.innerHTML = '<div class="empty">⏳</div>';
    const { data, error } = await supabase.rpc('inv_suppliers_list');
    if (error) { box.innerHTML = `<div class="empty">${esc(friendly(error))}</div>`; return; }
    sups = data || { suppliers: [], total_due: 0 };
    box.innerHTML = `<div class="card inv-total"><p>सप्लायर को देना बाक़ी <small class="en">Total due to suppliers</small></p><b class="${sups.total_due > 0.009 ? 'out' : ''}">${rupee(sups.total_due)}</b>
        <div class="row-btns"><button type="button" class="btn btn-main" id="sp-bill">🧾 ख़रीद बिल जोड़ें<small>New purchase bill</small></button><button type="button" class="btn btn-soft" id="sp-new">➕ सप्लायर<small>New supplier</small></button></div>
        <p class="hint">बिल जोड़ते ही सारा माल स्टॉक में आ जाता है, दाम अपडेट होते हैं, और दिया हुआ पैसा हिसाब (कैश बुक) में “पैसा गया” लिखा जाता है। <span class="en">A bill adds all its items to stock, updates prices, and payments go to the cash book.</span></p></div>
      <div id="sp-form"></div>
      <div class="list">${sups.suppliers.length ? sups.suppliers.map((s, i) => `<div class="item" data-nofold><div class="item-top"><div><div class="item-name"><span class="row-sno">${i + 1}</span>🏪 ${esc(s.name)}</div>
          <div class="item-sub">${s.phone ? `📞 ${esc(s.phone)} · ` : ''}ख़रीद ${rupee(s.bought)} · दिया ${rupee(s.paid)}${s.last_bill ? ` · आख़िरी बिल ${dshort(s.last_bill)}` : ''}</div></div>
          <div class="inv-delta"><b class="${s.due > 0.009 ? 'out' : 'in'}">${s.due > 0.009 ? rupee(s.due) : '✓'}</b><small>${s.due > 0.009 ? 'बाक़ी · Due' : 'हिसाब साफ़'}</small></div></div>
        <div class="row-btns"><button type="button" class="btn btn-soft small" data-sl="${s.id}">📒 खाता<small>Ledger</small></button>
          ${s.due > 0.009 ? `<button type="button" class="btn btn-main small" data-sp="${s.id}">💵 भुगतान<small>Pay</small></button>` : ''}
          <button type="button" class="btn btn-soft small" data-sb="${s.id}">🧾 बिल<small>Bill</small></button>
          ${phone10(s.phone).length === 10 ? `<a class="btn btn-soft small" href="tel:${phone10(s.phone)}">📞</a><a class="btn btn-soft small" target="_blank" rel="noopener" href="https://wa.me/91${phone10(s.phone)}">💬</a>` : ''}
          <button type="button" class="btn btn-soft small" data-se="${s.id}">✏️</button></div>
        <div data-sslot="${s.id}"></div></div>`).join('')
        : '<div class="empty">अभी कोई सप्लायर नहीं। ऊपर से ख़रीद बिल जोड़ें — सप्लायर अपने-आप बन जाएगा।<br><small>No suppliers yet — add a purchase bill and the supplier is created.</small></div>'}</div>`;
    $('#sp-bill').addEventListener('click', () => billForm(box));
    $('#sp-new').addEventListener('click', () => supplierForm(box));
    box.querySelectorAll('[data-sb]').forEach((b) => b.addEventListener('click', () => billForm(box, b.dataset.sb)));
    box.querySelectorAll('[data-se]').forEach((b) => b.addEventListener('click', () => supplierForm(box, sups.suppliers.find((s) => s.id === b.dataset.se))));
    box.querySelectorAll('[data-sp]').forEach((b) => b.addEventListener('click', () => payForm(box, sups.suppliers.find((s) => s.id === b.dataset.sp))));
    box.querySelectorAll('[data-sl]').forEach((b) => b.addEventListener('click', () => ledger(box, b.dataset.sl)));
    if (opts.ledger) ledger(box, opts.ledger);
  }
  const modeToggle = (name, cur = 'cash') => `<div class="toggle" data-mode-group="${name}">${Object.entries(MODE_HI).map(([k, v]) => `<button type="button" data-m="${k}" class="${k === cur ? 'is-on' : ''}">${v}</button>`).join('')}</div>`;
  const bindMode = (root) => root.querySelectorAll('[data-mode-group]').forEach((g) => g.querySelectorAll('[data-m]').forEach((b) => b.addEventListener('click', () => { g.querySelectorAll('[data-m]').forEach((x) => x.classList.toggle('is-on', x === b)); g.dataset.val = b.dataset.m; })));
  const modeVal = (root, name) => root.querySelector(`[data-mode-group="${name}"]`)?.dataset.val || 'cash';
  function closeForm() { const s = $('#sp-form'); if (s) s.innerHTML = ''; }

  function supplierForm(box, s) {
    const slot = $('#sp-form');
    slot.innerHTML = `<form class="card form inv-form" novalidate><h2>${s ? '✏️ ' + esc(s.name) : '➕ नया सप्लायर'} <small class="en">${s ? 'Edit supplier' : 'New supplier'}</small></h2>
      <label>नाम <small>Name</small><input name="name" maxlength="120" value="${esc(s?.name || '')}" placeholder="जैसे: गुप्ता प्लाईवुड"></label>
      <div class="inv-2"><label>मोबाइल <small>Phone</small><input name="phone" type="tel" maxlength="20" value="${esc(s?.phone || '')}"></label>
      <label>GSTIN <small>optional</small><input name="gstin" maxlength="20" value="${esc(s?.gstin || '')}"></label></div>
      <label>पता <small>Address</small><input name="address" maxlength="300" value="${esc(s?.address || '')}"></label>
      <label>पुराना बाक़ी ₹ <small>Opening due (before using the app)</small><input name="opening_due" type="number" inputmode="decimal" step="any" value="${s ? num(s.opening_due) : ''}" placeholder="0"></label>
      <label>नोट <small>Note</small><input name="note" maxlength="300" value="${esc(s?.note || '')}"></label>
      ${s ? '<label class="check"><input type="checkbox" name="active" checked> <span>चालू है <small>Active — untick to hide</small></span></label>' : ''}
      <div class="row-btns two"><button type="submit" class="btn btn-main">✔ सेव<small>Save</small></button><button type="button" class="btn btn-soft" data-x>✖ बंद<small>Close</small></button></div><p class="msg"></p></form>`;
    const f = slot.querySelector('form'); f.name.focus();
    f.querySelector('[data-x]').addEventListener('click', closeForm);
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      const p = { id: s?.id || null, name: f.name.value.trim(), phone: f.phone.value.trim(), gstin: f.gstin.value.trim(), address: f.address.value.trim(), opening_due: f.opening_due.value, note: f.note.value.trim(), is_active: f.active ? f.active.checked : true };
      const { data, error } = await supabase.rpc('inv_supplier_save', { p });
      if (error || !data?.ok) { f.querySelector('.msg').textContent = error ? friendly(error) : data.message; f.querySelector('.msg').className = 'msg bad'; return; }
      toast('✅ सप्लायर सेव'); renderSuppliers(box);
    });
    slot.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function billForm(box, supplierId) {
    const items = (getInv()?.items || []);
    const slot = $('#sp-form');
    slot.innerHTML = `<form class="card form inv-form" novalidate><h2>🧾 ख़रीद बिल <small class="en">Purchase bill — all items on one bill</small></h2>
      <label>सप्लायर <small>Supplier</small><select name="sup" class="recv-select"><option value="">— चुनें / choose —</option>${sups.suppliers.map((s) => `<option value="${s.id}" ${s.id === supplierId ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}<option value="__new">➕ नया सप्लायर लिखें · New…</option></select></label>
      <label data-newsup hidden>नए सप्लायर का नाम <small>New supplier name</small><input name="sup_name" maxlength="120"></label>
      <div class="inv-2"><label>बिल नंबर <small>Bill no.</small><input name="bill_no" maxlength="60"></label><label>📅 तारीख़ <small>Date</small><input name="date" type="date" value="${todayISO()}" max="${todayISO()}"></label></div>
      <div data-lines></div>
      <button type="button" class="btn btn-soft" data-addl>➕ और सामान<small>Add item</small></button>
      ${items.length ? '' : '<p class="hint">पहले “📦 स्टॉक” में सामान जोड़ें · Add items in Stock first.</p>'}
      <label>ढुलाई / अन्य ख़र्च ₹ <small>Transport / other charges</small><input name="extra" type="number" inputmode="decimal" min="0" step="any" placeholder="0"></label>
      <p class="ob-q" data-total></p>
      <label>अभी कितना दिया ₹ <small>Paid now (rest stays due)</small><input name="paid" type="number" inputmode="decimal" min="0" step="any" placeholder="0"></label>
      ${modeToggle('bm')}
      <label>नोट <small>Note</small><input name="note" maxlength="300"></label>
      <div class="row-btns two"><button type="submit" class="btn btn-main">✔ बिल सेव करें<small>Save bill</small></button><button type="button" class="btn btn-soft" data-x>✖ बंद<small>Close</small></button></div><p class="msg"></p></form>`;
    const f = slot.querySelector('form'); bindMode(f);
    const linesBox = f.querySelector('[data-lines]');
    const total = () => {
      let t = 0; linesBox.querySelectorAll('.inv-rline').forEach((d) => { const q = num(d.querySelector('[data-f=qty]').value), c = num(d.querySelector('[data-f=rate]').value); t += q * c; d.querySelector('[data-f=amt]').textContent = q && c ? rupee(q * c) : ''; });
      t += num(f.extra.value); f.querySelector('[data-total]').textContent = t ? `बिल का कुल ${rupee(t)} · Bill total` : ''; return t;
    };
    const addLine = () => {
      const d = document.createElement('div'); d.className = 'inv-rline inv-bline';
      d.innerHTML = `<select class="recv-select" data-f="item"><option value="">— सामान / item —</option>${items.map((i) => `<option value="${i.id}">${esc(i.name)} (${esc(i.unit)})</option>`).join('')}</select>
        <input data-f="qty" type="number" inputmode="decimal" min="0" step="any" placeholder="मात्रा · qty"><input data-f="rate" type="number" inputmode="decimal" min="0" step="any" placeholder="₹ / यूनिट"><small data-f="amt"></small><button type="button" class="rm" aria-label="हटाएँ">✖</button>`;
      d.querySelector('[data-f=item]').addEventListener('change', (e) => { const it = items.find((x) => x.id === e.target.value); if (it?.unit_cost && !d.querySelector('[data-f=rate]').value) d.querySelector('[data-f=rate]').value = it.unit_cost; total(); });
      d.querySelectorAll('input').forEach((x) => x.addEventListener('input', total));
      d.querySelector('.rm').addEventListener('click', () => { d.remove(); total(); });
      linesBox.appendChild(d); return d;
    };
    addLine(); addLine();
    f.querySelector('[data-addl]').addEventListener('click', () => addLine().querySelector('select').focus());
    f.extra.addEventListener('input', total);
    f.sup.addEventListener('change', () => { f.querySelector('[data-newsup]').hidden = f.sup.value !== '__new'; if (f.sup.value === '__new') f.sup_name.focus(); });
    f.querySelector('[data-x]').addEventListener('click', closeForm);
    f.addEventListener('submit', async (e) => {
      e.preventDefault(); const m = f.querySelector('.msg'); m.className = 'msg bad';
      const lines = [...linesBox.querySelectorAll('.inv-rline')].map((d) => ({ item_id: d.querySelector('[data-f=item]').value, qty: num(d.querySelector('[data-f=qty]').value), unit_cost: num(d.querySelector('[data-f=rate]').value) })).filter((l) => l.item_id && l.qty > 0);
      if (!f.sup.value || (f.sup.value === '__new' && !f.sup_name.value.trim())) { m.textContent = 'सप्लायर चुनें · Choose the supplier'; return; }
      if (!lines.length) { m.textContent = 'कम से कम एक सामान और मात्रा लिखें · Add at least one item with quantity'; return; }
      const t = total(); const paid = num(f.paid.value);
      if (paid > t + 0.01 && !confirm(`दिया हुआ (${rupee(paid)}) बिल से ज़्यादा है — बाक़ी एडवांस माना जाएगा। ठीक?\nPaid is more than the bill; the extra counts as advance. OK?`)) return;
      const btn = f.querySelector('[type=submit]'); btn.disabled = true;
      const { data, error } = await supabase.rpc('inv_purchase_save', { p: { supplier_id: f.sup.value === '__new' ? null : f.sup.value, supplier_name: f.sup.value === '__new' ? f.sup_name.value.trim() : null,
        bill_no: f.bill_no.value.trim(), date: f.date.value, lines, extra: num(f.extra.value), paid_now: paid, mode: modeVal(f, 'bm'), note: f.note.value.trim() } });
      btn.disabled = false;
      if (error || !data?.ok) { m.textContent = error ? friendly(error) : data.message; return; }
      toast(`✅ बिल ${rupee(data.total)} · ${data.items} सामान स्टॉक में · बाक़ी ${rupee(data.due)}`);
      await reloadInv(); ctx.setSeg('sup');
    });
    slot.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function payForm(box, s) {
    const slot = box.querySelector(`[data-sslot="${s.id}"]`);
    slot.innerHTML = `<form class="form sr-form" novalidate><label>कितना दिया ₹ <small>Amount paid — due ${rupee(s.due)}</small><input name="amt" type="number" inputmode="decimal" min="0" step="any" value="${Math.round(s.due)}"></label>
      ${modeToggle('pm')}<div class="inv-2"><label>📅 <small>Date</small><input name="date" type="date" value="${todayISO()}" max="${todayISO()}"></label><label>नोट <small>Note</small><input name="note" maxlength="200"></label></div>
      <div class="row-btns two"><button type="submit" class="btn btn-main small">✔ भुगतान सेव<small>Save payment</small></button><button type="button" class="btn btn-soft small" data-x>✖</button></div><p class="msg"></p></form>`;
    const f = slot.querySelector('form'); bindMode(f); f.amt.select();
    f.querySelector('[data-x]').addEventListener('click', () => { slot.innerHTML = ''; });
    f.addEventListener('submit', async (e) => {
      e.preventDefault(); const amt = num(f.amt.value);
      if (!(amt > 0)) { f.querySelector('.msg').textContent = 'रक़म लिखें · Enter the amount'; return; }
      const { data, error } = await supabase.rpc('inv_supplier_pay', { p_supplier: s.id, p_amount: amt, p_mode: modeVal(f, 'pm'), p_date: f.date.value || null, p_note: f.note.value.trim() || null, p_purchase: null });
      if (error || !data?.ok) { f.querySelector('.msg').textContent = error ? friendly(error) : data.message; f.querySelector('.msg').className = 'msg bad'; return; }
      toast(`✅ ${s.name} को ${rupee(amt)} · बाक़ी ${rupee(data.due)}`); renderSuppliers(box);
    });
  }

  async function ledger(box, id) {
    const slot = box.querySelector(`[data-sslot="${id}"]`); if (!slot) return;
    slot.innerHTML = '<div class="empty">⏳</div>';
    const { data, error } = await supabase.rpc('inv_supplier_ledger', { p_supplier: id });
    if (error || !data?.ok) { slot.innerHTML = `<p class="msg bad">${esc(error ? friendly(error) : data.message)}</p>`; return; }
    let bal = num(data.supplier.opening_due);
    const rows = (data.rows || []).map((r) => { bal += r.type === 'bill' ? num(r.amount) : -num(r.amount); return { ...r, bal }; });
    const s = data.supplier;
    const waText = `🏪 ${s.name} — हिसाब (रुद्र फ़र्नीचर मार्ट)\n` + rows.map((r) => `${dshort(r.date)} · ${r.type === 'bill' ? `बिल ${r.bill_no || ''} +${rupee(r.amount)}` : `भुगतान −${rupee(r.amount)}`} · बाक़ी ${rupee(r.bal)}`).join('\n') + `\n\nकुल बाक़ी: ${rupee(data.due)}`;
    slot.innerHTML = `<div class="sr-hist">${num(s.opening_due) ? `<p class="inv-sumrow"><span>पुराना बाक़ी · Opening</span><b>${rupee(s.opening_due)}</b></p>` : ''}
      ${rows.map((r) => `<div class="sp-row"><p class="inv-sumrow"><span>${dshort(r.date)} · ${r.type === 'bill' ? `🧾 बिल ${esc(r.bill_no || '')}` : `💵 भुगतान ${MODE_HI[r.mode] || ''}${r.bill_no ? ` (बिल ${esc(r.bill_no)})` : ''}`}</span>
          <b class="${r.type === 'bill' ? 'out' : 'in'}">${r.type === 'bill' ? '+' : '−'}${rupee(r.amount)}</b><small>बाक़ी ${rupee(r.bal)}</small></p>
        ${r.type === 'bill' && r.lines?.length ? `<p class="hint">${r.lines.map((l) => `${esc(l.item)} ${qn(l.qty)} ${esc(l.unit)}${l.rate ? ` × ₹${qn(l.rate)}` : ''}`).join(' · ')}${num(r.extra) ? ` · ढुलाई ${rupee(r.extra)}` : ''}</p>` : ''}
        ${isOwner() ? `<button type="button" class="btn btn-soft small" data-${r.type === 'bill' ? 'delbill' : 'delpay'}="${r.id}">🗑️ ग़लत था, हटाएँ<small>Delete</small></button>` : ''}</div>`).join('') || '<p class="hint">अभी कुछ नहीं · Nothing yet</p>'}
      <p class="inv-sumrow"><span><b>कुल बाक़ी · Due</b></span><b class="${data.due > 0.009 ? 'out' : 'in'}">${rupee(data.due)}</b></p>
      <div class="row-btns"><a class="btn btn-soft small" target="_blank" rel="noopener" href="https://wa.me/${phone10(s.phone).length === 10 ? '91' + phone10(s.phone) : ''}?text=${encodeURIComponent(waText)}">💬 हिसाब भेजें<small>Share ledger</small></a></div></div>`;
    slot.querySelectorAll('[data-delbill]').forEach((b) => b.addEventListener('click', async () => {
      if (!confirm('यह पूरा बिल हटाएँ? इसका माल स्टॉक से और भुगतान हिसाब से हट जाएगा।\nDelete this whole bill? Its stock and payments are removed.')) return;
      const { data: r, error: e } = await supabase.rpc('inv_purchase_delete', { p_purchase: b.dataset.delbill });
      if (e || !r?.ok) { toast(e ? friendly(e) : r.message); return; } toast('🗑️ बिल हटा'); await reloadInv(); ctx.setSeg('sup', { ledger: id });
    }));
    slot.querySelectorAll('[data-delpay]').forEach((b) => b.addEventListener('click', async () => {
      if (!confirm('यह भुगतान हटाएँ? हिसाब (कैश बुक) से भी हटेगा।\nDelete this payment?')) return;
      const { data: r, error: e } = await supabase.rpc('inv_supplier_payment_delete', { p_id: b.dataset.delpay });
      if (e || !r?.ok) { toast(e ? friendly(e) : r.message); return; } toast('🗑️ भुगतान हटा'); renderSuppliers(box, { ledger: id });
    }));
  }

  // ------------------------------------------------------------------ stock count
  async function renderCount(box) {
    const items = getInv()?.items || [];
    if (!items.length) { box.innerHTML = '<div class="empty">पहले सामान जोड़ें · Add items first</div>'; return; }
    const cats = [...new Set(items.map((i) => i.category))];
    box.innerHTML = `<div class="card"><h2 class="sub">📋 स्टॉक गिनती <small class="en">Stock count sheet</small></h2>
        <p class="hint">गोदाम में जाकर हर सामान गिनें और यहाँ लिखें। जो ख़ाली छोड़ेंगे वह नहीं बदलेगा। सेव करते ही फ़र्क़ वाले सामान का स्टॉक ठीक हो जाएगा और रिकॉर्ड रहेगा। <span class="en">Count each item and type it; blanks are left unchanged. Saving fixes every difference in one go and keeps a record.</span></p>
        <div class="row-btns"><button type="button" class="btn btn-soft small" id="ct-copy">📋 गिनती की सूची कॉपी<small>Copy count list</small></button></div></div>
      <form id="ct-form" class="form" novalidate>${cats.map((c) => `<div class="card"><h2 class="sub">${CAT_HI[c] || esc(c)}</h2>${items.filter((i) => i.category === c).map((i) => `
        <div class="ct-row" data-id="${i.id}"><div><b>${esc(i.name)}</b><small>सिस्टम में · in app: ${qn(i.stock)} ${esc(i.unit)}</small></div>
          <input type="number" inputmode="decimal" min="0" step="any" placeholder="गिना · counted" data-stock="${i.stock}" data-cost="${i.unit_cost || 0}"><em></em></div>`).join('')}</div>`).join('')}
        <div class="card"><label>नोट <small>Note — e.g. December count</small><input name="note" maxlength="200"></label><p class="ob-q" id="ct-sum"></p>
        <button type="submit" class="btn btn-main btn-big">✔ गिनती सेव करें<small>Save count &amp; fix stock</small></button><p class="msg" id="ct-msg"></p></div></form>
      <div id="ct-past"></div>`;
    const f = $('#ct-form');
    const refresh = () => {
      let n = 0, val = 0;
      f.querySelectorAll('.ct-row').forEach((r) => { const inp = r.querySelector('input'); const em = r.querySelector('em');
        if (inp.value === '') { em.textContent = ''; em.className = ''; return; }
        const d = num(inp.value) - num(inp.dataset.stock); if (Math.abs(d) < 0.0005) { em.textContent = '✓'; em.className = 'in'; return; }
        n += 1; val += d * num(inp.dataset.cost); em.textContent = (d > 0 ? '+' : '−') + qn(Math.abs(d)); em.className = d > 0 ? 'in' : 'out'; });
      $('#ct-sum').textContent = n ? `${n} सामान में फ़र्क़${val ? ` · क़ीमत ${val > 0 ? '+' : '−'}${rupee(Math.abs(val))}` : ''} · ${n} differences` : '';
    };
    f.addEventListener('input', refresh);
    $('#ct-copy').addEventListener('click', async () => {
      const t = `📋 स्टॉक गिनती — ${hiDate(todayISO())}\n` + cats.map((c) => `\n${CAT_HI[c] || c}:\n` + items.filter((i) => i.category === c).map((i) => `☐ ${i.name} (${i.unit}) — ____`).join('\n')).join('');
      try { await navigator.clipboard.writeText(t); toast('📋 सूची कॉपी — WhatsApp पर भेजें'); } catch { prompt('Copy', t); }
    });
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      const lines = [...f.querySelectorAll('.ct-row')].map((r) => ({ item_id: r.dataset.id, counted: r.querySelector('input').value })).filter((l) => l.counted !== '');
      if (!lines.length) { $('#ct-msg').textContent = 'कम से कम एक सामान की गिनती लिखें · Enter at least one count'; $('#ct-msg').className = 'msg bad'; return; }
      if (!confirm(`${lines.length} सामान की गिनती सेव करें? फ़र्क़ वाले सामान का स्टॉक बदल जाएगा।\nSave count for ${lines.length} items?`)) return;
      const btn = f.querySelector('[type=submit]'); btn.disabled = true;
      const { data, error } = await supabase.rpc('inv_stock_count', { p_lines: lines, p_note: f.note.value.trim() || null });
      btn.disabled = false;
      if (error || !data?.ok) { $('#ct-msg').textContent = error ? friendly(error) : data.message; $('#ct-msg').className = 'msg bad'; return; }
      toast(data.changed ? `✅ ${data.changed} सामान का स्टॉक ठीक किया` : '✅ सब सही था — कोई फ़र्क़ नहीं');
      await reloadInv(); ctx.setSeg('count');
    });
    const { data: past } = await supabase.rpc('inv_counts_list');
    const pc = $('#ct-past'); if (!pc) return;
    pc.innerHTML = (past || []).length ? `<h2 class="sub">पिछली गिनती <small class="en">Past counts</small></h2><div class="list">${past.map((c) => `<details class="item"><summary><b>${new Date(c.at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}</b> · ${c.changes.length} फ़र्क़${num(c.value_diff) ? ` · ${num(c.value_diff) > 0 ? '+' : '−'}${rupee(Math.abs(c.value_diff))}` : ''}${c.by ? ` · ${esc(c.by)}` : ''}${c.note ? ` · ${esc(c.note)}` : ''}</summary>
        ${c.changes.map((x) => `<p class="inv-sumrow"><span>${esc(x.item)}: ${qn(x.was)} → ${qn(x.counted)} ${esc(x.unit)}</span><b class="${x.diff > 0 ? 'in' : 'out'}">${x.diff > 0 ? '+' : '−'}${qn(Math.abs(x.diff))}</b></p>`).join('') || '<p class="hint">सब सही था · All matched</p>'}</details>`).join('')}</div>` : '';
  }

  return { renderShowroom, renderSuppliers, renderCount };
}
