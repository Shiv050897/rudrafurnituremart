// RUDRA WORKS — Smart Workshop & Carpenter Management (Rudra Furniture Mart)
// Ultra-simple Hindi-default mobile carpenter app + Manager Business Control shell
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { t, getLang, setLang, money, esc, fmtDate, fmtDateTime } from './i18n.js';
import { createManagerController } from './manager.js';

const SB_URL = 'https://txueuktoagvcidwdxjxe.supabase.co';
const SB_KEY = 'sb_publishable_cgK84vg1sY7R1TOxGfsYjw_02uy6ulI';
const sb = createClient(SB_URL, SB_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
});

const DRAFTS_KEY = 'rw_offline_drafts_v1';

const state = {
  installPrompt: window.__rwInstallPrompt || null,
  session: null,
  token: null,
  user: null,
  mode: 'carpenter', // 'carpenter' | 'manager'
  view: 'home', // 'home' | 'money_in' | 'money_out' | 'entries' | 'pending' | 'help' | 'confirmed'
  moneyInTab: 'received', // 'received' | 'recovery'
  today: new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10),
  categories: [],
  workers: [],
  customers: [],
  creditors: [],
  projects: [],
  submissions: [],
  ledgers: [],
  audit_logs: [],
  kpis: {},
  attendance_taken: [],
  notifications: [],
  payment_settings: {
    upi_id: '',
    upi_name: 'Rudra Furniture Mart',
    upi_qr_url: '/images/upi-qr-phonepe.png',
    upi_mc: '',
  },
  lastConfirmed: null,
  resubmitId: null, // when carpenter is fixing a correction_requested entry
  resubmitCode: null,
  // Draft form states
  inForm: null,
  recForm: null,
  attForm: null,
  expForm: null,
  duesForm: null,
};

function resetInForm() {
  state.inForm = {
    entry_date: state.today,
    sources: [{ source: 'customer_payment', customer_name: '', customer_phone: '', amount: '', payment_mode: 'cash', note: '' }],
    attachments: [],
    voice_note: '',
  };
}

function resetRecForm() {
  state.recForm = {
    entry_date: state.today,
    customer_id: '',
    customer_name: '',
    customer_phone: '',
    order_id: '',
    order_label: '',
    previous_outstanding: 0,
    received_today: '',
    payment_mode: 'cash',
    note: '',
    attachments: [],
    voice_note: '',
  };
}

function resetAttForm() {
  const dt = state.today;
  const rows = (state.workers || []).filter((w) => w.active !== false).map((w) => ({
    worker_id: w.id,
    worker_name: w.name,
    daily_wage: Number(w.daily_wage) || 0,
    selected: false,
    attendance_status: 'present',
    overtime_hours: '',
    overtime_pay: '',
    paid_today: '',
    payment_mode: 'cash',
  }));
  state.attForm = { entry_date: dt, workers: rows, note: '' };
}

function syncAttFormWorkers() {
  if (!state.attForm) {
    resetAttForm();
    return;
  }
  const existingById = new Map((state.attForm.workers || []).map((r) => [r.worker_id, r]));
  state.attForm.workers = (state.workers || [])
    .filter((w) => w.active !== false)
    .map((w) => {
      const prev = existingById.get(w.id);
      if (prev) {
        return {
          ...prev,
          worker_name: w.name,
          daily_wage: Number(w.daily_wage) || 0,
        };
      }
      return {
        worker_id: w.id,
        worker_name: w.name,
        daily_wage: Number(w.daily_wage) || 0,
        selected: false,
        attendance_status: 'present',
        overtime_hours: '',
        overtime_pay: '',
        paid_today: '',
        payment_mode: 'cash',
      };
    });
}

function resetExpForm() {
  state.expForm = {
    entry_date: state.today,
    activeIndex: 0,
    expenses: [{
      category_code: 'raw_material',
      sub_item_code: 'wood',
      description: '',
      amount: '',
      payment_mode: 'cash',
      paid_to: '',
      project_id: '',
      customer_project_label: '',
    }],
    attachments: [],
    voice_note: '',
  };
}

function resetDuesForm() {
  state.duesForm = {
    entry_date: state.today,
    liability_type: 'supplier',
    creditor_id: '',
    worker_id: '',
    creditor_name: '',
    previous_outstanding: 0,
    amount_paid: '',
    payment_mode: 'cash',
    note: '',
    attachments: [],
  };
}

function getDrafts() {
  try { return JSON.parse(localStorage.getItem(DRAFTS_KEY) || '[]'); } catch { return []; }
}

function saveDraft(sub_type, entry_date, payload, attachments = [], voice_note = '') {
  const drafts = getDrafts();
  drafts.push({ id: 'dr_' + Date.now(), sub_type, entry_date, payload, attachments, voice_note, saved_at: new Date().toISOString() });
  localStorage.setItem(DRAFTS_KEY, JSON.stringify(drafts.slice(-20)));
  toast(t('draftSaved'));
  render();
}

let toastTimer = null;
function toast(msg) {
  const el = document.getElementById('rw-toast');
  if (!el) return;
  el.textContent = String(msg || '');
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, 3400);
}

function openModal({ title, html, onBind }) {
  const root = document.getElementById('rw-modal-root');
  root.innerHTML = `
    <div class="rw-modal-backdrop" id="rw-modal-bg">
      <div class="rw-modal" role="dialog" aria-modal="true">
        <div class="rw-modal-head">
          <h3>${title}</h3>
          <button type="button" class="rw-btn soft sm" id="rw-modal-x">✖</button>
        </div>
        <div id="rw-modal-body">${html}</div>
      </div>
    </div>
  `;
  root.querySelector('#rw-modal-x').addEventListener('click', closeModal);
  root.querySelector('#rw-modal-bg').addEventListener('click', (e) => {
    if (e.target.id === 'rw-modal-bg') closeModal();
  });
  if (onBind) onBind(root.querySelector('#rw-modal-body'));
}

function closeModal() {
  const root = document.getElementById('rw-modal-root');
  if (root) root.innerHTML = '';
}

async function api(url, opts = {}) {
  const headers = { ...(opts.headers || {}) };
  if (state.token) headers.Authorization = `Bearer ${state.token}`;
  let body = opts.body;
  if (body && !(body instanceof Blob) && !(body instanceof ArrayBuffer) && typeof body === 'object') {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(body);
  }
  try {
    const res = await fetch(url, { method: opts.method || 'GET', headers, body });
    const data = await res.json().catch(() => ({ ok: false, error: `HTTP ${res.status}` }));
    return { ...data, _status: res.status };
  } catch {
    return { ok: false, offline: true, error: 'इंटरनेट से संपर्क नहीं हो पाया · Network error' };
  }
}

async function uploadReceiptFile(file) {
  if (!file) return null;
  if (file.size > 10 * 1024 * 1024) {
    toast('फ़ोटो 10 MB से छोटी होनी चाहिए · Max 10 MB');
    return null;
  }
  const res = await api('/api/rw/receipt', {
    method: 'POST',
    headers: { 'Content-Type': file.type || 'image/jpeg', 'x-file-name': file.name || 'receipt.jpg' },
    body: file,
  });
  if (res.ok && res.url) {
    toast('📷 रसीद फ़ोटो जुड़ गई');
    return res.url;
  }
  toast(res.error || 'Upload failed');
  return null;
}

function startVoiceInput(onText) {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) {
    toast(getLang() === 'hi' ? 'इस फ़ोन ब्राउज़र में बोलकर लिखने की सुविधा उपलब्ध नहीं है' : 'Voice input not supported in this browser');
    return;
  }
  const rec = new SR();
  rec.lang = getLang() === 'hi' ? 'hi-IN' : 'en-IN';
  rec.interimResults = false;
  toast(getLang() === 'hi' ? '🎙️ बोलिए... सुन रहे हैं' : '🎙️ Listening...');
  rec.onresult = (e) => {
    const txt = e.results?.[0]?.[0]?.transcript || '';
    if (txt) { onText(txt); toast('✅ ' + txt); }
  };
  rec.onerror = () => toast(getLang() === 'hi' ? 'आवाज़ नहीं सुनी जा सकी' : 'Could not capture voice');
  rec.start();
}

function calcWage(rate, st, otPay) {
  const r = Number(rate) || 0;
  const ot = Number(otPay) || 0;
  if (st === 'present') return Math.round(r + ot);
  if (st === 'half_day') return Math.round(r * 0.5 + ot);
  return Math.round(ot);
}

const mgr = createManagerController({
  state,
  api,
  toast,
  openModal,
  closeModal,
  refresh: bootstrap,
  render,
});

async function bootstrap() {
  const res = await api('/api/rw/bootstrap');
  if (!res.ok) {
    if (res._status === 401) {
      state.session = null;
      state.token = null;
      state.user = null;
    } else {
      toast(res.error || 'Could not load RUDRA WORKS');
    }
    render();
    return;
  }
  state.user = res.user;
  state.today = res.today || state.today;
  state.categories = res.categories || [];
  state.workers = res.workers || [];
  state.customers = res.customers || [];
  state.creditors = res.creditors || [];
  state.projects = res.projects || [];
  state.submissions = res.submissions || [];
  state.ledgers = res.ledgers || [];
  state.audit_logs = res.audit_logs || [];
  state.kpis = res.kpis || {};
  state.attendance_taken = res.attendance_taken || [];
  state.notifications = res.notifications || [];
  if (res.payment_settings) {
    state.payment_settings = {
      ...state.payment_settings,
      ...res.payment_settings,
    };
  }

  // Default mode by role on first load
  if (!state._modeInit) {
    state.mode = state.user.isManager ? 'manager' : 'carpenter';
    state._modeInit = true;
    // Allow direct deep links (#money-in, #money-out)
    if (location.hash === '#money-in') { state.mode = 'carpenter'; state.view = 'money_in'; }
    if (location.hash === '#money-out') { state.mode = 'carpenter'; state.view = 'money_out'; }
  }
  if (!state.inForm) resetInForm();
  if (!state.recForm) resetRecForm();
  syncAttFormWorkers();
  if (!state.expForm) resetExpForm();
  if (!state.duesForm) resetDuesForm();
  render();
}

async function submitEntry(subType, entryDate, payload, attachments = [], voiceNote = '', confirmDup = false) {
  if (!navigator.onLine) {
    saveDraft(subType, entryDate, payload, attachments, voiceNote);
    return;
  }

  let res;
  if (state.resubmitId) {
    res = await api(`/api/rw/submissions/${encodeURIComponent(state.resubmitId)}/resubmit`, {
      method: 'PATCH',
      body: { entry_date: entryDate, payload, attachments, voice_note: voiceNote },
    });
  } else {
    res = await api('/api/rw/submissions', {
      method: 'POST',
      body: {
        sub_type: subType,
        entry_date: entryDate,
        payload,
        attachments,
        voice_note: voiceNote,
        confirm_duplicate: confirmDup,
      },
    });
  }

  if (!res.ok && res.code === 'POSSIBLE_DUPLICATE') {
    openModal({
      title: getLang() === 'hi' ? '⚠️ मिलती-जुलती एंट्री मिली' : '⚠️ Possible Duplicate Entry',
      html: `
        <p>${esc(res.error)}</p>
        <div class="rw-btn-row">
          <button type="button" class="rw-btn soft" id="dup-no">${getLang() === 'hi' ? 'रुकें' : 'Cancel'}</button>
          <button type="button" class="rw-btn primary" id="dup-yes">${getLang() === 'hi' ? 'हाँ, फिर भी भेजें' : 'Yes, Submit Anyway'}</button>
        </div>
      `,
      onBind: (el) => {
        el.querySelector('#dup-no').addEventListener('click', closeModal);
        el.querySelector('#dup-yes').addEventListener('click', () => {
          closeModal();
          submitEntry(subType, entryDate, payload, attachments, voiceNote, true);
        });
      },
    });
    return;
  }

  if (!res.ok) {
    toast(res.error || 'Could not submit');
    return;
  }

  state.resubmitId = null;
  state.resubmitCode = null;
  state.lastConfirmed = res.submission;
  resetInForm();
  resetRecForm();
  resetAttForm();
  resetExpForm();
  resetDuesForm();
  state.view = 'confirmed';
  await bootstrap();
}

