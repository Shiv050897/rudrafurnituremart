// RUDRA WORKS — Orders, Installment Payments, PDF Billing, Monthly P&L & Marketing Growth
// Parent Brand: Rudra Furniture Mart

import { buildReceipt } from '../app/receipt.js';
import { extractCustomerId, stripCustomerIdTag } from '../app/khata.js?v=2';
import { RAZORPAY_QUICK_PAY_URL as PAY_LINK_URL, openWhatsAppPayShare } from '../shared/pay-share.js?v=2';
import { buildCapitalBannerHtml, mountCapitalManager } from '../shared/capital.js?v=1';
import { buildGstLiabilityBannerHtml } from '../shared/gst.js?v=1';

const SHOP_INFO = {
  shopPhone: '+91 94517 13626',
  shopEmail: 'rudrafurnituremart@gmail.com',
  shopAddress: 'Vishwakarma Nagar, Bataubeer, Shahpur Badlapur, Jaunpur, UP 222125',
  siteUrl: 'https://rudrafurnituremart.com',
};

const MKT_CHECK_KEY = 'rw_marketing_checks_v1';
const PNL_PLAN_KEY = 'rw_pnl_next_plan_v1';

const PNL_CATEGORY_META = [
  { key: 'raw_material', label: 'कच्चा माल (लकड़ी, प्लाई, हार्डवेयर)', color: '#B45309', tip: 'थोक लकड़ी/प्लाई खरीद और कटिंग वेस्टेज कम करने पर सीधा मुनाफ़ा बढ़ेगा।' },
  { key: 'wages', label: 'कारीगर मज़दूरी व बकाया', color: '#8A4F1D', tip: 'हर कारीगर के रोज़ के काम (Work Log) से उत्पादन व समय प्रबंधन सुधारें।' },
  { key: 'transport', label: 'डीजल, गाड़ी किराया व ढुलाई', color: '#C2410C', tip: 'एक ही रूट (बदलापुर / जौनपुर) के ऑर्डर साथ में डिलीवर कर भाड़ा बचाएँ।' },
  { key: 'workshop', label: 'बिजली, मशीन मरम्मत व औजार', color: '#4B5563', tip: 'मशीनों की समय पर सर्विसिंग कराएँ ताकि अचानक बड़े मरम्मत खर्च न आएँ।' },
  { key: 'site_other', label: 'साइट, खाना-पानी व अन्य व्यापारिक खर्च', color: '#6D28D9', tip: 'अतिरिक्त साइट व छोटे दैनिक खर्चों की साप्ताहिक सीमा तय करें।' },
  { key: 'dues_other', label: 'सप्लायर / पुराना बकाया भुगतान', color: '#991B1B', tip: 'उधार चुकता करने के साथ नक़द छूट (Cash Discount) लेने की कोशिश करें।' },
];

const SEASONAL_PLAYBOOK = {
  1: { season: 'सर्दियाँ व मकर संक्रांति / लगन तैयारी', focus: 'विवाह पैकेज (बेड + अलमारी + ड्रेसिंग) और प्री-बुकिंग एडवांस', hook: 'फ़रवरी लगन से पहले आज ही बुकिंग कर मनपसंद सागौन डिज़ाइन पक्का करें।' },
  2: { season: 'वसंत पंचमी व मुख्य शादी-विवाह सीज़न', focus: 'शादी फ़र्नीचर कॉम्बो, सोफ़ा सेट व डाइनिंग टेबल', hook: 'शादी के शुभ अवसर पर पक्के सागौन-शीशम का टिकाऊ सेट सीधी कारखाना कीमत पर।' },
  3: { season: 'मार्च क्लोज़िंग व नया वित्त वर्ष', focus: 'तैयार स्टॉक क्लियरेंस, ऑफिस/दुकान काउंटर व पुराने ग्राहकों की रिकवरी', hook: 'मार्च स्पेशल: रेडी स्टॉक फ़र्नीचर पर फ़ौरन डिलीवरी और आसान किस्त सुविधा।' },
  4: { season: 'अप्रैल-मई लगन व गृह प्रवेश सीज़न', focus: 'डबल बेड, बॉक्स दीवान, अलमारी व कस्टम मुख्य दरवाज़े', hook: 'गृह प्रवेश व शादी के लिए कारखाने से सीधा मज़बूत और शानदार फ़र्नीचर।' },
  5: { season: 'तेज़ शादी सीज़न व गर्मी की तैयारी', focus: 'मॉड्यूलर अलमारी, किचन कैबिनेट व स्टडी/ऑफिस टेबल', hook: 'गर्मी की छुट्टियों में घर के नए मेकओवर और कस्टम काम पर विशेष ध्यान।' },
  6: { season: 'मानसून पूर्व मरम्मत व पॉलिश', focus: 'दरवाज़े-खिड़की, मेलामिन पॉलिश, रि-पॉलिश व कस्टम आर्डर', hook: 'बरसात से पहले दरवाज़ों और फ़र्नीचर की पॉलिश-रखरखाव कराएँ।' },
  7: { season: 'सावन व सामुदायिक कॉन्ट्रैक्ट माह', focus: 'मंदिर सिंहासन, लकड़ी के झूले, स्कूल/ऑफिस बेंच व थोक ऑर्डर', hook: 'पवित्र सावन में सागौन का नक्काशीदार घर मंदिर और कस्टम फ़र्नीचर बनवाएँ।' },
  8: { season: 'रक्षाबंधन व त्योहारी पूर्व बुकिंग', focus: 'ड्रॉइंग रूम सोफ़ा सेट, सेंटर टेबल व डाइनिंग अपडेट', hook: 'त्योहारों से पहले कस्टम सोफ़ा व डाइनिंग अभी बुक करें ताकि समय पर डिलीवरी मिले।' },
  9: { season: 'पितृपक्ष तैयारी व नवरात्रि पूर्व स्टॉक', focus: 'दशहरा-दिवाली के लिए रेडी डिस्प्ले स्टॉक तैयार करना व लीड जुटाना', hook: 'नवरात्रि शुभ आरंभ के लिए पहले से डिज़ाइन फाइनल करें।' },
  10: { season: 'नवरात्रि व दशहरा महा-सीज़न', focus: 'लिविंग रूम सोफ़ा, टीवी यूनिट, पूजा घर व डबल बेड', hook: 'त्योहारी शुभ मुहूर्त पर नया फ़र्नीचर घर लाएँ — कारखाना दाम, लाइफटाइम भरोसा।' },
  11: { season: 'दीपावली व देवउठनी एकादशी लगन', focus: 'विवाह फ़र्नीचर पैकेज, फुल होम सेटअप व तेज़ प्रोडक्शन', hook: 'देवउठनी लगन के लिए पूरा बेडरूम व सोफ़ा पैकेज 1 ही जगह से।' },
  12: { season: 'साल के अंत का विवाह व ईयर-एंड ऑफर', focus: 'रेडी स्टॉक बिक्री, बकाया वसूली और अगले साल की बुकिंग', hook: 'साल के आख़िरी ऑफ़र — आज ही छोटा एडवांस देकर दाम पक्का करें।' },
};

const MKT_CHECKLIST_ITEMS = [
  { id: 'wa_status', title: 'दुकान के बने हुए नए पीस की फ़ोटो/वीडियो WhatsApp Status पर लगाएँ (हफ़्ते में 3 बार)' },
  { id: 'old_followup', title: 'पिछले 6 माह के खुश ग्राहकों को ₹500 रेफ़रल स्कीम का मैसेज भेजें' },
  { id: 'due_collect', title: 'बाक़ी पेमेंट वाले ग्राहकों को विनम्र रिमाइंडर + Razorpay लिंक भेजें' },
  { id: 'gmaps_update', title: 'Google Maps प्रोफ़ाइल पर 4 नई फ़र्नीचर फ़ोटो और ग्राहकों के Review जुड़वाएँ' },
  { id: 'local_tieup', title: 'आसपास के पेंटर, ठेकेदार व नए बन रहे मकान मालिकों से संपर्क करें' },
];

let pdfLibPromise = null;
function loadPdfLib() {
  if (!pdfLibPromise) {
    pdfLibPromise = import('https://esm.sh/pdf-lib@1.17.1').catch((err) => {
      pdfLibPromise = null;
      throw err;
    });
  }
  return pdfLibPromise;
}