async function syncAllDrafts() {
  const drafts = getDrafts();
  if (!drafts.length) return;
  const remaining = [];
  let sent = 0;
  for (const d of drafts) {
    const res = await api('/api/rw/submissions', {
      method: 'POST',
      body: { sub_type: d.sub_type, entry_date: d.entry_date, payload: d.payload, attachments: d.attachments, voice_note: d.voice_note, confirm_duplicate: true },
    });
    if (res.ok) sent++;
    else remaining.push(d);
  }
  localStorage.setItem(DRAFTS_KEY, JSON.stringify(remaining));
  toast(sent > 0 ? `✅ ${sent} ड्राफ़्ट भेजे गए` : 'ड्राफ़्ट भेजने में समस्या');
  await bootstrap();
}

function isStandaloneApp() {
  return window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
}

function handleInstallClick() {
  const promptEvt = state.installPrompt || window.__rwInstallPrompt;
  if (promptEvt) {
    promptEvt.prompt();
    promptEvt.userChoice.catch(() => {}).finally(() => {
      state.installPrompt = null;
      window.__rwInstallPrompt = null;
      renderTopbar();
    });
    return;
  }
  const isIos = /iphone|ipad|ipod/i.test(navigator.userAgent);
  const inIframe = window.self !== window.top;
  const hi = getLang() === 'hi';
  openModal({
    title: hi ? '📲 RUDRA WORKS ऐप डाउनलोड करें' : '📲 Install RUDRA WORKS App',
    html: `
      ${inIframe ? `
        <p style="font-weight:700;color:var(--out-dark)">${hi ? 'ऐप डाउनलोड करने के लिए पहले नीचे बटन दबाकर इसे सीधे Chrome ब्राउज़र में खोलें:' : 'To install on your device, open this page directly in Chrome first:'}</p>
        <a href="${esc(window.location.origin + '/works/download')}" target="_blank" rel="noopener" class="rw-btn in full" style="margin-bottom:14px">↗ ${hi ? 'Chrome में खोलें और इंस्टॉल करें' : 'Open in Browser to Install'}</a>
      ` : ''}
      ${isIos ? `
        <p><b>iPhone (Safari):</b> ${hi ? 'नीचे शेयर बटन ⬆️ दबाएँ → <b>“Add to Home Screen”</b> चुनें।' : 'Tap Share ⬆️ → <b>“Add to Home Screen”</b>.'}</p>
      ` : `
        <ol style="padding-left:20px;margin:0;display:grid;gap:8px">
          <li>${hi ? 'इस पेज को <b>Google Chrome</b> में खोलें' : 'Open this page in <b>Google Chrome</b>'}</li>
          <li>${hi ? 'ऊपर दाएँ कोने में <b>⋮</b> (या पता-पट्टी में ⊕) दबाएँ' : 'Tap <b>⋮</b> at top right (or ⊕ in address bar)'}</li>
          <li>${hi ? '<b>“Install app / ऐप इंस्टॉल करें”</b> या <b>“Add to Home screen”</b> चुनें ✓' : 'Tap <b>“Install app”</b> or <b>“Add to Home screen”</b> ✓'}</li>
        </ol>
      `}
    `,
  });
}

function buildUpiUri(amt, note = '') {
  const ps = state.payment_settings || {};
  if (!ps.upi_id) return '';
  const pn = ps.upi_name || 'Rudra Furniture Mart';
  const a = Number(amt);
  const amtPart = Number.isFinite(a) && a > 0 ? `&am=${a.toFixed(2)}` : '';
  const mcPart = ps.upi_mc ? `&mc=${encodeURIComponent(ps.upi_mc)}` : '';
  const tn = String(note || 'Rudra Furniture Mart').trim().slice(0, 60);
  return `upi://pay?pa=${encodeURIComponent(ps.upi_id)}&pn=${encodeURIComponent(pn)}${mcPart}${amtPart}&cu=INR&tn=${encodeURIComponent(tn)}`;
}

function buildQrImageUrl(data, px = 320) {
  return `https://api.qrserver.com/v1/create-qr-code/?size=${px}x${px}&ecc=M&margin=12&data=${encodeURIComponent(data)}`;
}