function num(v) {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

function loadJsonStore(key, fallback) {
  try {
    const raw = JSON.parse(localStorage.getItem(key) || 'null');
    return raw && typeof raw === 'object' ? raw : fallback;
  } catch {
    return fallback;
  }
}

function saveJsonStore(key, val) {
  try {
    localStorage.setItem(key, JSON.stringify(val));
  } catch { /* ignore */ }
}

const _orderSerialCache = new Map();

/**
 * Assigns stable 1-based chronological sequence serials (R1, R2, R3...)
 * oldest -> newest so each order keeps its sequence number.
 */
export function assignOrderSerials(orders) {
  const list = Array.isArray(orders) ? orders : [];
  const sorted = [...list].sort((a, b) => {
    const da = String(a?.order_date || a?.created_at || '');
    const db = String(b?.order_date || b?.created_at || '');
    return da.localeCompare(db) || String(a?.id || '').localeCompare(String(b?.id || ''));
  });
  _orderSerialCache.clear();
  sorted.forEach((o, i) => {
    if (o?.id != null) _orderSerialCache.set(String(o.id), i + 1);
  });
  return _orderSerialCache;
}

/**
 * Formats an order display name as: R<serial> <Customer Name>
 * Example: R1 Rajesh Kumar, R2 Priya Verma
 * Original order_number is preserved separately for billing & tracking.
 */
export function formatOrderTag(order, allOrders = null) {
  if (Array.isArray(allOrders) && allOrders.length) {
    assignOrderSerials(allOrders);
  }
  const rawNum = String(order?.order_number || String(order?.id || '').slice(0, 8) || 'NEW').trim();
  const cleanNum = rawNum.replace(/^#/, '') || rawNum;
  const fullName = String(order?.customer_name || 'ग्राहक').trim() || 'ग्राहक';
  const firstName = fullName.split(/\s+/)[0] || 'ग्राहक';
  const items = Array.isArray(order?.items) ? order.items : [];
  const prodNames = items.map((it) => String(it?.name || it?.product_name || '').trim()).filter(Boolean);
  let prodLabel = prodNames.length
    ? (prodNames.slice(0, 2).join(', ') + (prodNames.length > 2 ? ` +${prodNames.length - 2}` : ''))
    : String(order?.notes || 'फ़र्नीचर').trim().slice(0, 26);
  if (!prodLabel) prodLabel = 'फ़र्नीचर';

  const idKey = order?.id != null ? String(order.id) : '';
  const tailNum = (cleanNum.match(/(\d+)$/) || [])[1] || '';
  const serial = (order?.serial_no || _orderSerialCache.get(idKey) || (tailNum ? Number(tailNum) : 0) || '?');
  const tag = `R${serial} ${fullName}`;
  return {
    tag,
    serial,
    orderNumber: cleanNum,
    cleanNum,
    fullName,
    firstName,
    prodLabel,
  };
}

export function matchesOrderQuery(order, query, allOrders = null) {
  const q = String(query || '').trim().toLowerCase();
  if (!q) return true;
  const { tag, serial, orderNumber, cleanNum, firstName, prodLabel } = formatOrderTag(order, allOrders);
  const cid = extractCustomerId(order);
  const dl = extractOrderDeadline(order);
  const itemsText = (Array.isArray(order?.items) ? order.items : [])
    .map((it) => String(it?.name || it?.product_name || ''))
    .join(' ');
  const haystack = [
    tag,
    `r${serial}`,
    orderNumber,
    cleanNum,
    cid,
    dl,
    order?.order_number,
    order?.customer_name,
    firstName,
    order?.phone,
    order?.city,
    order?.state,
    order?.pincode,
    order?.invoice_number,
    prodLabel,
    itemsText,
    String(Math.round(num(order?.total))),
    String(Math.round(num(order?.due))),
  ].join(' ').toLowerCase();
  return q.split(/\s+/).every((part) => haystack.includes(part));
}

function cleanOrderStateDefaults(state) {
  if (!state.newOrderForm) {
    state.newOrderForm = {
      open: false,
      showMore: false,
      showCharges: false,
      saving: false,
      order_date: state.today,
      customer_name: '',
      phone: '',
      city: 'Jaunpur',
      address_line: '',
      email: '',
      notes: '',
      items: [{ name: '', qty: '1', rate: '', size: '' }],
      delivery_charge: '',
      discount: '',
      paid_now: '',
      payment_mode: 'cash',
      pay_ref: '',
    };
  }
  if (!state.orderPayDrafts) state.orderPayDrafts = {};
  if (state.orderSearch == null) state.orderSearch = '';
  if (!state.orderFilter) state.orderFilter = 'all';
  if (!state.orderSeg) state.orderSeg = 'ord';
  if (!state.orderPaySub) state.orderPaySub = 'pending';
  if (!state.analyticsMonth) state.analyticsMonth = state.historyMonth || state.today.slice(0, 7);
  if (!state.mktFocusTab) state.mktFocusTab = 'customers';
  if (!state.mktCustSeg) state.mktCustSeg = 'due';
}

function getOrderPayDraft(state, orderId) {
  cleanOrderStateDefaults(state);
  if (!state.orderPayDrafts[orderId]) {
    state.orderPayDrafts[orderId] = {
      amount: '',
      mode: 'cash',
      ref: '',
      entry_date: state.today,
      saving: false,
    };
  }
  return state.orderPayDrafts[orderId];
}

function calcNewOrderTotals(f) {
  const subtotal = Math.round(
    (f.items || []).reduce((sum, it) => sum + Math.max(1, Number(it.qty) || 1) * num(it.rate), 0) * 100
  ) / 100;
  const delivery = Math.round(num(f.delivery_charge) * 100) / 100;
  const discount = Math.round(num(f.discount) * 100) / 100;
  const total = Math.max(0, Math.round((subtotal + delivery - discount) * 100) / 100);
  const paid = Math.min(total, Math.round(num(f.paid_now) * 100) / 100);
  const due = Math.max(0, Math.round((total - paid) * 100) / 100);
  return { subtotal, delivery, discount, total, paid, due };
}

function payModeText(m) {
  const v = String(m || 'cash').toLowerCase();
  if (v === 'upi') return 'UPI';
  if (v === 'bank') return 'Bank Transfer';
  return 'Cash';
}

const ACTIVE_ORDER_STATUSES = [
  'received',
  'confirmed',
  'design_approved',
  'manufacturing',
  'finishing',
  'ready_for_delivery',
  'out_for_delivery',
];

const ORDER_STEPS = [
  ['received', '📥', 'ऑर्डर हुआ', 'Ordered'],
  ['confirmed', '🤝', 'पक्का हुआ', 'Confirmed'],
  ['design_approved', '📐', 'डिज़ाइन तय', 'Design OK'],
  ['manufacturing', '🔨', 'बन रहा है', 'Making'],
  ['finishing', '🎨', 'पॉलिश / फ़िनिशिंग', 'Finishing'],
  ['ready_for_delivery', '📦', 'डिलीवरी को तैयार', 'Ready'],
  ['out_for_delivery', '🚚', 'रास्ते में', 'On the way'],
  ['delivered', '🏠', 'पहुँच गया', 'Delivered'],
  ['cancelled', '❌', 'रद्द', 'Cancelled'],
];
const STEP_MAP = Object.fromEntries(ORDER_STEPS.map((s) => [s[0], s]));
const PAYST_LABELS = {
  pending: '⏳ पैसे बाक़ी',
  paid: '✅ पैसे मिले',
  partial: '🌗 आधे पैसे',
  refunded: '↩️ लौटाए',
};
const ENQ_LABELS = {
  new: ['🆕', 'नई', 'New'],
  contacted: ['📞', 'बात हुई', 'Called'],
  quoted: ['💬', 'दाम बताया', 'Price told'],
  in_progress: ['🔨', 'काम चल रहा', 'In progress'],
  completed: ['✅', 'पूरा', 'Done'],
  closed: ['🔒', 'बंद', 'Closed'],
};

const DEADLINE_RE = /\[DEADLINE:(\d{4}-\d{2}-\d{2})\]/;
function extractOrderDeadline(o) {
  if (!o) return '';
  if (o.deadline_date && /^\d{4}-\d{2}-\d{2}$/.test(String(o.deadline_date))) return String(o.deadline_date);
  const src = String(o.internal_notes || o.notes || '');
  const m = src.match(DEADLINE_RE);
  return m ? m[1] : '';
}
function cleanInternalNotes(text) {
  return stripCustomerIdTag(
    String(text || '').replace(/\s*\[DEADLINE:\d{4}-\d{2}-\d{2}\]\s*/g, ' ')
  ).replace(/\s{2,}/g, ' ').trim();
}
function deadlineMeta(dl, status, todayStr, fmtDate) {
  if (!dl) return { cls: 'is-empty', label: '📅 डेडलाइन नहीं है · No deadline' };
  const dtStr = fmtDate ? fmtDate(dl) : dl;
  if (status === 'delivered' || status === 'completed' || status === 'cancelled') {
    return { cls: 'is-done', label: `📅 डेडलाइन: ${dtStr}` };
  }
  const baseToday = todayStr || new Date().toISOString().slice(0, 10);
  const diff = Math.round((new Date(dl + 'T00:00') - new Date(baseToday + 'T00:00')) / 86400000);
  if (diff < 0) return { cls: 'is-overdue', label: `🚨 ${Math.abs(diff)} दिन लेट · ${dtStr}` };
  if (diff === 0) return { cls: 'is-soon', label: `⏰ आज डेडलाइन · ${dtStr}` };
  if (diff <= 3) return { cls: 'is-soon', label: `⏰ ${diff} दिन बाक़ी · ${dtStr}` };
  return { cls: 'is-ok', label: `📅 डेडलाइन: ${dtStr} (${diff} दिन बाक़ी)` };
}
function validPhone10(v) {
  let d = String(v || '').replace(/\D/g, '');
  if (d.length === 12 && d.startsWith('91')) d = d.slice(2);
  if (d.length === 11 && d.startsWith('0')) d = d.slice(1);
  return /^[6-9][0-9]{9}$/.test(d) ? d : '';
}
function normalizeOrderStatus(st) {
  const s = String(st || 'received').toLowerCase();
  if (s === 'completed') return 'delivered';
  if (s === 'ready') return 'ready_for_delivery';
  if (s === 'in_progress') return 'manufacturing';
  return STEP_MAP[s] ? s : 'received';
}
function ordStatusLabel(st) {
  const norm = normalizeOrderStatus(st);
  const row = STEP_MAP[norm] || STEP_MAP.received;
  return `${row[1]} ${row[2]}`;
}
function openOrderSummaryModal(order, ctx, linkedPrj) {
  const { esc, money, fmtDate, openModal, state } = ctx;
  const { tag, orderNumber } = formatOrderTag(order, state.orders);
  const normSt = normalizeOrderStatus(order.status);
  const st = STEP_MAP[normSt] || STEP_MAP.received;
  const items = Array.isArray(order.items) ? order.items : [];
  const itemSum = items.reduce((acc, it) => {
    const q = Math.max(1, Number(it?.qty ?? it?.quantity) || 1);
    const r = num(it?.rate ?? it?.unit_price);
    return acc + (num(it?.amount ?? it?.line_total) || Math.round(q * r * 100) / 100);
  }, 0);
  const delivery = num(order.delivery_charge);
  const discount = num(order.discount);
  const rawTotal = num(order.total);
  const total = rawTotal > 0 ? rawTotal : (itemSum > 0 ? Math.max(0, Math.round((itemSum + delivery - discount) * 100) / 100) : 0);
  const paid = num(order.paid);
  const due = Math.max(0, Math.round((total - paid) * 100) / 100);
  const isAmountMissing = normSt !== 'cancelled' && total <= 0.01 && paid <= 0.01;
  const subtotal = num(order.subtotal) || itemSum || total;
  const cid = extractCustomerId(order);
  const dlVal = extractOrderDeadline(order);
  const dlInfo = deadlineMeta(dlVal, normSt, state.today, fmtDate);
  const payments = Array.isArray(order.payments) ? order.payments : [];
  const dateStr = String(order.order_date || order.created_at || '').slice(0, 10);
  const addrFull = [order.address_line, order.city, order.state, order.pincode].filter(Boolean).join(', ');
  const cleanNote = cleanInternalNotes(order.internal_notes);
  const dPhone = validPhone10(order.phone);

  openModal({
    title: `📋 पूरा ऑर्डर सारांश · ${tag}`,
    html: `
      <div class="rw-ord-sum-modal">
        <div class="rw-ord-badges-row" style="margin-bottom:10px">
          <span class="rw-ord-uid">🆔 #${esc(orderNumber)}</span>
          ${cid ? `<span class="rw-ord-cid">👤 ${esc(cid)}</span>` : ''}
          ${dateStr ? `<span class="rw-ord-pill">📅 ${fmtDate(dateStr)}</span>` : ''}
          <span class="rw-ord-pill">${st[1]} ${st[2]}</span>
          ${linkedPrj ? `<span class="rw-ord-pill is-prj">🏗️ ${esc(linkedPrj.project_code)}</span>` : ''}
        </div>

        <div class="rw-ord-dl-line ${dlInfo.cls}" style="margin-bottom:10px">${esc(dlInfo.label)}</div>

        <div class="rw-ord-sum-sec">
          <b>👤 ग्राहक विवरण · Customer</b>
          <div>${esc(order.customer_name || 'ग्राहक')}</div>
          ${dPhone ? `<div>📞 <a href="tel:${dPhone}" class="rw-ord-tel-inline">${dPhone}</a></div>` : ''}
          ${order.email ? `<div>📧 ${esc(order.email)}</div>` : ''}
          ${addrFull ? `<div>🏠 ${esc(addrFull)}</div>` : ''}
        </div>

        <div class="rw-ord-sum-sec">
          <b>🛋️ सामान विवरण · Items (${items.length})</b>
          ${items.length ? items.map((it, i) => `
            <div class="rw-ord-item-row" style="margin-top:4px">
              <div>
                ${i + 1}. <b>${esc(it.name || 'फ़र्नीचर')}</b> × ${esc(it.qty || 1)}
                ${it.size ? `<br><span>${esc(it.size)}</span>` : ''}
                ${it.rate ? `<br><span>दर: ${money(it.rate)} / पीस</span>` : ''}
              </div>
              <strong class="num">${it.amount ? money(it.amount) : (it.rate ? money(num(it.rate) * Math.max(1, Number(it.qty) || 1)) : '—')}</strong>
            </div>
          `).join('') : '<div class="rw-hint">सामान विवरण उपलब्ध नहीं</div>'}
        </div>

        <div class="rw-ord-sum-sec">
          <b>💰 बिल हिसाब · Bill Summary</b>
          <div class="rw-bill-row"><span>उप-कुल (Subtotal)</span><strong class="num">${money(subtotal)}</strong></div>
          ${delivery > 0 ? `<div class="rw-bill-row"><span>🚚 डिलीवरी</span><strong class="num">+${money(delivery)}</strong></div>` : ''}
          ${discount > 0 ? `<div class="rw-bill-row"><span>🎟️ छूट (Discount)</span><strong class="num" style="color:var(--in-dark)">-${money(discount)}</strong></div>` : ''}
          <div class="rw-bill-row" style="border-top:1px solid var(--line);padding-top:6px;margin-top:4px"><span>कुल ऑर्डर</span><strong class="num">${money(total)}</strong></div>
          <div class="rw-bill-row"><span>कुल जमा (Paid)</span><strong class="num" style="color:var(--in-dark)">${money(paid)}</strong></div>
          <div class="rw-bill-row"><span>बाक़ी (Balance)</span><strong class="num" style="color:${isAmountMissing ? '#B45309' : (due > 0.01 ? 'var(--out-dark)' : 'var(--in-dark)')}">${isAmountMissing ? '⏳ रक़म सिंक बाकी' : (due > 0.01 ? money(due) : '₹0 (पूरा जमा)')}</strong></div>
          ${isAmountMissing ? `<div class="rw-ord-sync-hint">⏳ ऑर्डर की रक़म अभी सिंक नहीं हुई है — Rudra Management (Admin/MD) ऐप खोलते ही सही बिल अपने-आप दिखेगा।</div>` : ''}
          ${order.invoice_number ? `<div class="rw-bill-row"><span>🧾 बिल नं.</span><strong>${esc(order.invoice_number)}</strong></div>` : ''}
          ${order.payment_method ? `<div class="rw-bill-row"><span>भुगतान माध्यम</span><strong>${esc(String(order.payment_method).toUpperCase())}</strong></div>` : ''}
          ${order.payment_plan === 'advance' && num(order.advance_amount) > 0 ? `<div class="rw-bill-row"><span>तय एडवांस</span><strong>${money(order.advance_amount)}</strong></div>` : ''}
        </div>

        ${order.notes ? `<div class="rw-ord-sum-sec"><b>📝 ऑर्डर नोट</b><div>${esc(order.notes)}</div></div>` : ''}
        ${cleanNote ? `<div class="rw-ord-sum-sec"><b>🔒 अंदरूनी / वर्कशॉप नोट</b><div>${esc(cleanNote)}</div></div>` : ''}

        ${payments.length ? `
          <div class="rw-ord-sum-sec">
            <b>💳 किस्त इतिहास (${payments.length})</b>
            ${payments.map((p, k) => `
              <div class="rw-inst-row">
                <span>#${k + 1} · ${p.date ? fmtDate(String(p.date).slice(0, 10)) : '—'} · ${payModeText(p.mode)}${p.ref ? ` · ${esc(p.ref)}` : ''}${p.status === 'pending' ? ' ⏳' : ' ✅'}</span>
                <strong class="num" style="color:var(--in-dark)">+${money(p.amount)}</strong>
              </div>
            `).join('')}
          </div>
        ` : ''}
      </div>
    `,
  });
}

// ---------- PDF Bill & Installment Receipt Generator ----------
export async function openBillGeneratorModal(order, ctx, initialKind = '') {
  const { state, api, esc, money, fmtDate, toast, openModal, closeModal } = ctx;
  const total = num(order.total);
  const paid = num(order.paid);
  const due = Math.max(0, Math.round((total - paid) * 100) / 100);
  const payments = Array.isArray(order.payments) ? order.payments : [];
  const lastPay = payments.length ? payments[payments.length - 1] : null;
  const { tag } = formatOrderTag(order);

  let billType = initialKind;
  if (!billType) {
    billType = due <= 0.01 ? 'final_paid' : (paid > 0.01 ? 'installment' : 'new_order');
  }

  let busy = false;
  let generatedFile = null;
  let generatedUrl = '';

  const buildDataForType = (kind, officialInvoiceNo = '') => {
    const receiptBase = officialInvoiceNo || order.invoice_number || `RF-${String(order.order_number || order.id).slice(-6).toUpperCase()}`;
    const orderDate = String(order.order_date || order.created_at || state.today).slice(0, 10);
    const items = (Array.isArray(order.items) && order.items.length)
      ? order.items.map((it) => {
          const qty = Math.max(1, Number(it.qty) || 1);
          const rate = num(it.rate);
          const amount = num(it.amount) || Math.round(qty * rate * 100) / 100;
          return {
            name: it.name || 'Furniture Item',
            detail: it.size || '',
            qty,
            rate: rate || (qty ? Math.round((amount / qty) * 100) / 100 : amount),
            amount,
          };
        })
      : [{ name: order.notes || 'Furniture Order', detail: '', qty: 1, rate: total, amount: total }];

    const subtotal = num(order.subtotal) || items.reduce((s, it) => s + it.amount, 0) || total;
    const isFinal = kind === 'final_paid';
    const isInst = kind === 'installment';
    const docTitle = isFinal ? 'BILL / INVOICE' : (isInst ? 'PAYMENT RECEIPT (PART PAYMENT)' : 'ORDER BILL / ESTIMATE');
    const thisPayment = isInst && lastPay ? num(lastPay.amount) : paid;
    const payMode = lastPay ? payModeText(lastPay.mode) : (paid > 0 ? 'Cash / UPI' : 'Due on Delivery');
    const payRef = lastPay?.ref || '';
    const paidOn = lastPay?.date ? String(lastPay.date).slice(0, 10) : state.today;

    return {
      docTitle,
      receiptNo: isInst ? `${receiptBase}-P${Math.max(1, payments.length)}` : receiptBase,
      receiptDate: state.today,
      isPartial: due > 0.01,
      customerName: order.customer_name || 'Customer',
      customerPhone: order.phone || '',
      customerEmail: order.email || '',
      customerAddress: [order.address_line, order.city].filter(Boolean).join(', '),
      orderNo: order.order_number || String(order.id).slice(0, 8),
      orderDate,
      payMode,
      payRef,
      paidOn: paid > 0 ? paidOn : 'Pending',
      items,
      subtotal,
      delivery: num(order.delivery_charge),
      discount: num(order.discount),
      total,
      paid,
      thisPayment: isInst ? thisPayment : 0,
      balance: due,
      ...SHOP_INFO,
    };
  };

  const makePdf = async (kind) => {
    busy = true;
    renderModalBody();
    try {
      let invNo = order.invoice_number || '';
      if (!invNo && (kind === 'final_paid' || paid > 0)) {
        const billRes = await api(`/api/rw/orders/${encodeURIComponent(order.id)}/bill`, { method: 'POST', body: {} });
        if (billRes?.ok && billRes.invoice_number) {
          invNo = billRes.invoice_number;
          order.invoice_number = invNo;
          ctx.broadcastLive?.({ type: 'rw:data', entity: 'bills', action: 'generate', order_id: order.id, invoice_number: invNo });
        }
      }
      const pdfLib = await loadPdfLib();
      const d = buildDataForType(kind, invNo);
      const bytes = await buildReceipt(pdfLib, d);
      const blob = new Blob([bytes], { type: 'application/pdf' });
      if (generatedUrl) URL.revokeObjectURL(generatedUrl);
      generatedUrl = URL.createObjectURL(blob);
      const safeSlug = String(d.receiptNo || order.order_number || 'bill').replace(/[^a-zA-Z0-9_-]/g, '-');
      generatedFile = new File([blob], `Rudra-Furniture-${safeSlug}.pdf`, { type: 'application/pdf' });
      busy = false;
      renderModalBody();
    } catch (err) {
      busy = false;
      renderModalBody();
      toast('PDF बिल तैयार करने में समस्या आई — इंटरनेट जाँचें');
      console.warn('Bill generation failed:', err);
    }
  };

  let modalEl = null;
  const renderModalBody = () => {
    if (!modalEl) return;
    const d = buildDataForType(billType);
    const kindLabel = billType === 'final_paid'
      ? '✅ पूरा जमा फाइनल बिल'
      : billType === 'installment'
        ? '💵 किस्त भुगतान रसीद'
        : '🆕 नया ऑर्डर बिल';
    modalEl.innerHTML = `
      <div class="rw-bill-box">
        <div class="rw-bill-tag">${esc(tag)}</div>
        <div class="rw-mode-row" style="margin:10px 0">
          <button type="button" class="rw-choice-btn in ${billType === 'new_order' ? 'active' : ''}" data-bill-kind="new_order">🆕 ऑर्डर बिल</button>
          <button type="button" class="rw-choice-btn in ${billType === 'installment' ? 'active' : ''}" data-bill-kind="installment" ${payments.length ? '' : 'disabled'}>💵 किस्त रसीद</button>
          <button type="button" class="rw-choice-btn in ${billType === 'final_paid' ? 'active' : ''}" data-bill-kind="final_paid">✅ फाइनल बिल</button>
        </div>

        <div class="rw-bill-preview">
          <div class="rw-bill-row"><span>दस्तावेज़</span><strong>${kindLabel}</strong></div>
          <div class="rw-bill-row"><span>रसीद / बिल नं.</span><strong class="num">${esc(d.receiptNo)}</strong></div>
          <div class="rw-bill-row"><span>कुल ऑर्डर</span><strong class="num">${money(total)}</strong></div>
          <div class="rw-bill-row"><span>कुल जमा</span><strong class="num" style="color:var(--in-dark)">${money(paid)}</strong></div>
          ${billType === 'installment' && d.thisPayment > 0 ? `<div class="rw-bill-row"><span>ताज़ा किस्त</span><strong class="num" style="color:var(--in)">${money(d.thisPayment)}</strong></div>` : ''}
          <div class="rw-bill-row"><span>बाक़ी</span><strong class="num" style="color:${due > 0.01 ? 'var(--out-dark)' : 'var(--in-dark)'}">${due > 0.01 ? money(due) : '₹0 (पूरा जमा)'}</strong></div>
        </div>

        ${busy ? `<div class="rw-hint" style="text-align:center;font-weight:700;margin:10px 0">⏳ A4 PDF बिल तैयार हो रहा है…</div>` : ''}

        <div class="rw-btn-row" style="margin-top:12px">
          <button type="button" class="rw-btn primary" id="rw-bill-dl" ${busy || !generatedUrl ? 'disabled' : ''}>⬇️ PDF डाउनलोड करें</button>
          <button type="button" class="rw-btn in" id="rw-bill-share" ${busy || !generatedFile ? 'disabled' : ''}>📤 PDF शेयर करें</button>
        </div>
        <div class="rw-btn-row" style="margin-top:8px">
          <button type="button" class="rw-btn soft" id="rw-bill-wa">💬 WhatsApp विवरण व लिंक भेजें</button>
        </div>
      </div>
    `;

    modalEl.querySelectorAll('[data-bill-kind]').forEach((b) => {
      b.addEventListener('click', () => {
        billType = b.dataset.billKind;
        makePdf(billType);
      });
    });
    modalEl.querySelector('#rw-bill-dl')?.addEventListener('click', () => {
      if (!generatedUrl || !generatedFile) return;
      const a = document.createElement('a');
      a.href = generatedUrl;
      a.download = generatedFile.name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      toast('📄 PDF बिल डाउनलोड हो गया ✓');
    });
    modalEl.querySelector('#rw-bill-share')?.addEventListener('click', async () => {
      if (!generatedFile) return;
      try {
        if (navigator.canShare && navigator.canShare({ files: [generatedFile] })) {
          await navigator.share({
            files: [generatedFile],
            title: `${tag} — Rudra Furniture Mart`,
            text: `नमस्ते ${order.customer_name || 'जी'}, रुद्र फ़र्नीचर मार्ट से आपका ${kindLabel}। कुल: ${money(total)}, जमा: ${money(paid)}${due > 0.01 ? `, बाक़ी: ${money(due)}` : ''}।`,
          });
          return;
        }
      } catch (e) {
        if (e?.name === 'AbortError') return;
      }
      const a = document.createElement('a');
      a.href = generatedUrl;
      a.download = generatedFile.name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      toast('PDF डाउनलोड हुआ — WhatsApp पर अटैच कर दें ✓');
    });
    modalEl.querySelector('#rw-bill-wa')?.addEventListener('click', () => {
      const cleanPh = String(order.phone || '').replace(/\D/g, '').slice(-10);
      const target = cleanPh.length === 10 ? `91${cleanPh}` : '';
      const lines = [
        `*Rudra Furniture Mart · बिल विवरण*`,
        `ऑर्डर: ${tag}`,
        `कुल रक़म: ${money(total)}`,
        `जमा हो चुका: ${money(paid)}`,
        due > 0.01 ? `बाक़ी रक़म: ${money(due)}` : `स्थिति: ✅ पूरा भुगतान हो चुका`,
        billType === 'installment' && lastPay ? `ताज़ा किस्त: ${money(lastPay.amount)} (${payModeText(lastPay.mode)})` : '',
        due > 0.01 ? `\nऑनलाइन भुगतान लिंक (Razorpay): ${PAY_LINK_URL}` : `\nऑनलाइन बिल देखें: ${SHOP_INFO.siteUrl}/order-bill`,
      ].filter(Boolean).join('\n');
      const waUrl = `https://wa.me/${target}?text=${encodeURIComponent(lines)}`;
      const a = document.createElement('a');
      a.href = waUrl;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      document.body.appendChild(a);
      a.click();
      a.remove();
    });
  };

  openModal({
    title: '🧾 बिल व रसीद (PDF)',
    html: '<div id="rw-bill-modal-body"></div>',
    onBind: (el) => {
      modalEl = el.querySelector('#rw-bill-modal-body');
      renderModalBody();
      makePdf(billType);
    },
  });
}

// ============================================================================
// 1. ORDERS TAB (नया ऑर्डर · किस्त भुगतान · आसान खोज · PDF बिल)
// ============================================================================
export function renderOrdersView(ctx) {
  const { state, esc, money, fmtDate } = ctx;
  cleanOrderStateDefaults(state);
  const nf = state.newOrderForm;
  const calc = calcNewOrderTotals(nf);
  const catalogProducts = Array.isArray(state.products) ? state.products : [];

  const allOrders = [...(state.orders || [])].sort((a, b) => {
    const aAct = ACTIVE_ORDER_STATUSES.includes(normalizeOrderStatus(a.status)) ? 1 : 0;
    const bAct = ACTIVE_ORDER_STATUSES.includes(normalizeOrderStatus(b.status)) ? 1 : 0;
    if (aAct !== bAct) return bAct - aAct;
    return String(b.created_at || b.order_date || '').localeCompare(String(a.created_at || a.order_date || ''));
  });
  assignOrderSerials(state.orders);

  const nonCancelled = allOrders.filter((o) => normalizeOrderStatus(o.status) !== 'cancelled');
  const activeCount = nonCancelled.filter((o) => ACTIVE_ORDER_STATUSES.includes(normalizeOrderStatus(o.status))).length;
  const dueCount = nonCancelled.filter((o) => num(o.due) > 0.01).length;
  const paidCount = nonCancelled.filter((o) => num(o.due) <= 0.01 && num(o.total) > 0).length;
  const doneCount = nonCancelled.filter((o) => normalizeOrderStatus(o.status) === 'delivered').length;
  const cancelCount = allOrders.length - nonCancelled.length;

  const enquiries = Array.isArray(state.enquiries) ? state.enquiries : [];
  const newEnqCount = enquiries.filter((e) => e.status === 'new').length;

  // Flatten payment submissions across all orders (matching Management Payments segment)
  const flatPayments = [];
  for (const o of allOrders) {
    const pays = Array.isArray(o.payments) ? o.payments : [];
    for (const p of pays) {
      flatPayments.push({
        ...p,
        order_id: o.id,
        order_number: o.order_number,
        customer_name: o.customer_name,
        phone: o.phone,
        total: num(o.total),
        paid: num(o.paid),
        due: num(o.due),
        invoice_number: o.invoice_number || '',
      });
    }
  }
  const pendingPays = flatPayments.filter((p) => p.status === 'pending').sort((a, b) => String(b.submitted_at || b.date || '').localeCompare(String(a.submitted_at || a.date || '')));
  const verifiedPaysAll = flatPayments.filter((p) => p.status === 'verified').sort((a, b) => String(b.verified_at || b.date || '').localeCompare(String(a.verified_at || a.date || '')));

  const filteredOrders = allOrders.filter((o) => {
    const stNorm = normalizeOrderStatus(o.status);
    if (state.orderFilter === 'active' && !ACTIVE_ORDER_STATUSES.includes(stNorm)) return false;
    if (state.orderFilter === 'due' && (stNorm === 'cancelled' || !(num(o.due) > 0.01))) return false;
    if (state.orderFilter === 'paid' && (stNorm === 'cancelled' || !(num(o.due) <= 0.01 && num(o.total) > 0))) return false;
    if (state.orderFilter === 'done' && stNorm !== 'delivered') return false;
    if (state.orderFilter === 'cancelled' && stNorm !== 'cancelled') return false;
    return matchesOrderQuery(o, state.orderSearch);
  });

  const sumEligible = filteredOrders.filter((o) => normalizeOrderStatus(o.status) !== 'cancelled');
  const sumTotal = sumEligible.reduce((s, o) => s + num(o.total), 0);
  const sumPaid = sumEligible.reduce((s, o) => s + num(o.paid), 0);
  const sumDue = sumEligible.reduce((s, o) => s + num(o.due), 0);

  const projectByOrder = new Map();
  for (const pr of Array.isArray(state.projects) ? state.projects : []) {
    if (pr?.order_id) projectByOrder.set(String(pr.order_id), pr);
    if (pr?.order_number) projectByOrder.set(`no:${String(pr.order_number)}`, pr);
  }

  const seg = state.orderSeg || 'ord';
  const paySub = state.orderPaySub || 'pending';
  const qLower = String(state.orderSearch || '').trim().toLowerCase();
  const shownPays = (paySub === 'pending' ? pendingPays : verifiedPaysAll).filter((p) => {
    if (!qLower) return true;
    return [p.order_number, p.customer_name, p.phone, p.ref, p.invoice_number].some((v) => String(v || '').toLowerCase().includes(qLower));
  });
  const shownEnqs = enquiries.filter((e) => {
    if (!qLower) return true;
    return [e.name, e.phone, e.furniture_type, e.material, e.requirements].some((v) => String(v || '').toLowerCase().includes(qLower));
  });

  return `
    <div class="rw-view-head">
      <h1 class="rw-view-title">🛒 ऑर्डर और ग्राहक</h1>
      <button type="button" class="rw-btn ${nf.open ? 'soft' : 'primary'} sm" id="ord-toggle-new">
        ${nf.open ? '✖ बंद करें' : '+ नया ऑर्डर'}
      </button>
    </div>

    <div class="rw-ord-seg" role="group" aria-label="ऑर्डर सूची">
      <button type="button" class="${seg === 'ord' ? 'active' : ''}" data-ord-seg="ord">
        🛒 ऑर्डर ${activeCount ? `<b class="rw-ord-seg-b">${activeCount}</b>` : ''}
      </button>
      <button type="button" class="${seg === 'pay' ? 'active' : ''}" data-ord-seg="pay">
        💳 भुगतान ${pendingPays.length ? `<b class="rw-ord-seg-b warn">${pendingPays.length}</b>` : ''}
      </button>
      <button type="button" class="${seg === 'enq' ? 'active' : ''}" data-ord-seg="enq">
        📝 पूछताछ ${newEnqCount ? `<b class="rw-ord-seg-b warn">${newEnqCount}</b>` : ''}
      </button>
    </div>

    <datalist id="rw-ord-catalog">
      ${catalogProducts.map((p) => `<option value="${esc(p.name)}">${p.category ? esc(p.category) : ''}</option>`).join('')}
    </datalist>

    ${nf.open && seg === 'ord' ? `
      <section class="rw-card rw-new-order-card">
        <div class="rw-card-head" style="margin-bottom:10px">
          <h2>🆕 नया ऑर्डर बनाएँ</h2>
          <input type="date" id="no-date" value="${esc(nf.order_date)}" style="min-height:38px;padding:4px 8px;border:1.5px solid var(--line-strong);border-radius:10px;background:#fff;font:700 13.5px inherit">
        </div>

        <div class="rw-grid-2 stack-sm">
          <div class="rw-field">
            <label>ग्राहक का नाम *</label>
            <input type="text" id="no-name" value="${esc(nf.customer_name)}" placeholder="पूरा नाम लिखें">
          </div>
          <div class="rw-field">
            <label>मोबाइल नंबर (वैकल्पिक)</label>
            <input type="tel" inputmode="numeric" id="no-phone" value="${esc(nf.phone)}" placeholder="10 अंक">
          </div>
        </div>

        <button type="button" class="rw-mini-link" id="no-toggle-more" style="margin-bottom:10px">
          ${nf.showMore ? '▴ पता / नोट छुपाएँ' : '▾ शहर, पता व नोट लिखें'}
        </button>

        ${nf.showMore ? `
          <div class="rw-grid-2 stack-sm" style="margin-bottom:8px">
            <div class="rw-field">
              <label>शहर / गाँव</label>
              <input type="text" id="no-city" value="${esc(nf.city)}" placeholder="Jaunpur / बदलापुर">
            </div>
            <div class="rw-field">
              <label>ईमेल (वैकल्पिक)</label>
              <input type="email" id="no-email" value="${esc(nf.email)}" placeholder="customer@email.com">
            </div>
          </div>
          <div class="rw-field">
            <label>पूरा पता</label>
            <input type="text" id="no-addr" value="${esc(nf.address_line)}" placeholder="मकान नं., मोहल्ला / गाँव">
          </div>
          <div class="rw-field">
            <label>ऑर्डर नोट</label>
            <input type="text" id="no-notes" value="${esc(nf.notes)}" placeholder="रंग, लकड़ी या डिलीवरी समय">
          </div>
        ` : ''}

        <div style="font-size:13px;font-weight:800;color:var(--walnut);margin:6px 0">🛋️ फ़र्नीचर व दाम (दाम ख़ाली है — ख़ुद लिखें)</div>
        ${nf.items.map((it, idx) => `
          <div class="rw-subitem-box" data-no-item="${idx}">
            <div class="rw-subitem-head">
              <span>सामान #${idx + 1}</span>
              ${nf.items.length > 1 ? `<button type="button" class="rw-del-btn" data-no-del-item="${idx}">✖</button>` : ''}
            </div>
            <div class="rw-field">
              <label>सामान का नाम *</label>
              <input type="text" list="rw-ord-catalog" data-no-it="${idx}:name" value="${esc(it.name)}" placeholder="चुनें या नाम लिखें">
            </div>
            <div class="rw-grid-2">
              <div class="rw-field">
                <label>संख्या (Qty)</label>
                <input type="number" inputmode="numeric" min="1" data-no-it="${idx}:qty" value="${esc(it.qty)}" placeholder="1">
              </div>
              <div class="rw-field">
                <label>प्रति पीस दाम (₹) *</label>
                <input type="number" inputmode="decimal" class="big-amt" data-no-it="${idx}:rate" value="${esc(it.rate)}" placeholder="₹ लिखें">
              </div>
            </div>
            <div class="rw-field" style="margin-bottom:0">
              <label>साइज़ / विवरण (वैकल्पिक)</label>
              <input type="text" data-no-it="${idx}:size" value="${esc(it.size)}" placeholder="जैसे: 6x6 फ़ीट, सागौन">
            </div>
          </div>
        `).join('')}

        <div class="rw-btn-row" style="margin-bottom:10px">
          <button type="button" class="rw-btn soft sm" id="no-add-item">+ और सामान जोड़ें</button>
          <button type="button" class="rw-btn soft sm" id="no-toggle-charges">${nf.showCharges ? '▴ डिलीवरी/छूट बंद' : '+ डिलीवरी / छूट'}</button>
        </div>

        ${nf.showCharges ? `
          <div class="rw-grid-2" style="margin-bottom:10px">
            <div class="rw-field">
              <label>डिलीवरी चार्ज (₹)</label>
              <input type="number" inputmode="decimal" id="no-delivery" value="${esc(nf.delivery_charge)}" placeholder="₹ लिखें">
            </div>
            <div class="rw-field">
              <label>छूट / डिस्काउंट (₹)</label>
              <input type="number" inputmode="decimal" id="no-discount" value="${esc(nf.discount)}" placeholder="₹ लिखें">
            </div>
          </div>
        ` : ''}

        <div class="rw-total-box in" style="margin-bottom:12px">
          <span>कुल ऑर्डर रक़म</span>
          <span class="amt num" id="no-grand-total">${money(calc.total)}</span>
        </div>

        <div class="rw-field">
          <label>आज जमा / एडवांस (₹) (पूरा बाक़ी हो तो ख़ाली छोड़ें)</label>
          <input type="number" inputmode="decimal" class="big-amt" id="no-paid-now" value="${esc(nf.paid_now)}" placeholder="₹ लिखें">
        </div>

        <div class="rw-field">
          <label>भुगतान तरीका</label>
          <div class="rw-mode-row">
            <button type="button" class="rw-choice-btn in ${nf.payment_mode === 'cash' ? 'active' : ''}" data-no-mode="cash">💵 नक़द</button>
            <button type="button" class="rw-choice-btn in ${nf.payment_mode === 'upi' ? 'active' : ''}" data-no-mode="upi">📲 UPI</button>
            <button type="button" class="rw-choice-btn in ${nf.payment_mode === 'bank' ? 'active' : ''}" data-no-mode="bank">🏦 बैंक</button>
          </div>
        </div>

        ${nf.payment_mode !== 'cash' ? `
          <div class="rw-field">
            <label>UTR / रेफ़रेंस नं. (वैकल्पिक)</label>
            <input type="text" id="no-pay-ref" value="${esc(nf.pay_ref)}" placeholder="UTR या ट्रांज़ैक्शन नंबर">
          </div>
        ` : ''}

        <div class="rw-summary-3" style="margin-bottom:12px">
          <div class="rw-summary-cell"><small>कुल बिल</small><strong class="num" id="no-sum-tot">${money(calc.total)}</strong></div>
          <div class="rw-summary-cell"><small>आज जमा</small><strong class="num" style="color:var(--in-dark)" id="no-sum-paid">${money(calc.paid)}</strong></div>
          <div class="rw-summary-cell"><small>बाक़ी</small><strong class="num" style="color:${calc.due > 0 ? 'var(--out-dark)' : 'var(--in-dark)'}" id="no-sum-due">${money(calc.due)}</strong></div>
        </div>

        <button type="button" class="rw-btn in full" id="no-save-btn" ${nf.saving ? 'disabled' : ''}>
          ${nf.saving ? '⏳ सेव हो रहा है…' : '✅ नया ऑर्डर सेव करें'}
        </button>
      </section>
    ` : ''}

    <!-- Search Bar -->
    <div class="rw-card" style="padding:12px">
      <div class="rw-search-wrap">
        <span class="ico">🔍</span>
        <input type="search" id="ord-search" value="${esc(state.orderSearch)}" placeholder="${seg === 'ord' ? 'खोजें: R1, RFM-..., Customer ID, नाम, मोबाइल या सामान...' : seg === 'pay' ? 'खोजें: ऑर्डर नं., नाम, मोबाइल या UTR...' : 'खोजें: नाम, मोबाइल, फ़र्नीचर या विवरण...'}">
        ${state.orderSearch ? `<button type="button" class="rw-search-clr" id="ord-search-clr" aria-label="साफ़ करें">✖</button>` : ''}
      </div>
      ${seg === 'ord' ? `
        <div class="rw-ord-chips">
          <button type="button" class="rw-ord-chip ${state.orderFilter === 'all' ? 'active' : ''}" data-ord-flt="all">सभी (${allOrders.length})</button>
          <button type="button" class="rw-ord-chip ${state.orderFilter === 'active' ? 'active' : ''}" data-ord-flt="active">चालू (${activeCount})</button>
          <button type="button" class="rw-ord-chip out ${state.orderFilter === 'due' ? 'active' : ''}" data-ord-flt="due">बाक़ी (${dueCount})</button>
          <button type="button" class="rw-ord-chip in ${state.orderFilter === 'paid' ? 'active' : ''}" data-ord-flt="paid">पूरा जमा (${paidCount})</button>
          <button type="button" class="rw-ord-chip ${state.orderFilter === 'done' ? 'active' : ''}" data-ord-flt="done">पहुँच गया (${doneCount})</button>
          ${cancelCount ? `<button type="button" class="rw-ord-chip ${state.orderFilter === 'cancelled' ? 'active' : ''}" data-ord-flt="cancelled">रद्द (${cancelCount})</button>` : ''}
        </div>
      ` : seg === 'pay' ? `
        <div class="rw-mode-row" style="margin-top:8px">
          <button type="button" class="rw-choice-btn in ${paySub === 'pending' ? 'active' : ''}" data-ord-psub="pending">⏳ लंबित (${pendingPays.length})</button>
          <button type="button" class="rw-choice-btn in ${paySub === 'verified' ? 'active' : ''}" data-ord-psub="verified">✅ पक्के (${verifiedPaysAll.length})</button>
        </div>
      ` : ''}
    </div>

    ${seg === 'pay' ? `
      ${shownPays.length ? shownPays.map((p, idx) => {
        const dPhone = validPhone10(p.phone);
        const dtStr = String(paySub === 'pending' ? (p.submitted_at || p.date) : (p.verified_at || p.date)).slice(0, 10);
        return `
          <article class="rw-ord-card" style="padding:12px">
            <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px">
              <div>
                <div class="rw-ord-rf-title">${idx + 1}. ${esc(p.customer_name || 'ग्राहक')}</div>
                <div class="rw-ord-sub">🛒 #${esc(p.order_number || '')}${dtStr ? ` · ${fmtDate(dtStr)}` : ''}</div>
              </div>
              <strong class="num" style="font-size:16px;color:var(--in-dark)">${money(p.amount)}</strong>
            </div>
            <div class="rw-ord-sub" style="margin-top:4px">
              ${payModeText(p.mode)}${p.ref ? ` · 🔢 <b>${esc(p.ref)}</b>` : ''}
              ${p.invoice_number ? ` · 🧾 ${esc(p.invoice_number)}` : ''}
            </div>
            <div class="rw-ord-sub" style="margin-top:2px">
              कुल ${money(p.total)} · मिला ${money(p.paid)} · बाक़ी <b>${money(p.due)}</b>
            </div>
            ${dPhone ? `
              <div class="rw-btn-row" style="margin-top:8px">
                <a class="rw-btn soft sm" href="tel:${dPhone}">📞 कॉल करें</a>
                <a class="rw-btn soft sm" href="https://wa.me/91${dPhone}?text=${encodeURIComponent(`नमस्ते ${p.customer_name || 'जी'}, रुद्र फ़र्नीचर मार्ट से आपके ऑर्डर #${p.order_number || ''} के भुगतान (${money(p.amount)}) के बारे में।`)}" target="_blank" rel="noopener">💬 WhatsApp</a>
              </div>
            ` : ''}
          </article>
        `;
      }).join('') : `<div class="rw-card"><div class="rw-empty">${paySub === 'pending' ? '✅ कोई भुगतान जाँचना बाक़ी नहीं।' : 'अभी कोई पक्का भुगतान नहीं मिला।'}</div></div>`}
    ` : seg === 'enq' ? `
      ${shownEnqs.length ? shownEnqs.map((e, idx) => {
        const st = ENQ_LABELS[e.status] || ENQ_LABELS.new;
        const dPhone = validPhone10(e.phone);
        const dtStr = String(e.created_at || '').slice(0, 10);
        const done = ['completed', 'closed'].includes(e.status);
        return `
          <article class="rw-ord-card ${done ? 'is-dim' : ''}" style="padding:12px">
            <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px">
              <div>
                <div class="rw-ord-rf-title">${idx + 1}. ${esc(e.name || 'ग्राहक')}</div>
                <div class="rw-ord-sub">🛋️ ${esc(e.furniture_type || 'कस्टम फ़र्नीचर')}${dtStr ? ` · ${fmtDate(dtStr)}` : ''}</div>
              </div>
              <span class="rw-ord-pill ${e.status === 'new' ? 'is-warn' : ''}">${st[0]} ${st[1]}</span>
            </div>
            <div class="rw-ord-badges-row" style="margin-top:6px">
              ${e.dimensions ? `<span class="rw-ord-pill">📐 ${esc(e.dimensions)}</span>` : ''}
              ${e.material ? `<span class="rw-ord-pill">🪵 ${esc(e.material)}</span>` : ''}
              ${e.budget ? `<span class="rw-ord-pill">💰 ${esc(e.budget)}</span>` : ''}
            </div>
            ${e.requirements ? `<div class="rw-ord-note" style="margin-top:6px">${esc(e.requirements)}</div>` : ''}
            ${dPhone ? `
              <div class="rw-btn-row" style="margin-top:8px">
                <a class="rw-btn soft sm" href="tel:${dPhone}">📞 कॉल करें</a>
                <a class="rw-btn soft sm" href="https://wa.me/91${dPhone}?text=${encodeURIComponent(`नमस्ते ${e.name || 'जी'}, रुद्र फ़र्नीचर मार्ट से। आपने ${e.furniture_type || 'फ़र्नीचर'} के बारे में पूछा था।`)}" target="_blank" rel="noopener">💬 WhatsApp</a>
              </div>
            ` : ''}
          </article>
        `;
      }).join('') : `<div class="rw-card"><div class="rw-empty">अभी कोई पूछताछ नहीं।</div></div>`}
    ` : `
      <div class="rw-today-strip" style="cursor:default;margin-bottom:12px">
        <div class="rw-today-pill">
          <small>कुल ऑर्डर (${sumEligible.length})</small>
          <strong class="num">${money(sumTotal)}</strong>
        </div>
        <div class="rw-today-pill in">
          <small>जमा मिला</small>
          <strong class="num">${money(sumPaid)}</strong>
        </div>
        <div class="rw-today-pill out">
          <small>बाक़ी लेना</small>
          <strong class="num">${money(sumDue)}</strong>
        </div>
      </div>

      ${filteredOrders.length ? filteredOrders.map((o) => {
        const idStr = String(o.id);
        const isOpen = state.openOrderId === idStr;
        const normSt = normalizeOrderStatus(o.status);
        const st = STEP_MAP[normSt] || STEP_MAP.received;
        const activeIdx = ACTIVE_ORDER_STATUSES.indexOf(normSt);
        const isCancelled = normSt === 'cancelled';
        const items = Array.isArray(o.items) ? o.items : [];
        const itemSum = items.reduce((acc, it) => {
          const q = Math.max(1, Number(it?.qty ?? it?.quantity) || 1);
          const r = num(it?.rate ?? it?.unit_price);
          return acc + (num(it?.amount ?? it?.line_total) || Math.round(q * r * 100) / 100);
        }, 0);
        const delivery = num(o.delivery_charge);
        const discount = num(o.discount);
        const rawTotal = num(o.total);
        const total = rawTotal > 0 ? rawTotal : (itemSum > 0 ? Math.max(0, Math.round((itemSum + delivery - discount) * 100) / 100) : 0);
        const paid = num(o.paid);
        const due = Math.max(0, Math.round((total - paid) * 100) / 100);
        const isAmountMissing = !isCancelled && total <= 0.01 && paid <= 0.01;
        const hasDue = !isCancelled && due > 0.01;
        const subtotal = num(o.subtotal) || itemSum || total;
        const { tag, orderNumber } = formatOrderTag(o, state.orders);
        const cid = extractCustomerId(o);
        const dlVal = extractOrderDeadline(o);
        const dlInfo = deadlineMeta(dlVal, normSt, state.today, fmtDate);
        const draft = getOrderPayDraft(state, idStr);
        const itemsShort = items.map((it) => `${esc(it.name || 'फ़र्नीचर')} × ${esc(it.qty || 1)}`).join(', ');
        const payments = Array.isArray(o.payments) ? o.payments : [];
        const dateStr = String(o.order_date || o.created_at || '').slice(0, 10);
        const dPhone = validPhone10(o.phone);
        const addrFull = [o.address_line, o.city, o.state, o.pincode].filter(Boolean).join(', ');
        const cleanInternal = cleanInternalNotes(o.internal_notes);
        const linkedPrj = projectByOrder.get(idStr) || (orderNumber ? projectByOrder.get(`no:${orderNumber}`) : null);
        const waStatusMsg = `नमस्ते ${o.customer_name || 'जी'}, रुद्र फ़र्नीचर मार्ट से। आपका ऑर्डर #${orderNumber}: ${st[2]}`;
        const payStatusKey = isAmountMissing
          ? 'pending'
          : (o.payment_status || (due <= 0.01 && total > 0 ? 'paid' : (paid > 0.01 ? 'partial' : 'pending')));
        const payStatusLabel = isAmountMissing ? '⏳ रक़म सिंक बाकी' : (PAYST_LABELS[payStatusKey] || PAYST_LABELS.pending);
        const progressPct = normSt === 'delivered' ? 100 : (activeIdx >= 0 ? Math.round(((activeIdx + 1) / 8) * 100) : 0);

        return `
          <article class="rw-ord-card rw-ord-pro ${isOpen ? 'open' : ''} ${isCancelled ? 'is-dim' : ''} ${dlInfo.cls === 'is-overdue' ? 'is-overdue' : ''}">
            <button type="button" class="rw-ord-head rw-ord-mgmt-head" data-ord-item-toggle="${esc(idStr)}" aria-expanded="${isOpen ? 'true' : 'false'}">
              <div class="rw-ord-top-row">
                <span class="rw-ord-rf-title">${esc(tag)}</span>
                <span class="rw-ord-tot-wrap">
                  <strong class="rw-ord-fullamt num">${isAmountMissing ? '⏳ —' : money(total)}</strong>
                  <span class="rw-ord-chev" aria-hidden="true">${isOpen ? '▴' : '▾'}</span>
                </span>
              </div>
              <div class="rw-ord-sub rw-ord-prod-line">
                ${orderNumber ? `#${esc(orderNumber)} · ` : ''}${itemsShort ? `🛋️ ${itemsShort}` : '🛋️ ऑर्डर आइटम'}
              </div>
              <div class="rw-ord-ledger">
                <span class="rw-ord-ldg-item is-paid"><em>मिला · Paid</em><b class="num">${money(paid)}</b></span>
                <span class="rw-ord-ldg-sep" aria-hidden="true"></span>
                <span class="rw-ord-ldg-item ${hasDue ? 'is-due' : (isAmountMissing ? 'is-pending' : 'is-clear')}">
                  <em>${isCancelled ? 'स्थिति' : (isAmountMissing ? 'रक़म · Amount' : (hasDue ? 'बाक़ी · Due' : 'भुगतान · Paid'))}</em>
                  <b class="num">${isCancelled ? '❌ रद्द' : (isAmountMissing ? '⏳ सिंक बाकी' : (hasDue ? money(due) : '✅ पूरा मिला'))}</b>
                </span>
              </div>
            </button>

            ${isOpen ? `
              <div class="rw-ord-body">
                <div class="rw-ord-badges-row">
                  <span class="rw-ord-uid">🆔 #${esc(orderNumber)}</span>
                  ${cid ? `<span class="rw-ord-cid">👤 ${esc(cid)}</span>` : ''}
                  ${dateStr ? `<span class="rw-ord-pill">📅 ${fmtDate(dateStr)}</span>` : ''}
                  ${o.city ? `<span class="rw-ord-pill">📍 ${esc(o.city)}</span>` : ''}
                </div>

                <div class="rw-ord-badges-row" style="margin-top:6px">
                  <span class="rw-ord-pill is-stage">${st[1]} ${st[2]} <small>${st[3]}</small></span>
                  <span class="rw-ord-pill ${payStatusKey === 'paid' ? 'is-ok' : 'is-warn'}">${payStatusLabel}</span>
                  ${o.payment_method === 'cod' && payStatusKey !== 'paid' ? `<span class="rw-ord-pill is-warn">💵 कैश ऑन डिलीवरी · COD</span>` : ''}
                  ${o.payment_plan === 'advance' && num(o.advance_amount) > 0 && paid < 0.01 ? `<span class="rw-ord-pill is-warn">📱 ${money(o.advance_amount)} एडवांस आना है</span>` : ''}
                  ${linkedPrj ? `<span class="rw-ord-pill is-prj">🏗️ ${esc(linkedPrj.project_code)}${linkedPrj.status ? ` · ${esc(linkedPrj.status)}` : ''}</span>` : ''}
                </div>

                ${progressPct > 0 ? `<div class="rw-ord-progress"><i style="width:${progressPct}%"></i></div>` : ''}

                <div class="rw-ord-dl-line ${dlInfo.cls}">${esc(dlInfo.label)}</div>

                ${items.length ? `
                  <div class="rw-ord-items" style="margin-top:8px">
                    ${items.map((it) => `
                      <div class="rw-ord-item-row">
                        <div>
                          🛋️ <b>${esc(it.name || 'फ़र्नीचर')}</b> × ${esc(it.qty || 1)}
                          ${it.size ? ` · <span>${esc(it.size)}</span>` : ''}
                          ${it.rate ? `<div><span>दर: ${money(it.rate)}</span></div>` : ''}
                        </div>
                        <div class="num" style="font-weight:800">${it.amount ? money(it.amount) : (it.rate ? money(num(it.rate) * Math.max(1, Number(it.qty) || 1)) : '')}</div>
                      </div>
                    `).join('')}
                  </div>
                ` : ''}

                <div class="rw-ord-bill-break">
                  <div><span>उप-कुल</span><b class="num">${money(subtotal)}</b></div>
                  ${delivery > 0 ? `<div><span>डिलीवरी</span><b class="num">+${money(delivery)}</b></div>` : ''}
                  ${discount > 0 ? `<div><span>छूट</span><b class="num" style="color:var(--in-dark)">-${money(discount)}</b></div>` : ''}
                  <div><span>कुल बिल</span><b class="num">${isAmountMissing ? '⏳ —' : money(total)}</b></div>
                  <div><span>जमा हुआ</span><b class="num" style="color:var(--in-dark)">${money(paid)}</b></div>
                  <div><span>बाक़ी रक़म</span><b class="num" style="color:${isAmountMissing ? '#B45309' : (hasDue ? 'var(--out-dark)' : 'var(--in-dark)')}">${isAmountMissing ? '⏳ सिंक बाकी' : (hasDue ? money(due) : '₹0')}</b></div>
                </div>
                ${isAmountMissing ? `<div class="rw-ord-sync-hint">⏳ ऑर्डर की रक़म अभी सिंक नहीं हुई है — Rudra Management (Admin/MD) ऐप खोलें या कुछ क्षण बाद ताज़ा करें।</div>` : ''}

                <div class="rw-ord-meta">
                  ${dPhone ? `<a class="rw-ord-tel" href="tel:${dPhone}">📞 ${dPhone}</a>` : ''}
                  ${o.email ? `<span>📧 ${esc(o.email)}</span>` : ''}
                  ${o.invoice_number ? `<span>🧾 बिल: ${esc(o.invoice_number)}</span>` : ''}
                </div>
                ${addrFull ? `<div class="rw-ord-note">🏠 ${esc(addrFull)}</div>` : ''}
                ${o.notes ? `<div class="rw-ord-note">📝 ${esc(o.notes)}</div>` : ''}
                ${cleanInternal ? `<div class="rw-ord-note is-internal">🔒 अंदरूनी नोट: ${esc(cleanInternal)}</div>` : ''}

                <div class="rw-ord-tools">
                  <button type="button" class="rw-ord-tool is-bill" data-ord-bill="${esc(idStr)}:auto"><span>🧾</span><b>PDF बिल</b></button>
                  ${dPhone ? `<a class="rw-ord-tool is-call" href="tel:${dPhone}"><span>📞</span><b>कॉल करें</b></a>` : ''}
                  ${dPhone ? `<a class="rw-ord-tool is-wa" href="https://wa.me/91${dPhone}?text=${encodeURIComponent(waStatusMsg)}" target="_blank" rel="noopener"><span>💬</span><b>WhatsApp</b></a>` : ''}
                  <button type="button" class="rw-ord-tool" data-ord-summary="${esc(idStr)}"><span>📋</span><b>पूरा सारांश</b></button>
                  ${hasDue ? `<button type="button" class="rw-ord-tool is-due" data-ord-wa-pay="${esc(idStr)}"><span>🔔</span><b>याद दिलाएँ</b></button>` : ''}
                </div>

                ${hasDue ? `
                  <div class="rw-inst-box">
                    <div class="rw-inst-title">💵 किस्त / बकाया जमा करें</div>
                    <div class="rw-grid-2">
                      <div class="rw-field">
                        <label>मिली रक़म (₹) * (अधिकतम ${money(due)})</label>
                        <input type="number" inputmode="decimal" class="big-amt" data-opay-amt="${esc(idStr)}" value="${esc(draft.amount)}" placeholder="₹ लिखें">
                      </div>
                      <div class="rw-field">
                        <label>तारीख़</label>
                        <input type="date" data-opay-date="${esc(idStr)}" value="${esc(draft.entry_date)}">
                      </div>
                    </div>
                    <div class="rw-mode-row" style="margin-bottom:8px">
                      <button type="button" class="rw-choice-btn in ${draft.mode === 'cash' ? 'active' : ''}" data-opay-mode="${esc(idStr)}:cash">💵 नक़द</button>
                      <button type="button" class="rw-choice-btn in ${draft.mode === 'upi' ? 'active' : ''}" data-opay-mode="${esc(idStr)}:upi">📲 UPI</button>
                      <button type="button" class="rw-choice-btn in ${draft.mode === 'bank' ? 'active' : ''}" data-opay-mode="${esc(idStr)}:bank">🏦 बैंक</button>
                    </div>
                    ${draft.mode !== 'cash' ? `
                      <div class="rw-field" style="margin-bottom:8px">
                        <input type="text" data-opay-ref="${esc(idStr)}" value="${esc(draft.ref)}" placeholder="UTR / रेफ़रेंस नं. (वैकल्पिक)">
                      </div>
                    ` : ''}
                    <button type="button" class="rw-btn in full" data-opay-submit="${esc(idStr)}" ${draft.saving ? 'disabled' : ''}>
                      ${draft.saving ? '⏳ जमा हो रहा है…' : '✅ किस्त जमा करें व रसीद पाएँ'}
                    </button>
                  </div>
                ` : ''}

                ${payments.length ? `
                  <div class="rw-inst-history">
                    <div class="rw-inst-hist-hd">💳 किस्तें / भुगतान इतिहास (${payments.length} · ${money(paid)})</div>
                    ${payments.map((p, pidx) => `
                      <div class="rw-inst-row">
                        <span>#${pidx + 1} · ${p.date ? fmtDate(String(p.date).slice(0, 10)) : '—'} · ${payModeText(p.mode)}${p.ref ? ` · ${esc(p.ref)}` : ''}${p.status === 'pending' ? ' (मंज़ूरी बाकी)' : ''}</span>
                        <strong class="num" style="color:var(--in-dark)">+${money(p.amount)}</strong>
                      </div>
                    `).join('')}
                  </div>
                ` : ''}
              </div>
            ` : ''}
          </article>
        `;
      }).join('') : `
        <div class="rw-card"><div class="rw-empty">कोई मिलता-जुलता ऑर्डर नहीं मिला। ऊपर से नया ऑर्डर बनाएँ या खोज साफ़ करें।</div></div>
      `}
    `}
  `;
}

export function bindOrdersView(root, ctx) {
  const { state, api, money, toast, bootstrap, render, openModal } = ctx;
  cleanOrderStateDefaults(state);
  const nf = state.newOrderForm;

  const refreshNewOrderTotals = () => {
    const c = calcNewOrderTotals(nf);
    const gt = root.querySelector('#no-grand-total');
    const st = root.querySelector('#no-sum-tot');
    const sp = root.querySelector('#no-sum-paid');
    const sd = root.querySelector('#no-sum-due');
    if (gt) gt.textContent = money(c.total);
    if (st) st.textContent = money(c.total);
    if (sp) sp.textContent = money(c.paid);
    if (sd) sd.textContent = money(c.due);
  };

  root.querySelector('#ord-toggle-new')?.addEventListener('click', () => {
    nf.open = !nf.open;
    render();
  });
  root.querySelector('#no-toggle-more')?.addEventListener('click', () => {
    nf.showMore = !nf.showMore;
    render();
  });
  root.querySelector('#no-toggle-charges')?.addEventListener('click', () => {
    nf.showCharges = !nf.showCharges;
    render();
  });
  root.querySelector('#no-date')?.addEventListener('change', (e) => { nf.order_date = e.target.value || state.today; });
  root.querySelector('#no-name')?.addEventListener('input', (e) => { nf.customer_name = e.target.value; });
  root.querySelector('#no-phone')?.addEventListener('input', (e) => { nf.phone = e.target.value; });
  root.querySelector('#no-city')?.addEventListener('input', (e) => { nf.city = e.target.value; });
  root.querySelector('#no-email')?.addEventListener('input', (e) => { nf.email = e.target.value; });
  root.querySelector('#no-addr')?.addEventListener('input', (e) => { nf.address_line = e.target.value; });
  root.querySelector('#no-notes')?.addEventListener('input', (e) => { nf.notes = e.target.value; });
  root.querySelector('#no-delivery')?.addEventListener('input', (e) => { nf.delivery_charge = e.target.value; refreshNewOrderTotals(); });
  root.querySelector('#no-discount')?.addEventListener('input', (e) => { nf.discount = e.target.value; refreshNewOrderTotals(); });
  root.querySelector('#no-paid-now')?.addEventListener('input', (e) => { nf.paid_now = e.target.value; refreshNewOrderTotals(); });
  root.querySelector('#no-pay-ref')?.addEventListener('input', (e) => { nf.pay_ref = e.target.value; });

  root.querySelectorAll('[data-no-mode]').forEach((b) => {
    b.addEventListener('click', () => {
      nf.payment_mode = b.dataset.noMode;
      render();
    });
  });

  root.querySelectorAll('[data-no-it]').forEach((inp) => {
    inp.addEventListener('input', () => {
      const [idxStr, field] = inp.dataset.noIt.split(':');
      nf.items[Number(idxStr)][field] = inp.value;
      if (field === 'qty' || field === 'rate') refreshNewOrderTotals();
    });
  });
  root.querySelector('#no-add-item')?.addEventListener('click', () => {
    nf.items.push({ name: '', qty: '1', rate: '', size: '' });
    render();
  });
  root.querySelectorAll('[data-no-del-item]').forEach((b) => {
    b.addEventListener('click', () => {
      nf.items.splice(Number(b.dataset.noDelItem), 1);
      render();
    });
  });

  root.querySelector('#no-save-btn')?.addEventListener('click', async () => {
    if (nf.saving) return;
    const custName = nf.customer_name.trim();
    if (!custName) {
      toast('कृपया ग्राहक का नाम लिखें');
      root.querySelector('#no-name')?.focus();
      return;
    }
    const cleanItems = nf.items
      .map((it) => ({
        name: String(it.name || '').trim(),
        qty: Math.max(1, Math.round(Number(it.qty) || 1)),
        rate: Number(it.rate),
        size: String(it.size || '').trim(),
      }))
      .filter((it) => it.name && Number.isFinite(it.rate) && it.rate > 0);
    if (!cleanItems.length) {
      toast('सामान का नाम और उसका दाम (₹) भरें');
      return;
    }

    const paidNow = Math.max(0, num(nf.paid_now));
    nf.saving = true;
    render();

    const res = await api('/api/rw/orders', {
      method: 'POST',
      body: {
        order_date: nf.order_date || state.today,
        customer: {
          name: custName,
          phone: nf.phone.trim(),
          email: nf.email.trim(),
          address: nf.address_line.trim(),
          city: nf.city.trim() || 'Jaunpur',
        },
        items: cleanItems,
        delivery_charge: num(nf.delivery_charge),
        discount: num(nf.discount),
        notes: nf.notes.trim(),
        payment: paidNow > 0 ? { amount: paidNow, mode: nf.payment_mode, ref: nf.pay_ref.trim() } : null,
      },
    });

    nf.saving = false;
    if (!res?.ok || !res.order) {
      toast(res?.error || 'ऑर्डर सेव नहीं हो पाया');
      render();
      return;
    }

    const created = res.order;
    state.orders = [created, ...(state.orders || []).filter((x) => String(x.id) !== String(created.id))];
    state.openOrderId = String(created.id);
    state.newOrderForm = null;
    cleanOrderStateDefaults(state);
    toast('✅ नया ऑर्डर सेव हो गया!');
    ctx.broadcastLive?.({ type: 'rw:data', entity: 'orders', action: 'create', order_id: created.id, order_number: created.order_number });
    await bootstrap({ skipRender: true }).catch(() => {});
    // Keep created order visible even before next bootstrap sync
    if (!state.orders.some((x) => String(x.id) === String(created.id))) {
      state.orders.unshift(created);
    }
    render();
    openBillGeneratorModal(created, ctx, paidNow >= num(created.total) - 0.01 ? 'final_paid' : (paidNow > 0 ? 'installment' : 'new_order'));
  });

  // Search & filters
  const searchInp = root.querySelector('#ord-search');
  searchInp?.addEventListener('input', (e) => {
    const pos = e.target.selectionStart;
    state.orderSearch = e.target.value;
    render();
    const nextInp = document.getElementById('ord-search');
    if (nextInp) {
      nextInp.focus();
      try { nextInp.setSelectionRange(pos, pos); } catch { /* ignore */ }
    }
  });
  root.querySelector('#ord-search-clr')?.addEventListener('click', () => {
    state.orderSearch = '';
    render();
  });
  root.querySelectorAll('[data-ord-flt]').forEach((b) => {
    b.addEventListener('click', () => {
      state.orderFilter = b.dataset.ordFlt;
      render();
    });
  });

  // Expand/collapse existing orders
  root.querySelectorAll('[data-ord-item-toggle]').forEach((b) => {
    b.addEventListener('click', () => {
      const id = String(b.dataset.ordItemToggle || '');
      state.openOrderId = state.openOrderId === id ? '' : id;
      render();
    });
  });

  // Installment inputs
  root.querySelectorAll('[data-opay-amt]').forEach((inp) => {
    inp.addEventListener('input', () => { getOrderPayDraft(state, inp.dataset.opayAmt).amount = inp.value; });
  });
  root.querySelectorAll('[data-opay-date]').forEach((inp) => {
    inp.addEventListener('change', () => { getOrderPayDraft(state, inp.dataset.opayDate).entry_date = inp.value || state.today; });
  });
  root.querySelectorAll('[data-opay-ref]').forEach((inp) => {
    inp.addEventListener('input', () => { getOrderPayDraft(state, inp.dataset.opayRef).ref = inp.value; });
  });
  root.querySelectorAll('[data-opay-mode]').forEach((b) => {
    b.addEventListener('click', () => {
      const [oid, mode] = b.dataset.opayMode.split(':');
      getOrderPayDraft(state, oid).mode = mode;
      render();
    });
  });

  root.querySelectorAll('[data-opay-submit]').forEach((b) => {
    b.addEventListener('click', async () => {
      const oid = String(b.dataset.opaySubmit || '');
      const ord = (state.orders || []).find((x) => String(x.id) === oid);
      if (!ord) return;
      const draft = getOrderPayDraft(state, oid);
      if (draft.saving) return;
      const amt = Math.round(num(draft.amount) * 100) / 100;
      const maxDue = Math.max(0, Math.round((num(ord.total) - num(ord.paid)) * 100) / 100);
      if (!(amt > 0)) {
        toast('कृपया मिली हुई रक़म (₹) लिखें');
        root.querySelector(`[data-opay-amt="${CSS.escape(oid)}"]`)?.focus();
        return;
      }
      if (maxDue > 0 && amt > maxDue + 0.01) {
        toast(`रक़म बाक़ी (${money(maxDue)}) से ज़्यादा नहीं हो सकती`);
        return;
      }

      draft.saving = true;
      render();
      const res = await api(`/api/rw/orders/${encodeURIComponent(oid)}/pay`, {
        method: 'POST',
        body: {
          amount: amt,
          mode: draft.mode,
          ref: draft.ref.trim(),
          entry_date: draft.entry_date || state.today,
        },
      });
      draft.saving = false;

      if (!res?.ok) {
        toast(res?.error || 'किस्त सेव नहीं हो पाई');
        render();
        return;
      }

      const newPay = res.payment || { amount: amt, mode: draft.mode, status: res.status || 'verified', ref: draft.ref.trim(), date: draft.entry_date || state.today };
      ord.payments = Array.isArray(ord.payments) ? [...ord.payments, newPay] : [newPay];
      ord.paid = res.paid != null ? num(res.paid) : Math.round((num(ord.paid) + amt) * 100) / 100;
      ord.due = res.balance != null ? num(res.balance) : Math.max(0, Math.round((num(ord.total) - ord.paid) * 100) / 100);
      ord.payment_status = ord.due <= 0.01 ? 'paid' : 'partial';
      if (res.invoice_number) ord.invoice_number = res.invoice_number;
      delete state.orderPayDrafts[oid];

      toast(ord.due <= 0.01 ? '✅ पूरा भुगतान जमा हो गया!' : `✅ ${money(amt)} किस्त जमा हो गई!`);
      ctx.broadcastLive?.({ type: 'rw:data', entity: 'payments', action: 'pay', order_id: oid, amount: amt });
      await bootstrap({ skipRender: true }).catch(() => {});
      // Preserve updated balance for non-manager staff until manager approves
      const liveMatch = (state.orders || []).find((x) => String(x.id) === oid);
      if (liveMatch && num(liveMatch.paid) < num(ord.paid)) {
        Object.assign(liveMatch, { paid: ord.paid, due: ord.due, payments: ord.payments, payment_status: ord.payment_status, invoice_number: ord.invoice_number });
      }
      render();
      openBillGeneratorModal(ord, ctx, ord.due <= 0.01 ? 'final_paid' : 'installment');
    });
  });

  // Bill & payment share buttons
  root.querySelectorAll('[data-ord-bill]').forEach((b) => {
    b.addEventListener('click', (e) => {
      e.stopPropagation();
      const [oid, kind] = b.dataset.ordBill.split(':');
      const ord = (state.orders || []).find((x) => String(x.id) === oid);
      if (!ord) return;
      openBillGeneratorModal(ord, ctx, kind === 'auto' ? '' : kind);
    });
  });

  root.querySelectorAll('[data-ord-seg]').forEach((b) => {
    b.addEventListener('click', () => {
      state.orderSeg = b.dataset.ordSeg || 'ord';
      render();
    });
  });
  root.querySelectorAll('[data-ord-psub]').forEach((b) => {
    b.addEventListener('click', () => {
      state.orderPaySub = b.dataset.ordPsub || 'pending';
      render();
    });
  });
  root.querySelectorAll('[data-ord-summary]').forEach((b) => {
    b.addEventListener('click', (e) => {
      e.stopPropagation();
      const oid = String(b.dataset.ordSummary || '');
      const ord = (state.orders || []).find((x) => String(x.id) === oid);
      if (!ord) return;
      const prj = (state.projects || []).find(
        (pr) => (pr.order_id && String(pr.order_id) === oid) || (pr.order_number && ord.order_number && String(pr.order_number) === String(ord.order_number))
      ) || null;
      openOrderSummaryModal(ord, ctx, prj);
    });
  });
  root.querySelectorAll('[data-ord-wa-pay]').forEach((b) => {
    b.addEventListener('click', async (e) => {
      e.stopPropagation();
      const oid = String(b.dataset.ordWaPay || '');
      const ord = (state.orders || []).find((x) => String(x.id) === oid);
      if (!ord) return;
      const { tag } = formatOrderTag(ord);
      openWhatsAppPayShare({
        phone: ord.phone || '',
        customerName: ord.customer_name || '',
        amount: num(ord.due) > 0 ? ord.due : '',
        note: tag,
        upiId: state.payment_settings?.upi_id || '',
        merchantName: state.payment_settings?.upi_name || 'Rudra Furniture Mart',
      });
    });
  });
}

// ============================================================================
// 2. MONTHLY PROFIT & LOSS ANALYTICS (मासिक लाभ-हानि व अगले माह की योजना)
// ============================================================================
function shiftYm(ym, delta) {
  const [y, m] = String(ym).split('-').map(Number);
  const d = new Date(Date.UTC(y, (m || 1) - 1 + delta, 1));
  return d.toISOString().slice(0, 7);
}

function fmtYm(ym) {
  const [y, m] = String(ym).split('-').map(Number);
  const names = ['जनवरी', 'फ़रवरी', 'मार्च', 'अप्रैल', 'मई', 'जून', 'जुलाई', 'अगस्त', 'सितंबर', 'अक्टूबर', 'नवंबर', 'दिसंबर'];
  return `${names[(m || 1) - 1] || m} ${y || ''}`;
}

function classifyExpenseBucket(sub) {
  if (sub.sub_type === 'attendance_wages') return 'wages';
  if (sub.sub_type === 'dues_paid') {
    const lt = String(sub.payload?.liability_type || '').toLowerCase();
    if (lt === 'carpenter_arrears') return 'wages';
    if (lt === 'vehicle_rent') return 'transport';
    if (lt === 'material_supplier' || lt === 'supplier') return 'raw_material';
    return 'dues_other';
  }
  const exps = Array.isArray(sub.payload?.expenses) ? sub.payload.expenses : [];
  const cat = String(exps[0]?.category_code || sub.category_code || '').toLowerCase();
  if (cat === 'home_expenses') return 'home_drawings';
  if (cat === 'raw_material') return 'raw_material';
  if (['diesel_petrol', 'vehicle_rent', 'loading_unloading', 'furniture_transport'].includes(cat)) return 'transport';
  if (['electricity', 'machine_repair', 'tools_purchase'].includes(cat)) return 'workshop';
  if (['customer_site', 'food_refreshments', 'other_expenses'].includes(cat)) return 'site_other';
  return 'site_other';
}

function summarizeMonthFinancials(state, ym) {
  const subs = (state.submissions || []).filter(
    (s) => s.status !== 'rejected' && String(s.entry_date || '').startsWith(ym)
  );
  const monthOrders = (state.orders || []).filter((o) => {
    const st = String(o.status || '').toLowerCase();
    if (st === 'cancelled') return false;
    const od = String(o.order_date || o.created_at || '').slice(0, 7);
    return od === ym;
  });

  let cashInTotal = 0;
  let cashInSales = 0;
  let cashInRecovery = 0;
  for (const s of subs) {
    if (s.entry_group === 'money_in') {
      const a = num(s.total_amount);
      cashInTotal += a;
      if (s.sub_type === 'customer_recovery') cashInRecovery += a;
      else cashInSales += a;
    }
  }

  const bookedSales = monthOrders.reduce((s, o) => s + num(o.total), 0);
  const orderCollectedInMonth = monthOrders.reduce((s, o) => s + num(o.paid), 0);

  const buckets = {
    raw_material: 0,
    wages: 0,
    transport: 0,
    workshop: 0,
    site_other: 0,
    dues_other: 0,
    home_drawings: 0,
  };
  for (const s of subs) {
    if (s.entry_group !== 'money_in') {
      const b = classifyExpenseBucket(s);
      buckets[b] = (buckets[b] || 0) + num(s.total_amount);
    }
  }

  const businessExpense =
    buckets.raw_material +
    buckets.wages +
    buckets.transport +
    buckets.workshop +
    buckets.site_other +
    buckets.dues_other;
  const homeDrawings = buckets.home_drawings;
  const cashProfit = Math.round((cashInTotal - businessExpense) * 100) / 100;
  const accrualBase = bookedSales > 0 ? bookedSales : cashInTotal;
  const accrualProfit = Math.round((accrualBase - businessExpense) * 100) / 100;
  const marginPct = accrualBase > 0 ? Math.round((accrualProfit / accrualBase) * 1000) / 10 : 0;

  const breakdown = PNL_CATEGORY_META.map((m) => ({
    ...m,
    amount: Math.round(buckets[m.key] * 100) / 100,
    shareOfCost: businessExpense > 0 ? Math.round((buckets[m.key] / businessExpense) * 1000) / 10 : 0,
    shareOfRev: accrualBase > 0 ? Math.round((buckets[m.key] / accrualBase) * 1000) / 10 : 0,
  })).sort((a, b) => b.amount - a.amount);

  return {
    ym,
    orderCount: monthOrders.length,
    bookedSales: Math.round(bookedSales * 100) / 100,
    orderCollectedInMonth: Math.round(orderCollectedInMonth * 100) / 100,
    cashInTotal: Math.round(cashInTotal * 100) / 100,
    cashInSales: Math.round(cashInSales * 100) / 100,
    cashInRecovery: Math.round(cashInRecovery * 100) / 100,
    businessExpense: Math.round(businessExpense * 100) / 100,
    homeDrawings: Math.round(homeDrawings * 100) / 100,
    cashProfit,
    accrualProfit,
    marginPct,
    breakdown,
    topDrain: breakdown[0] && breakdown[0].amount > 0 ? breakdown[0] : null,
  };
}

export function renderProfitLossView(ctx) {
  const { state, esc, money } = ctx;
  cleanOrderStateDefaults(state);
  const ym = state.analyticsMonth || state.today.slice(0, 7);
  const prevYm = shiftYm(ym, -1);
  const nextYm = shiftYm(ym, 1);

  const cur = summarizeMonthFinancials(state, ym);
  const prev = summarizeMonthFinancials(state, prevYm);

  const totalReceivables = (state.orders || [])
    .filter((o) => String(o.status || '').toLowerCase() !== 'cancelled')
    .reduce((s, o) => s + Math.max(0, num(o.due)), 0);
  const allPayables = (state.creditors || []).reduce((s, c) => s + Math.max(0, num(c.remaining_due)), 0);

  // Investment & Next-Month Recommendations derived from real data
  const recommendations = [];
  const rawShare = cur.breakdown.find((b) => b.key === 'raw_material');
  const wageShare = cur.breakdown.find((b) => b.key === 'wages');
  const transShare = cur.breakdown.find((b) => b.key === 'transport');

  if (cur.topDrain) {
    recommendations.push({
      title: `सबसे बड़ा खर्च: ${cur.topDrain.label} (${cur.topDrain.shareOfCost}%)`,
      action: cur.topDrain.tip,
    });
  }
  if (rawShare && rawShare.shareOfRev > 45) {
    recommendations.push({
      title: `कच्चा माल बिक्री का ${rawShare.shareOfRev}% ले रहा है`,
      action: 'नए स्टॉक के बजाय थोक प्लाई/हार्डवेयर और ऑफ़कट लकड़ी के दोबारा इस्तेमाल में निवेश करें।',
    });
  } else if (cur.marginPct >= 18) {
    recommendations.push({
      title: `मुनाफ़ा मार्जिन स्वस्थ (${cur.marginPct}%)`,
      action: 'बिकने वाले तेज़ मॉडल (डबल बेड / अलमारी) का 10–15% तैयार स्टॉक व WhatsApp मार्केटिंग में लगाएँ।',
    });
  }
  if (transShare && transShare.shareOfRev > 8) {
    recommendations.push({
      title: `ढुलाई व डीजल खर्च ${transShare.shareOfRev}% तक पहुंचा`,
      action: 'बदलापुर व जौनपुर शहर की डिलीवरी को सप्ताह के 2 तय दिनों में एक साथ भेजें।',
    });
  }
  if (totalReceivables > 0) {
    recommendations.push({
      title: `ग्राहकों पर ${money(totalReceivables)} बाक़ी है`,
      action: `नए उधार से पहले 50% वसूली (${money(totalReceivables * 0.5)}) का लक्ष्य रखें — इससे कार्यशील पूँजी (Working Capital) खुलेगी।`,
    });
  }
  if (wageShare && wageShare.shareOfCost > 38) {
    recommendations.push({
      title: `मज़दूरी कुल खर्च का ${wageShare.shareOfCost}% है`,
      action: 'पावर टूल्स/सैंडर अपग्रेड पर छोटा निवेश करने से कारीगरों का काम 20% तेज़ हो सकता है।',
    });
  }
  if (!recommendations.length) {
    recommendations.push({
      title: 'नियमित हिसाब व ऑर्डर ट्रैकिंग जारी रखें',
      action: 'हर छोटे खर्च और हर नए ऑर्डर की एंट्री ऐप में डालें ताकि सही बचत और निवेश सलाह मिल सके।',
    });
  }

  const nextPlaybook = SEASONAL_PLAYBOOK[Number(nextYm.split('-')[1]) || 1];
  const plansStore = loadJsonStore(PNL_PLAN_KEY, {});
  const nextPlan = plansStore[nextYm] || {
    salesTarget: cur.bookedSales > 0 ? String(Math.round(cur.bookedSales * 1.15)) : '',
    materialBudget: '',
    marketingBudget: '',
  };
  const plannedSales = num(nextPlan.salesTarget);
  const plannedExp = num(nextPlan.materialBudget) + num(nextPlan.marketingBudget);
  const projMargin = cur.marginPct > 5 && cur.marginPct < 55 ? cur.marginPct : 22;
  const estNextProfit = plannedSales > 0 ? Math.round((plannedSales * (projMargin / 100)) * 100) / 100 : 0;

  const profitDelta = cur.accrualProfit - prev.accrualProfit;

  const isAdmin = Boolean(state.user?.isAdmin);
  const capBannerHtml = buildCapitalBannerHtml(state.capital, {
    netProfit: cur.cashProfit,
    totalIn: cur.cashInTotal,
    totalOut: cur.businessExpense,
    receivables: totalReceivables,
    payables: allPayables,
    periodLabel: 'इस माह नक़द शुद्ध',
    showNetWorth: true,
    isAdmin,
  });
  const capAdminDetails = isAdmin
    ? `<details class="rw-card rw-cap-details" id="pnl-cap-details">
        <summary>👑 पूँजी सेट / बढ़ाएँ / घटाएँ (Admin Only)</summary>
        <div id="pnl-cap-mgr" style="margin-top:8px"></div>
      </details>`
    : '';

  return `
    <div class="rw-view-head">
      <h1 class="rw-view-title">📈 मासिक लाभ-हानि</h1>
    </div>

    <div class="rw-date-nav">
      <button type="button" class="rw-nav-step" id="pnl-m-prev">◀</button>
      <input type="month" id="pnl-month" value="${esc(ym)}">
      <button type="button" class="rw-nav-step" id="pnl-m-now">इस माह</button>
      <button type="button" class="rw-nav-step" id="pnl-m-next">▶</button>
    </div>

    ${capBannerHtml}
    ${capAdminDetails}
    ${state.gst_store ? buildGstLiabilityBannerHtml(state.gst_store, { lang: 'hi', periodType: 'monthly', periodValue: ym }) : ''}

    <!-- Executive Summary Grid -->
    <section class="rw-analytics-grid">
      <div class="rw-kpi-card">
        <div class="rw-kpi-lbl">ऑर्डर बुक बिक्री (${cur.orderCount})</div>
        <div class="rw-kpi-val num">${money(cur.bookedSales)}</div>
        <div class="rw-kpi-sub">नक़द/UPI आया: <span class="num">${money(cur.cashInTotal)}</span></div>
      </div>
      <div class="rw-kpi-card">
        <div class="rw-kpi-lbl">व्यापारिक कुल खर्च</div>
        <div class="rw-kpi-val num" style="color:var(--out-dark)">${money(cur.businessExpense)}</div>
        <div class="rw-kpi-sub">पिछला माह: <span class="num">${money(prev.businessExpense)}</span></div>
      </div>
      <div class="rw-kpi-card">
        <div class="rw-kpi-lbl">शुद्ध अनुमानित लाभ</div>
        <div class="rw-kpi-val num" style="color:${cur.accrualProfit >= 0 ? 'var(--in-dark)' : 'var(--danger)'}">
          ${cur.accrualProfit < 0 ? '-' : ''}${money(Math.abs(cur.accrualProfit))}
        </div>
        <div class="rw-kpi-sub">मार्जिन: <strong class="num">${cur.marginPct}%</strong> ${prev.businessExpense || prev.bookedSales ? `· पिछला माह ${profitDelta >= 0 ? '+' : '-'}${money(Math.abs(profitDelta))}` : ''}</div>
      </div>
      <div class="rw-kpi-card">
        <div class="rw-kpi-lbl">नक़द स्थिति (आया − गया)</div>
        <div class="rw-kpi-val num" style="color:${cur.cashProfit >= 0 ? 'var(--in-dark)' : 'var(--out-dark)'}">
          ${cur.cashProfit < 0 ? '-' : ''}${money(Math.abs(cur.cashProfit))}
        </div>
        <div class="rw-kpi-sub">वसूली: <span class="num">${money(cur.cashInRecovery)}</span>${cur.homeDrawings > 0 ? ` · घर खर्च: ${money(cur.homeDrawings)}` : ''}</div>
      </div>
    </section>

    <!-- Resource Drain Breakdown -->
    <section class="rw-card">
      <div class="rw-card-head">
        <h2>🔍 पैसा और संसाधन कहाँ ज़्यादा जा रहा है</h2>
      </div>
      ${cur.businessExpense > 0 ? `
        ${cur.topDrain ? `
          <div class="rw-highlight-banner">
            <strong>सबसे बड़ा खर्च मद: ${esc(cur.topDrain.label)}</strong>
            <span>कुल खर्च का <b>${cur.topDrain.shareOfCost}%</b> (<span class="num">${money(cur.topDrain.amount)}</span>) इसी में लगा।</span>
          </div>
        ` : ''}
        <div class="rw-bars-list">
          ${cur.breakdown.filter((b) => b.amount > 0).map((b) => `
            <div class="rw-bar-row">
              <div class="rw-bar-head">
                <span class="rw-bar-name">${esc(b.label)}</span>
                <span class="rw-bar-val num">${money(b.amount)} · ${b.shareOfCost}%</span>
              </div>
              <div class="rw-bar-track">
                <div class="rw-bar-fill" style="width:${Math.max(4, Math.min(100, b.shareOfCost))}%;background:${b.color}"></div>
              </div>
            </div>
          `).join('')}
        </div>
      ` : `<div class="rw-empty">${esc(fmtYm(ym))} में अभी कोई व्यापारिक खर्च दर्ज नहीं है।</div>`}
    </section>

    <!-- Receivables vs Payables -->
    <section class="rw-card">
      <div class="rw-card-head">
        <h2>⚖️ बाक़ी लेना बनाम देना (कुल स्थिति)</h2>
      </div>
      <div class="rw-summary-3">
        <div class="rw-summary-cell"><small>ग्राहकों से लेना</small><strong class="num" style="color:var(--in-dark)">${money(totalReceivables)}</strong></div>
        <div class="rw-summary-cell"><small>सप्लायर को देना</small><strong class="num" style="color:var(--out-dark)">${money(allPayables)}</strong></div>
        <div class="rw-summary-cell"><small>शुद्ध बकाया अंतर</small><strong class="num">${totalReceivables - allPayables < 0 ? '-' : ''}${money(Math.abs(totalReceivables - allPayables))}</strong></div>
      </div>
    </section>

    <!-- Investment & Action Plan -->
    <section class="rw-card">
      <div class="rw-card-head">
        <h2>💡 कहाँ निवेश करें व लाभ कैसे बढ़ाएँ</h2>
      </div>
      <div class="rw-advice-list">
        ${recommendations.map((rec, idx) => `
          <div class="rw-advice-item">
            <div class="rw-advice-num">${idx + 1}</div>
            <div>
              <div class="rw-advice-title">${esc(rec.title)}</div>
              <div class="rw-advice-desc">${esc(rec.action)}</div>
            </div>
          </div>
        `).join('')}
      </div>
    </section>

    <!-- Next Month Target & Budget Planner -->
    <section class="rw-card">
      <div class="rw-card-head">
        <h2>🗓️ अगले महीने (${esc(fmtYm(nextYm))}) की योजना</h2>
      </div>
      <div class="rw-season-note">
        <strong>सीज़न फोकस: ${esc(nextPlaybook.season)}</strong>
        <div>🎯 ${esc(nextPlaybook.focus)}</div>
      </div>
      <div class="rw-grid-2 stack-sm" style="margin-top:10px">
        <div class="rw-field">
          <label>अगले माह बिक्री लक्ष्य (₹)</label>
          <input type="number" inputmode="decimal" id="pnl-next-sales" value="${esc(nextPlan.salesTarget)}" placeholder="₹ लिखें">
        </div>
        <div class="rw-field">
          <label>कच्चा माल निवेश बजट (₹)</label>
          <input type="number" inputmode="decimal" id="pnl-next-mat" value="${esc(nextPlan.materialBudget)}" placeholder="₹ लिखें">
        </div>
      </div>
      <div class="rw-field">
        <label>प्रचार व शोरूम अपग्रेड बजट (₹)</label>
        <input type="number" inputmode="decimal" id="pnl-next-mkt" value="${esc(nextPlan.marketingBudget)}" placeholder="₹ लिखें">
      </div>
      <div class="rw-summary-3" id="pnl-plan-summary">
        <div class="rw-summary-cell"><small>लक्ष्य बिक्री</small><strong class="num">${money(plannedSales)}</strong></div>
        <div class="rw-summary-cell"><small>नियोजित निवेश</small><strong class="num">${money(plannedExp)}</strong></div>
        <div class="rw-summary-cell"><small>अनुमानित लाभ (${projMargin}%)</small><strong class="num" style="color:var(--in-dark)">${money(estNextProfit)}</strong></div>
      </div>
    </section>
  `;
}

export function bindProfitLossView(root, ctx) {
  const { state, money, render } = ctx;
  cleanOrderStateDefaults(state);
  const ym = state.analyticsMonth || state.today.slice(0, 7);
  const nextYm = shiftYm(ym, 1);

  root.querySelector('#pnl-m-prev')?.addEventListener('click', () => { state.analyticsMonth = shiftYm(ym, -1); render(); });
  root.querySelector('#pnl-m-next')?.addEventListener('click', () => { state.analyticsMonth = shiftYm(ym, 1); render(); });
  root.querySelector('#pnl-m-now')?.addEventListener('click', () => { state.analyticsMonth = state.today.slice(0, 7); render(); });
  root.querySelector('#pnl-month')?.addEventListener('change', (e) => {
    state.analyticsMonth = e.target.value || state.today.slice(0, 7);
    render();
  });

  const updateNextPlan = () => {
    const store = loadJsonStore(PNL_PLAN_KEY, {});
    const salesTarget = root.querySelector('#pnl-next-sales')?.value || '';
    const materialBudget = root.querySelector('#pnl-next-mat')?.value || '';
    const marketingBudget = root.querySelector('#pnl-next-mkt')?.value || '';
    store[nextYm] = { salesTarget, materialBudget, marketingBudget };
    saveJsonStore(PNL_PLAN_KEY, store);

    const plannedSales = num(salesTarget);
    const plannedExp = num(materialBudget) + num(marketingBudget);
    const cur = summarizeMonthFinancials(state, ym);
    const projMargin = cur.marginPct > 5 && cur.marginPct < 55 ? cur.marginPct : 22;
    const estNextProfit = plannedSales > 0 ? Math.round((plannedSales * (projMargin / 100)) * 100) / 100 : 0;
    const sumBox = root.querySelector('#pnl-plan-summary');
    if (sumBox) {
      sumBox.innerHTML = `
        <div class="rw-summary-cell"><small>लक्ष्य बिक्री</small><strong class="num">${money(plannedSales)}</strong></div>
        <div class="rw-summary-cell"><small>नियोजित निवेश</small><strong class="num">${money(plannedExp)}</strong></div>
        <div class="rw-summary-cell"><small>अनुमानित लाभ (${projMargin}%)</small><strong class="num" style="color:var(--in-dark)">${money(estNextProfit)}</strong></div>
      `;
    }
  };
  root.querySelector('#pnl-next-sales')?.addEventListener('input', updateNextPlan);
  root.querySelector('#pnl-next-mat')?.addEventListener('input', updateNextPlan);
  root.querySelector('#pnl-next-mkt')?.addEventListener('input', updateNextPlan);

  if (state.user?.isAdmin && ctx.sb) {
    const capHost = root.querySelector('#pnl-cap-mgr');
    if (capHost) {
      const cur = summarizeMonthFinancials(state, ym);
      mountCapitalManager(capHost, ctx.sb, {
        isAdmin: true,
        actorEmail: state.user?.email || '',
        initialCapital: state.capital,
        compact: true,
        getStats: () => ({
          netProfit: cur.cashProfit,
          totalIn: cur.cashInTotal,
          totalOut: cur.businessExpense,
        }),
        onUpdated: (nextCap) => {
          state.capital = nextCap;
          try { ctx.broadcastLive?.({ type: 'rw:capital', source: 'works', current_capital: nextCap.current_capital }); } catch {}
          if (typeof ctx.onCapitalUpdated === 'function') ctx.onCapitalUpdated(nextCap);
          render();
        },
      });
    }
  }
}

// ============================================================================
// 3. MARKETING MENU (मार्केटिंग, ग्राहक विश्लेषण व टारगेट प्रोडक्ट)
// ============================================================================
function buildCustomerAnalytics(orders) {
  const byCustomer = new Map();
  const cityCounts = new Map();

  for (const o of orders) {
    if (String(o.status || '').toLowerCase() === 'cancelled') continue;
    const phone = String(o.phone || '').replace(/\D/g, '').slice(-10);
    const name = String(o.customer_name || 'ग्राहक').trim();
    const key = phone || name.toLowerCase();
    if (!key) continue;

    if (!byCustomer.has(key)) {
      byCustomer.set(key, {
        key,
        name,
        phone,
        city: String(o.city || '').trim() || 'Jaunpur',
        orderCount: 0,
        totalSpent: 0,
        totalDue: 0,
        lastDate: '',
        latestOrder: o,
        products: new Set(),
      });
    }
    const c = byCustomer.get(key);
    c.orderCount += 1;
    c.totalSpent += num(o.total);
    c.totalDue += Math.max(0, num(o.due));
    const od = String(o.order_date || o.created_at || '').slice(0, 10);
    if (od >= c.lastDate) {
      c.lastDate = od;
      c.latestOrder = o;
    }
    for (const it of Array.isArray(o.items) ? o.items : []) {
      if (it?.name) c.products.add(it.name);
    }
    if (c.city) cityCounts.set(c.city, (cityCounts.get(c.city) || 0) + 1);
  }

  const list = [...byCustomer.values()];
  const repeatCount = list.filter((c) => c.orderCount > 1).length;
  const avgOrderVal = orders.length
    ? Math.round((orders.reduce((s, o) => s + num(o.total), 0) / orders.length) * 100) / 100
    : 0;
  const topCities = [...cityCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4);

  const dueCustomers = [...list].filter((c) => c.totalDue > 0.01).sort((a, b) => b.totalDue - a.totalDue).slice(0, 12);
  const vipCustomers = [...list].filter((c) => c.totalSpent >= 15000 || c.orderCount > 1).sort((a, b) => b.totalSpent - a.totalSpent).slice(0, 12);
  const referralCustomers = [...list].filter((c) => c.totalDue <= 0.01 && c.totalSpent > 0).sort((a, b) => b.lastDate.localeCompare(a.lastDate)).slice(0, 12);

  return {
    totalCustomers: list.length,
    repeatCount,
    avgOrderVal,
    topCities,
    dueCustomers,
    vipCustomers,
    referralCustomers,
  };
}

function buildProductAnalytics(orders, catalogProducts) {
  const prodMap = new Map();
  for (const o of orders) {
    if (String(o.status || '').toLowerCase() === 'cancelled') continue;
    for (const it of Array.isArray(o.items) ? o.items : []) {
      const pname = String(it?.name || '').trim();
      if (!pname) continue;
      const key = pname.toLowerCase();
      if (!prodMap.has(key)) prodMap.set(key, { name: pname, qty: 0, orderCount: 0, revenue: 0 });
      const p = prodMap.get(key);
      const q = Math.max(1, Number(it.qty) || 1);
      const rev = num(it.amount) || (q * num(it.rate));
      p.qty += q;
      p.orderCount += 1;
      p.revenue += rev;
    }
  }
  const soldList = [...prodMap.values()];
  const byQty = [...soldList].sort((a, b) => b.qty - a.qty || b.revenue - a.revenue).slice(0, 6);
  const byRevenue = [...soldList].sort((a, b) => b.revenue - a.revenue).slice(0, 6);

  // Catalog items not yet sold recently — prime push targets!
  const soldKeys = new Set(soldList.map((p) => p.name.toLowerCase()));
  const untapped = (catalogProducts || []).filter((cp) => !soldKeys.has(cp.name.toLowerCase())).slice(0, 6);

  return { byQty, byRevenue, untapped };
}

export function renderMarketingView(ctx) {
  const { state, esc, money } = ctx;
  cleanOrderStateDefaults(state);
  const ym = state.analyticsMonth || state.today.slice(0, 7);
  const mNum = Number(ym.split('-')[1]) || 1;
  const play = SEASONAL_PLAYBOOK[mNum] || SEASONAL_PLAYBOOK[1];

  const orders = (state.orders || []).filter((o) => String(o.status || '').toLowerCase() !== 'cancelled');
  const custData = buildCustomerAnalytics(orders);
  const prodData = buildProductAnalytics(orders, state.products || []);

  const checksStore = loadJsonStore(MKT_CHECK_KEY, {});
  const monthChecks = checksStore[ym] || {};

  const templates = [
    {
      id: 'wedding',
      title: '💍 शादी / गृह प्रवेश पैकेज (ऑर्डर बढ़ाने हेतु)',
      text: `🙏 नमस्ते! *रुद्र फ़र्नीचर मार्ट, जौनपुर* (1999 से आपका विश्वास) की ओर से विशेष सूचना।\n\n${play.hook}\n✅ पक्का सागौन व शीशम लकड़ी\n✅ कारखाना दाम पर सीधा फ़र्नीचर\n\nकैटलॉग देखें: ${SHOP_INFO.siteUrl}\nऑनलाइन बुकिंग/भुगतान: ${PAY_LINK_URL}\nसंपर्क: 9451713626`,
    },
    {
      id: 'referral',
      title: '🤝 ₹500 रेफ़रल स्कीम (पुराने ग्राहकों से नए ग्राहक)',
      text: `🙏 नमस्ते जी! *रुद्र फ़र्नीचर मार्ट* से जुड़ने के लिए धन्यवाद।\n\nअगर आपके परिवार या पहचान में किसी को बेड, सोफ़ा, अलमारी या डाइनिंग चाहिए, तो उन्हें हमारा नाम बताएँ — उनके ऑर्डर पर *आपको ₹500 नक़द रेफ़रल इनाम* मिलेगा!\n\nडिज़ाइन देखें: ${SHOP_INFO.siteUrl}\nसंपर्क: 9451713626`,
    },
    {
      id: 'upsell',
      title: '🛋️ कॉम्बो व रिपीट ग्राहक ऑफ़र',
      text: `नमस्ते जी! आपके घर के पुराने फ़र्नीचर से मेल खाती नई डाइनिंग टेबल, ड्रेसिंग या स्टडी यूनिट कारखाने में तैयार हैं।\n\nपुराने ग्राहकों के लिए विशेष सुविधा और प्राथमिकता डिलीवरी!\nऑनलाइन देखें: ${SHOP_INFO.siteUrl}`,
    },
  ];

  const segList =
    state.mktCustSeg === 'vip' ? custData.vipCustomers :
    state.mktCustSeg === 'referral' ? custData.referralCustomers :
    custData.dueCustomers;

  return `
    <div class="rw-view-head">
      <h1 class="rw-view-title">📣 मार्केटिंग व ग्रोथ</h1>
    </div>

    <div class="rw-seg">
      <button type="button" class="${state.mktFocusTab === 'customers' ? 'active' : ''}" data-mkt-tab="customers">👥 ग्राहक विश्लेषण</button>
      <button type="button" class="${state.mktFocusTab === 'products' ? 'active' : ''}" data-mkt-tab="products">🛋️ टारगेट प्रोडक्ट</button>
      <button type="button" class="${state.mktFocusTab === 'plan' ? 'active' : ''}" data-mkt-tab="plan">🚀 मासिक प्लान</button>
    </div>

    ${state.mktFocusTab === 'customers' ? `
      <section class="rw-analytics-grid">
        <div class="rw-kpi-card">
          <div class="rw-kpi-lbl">कुल ग्राहक</div>
          <div class="rw-kpi-val num">${custData.totalCustomers}</div>
          <div class="rw-kpi-sub">दोबारा खरीदने वाले: <strong class="num">${custData.repeatCount}</strong></div>
        </div>
        <div class="rw-kpi-card">
          <div class="rw-kpi-lbl">औसत ऑर्डर रक़म</div>
          <div class="rw-kpi-val num">${money(custData.avgOrderVal)}</div>
          <div class="rw-kpi-sub">${custData.topCities[0] ? `शीर्ष क्षेत्र: ${esc(custData.topCities[0][0])}` : 'जौनपुर क्षेत्र'}</div>
        </div>
      </section>

      ${custData.topCities.length ? `
        <section class="rw-card" style="padding:12px">
          <div style="font-size:12.5px;font-weight:800;color:var(--ink-soft);margin-bottom:6px">📍 मुख्य ग्राहक क्षेत्र (यहाँ प्रचार बढ़ाएँ)</div>
          <div class="rw-city-row">
            ${custData.topCities.map(([city, cnt]) => `<span class="rw-city-item"><b>${esc(city)}</b> · ${cnt} ऑर्डर</span>`).join('')}
          </div>
        </section>
      ` : ''}

      <section class="rw-card">
        <div class="rw-card-head">
          <h2>🎯 ग्राहक कार्रवाई सूची (1-टैप WhatsApp)</h2>
        </div>
        <div class="rw-mode-row" style="margin-bottom:10px">
          <button type="button" class="rw-choice-btn out ${state.mktCustSeg === 'due' ? 'active' : ''}" data-mkt-seg="due">⏳ बाक़ी (${custData.dueCustomers.length})</button>
          <button type="button" class="rw-choice-btn in ${state.mktCustSeg === 'vip' ? 'active' : ''}" data-mkt-seg="vip">⭐ बड़े ग्राहक (${custData.vipCustomers.length})</button>
          <button type="button" class="rw-choice-btn in ${state.mktCustSeg === 'referral' ? 'active' : ''}" data-mkt-seg="referral">🤝 रेफ़रल (${custData.referralCustomers.length})</button>
        </div>

        ${segList.length ? segList.map((c) => {
          const { tag } = formatOrderTag(c.latestOrder);
          const cleanPh = c.phone ? `91${c.phone}` : '';
          let msg = '';
          if (state.mktCustSeg === 'due') {
            msg = `नमस्ते ${c.name} जी, *Rudra Furniture Mart* में आपके ऑर्डर (${tag}) का बाक़ी ${money(c.totalDue)} शेष है।\nऑनलाइन UPI से भरने हेतु: ${PAY_LINK_URL}`;
          } else if (state.mktCustSeg === 'vip') {
            msg = `नमस्ते ${c.name} जी! *Rudra Furniture Mart* से आपके पुराने विश्वास हेतु धन्यवाद। हमारे नए सोफ़ा, डाइनिंग व अलमारी कलेक्शन देखें: ${SHOP_INFO.siteUrl}`;
          } else {
            msg = `नमस्ते ${c.name} जी! उम्मीद है हमारा फ़र्नीचर आपको पसंद आ रहा होगा। पहचान में किसी को नया फ़र्नीचर दिलाने पर आपको *₹500 रेफ़रल इनाम* मिलेगा! ${SHOP_INFO.siteUrl}`;
          }
          const waHref = `https://wa.me/${cleanPh}?text=${encodeURIComponent(msg)}`;
          return `
            <div class="rw-mkt-row">
              <div style="min-width:0;flex:1">
                <div style="font-weight:800;font-size:14.5px;color:var(--walnut)">${esc(c.name)} ${c.city ? `· <span style="font-weight:600;color:var(--ink-soft)">${esc(c.city)}</span>` : ''}</div>
                <div style="font-size:12.5px;color:var(--ink-soft)">
                  ${c.orderCount} ऑर्डर · कुल ${money(c.totalSpent)}${c.totalDue > 0.01 ? ` · <strong style="color:var(--out-dark)">बाक़ी ${money(c.totalDue)}</strong>` : ''}
                </div>
              </div>
              <a class="rw-btn soft sm" href="${waHref}" target="_blank" rel="noopener noreferrer" style="background:#ECFDF3;border-color:#A7DFBE;color:#14532D;text-decoration:none">
                💬 भेजें
              </a>
            </div>
          `;
        }).join('') : `<div class="rw-empty">इस श्रेणी में अभी कोई ग्राहक नहीं है।</div>`}
      </section>
    ` : state.mktFocusTab === 'products' ? `
      <section class="rw-card">
        <div class="rw-card-head">
          <h2>🏆 सबसे ज़्यादा बिकने वाले टारगेट प्रोडक्ट</h2>
        </div>
        ${prodData.byQty.length ? `
          <div class="rw-bars-list">
            ${prodData.byQty.map((p, i) => `
              <div class="rw-mkt-row">
                <div style="min-width:0;flex:1">
                  <div style="font-weight:800;font-size:14.5px">${i + 1}. ${esc(p.name)}</div>
                  <div style="font-size:12.5px;color:var(--ink-soft)">${p.qty} पीस बिके · ${p.orderCount} ऑर्डर</div>
                </div>
                <strong class="num" style="color:var(--in-dark)">${money(p.revenue)}</strong>
              </div>
            `).join('')}
          </div>
        ` : `<div class="rw-empty">ऑर्डर जुड़ने पर शीर्ष प्रोडक्ट यहाँ दिखेंगे।</div>`}
      </section>

      <section class="rw-card">
        <div class="rw-card-head">
          <h2>💎 हाई-वैल्यू फ़ोकस व कॉम्बो सुझाव</h2>
        </div>
        ${prodData.byRevenue.length ? prodData.byRevenue.slice(0, 4).map((p) => `
          <div class="rw-mkt-row">
            <div>
              <strong>${esc(p.name)}</strong>
              <div style="font-size:12px;color:var(--ink-soft)">औसत बिल: ${money(p.orderCount ? p.revenue / p.orderCount : p.revenue)} · इन उत्पादों के साथ साइड-टेबल / ड्रेसिंग कॉम्बो पिच करें</div>
            </div>
            <strong class="num">${money(p.revenue)}</strong>
          </div>
        `).join('') : ''}
        ${prodData.untapped.length ? `
          <div class="rw-highlight-banner" style="margin-top:10px">
            <strong>कैटलॉग में मौजूद — इन पर प्रचार बढ़ाएँ:</strong>
            <span>${prodData.untapped.map((u) => esc(u.name)).join(' · ')}</span>
          </div>
        ` : ''}
      </section>
    ` : `
      <section class="rw-card">
        <div class="rw-card-head">
          <h2>🎯 ${esc(fmtYm(ym))} की मार्केटिंग रणनीति</h2>
        </div>
        <div class="rw-season-note">
          <strong>${esc(play.season)}</strong>
          <div><b>टारगेट प्रोडक्ट:</b> ${esc(play.focus)}</div>
          <div style="margin-top:4px"><b>ग्राहक आकर्षण संदेश:</b> ${esc(play.hook)}</div>
        </div>

        <div style="font-size:13.5px;font-weight:800;color:var(--walnut);margin:14px 0 8px">✅ मासिक एक्शन चेकलिस्ट (टिक करें)</div>
        <div class="rw-checklist">
          ${MKT_CHECKLIST_ITEMS.map((item) => {
            const checked = Boolean(monthChecks[item.id]);
            return `
              <button type="button" class="rw-check-row ${checked ? 'done' : ''}" data-mkt-chk="${esc(item.id)}">
                <span class="rw-check-box">${checked ? '✓' : ''}</span>
                <span>${esc(item.title)}</span>
              </button>
            `;
          }).join('')}
        </div>
      </section>

      <section class="rw-card">
        <div class="rw-card-head">
          <h2>📲 बने-बनाए WhatsApp प्रचार संदेश</h2>
        </div>
        ${templates.map((tpl) => `
          <div class="rw-tpl-card">
            <div class="rw-tpl-title">${esc(tpl.title)}</div>
            <pre class="rw-tpl-text">${esc(tpl.text)}</pre>
            <div class="rw-btn-row">
              <button type="button" class="rw-btn soft sm" data-mkt-copy="${esc(tpl.id)}">📋 कॉपी करें</button>
              <a class="rw-btn in sm" href="https://wa.me/?text=${encodeURIComponent(tpl.text)}" target="_blank" rel="noopener noreferrer" style="text-decoration:none;flex:1">💬 WhatsApp शेयर</a>
            </div>
          </div>
        `).join('')}
      </section>
    `}
  `;
}

export function bindMarketingView(root, ctx) {
  const { state, toast, render } = ctx;
  cleanOrderStateDefaults(state);
  const ym = state.analyticsMonth || state.today.slice(0, 7);
  const mNum = Number(ym.split('-')[1]) || 1;
  const play = SEASONAL_PLAYBOOK[mNum] || SEASONAL_PLAYBOOK[1];

  root.querySelectorAll('[data-mkt-tab]').forEach((b) => {
    b.addEventListener('click', () => { state.mktFocusTab = b.dataset.mktTab; render(); });
  });
  root.querySelectorAll('[data-mkt-seg]').forEach((b) => {
    b.addEventListener('click', () => { state.mktCustSeg = b.dataset.mktSeg; render(); });
  });
  root.querySelectorAll('[data-mkt-chk]').forEach((b) => {
    b.addEventListener('click', () => {
      const id = b.dataset.mktChk;
      const store = loadJsonStore(MKT_CHECK_KEY, {});
      if (!store[ym]) store[ym] = {};
      store[ym][id] = !store[ym][id];
      saveJsonStore(MKT_CHECK_KEY, store);
      render();
    });
  });

  const tplTexts = {
    wedding: `🙏 नमस्ते! *रुद्र फ़र्नीचर मार्ट, जौनपुर* (1999 से आपका विश्वास) की ओर से विशेष सूचना।\n\n${play.hook}\n✅ पक्का सागौन व शीशम लकड़ी\n✅ कारखाना दाम पर सीधा फ़र्नीचर\n\nकैटलॉग देखें: ${SHOP_INFO.siteUrl}\nऑनलाइन बुकिंग/भुगतान: ${PAY_LINK_URL}\nसंपर्क: 9451713626`,
    referral: `🙏 नमस्ते जी! *रुद्र फ़र्नीचर मार्ट* से जुड़ने के लिए धन्यवाद।\n\nअगर आपके परिवार या पहचान में किसी को बेड, सोफ़ा, अलमारी या डाइनिंग चाहिए, तो उन्हें हमारा नाम बताएँ — उनके ऑर्डर पर *आपको ₹500 नक़द रेफ़रल इनाम* मिलेगा!\n\nडिज़ाइन देखें: ${SHOP_INFO.siteUrl}\nसंपर्क: 9451713626`,
    upsell: `नमस्ते जी! आपके घर के पुराने फ़र्नीचर से मेल खाती नई डाइनिंग टेबल, ड्रेसिंग या स्टडी यूनिट कारखाने में तैयार हैं।\n\nपुराने ग्राहकों के लिए विशेष सुविधा और प्राथमिकता डिलीवरी!\nऑनलाइन देखें: ${SHOP_INFO.siteUrl}`,
  };
  root.querySelectorAll('[data-mkt-copy]').forEach((b) => {
    b.addEventListener('click', async () => {
      const txt = tplTexts[b.dataset.mktCopy] || '';
      try {
        await navigator.clipboard.writeText(txt);
        toast('प्रचार संदेश कॉपी हो गया ✓');
      } catch {
        toast('टेक्स्ट कॉपी करें');
      }
    });
  });
}