async function ensurePaymentSettings() {
  if (state.payment_settings?.upi_id) return state.payment_settings;
  try {
    const { data } = await sb.rpc('get_public_payment_settings');
    if (data && typeof data === 'object') {
      const rawQr = String(data.upi_qr_url || '').trim();
      const safeQr = /^(\/[a-zA-Z0-9._/-]+|https:\/\/[a-zA-Z0-9.-]+\/[^\s"'<>]+)$/.test(rawQr)
        ? rawQr
        : '/images/upi-qr-phonepe.png';
      state.payment_settings = {
        upi_id: String(data.upi_id || '').trim(),
        upi_name: String(data.upi_name || 'Rudra Furniture Mart').trim(),
        upi_qr_url: safeQr,
        upi_mc: String(data.upi_mc || '').trim(),
      };
    }
  } catch {
    // keep default local shop QR image
  }
  return state.payment_settings;
}

async function openQuickQrModal({ amount = '', customerName = '', phone = '', note = '', onDone = null } = {}) {
  const ps = await ensurePaymentSettings();
  const hi = getLang() === 'hi';
  let curAmt = Number(amount) > 0 ? String(Math.round(Number(amount) * 100) / 100) : '';
  let curNote = String(note || customerName || '').trim();
  let tab = curAmt && ps.upi_id ? 'amount' : 'shop';
  const shopQrSrc = ps.upi_qr_url || (ps.upi_id ? buildQrImageUrl(buildUpiUri(0, 'Rudra Furniture Mart')) : '/images/upi-qr-phonepe.png');

  openModal({
    title: hi ? '📱 तुरंत पेमेंट QR कोड' : '📱 Quick Payment QR',
    html: `
      <div class="rw-seg" style="margin-bottom:12px">
        <button type="button" class="${tab === 'shop' ? 'active' : ''}" data-qr-tab="shop">🏪 ${hi ? 'दुकान का QR' : 'Shop QR'}</button>
        <button type="button" class="${tab === 'amount' ? 'active' : ''}" data-qr-tab="amount">💰 ${hi ? 'रक़म वाला QR' : 'Amount QR'}</button>
      </div>

      <div id="qr-amt-controls" ${tab === 'amount' ? '' : 'hidden'}>
        <div class="rw-field" style="margin-bottom:8px">
          <label>${hi ? 'पेमेंट रक़म (₹)' : 'Payment Amount (₹)'}</label>
          <input type="number" inputmode="decimal" class="big-amt" id="qr-amt-inp" value="${esc(curAmt)}" placeholder="0">
        </div>
        <div class="rw-qr-chips">
          ${[500, 1000, 2000, 5000, 10000].map((v) => `<button type="button" class="rw-qr-chip" data-qr-chip="${v}">₹${v.toLocaleString('en-IN')}</button>`).join('')}
        </div>
      </div>

      <div class="rw-qr-stage">
        <div class="rw-qr-badge" id="qr-amt-badge" ${Number(curAmt) > 0 ? '' : 'hidden'}></div>
        <div class="rw-qr-box">
          <img id="qr-img" src="${esc(shopQrSrc)}" alt="${hi ? 'रुद्र फ़र्नीचर मार्ट पेमेंट QR' : 'Rudra Furniture Mart Payment QR'}" width="240" height="240">
        </div>
        <div class="rw-qr-merchant">${esc(ps.upi_name || 'Rudra Furniture Mart')}</div>
        ${ps.upi_id ? `<div class="rw-qr-upi-pill"><span>${esc(ps.upi_id)}</span></div>` : ''}
        <p class="rw-hint" id="qr-scan-hint" style="margin:6px 0 0;text-align:center"></p>
      </div>

      <div class="rw-btn-row" style="margin-top:12px">
        ${ps.upi_id ? `<button type="button" class="rw-btn soft sm" id="qr-copy-upi" style="flex:1">📋 ${hi ? 'UPI कॉपी' : 'Copy UPI'}</button>` : ''}
        <button type="button" class="rw-btn soft sm" id="qr-wa-share" style="flex:1">💬 WhatsApp</button>
      </div>

      <div class="rw-btn-row" style="margin-top:10px">
        <button type="button" class="rw-btn in full" id="qr-paid-done">
          ✅ ${onDone
            ? (hi ? 'पेमेंट मिल गया (UPI चुनें)' : 'Payment Received (Use UPI)')
            : (hi ? 'पेमेंट मिल गया — एंट्री भरें' : 'Payment Received — Record Entry')}
        </button>
      </div>
    `,
    onBind: (el) => {
      const img = el.querySelector('#qr-img');
      const amtWrap = el.querySelector('#qr-amt-controls');
      const amtInp = el.querySelector('#qr-amt-inp');
      const badge = el.querySelector('#qr-amt-badge');
      const hint = el.querySelector('#qr-scan-hint');

      const refreshQr = () => {
        const a = Number(curAmt);
        const hasAmt = Number.isFinite(a) && a > 0;
        el.querySelectorAll('[data-qr-tab]').forEach((b) => b.classList.toggle('active', b.dataset.qrTab === tab));
        amtWrap.hidden = tab !== 'amount';

        if (hasAmt) {
          badge.hidden = false;
          badge.textContent = `${hi ? 'पेमेंट रक़म' : 'Amount'}: ${money(a)}${customerName ? ' · ' + customerName : ''}`;
        } else {
          badge.hidden = true;
        }

        if (tab === 'amount' && hasAmt && ps.upi_id) {
          const uri = buildUpiUri(a, curNote || 'Rudra Furniture Mart');
          img.onerror = () => { img.src = shopQrSrc; };
          img.src = buildQrImageUrl(uri, 320);
          hint.textContent = hi
            ? 'PhonePe, GPay या Paytm से स्कैन करें — रक़म अपने आप भर जाएगी।'
            : 'Scan with PhonePe, GPay or Paytm — exact amount fills automatically.';
        } else {
          img.onerror = () => {
            if (ps.upi_id) img.src = buildQrImageUrl(buildUpiUri(0, 'Rudra Furniture Mart'), 320);
          };
          img.src = shopQrSrc;
          hint.textContent = tab === 'amount' && !ps.upi_id
            ? (hi ? 'ऊपर दुकान का QR स्कैन कर के रक़म भरें।' : 'Scan the shop QR above and enter the amount.')
            : (hi ? 'ग्राहक को दिखाएँ — PhonePe, GPay, Paytm या किसी भी UPI ऐप से स्कैन करें।' : 'Show customer to scan with PhonePe, GPay, Paytm or any UPI app.');
        }
      };

      el.querySelectorAll('[data-qr-tab]').forEach((b) => {
        b.addEventListener('click', () => {
          tab = b.dataset.qrTab;
          refreshQr();
          if (tab === 'amount') amtInp?.focus();
        });
      });

      amtInp?.addEventListener('input', () => {
        curAmt = amtInp.value;
        refreshQr();
      });

      el.querySelectorAll('[data-qr-chip]').forEach((chip) => {
        chip.addEventListener('click', () => {
          curAmt = chip.dataset.qrChip;
          if (amtInp) amtInp.value = curAmt;
          tab = 'amount';
          refreshQr();
        });
      });

      el.querySelector('#qr-copy-upi')?.addEventListener('click', async () => {
        try {
          await navigator.clipboard.writeText(ps.upi_id);
          toast(hi ? 'UPI ID कॉपी हो गई ✓' : 'UPI ID copied ✓');
        } catch {
          toast(ps.upi_id);
        }
      });

      el.querySelector('#qr-wa-share')?.addEventListener('click', () => {
        const a = Number(curAmt);
        const cleanPh = String(phone || '').replace(/\D/g, '').slice(-10);
        const msgText = [
          `नमस्ते${customerName ? ' ' + customerName + ' जी' : ''} 🙏`,
          `${ps.upi_name || 'Rudra Furniture Mart'} के लिए UPI पेमेंट विवरण:`,
          Number.isFinite(a) && a > 0 ? `रक़म / Amount: ₹${Math.round(a).toLocaleString('en-IN')}` : '',
          ps.upi_id ? `UPI ID: ${ps.upi_id}` : '',
          `भुगतान के बाद स्क्रीनशॉट भेज दें। धन्यवाद!`,
        ].filter(Boolean).join('\n');
        const waUrl = `https://wa.me/${cleanPh.length === 10 ? '91' + cleanPh : ''}?text=${encodeURIComponent(msgText)}`;
        const aEl = document.createElement('a');
        aEl.href = waUrl;
        aEl.target = '_blank';
        aEl.rel = 'noopener';
        aEl.click();
      });

      el.querySelector('#qr-paid-done')?.addEventListener('click', () => {
        const finalAmt = Number(curAmt) > 0 ? String(Math.round(Number(curAmt) * 100) / 100) : '';
        closeModal();
        if (typeof onDone === 'function') {
          onDone(finalAmt);
          return;
        }
        // Jump straight into Money In -> Money Received with UPI pre-selected
        state.mode = 'carpenter';
        state.view = 'money_in';
        state.moneyInTab = 'received';
        if (!state.inForm || !state.inForm.sources?.length) resetInForm();
        const first = state.inForm.sources[0];
        first.payment_mode = 'upi';
        if (finalAmt) first.amount = finalAmt;
        if (customerName && !first.customer_name) first.customer_name = customerName;
        render();
        toast(hi ? 'UPI मोड चुन लिया गया — अब जमा करें ✓' : 'UPI selected — review and submit ✓');
      });

      refreshQr();
    },
  });
}

function renderTopbar() {
  const bar = document.getElementById('rw-topbar');
  const loggedIn = Boolean(state.user);
  const installed = isStandaloneApp();
  bar.innerHTML = `
    <div class="rw-brand-pair">
      <a class="rw-brand" href="#home" id="rw-brand-home">
        <div class="rw-brand-mark">RW</div>
        <div class="rw-brand-text">
          <strong>${t('brand')}</strong>
          <span>${t('parentBrand')}</span>
        </div>
      </a>
      <a class="rw-web-btn" href="/?view=catalogue" target="_blank" rel="noopener" aria-label="वेबसाइट खोलें / Open Website" title="वेबसाइट खोलें / Open Website">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9.5"/><path d="M2.5 12h19"/><path d="M12 2.5a14 14 0 0 1 0 19"/><path d="M12 2.5a14 14 0 0 0 0 19"/></svg>
        <span>वेबसाइट</span>
      </a>
    </div>
    <div class="rw-top-actions">
      ${loggedIn ? `<button type="button" class="rw-top-btn qr" id="rw-quick-qr-top" title="${getLang() === 'hi' ? 'तुरंत पेमेंट QR' : 'Quick Payment QR'}">📱 QR</button>` : ''}
      ${loggedIn && state.user.isManager ? `
        <button type="button" class="rw-top-btn gold" id="rw-toggle-mode">
          ${state.mode === 'manager' ? '🔨 ' + t('carpenterMode') : '📊 ' + t('managerMode')}
        </button>
      ` : ''}
      ${!installed ? `<button type="button" class="rw-top-btn gold" id="rw-install-top">📲 ${getLang() === 'hi' ? 'ऐप डालें' : 'Install'}</button>` : ''}
      <button type="button" class="rw-top-btn" id="rw-lang-btn">${t('langBtn')}</button>
      ${loggedIn ? `<button type="button" class="rw-top-btn" id="rw-logout-btn" title="${t('logout')}">🚪</button>` : ''}
    </div>
  `;

  bar.querySelector('#rw-quick-qr-top')?.addEventListener('click', () => openQuickQrModal());
  bar.querySelector('#rw-install-top')?.addEventListener('click', handleInstallClick);
  bar.querySelector('#rw-lang-btn')?.addEventListener('click', () => {
    setLang(getLang() === 'hi' ? 'en' : 'hi');
    render();
  });
  bar.querySelector('#rw-brand-home')?.addEventListener('click', (e) => {
    e.preventDefault();
    if (!loggedIn) return;
    if (state.mode === 'carpenter') { state.view = 'home'; render(); }
    else { mgr.mState.section = 'overview'; render(); }
  });
  bar.querySelector('#rw-toggle-mode')?.addEventListener('click', () => {
    state.mode = state.mode === 'manager' ? 'carpenter' : 'manager';
    if (state.mode === 'carpenter') state.view = 'home';
    render();
  });
  bar.querySelector('#rw-logout-btn')?.addEventListener('click', async () => {
    await sb.auth.signOut();
    state.session = null;
    state.token = null;
    state.user = null;
    state._modeInit = false;
    render();
  });
}

function renderBottomNav() {
  const nav = document.getElementById('rw-bottom-nav');
  if (!state.user || state.mode !== 'carpenter') {
    nav.hidden = true;
    return;
  }
  nav.hidden = false;
  const pendingN = state.submissions.filter((s) => s.status === 'pending' || s.status === 'correction_requested').length;
  nav.innerHTML = `
    <button type="button" class="rw-nav-item ${state.view === 'home' ? 'active' : ''}" data-cview="home">
      <span class="ico">🏠</span><span>${t('home')}</span>
    </button>
    <button type="button" class="rw-nav-item ${state.view === 'entries' ? 'active' : ''}" data-cview="entries">
      <span class="ico">📋</span><span>${t('myEntries')}</span>
    </button>
    <button type="button" class="rw-nav-item ${state.view === 'pending' ? 'active' : ''}" data-cview="pending">
      <span class="ico">⏳</span><span>${t('pendingApproval')}</span>
      ${pendingN > 0 ? `<span class="rw-nav-count">${pendingN}</span>` : ''}
    </button>
    <button type="button" class="rw-nav-item ${state.view === 'help' ? 'active' : ''}" data-cview="help">
      <span class="ico">❓</span><span>${t('help')}</span>
    </button>
  `;
  nav.querySelectorAll('[data-cview]').forEach((b) => {
    b.addEventListener('click', () => {
      state.resubmitId = null;
      state.view = b.dataset.cview;
      render();
    });
  });
}

function renderLogin(root) {
  root.className = '';
  const installed = isStandaloneApp();
  root.innerHTML = `
    <div class="rw-auth-wrap">
      <div style="width:100%;max-width:420px;display:grid;gap:14px">
        <form class="rw-auth-card" id="rw-login-form">
          <h1>${t('loginTitle')}</h1>
          <p>${t('loginSub')}</p>
          <div class="rw-field">
            <label>${t('email')}</label>
            <input type="email" id="rw-email" autocomplete="username" required placeholder="name@rudrafurniture.com">
          </div>
          <div class="rw-field">
            <label>${t('password')}</label>
            <input type="password" id="rw-pass" autocomplete="current-password" required placeholder="••••••••">
          </div>
          <button type="submit" class="rw-btn primary full" id="rw-login-go">🔓 ${t('loginBtn')}</button>
          <p class="rw-hint" id="rw-login-err" style="color:var(--danger);font-weight:700;margin-top:10px"></p>
        </form>
        ${!installed ? `
          <div class="rw-auth-card" style="padding:18px 20px">
            <button type="button" class="rw-btn in full" id="rw-login-install">📲 ${getLang() === 'hi' ? 'RUDRA WORKS ऐप डाउनलोड करें' : 'Download RUDRA WORKS App'}</button>
            <p class="rw-hint" style="margin:10px 0 0;text-align:center">${getLang() === 'hi' ? 'Chrome में खोलें → ⋮ दबाएँ → “ऐप इंस्टॉल करें” चुनें' : 'Open in Chrome → Tap ⋮ → “Install app”'}</p>
          </div>
        ` : ''}
      </div>
    </div>
  `;
  root.querySelector('#rw-login-install')?.addEventListener('click', handleInstallClick);
  root.querySelector('#rw-login-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = root.querySelector('#rw-email').value.trim();
    const password = root.querySelector('#rw-pass').value;
    const errEl = root.querySelector('#rw-login-err');
    errEl.textContent = '';
    const btn = root.querySelector('#rw-login-go');
    btn.disabled = true;
    const { data, error } = await sb.auth.signInWithPassword({ email, password });
    btn.disabled = false;
    if (error || !data?.session) {
      errEl.textContent = error?.message || 'Login failed';
      return;
    }
    state.session = data.session;
    state.token = data.session.access_token;
    await bootstrap();
  });
}

function renderCarpenterHome() {
  const hi = getLang() === 'hi';
  const drafts = getDrafts();
  const corrCount = state.submissions.filter((s) => s.status === 'correction_requested').length;
  const recentNotifs = (state.notifications || []).slice(0, 3);

  return `
    ${!navigator.onLine ? `<div class="rw-offline-bar"><span>📵 ${t('offlineBanner')}</span></div>` : ''}
    ${drafts.length > 0 ? `
      <div class="rw-offline-bar">
        <span>💾 ${drafts.length} ${hi ? 'सेव किए ड्राफ़्ट भेजने के लिए तैयार हैं' : 'saved drafts ready to submit'}</span>
        <button type="button" class="rw-btn primary sm" id="rw-sync-drafts">${t('syncDrafts')}</button>
      </div>
    ` : ''}
    ${corrCount > 0 ? `
      <div class="rw-offline-bar" style="background:var(--out-soft);border-color:var(--out-line);color:var(--out-dark)">
        <span>✏️ ${hi ? `मैनेजर ने ${corrCount} एंट्री में सुधार माँगा है` : `Manager requested correction on ${corrCount} entry`}</span>
        <button type="button" class="rw-btn out sm" id="rw-open-corr">${t('fixResubmit')}</button>
      </div>
    ` : ''}

    <div class="rw-home-hero">
      <h1>RUDRA WORKS</h1>
      <p>${t('parentBrand')} · ${t('tagline')}</p>
    </div>

    <div class="rw-big-grid">
      <button type="button" class="rw-big-card money-in" id="go-money-in">
        <div class="rw-big-ico">⬇️</div>
        <div class="rw-big-body">
          <div class="rw-big-title">${hi ? 'पैसा आया' : 'MONEY IN'}</div>
          <div class="rw-big-sub">${hi ? 'MONEY IN · ग्राहक से पैसा व पुराना बकाया' : 'पैसा आया · Customer payment & recovery'}</div>
        </div>
        <div class="rw-big-arrow">→</div>
      </button>

      <button type="button" class="rw-big-card money-out" id="go-money-out">
        <div class="rw-big-ico">⬆️</div>
        <div class="rw-big-body">
          <div class="rw-big-title">${hi ? 'पैसा गया' : 'MONEY OUT'}</div>
          <div class="rw-big-sub">${hi ? 'MONEY OUT · आज की हाजिरी, मजदूरी और खर्च' : 'पैसा गया · Attendance, wages & expenses'}</div>
        </div>
        <div class="rw-big-arrow">→</div>
      </button>
    </div>

    <button type="button" class="rw-qr-banner" id="go-quick-qr">
      <div class="rw-qr-banner-ico">📱</div>
      <div class="rw-qr-banner-body">
        <strong>${hi ? 'तुरंत पेमेंट QR दिखाएँ' : 'Quick Payment QR (UPI)'}</strong>
        <span>${hi ? 'ग्राहक को QR स्कैन करवाएँ · रक़म वाला QR बनाएं' : 'Show shop QR or generate exact-amount UPI QR'}</span>
      </div>
      <div class="rw-qr-banner-arrow">→</div>
    </button>

    ${recentNotifs.length ? `
      <div class="rw-notif-strip">
        <h3>🔔 ${hi ? 'ताज़ा सूचनाएँ' : 'Recent Updates'}</h3>
        ${recentNotifs.map((n) => `
          <div class="rw-notif-item">
            <span>${esc(hi ? n.message_hi : n.message_en)}</span>
            <small style="color:var(--ink-soft);white-space:nowrap">${fmtDateTime(n.created_at)}</small>
          </div>
        `).join('')}
      </div>
    ` : ''}
  `;
}

function renderMoneyIn() {
  const hi = getLang() === 'hi';
  const isRec = state.moneyInTab === 'recovery';

  if (!isRec) {
    const f = state.inForm;
    const total = f.sources.reduce((s, it) => s + (Number(it.amount) || 0), 0);
    return `
      <div class="rw-view-head">
        <button type="button" class="rw-back-btn" id="rw-go-home">← ${t('back')}</button>
        <h1 class="rw-view-title in">⬇️ ${t('moneyIn')}</h1>
      </div>
      ${state.resubmitCode ? `<div class="rw-reason-box" style="margin-bottom:12px">✏️ ${hi ? 'सुधार कर के फिर भेज रहे हैं:' : 'Resubmitting correction for:'} <b>${esc(state.resubmitCode)}</b></div>` : ''}
      <div class="rw-seg">
        <button type="button" class="active" data-in-tab="received">💵 ${t('tabMoneyReceived')}</button>
        <button type="button" data-in-tab="recovery">📒 ${t('tabCustomerRecovery')}</button>
      </div>

      <div class="rw-card">
        <div class="rw-field">
          <label>${t('dateLabel')}</label>
          <input type="date" id="in-date" value="${esc(f.entry_date)}">
        </div>

        ${f.sources.map((src, i) => `
          <div class="rw-subitem-box" data-src-idx="${i}">
            <div class="rw-subitem-head">
              <span>${hi ? `स्रोत #${i + 1}` : `Source #${i + 1}`}</span>
              ${f.sources.length > 1 ? `<button type="button" class="rw-del-btn" data-del-src="${i}">✖</button>` : ''}
            </div>
            <div class="rw-field">
              <label>${t('sourceLabel')}</label>
              <div class="rw-mode-row">
                <button type="button" class="rw-choice-btn in ${src.source === 'customer_payment' ? 'active' : ''}" data-src-type="${i}" data-val="customer_payment">${t('srcCustomerPay')}</button>
                <button type="button" class="rw-choice-btn in ${src.source === 'furniture_sale' ? 'active' : ''}" data-src-type="${i}" data-val="furniture_sale">${t('srcFurnitureSale')}</button>
                <button type="button" class="rw-choice-btn in ${src.source === 'other_income' ? 'active' : ''}" data-src-type="${i}" data-val="other_income">${t('srcOtherIncome')}</button>
              </div>
            </div>
            <div class="rw-field">
              <label>${t('amount')}</label>
              <input type="number" inputmode="decimal" class="big-amt" data-src-f="${i}:amount" value="${esc(src.amount)}" placeholder="0">
            </div>
            <div class="rw-grid-2 stack-sm">
              ${src.source !== 'other_income' ? `
                <div class="rw-field">
                  <label>${t('customerName')} ${src.source === 'customer_payment' ? `(${t('optional')})` : ''}</label>
                  <input type="text" data-src-f="${i}:customer_name" value="${esc(src.customer_name)}" placeholder="${hi ? 'जैसे: राजेश कुमार' : 'e.g. Rajesh Kumar'}">
                </div>
              ` : ''}
              ${src.source === 'furniture_sale' ? `
                <div class="rw-field">
                  <label>${t('customerPhone')}</label>
                  <input type="tel" inputmode="numeric" data-src-f="${i}:customer_phone" value="${esc(src.customer_phone)}" placeholder="10 अंक">
                </div>
              ` : ''}
            </div>
            <div class="rw-field">
              <label>${t('paymentMethod')}</label>
              <div class="rw-mode-row">
                <button type="button" class="rw-choice-btn in ${src.payment_mode === 'cash' ? 'active' : ''}" data-src-mode="${i}" data-val="cash">💵 ${t('cash')}</button>
                <button type="button" class="rw-choice-btn in ${src.payment_mode === 'upi' ? 'active' : ''}" data-src-mode="${i}" data-val="upi">📲 ${t('upi')}</button>
                <button type="button" class="rw-choice-btn in ${src.payment_mode === 'bank' ? 'active' : ''}" data-src-mode="${i}" data-val="bank">🏦 ${t('bank')}</button>
              </div>
              <button type="button" class="rw-qr-inline-btn ${src.payment_mode === 'upi' ? 'highlight' : ''}" data-src-qr="${i}">
                📱 ${hi ? 'ग्राहक को पेमेंट QR दिखाएँ' : 'Show Payment QR to Customer'}${Number(src.amount) > 0 ? ` (${money(src.amount)})` : ''}
              </button>
            </div>
            <div class="rw-field" style="margin-bottom:0">
              <label>${t('note')} (${t('optional')})</label>
              <input type="text" data-src-f="${i}:note" value="${esc(src.note)}" placeholder="${hi ? 'छोटा विवरण लिखें' : 'Short note'}">
            </div>
          </div>
        `).join('')}

        <button type="button" class="rw-btn soft full" id="in-add-src" style="margin-bottom:14px">${t('addAnotherSource')}</button>

        <div class="rw-total-box in">
          <span>${t('totalMoneyReceived')}</span>
          <span class="amt num" id="in-total-amt">${money(total)}</span>
        </div>

        <div class="rw-media-row">
          <label class="rw-upload-label">📷 ${t('attachProof')}<input type="file" accept="image/*" capture="environment" id="in-photo" hidden></label>
          <button type="button" class="rw-btn soft sm" id="in-voice">🎙️ ${t('voiceNote')}</button>
        </div>
        ${f.voice_note ? `<div class="rw-hint">🎙️ ${esc(f.voice_note)}</div>` : ''}
        ${f.attachments.length ? `
          <div class="rw-thumbs">
            ${f.attachments.map((u, idx) => `<div class="rw-thumb"><img src="${esc(u)}" alt="proof"><button type="button" data-del-att="in:${idx}">✖</button></div>`).join('')}
          </div>
        ` : ''}

        <div class="rw-btn-row">
          <button type="button" class="rw-btn soft" id="in-save-draft" style="flex:1">💾 ${t('saveDraft')}</button>
          <button type="button" class="rw-btn in" id="in-submit" style="flex:2">✅ ${t('submit')}</button>
        </div>
      </div>
    `;
  }

  // Tab B: Customer Outstanding Recovery
  const r = state.recForm;
  const selCust = state.customers.find((c) => c.id === r.customer_id);
  const rem = Math.max(0, Math.round(((Number(r.previous_outstanding) || 0) - (Number(r.received_today) || 0)) * 100) / 100);

  return `
    <div class="rw-view-head">
      <button type="button" class="rw-back-btn" id="rw-go-home">← ${t('back')}</button>
      <h1 class="rw-view-title in">⬇️ ${t('moneyIn')}</h1>
    </div>
    <div class="rw-seg">
      <button type="button" data-in-tab="received">💵 ${t('tabMoneyReceived')}</button>
      <button type="button" class="active" data-in-tab="recovery">📒 ${t('tabCustomerRecovery')}</button>
    </div>

    <div class="rw-card">
      <p class="rw-hint" style="margin-top:0">ℹ️ ${t('recoveryHint')}</p>
      <div class="rw-field">
        <label>${t('dateLabel')}</label>
        <input type="date" id="rec-date" value="${esc(r.entry_date)}">
      </div>
      <div class="rw-field">
        <div style="display:flex;justify-content:space-between;align-items:center">
          <label>${t('selectCustomer')}</label>
          <button type="button" class="rw-btn soft sm" id="rec-new-cust">${t('addNewCustomer')}</button>
        </div>
        <select id="rec-cust">
          <option value="">— ${t('selectCustomer')} —</option>
          ${state.customers.map((c) => `<option value="${esc(c.id)}" ${r.customer_id === c.id ? 'selected' : ''}>${esc(c.name)}${c.phone ? ` (${esc(c.phone)})` : ''} — ${hi ? 'बकाया' : 'Due'} ${money(c.outstanding)}</option>`).join('')}
        </select>
      </div>

      ${selCust && selCust.orders?.length ? `
        <div class="rw-field">
          <label>${t('selectOrder')}</label>
          <select id="rec-order">
            <option value="">— ${hi ? 'सभी ऑर्डर / कुल खाता' : 'General Customer Account'} —</option>
            ${selCust.orders.map((o) => `<option value="${esc(o.id)}" ${r.order_id === o.id ? 'selected' : ''}>#${esc(o.order_number)} (${hi ? 'बाक़ी' : 'Due'} ${money(o.due)})</option>`).join('')}
          </select>
        </div>
      ` : ''}

      <div class="rw-summary-3">
        <div class="rw-summary-cell"><small>${t('prevOutstanding')}</small><strong>${money(r.previous_outstanding)}</strong></div>
        <div class="rw-summary-cell"><small>${t('receivedToday')}</small><strong style="color:var(--in)">${money(r.received_today || 0)}</strong></div>
        <div class="rw-summary-cell"><small>${t('remainingOutstanding')}</small><strong id="rec-rem">${money(rem)}</strong></div>
      </div>

      <div class="rw-field">
        <label>${t('receivedToday')}</label>
        <input type="number" inputmode="decimal" class="big-amt" id="rec-amt" value="${esc(r.received_today)}" placeholder="0">
      </div>

      <div class="rw-field">
        <label>${t('paymentMethod')}</label>
        <div class="rw-mode-row">
          <button type="button" class="rw-choice-btn in ${r.payment_mode === 'cash' ? 'active' : ''}" data-rec-mode="cash">💵 ${t('cash')}</button>
          <button type="button" class="rw-choice-btn in ${r.payment_mode === 'upi' ? 'active' : ''}" data-rec-mode="upi">📲 ${t('upi')}</button>
          <button type="button" class="rw-choice-btn in ${r.payment_mode === 'bank' ? 'active' : ''}" data-rec-mode="bank">🏦 ${t('bank')}</button>
        </div>
        <button type="button" class="rw-qr-inline-btn ${r.payment_mode === 'upi' ? 'highlight' : ''}" id="rec-show-qr">
          📱 ${hi ? 'बकाया वसूली के लिए QR दिखाएँ' : 'Show Payment QR for Recovery'}${Number(r.received_today || r.previous_outstanding) > 0 ? ` (${money(r.received_today || r.previous_outstanding)})` : ''}
        </button>
      </div>

      <div class="rw-field">
        <label>${t('note')} (${t('optional')})</label>
        <input type="text" id="rec-note" value="${esc(r.note)}" placeholder="${hi ? 'विवरण लिखें' : 'Optional note'}">
      </div>

      <div class="rw-media-row">
        <label class="rw-upload-label">📷 ${t('attachProof')}<input type="file" accept="image/*" capture="environment" id="rec-photo" hidden></label>
        <button type="button" class="rw-btn soft sm" id="rec-voice">🎙️ ${t('voiceNote')}</button>
      </div>
      ${r.voice_note ? `<div class="rw-hint">🎙️ ${esc(r.voice_note)}</div>` : ''}
      ${r.attachments.length ? `
        <div class="rw-thumbs">
          ${r.attachments.map((u, idx) => `<div class="rw-thumb"><img src="${esc(u)}" alt="proof"><button type="button" data-del-att="rec:${idx}">✖</button></div>`).join('')}
        </div>
      ` : ''}

      <div class="rw-btn-row">
        <button type="button" class="rw-btn soft" id="rec-save-draft" style="flex:1">💾 ${t('saveDraft')}</button>
        <button type="button" class="rw-btn in" id="rec-submit" style="flex:2">✅ ${t('submit')}</button>
      </div>
    </div>
  `;
}

function renderMoneyOut() {
  const hi = getLang() === 'hi';
  const af = state.attForm;
  const ef = state.expForm;
  const df = state.duesForm;

  const takenSet = new Set(
    (state.attendance_taken || [])
      .filter((x) => x.date === af.entry_date)
      .map((x) => String(x.worker_id || x.worker_name).toLowerCase())
  );

  let totPayable = 0;
  let totPaid = 0;
  for (const w of af.workers) {
    if (!w.selected) continue;
    totPayable += calcWage(w.daily_wage, w.attendance_status, w.overtime_pay);
    totPaid += Number(w.paid_today) || 0;
  }
  const totRemWage = Math.round(totPayable - totPaid);
  const expTotal = ef.expenses.reduce((s, e) => s + (Number(e.amount) || 0), 0);
  const duesRem = Math.max(0, Math.round(((Number(df.previous_outstanding) || 0) - (Number(df.amount_paid) || 0)) * 100) / 100);

  return `
    <div class="rw-view-head">
      <button type="button" class="rw-back-btn" id="rw-go-home">← ${t('back')}</button>
      <h1 class="rw-view-title out">⬆️ ${t('moneyOut')}</h1>
    </div>
    ${state.resubmitCode ? `<div class="rw-reason-box" style="margin-bottom:12px">✏️ ${hi ? 'सुधार कर के फिर भेज रहे हैं:' : 'Resubmitting correction for:'} <b>${esc(state.resubmitCode)}</b></div>` : ''}

    <!-- BLOCK A: DAILY ATTENDANCE & WAGES -->
    <section class="rw-card" id="block-attendance">
      <div class="rw-card-head">
        <h2>👷 ${t('blockAttendance')}</h2>
        <input type="date" id="att-date" value="${esc(af.entry_date)}" style="min-height:40px;padding:4px 8px;border:1px solid var(--line-strong);border-radius:10px;font:700 14px inherit">
      </div>

      ${af.workers.length ? af.workers.map((w, i) => {
        const isTaken = !state.resubmitId && takenSet.has(String(w.worker_id || w.worker_name).toLowerCase());
        const earned = calcWage(w.daily_wage, w.attendance_status, w.overtime_pay);
        const rem = Math.round(earned - (Number(w.paid_today) || 0));
        return `
          <div class="rw-worker-card ${isTaken ? 'taken' : ''}">
            <div class="rw-worker-top">
              <label style="display:flex;align-items:center;gap:10px;cursor:pointer;min-height:44px">
                <input type="checkbox" style="width:22px;height:22px;accent-color:var(--out)" data-w-sel="${i}" ${w.selected ? 'checked' : ''} ${isTaken ? 'disabled' : ''}>
                <span class="rw-worker-name">${esc(w.worker_name)}</span>
              </label>
              ${isTaken
                ? `<span style="font-size:12px;font-weight:800;color:var(--in)">✅ ${hi ? 'हाजिरी दर्ज है' : 'Already logged'}</span>`
                : `<span class="num" style="font-weight:800;color:var(--walnut)">${w.selected ? money(earned) : ''}</span>`}
            </div>

            ${!isTaken && w.selected ? `
              <div class="rw-att-btns">
                <button type="button" class="rw-att-btn st-present ${w.attendance_status === 'present' ? 'active' : ''}" data-w-st="${i}:present">${t('present')}</button>
                <button type="button" class="rw-att-btn st-half_day ${w.attendance_status === 'half_day' ? 'active' : ''}" data-w-st="${i}:half_day">${t('halfDay')}</button>
                <button type="button" class="rw-att-btn st-absent ${w.attendance_status === 'absent' ? 'active' : ''}" data-w-st="${i}:absent">${t('absent')}</button>
                <button type="button" class="rw-att-btn st-leave ${w.attendance_status === 'leave' ? 'active' : ''}" data-w-st="${i}:leave">${t('leave')}</button>
              </div>

              <details class="rw-wage-collapse">
                <summary>${t('dailyWage')}: <b class="num">${money(w.daily_wage)}</b> (${t('wageLocked')}) · + ${t('overtime')}</summary>
                <div class="rw-grid-2" style="margin-top:8px">
                  <div class="rw-field" style="margin:0"><label>${t('overtime')} (Hrs)</label><input type="number" inputmode="decimal" data-w-f="${i}:overtime_hours" value="${esc(w.overtime_hours)}" placeholder="0"></div>
                  <div class="rw-field" style="margin:0"><label>${t('overtime')} (₹)</label><input type="number" inputmode="decimal" data-w-f="${i}:overtime_pay" value="${esc(w.overtime_pay)}" placeholder="0"></div>
                </div>
              </details>

              <div class="rw-grid-2" style="margin-top:8px">
                <div class="rw-field" style="margin:0">
                  <label>${t('paidToday')}</label>
                  <input type="number" inputmode="decimal" data-w-f="${i}:paid_today" value="${esc(w.paid_today)}" placeholder="${earned}">
                </div>
                <div class="rw-field" style="margin:0">
                  <label>${t('paymentMethod')}</label>
                  <div class="rw-mode-row cols-2">
                    <button type="button" class="rw-choice-btn out ${w.payment_mode === 'cash' ? 'active' : ''}" data-w-mode="${i}:cash">💵 ${hi ? 'नक़द' : 'Cash'}</button>
                    <button type="button" class="rw-choice-btn out ${w.payment_mode === 'upi' ? 'active' : ''}" data-w-mode="${i}:upi">📲 UPI</button>
                  </div>
                </div>
              </div>
              <div class="rw-hint" style="margin:6px 0 0;font-weight:700">
                ${t('remainingPayable')}: <span class="num" style="color:${rem > 0 ? 'var(--out)' : 'var(--in)'}">${money(rem)}</span>
              </div>
            ` : ''}
          </div>
        `;
      }).join('') : `<div class="rw-empty">${hi ? 'अभी कोई कारीगर सूची में नहीं है। मैनेजर डैशबोर्ड से कारीगर जोड़ें।' : 'No active workers yet. Ask Manager to add workers.'}</div>`}

      <div class="rw-summary-3" style="margin-top:12px">
        <div class="rw-summary-cell"><small>${t('totalWagesPayable')}</small><strong>${money(totPayable)}</strong></div>
        <div class="rw-summary-cell"><small>${t('totalWagesPaid')}</small><strong style="color:var(--out)">${money(totPaid)}</strong></div>
        <div class="rw-summary-cell"><small>${t('remainingWages')}</small><strong>${money(totRemWage)}</strong></div>
      </div>

      <div class="rw-btn-row">
        <button type="button" class="rw-btn soft" id="att-save-draft" style="flex:1">💾 ${t('saveDraft')}</button>
        <button type="button" class="rw-btn out" id="att-submit" style="flex:2">✅ ${t('submitAttendance')}</button>
      </div>
    </section>

    <!-- BLOCK B: DAILY EXPENSES (IMMEDIATELY BELOW ATTENDANCE ON THE SAME PAGE) -->
    <section class="rw-card" id="block-expenses">
      <div class="rw-card-head">
        <h2>🧾 ${t('blockExpenses')}</h2>
        <input type="date" id="exp-date" value="${esc(ef.entry_date)}" style="min-height:40px;padding:4px 8px;border:1px solid var(--line-strong);border-radius:10px;font:700 14px inherit">
      </div>

      ${ef.expenses.map((ex, i) => {
        const activeCat = state.categories.find((c) => c.code === ex.category_code) || state.categories[0];
        return `
          <div class="rw-subitem-box">
            <div class="rw-subitem-head">
              <span>${hi ? `खर्च #${i + 1}` : `Expense #${i + 1}`}</span>
              ${ef.expenses.length > 1 ? `<button type="button" class="rw-del-btn" data-del-exp="${i}">✖</button>` : ''}
            </div>

            <div class="rw-field">
              <label>${t('chooseCategory')}</label>
              <div class="rw-cat-grid">
                ${state.categories.map((c) => `
                  <button type="button" class="rw-cat-card ${ex.category_code === c.code ? 'selected' : ''}" data-exp-cat="${i}:${c.code}">
                    <span class="ico">${c.icon}</span>
                    <b>${esc(hi ? c.hi : c.en)}</b>
                    <small>${esc(hi ? c.en : c.hi)}</small>
                  </button>
                `).join('')}
              </div>
            </div>

            ${activeCat && activeCat.subItems?.length ? `
              <div class="rw-field">
                <label>${t('rawSubItem')}</label>
                <div class="rw-subitem-grid">
                  ${activeCat.subItems.map((si) => `
                    <button type="button" class="rw-sub-chip ${ex.sub_item_code === si.code ? 'active' : ''}" data-exp-sub="${i}:${si.code}">
                      ${esc(hi ? si.hi : si.en)}
                    </button>
                  `).join('')}
                </div>
              </div>
            ` : ''}

            ${ex.category_code === 'home_expenses' ? `<p class="rw-hint" style="color:var(--warn);font-weight:700">🏠 ${hi ? 'घर का खर्च दुकान के व्यापार खर्च से अलग दर्ज होगा।' : 'Household expenses are separated from business operating expenses.'}</p>` : ''}

            <div class="rw-grid-2 stack-sm">
              <div class="rw-field">
                <label>${t('amount')}</label>
                <input type="number" inputmode="decimal" class="big-amt" data-exp-f="${i}:amount" value="${esc(ex.amount)}" placeholder="0">
              </div>
              <div class="rw-field">
                <label>${t('paymentMethod')}</label>
                <div class="rw-mode-row cols-2">
                  <button type="button" class="rw-choice-btn out ${ex.payment_mode === 'cash' ? 'active' : ''}" data-exp-mode="${i}:cash">💵 ${hi ? 'नक़द' : 'Cash'}</button>
                  <button type="button" class="rw-choice-btn out ${ex.payment_mode === 'upi' ? 'active' : ''}" data-exp-mode="${i}:upi">📲 UPI</button>
                </div>
              </div>
            </div>

            <div class="rw-grid-2 stack-sm">
              <div class="rw-field">
                <label>${t('itemDesc')}</label>
                <input type="text" data-exp-f="${i}:description" value="${esc(ex.description)}" placeholder="${hi ? 'जैसे: 10 शीट प्लाईवुड' : 'e.g. 10 Plywood sheets'}">
              </div>
              <div class="rw-field">
                <label>${t('paidTo')} (${t('optional')})</label>
                <input type="text" data-exp-f="${i}:paid_to" value="${esc(ex.paid_to)}" placeholder="${hi ? 'दुकान / व्यक्ति का नाम' : 'Vendor / Person'}">
              </div>
            </div>

            ${state.projects.length ? `
              <div class="rw-field" style="margin-bottom:0">
                <label>${t('relatedProject')}</label>
                <select data-exp-proj="${i}">
                  <option value="">— ${hi ? 'कोई प्रोजेक्ट नहीं (सामान्य)' : 'No specific project'} —</option>
                  ${state.projects.map((p) => `<option value="${esc(p.id)}" ${ex.project_id === p.id ? 'selected' : ''}>${esc(p.project_code)} · ${esc(p.customer_name)} (${esc(p.project_name)})</option>`).join('')}
                </select>
              </div>
            ` : ''}
          </div>
        `;
      }).join('')}

      <button type="button" class="rw-btn soft full" id="exp-add-row" style="margin-bottom:14px">${t('addAnotherExpense')}</button>

      <div class="rw-total-box out">
        <span>${t('totalExpenses')}</span>
        <span class="amt num" id="exp-total-amt">${money(expTotal)}</span>
      </div>

      <div class="rw-media-row">
        <label class="rw-upload-label">📷 ${t('attachProof')}<input type="file" accept="image/*" capture="environment" id="exp-photo" hidden></label>
        <button type="button" class="rw-btn soft sm" id="exp-voice">🎙️ ${t('voiceNote')}</button>
      </div>
      ${ef.voice_note ? `<div class="rw-hint">🎙️ ${esc(ef.voice_note)}</div>` : ''}
      ${ef.attachments.length ? `
        <div class="rw-thumbs">
          ${ef.attachments.map((u, idx) => `<div class="rw-thumb"><img src="${esc(u)}" alt="receipt"><button type="button" data-del-att="exp:${idx}">✖</button></div>`).join('')}
        </div>
      ` : ''}

      <div class="rw-btn-row">
        <button type="button" class="rw-btn soft" id="exp-save-draft" style="flex:1">💾 ${t('saveDraft')}</button>
        <button type="button" class="rw-btn out" id="exp-submit" style="flex:2">✅ ${t('submitExpenses')}</button>
      </div>
    </section>

    <!-- BLOCK C: DUES PAID (OLD LIABILITIES SETTLED) -->
    <section class="rw-card" id="block-dues">
      <div class="rw-card-head">
        <h2>🤝 ${t('blockDuesPaid')}</h2>
        <input type="date" id="dues-date" value="${esc(df.entry_date)}" style="min-height:40px;padding:4px 8px;border:1px solid var(--line-strong);border-radius:10px;font:700 14px inherit">
      </div>
      <p class="rw-hint" style="margin-top:0">ℹ️ ${t('duesHint')}</p>

      <div class="rw-field">
        <label>${t('liabilityType')}</label>
        <select id="dues-type">
          <option value="supplier" ${df.liability_type === 'supplier' ? 'selected' : ''}>${t('liabSupplier')}</option>
          <option value="material_supplier" ${df.liability_type === 'material_supplier' ? 'selected' : ''}>${t('liabMaterial')}</option>
          <option value="vehicle_rent" ${df.liability_type === 'vehicle_rent' ? 'selected' : ''}>${t('liabVehicle')}</option>
          <option value="carpenter_arrears" ${df.liability_type === 'carpenter_arrears' ? 'selected' : ''}>${t('liabCarpenter')}</option>
          <option value="borrowed_money" ${df.liability_type === 'borrowed_money' ? 'selected' : ''}>${t('liabBorrowed')}</option>
          <option value="other" ${df.liability_type === 'other' ? 'selected' : ''}>${t('liabOther')}</option>
        </select>
      </div>

      <div class="rw-field">
        <div style="display:flex;justify-content:space-between;align-items:center">
          <label>${t('selectCreditor')}</label>
          <button type="button" class="rw-btn soft sm" id="dues-new-cred">${t('addNewCreditor')}</button>
        </div>
        <select id="dues-cred">
          <option value="">— ${t('selectCreditor')} —</option>
          ${df.liability_type === 'carpenter_arrears'
            ? state.workers.map((w) => `<option value="w:${esc(w.id)}" ${df.worker_id === w.id ? 'selected' : ''}>👷 ${esc(w.name)}</option>`).join('')
            : state.creditors.map((c) => `<option value="${esc(c.id)}" ${df.creditor_id === c.id ? 'selected' : ''}>${esc(c.name)} — ${hi ? 'बाक़ी' : 'Due'} ${money(c.remaining_due)}</option>`).join('')}
        </select>
      </div>

      <div class="rw-summary-3">
        <div class="rw-summary-cell"><small>${t('prevOutstanding')}</small><strong>${money(df.previous_outstanding)}</strong></div>
        <div class="rw-summary-cell"><small>${t('amountPaidToday')}</small><strong style="color:var(--out)">${money(df.amount_paid || 0)}</strong></div>
        <div class="rw-summary-cell"><small>${t('remainingOutstanding')}</small><strong id="dues-rem">${money(duesRem)}</strong></div>
      </div>

      <div class="rw-grid-2 stack-sm">
        <div class="rw-field">
          <label>${t('amountPaidToday')}</label>
          <input type="number" inputmode="decimal" class="big-amt" id="dues-amt" value="${esc(df.amount_paid)}" placeholder="0">
        </div>
        <div class="rw-field">
          <label>${t('paymentMethod')}</label>
          <div class="rw-mode-row">
            <button type="button" class="rw-choice-btn out ${df.payment_mode === 'cash' ? 'active' : ''}" data-dues-mode="cash">💵 ${hi ? 'नक़द' : 'Cash'}</button>
            <button type="button" class="rw-choice-btn out ${df.payment_mode === 'upi' ? 'active' : ''}" data-dues-mode="upi">📲 UPI</button>
            <button type="button" class="rw-choice-btn out ${df.payment_mode === 'bank' ? 'active' : ''}" data-dues-mode="bank">🏦 ${hi ? 'बैंक' : 'Bank'}</button>
          </div>
        </div>
      </div>

      <div class="rw-field">
        <label>${t('note')} (${t('optional')})</label>
        <input type="text" id="dues-note" value="${esc(df.note)}" placeholder="${hi ? 'विवरण' : 'Note'}">
      </div>

      <div class="rw-media-row">
        <label class="rw-upload-label">📷 ${t('attachProof')}<input type="file" accept="image/*" capture="environment" id="dues-photo" hidden></label>
      </div>
      ${df.attachments.length ? `
        <div class="rw-thumbs">
          ${df.attachments.map((u, idx) => `<div class="rw-thumb"><img src="${esc(u)}" alt="proof"><button type="button" data-del-att="dues:${idx}">✖</button></div>`).join('')}
        </div>
      ` : ''}

      <button type="button" class="rw-btn out full" id="dues-submit">✅ ${t('submitDuesPaid')}</button>
    </section>
  `;
}

function renderEntries(onlyPending = false) {
  const hi = getLang() === 'hi';
  const list = state.submissions.filter((s) =>
    onlyPending ? (s.status === 'pending' || s.status === 'correction_requested') : true
  );
  const stLabel = (st) => st === 'approved' ? t('stApproved') : st === 'rejected' ? t('stRejected') : st === 'correction_requested' ? t('stCorrection') : t('stPending');

  return `
    <div class="rw-view-head">
      <button type="button" class="rw-back-btn" id="rw-go-home">← ${t('back')}</button>
      <h1 class="rw-view-title">${onlyPending ? t('pendingApproval') : t('myEntries')} (${list.length})</h1>
    </div>
    ${list.length ? list.map((s) => {
      const isIn = s.entry_group === 'money_in';
      return `
        <article class="rw-entry-row">
          <div class="rw-entry-top">
            <div>
              <div class="rw-entry-code">${esc(s.rw_code)} · ${fmtDate(s.entry_date)}</div>
              <div style="font-size:17px;font-weight:800;margin:2px 0">${esc(s.summary_title)}</div>
              <span class="rw-status ${esc(s.status)}">${esc(stLabel(s.status))}</span>
            </div>
            <div class="rw-entry-amt ${isIn ? 'in' : 'out'}">${isIn ? '+' : '-'}${money(s.total_amount)}</div>
          </div>
          ${s.review_reason ? `<div class="rw-reason-box">${hi ? 'मैनेजर का संदेश' : 'Manager Note'}: ${esc(s.review_reason)}</div>` : ''}
          ${s.status === 'correction_requested' ? `
            <button type="button" class="rw-btn out sm" style="margin-top:10px" data-fix-sub="${esc(s.id)}">✏️ ${t('fixResubmit')}</button>
          ` : ''}
        </article>
      `;
    }).join('') : `<div class="rw-empty">${hi ? 'अभी कोई एंट्री नहीं है।' : 'No entries yet.'}</div>`}
  `;
}

function renderHelp() {
  const hi = getLang() === 'hi';
  return `
    <div class="rw-view-head">
      <button type="button" class="rw-back-btn" id="rw-go-home">← ${t('back')}</button>
      <h1 class="rw-view-title">❓ ${t('help')}</h1>
    </div>
    <div class="rw-card">
      <h2 style="margin-top:0">${hi ? 'RUDRA WORKS कैसे इस्तेमाल करें' : 'How to use RUDRA WORKS'}</h2>
      <ol style="padding-left:20px;margin:0;display:grid;gap:10px;font-size:16px">
        <li><b>${hi ? 'पैसा आया (हरा बटन):' : 'MONEY IN (Green card):'}</b> ${hi ? 'ग्राहक से मिला पैसा, फ़र्नीचर बिक्री या पुराना बकाया वसूली दर्ज करें।' : 'Record customer payments, furniture sales, or old customer recoveries.'}</li>
        <li><b>${hi ? 'पैसा गया (नारंगी बटन):' : 'MONEY OUT (Orange card):'}</b> ${hi ? 'एक ही पेज पर आज की हाजिरी-मजदूरी, रोज़ का खर्च और पुराना बकाया भुगतान दर्ज करें।' : 'Record daily attendance & wages, workshop expenses, and supplier dues paid.'}</li>
        <li><b>${hi ? 'मैनेजर की मंज़ूरी:' : 'Manager Approval:'}</b> ${hi ? 'आपकी हर एंट्री पहले मैनेजर के पास जाती है। मंज़ूर होने पर ही पक्के खाते में जुड़ती है।' : 'Every entry goes to the Manager first. Official accounts update only after approval.'}</li>
        <li><b>${hi ? 'बिना इंटरनेट भी काम:' : 'Offline Drafts:'}</b> ${hi ? 'नेटवर्क न होने पर "ड्राफ़्ट सेव करें" दबाएँ और नेटवर्क आते ही भेज दें।' : 'Save drafts offline and submit when connection returns.'}</li>
      </ol>
      <div class="rw-divider"></div>
      <a href="tel:+919451713626" class="rw-btn primary full">📞 ${hi ? 'दुकान / मैनेजर को कॉल करें (94517 13626)' : 'Call Shop / Manager (94517 13626)'}</a>
    </div>
  `;
}

function renderConfirmed() {
  const sub = state.lastConfirmed || {};
  return `
    <div class="rw-confirm-card">
      <div class="rw-confirm-ico">✅</div>
      <h1 style="margin:0 0 6px;font-size:24px">${t('submittedTitle')}</h1>
      <p style="color:var(--ink-soft);margin:0">${t('submittedSub')}</p>
      <div class="rw-confirm-code">${t('txnId')}: ${esc(sub.rw_code || 'RW-NEW')}</div>
      <div style="font-size:22px;font-weight:800;margin-bottom:20px" class="num">${money(sub.total_amount || 0)}</div>
      <div class="rw-btn-row" style="justify-content:center">
        <button type="button" class="rw-btn primary" id="conf-home">🏠 ${t('newEntryBtn')}</button>
        <button type="button" class="rw-btn soft" id="conf-entries">📋 ${t('viewMyEntries')}</button>
      </div>
    </div>
  `;
}

function loadCorrectionIntoForm(sub) {
  state.resubmitId = sub.id;
  state.resubmitCode = sub.rw_code;
  const p = structuredClone(sub.current_payload || {});
  if (sub.sub_type === 'money_received') {
    state.inForm = { entry_date: sub.entry_date, sources: p.sources || [], attachments: [...(sub.attachments || [])], voice_note: sub.voice_note || '' };
    state.moneyInTab = 'received';
    state.view = 'money_in';
  } else if (sub.sub_type === 'customer_recovery') {
    state.recForm = { entry_date: sub.entry_date, ...p, attachments: [...(sub.attachments || [])], voice_note: sub.voice_note || '' };
    state.moneyInTab = 'recovery';
    state.view = 'money_in';
  } else if (sub.sub_type === 'attendance_wages') {
    const byId = new Map((p.workers || []).map((w) => [w.worker_id || w.worker_name, w]));
    resetAttForm();
    state.attForm.entry_date = sub.entry_date;
    state.attForm.workers = state.attForm.workers.map((w) => {
      const m = byId.get(w.worker_id) || byId.get(w.worker_name);
      return m ? { ...w, ...m, selected: true } : w;
    });
    state.view = 'money_out';
  } else if (sub.sub_type === 'daily_expenses') {
    state.expForm = { entry_date: sub.entry_date, expenses: p.expenses || [], attachments: [...(sub.attachments || [])], voice_note: sub.voice_note || '' };
    state.view = 'money_out';
  } else if (sub.sub_type === 'dues_paid') {
    state.duesForm = { entry_date: sub.entry_date, ...p, attachments: [...(sub.attachments || [])] };
    state.view = 'money_out';
  }
  render();
}

function bindCarpenterEvents(root) {
  root.querySelector('#go-money-in')?.addEventListener('click', () => { state.view = 'money_in'; render(); });
  root.querySelector('#go-money-out')?.addEventListener('click', () => { state.view = 'money_out'; render(); });
  root.querySelector('#go-quick-qr')?.addEventListener('click', () => openQuickQrModal());
  root.querySelector('#rw-go-home')?.addEventListener('click', () => { state.resubmitId = null; state.view = 'home'; render(); });
  root.querySelector('#rw-sync-drafts')?.addEventListener('click', syncAllDrafts);
  root.querySelector('#rw-open-corr')?.addEventListener('click', () => { state.view = 'pending'; render(); });
  root.querySelector('#conf-home')?.addEventListener('click', () => { state.view = 'home'; render(); });
  root.querySelector('#conf-entries')?.addEventListener('click', () => { state.view = 'entries'; render(); });

  root.querySelectorAll('[data-fix-sub]').forEach((b) => {
    b.addEventListener('click', () => {
      const sub = state.submissions.find((s) => s.id === b.dataset.fixSub);
      if (sub) loadCorrectionIntoForm(sub);
    });
  });

  // Money In tabs
  root.querySelectorAll('[data-in-tab]').forEach((b) => {
    b.addEventListener('click', () => { state.moneyInTab = b.dataset.inTab; render(); });
  });

  // Money Received bindings
  root.querySelector('#in-date')?.addEventListener('change', (e) => { state.inForm.entry_date = e.target.value; });
  root.querySelectorAll('[data-src-type]').forEach((b) => {
    b.addEventListener('click', () => { state.inForm.sources[Number(b.dataset.srcType)].source = b.dataset.val; render(); });
  });
  root.querySelectorAll('[data-src-mode]').forEach((b) => {
    b.addEventListener('click', () => { state.inForm.sources[Number(b.dataset.srcMode)].payment_mode = b.dataset.val; render(); });
  });
  root.querySelectorAll('[data-src-qr]').forEach((b) => {
    b.addEventListener('click', () => {
      const idx = Number(b.dataset.srcQr);
      const src = state.inForm.sources[idx];
      openQuickQrModal({
        amount: src.amount,
        customerName: src.customer_name,
        phone: src.customer_phone,
        note: src.note || src.customer_name || 'Rudra Furniture Mart',
        onDone: (finalAmt) => {
          src.payment_mode = 'upi';
          if (finalAmt) src.amount = finalAmt;
          render();
          toast(getLang() === 'hi' ? 'UPI पेमेंट सेट हो गया ✓' : 'UPI payment set ✓');
        },
      });
    });
  });
  root.querySelectorAll('[data-src-f]').forEach((inp) => {
    inp.addEventListener('input', () => {
      const [idx, field] = inp.dataset.srcF.split(':');
      state.inForm.sources[Number(idx)][field] = inp.value;
      if (field === 'amount') {
        const tot = state.inForm.sources.reduce((s, it) => s + (Number(it.amount) || 0), 0);
        const totEl = root.querySelector('#in-total-amt');
        if (totEl) totEl.textContent = money(tot);
      }
    });
  });
  root.querySelectorAll('[data-del-src]').forEach((b) => {
    b.addEventListener('click', () => { state.inForm.sources.splice(Number(b.dataset.delSrc), 1); render(); });
  });
  root.querySelector('#in-add-src')?.addEventListener('click', () => {
    state.inForm.sources.push({ source: 'customer_payment', customer_name: '', customer_phone: '', amount: '', payment_mode: 'cash', note: '' });
    render();
  });
  root.querySelector('#in-photo')?.addEventListener('change', async (e) => {
    const url = await uploadReceiptFile(e.target.files?.[0]);
    if (url) { state.inForm.attachments.push(url); render(); }
  });
  root.querySelector('#in-voice')?.addEventListener('click', () => {
    startVoiceInput((txt) => { state.inForm.voice_note = txt; render(); });
  });
  root.querySelector('#in-save-draft')?.addEventListener('click', () => {
    saveDraft('money_received', state.inForm.entry_date, { sources: state.inForm.sources }, state.inForm.attachments, state.inForm.voice_note);
  });
  root.querySelector('#in-submit')?.addEventListener('click', () => {
    submitEntry('money_received', state.inForm.entry_date, { sources: state.inForm.sources }, state.inForm.attachments, state.inForm.voice_note);
  });

  // Customer Recovery bindings
  root.querySelector('#rec-date')?.addEventListener('change', (e) => { state.recForm.entry_date = e.target.value; });
  root.querySelector('#rec-cust')?.addEventListener('change', (e) => {
    const c = state.customers.find((x) => x.id === e.target.value);
    state.recForm.customer_id = c ? c.id : '';
    state.recForm.customer_name = c ? c.name : '';
    state.recForm.customer_phone = c ? c.phone : '';
    state.recForm.order_id = '';
    state.recForm.order_label = '';
    state.recForm.previous_outstanding = c ? Number(c.outstanding) || 0 : 0;
    render();
  });
  root.querySelector('#rec-order')?.addEventListener('change', (e) => {
    const c = state.customers.find((x) => x.id === state.recForm.customer_id);
    const o = c?.orders?.find((x) => x.id === e.target.value);
    state.recForm.order_id = o ? o.id : '';
    state.recForm.order_label = o ? `#${o.order_number}` : '';
    state.recForm.previous_outstanding = o ? Number(o.due) || 0 : (c ? Number(c.outstanding) || 0 : 0);
    render();
  });
  root.querySelector('#rec-amt')?.addEventListener('input', (e) => {
    state.recForm.received_today = e.target.value;
    const rem = Math.max(0, Math.round(((Number(state.recForm.previous_outstanding) || 0) - (Number(e.target.value) || 0)) * 100) / 100);
    const remEl = root.querySelector('#rec-rem');
    if (remEl) remEl.textContent = money(rem);
  });
  root.querySelector('#rec-note')?.addEventListener('input', (e) => { state.recForm.note = e.target.value; });
  root.querySelectorAll('[data-rec-mode]').forEach((b) => {
    b.addEventListener('click', () => { state.recForm.payment_mode = b.dataset.recMode; render(); });
  });
  root.querySelector('#rec-show-qr')?.addEventListener('click', () => {
    const r = state.recForm;
    openQuickQrModal({
      amount: r.received_today || r.previous_outstanding || '',
      customerName: r.customer_name,
      phone: r.customer_phone,
      note: r.order_label ? `Order ${r.order_label}` : (r.customer_name || 'Customer Due Recovery'),
      onDone: (finalAmt) => {
        r.payment_mode = 'upi';
        if (finalAmt) r.received_today = finalAmt;
        render();
        toast(getLang() === 'hi' ? 'UPI पेमेंट सेट हो गया ✓' : 'UPI payment set ✓');
      },
    });
  });
  root.querySelector('#rec-photo')?.addEventListener('change', async (e) => {
    const url = await uploadReceiptFile(e.target.files?.[0]);
    if (url) { state.recForm.attachments.push(url); render(); }
  });
  root.querySelector('#rec-voice')?.addEventListener('click', () => {
    startVoiceInput((txt) => { state.recForm.voice_note = txt; render(); });
  });
  root.querySelector('#rec-new-cust')?.addEventListener('click', () => {
    openModal({
      title: t('addNewCustomer'),
      html: `
        <div class="rw-field"><label>${t('customerName')}</label><input id="nc-name"></div>
        <div class="rw-field"><label>${t('customerPhone')}</label><input type="tel" id="nc-phone"></div>
        <div class="rw-field"><label>${t('prevOutstanding')} (₹)</label><input type="number" inputmode="decimal" id="nc-due" placeholder="0"></div>
        <button type="button" class="rw-btn in full" id="nc-save">${t('submit')}</button>
      `,
      onBind: (el) => {
        el.querySelector('#nc-save').addEventListener('click', async () => {
          const res = await api('/api/rw/customers', {
            method: 'POST',
            body: {
              name: el.querySelector('#nc-name').value.trim(),
              phone: el.querySelector('#nc-phone').value.trim(),
              opening_due: Number(el.querySelector('#nc-due').value) || 0,
            },
          });
          if (res.ok && res.customer) {
            state.customers.unshift(res.customer);
            state.recForm.customer_id = res.customer.id;
            state.recForm.customer_name = res.customer.name;
            state.recForm.customer_phone = res.customer.phone;
            state.recForm.previous_outstanding = res.customer.outstanding;
            closeModal();
            toast('ग्राहक जुड़ गया');
            render();
          } else toast(res.error || 'Error');
        });
      },
    });
  });
  root.querySelector('#rec-save-draft')?.addEventListener('click', () => {
    saveDraft('customer_recovery', state.recForm.entry_date, state.recForm, state.recForm.attachments, state.recForm.voice_note);
  });
  root.querySelector('#rec-submit')?.addEventListener('click', () => {
    submitEntry('customer_recovery', state.recForm.entry_date, state.recForm, state.recForm.attachments, state.recForm.voice_note);
  });

  // Money Out — Attendance bindings
  root.querySelector('#att-date')?.addEventListener('change', (e) => { state.attForm.entry_date = e.target.value; render(); });
  root.querySelectorAll('[data-w-sel]').forEach((cb) => {
    cb.addEventListener('change', () => {
      const w = state.attForm.workers[Number(cb.dataset.wSel)];
      w.selected = cb.checked;
      if (w.selected && w.paid_today === '') w.paid_today = String(calcWage(w.daily_wage, w.attendance_status, w.overtime_pay));
      render();
    });
  });
  root.querySelectorAll('[data-w-st]').forEach((b) => {
    b.addEventListener('click', () => {
      const [idx, st] = b.dataset.wSt.split(':');
      const w = state.attForm.workers[Number(idx)];
      w.attendance_status = st;
      w.paid_today = String(calcWage(w.daily_wage, st, w.overtime_pay));
      render();
    });
  });
  root.querySelectorAll('[data-w-mode]').forEach((b) => {
    b.addEventListener('click', () => {
      const [idx, mode] = b.dataset.wMode.split(':');
      state.attForm.workers[Number(idx)].payment_mode = mode;
      render();
    });
  });
  root.querySelectorAll('[data-w-f]').forEach((inp) => {
    inp.addEventListener('change', () => {
      const [idx, field] = inp.dataset.wF.split(':');
      state.attForm.workers[Number(idx)][field] = inp.value;
      render();
    });
  });
  root.querySelector('#att-save-draft')?.addEventListener('click', () => {
    const selected = state.attForm.workers.filter((w) => w.selected);
    saveDraft('attendance_wages', state.attForm.entry_date, { workers: selected });
  });
  root.querySelector('#att-submit')?.addEventListener('click', () => {
    const selected = state.attForm.workers.filter((w) => w.selected);
    submitEntry('attendance_wages', state.attForm.entry_date, { workers: selected });
  });

  // Money Out — Expenses bindings
  root.querySelector('#exp-date')?.addEventListener('change', (e) => { state.expForm.entry_date = e.target.value; });
  root.querySelectorAll('[data-exp-cat]').forEach((b) => {
    b.addEventListener('click', () => {
      const [idx, code] = b.dataset.expCat.split(':');
      const ex = state.expForm.expenses[Number(idx)];
      ex.category_code = code;
      ex.sub_item_code = code === 'raw_material' ? 'wood' : '';
      render();
    });
  });
  root.querySelectorAll('[data-exp-sub]').forEach((b) => {
    b.addEventListener('click', () => {
      const [idx, sub] = b.dataset.expSub.split(':');
      state.expForm.expenses[Number(idx)].sub_item_code = sub;
      render();
    });
  });
  root.querySelectorAll('[data-exp-mode]').forEach((b) => {
    b.addEventListener('click', () => {
      const [idx, mode] = b.dataset.expMode.split(':');
      state.expForm.expenses[Number(idx)].payment_mode = mode;
      render();
    });
  });
  root.querySelectorAll('[data-exp-f]').forEach((inp) => {
    inp.addEventListener('input', () => {
      const [idx, field] = inp.dataset.expF.split(':');
      state.expForm.expenses[Number(idx)][field] = inp.value;
      if (field === 'amount') {
        const tot = state.expForm.expenses.reduce((s, e) => s + (Number(e.amount) || 0), 0);
        const totEl = root.querySelector('#exp-total-amt');
        if (totEl) totEl.textContent = money(tot);
      }
    });
  });
  root.querySelectorAll('[data-exp-proj]').forEach((sel) => {
    sel.addEventListener('change', () => {
      const ex = state.expForm.expenses[Number(sel.dataset.expProj)];
      const p = state.projects.find((x) => x.id === sel.value);
      ex.project_id = p ? p.id : '';
      ex.customer_project_label = p ? `${p.project_code} · ${p.customer_name}` : '';
    });
  });
  root.querySelectorAll('[data-del-exp]').forEach((b) => {
    b.addEventListener('click', () => { state.expForm.expenses.splice(Number(b.dataset.delExp), 1); render(); });
  });
  root.querySelector('#exp-add-row')?.addEventListener('click', () => {
    state.expForm.expenses.push({ category_code: 'diesel_petrol', sub_item_code: '', description: '', amount: '', payment_mode: 'cash', paid_to: '', project_id: '', customer_project_label: '' });
    render();
  });
  root.querySelector('#exp-photo')?.addEventListener('change', async (e) => {
    const url = await uploadReceiptFile(e.target.files?.[0]);
    if (url) { state.expForm.attachments.push(url); render(); }
  });
  root.querySelector('#exp-voice')?.addEventListener('click', () => {
    startVoiceInput((txt) => { state.expForm.voice_note = txt; render(); });
  });
  root.querySelector('#exp-save-draft')?.addEventListener('click', () => {
    saveDraft('daily_expenses', state.expForm.entry_date, { expenses: state.expForm.expenses }, state.expForm.attachments, state.expForm.voice_note);
  });
  root.querySelector('#exp-submit')?.addEventListener('click', () => {
    submitEntry('daily_expenses', state.expForm.entry_date, { expenses: state.expForm.expenses }, state.expForm.attachments, state.expForm.voice_note);
  });

  // Money Out — Dues Paid bindings
  root.querySelector('#dues-date')?.addEventListener('change', (e) => { state.duesForm.entry_date = e.target.value; });
  root.querySelector('#dues-type')?.addEventListener('change', (e) => {
    state.duesForm.liability_type = e.target.value;
    state.duesForm.creditor_id = '';
    state.duesForm.worker_id = '';
    state.duesForm.creditor_name = '';
    state.duesForm.previous_outstanding = 0;
    render();
  });
  root.querySelector('#dues-cred')?.addEventListener('change', (e) => {
    const val = e.target.value;
    if (val.startsWith('w:')) {
      const w = state.workers.find((x) => x.id === val.slice(2));
      state.duesForm.worker_id = w ? w.id : '';
      state.duesForm.creditor_id = '';
      state.duesForm.creditor_name = w ? w.name : '';
      state.duesForm.previous_outstanding = 0;
    } else {
      const c = state.creditors.find((x) => x.id === val);
      state.duesForm.creditor_id = c ? c.id : '';
      state.duesForm.worker_id = '';
      state.duesForm.creditor_name = c ? c.name : '';
      state.duesForm.previous_outstanding = c ? Number(c.remaining_due) || 0 : 0;
    }
    render();
  });
  root.querySelector('#dues-amt')?.addEventListener('input', (e) => {
    state.duesForm.amount_paid = e.target.value;
    const rem = Math.max(0, Math.round(((Number(state.duesForm.previous_outstanding) || 0) - (Number(e.target.value) || 0)) * 100) / 100);
    const remEl = root.querySelector('#dues-rem');
    if (remEl) remEl.textContent = money(rem);
  });
  root.querySelector('#dues-note')?.addEventListener('input', (e) => { state.duesForm.note = e.target.value; });
  root.querySelectorAll('[data-dues-mode]').forEach((b) => {
    b.addEventListener('click', () => { state.duesForm.payment_mode = b.dataset.duesMode; render(); });
  });
  root.querySelector('#dues-photo')?.addEventListener('change', async (e) => {
    const url = await uploadReceiptFile(e.target.files?.[0]);
    if (url) { state.duesForm.attachments.push(url); render(); }
  });
  root.querySelector('#dues-new-cred')?.addEventListener('click', () => {
    openModal({
      title: t('addNewCreditor'),
      html: `
        <div class="rw-field"><label>${getLang() === 'hi' ? 'सप्लायर / व्यक्ति का नाम' : 'Supplier / Party Name'}</label><input id="cr-name"></div>
        <div class="rw-field"><label>${t('customerPhone')}</label><input type="tel" id="cr-phone"></div>
        <div class="rw-field"><label>${t('prevOutstanding')} (₹)</label><input type="number" inputmode="decimal" id="cr-due" placeholder="0"></div>
        <button type="button" class="rw-btn out full" id="cr-save">${t('submit')}</button>
      `,
      onBind: (el) => {
        el.querySelector('#cr-save').addEventListener('click', async () => {
          const res = await api('/api/rw/creditors', {
            method: 'POST',
            body: {
              name: el.querySelector('#cr-name').value.trim(),
              phone: el.querySelector('#cr-phone').value.trim(),
              opening_due: Number(el.querySelector('#cr-due').value) || 0,
              creditor_type: state.duesForm.liability_type,
            },
          });
          if (res.ok && res.creditor) {
            state.creditors.unshift(res.creditor);
            state.duesForm.creditor_id = res.creditor.id;
            state.duesForm.creditor_name = res.creditor.name;
            state.duesForm.previous_outstanding = res.creditor.remaining_due;
            closeModal();
            toast('सप्लायर जुड़ गया');
            render();
          } else toast(res.error || 'Error');
        });
      },
    });
  });
  root.querySelector('#dues-submit')?.addEventListener('click', () => {
    submitEntry('dues_paid', state.duesForm.entry_date, state.duesForm, state.duesForm.attachments);
  });

  // Delete attachments
  root.querySelectorAll('[data-del-att]').forEach((b) => {
    b.addEventListener('click', () => {
      const [formKey, idx] = b.dataset.delAtt.split(':');
      const target = formKey === 'in' ? state.inForm : formKey === 'rec' ? state.recForm : formKey === 'exp' ? state.expForm : state.duesForm;
      target.attachments.splice(Number(idx), 1);
      render();
    });
  });
}

function render() {
  renderTopbar();
  renderBottomNav();
  const root = document.getElementById('rw-root');
  if (!state.user) {
    renderLogin(root);
    return;
  }

  if (state.mode === 'manager' && state.user.isManager) {
    root.className = 'rw-main mgr-wide';
    root.innerHTML = mgr.render();
    mgr.bind(root);
    return;
  }

  root.className = 'rw-main';
  root.innerHTML =
    state.view === 'money_in' ? renderMoneyIn() :
    state.view === 'money_out' ? renderMoneyOut() :
    state.view === 'entries' ? renderEntries(false) :
    state.view === 'pending' ? renderEntries(true) :
    state.view === 'help' ? renderHelp() :
    state.view === 'confirmed' ? renderConfirmed() :
    renderCarpenterHome();

  bindCarpenterEvents(root);
}

// Init
async function init() {
  document.documentElement.lang = getLang();
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('/works/sw.js', { scope: '/works/' }).catch(() => {});
  }
  if (window.__rwInstallPrompt) state.installPrompt = window.__rwInstallPrompt;
  window.addEventListener('rw-install-ready', () => {
    state.installPrompt = window.__rwInstallPrompt;
    renderTopbar();
  });
  window.addEventListener('rw-install-done', () => {
    state.installPrompt = null;
    render();
  });
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    state.installPrompt = e;
    window.__rwInstallPrompt = e;
    renderTopbar();
  });
  window.addEventListener('appinstalled', () => {
    state.installPrompt = null;
    window.__rwInstallPrompt = null;
    render();
  });
  window.addEventListener('online', () => {
    if (getDrafts().length > 0 && state.user) toast(getLang() === 'hi' ? 'इंटरनेट आ गया — ड्राफ़्ट भेज सकते हैं' : 'Back online — ready to sync drafts');
    render();
  });
  window.addEventListener('offline', () => render());

  const { data } = await sb.auth.getSession();
  if (data?.session) {
    state.session = data.session;
    state.token = data.session.access_token;
    await bootstrap();
  } else {
    render();
  }
}

init();
