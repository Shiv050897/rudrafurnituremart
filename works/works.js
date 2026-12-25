// RUDRA WORKS — Smart Workshop App (Rudra Furniture Mart)
// Clean Hindi-first mobile daily app: Home (Plan, Notes & Work Done), Money In, Money Out, History (Day & Month)
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { t, getLang, setLang, money, esc, fmtDate, fmtDateTime } from './i18n.js';
import { directSupabaseApi } from './sb-adapter.js?v=23';
import { createRwLiveChannel } from '../shared/rw-live.js?v=7';
import {
  createSessionKeeper,
  recordLoginAt,
  ensureLoginAt,
  getLoginAt,
  saveCachedUser,
  getCachedUser,
  clearSessionMeta,
  refreshSessionSafely,
  formatForceLogoutMessage,
} from '../shared/session-guard.js?v=1';
import { createScreenLock, clearScreenLockForUser } from '../shared/screen-lock.js?v=1';
import { openWhatsAppPayShare, copyQuickPayLink, shareQuickPayNative } from '../shared/pay-share.js?v=2';
import {
  assignOrderSerials,
  formatOrderTag,
  openBillGeneratorModal,
  renderOrdersView,
  bindOrdersView,
  renderProfitLossView,
  bindProfitLossView,
  renderMarketingView,
  bindMarketingView,
} from './orders-analytics.js?v=8';
import { renderMgmtAnalyticsView, bindMgmtAnalyticsView, ensureMgmtAnalyticsData } from './mgmt-analytics.js?v=4';

const SB_URL = 'https://txueuktoagvcidwdxjxe.supabase.co';
const SB_KEY = 'sb_publishable_cgK84vg1sY7R1TOxGfsYjw_02uy6ulI';
const RW_AUTH_KEY = 'rfm-auth-works';
const sb = createClient(SB_URL, SB_KEY, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: false,
    storageKey: RW_AUTH_KEY,
  },
});

const IS_STATIC_HOST = /(^|\.)rudrafurnituremart\.com$|\.pages\.dev$|\.github\.io$/i.test(window.location.hostname || '');
let useDirectSb = IS_STATIC_HOST;

const DRAFTS_KEY = 'rw_offline_drafts_v1';
const FORM_CACHE_KEY = 'rw_form_autosave_v1';

function makeKey(prefix) {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

let rwLiveChannel = null;
let rwSessionKeeper = null;
let rwScreenLock = null;
let lastTypingBroadcast = 0;
let liveRefreshTimer = null;
let liveRefreshInFlight = false;
let pendingRenderAfterEdit = false;
let livePollTimer = null;
const autoTimers = new Map();
const autoInFlight = new Map();

async function worksManualLogoutNow() {
  const oldUid = state.user?.id || '';
  try { rwScreenLock?.unlockAndClear?.(oldUid); } catch { /* ignore */ }
  if (oldUid) clearScreenLockForUser('works', oldUid);
  try { rwSessionKeeper?.destroy?.(); } catch { /* ignore */ }
  rwSessionKeeper = null;
  rwLiveChannel?.destroy?.();
  rwLiveChannel = null;
  try { await sb.auth.signOut({ scope: 'local' }); } catch { /* ignore */ }
  try { localStorage.removeItem(RW_AUTH_KEY); } catch { /* ignore */ }
  clearSessionMeta('works');
  state.session = null;
  state.token = null;
  state.user = null;
  state.wrongAppUrl = '';
  state.wrongAppLabel = '';
  state.loginError = '';
  state._initDone = false;
  render();
}

function ensureWorksScreenLock() {
  if (rwScreenLock) return rwScreenLock;
  rwScreenLock = createScreenLock({
    appKey: 'works',
    appTitle: 'RUDRA WORKS',
    iconUrl: 'icon-192.png?v=3',
    getUser: () => state.user,
    onForgotLogout: worksManualLogoutNow,
    onChange: () => {
      const btn = document.getElementById('rw-lock-btn');
      if (btn) btn.classList.toggle('is-lock-on', Boolean(rwScreenLock?.isEnabled?.()));
    },
    toast,
  });
  return rwScreenLock;
}

async function performWorksForceLogout(res) {
  const oldUid = state.user?.id || '';
  try { rwScreenLock?.unlockAndClear?.(oldUid); } catch { /* ignore */ }
  if (oldUid) clearScreenLockForUser('works', oldUid);
  try { rwSessionKeeper?.destroy?.(); } catch { /* ignore */ }
  rwSessionKeeper = null;
  try { rwLiveChannel?.destroy?.(); } catch { /* ignore */ }
  rwLiveChannel = null;
  try { await sb.auth.signOut({ scope: 'local' }); } catch { /* ignore */ }
  try { localStorage.removeItem(RW_AUTH_KEY); } catch { /* ignore */ }
  clearSessionMeta('works');
  state.session = null;
  state.token = null;
  state.user = null;
  state.wrongAppUrl = '';
  state.wrongAppLabel = '';
  state.loginError = formatForceLogoutMessage(res);
  state._initDone = false;
  toast(state.loginError);
  render();
}

function ensureWorksSessionKeeper() {
  if (rwSessionKeeper) return;
  rwSessionKeeper = createSessionKeeper(sb, {
    appKey: 'works',
    getContext: () => ({
      userId: state.user?.id || state.session?.user?.id || '',
      email: state.user?.email || state.session?.user?.email || '',
      role: state.user?.role || '',
      loginAt: getLoginAt('works'),
    }),
    onTokenRefreshed: (session) => {
      state.session = session;
      state.token = session.access_token;
    },
    onForceLogout: (res) => performWorksForceLogout(res),
  });
}

function isUserBusyEditing() {
  const ae = document.activeElement;
  if (ae && (ae.tagName === 'INPUT' || ae.tagName === 'TEXTAREA' || ae.tagName === 'SELECT')) return true;
  const modalRoot = document.getElementById('rw-modal-root');
  if (modalRoot && modalRoot.innerHTML.trim() !== '') return true;
  return false;
}

function scheduleLiveSync(delayMs = 450, { refreshAnalytics = false } = {}) {
  if (!state.user) return;
  if (refreshAnalytics && state.mgmtAn) state.mgmtAn._dirty = true;
  clearTimeout(liveRefreshTimer);
  liveRefreshTimer = setTimeout(async () => {
    if (!state.user || liveRefreshInFlight || !navigator.onLine) return;
    liveRefreshInFlight = true;
    try {
      const busy = isUserBusyEditing();
      if (busy) pendingRenderAfterEdit = true;
      await bootstrap({ skipRender: busy });
      if (state.view === 'history' && state.reportTab === 'analytics' && state.mgmtAn?._dirty) {
        state.mgmtAn._dirty = false;
        state.mgmtAn.cacheKey = '';
        if (!busy) {
          ensureMgmtAnalyticsData(getRwCtx(), { force: true }).catch(() => {});
        }
      }
    } finally {
      liveRefreshInFlight = false;
    }
  }, delayMs);
}

function broadcastLive(payload) {
  rwLiveChannel?.broadcast?.({
    ...payload,
    source: 'works',
    user_name: state.user?.name || 'कारीगर',
  });
}

function broadcastTyping(label) {
  const now = Date.now();
  if (now - lastTypingBroadcast < 3000) return;
  lastTypingBroadcast = now;
  broadcastLive({ type: 'rw:typing', label });
}

function setAutoBadge(elId, text, cls = '') {
  const el = document.getElementById(elId);
  if (!el) return;
  el.textContent = text;
  el.className = `rw-auto-status ${cls}`.trim();
  el.hidden = !text;
}

function saveFormCache() {
  try {
    localStorage.setItem(FORM_CACHE_KEY, JSON.stringify({
      planForm: state.planForm,
      workForm: state.workForm,
      inlineExp: { ...state.inlineExp, saving: false },
    }));
  } catch { /* ignore */ }
}

function restoreFormCache() {
  try {
    const raw = JSON.parse(localStorage.getItem(FORM_CACHE_KEY) || '{}');
    if (raw.planForm?.plan_text) state.planForm = { ...state.planForm, ...raw.planForm };
    if (raw.workForm?.work_done || raw.workForm?.worker_ids?.length) state.workForm = { ...state.workForm, ...raw.workForm };
    if (raw.inlineExp?.category_code && (raw.inlineExp?.amount || raw.inlineExp?.note)) {
      state.inlineExp = { ...state.inlineExp, ...raw.inlineExp, saving: false };
    }
  } catch { /* ignore */ }
}

function clearAutoTimer(key) {
  if (autoTimers.has(key)) {
    clearTimeout(autoTimers.get(key));
    autoTimers.delete(key);
  }
}

function statusPillHtml(status) {
  if (status === 'approved') return `<span class="rw-st-pill approved">✅ मंज़ूर</span>`;
  if (status === 'rejected') return `<span class="rw-st-pill rejected">❌ अस्वीकृत</span>`;
  return `<span class="rw-st-pill pending">⏳ मंज़ूरी बाकी</span>`;
}

function upsertLocalItem(list, item) {
  if (!item?.id) return;
  const idx = list.findIndex((x) => x.id === item.id || (item.client_key && x.client_key === item.client_key));
  if (idx >= 0) list[idx] = { ...list[idx], ...item };
  else list.unshift(item);
}

const state = {
  installPrompt: window.__rwInstallPrompt || null,
  session: null,
  token: null,
  user: null,
  wrongAppUrl: '',
  wrongAppLabel: '',
  view: 'home', // 'home' | 'orders' | 'money_in' | 'money_out' | 'history'
  reportTab: 'ledger', // 'ledger' | 'analytics' | 'pnl' | 'marketing'
  moneyInTab: 'received', // 'received' | 'recovery'
  historyMode: 'day', // 'day' | 'month'
  historyFilter: 'all', // 'all' | 'in' | 'out'
  histSections: { in: false, out: false, orders: false, days: false },
  histOrderFilter: 'all', // 'all' | 'due' | 'active'
  openOrderId: '',
  outSections: { workers: true, expenses: true, dues: false },
  homeSections: { plan: true, work: true },
  today: new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10),
  homeDate: new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10),
  historyDate: new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10),
  historyMonth: new Date(Date.now() + 330 * 60000).toISOString().slice(0, 7),
  categories: [],
  workers: [],
  customers: [],
  creditors: [],
  projects: [],
  products: [],
  orders: [],
  submissions: [],
  attendance_taken: [],
  notifications: [],
  capital: null,
  daily_plans: [],
  work_logs: [],
  payment_settings: {
    upi_id: '',
    upi_name: 'Rudra Furniture Mart',
    upi_qr_url: '/images/upi-qr-phonepe.png',
    upi_mc: '',
  },
  // Home forms (each tracks client_key + saved_id for zero-duplicate Auto-Save + Manual Save)
  planForm: { plan_text: '', client_key: makeKey('pln'), saved_id: '', auto_status: '' },
  workForm: { worker_ids: [], custom_worker: '', show_custom: false, work_done: '', client_key: makeKey('wrk'), saved_id: '', auto_status: '' },
  // Money In & Out forms
  inForm: null,
  recForm: null,
  attForm: null,
  duesForm: null,
  inlineExp: { category_code: '', amount: '', payment_mode: 'cash', note: '', attachments: [], saving: false, client_key: makeKey('exp'), saved_id: '', auto_status: '' },
};

function resetInlineExp(categoryCode = '') {
  clearAutoTimer('inlineExp');
  state.inlineExp = {
    category_code: categoryCode,
    amount: '',
    payment_mode: 'cash',
    note: '',
    attachments: [],
    saving: false,
    client_key: makeKey('exp'),
    saved_id: '',
    auto_status: '',
  };
  saveFormCache();
}

function extractEntryNote(s) {
  if (!s) return '';
  return String(
    s.notes ||
    s.payload?.expenses?.[0]?.description ||
    s.payload?.note ||
    s.payload?.sources?.[0]?.note ||
    ''
  ).trim();
}

function calcWage(rate, status, otPay = 0) {
  const r = Number(rate) || 0;
  const ot = Number(otPay) || 0;
  if (status === 'present') return Math.round(r + ot);
  if (status === 'half_day') return Math.round(r * 0.5 + ot);
  return Math.round(ot);
}

function shiftDate(iso, deltaDays) {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + deltaDays);
  return d.toISOString().slice(0, 10);
}

function shiftMonth(ym, deltaMonths) {
  const [y, m] = String(ym || state.today.slice(0, 7)).split('-').map(Number);
  const d = new Date(Date.UTC(y, (m || 1) - 1 + deltaMonths, 1));
  return d.toISOString().slice(0, 7);
}

function fmtMonthLabel(ym) {
  const [y, m] = String(ym || '').split('-').map(Number);
  if (!y || !m) return ym || '';
  const hiMonths = ['जनवरी', 'फ़रवरी', 'मार्च', 'अप्रैल', 'मई', 'जून', 'जुलाई', 'अगस्त', 'सितंबर', 'अक्टूबर', 'नवंबर', 'दिसंबर'];
  return `${hiMonths[m - 1] || m} ${y}`;
}

function modeLabel(mode) {
  const m = String(mode || 'cash').toLowerCase();
  if (m === 'upi') return '📲 UPI';
  if (m === 'bank') return '🏦 बैंक';
  if (m === 'mixed') return '💵/📲 मिक्स';
  return '💵 नक़द';
}

function attStatusLabel(st) {
  if (st === 'half_day') return 'आधा दिन';
  if (st === 'absent') return 'ग़ैरहाज़िर';
  if (st === 'leave') return 'छुट्टी';
  return 'हाज़िर';
}

function orderStatusLabel(st) {
  const s = String(st || '').toLowerCase();
  if (s === 'delivered' || s === 'completed') return '🏁 पूरा';
  if (s === 'out_for_delivery') return '🚚 डिलीवरी';
  if (s === 'ready_for_delivery' || s === 'ready') return '✅ तैयार';
  if (s === 'finishing') return '✨ पॉलिश';
  if (s === 'manufacturing' || s === 'in_progress') return '🔨 बन रहा';
  if (s === 'design_approved' || s === 'confirmed') return '👍 पक्का';
  return '🆕 नया';
}

function resetInForm() {
  clearAutoTimer('inForm');
  state.inForm = {
    entry_date: state.today,
    sources: [{ source: 'customer_payment', customer_name: '', customer_phone: '', amount: '', payment_mode: 'cash', note: '' }],
    attachments: [],
    voice_note: '',
    client_key: makeKey('in'),
    saved_id: '',
    auto_status: '',
  };
}

function resetRecForm() {
  clearAutoTimer('recForm');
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
    client_key: makeKey('rec'),
    saved_id: '',
    auto_status: '',
  };
}

function makeWorkerDraftRow(w) {
  return {
    worker_id: w.id,
    worker_name: w.name,
    daily_wage: Number(w.daily_wage) || 0,
    expanded: false,
    attendance_status: 'present',
    overtime_hours: '',
    overtime_pay: '',
    paid_today: '',
    payment_mode: 'cash',
    saving: false,
    client_key: makeKey(`w_${String(w.id).slice(0, 6)}`),
    saved_id: '',
    auto_status: '',
  };
}

function resetAttForm() {
  const dt = state.today;
  const rows = (state.workers || []).filter((w) => w.active !== false).map(makeWorkerDraftRow);
  state.attForm = { entry_date: dt, workers: rows };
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
      return makeWorkerDraftRow(w);
    });
}

function resetDuesForm() {
  clearAutoTimer('duesForm');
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
    client_key: makeKey('due'),
    saved_id: '',
    auto_status: '',
  };
}

function getDrafts() {
  try { return JSON.parse(localStorage.getItem(DRAFTS_KEY) || '[]'); } catch { return []; }
}

function saveDraft(sub_type, entry_date, payload, attachments = [], voice_note = '') {
  const drafts = getDrafts();
  drafts.push({ id: 'dr_' + Date.now(), client_key: makeKey('offline'), sub_type, entry_date, payload, attachments, voice_note, saved_at: new Date().toISOString() });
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
  toastTimer = setTimeout(() => { el.hidden = true; }, 3200);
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
  if (useDirectSb) {
    return directSupabaseApi(sb, url, opts);
  }
  const headers = { 'X-Rudra-App': 'works', ...(opts.headers || {}) };
  if (state.token) headers.Authorization = `Bearer ${state.token}`;
  const reqOpts = { ...opts, headers };
  if (opts.body && !(opts.body instanceof Blob) && !(opts.body instanceof ArrayBuffer) && typeof opts.body !== 'string') {
    headers['Content-Type'] = 'application/json';
    reqOpts.body = JSON.stringify(opts.body);
  }
  try {
    const r = await fetch(url, reqOpts);
    const ct = String(r.headers.get('content-type') || '').toLowerCase();
    // Static hosts (Cloudflare Pages, etc.) or proxy redirects return HTML/404/405 for /api/rw/*
    if (r.status === 404 || r.status === 405 || !ct.includes('application/json')) {
      useDirectSb = true;
      return directSupabaseApi(sb, url, opts);
    }
    const data = await r.json().catch(() => null);
    if (!data || typeof data !== 'object') {
      useDirectSb = true;
      return directSupabaseApi(sb, url, opts);
    }
    // On a stale JWT 401 (not an explicit Admin force-logout), refresh token and retry once.
    if (r.status === 401 && data.code !== 'FORCE_LOGOUT' && !opts._retriedAuth) {
      const fresh = await refreshSessionSafely(sb, { force: true });
      if (fresh?.access_token && fresh.access_token !== state.token) {
        state.session = fresh;
        state.token = fresh.access_token;
        return api(url, { ...opts, _retriedAuth: true });
      }
    }
    return { ...data, _status: r.status };
  } catch {
    return directSupabaseApi(sb, url, opts);
  }
}

async function uploadReceiptFile(file) {
  if (!file) return null;
  if (file.size > 10 * 1024 * 1024) {
    toast('फ़ोटो 10 MB से कम होनी चाहिए');
    return null;
  }
  if (useDirectSb) {
    toast('फ़ोटो जुड़ गई (ऑफ़लाइन/क्लाउड मोड) ✓');
    return null;
  }
  toast('रसीद अपलोड हो रही है…');
  try {
    const res = await fetch('/api/rw/receipt', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${state.token}`,
        'Content-Type': file.type || 'image/jpeg',
        'X-File-Name': file.name || 'receipt.jpg',
      },
      body: file,
    });
    const ct = String(res.headers.get('content-type') || '').toLowerCase();
    if (!ct.includes('application/json')) {
      toast('रसीद अपलोड अभी उपलब्ध नहीं है — एंट्री बिना फ़ोटो के सेव करें');
      return null;
    }
    const data = await res.json().catch(() => ({ ok: false }));
    if (!data.ok) {
      toast(data.error || 'अपलोड नहीं हुआ');
      return null;
    }
    toast('रसीद जुड़ गई ✓');
    return data.url;
  } catch {
    toast('अपलोड नहीं हुआ — एंट्री सेव कर सकते हैं');
    return null;
  }
}

function startVoiceInput(onText) {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) {
    toast('इस फ़ोन ब्राउज़र में माइक उपलब्ध नहीं है — टाइप करें');
    return;
  }
  const rec = new SR();
  rec.lang = getLang() === 'hi' ? 'hi-IN' : 'en-IN';
  rec.interimResults = false;
  toast('🎙️ बोलिए… सुन रहे हैं');
  rec.onresult = (e) => {
    const text = e.results?.[0]?.[0]?.transcript || '';
    if (text) {
      onText(text);
      toast('🎙️ लिखा गया ✓');
    }
  };
  rec.onerror = () => toast('आवाज़ स्पष्ट नहीं मिली, फिर कोशिश करें');
  rec.start();
}

function ensureLiveChannel() {
  if (rwLiveChannel || !state.user) return;
  rwLiveChannel = createRwLiveChannel(sb, {
    source: 'works',
    onStatus: (_status, isSub) => {
      if (isSub && state.user) {
        scheduleLiveSync(300, { refreshAnalytics: true });
      }
    },
    onEvent: (ev) => {
      const tEv = ev?.type || '';
      if (tEv === 'rw:typing') return;
      if (tEv === 'rw:decision') {
        if (ev.status === 'approved') {
          toast(`✅ मैनेजर ने मंज़ूर किया: ${ev.summary_title || 'एंट्री'}`);
        } else if (ev.status === 'rejected') {
          toast(`❌ एंट्री अस्वीकार हुई${ev.reason ? ': ' + ev.reason : ''}`);
        }
        scheduleLiveSync(250, { refreshAnalytics: true });
        return;
      }
      if (tEv === 'rw:force_logout' || tEv === 'db_force_logout') {
        rwSessionKeeper?.verifyNow?.();
        return;
      }
      if (
        tEv === 'rw:data' ||
        tEv === 'rw:submission' ||
        tEv === 'rw:autosave' ||
        tEv === 'rw:submission_delete' ||
        tEv === 'rw:plan' ||
        tEv === 'rw:plan_delete' ||
        tEv === 'rw:work' ||
        tEv === 'rw:work_delete' ||
        tEv === 'rw:capital' ||
        tEv === 'rw:gst' ||
        tEv === 'refresh' ||
        tEv.startsWith('db_')
      ) {
        const analyticsRelevant =
          tEv === 'rw:data' ||
          tEv === 'rw:capital' ||
          tEv === 'rw:gst' ||
          tEv === 'refresh' ||
          tEv === 'db_orders' ||
          tEv === 'db_order_items' ||
          tEv === 'db_payments' ||
          tEv === 'db_attendance' ||
          tEv === 'db_worker_payments' ||
          tEv === 'db_workers' ||
          tEv === 'db_work_log' ||
          tEv === 'db_cashbook' ||
          tEv === 'db_dues' ||
          tEv === 'db_bills' ||
          tEv === 'db_approvals' ||
          tEv === 'db_capital' ||
          tEv === 'db_gst';
        scheduleLiveSync(450, { refreshAnalytics: analyticsRelevant });
      }
    },
  });
}

async function bootstrap({ skipRender = false } = {}) {
  const res = await api('/api/rw/bootstrap');
  if (!res.ok) {
    if (res.code === 'FORCE_LOGOUT') {
      await performWorksForceLogout(res);
      return false;
    }
    if (res._status === 403 && res.wrong_app) {
      try { rwSessionKeeper?.destroy?.(); } catch { /* ignore */ }
      rwSessionKeeper = null;
      try { await sb.auth.signOut({ scope: 'local' }); } catch { /* ignore */ }
      try { localStorage.removeItem(RW_AUTH_KEY); } catch { /* ignore */ }
      clearSessionMeta('works');
      state.session = null;
      state.token = null;
      state.user = null;
      state.wrongAppUrl = res.wrong_app === 'management' ? '/app/' : '';
      state.wrongAppLabel = res.wrong_app === 'management' ? '👔 Rudra Management ऐप खोलें (/app/)' : '';
      state.loginError = res.error || 'RUDRA WORKS लोड नहीं हुआ';
      toast(state.loginError);
      render();
      return false;
    }
    // Never auto-logout on transient 401/network/timeout errors — stay signed in until explicit logout or Admin force-logout!
    if (state.user) {
      if (!skipRender) toast(navigator.onLine ? 'नेटवर्क धीमा है — फिर कोशिश हो रही है' : '📵 ऑफ़लाइन मोड — लॉग इन चालू है');
      return false;
    }
    const cached = getCachedUser('works');
    if (cached && state.session) {
      state.user = cached;
      ensureLoginAt('works');
      ensureWorksSessionKeeper();
      ensureWorksScreenLock().checkOnBoot();
      ensureLiveChannel();
      toast('📵 डेटा सिंक नहीं हुआ — ऑफ़लाइन मोड चालू है');
      if (!skipRender) render();
      return true;
    }
    if (res._status === 403) {
      state.loginError = res.error || 'इस खाते को अनुमति नहीं है';
    } else {
      state.loginError = res.error || 'डेटा लोड नहीं हुआ — इंटरनेट जाँचें';
    }
    if (!skipRender) render();
    return false;
  }
  state.loginError = '';
  state.wrongAppUrl = '';
  state.wrongAppLabel = '';
  state.user = res.user;
  ensureLoginAt('works');
  saveCachedUser('works', res.user);
  ensureWorksSessionKeeper();
  ensureWorksScreenLock().checkOnBoot();
  rwSessionKeeper?.verifyNow?.();
  const newToday = res.today || state.today;
  if (!state._initDone) {
    state.today = newToday;
    state.homeDate = newToday;
    state.historyDate = newToday;
    state.historyMonth = newToday.slice(0, 7);
    state._initDone = true;
    restoreFormCache();
    if (location.hash === '#orders') state.view = 'orders';
    if (location.hash === '#money-in') state.view = 'money_in';
    if (location.hash === '#money-out') state.view = 'money_out';
    if (location.hash === '#history') state.view = 'history';
    if (location.hash === '#analytics') { state.view = 'history'; state.reportTab = 'analytics'; }
    if (location.hash === '#pnl') { state.view = 'history'; state.reportTab = 'pnl'; }
    if (location.hash === '#marketing') { state.view = 'history'; state.reportTab = 'marketing'; }
  } else {
    state.today = newToday;
  }
  state.categories = res.categories || [];
  state.workers = res.workers || [];
  state.customers = res.customers || [];
  state.creditors = res.creditors || [];
  state.projects = res.projects || [];
  state.products = res.products || [];
  state.orders = res.orders || [];
  state.enquiries = res.enquiries || [];
  assignOrderSerials(state.orders);
  state.submissions = res.submissions || [];
  state.attendance_taken = res.attendance_taken || [];
  state.notifications = res.notifications || [];
  state.daily_plans = res.daily_plans || [];
  state.work_logs = res.work_logs || [];
  if (res.capital !== undefined) state.capital = res.capital;
  if (res.gst_store !== undefined) state.gst_store = res.gst_store;
  if (res.payment_settings) {
    state.payment_settings = { ...state.payment_settings, ...res.payment_settings };
  }

  if (!state.inForm) resetInForm();
  if (!state.recForm) resetRecForm();
  syncAttFormWorkers();
  if (!state.duesForm) resetDuesForm();
  ensureLiveChannel();
  if (!skipRender) render();
  return true;
}

async function submitEntry(subType, entryDate, payload, attachments = [], voiceNote = '', opts = {}) {
  const {
    confirmDup = false,
    allowAdditional = false,
    onSuccess = null,
    clientKey = '',
    existingId = '',
    autosave = false,
    silent = false,
  } = opts;
  if (!navigator.onLine) {
    if (!autosave) saveDraft(subType, entryDate, payload, attachments, voiceNote);
    return false;
  }

  const res = await api('/api/rw/submissions', {
    method: 'POST',
    body: {
      sub_type: subType,
      entry_date: entryDate,
      payload,
      attachments,
      voice_note: voiceNote,
      confirm_duplicate: confirmDup || Boolean(existingId) || autosave,
      allow_additional: allowAdditional || Boolean(existingId) || autosave,
      client_key: clientKey || undefined,
      existing_id: existingId || undefined,
      autosave,
    },
  });

  if (!res.ok && res.code === 'POSSIBLE_DUPLICATE' && !autosave) {
    openModal({
      title: '⚠️ मिलती-जुलती एंट्री मिली',
      html: `
        <p>${esc(res.error)}</p>
        <div class="rw-btn-row">
          <button type="button" class="rw-btn soft" id="dup-no">रुकें</button>
          <button type="button" class="rw-btn primary" id="dup-yes">हाँ, फिर भी सेव करें</button>
        </div>
      `,
      onBind: (el) => {
        el.querySelector('#dup-no').addEventListener('click', closeModal);
        el.querySelector('#dup-yes').addEventListener('click', () => {
          closeModal();
          submitEntry(subType, entryDate, payload, attachments, voiceNote, { ...opts, confirmDup: true });
        });
      },
    });
    return false;
  }

  if (!res.ok) {
    if (!silent) toast(res.error || 'सेव नहीं हो पाया');
    return false;
  }

  if (res.submission) {
    upsertLocalItem(state.submissions, res.submission);
    broadcastLive({
      type: autosave ? 'rw:autosave' : 'rw:submission',
      id: res.submission.id,
      sub_type: res.submission.sub_type,
      summary_title: res.submission.summary_title,
      total_amount: res.submission.total_amount,
    });
  }

  if (typeof onSuccess === 'function') {
    onSuccess(res.submission);
  } else if (!silent) {
    toast(`✅ सेव हो गया (${res.submission?.rw_code || 'OK'})`);
  }
  if (!autosave) await bootstrap();
  return res.submission || true;
}

// ---------- Debounced Auto-Save Runners (Zero-Duplicate Upsert, Focus-Safe) ----------
function scheduleAutoSavePlan() {
  saveFormCache();
  clearAutoTimer('plan');
  const txt = state.planForm.plan_text.trim();
  if (txt.length < 2) {
    state.planForm.auto_status = '';
    setAutoBadge('plan-autosave-status', '');
    return;
  }
  broadcastTyping('आज का प्लान');
  state.planForm.auto_status = '⏳ ऑटो-सेव हो रहा है…';
  setAutoBadge('plan-autosave-status', state.planForm.auto_status, 'saving');
  autoTimers.set('plan', setTimeout(async () => {
    if (!navigator.onLine || autoInFlight.get('plan')) return;
    const curTxt = state.planForm.plan_text.trim();
    if (curTxt.length < 2) return;
    autoInFlight.set('plan', true);
    try {
      const res = await api('/api/rw/daily-plans', {
        method: 'POST',
        body: {
          entry_date: state.homeDate,
          plan_text: curTxt,
          note_text: '',
          client_key: state.planForm.client_key,
          existing_id: state.planForm.saved_id || undefined,
          autosave: true,
        },
      });
      const saved = res.item || res.plan;
      if (res.ok && saved?.id) {
        state.planForm.saved_id = saved.id;
        upsertLocalItem(state.daily_plans, saved);
        state.planForm.auto_status = '✅ ऑटो-सेव हो गया · लाइव';
        setAutoBadge('plan-autosave-status', state.planForm.auto_status, 'saved');
        saveFormCache();
        broadcastLive({ type: 'rw:plan', id: saved.id });
      }
    } finally {
      autoInFlight.set('plan', false);
    }
  }, 1500));
}

function scheduleAutoSaveWork() {
  saveFormCache();
  clearAutoTimer('work');
  const selectedWorkers = state.workers.filter((w) => state.workForm.worker_ids.includes(w.id));
  const names = selectedWorkers.map((w) => w.name);
  if (state.workForm.custom_worker.trim()) names.push(state.workForm.custom_worker.trim());
  const workDone = state.workForm.work_done.trim();
  if (!names.length || workDone.length < 2) {
    state.workForm.auto_status = '';
    setAutoBadge('work-autosave-status', '');
    return;
  }
  broadcastTyping('आज का काम');
  state.workForm.auto_status = '⏳ ऑटो-सेव हो रहा है…';
  setAutoBadge('work-autosave-status', state.workForm.auto_status, 'saving');
  autoTimers.set('work', setTimeout(async () => {
    if (!navigator.onLine || autoInFlight.get('work')) return;
    const selW = state.workers.filter((w) => state.workForm.worker_ids.includes(w.id));
    const nm = selW.map((w) => w.name);
    if (state.workForm.custom_worker.trim()) nm.push(state.workForm.custom_worker.trim());
    const wd = state.workForm.work_done.trim();
    if (!nm.length || wd.length < 2) return;
    autoInFlight.set('work', true);
    try {
      const res = await api('/api/rw/work-logs', {
        method: 'POST',
        body: {
          entry_date: state.homeDate,
          worker_ids: selW.map((w) => w.id),
          worker_names: nm,
          work_done: wd,
          project_label: '',
          client_key: state.workForm.client_key,
          existing_id: state.workForm.saved_id || undefined,
          autosave: true,
        },
      });
      if (res.ok && res.item?.id) {
        state.workForm.saved_id = res.item.id;
        upsertLocalItem(state.work_logs, res.item);
        state.workForm.auto_status = '✅ ऑटो-सेव हो गया · लाइव';
        setAutoBadge('work-autosave-status', state.workForm.auto_status, 'saved');
        saveFormCache();
        broadcastLive({ type: 'rw:work', id: res.item.id });
      }
    } finally {
      autoInFlight.set('work', false);
    }
  }, 1600));
}

function scheduleAutoSaveInlineExp() {
  saveFormCache();
  clearAutoTimer('inlineExp');
  const ie = state.inlineExp;
  const amt = Number(ie.amount);
  if (!ie.category_code || !(amt > 0)) {
    ie.auto_status = '';
    setAutoBadge('iexp-autosave-status', '');
    return;
  }
  const cat = state.categories.find((c) => c.code === ie.category_code);
  broadcastTyping(cat?.hi || 'खर्च');
  ie.auto_status = '⏳ ऑटो-सेव हो रहा है…';
  setAutoBadge('iexp-autosave-status', ie.auto_status, 'saving');
  autoTimers.set('inlineExp', setTimeout(async () => {
    const cur = state.inlineExp;
    const curAmt = Number(cur.amount);
    if (!navigator.onLine || cur.saving || !cur.category_code || !(curAmt > 0) || autoInFlight.get('inlineExp')) return;
    autoInFlight.set('inlineExp', true);
    try {
      const sub = await submitEntry(
        'daily_expenses',
        state.attForm?.entry_date || state.today,
        {
          expenses: [{
            category_code: cur.category_code,
            amount: curAmt,
            payment_mode: cur.payment_mode || 'cash',
            description: cur.note.trim(),
          }],
          note: cur.note.trim(),
        },
        cur.attachments,
        '',
        {
          clientKey: cur.client_key,
          existingId: cur.saved_id,
          autosave: true,
          silent: true,
        }
      );
      if (sub && sub.id) {
        cur.saved_id = sub.id;
        cur.auto_status = '⚡ ऑटो-सेव हो गया · मैनेजर को लाइव दिख रहा है';
        setAutoBadge('iexp-autosave-status', cur.auto_status, 'saved');
        saveFormCache();
      }
    } finally {
      autoInFlight.set('inlineExp', false);
    }
  }, 1600));
}

function scheduleAutoSaveWorker(idx) {
  const key = `worker_${idx}`;
  clearAutoTimer(key);
  const w = state.attForm?.workers?.[idx];
  if (!w || !w.expanded) return;
  broadcastTyping(`${w.worker_name} मज़दूरी`);
  w.auto_status = '⏳ ऑटो-सेव हो रहा है…';
  setAutoBadge(`w-autosave-${idx}`, w.auto_status, 'saving');
  autoTimers.set(key, setTimeout(async () => {
    const cur = state.attForm?.workers?.[idx];
    if (!navigator.onLine || !cur || cur.saving || autoInFlight.get(key)) return;
    autoInFlight.set(key, true);
    try {
      const dt = state.attForm.entry_date || state.today;
      const sub = await submitEntry(
        'attendance_wages',
        dt,
        {
          workers: [{
            worker_id: cur.worker_id,
            worker_name: cur.worker_name,
            attendance_status: cur.attendance_status,
            overtime_hours: Number(cur.overtime_hours) || 0,
            overtime_pay: Number(cur.overtime_pay) || 0,
            paid_today: Number(cur.paid_today) || 0,
            payment_mode: cur.payment_mode || 'cash',
          }],
        },
        [],
        '',
        {
          clientKey: cur.client_key,
          existingId: cur.saved_id,
          allowAdditional: true,
          confirmDup: true,
          autosave: true,
          silent: true,
        }
      );
      if (sub && sub.id) {
        cur.saved_id = sub.id;
        cur.auto_status = '⚡ ऑटो-सेव ✓ (लाइव)';
        setAutoBadge(`w-autosave-${idx}`, cur.auto_status, 'saved');
      }
    } finally {
      autoInFlight.set(key, false);
    }
  }, 1700));
}

function scheduleAutoSaveMoneyIn() {
  clearAutoTimer('inForm');
  const f = state.inForm;
  if (!f) return;
  const total = f.sources.reduce((s, it) => s + (Number(it.amount) || 0), 0);
  if (!(total > 0)) {
    f.auto_status = '';
    setAutoBadge('in-autosave-status', '');
    return;
  }
  broadcastTyping('पैसा आया');
  f.auto_status = '⏳ ऑटो-सेव हो रहा है…';
  setAutoBadge('in-autosave-status', f.auto_status, 'saving');
  autoTimers.set('inForm', setTimeout(async () => {
    const cur = state.inForm;
    if (!navigator.onLine || !cur || autoInFlight.get('inForm')) return;
    const tot = cur.sources.reduce((s, it) => s + (Number(it.amount) || 0), 0);
    if (!(tot > 0)) return;
    autoInFlight.set('inForm', true);
    try {
      const sub = await submitEntry(
        'money_received',
        cur.entry_date,
        { sources: cur.sources },
        cur.attachments,
        cur.voice_note,
        { clientKey: cur.client_key, existingId: cur.saved_id, autosave: true, silent: true }
      );
      if (sub && sub.id) {
        cur.saved_id = sub.id;
        cur.auto_status = '⚡ ऑटो-सेव हो गया · मैनेजर को लाइव दिख रहा है';
        setAutoBadge('in-autosave-status', cur.auto_status, 'saved');
      }
    } finally {
      autoInFlight.set('inForm', false);
    }
  }, 1800));
}

function scheduleAutoSaveRecovery() {
  clearAutoTimer('recForm');
  const r = state.recForm;
  if (!r || !r.customer_name || !(Number(r.received_today) > 0)) {
    if (r) r.auto_status = '';
    setAutoBadge('rec-autosave-status', '');
    return;
  }
  broadcastTyping('बकाया वसूली');
  r.auto_status = '⏳ ऑटो-सेव हो रहा है…';
  setAutoBadge('rec-autosave-status', r.auto_status, 'saving');
  autoTimers.set('recForm', setTimeout(async () => {
    const cur = state.recForm;
    if (!navigator.onLine || !cur || !cur.customer_name || !(Number(cur.received_today) > 0) || autoInFlight.get('recForm')) return;
    autoInFlight.set('recForm', true);
    try {
      const sub = await submitEntry(
        'customer_recovery',
        cur.entry_date,
        cur,
        cur.attachments,
        cur.voice_note,
        { clientKey: cur.client_key, existingId: cur.saved_id, autosave: true, silent: true }
      );
      if (sub && sub.id) {
        cur.saved_id = sub.id;
        cur.auto_status = '⚡ ऑटो-सेव हो गया · लाइव';
        setAutoBadge('rec-autosave-status', cur.auto_status, 'saved');
      }
    } finally {
      autoInFlight.set('recForm', false);
    }
  }, 1800));
}

function scheduleAutoSaveDues() {
  clearAutoTimer('duesForm');
  const df = state.duesForm;
  if (!df || !df.creditor_name || !(Number(df.amount_paid) > 0)) {
    if (df) df.auto_status = '';
    setAutoBadge('dues-autosave-status', '');
    return;
  }
  broadcastTyping('बकाया भुगतान');
  df.auto_status = '⏳ ऑटो-सेव हो रहा है…';
  setAutoBadge('dues-autosave-status', df.auto_status, 'saving');
  autoTimers.set('duesForm', setTimeout(async () => {
    const cur = state.duesForm;
    if (!navigator.onLine || !cur || !cur.creditor_name || !(Number(cur.amount_paid) > 0) || autoInFlight.get('duesForm')) return;
    autoInFlight.set('duesForm', true);
    try {
      const sub = await submitEntry(
        'dues_paid',
        cur.entry_date,
        cur,
        cur.attachments,
        '',
        { clientKey: cur.client_key, existingId: cur.saved_id, autosave: true, silent: true }
      );
      if (sub && sub.id) {
        cur.saved_id = sub.id;
        cur.auto_status = '⚡ ऑटो-सेव हो गया · लाइव';
        setAutoBadge('dues-autosave-status', cur.auto_status, 'saved');
      }
    } finally {
      autoInFlight.set('duesForm', false);
    }
  }, 1800));
}

async function deleteSubmission(id, label = '') {
  openModal({
    title: '🗑️ एंट्री हटाएँ?',
    html: `
      <p style="margin-top:0">${label ? `<b>${esc(label)}</b><br>` : ''}क्या आप यह एंट्री हटाना चाहते हैं?</p>
      <div class="rw-btn-row">
        <button type="button" class="rw-btn soft" id="del-no" style="flex:1">रुकें</button>
        <button type="button" class="rw-btn out" id="del-yes" style="flex:1;background:var(--danger)">🗑️ हाँ, हटाएँ</button>
      </div>
    `,
    onBind: (el) => {
      el.querySelector('#del-no').addEventListener('click', closeModal);
      el.querySelector('#del-yes').addEventListener('click', async () => {
        closeModal();
        const res = await api(`/api/rw/submissions/${encodeURIComponent(id)}`, { method: 'DELETE' });
        if (!res.ok) {
          toast(res.error || 'हटाया नहीं जा सका');
          return;
        }
        broadcastLive({ type: 'rw:submission_delete', id });
        toast('🗑️ एंट्री हटा दी गई');
        await bootstrap();
      });
    },
  });
}

let isSyncingDrafts = false;
async function syncAllDrafts() {
  if (isSyncingDrafts) return;
  if (!navigator.onLine) {
    toast('📵 इंटरनेट चालू होने पर ही डेटा सिंक होगा');
    return;
  }
  const drafts = getDrafts();
  if (!drafts.length) {
    toast('✅ सिंक करने के लिए कोई ऑफलाइन डेटा नहीं है');
    return;
  }

  // Persist stable keys before sending, including drafts saved by older app versions.
  const prepared = drafts.map((d) => ({ ...d, client_key: d.client_key || makeKey('offline') }));
  localStorage.setItem(DRAFTS_KEY, JSON.stringify(prepared));
  isSyncingDrafts = true;
  const btn = document.getElementById('rw-sync-drafts');
  if (btn) { btn.disabled = true; btn.textContent = '⏳ सिंक हो रहा है…'; }

  const remaining = [];
  let sent = 0;
  let failed = 0;
  try {
    for (let i = 0; i < prepared.length; i++) {
      const d = prepared[i];
      if (!navigator.onLine) {
        remaining.push(...prepared.slice(i));
        break;
      }
      try {
        const res = await api('/api/rw/submissions', {
          method: 'POST',
          body: {
            sub_type: d.sub_type,
            entry_date: d.entry_date,
            payload: d.payload,
            attachments: d.attachments || [],
            voice_note: d.voice_note || '',
            client_key: d.client_key,
            confirm_duplicate: true,
            allow_additional: true,
          },
        });
        if (res?.ok) sent++;
        else { failed++; remaining.push(d); }
      } catch {
        failed++;
        remaining.push(d);
      }
    }
    localStorage.setItem(DRAFTS_KEY, JSON.stringify(remaining));
    await bootstrap();
    toast(sent
      ? `✅ ${sent} एंट्री सिंक हुईं · ${remaining.length} बाकी`
      : '⚠️ डेटा सिंक नहीं हुआ। ड्राफ़्ट सुरक्षित रखे गए हैं।');
  } finally {
    isSyncingDrafts = false;
    render();
  }
}

// ---------- Totals Calculator (Day-wise & Month-wise) ----------
function computeTotals(subs) {
  let totalIn = 0;
  let totalOut = 0;
  for (const s of subs) {
    if (s.status === 'rejected') continue;
    const amt = Number(s.total_amount) || 0;
    if (s.entry_group === 'money_in') totalIn += amt;
    else if (s.entry_group === 'money_out') totalOut += amt;
  }
  totalIn = Math.round(totalIn * 100) / 100;
  totalOut = Math.round(totalOut * 100) / 100;
  return {
    totalIn,
    totalOut,
    net: Math.round((totalIn - totalOut) * 100) / 100,
  };
}

function getWorkerEntriesOnDate(workerId, workerName, dt) {
  const list = [];
  const keyId = String(workerId || '').toLowerCase();
  const keyName = String(workerName || '').toLowerCase();
  for (const s of state.submissions) {
    if (s.sub_type !== 'attendance_wages' || s.entry_date !== dt || s.status === 'rejected') continue;
    for (const w of s.current_payload?.workers || []) {
      const match =
        (keyId && String(w.worker_id || '').toLowerCase() === keyId) ||
        (keyName && String(w.worker_name || '').toLowerCase() === keyName);
      if (match) {
        list.push({
          sub_id: s.id,
          rw_code: s.rw_code,
          status: s.status,
          created_at: s.created_at,
          attendance_status: w.attendance_status,
          paid_today: Number(w.paid_today) || 0,
          wage_earned: Number(w.wage_earned) || 0,
          payment_mode: w.payment_mode || 'cash',
        });
      }
    }
  }
  return list;
}

// ---------- Quick Payment QR Modal ----------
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
      render();
    });
    return;
  }
  const isIos = /iphone|ipad|ipod/i.test(navigator.userAgent);
  const inIframe = window.self !== window.top;
  openModal({
    title: '📲 RUDRA WORKS ऐप डाउनलोड करें',
    html: `
      ${inIframe ? `
        <p style="font-weight:700;color:var(--out-dark)">ऐप डाउनलोड करने के लिए पहले नीचे बटन दबाकर इसे सीधे Chrome में खोलें:</p>
        <a href="${esc(window.location.origin + '/works/download')}" target="_blank" rel="noopener" class="rw-btn in full" style="margin-bottom:14px">↗ Chrome में खोलें और इंस्टॉल करें</a>
      ` : ''}
      ${isIos ? `
        <p><b>iPhone (Safari):</b> नीचे शेयर बटन ⬆️ दबाएँ → <b>“Add to Home Screen”</b> चुनें।</p>
      ` : `
        <ol style="padding-left:20px;margin:0;display:grid;gap:8px">
          <li>इस पेज को <b>Google Chrome</b> में खोलें</li>
          <li>ऊपर दाएँ कोने में <b>⋮</b> (या ⊕) दबाएँ</li>
          <li><b>“Install app / ऐप इंस्टॉल करें”</b> चुनें ✓</li>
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
  let curAmt = Number(amount) > 0 ? String(Math.round(Number(amount) * 100) / 100) : '';
  let curNote = String(note || customerName || '').trim();
  let tab = curAmt && ps.upi_id ? 'amount' : 'shop';
  const shopQrSrc = ps.upi_qr_url || (ps.upi_id ? buildQrImageUrl(buildUpiUri(0, 'Rudra Furniture Mart')) : '/images/upi-qr-phonepe.png');

  openModal({
    title: '📱 तुरंत पेमेंट QR कोड',
    html: `
      <div class="rw-seg" style="margin-bottom:12px">
        <button type="button" class="${tab === 'shop' ? 'active' : ''}" data-qr-tab="shop">🏪 दुकान का QR</button>
        <button type="button" class="${tab === 'amount' ? 'active' : ''}" data-qr-tab="amount">💰 रक़म वाला QR</button>
      </div>

      <div id="qr-amt-controls" ${tab === 'amount' ? '' : 'hidden'}>
        <div class="rw-field" style="margin-bottom:10px">
          <label>रक़म (₹)</label>
          <input type="number" inputmode="decimal" class="big-amt" id="qr-amt-inp" value="${esc(curAmt)}" placeholder="₹ लिखें">
        </div>
      </div>

      <div class="rw-qr-stage">
        <div class="rw-qr-badge" id="qr-amt-badge" ${Number(curAmt) > 0 ? '' : 'hidden'}></div>
        <div class="rw-qr-box">
          <img id="qr-img" src="${esc(shopQrSrc)}" alt="रुद्र फ़र्नीचर मार्ट पेमेंट QR" width="240" height="240">
        </div>
        <div class="rw-qr-merchant">${esc(ps.upi_name || 'Rudra Furniture Mart')}</div>
        ${ps.upi_id ? `<div class="rw-qr-upi-pill"><span>${esc(ps.upi_id)}</span></div>` : ''}
        <p class="rw-hint" id="qr-scan-hint" style="margin:6px 0 0;text-align:center"></p>
      </div>

      <div class="rw-btn-row" style="margin-top:12px">
        <button type="button" class="rw-btn soft sm" id="qr-wa-share" style="flex:1;background:#ECFDF3;border-color:#A7DFBE;color:#14532D">💬 WhatsApp लिंक</button>
        <button type="button" class="rw-btn soft sm" id="qr-copy-paylink" style="flex:1">🔗 लिंक कॉपी</button>
        <button type="button" class="rw-btn soft sm" id="qr-native-share" style="flex:1">📤 शेयर</button>
      </div>
      ${ps.upi_id ? `
        <div class="rw-btn-row" style="margin-top:8px">
          <button type="button" class="rw-btn soft sm" id="qr-copy-upi" style="flex:1">📋 UPI ID कॉपी करें</button>
        </div>
      ` : ''}

      <div class="rw-btn-row" style="margin-top:10px">
        <button type="button" class="rw-btn in full" id="qr-paid-done">
          ✅ ${onDone ? 'पेमेंट मिल गया (UPI चुनें)' : 'पेमेंट मिल गया — पैसा आया में लिखें'}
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
          badge.textContent = `पेमेंट रक़म: ${money(a)}${customerName ? ' · ' + customerName : ''}`;
        } else {
          badge.hidden = true;
        }

        if (tab === 'amount' && hasAmt && ps.upi_id) {
          const uri = buildUpiUri(a, curNote || 'Rudra Furniture Mart');
          img.onerror = () => { img.src = shopQrSrc; };
          img.src = buildQrImageUrl(uri, 320);
          hint.textContent = 'PhonePe, GPay या Paytm से स्कैन करें — रक़म अपने आप भर जाएगी।';
        } else {
          img.onerror = () => {
            if (ps.upi_id) img.src = buildQrImageUrl(buildUpiUri(0, 'Rudra Furniture Mart'), 320);
          };
          img.src = shopQrSrc;
          hint.textContent = 'ग्राहक को दिखाएँ — PhonePe, GPay या Paytm से स्कैन करें।';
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

      el.querySelector('#qr-copy-upi')?.addEventListener('click', async () => {
        try {
          await navigator.clipboard.writeText(ps.upi_id);
          toast('UPI ID कॉपी हो गई ✓');
        } catch {
          toast(ps.upi_id);
        }
      });

      el.querySelector('#qr-copy-paylink')?.addEventListener('click', async () => {
        const r = await copyQuickPayLink({ note: curNote });
        toast(r.ok ? 'भुगतान लिंक कॉपी हो गया ✓' : r.url);
      });

      el.querySelector('#qr-native-share')?.addEventListener('click', async () => {
        const r = await shareQuickPayNative({
          customerName,
          amount: curAmt,
          note: curNote,
          upiId: ps.upi_id || '',
          merchantName: ps.upi_name || 'Rudra Furniture Mart',
        });
        if (!r.shared && !r.aborted) toast('भुगतान लिंक कॉपी हो गया ✓');
      });

      el.querySelector('#qr-wa-share')?.addEventListener('click', () => {
        openWhatsAppPayShare({
          phone,
          customerName,
          amount: curAmt,
          note: curNote,
          upiId: ps.upi_id || '',
          merchantName: ps.upi_name || 'Rudra Furniture Mart',
        });
      });

      el.querySelector('#qr-paid-done')?.addEventListener('click', () => {
        const finalAmt = Number(curAmt) > 0 ? String(Math.round(Number(curAmt) * 100) / 100) : '';
        closeModal();
        if (typeof onDone === 'function') {
          onDone(finalAmt);
          return;
        }
        state.view = 'money_in';
        state.moneyInTab = 'received';
        if (!state.inForm || !state.inForm.sources?.length) resetInForm();
        const first = state.inForm.sources[0];
        first.payment_mode = 'upi';
        if (finalAmt) first.amount = finalAmt;
        if (customerName && !first.customer_name) first.customer_name = customerName;
        render();
        toast('UPI मोड चुन लिया गया — अब सेव करें ✓');
      });

      refreshQr();
    },
  });
}

// (Daily expenses now open inline inside the Money Out page — no pop-up modal!)

// ---------- Topbar & Bottom Nav ----------
function renderTopbar() {
  const bar = document.getElementById('rw-topbar');
  const loggedIn = Boolean(state.user);
  bar.innerHTML = `
    <div class="rw-brand-pair">
      <a class="rw-brand" href="#home" id="rw-brand-home">
        <img class="rw-brand-img" src="icon-192.png?v=3" alt="RW">
        <div class="rw-brand-text">
          <strong>RUDRA WORKS</strong>
          <span>Rudra Chief ऐप</span>
        </div>
      </a>
      <a class="rw-web-btn" href="/?view=catalogue" target="_blank" rel="noopener" aria-label="वेबसाइट खोलें" title="वेबसाइट खोलें">
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9.5"/><path d="M2.5 12h19"/><path d="M12 2.5a14 14 0 0 1 0 19"/><path d="M12 2.5a14 14 0 0 0 0 19"/></svg>
        <span>वेबसाइट</span>
      </a>
    </div>
    <div class="rw-top-actions">
      ${loggedIn ? `<button type="button" class="rw-top-btn qr" id="rw-quick-qr-top" title="तुरंत पेमेंट QR">📱 QR</button>` : ''}
      ${loggedIn ? `<button type="button" class="rw-top-btn rw-lock-btn${rwScreenLock?.isEnabled?.() ? ' is-lock-on' : ''}" id="rw-lock-btn" title="स्क्रीन पासवर्ड / Screen Lock" aria-label="Screen password settings">🔒</button>` : ''}
      <button type="button" class="rw-top-btn" id="rw-lang-btn">${getLang() === 'hi' ? 'EN' : 'हिंदी'}</button>
      ${loggedIn ? `<button type="button" class="rw-top-btn" id="rw-logout-btn" title="बाहर निकलें">🚪</button>` : ''}
    </div>
  `;

  bar.querySelector('#rw-quick-qr-top')?.addEventListener('click', () => openQuickQrModal());
  bar.querySelector('#rw-lock-btn')?.addEventListener('click', () => ensureWorksScreenLock().openSettings());
  bar.querySelector('#rw-lang-btn')?.addEventListener('click', () => {
    setLang(getLang() === 'hi' ? 'en' : 'hi');
    render();
  });
  bar.querySelector('#rw-brand-home')?.addEventListener('click', (e) => {
    e.preventDefault();
    if (!loggedIn) return;
    state.view = 'home';
    render();
  });
  bar.querySelector('#rw-logout-btn')?.addEventListener('click', worksManualLogoutNow);
}

function renderBottomNav() {
  const nav = document.getElementById('rw-bottom-nav');
  if (!state.user) {
    nav.hidden = true;
    return;
  }
  nav.hidden = false;
  nav.innerHTML = `
    <button type="button" class="rw-nav-item ${state.view === 'home' ? 'active' : ''}" data-cview="home">
      <span class="ico">🏠</span><span>होम</span>
    </button>
    <button type="button" class="rw-nav-item ${state.view === 'orders' ? 'active' : ''}" data-cview="orders">
      <span class="ico">📦</span><span>ऑर्डर</span>
    </button>
    <button type="button" class="rw-nav-item nav-in ${state.view === 'money_in' ? 'active' : ''}" data-cview="money_in">
      <span class="ico">⬇️</span><span>आया</span>
    </button>
    <button type="button" class="rw-nav-item nav-out ${state.view === 'money_out' ? 'active' : ''}" data-cview="money_out">
      <span class="ico">⬆️</span><span>गया</span>
    </button>
    <button type="button" class="rw-nav-item ${state.view === 'history' ? 'active' : ''}" data-cview="history">
      <span class="ico">📊</span><span>रिपोर्ट</span>
    </button>
  `;
  nav.querySelectorAll('[data-cview]').forEach((b) => {
    b.addEventListener('click', () => {
      state.view = b.dataset.cview;
      render();
      window.scrollTo({ top: 0, behavior: 'instant' });
    });
  });
}

// ---------- Login Screen ----------
function renderLogin(root) {
  root.className = '';
  const installed = isStandaloneApp();
  root.innerHTML = `
    <div class="rw-auth-wrap">
      <div style="width:100%;max-width:420px;display:grid;gap:14px">
        <form class="rw-auth-card" id="rw-login-form">
          <div class="rw-login-logo"><img src="icon-192.png?v=3" alt="RUDRA WORKS" width="84" height="84"></div>
          <div class="rw-role-pill">🛠️ Rudra Chief ऐप · Green Edition</div>
          <h1>RUDRA WORKS</h1>
          <p>🔨 Rudra Chief लॉगिन · Rudra Chief App Only</p>
          <div class="rw-field">
            <label>ईमेल (Email)</label>
            <input type="email" id="rw-email" autocomplete="username" required placeholder="carpenter@rudrafurniture.com">
          </div>
          <div class="rw-field">
            <label>पासवर्ड (Password)</label>
            <input type="password" id="rw-pass" autocomplete="current-password" required placeholder="••••••••">
          </div>
          <button type="submit" class="rw-btn primary full" id="rw-login-go">🔓 Rudra Chief लॉग इन करें</button>
          <p class="rw-hint" id="rw-login-err" style="color:var(--danger);font-weight:700;margin-top:10px">${esc(state.loginError || '')}</p>
          ${state.wrongAppUrl ? `<a class="rw-btn soft full" href="${esc(state.wrongAppUrl)}" style="margin-top:8px;text-decoration:none;text-align:center">${esc(state.wrongAppLabel || 'सही ऐप खोलें')}</a>` : ''}
          <p class="rw-hint" style="margin:12px 0 0;text-align:center;border-top:1px dashed var(--line-strong);padding-top:10px">
            MD या एडमिन हैं? <a href="/app/" style="color:#0F4C81;font-weight:800">नीला Rudra MD ऐप खोलें →</a>
          </p>
        </form>
        ${!installed ? `
          <div class="rw-auth-card" style="padding:18px 20px">
            <button type="button" class="rw-btn in full" id="rw-login-install">📲 RUDRA WORKS ऐप डाउनलोड करें</button>
            <p class="rw-hint" style="margin:10px 0 0;text-align:center">Chrome में खोलें → ⋮ दबाएँ → “ऐप इंस्टॉल करें” चुनें</p>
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
    state.loginError = '';
    state.wrongAppUrl = '';
    state.wrongAppLabel = '';
    const btn = root.querySelector('#rw-login-go');
    btn.disabled = true;
    const { data, error } = await sb.auth.signInWithPassword({ email, password });
    btn.disabled = false;
    if (error || !data?.session) {
      errEl.textContent = 'ईमेल या पासवर्ड ग़लत है';
      return;
    }
    state.session = data.session;
    state.token = data.session.access_token;
    recordLoginAt('works');
    await bootstrap();
  });
}

// ---------- HOME SCREEN: Today's Summary + Quick QR + Plan & Notes + Work Done Today ----------
function renderHome() {
  const dt = state.homeDate || state.today;
  const drafts = getDrafts();
  const todaySubs = state.submissions.filter((s) => s.entry_date === dt);
  const totals = computeTotals(todaySubs);
  const plansForDate = (state.daily_plans || []).filter((p) => p.entry_date === dt);
  const workForDate = (state.work_logs || []).filter((w) => w.entry_date === dt);
  const activeWorkers = (state.workers || []).filter((w) => w.active !== false);
  const installed = isStandaloneApp();

  return `
    ${!navigator.onLine ? `<div class="rw-offline-bar"><span>📵 इंटरनेट बंद है — ड्राफ़्ट सेव कर सकते हैं।</span></div>` : ''}
    ${drafts.length > 0 ? `
      <div class="rw-offline-bar">
        <span>💾 ${drafts.length} सेव ड्राफ़्ट भेजने के लिए तैयार हैं</span>
        <button type="button" class="rw-btn primary sm" id="rw-sync-drafts">अभी भेजें</button>
      </div>
    ` : ''}

    <div class="rw-card-head" style="margin-bottom:10px">
      <div>
        <h1 style="margin:0;font-size:21px;font-weight:800;color:var(--walnut)">RUDRA WORKS</h1>
        <div style="font-size:12.5px;color:var(--ink-soft)">रुद्र फ़र्नीचर मार्ट · ${fmtDate(dt)}</div>
      </div>
      <input type="date" id="home-date" value="${esc(dt)}" style="min-height:40px;padding:4px 8px;border:1.5px solid var(--line-strong);border-radius:10px;background:#fff;font:700 14px inherit">
    </div>

    <!-- Today In / Out / Net Available Strip (Tap to open History) -->
    <div class="rw-today-strip" id="home-open-history" title="इतिहास देखें">
      <div class="rw-today-pill in">
        <small>⬇️ आया</small>
        <strong class="num">${money(totals.totalIn)}</strong>
      </div>
      <div class="rw-today-pill out">
        <small>⬆️ गया</small>
        <strong class="num">${money(totals.totalOut)}</strong>
      </div>
      <div class="rw-today-pill net">
        <small>💰 बचा</small>
        <strong class="num" style="color:${totals.net < 0 ? 'var(--danger)' : 'var(--in-dark)'}">${totals.net < 0 ? '-' : ''}${money(Math.abs(totals.net))}</strong>
      </div>
    </div>

    <!-- Quick Business Shortcuts -->
    <div class="rw-quick-launch" aria-label="मुख्य सुविधाएँ">
      <button type="button" class="rw-ql-btn" id="home-go-orders">
        <span class="ico">📦</span>
        <span>ऑर्डर / किस्त</span>
      </button>
      <button type="button" class="rw-ql-btn" id="home-go-analytics">
        <span class="ico">📊</span>
        <span>एनालिटिक्स</span>
      </button>
      <button type="button" class="rw-ql-btn" id="home-go-pnl">
        <span class="ico">📈</span>
        <span>लाभ-हानि</span>
      </button>
      <button type="button" class="rw-ql-btn" id="home-go-mkt">
        <span class="ico">📣</span>
        <span>मार्केटिंग</span>
      </button>
    </div>

    <!-- BIG VISIBLE SHARE PAYMENT LINK CARD -->
    <section class="rw-payshare-hero" aria-label="भुगतान लिंक शेयर करें">
      <div class="rw-payshare-head">
        <div class="rw-payshare-ico">💳</div>
        <div class="rw-payshare-text">
          <strong>भुगतान लिंक शेयर करें</strong>
          <span>ग्राहक को पेमेंट लिंक भेजें</span>
        </div>
      </div>
      <div class="rw-payshare-btns">
        <button type="button" class="rw-payshare-btn wa" id="home-share-pay-wa">
          <span class="ico">💬</span>
          <span>WhatsApp भेजें</span>
        </button>
        <button type="button" class="rw-payshare-btn copy" id="home-share-pay-link">
          <span class="ico">🔗</span>
          <span>लिंक कॉपी / शेयर</span>
        </button>
      </div>
    </section>

    <!-- Quick Payment QR -->
    <button type="button" class="rw-qr-banner" id="go-quick-qr" style="margin-top:0;margin-bottom:14px">
      <div class="rw-qr-banner-ico">📱</div>
      <div class="rw-qr-banner-body">
        <strong>QR कोड दिखाएँ</strong>
        <span>दुकान का UPI QR</span>
      </div>
      <div class="rw-qr-banner-arrow">→</div>
    </button>

    <!-- CARD 1: TODAY'S PLAN & NOTES (Collapsible) -->
    <section class="rw-card rw-acc-card">
      <button type="button" class="rw-acc-btn" data-home-sec="plan" aria-expanded="${state.homeSections.plan ? 'true' : 'false'}">
        <span class="rw-acc-left"><span class="ico">📝</span><b>आज का प्लान / नोट</b></span>
        <span class="rw-acc-right">${plansForDate.length ? `<span class="rw-acc-cnt">${plansForDate.length}</span>` : ''}<span class="rw-acc-chev">${state.homeSections.plan ? '▴' : '▾'}</span></span>
      </button>
      ${state.homeSections.plan ? `
        <div class="rw-acc-body">
          <div class="rw-inline-note-row" style="margin-bottom:10px">
            <textarea id="home-plan-txt" rows="2" placeholder="प्लान या नोट लिखें...">${esc(state.planForm.plan_text)}</textarea>
            <button type="button" class="rw-btn soft sm" id="plan-mic" title="बोलकर" style="min-height:54px">🎙️</button>
          </div>
          <div id="plan-autosave-status" class="rw-auto-status ${state.planForm.saved_id ? 'saved' : ''}" ${state.planForm.auto_status ? '' : 'hidden'}>${esc(state.planForm.auto_status)}</div>
          <button type="button" class="rw-btn primary full" id="home-save-plan">💾 सेव करें</button>
          ${plansForDate.length ? `
            <div style="margin-top:10px">
              ${plansForDate.map((p) => `
                <div class="rw-log-item">
                  <div class="rw-log-body">
                    ${p.plan_text ? `<div class="rw-log-text">${esc(p.plan_text)}</div>` : ''}
                    ${p.note_text ? `<div class="rw-log-text" style="margin-top:4px">${esc(p.note_text)}</div>` : ''}
                    <div class="rw-log-meta">⏰ ${fmtDateTime(p.created_at)}</div>
                  </div>
                  <button type="button" class="rw-icon-del" data-del-plan="${esc(p.id)}" title="हटाएँ">🗑️</button>
                </div>
              `).join('')}
            </div>
          ` : ''}
        </div>
      ` : ''}
    </section>

    <!-- CARD 2: WORK DONE TODAY WITH EMPLOYEE NAMES (Collapsible) -->
    <section class="rw-card rw-acc-card">
      <button type="button" class="rw-acc-btn" data-home-sec="work" aria-expanded="${state.homeSections.work ? 'true' : 'false'}">
        <span class="rw-acc-left"><span class="ico">🔨</span><b>आज का काम</b></span>
        <span class="rw-acc-right">${workForDate.length ? `<span class="rw-acc-cnt">${workForDate.length}</span>` : ''}<span class="rw-acc-chev">${state.homeSections.work ? '▴' : '▾'}</span></span>
      </button>
      ${state.homeSections.work ? `
        <div class="rw-acc-body">
          <div class="rw-field" style="margin-bottom:8px">
            <div class="rw-emp-chips">
              ${activeWorkers.map((w) => {
                const on = state.workForm.worker_ids.includes(w.id);
                return `<button type="button" class="rw-emp-chip ${on ? 'active' : ''}" data-wl-emp="${esc(w.id)}">${on ? '✓ ' : ''}👷 ${esc(w.name)}</button>`;
              }).join('')}
              <button type="button" class="rw-emp-chip ${state.workForm.show_custom ? 'active' : ''}" id="wl-toggle-custom">+ नाम</button>
            </div>
            ${(state.workForm.show_custom || !activeWorkers.length) ? `
              <input type="text" id="wl-custom-emp" value="${esc(state.workForm.custom_worker)}" placeholder="कारीगर का नाम" style="margin-top:6px">
            ` : ''}
          </div>
          <div class="rw-inline-note-row" style="margin-bottom:10px">
            <textarea id="wl-work-done" rows="2" placeholder="क्या काम हुआ लिखें...">${esc(state.workForm.work_done)}</textarea>
            <button type="button" class="rw-btn soft sm" id="work-mic" title="बोलकर" style="min-height:54px">🎙️</button>
          </div>
          <div id="work-autosave-status" class="rw-auto-status ${state.workForm.saved_id ? 'saved' : ''}" ${state.workForm.auto_status ? '' : 'hidden'}>${esc(state.workForm.auto_status)}</div>
          <button type="button" class="rw-btn in full" id="home-save-work">✅ सेव करें</button>
          ${workForDate.length ? `
            <div style="margin-top:10px">
              ${workForDate.map((wl) => `
                <div class="rw-log-item">
                  <div class="rw-log-body">
                    <div class="rw-log-title">👷 ${esc((wl.worker_names || []).join(', '))}</div>
                    <div class="rw-log-text">🔨 ${esc(wl.work_done)}</div>
                    <div class="rw-log-meta">⏰ ${fmtDateTime(wl.created_at)}</div>
                  </div>
                  <button type="button" class="rw-icon-del" data-del-work="${esc(wl.id)}" title="हटाएँ">🗑️</button>
                </div>
              `).join('')}
            </div>
          ` : ''}
        </div>
      ` : ''}
    </section>

    ${!installed && state.installPrompt ? `
      <button type="button" class="rw-btn soft full" id="home-install-btn" style="margin-bottom:10px">📲 ऐप डाउनलोड करें</button>
    ` : ''}
  `;
}

// ---------- MONEY IN SCREEN (पैसा आया) ----------
function renderMoneyIn() {
  const isRec = state.moneyInTab === 'recovery';
  const todayInSubs = state.submissions.filter(
    (s) => s.entry_group === 'money_in' && s.entry_date === (isRec ? state.recForm.entry_date : state.inForm.entry_date) && s.status !== 'rejected'
  );

  const savedTodayBlock = todayInSubs.length ? `
    <section class="rw-card">
      <div class="rw-card-head">
        <h2>📋 आज की पैसा आया एंट्री (${todayInSubs.length})</h2>
      </div>
      ${todayInSubs.map((s) => `
        <div class="rw-hist-row in">
          <div style="min-width:0;flex:1">
            <div style="font-weight:800;font-size:15px">${esc(s.summary_title)} ${statusPillHtml(s.status)}</div>
            <div style="font-size:12.5px;color:var(--ink-soft)">${modeLabel(s.payment_mode)} · ${fmtDateTime(s.created_at)}</div>
          </div>
          <div class="rw-hist-amt in num">+${money(s.total_amount)}</div>
          <button type="button" class="rw-icon-del" data-del-sub="${esc(s.id)}" data-del-lbl="${esc(s.summary_title)} (${money(s.total_amount)})" title="हटाएँ">🗑️</button>
        </div>
      `).join('')}
    </section>
  ` : '';

  if (!isRec) {
    const f = state.inForm;
    const total = f.sources.reduce((s, it) => s + (Number(it.amount) || 0), 0);
    return `
      <div class="rw-view-head">
        <h1 class="rw-view-title in">⬇️ पैसा आया</h1>
      </div>
      <div class="rw-seg">
        <button type="button" class="active" data-in-tab="received">💵 पैसा प्राप्त हुआ</button>
        <button type="button" data-in-tab="recovery">📒 पुराना बकाया मिला</button>
      </div>

      <div class="rw-card">
        <div class="rw-field">
          <label>तारीख़</label>
          <input type="date" id="in-date" value="${esc(f.entry_date)}">
        </div>

        ${f.sources.map((src, i) => `
          <div class="rw-subitem-box" data-src-idx="${i}">
            <div class="rw-subitem-head">
              <span>स्रोत #${i + 1}</span>
              ${f.sources.length > 1 ? `<button type="button" class="rw-del-btn" data-del-src="${i}">✖</button>` : ''}
            </div>
            <div class="rw-field">
              <label>कहाँ से आया</label>
              <div class="rw-mode-row">
                <button type="button" class="rw-choice-btn in ${src.source === 'customer_payment' ? 'active' : ''}" data-src-type="${i}" data-val="customer_payment">👤 ग्राहक</button>
                <button type="button" class="rw-choice-btn in ${src.source === 'furniture_sale' ? 'active' : ''}" data-src-type="${i}" data-val="furniture_sale">🛋️ बिक्री</button>
                <button type="button" class="rw-choice-btn in ${src.source === 'other_income' ? 'active' : ''}" data-src-type="${i}" data-val="other_income">💰 अन्य</button>
              </div>
            </div>
            <div class="rw-field">
              <label>रक़म (₹) *</label>
              <input type="number" inputmode="decimal" class="big-amt" data-src-f="${i}:amount" value="${esc(src.amount)}" placeholder="₹ लिखें">
            </div>
            <div class="rw-grid-2 stack-sm">
              ${src.source !== 'other_income' ? `
                <div class="rw-field">
                  <label>नाम</label>
                  <input type="text" data-src-f="${i}:customer_name" value="${esc(src.customer_name)}" placeholder="ग्राहक का नाम">
                </div>
              ` : ''}
              ${src.source === 'furniture_sale' ? `
                <div class="rw-field">
                  <label>मोबाइल</label>
                  <input type="tel" inputmode="numeric" data-src-f="${i}:customer_phone" value="${esc(src.customer_phone)}" placeholder="10 अंक">
                </div>
              ` : ''}
            </div>
            <div class="rw-field">
              <label>तरीका</label>
              <div class="rw-mode-row">
                <button type="button" class="rw-choice-btn in ${src.payment_mode === 'cash' ? 'active' : ''}" data-src-mode="${i}" data-val="cash">💵 नक़द</button>
                <button type="button" class="rw-choice-btn in ${src.payment_mode === 'upi' ? 'active' : ''}" data-src-mode="${i}" data-val="upi">📲 UPI</button>
                <button type="button" class="rw-choice-btn in ${src.payment_mode === 'bank' ? 'active' : ''}" data-src-mode="${i}" data-val="bank">🏦 बैंक</button>
              </div>
              <button type="button" class="rw-qr-inline-btn ${src.payment_mode === 'upi' ? 'highlight' : ''}" data-src-qr="${i}">
                📱 QR दिखाएँ${Number(src.amount) > 0 ? ` (${money(src.amount)})` : ''}
              </button>
            </div>
            <div class="rw-field" style="margin-bottom:0">
              <label>नोट</label>
              <input type="text" data-src-f="${i}:note" value="${esc(src.note)}" placeholder="नोट लिखें">
            </div>
          </div>
        `).join('')}

        <button type="button" class="rw-btn soft full" id="in-add-src" style="margin-bottom:14px">+ और जोड़ें</button>

        <div class="rw-total-box in">
          <span>कुल आया</span>
          <span class="amt num" id="in-total-amt">${money(total)}</span>
        </div>

        <div class="rw-media-row">
          <label class="rw-upload-label">📷 फ़ोटो<input type="file" accept="image/*" capture="environment" id="in-photo" hidden></label>
          <button type="button" class="rw-btn soft sm" id="in-voice">🎙️ बोलें</button>
        </div>
        ${f.voice_note ? `<div class="rw-hint">🎙️ ${esc(f.voice_note)}</div>` : ''}
        ${f.attachments.length ? `
          <div class="rw-thumbs">
            ${f.attachments.map((u, idx) => `<div class="rw-thumb"><img src="${esc(u)}" alt="proof"><button type="button" data-del-att="in:${idx}">✖</button></div>`).join('')}
          </div>
        ` : ''}

        <div id="in-autosave-status" class="rw-auto-status ${f.saved_id ? 'saved' : ''}" ${f.auto_status ? '' : 'hidden'}>${esc(f.auto_status)}</div>
        <div class="rw-btn-row">
          <button type="button" class="rw-btn in full" id="in-submit">✅ सेव करें</button>
        </div>
      </div>

      ${savedTodayBlock}
    `;
  }

  // Tab B: पुराना बकाया मिला (Customer Outstanding Recovery)
  const r = state.recForm;
  const selCust = state.customers.find((c) => c.id === r.customer_id);
  const rem = Math.max(0, Math.round(((Number(r.previous_outstanding) || 0) - (Number(r.received_today) || 0)) * 100) / 100);

  return `
    <div class="rw-view-head">
      <h1 class="rw-view-title in">⬇️ पैसा आया</h1>
    </div>
    <div class="rw-seg">
      <button type="button" data-in-tab="received">💵 पैसा आया</button>
      <button type="button" class="active" data-in-tab="recovery">📒 बकाया मिला</button>
    </div>

    <div class="rw-card">
      <div class="rw-field">
        <label>तारीख़</label>
        <input type="date" id="rec-date" value="${esc(r.entry_date)}">
      </div>
      <div class="rw-field">
        <div style="display:flex;justify-content:space-between;align-items:center">
          <label>ग्राहक</label>
          <button type="button" class="rw-btn soft sm" id="rec-new-cust">+ नया नाम</button>
        </div>
        <select id="rec-cust">
          <option value="">— ग्राहक चुनें —</option>
          ${state.customers.map((c) => `<option value="${esc(c.id)}" ${r.customer_id === c.id ? 'selected' : ''}>${esc(c.name)}${c.phone ? ` (${esc(c.phone)})` : ''}</option>`).join('')}
        </select>
      </div>

      ${selCust && selCust.orders?.length ? `
        <div class="rw-field">
          <label>ऑर्डर (R क्रम · नाम · ऑर्डर नं.)</label>
          <select id="rec-order">
            <option value="">— सभी ऑर्डर —</option>
            ${selCust.orders.map((o) => {
              const fullOrd = (state.orders || []).find((x) => String(x.id) === String(o.id)) || { ...o, customer_name: selCust.name };
              const { tag, orderNumber } = formatOrderTag(fullOrd);
              const tot = Number(fullOrd.total || o.total) || 0;
              return `<option value="${esc(o.id)}" ${r.order_id === o.id ? 'selected' : ''}>${esc(tag)}${orderNumber ? ` (#${esc(orderNumber)})` : ''}${tot > 0 ? ` — कुल ${money(tot)}` : ''}</option>`;
            }).join('')}
          </select>
        </div>
      ` : ''}

      <div class="rw-field">
        <label>मिला (₹) *</label>
        <input type="number" inputmode="decimal" class="big-amt" id="rec-amt" value="${esc(r.received_today)}" placeholder="₹ लिखें">
      </div>

      ${r.previous_outstanding > 0 ? `
        <div class="rw-summary-3">
          <div class="rw-summary-cell"><small>बकाया</small><strong>${money(r.previous_outstanding)}</strong></div>
          <div class="rw-summary-cell"><small>मिला</small><strong style="color:var(--in)">${money(r.received_today || 0)}</strong></div>
          <div class="rw-summary-cell"><small>बाक़ी</small><strong id="rec-rem">${money(rem)}</strong></div>
        </div>
      ` : ''}

      <div class="rw-field">
        <label>तरीका</label>
        <div class="rw-mode-row">
          <button type="button" class="rw-choice-btn in ${r.payment_mode === 'cash' ? 'active' : ''}" data-rec-mode="cash">💵 नक़द</button>
          <button type="button" class="rw-choice-btn in ${r.payment_mode === 'upi' ? 'active' : ''}" data-rec-mode="upi">📲 UPI</button>
          <button type="button" class="rw-choice-btn in ${r.payment_mode === 'bank' ? 'active' : ''}" data-rec-mode="bank">🏦 बैंक</button>
        </div>
        <button type="button" class="rw-qr-inline-btn ${r.payment_mode === 'upi' ? 'highlight' : ''}" id="rec-show-qr">
          📱 QR दिखाएँ${Number(r.received_today) > 0 ? ` (${money(r.received_today)})` : ''}
        </button>
      </div>

      <div class="rw-field">
        <label>नोट</label>
        <input type="text" id="rec-note" value="${esc(r.note)}" placeholder="नोट लिखें">
      </div>

      <div class="rw-media-row">
        <label class="rw-upload-label">📷 फ़ोटो<input type="file" accept="image/*" capture="environment" id="rec-photo" hidden></label>
        <button type="button" class="rw-btn soft sm" id="rec-voice">🎙️ बोलें</button>
      </div>
      ${r.voice_note ? `<div class="rw-hint">🎙️ ${esc(r.voice_note)}</div>` : ''}
      ${r.attachments.length ? `
        <div class="rw-thumbs">
          ${r.attachments.map((u, idx) => `<div class="rw-thumb"><img src="${esc(u)}" alt="proof"><button type="button" data-del-att="rec:${idx}">✖</button></div>`).join('')}
        </div>
      ` : ''}

      <div id="rec-autosave-status" class="rw-auto-status ${r.saved_id ? 'saved' : ''}" ${r.auto_status ? '' : 'hidden'}>${esc(r.auto_status)}</div>
      <div class="rw-btn-row">
        <button type="button" class="rw-btn in full" id="rec-submit">✅ सेव करें</button>
      </div>
    </div>

    ${savedTodayBlock}
  `;
}

// ---------- MONEY OUT SCREEN (पैसा गया — साफ़, बिना ऑटो-दाम, फोल्ड बटन के साथ) ----------
function renderMoneyOut() {
  const af = state.attForm;
  const df = state.duesForm;
  const dt = af.entry_date || state.today;

  const todayExpSubs = state.submissions.filter(
    (s) => s.sub_type === 'daily_expenses' && s.entry_date === dt && s.status !== 'rejected'
  );
  const todayDuesSubs = state.submissions.filter(
    (s) => s.sub_type === 'dues_paid' && s.entry_date === df.entry_date && s.status !== 'rejected'
  );
  const duesRem = Math.max(0, Math.round(((Number(df.previous_outstanding) || 0) - (Number(df.amount_paid) || 0)) * 100) / 100);

  let todayTotalWagesPaid = 0;
  for (const s of state.submissions) {
    if (s.sub_type === 'attendance_wages' && s.entry_date === dt && s.status !== 'rejected') {
      todayTotalWagesPaid += Number(s.total_amount) || 0;
    }
  }
  const todayExpSum = todayExpSubs.reduce((s, e) => s + (Number(e.total_amount) || 0), 0);
  const todayDuesSum = todayDuesSubs.reduce((s, e) => s + (Number(e.total_amount) || 0), 0);

  return `
    <div class="rw-view-head">
      <h1 class="rw-view-title out">⬆️ पैसा गया</h1>
      <input type="date" id="out-date" value="${esc(dt)}" style="min-height:40px;padding:4px 8px;border:1.5px solid var(--line-strong);border-radius:10px;background:#fff;font:700 14px inherit">
    </div>

    <!-- BLOCK A: कारीगर (हाज़िरी व पैसा) -->
    <section class="rw-card rw-acc-card" id="block-attendance">
      <button type="button" class="rw-acc-btn" data-out-sec="workers" aria-expanded="${state.outSections.workers ? 'true' : 'false'}">
        <span class="rw-acc-left"><span class="ico">👷</span><b>कारीगर (मज़दूरी)</b></span>
        <span class="rw-acc-right">
          ${todayTotalWagesPaid > 0 ? `<span class="rw-acc-amt out num">-${money(todayTotalWagesPaid)}</span>` : ''}
          <span class="rw-acc-chev">${state.outSections.workers ? '▴' : '▾'}</span>
        </span>
      </button>

      ${state.outSections.workers ? `
        <div class="rw-acc-body">
          ${af.workers.length ? af.workers.map((w, i) => {
            const savedEntries = getWorkerEntriesOnDate(w.worker_id, w.worker_name, dt);
            const savedPaidSum = savedEntries.reduce((s, e) => s + e.paid_today, 0);
            const initials = String(w.worker_name || 'K').trim().slice(0, 1).toUpperCase();

            return `
              <div class="rw-worker-card ${savedEntries.length ? 'taken' : ''}">
                <button type="button" class="rw-worker-head-btn" data-w-toggle="${i}" aria-expanded="${w.expanded ? 'true' : 'false'}">
                  <div class="rw-worker-head-left">
                    <div class="rw-worker-avatar">${esc(initials)}</div>
                    <div style="min-width:0">
                      <div class="rw-worker-name">${esc(w.worker_name)}</div>
                      ${savedEntries.length ? `<div style="font-size:12px;color:var(--in-dark);font-weight:700">✅ आज ${money(savedPaidSum)} दिया</div>` : ''}
                    </div>
                  </div>
                  <div class="rw-worker-head-right">
                    <span class="rw-worker-chevron">${w.expanded ? '▴' : '▾'}</span>
                  </div>
                </button>

                ${savedEntries.length ? `
                  <div class="rw-worker-saved-list">
                    ${savedEntries.map((se) => `
                      <div class="rw-worker-saved-row">
                        <div>
                          <strong>${attStatusLabel(se.attendance_status)} · ${money(se.paid_today)}</strong> ${statusPillHtml(se.status)}
                          <span style="color:var(--ink-soft)"> · ${modeLabel(se.payment_mode)} · ${fmtDateTime(se.created_at)}</span>
                        </div>
                        <button type="button" class="rw-icon-del" style="min-width:32px;min-height:32px" data-del-sub="${esc(se.sub_id)}" data-del-lbl="${esc(w.worker_name)} (${money(se.paid_today)})" title="हटाएँ">🗑️</button>
                      </div>
                    `).join('')}
                    ${!w.expanded ? `
                      <button type="button" class="rw-btn soft sm" data-w-add-again="${i}" style="justify-self:start">+ और दें</button>
                    ` : ''}
                  </div>
                ` : ''}

                ${w.expanded ? `
                  <div style="margin-top:10px;padding-top:10px;border-top:1px solid var(--line)">
                    <div class="rw-att-btns">
                      <button type="button" class="rw-att-btn st-present ${w.attendance_status === 'present' ? 'active' : ''}" data-w-st="${i}:present">हाज़िर</button>
                      <button type="button" class="rw-att-btn st-half_day ${w.attendance_status === 'half_day' ? 'active' : ''}" data-w-st="${i}:half_day">आधा दिन</button>
                      <button type="button" class="rw-att-btn st-absent ${w.attendance_status === 'absent' ? 'active' : ''}" data-w-st="${i}:absent">ग़ैरहाज़िर</button>
                      <button type="button" class="rw-att-btn st-leave ${w.attendance_status === 'leave' ? 'active' : ''}" data-w-st="${i}:leave">छुट्टी</button>
                    </div>

                    <div class="rw-grid-2" style="margin-top:8px">
                      <div class="rw-field" style="margin:0">
                        <label>आज दिया (₹)</label>
                        <input type="number" inputmode="decimal" data-w-f="${i}:paid_today" value="${esc(w.paid_today)}" placeholder="₹ लिखें">
                      </div>
                      <div class="rw-field" style="margin:0">
                        <label>तरीका</label>
                        <div class="rw-mode-row cols-2">
                          <button type="button" class="rw-choice-btn out ${w.payment_mode === 'cash' ? 'active' : ''}" data-w-mode="${i}:cash">💵 नक़द</button>
                          <button type="button" class="rw-choice-btn out ${w.payment_mode === 'upi' ? 'active' : ''}" data-w-mode="${i}:upi">📲 UPI</button>
                        </div>
                      </div>
                    </div>

                    <details class="rw-wage-collapse">
                      <summary>⏱️ + ओवरटाइम</summary>
                      <div class="rw-grid-2" style="margin-top:8px">
                        <div class="rw-field" style="margin:0"><label>घंटे</label><input type="number" inputmode="decimal" data-w-f="${i}:overtime_hours" value="${esc(w.overtime_hours)}" placeholder="घंटे"></div>
                        <div class="rw-field" style="margin:0"><label>रक़म (₹)</label><input type="number" inputmode="decimal" data-w-f="${i}:overtime_pay" value="${esc(w.overtime_pay)}" placeholder="₹ लिखें"></div>
                      </div>
                    </details>

                    <div id="w-autosave-${i}" class="rw-auto-status ${w.saved_id ? 'saved' : ''}" ${w.auto_status ? '' : 'hidden'}>${esc(w.auto_status)}</div>
                    <div style="margin-top:10px">
                      <button type="button" class="rw-btn out full" data-w-save="${i}" ${w.saving ? 'disabled' : ''}>
                        ${w.saving ? 'सेव हो रहा…' : (savedEntries.length ? '💾 फिर सेव करें' : '✅ सेव करें')}
                      </button>
                    </div>
                  </div>
                ` : ''}
              </div>
            `;
          }).join('') : `<div class="rw-empty">कोई कारीगर नहीं है।</div>`}
        </div>
      ` : ''}
    </section>

    <!-- BLOCK B: रोज़ का खर्च (In-Page Intact Compact Amount + Note Box) -->
    <section class="rw-card rw-acc-card" id="block-expenses">
      <button type="button" class="rw-acc-btn" data-out-sec="expenses" aria-expanded="${state.outSections.expenses ? 'true' : 'false'}">
        <span class="rw-acc-left"><span class="ico">🧾</span><b>खर्च</b></span>
        <span class="rw-acc-right">
          ${todayExpSum > 0 ? `<span class="rw-acc-amt out num">-${money(todayExpSum)}</span>` : ''}
          <span class="rw-acc-chev">${state.outSections.expenses ? '▴' : '▾'}</span>
        </span>
      </button>

      ${state.outSections.expenses ? `
        <div class="rw-acc-body">
          <div class="rw-cat-grid">
            ${state.categories.map((c) => {
              const isOpen = state.inlineExp.category_code === c.code;
              const ie = state.inlineExp;
              return `
                <button type="button" class="rw-cat-card ${isOpen ? 'selected' : ''}" data-open-exp-cat="${esc(c.code)}" aria-expanded="${isOpen ? 'true' : 'false'}">
                  <span class="ico">${c.icon}</span>
                  <b>${esc(c.hi)}</b>
                </button>
                ${isOpen ? `
                  <div class="rw-inline-exp-box" id="rw-inline-exp-box">
                    <div class="rw-inline-exp-head">
                      <div class="rw-inline-exp-title">${c.icon} ${esc(c.hi)}</div>
                      <button type="button" class="rw-inline-close" id="iexp-close" title="बंद करें">✕</button>
                    </div>

                    <div class="rw-inline-amt-row">
                      <div class="rw-field">
                        <label>रक़म (₹) *</label>
                        <input type="number" inputmode="decimal" class="big-amt" id="iexp-amt" value="${esc(ie.amount)}" placeholder="₹ लिखें">
                      </div>
                      <div class="rw-field">
                        <label>तरीका</label>
                        <div class="rw-mode-row cols-2">
                          <button type="button" class="rw-choice-btn out ${ie.payment_mode === 'cash' ? 'active' : ''}" data-iexp-mode="cash">💵 नक़द</button>
                          <button type="button" class="rw-choice-btn out ${ie.payment_mode === 'upi' ? 'active' : ''}" data-iexp-mode="upi">📲 UPI</button>
                        </div>
                      </div>
                    </div>

                    <div class="rw-inline-note-row">
                      <textarea id="iexp-note" rows="2" placeholder="नोट लिखें...">${esc(ie.note)}</textarea>
                      <button type="button" class="rw-btn soft sm" id="iexp-mic" title="बोलकर" style="min-height:54px">🎙️</button>
                    </div>

                    <div id="iexp-autosave-status" class="rw-auto-status ${ie.saved_id ? 'saved' : ''}" ${ie.auto_status ? '' : 'hidden'}>${esc(ie.auto_status)}</div>
                    <div class="rw-inline-save-row">
                      <button type="button" class="rw-btn out full" id="iexp-save" style="min-height:46px" ${ie.saving ? 'disabled' : ''}>
                        ${ie.saving ? 'सेव हो रहा…' : '✅ सेव करें'}
                      </button>
                      <label class="rw-inline-cam-btn" title="फ़ोटो">
                        📷
                        ${ie.attachments.length ? `<span class="rw-inline-cam-badge">${ie.attachments.length}</span>` : ''}
                        <input type="file" accept="image/*" capture="environment" id="iexp-photo" hidden>
                      </label>
                    </div>
                  </div>
                ` : ''}
              `;
            }).join('')}
          </div>

          ${todayExpSubs.length ? `
            <div style="margin-top:12px;padding-top:10px;border-top:1px solid var(--line)">
              <div style="font-weight:800;font-size:13.5px;margin-bottom:8px;color:var(--walnut)">📋 आज के खर्च (${todayExpSubs.length})</div>
              ${todayExpSubs.map((s) => {
                const noteTxt = extractEntryNote(s);
                return `
                  <div class="rw-hist-row out">
                    <div style="min-width:0;flex:1">
                      <div style="font-weight:800;font-size:14.5px">${esc(s.summary_title)} ${statusPillHtml(s.status)}</div>
                      ${noteTxt ? `<div style="font-size:13px;color:var(--ink);margin-top:2px">📝 ${esc(noteTxt)}</div>` : ''}
                      <div style="font-size:12px;color:var(--ink-soft)">${modeLabel(s.payment_mode)} · ${fmtDateTime(s.created_at)}</div>
                    </div>
                    <div class="rw-hist-amt out num">-${money(s.total_amount)}</div>
                    <button type="button" class="rw-icon-del" data-del-sub="${esc(s.id)}" data-del-lbl="${esc(s.summary_title)} (${money(s.total_amount)})" title="हटाएँ">🗑️</button>
                  </div>
                `;
              }).join('')}
            </div>
          ` : ''}
        </div>
      ` : ''}
    </section>

    <!-- BLOCK C: पुराना बकाया चुकाया (Collapsible) -->
    <section class="rw-card rw-acc-card" id="block-dues">
      <button type="button" class="rw-acc-btn" data-out-sec="dues" aria-expanded="${state.outSections.dues ? 'true' : 'false'}">
        <span class="rw-acc-left"><span class="ico">📒</span><b>बकाया चुकाया</b></span>
        <span class="rw-acc-right">
          ${todayDuesSum > 0 ? `<span class="rw-acc-amt out num">-${money(todayDuesSum)}</span>` : ''}
          <span class="rw-acc-chev">${state.outSections.dues ? '▴' : '▾'}</span>
        </span>
      </button>

      ${state.outSections.dues ? `
        <div class="rw-acc-body">
          <div class="rw-field">
            <label>प्रकार</label>
            <select id="dues-type">
              <option value="supplier" ${df.liability_type === 'supplier' ? 'selected' : ''}>सप्लायर</option>
              <option value="material_supplier" ${df.liability_type === 'material_supplier' ? 'selected' : ''}>कच्चा माल</option>
              <option value="vehicle_rent" ${df.liability_type === 'vehicle_rent' ? 'selected' : ''}>गाड़ी किराया</option>
              <option value="carpenter_arrears" ${df.liability_type === 'carpenter_arrears' ? 'selected' : ''}>कारीगर बकाया</option>
              <option value="borrowed_money" ${df.liability_type === 'borrowed_money' ? 'selected' : ''}>उधार वापसी</option>
              <option value="other" ${df.liability_type === 'other' ? 'selected' : ''}>अन्य</option>
            </select>
          </div>

          <div class="rw-field">
            <div style="display:flex;justify-content:space-between;align-items:center">
              <label>नाम चुनें</label>
              <button type="button" class="rw-btn soft sm" id="dues-new-cred">+ नया</button>
            </div>
            <select id="dues-cred">
              <option value="">— नाम चुनें —</option>
              ${df.liability_type === 'carpenter_arrears'
                ? state.workers.map((w) => `<option value="w:${esc(w.id)}" ${df.worker_id === w.id ? 'selected' : ''}>👷 ${esc(w.name)}</option>`).join('')
                : state.creditors.map((c) => `<option value="${esc(c.id)}" ${df.creditor_id === c.id ? 'selected' : ''}>${esc(c.name)}${Number(c.remaining_due) > 0 ? ` — ${money(c.remaining_due)}` : ''}</option>`).join('')}
            </select>
          </div>

          <div class="rw-field">
            <label>आज चुकाया (₹) *</label>
            <input type="number" inputmode="decimal" class="big-amt" id="dues-amt" value="${esc(df.amount_paid)}" placeholder="₹ लिखें">
          </div>

          ${Number(df.previous_outstanding) > 0 ? `
            <div class="rw-summary-3">
              <div class="rw-summary-cell"><small>बकाया</small><strong>${money(df.previous_outstanding)}</strong></div>
              <div class="rw-summary-cell"><small>चुकाया</small><strong style="color:var(--out)">${money(df.amount_paid || 0)}</strong></div>
              <div class="rw-summary-cell"><small>शेष</small><strong id="dues-rem">${money(duesRem)}</strong></div>
            </div>
          ` : ''}

          <div class="rw-field">
            <label>तरीका</label>
            <div class="rw-mode-row">
              <button type="button" class="rw-choice-btn out ${df.payment_mode === 'cash' ? 'active' : ''}" data-dues-mode="cash">💵 नक़द</button>
              <button type="button" class="rw-choice-btn out ${df.payment_mode === 'upi' ? 'active' : ''}" data-dues-mode="upi">📲 UPI</button>
              <button type="button" class="rw-choice-btn out ${df.payment_mode === 'bank' ? 'active' : ''}" data-dues-mode="bank">🏦 बैंक</button>
            </div>
          </div>

          <div class="rw-field">
            <label>नोट</label>
            <input type="text" id="dues-note" value="${esc(df.note)}" placeholder="नोट लिखें">
          </div>

          <div class="rw-media-row">
            <label class="rw-upload-label">📷 फ़ोटो<input type="file" accept="image/*" capture="environment" id="dues-photo" hidden></label>
          </div>
          ${df.attachments.length ? `
            <div class="rw-thumbs">
              ${df.attachments.map((u, idx) => `<div class="rw-thumb"><img src="${esc(u)}" alt="receipt"><button type="button" data-del-att="dues:${idx}">✖</button></div>`).join('')}
            </div>
          ` : ''}

          <div id="dues-autosave-status" class="rw-auto-status ${df.saved_id ? 'saved' : ''}" ${df.auto_status ? '' : 'hidden'}>${esc(df.auto_status)}</div>
          <button type="button" class="rw-btn out full" id="dues-submit">✅ सेव करें</button>

          ${todayDuesSubs.length ? `
            <div style="margin-top:12px;padding-top:10px;border-top:1px solid var(--line)">
              ${todayDuesSubs.map((s) => `
                <div class="rw-hist-row out">
                  <div style="min-width:0;flex:1">
                    <div style="font-weight:800;font-size:14.5px">${esc(s.summary_title)} ${statusPillHtml(s.status)}</div>
                    <div style="font-size:12px;color:var(--ink-soft)">${modeLabel(s.payment_mode)} · ${fmtDateTime(s.created_at)}</div>
                  </div>
                  <div class="rw-hist-amt out num">-${money(s.total_amount)}</div>
                  <button type="button" class="rw-icon-del" data-del-sub="${esc(s.id)}" data-del-lbl="${esc(s.summary_title)} (${money(s.total_amount)})" title="हटाएँ">🗑️</button>
                </div>
              `).join('')}
            </div>
          ` : ''}
        </div>
      ` : ''}
    </section>
  `;
}

function getRwCtx() {
  return {
    state,
    api,
    esc,
    money,
    fmtDate,
    fmtDateTime,
    toast,
    bootstrap,
    render,
    openModal,
    closeModal,
    broadcastLive,
    sb,
    onCapitalUpdated: (nextCap) => { state.capital = nextCap; },
  };
}

// ---------- HISTORY & REPORTS SCREEN (📊 रिपोर्ट · हिसाब, मासिक लाभ-हानि व मार्केटिंग) ----------
function renderHistory() {
  const repTabsHtml = `
    <div class="rw-rep-tabs" role="tablist" aria-label="रिपोर्ट अनुभाग">
      <button type="button" class="${state.reportTab === 'ledger' ? 'active' : ''}" data-rep-tab="ledger">📒 हिसाब</button>
      <button type="button" class="${state.reportTab === 'analytics' ? 'active' : ''}" data-rep-tab="analytics">📊 एनालिटिक्स</button>
      <button type="button" class="${state.reportTab === 'pnl' ? 'active' : ''}" data-rep-tab="pnl">📈 लाभ-हानि</button>
      <button type="button" class="${state.reportTab === 'marketing' ? 'active' : ''}" data-rep-tab="marketing">📣 मार्केटिंग</button>
    </div>
  `;
  if (state.reportTab === 'analytics') {
    return repTabsHtml + renderMgmtAnalyticsView(getRwCtx());
  }
  if (state.reportTab === 'pnl') {
    return repTabsHtml + renderProfitLossView(getRwCtx());
  }
  if (state.reportTab === 'marketing') {
    return repTabsHtml + renderMarketingView(getRwCtx());
  }

  const isMonth = state.historyMode === 'month';
  const targetSubs = state.submissions
    .filter((s) => {
      if (s.status === 'rejected') return false;
      return isMonth
        ? String(s.entry_date || '').startsWith(state.historyMonth)
        : s.entry_date === state.historyDate;
    })
    .sort((a, b) => String(b.created_at || b.entry_date || '').localeCompare(String(a.created_at || a.entry_date || '')));

  const totals = computeTotals(targetSubs);
  const inSubs = targetSubs.filter((s) => s.entry_group === 'money_in');
  const outSubs = targetSubs.filter((s) => s.entry_group !== 'money_in');

  // All Orders (sorted newest first) with simple filter
  const allOrders = [...(state.orders || [])].sort((a, b) =>
    String(b.created_at || '').localeCompare(String(a.created_at || ''))
  );
  const dueOrdersCount = allOrders.filter((o) => Number(o.due) > 0).length;
  const activeOrdersCount = allOrders.filter((o) => !['delivered', 'cancelled'].includes(String(o.status || '').toLowerCase())).length;
  const visibleOrders = allOrders.filter((o) => {
    if (state.histOrderFilter === 'due') return Number(o.due) > 0;
    if (state.histOrderFilter === 'active') return !['delivered', 'cancelled'].includes(String(o.status || '').toLowerCase());
    return true;
  });

  // Day-by-day summary rows
  const dayMap = new Map();
  const sourceForTable = isMonth
    ? targetSubs
    : state.submissions.filter((s) => s.status !== 'rejected');
  for (const s of sourceForTable) {
    const d = s.entry_date || state.today;
    if (!dayMap.has(d)) dayMap.set(d, { date: d, inAmt: 0, outAmt: 0, count: 0 });
    const row = dayMap.get(d);
    row.count += 1;
    if (s.entry_group === 'money_in') row.inAmt += Number(s.total_amount) || 0;
    else row.outAmt += Number(s.total_amount) || 0;
  }
  const dayRows = [...dayMap.values()]
    .sort((a, b) => String(b.date).localeCompare(String(a.date)))
    .slice(0, isMonth ? 31 : 15);

  const renderEntryRows = (list, dir) => list.length ? list.map((s) => {
    const isIn = dir === 'in';
    const noteTxt = extractEntryNote(s);
    return `
      <div class="rw-hist-row ${isIn ? 'in' : 'out'}">
        <div style="min-width:0;flex:1">
          <div style="font-weight:800;font-size:14.5px">${esc(s.summary_title)} ${statusPillHtml(s.status)}</div>
          <div style="font-size:12px;color:var(--ink-soft)">${fmtDate(s.entry_date)} · ${modeLabel(s.payment_mode)} · ${fmtDateTime(s.created_at)}</div>
          ${noteTxt ? `<div style="font-size:12.5px;color:var(--ink);margin-top:2px">📝 ${esc(noteTxt)}</div>` : ''}
        </div>
        <div class="rw-hist-amt ${isIn ? 'in' : 'out'} num">${isIn ? '+' : '-'}${money(s.total_amount)}</div>
        <button type="button" class="rw-icon-del" data-del-sub="${esc(s.id)}" data-del-lbl="${esc(s.summary_title)} (${money(s.total_amount)})" title="हटाएँ">🗑️</button>
      </div>
    `;
  }).join('') : `<div class="rw-empty">कोई एंट्री नहीं है।</div>`;

  return `
    ${repTabsHtml}
    <div class="rw-view-head">
      <h1 class="rw-view-title">📒 दैनिक व मासिक हिसाब</h1>
    </div>

    <div class="rw-seg">
      <button type="button" class="${!isMonth ? 'active' : ''}" data-h-mode="day">📅 दिन</button>
      <button type="button" class="${isMonth ? 'active' : ''}" data-h-mode="month">🗓️ माह</button>
    </div>

    ${!isMonth ? `
      <div class="rw-date-nav">
        <button type="button" class="rw-nav-step" id="hist-prev">◀</button>
        <input type="date" id="hist-date" value="${esc(state.historyDate)}">
        <button type="button" class="rw-nav-step" id="hist-today">आज</button>
        <button type="button" class="rw-nav-step" id="hist-next">▶</button>
      </div>
    ` : `
      <div class="rw-date-nav">
        <button type="button" class="rw-nav-step" id="hist-m-prev">◀</button>
        <input type="month" id="hist-month" value="${esc(state.historyMonth)}">
        <button type="button" class="rw-nav-step" id="hist-m-now">इस माह</button>
        <button type="button" class="rw-nav-step" id="hist-m-next">▶</button>
      </div>
    `}

    <!-- Total In / Total Out / Net Available -->
    <div class="rw-today-strip" style="cursor:default">
      <div class="rw-today-pill in">
        <small>⬇️ आया</small>
        <strong class="num">${money(totals.totalIn)}</strong>
      </div>
      <div class="rw-today-pill out">
        <small>⬆️ गया</small>
        <strong class="num">${money(totals.totalOut)}</strong>
      </div>
      <div class="rw-today-pill net">
        <small>💰 बचा</small>
        <strong class="num" style="color:${totals.net < 0 ? 'var(--danger)' : 'var(--in-dark)'}">${totals.net < 0 ? '-' : ''}${money(Math.abs(totals.net))}</strong>
      </div>
    </div>

    <!-- 1. COLLAPSIBLE: पैसा आया (MONEY IN) -->
    <section class="rw-card rw-acc-card in">
      <button type="button" class="rw-acc-btn" data-h-sec="in" aria-expanded="${state.histSections.in ? 'true' : 'false'}">
        <span class="rw-acc-left">
          <span class="ico">⬇️</span>
          <b>पैसा आया</b>
          <span class="rw-acc-cnt">${inSubs.length}</span>
        </span>
        <span class="rw-acc-right">
          <span class="rw-acc-amt in num">+${money(totals.totalIn)}</span>
          <span class="rw-acc-chev">${state.histSections.in ? '▴' : '▾'}</span>
        </span>
      </button>
      ${state.histSections.in ? `<div class="rw-acc-body">${renderEntryRows(inSubs, 'in')}</div>` : ''}
    </section>

    <!-- 2. COLLAPSIBLE: पैसा गया (MONEY OUT) -->
    <section class="rw-card rw-acc-card out">
      <button type="button" class="rw-acc-btn" data-h-sec="out" aria-expanded="${state.histSections.out ? 'true' : 'false'}">
        <span class="rw-acc-left">
          <span class="ico">⬆️</span>
          <b>पैसा गया</b>
          <span class="rw-acc-cnt">${outSubs.length}</span>
        </span>
        <span class="rw-acc-right">
          <span class="rw-acc-amt out num">-${money(totals.totalOut)}</span>
          <span class="rw-acc-chev">${state.histSections.out ? '▴' : '▾'}</span>
        </span>
      </button>
      ${state.histSections.out ? `<div class="rw-acc-body">${renderEntryRows(outSubs, 'out')}</div>` : ''}
    </section>

    <!-- 3. COLLAPSIBLE: सभी ऑर्डर (ALL ORDERS) -->
    <section class="rw-card rw-acc-card ord">
      <button type="button" class="rw-acc-btn" data-h-sec="orders" aria-expanded="${state.histSections.orders ? 'true' : 'false'}">
        <span class="rw-acc-left">
          <span class="ico">📦</span>
          <b>ऑर्डर</b>
          <span class="rw-acc-cnt">${allOrders.length}</span>
        </span>
        <span class="rw-acc-right">
          ${dueOrdersCount > 0 ? `<span class="rw-acc-tag">बाक़ी ${dueOrdersCount}</span>` : ''}
          <span class="rw-acc-chev">${state.histSections.orders ? '▴' : '▾'}</span>
        </span>
      </button>
      ${state.histSections.orders ? `
        <div class="rw-acc-body">
          <div class="rw-mode-row" style="margin-bottom:10px">
            <button type="button" class="rw-choice-btn in ${state.histOrderFilter === 'all' ? 'active' : ''}" data-h-ord-flt="all">सभी (${allOrders.length})</button>
            <button type="button" class="rw-choice-btn out ${state.histOrderFilter === 'due' ? 'active' : ''}" data-h-ord-flt="due">बाक़ी (${dueOrdersCount})</button>
            <button type="button" class="rw-choice-btn in ${state.histOrderFilter === 'active' ? 'active' : ''}" data-h-ord-flt="active">चालू (${activeOrdersCount})</button>
          </div>
          ${visibleOrders.length ? visibleOrders.map((o) => {
            const isOpen = state.openOrderId === String(o.id);
            const hasDue = Number(o.due) > 0;
            const hasTotal = Number(o.total) > 0;
            const { tag, orderNumber } = formatOrderTag(o, state.orders);
            return `
              <div class="rw-ord-card ${isOpen ? 'open' : ''}">
                <button type="button" class="rw-ord-head" data-ord-toggle="${esc(o.id)}" aria-expanded="${isOpen ? 'true' : 'false'}">
                  <div class="rw-ord-left">
                    <div class="rw-ord-rf-title">${esc(tag)}</div>
                    <div class="rw-ord-sub">
                      ${orderNumber ? `<span>#${esc(orderNumber)}</span> · ` : ''}
                      <span class="rw-ord-st">${orderStatusLabel(o.status)}</span>
                      ${o.created_at ? ` · ${fmtDate(String(o.created_at).slice(0, 10))}` : ''}
                    </div>
                  </div>
                  <div class="rw-ord-right">
                    ${hasTotal ? `<span class="rw-ord-fullamt num">कुल ${money(o.total)}</span>` : ''}
                    ${hasDue
                      ? `<span class="rw-ord-due num">बाक़ी ${money(o.due)}</span>`
                      : hasTotal
                        ? `<span class="rw-ord-paid num">✅ पूरा जमा</span>`
                        : ''}
                    <span class="rw-acc-chev">${isOpen ? '▴' : '▾'}</span>
                  </div>
                </button>
                ${isOpen ? `
                  <div class="rw-ord-body">
                    ${(o.items && o.items.length) ? `
                      <div class="rw-ord-items">
                        ${o.items.map((it) => `
                          <div class="rw-ord-item">🛋️ <b>${esc(it.name || 'फ़र्नीचर')}</b>${it.qty > 1 ? ` × ${esc(it.qty)}` : ''}${it.size ? ` · <span>${esc(it.size)}</span>` : ''}</div>
                        `).join('')}
                      </div>
                    ` : ''}
                    ${hasTotal ? `
                      <div class="rw-summary-3" style="margin:8px 0">
                        <div class="rw-summary-cell"><small>कुल</small><strong class="num">${money(o.total)}</strong></div>
                        <div class="rw-summary-cell"><small>जमा</small><strong class="num" style="color:var(--in-dark)">${money(o.paid)}</strong></div>
                        <div class="rw-summary-cell"><small>बाक़ी</small><strong class="num" style="color:${hasDue ? 'var(--out-dark)' : 'var(--in-dark)'}">${money(o.due)}</strong></div>
                      </div>
                    ` : ''}
                    <div class="rw-ord-meta">
                      ${o.phone ? `<a class="rw-ord-tel" href="tel:${esc(o.phone)}">📞 ${esc(o.phone)}</a>` : ''}
                      ${o.city ? `<span>📍 ${esc(o.city)}</span>` : ''}
                    </div>
                    ${o.notes ? `<div class="rw-ord-note">📝 ${esc(o.notes)}</div>` : ''}
                    <div class="rw-btn-row" style="margin-top:8px">
                      <button type="button" class="rw-btn primary sm" data-ord-open-tab="${esc(o.id)}">${hasDue ? '💵 किस्त जमा करें' : '📦 ऑर्डर खोलें'}</button>
                      <button type="button" class="rw-btn soft sm" data-h-ord-bill="${esc(o.id)}">🧾 बिल (PDF)</button>
                    </div>
                    ${hasDue ? `
                      <button type="button" class="rw-payshare-btn wa" style="width:100%;margin-top:8px" data-ord-share-pay="${esc(o.id)}">
                        <span class="ico">💬</span>
                        <span>भुगतान लिंक भेजें</span>
                      </button>
                    ` : ''}
                  </div>
                ` : ''}
              </div>
            `;
          }).join('') : `<div class="rw-empty">कोई ऑर्डर नहीं है।</div>`}
        </div>
      ` : ''}
    </section>

    <!-- 4. COLLAPSIBLE: रोज़ का हिसाब (DAY-BY-DAY SUMMARY) -->
    ${dayRows.length ? `
      <section class="rw-card rw-acc-card">
        <button type="button" class="rw-acc-btn" data-h-sec="days" aria-expanded="${state.histSections.days ? 'true' : 'false'}">
          <span class="rw-acc-left">
            <span class="ico">📆</span>
            <b>रोज़ का हिसाब</b>
            <span class="rw-acc-cnt">${dayRows.length}</span>
          </span>
          <span class="rw-acc-right">
            <span class="rw-acc-chev">${state.histSections.days ? '▴' : '▾'}</span>
          </span>
        </button>
        ${state.histSections.days ? `
          <div class="rw-acc-body">
            <div style="display:grid;grid-template-columns:1.1fr 1fr 1fr 1fr;gap:6px;padding:0 10px 6px;font-size:11.5px;font-weight:800;color:var(--ink-soft)">
              <span>तारीख़</span>
              <span style="text-align:right">आया</span>
              <span style="text-align:right">गया</span>
              <span style="text-align:right">बचा</span>
            </div>
            ${dayRows.map((dr) => {
              const net = Math.round((dr.inAmt - dr.outAmt) * 100) / 100;
              return `
                <button type="button" class="rw-day-table-row" data-jump-day="${esc(dr.date)}">
                  <strong>${fmtDate(dr.date)}</strong>
                  <span class="num" style="color:var(--in-dark)">${money(dr.inAmt)}</span>
                  <span class="num" style="color:var(--out-dark)">${money(dr.outAmt)}</span>
                  <span class="num" style="color:${net < 0 ? 'var(--danger)' : 'var(--walnut)'}">${net < 0 ? '-' : ''}${money(Math.abs(net))}</span>
                </button>
              `;
            }).join('')}
          </div>
        ` : ''}
      </section>
    ` : ''}
  `;
}

// ---------- Event Bindings ----------
function bindEvents(root) {
  root.querySelector('#go-quick-qr')?.addEventListener('click', () => openQuickQrModal());
  root.querySelector('#home-share-pay-wa')?.addEventListener('click', async () => {
    const ps = await ensurePaymentSettings();
    openWhatsAppPayShare({ upiId: ps.upi_id || '', merchantName: ps.upi_name || 'Rudra Furniture Mart' });
  });
  root.querySelector('#home-share-pay-link')?.addEventListener('click', async () => {
    const ps = await ensurePaymentSettings();
    const r = await shareQuickPayNative({ upiId: ps.upi_id || '', merchantName: ps.upi_name || 'Rudra Furniture Mart' });
    if (!r.shared && !r.aborted) toast('भुगतान लिंक कॉपी हो गया ✓');
  });
  root.querySelector('#rw-sync-drafts')?.addEventListener('click', syncAllDrafts);
  root.querySelector('#home-install-btn')?.addEventListener('click', handleInstallClick);
  root.querySelector('#home-go-orders')?.addEventListener('click', () => {
    state.view = 'orders';
    render();
    window.scrollTo({ top: 0, behavior: 'instant' });
  });
  root.querySelector('#home-go-analytics')?.addEventListener('click', () => {
    state.view = 'history';
    state.reportTab = 'analytics';
    render();
    window.scrollTo({ top: 0, behavior: 'instant' });
  });
  root.querySelector('#home-go-pnl')?.addEventListener('click', () => {
    state.view = 'history';
    state.reportTab = 'pnl';
    render();
    window.scrollTo({ top: 0, behavior: 'instant' });
  });
  root.querySelector('#home-go-mkt')?.addEventListener('click', () => {
    state.view = 'history';
    state.reportTab = 'marketing';
    render();
    window.scrollTo({ top: 0, behavior: 'instant' });
  });
  root.querySelector('#home-open-history')?.addEventListener('click', () => {
    state.historyMode = 'day';
    state.historyDate = state.homeDate;
    state.reportTab = 'ledger';
    state.view = 'history';
    render();
  });

  // Delete submission anywhere
  root.querySelectorAll('[data-del-sub]').forEach((b) => {
    b.addEventListener('click', (e) => {
      e.stopPropagation();
      deleteSubmission(b.dataset.delSub, b.dataset.delLbl || '');
    });
  });

  // HOME bindings
  root.querySelectorAll('[data-home-sec]').forEach((b) => {
    b.addEventListener('click', () => {
      const k = b.dataset.homeSec;
      state.homeSections[k] = !state.homeSections[k];
      render();
    });
  });
  root.querySelector('#home-date')?.addEventListener('change', (e) => {
    state.homeDate = e.target.value || state.today;
    render();
  });
  root.querySelector('#home-plan-txt')?.addEventListener('input', (e) => {
    state.planForm.plan_text = e.target.value;
    scheduleAutoSavePlan();
  });
  root.querySelector('#plan-mic')?.addEventListener('click', () => {
    startVoiceInput((txt) => {
      state.planForm.plan_text = state.planForm.plan_text ? `${state.planForm.plan_text}\n${txt}` : txt;
      scheduleAutoSavePlan();
      render();
    });
  });
  root.querySelector('#home-save-plan')?.addEventListener('click', async () => {
    clearAutoTimer('plan');
    const planText = state.planForm.plan_text.trim();
    if (!planText) {
      toast('कृपया आज का प्लान या नोट लिखें');
      return;
    }
    const res = await api('/api/rw/daily-plans', {
      method: 'POST',
      body: {
        entry_date: state.homeDate,
        plan_text: planText,
        note_text: '',
        client_key: state.planForm.client_key,
        existing_id: state.planForm.saved_id || undefined,
      },
    });
    if (!res.ok) {
      toast(res.error || 'सेव नहीं हो पाया');
      return;
    }
    const saved = res.item || res.plan;
    state.planForm = { plan_text: '', client_key: makeKey('pln'), saved_id: '', auto_status: '' };
    saveFormCache();
    broadcastLive({ type: 'rw:plan', id: saved?.id || '' });
    toast('✅ आज का प्लान और नोट सेव हो गया!');
    await bootstrap();
  });
  root.querySelectorAll('[data-del-plan]').forEach((b) => {
    b.addEventListener('click', async () => {
      const id = b.dataset.delPlan;
      const res = await api(`/api/rw/daily-plans/${encodeURIComponent(id)}`, { method: 'DELETE' });
      if (res.ok) {
        if (state.planForm.saved_id === id) {
          state.planForm.saved_id = '';
          state.planForm.client_key = makeKey('pln');
          state.planForm.auto_status = '';
          saveFormCache();
        }
        broadcastLive({ type: 'rw:plan_delete', id });
        toast('🗑️ प्लान हटा दिया गया');
        await bootstrap();
      } else toast(res.error || 'हटाया नहीं जा सका');
    });
  });

  // Work Done Today bindings
  root.querySelectorAll('[data-wl-emp]').forEach((b) => {
    b.addEventListener('click', () => {
      const id = b.dataset.wlEmp;
      const idx = state.workForm.worker_ids.indexOf(id);
      if (idx >= 0) state.workForm.worker_ids.splice(idx, 1);
      else state.workForm.worker_ids.push(id);
      scheduleAutoSaveWork();
      render();
    });
  });
  root.querySelector('#wl-toggle-custom')?.addEventListener('click', () => {
    state.workForm.show_custom = !state.workForm.show_custom;
    render();
    if (state.workForm.show_custom) document.getElementById('wl-custom-emp')?.focus();
  });
  root.querySelector('#wl-custom-emp')?.addEventListener('input', (e) => {
    state.workForm.custom_worker = e.target.value;
    scheduleAutoSaveWork();
  });
  root.querySelector('#wl-work-done')?.addEventListener('input', (e) => {
    state.workForm.work_done = e.target.value;
    scheduleAutoSaveWork();
  });
  root.querySelector('#work-mic')?.addEventListener('click', () => {
    startVoiceInput((txt) => {
      state.workForm.work_done = state.workForm.work_done ? `${state.workForm.work_done} ${txt}` : txt;
      scheduleAutoSaveWork();
      render();
    });
  });
  root.querySelector('#home-save-work')?.addEventListener('click', async () => {
    clearAutoTimer('work');
    const selectedWorkers = state.workers.filter((w) => state.workForm.worker_ids.includes(w.id));
    const names = selectedWorkers.map((w) => w.name);
    const custom = state.workForm.custom_worker.trim();
    if (custom) names.push(custom);
    const workDone = state.workForm.work_done.trim();
    if (!names.length) {
      toast('कृपया कारीगर का नाम चुनें या लिखें');
      return;
    }
    if (!workDone) {
      toast('आज क्या काम किया वह लिखें');
      return;
    }
    const res = await api('/api/rw/work-logs', {
      method: 'POST',
      body: {
        entry_date: state.homeDate,
        worker_ids: selectedWorkers.map((w) => w.id),
        worker_names: names,
        work_done: workDone,
        project_label: '',
        client_key: state.workForm.client_key,
        existing_id: state.workForm.saved_id || undefined,
      },
    });
    if (!res.ok) {
      toast(res.error || 'सेव नहीं हो पाया');
      return;
    }
    state.workForm = { worker_ids: [], custom_worker: '', show_custom: false, work_done: '', client_key: makeKey('wrk'), saved_id: '', auto_status: '' };
    saveFormCache();
    broadcastLive({ type: 'rw:work', id: res.item?.id || '' });
    toast('✅ आज का काम सेव हो गया!');
    await bootstrap();
  });
  root.querySelectorAll('[data-del-work]').forEach((b) => {
    b.addEventListener('click', async () => {
      const id = b.dataset.delWork;
      const res = await api(`/api/rw/work-logs/${encodeURIComponent(id)}`, { method: 'DELETE' });
      if (res.ok) {
        if (state.workForm.saved_id === id) {
          state.workForm.saved_id = '';
          state.workForm.client_key = makeKey('wrk');
          state.workForm.auto_status = '';
          saveFormCache();
        }
        broadcastLive({ type: 'rw:work_delete', id });
        toast('🗑️ काम की एंट्री हटा दी गई');
        await bootstrap();
      } else toast(res.error || 'हटाया नहीं जा सका');
    });
  });

  // MONEY IN bindings
  root.querySelectorAll('[data-in-tab]').forEach((b) => {
    b.addEventListener('click', () => { state.moneyInTab = b.dataset.inTab; render(); });
  });
  root.querySelector('#in-date')?.addEventListener('change', (e) => {
    state.inForm.entry_date = e.target.value;
    scheduleAutoSaveMoneyIn();
    render();
  });
  root.querySelectorAll('[data-src-type]').forEach((b) => {
    b.addEventListener('click', () => {
      state.inForm.sources[Number(b.dataset.srcType)].source = b.dataset.val;
      scheduleAutoSaveMoneyIn();
      render();
    });
  });
  root.querySelectorAll('[data-src-mode]').forEach((b) => {
    b.addEventListener('click', () => {
      state.inForm.sources[Number(b.dataset.srcMode)].payment_mode = b.dataset.val;
      scheduleAutoSaveMoneyIn();
      render();
    });
  });
  root.querySelectorAll('[data-src-qr]').forEach((b) => {
    b.addEventListener('click', () => {
      const src = state.inForm.sources[Number(b.dataset.srcQr)];
      openQuickQrModal({
        amount: src.amount,
        customerName: src.customer_name,
        phone: src.customer_phone,
        note: src.note || src.customer_name || 'Rudra Furniture Mart',
        onDone: (finalAmt) => {
          src.payment_mode = 'upi';
          if (finalAmt) src.amount = finalAmt;
          scheduleAutoSaveMoneyIn();
          render();
          toast('UPI पेमेंट सेट हो गया ✓');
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
      scheduleAutoSaveMoneyIn();
    });
  });
  root.querySelectorAll('[data-del-src]').forEach((b) => {
    b.addEventListener('click', () => {
      state.inForm.sources.splice(Number(b.dataset.delSrc), 1);
      scheduleAutoSaveMoneyIn();
      render();
    });
  });
  root.querySelector('#in-add-src')?.addEventListener('click', () => {
    state.inForm.sources.push({ source: 'customer_payment', customer_name: '', customer_phone: '', amount: '', payment_mode: 'cash', note: '' });
    render();
  });
  root.querySelector('#in-photo')?.addEventListener('change', async (e) => {
    const url = await uploadReceiptFile(e.target.files?.[0]);
    if (url) { state.inForm.attachments.push(url); scheduleAutoSaveMoneyIn(); render(); }
  });
  root.querySelector('#in-voice')?.addEventListener('click', () => {
    startVoiceInput((txt) => { state.inForm.voice_note = txt; scheduleAutoSaveMoneyIn(); render(); });
  });
  root.querySelector('#in-submit')?.addEventListener('click', () => {
    clearAutoTimer('inForm');
    submitEntry('money_received', state.inForm.entry_date, { sources: state.inForm.sources }, state.inForm.attachments, state.inForm.voice_note, {
      clientKey: state.inForm.client_key,
      existingId: state.inForm.saved_id,
      onSuccess: () => {
        resetInForm();
        toast('✅ पैसा आया सेव हो गया!');
      },
    });
  });

  // Customer Recovery bindings
  root.querySelector('#rec-date')?.addEventListener('change', (e) => { state.recForm.entry_date = e.target.value; scheduleAutoSaveRecovery(); render(); });
  root.querySelector('#rec-cust')?.addEventListener('change', (e) => {
    const c = state.customers.find((x) => x.id === e.target.value);
    state.recForm.customer_id = c ? c.id : '';
    state.recForm.customer_name = c ? c.name : '';
    state.recForm.customer_phone = c ? c.phone : '';
    state.recForm.order_id = '';
    state.recForm.order_label = '';
    state.recForm.previous_outstanding = c ? Number(c.outstanding) || 0 : 0;
    scheduleAutoSaveRecovery();
    render();
  });
  root.querySelector('#rec-order')?.addEventListener('change', (e) => {
    const c = state.customers.find((x) => x.id === state.recForm.customer_id);
    const o = c?.orders?.find((x) => x.id === e.target.value);
    state.recForm.order_id = o ? o.id : '';
    state.recForm.order_label = o ? `#${o.order_number}` : '';
    state.recForm.previous_outstanding = o ? Number(o.due) || 0 : (c ? Number(c.outstanding) || 0 : 0);
    scheduleAutoSaveRecovery();
    render();
  });
  root.querySelector('#rec-amt')?.addEventListener('input', (e) => {
    state.recForm.received_today = e.target.value;
    const rem = Math.max(0, Math.round(((Number(state.recForm.previous_outstanding) || 0) - (Number(e.target.value) || 0)) * 100) / 100);
    const remEl = root.querySelector('#rec-rem');
    if (remEl) remEl.textContent = money(rem);
    scheduleAutoSaveRecovery();
  });
  root.querySelector('#rec-note')?.addEventListener('input', (e) => {
    state.recForm.note = e.target.value;
    scheduleAutoSaveRecovery();
  });
  root.querySelectorAll('[data-rec-mode]').forEach((b) => {
    b.addEventListener('click', () => {
      state.recForm.payment_mode = b.dataset.recMode;
      scheduleAutoSaveRecovery();
      render();
    });
  });
  root.querySelector('#rec-show-qr')?.addEventListener('click', () => {
    const r = state.recForm;
    openQuickQrModal({
      amount: r.received_today || '',
      customerName: r.customer_name,
      phone: r.customer_phone,
      note: r.order_label ? `Order ${r.order_label}` : (r.customer_name || 'बकाया वसूली'),
      onDone: (finalAmt) => {
        r.payment_mode = 'upi';
        if (finalAmt) r.received_today = finalAmt;
        scheduleAutoSaveRecovery();
        render();
        toast('UPI पेमेंट सेट हो गया ✓');
      },
    });
  });
  root.querySelector('#rec-photo')?.addEventListener('change', async (e) => {
    const url = await uploadReceiptFile(e.target.files?.[0]);
    if (url) { state.recForm.attachments.push(url); scheduleAutoSaveRecovery(); render(); }
  });
  root.querySelector('#rec-voice')?.addEventListener('click', () => {
    startVoiceInput((txt) => { state.recForm.voice_note = txt; scheduleAutoSaveRecovery(); render(); });
  });
  root.querySelector('#rec-new-cust')?.addEventListener('click', () => {
    openModal({
      title: '+ नया ग्राहक जोड़ें',
      html: `
        <div class="rw-field"><label>ग्राहक का नाम *</label><input id="nc-name"></div>
        <div class="rw-field"><label>मोबाइल नंबर</label><input type="tel" id="nc-phone"></div>
        <div class="rw-field"><label>पुराना बकाया (₹)</label><input type="number" inputmode="decimal" id="nc-due" placeholder="₹ लिखें"></div>
        <button type="button" class="rw-btn in full" id="nc-save">✅ ग्राहक जोड़ें</button>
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
            toast('ग्राहक जुड़ गया ✓');
            render();
          } else toast(res.error || 'ग्राहक नहीं जुड़ पाया');
        });
      },
    });
  });
  root.querySelector('#rec-submit')?.addEventListener('click', () => {
    clearAutoTimer('recForm');
    submitEntry('customer_recovery', state.recForm.entry_date, state.recForm, state.recForm.attachments, state.recForm.voice_note, {
      clientKey: state.recForm.client_key,
      existingId: state.recForm.saved_id,
      onSuccess: () => {
        resetRecForm();
        toast('✅ बकाया वसूली सेव हो गई!');
      },
    });
  });

  // MONEY OUT bindings
  root.querySelectorAll('[data-out-sec]').forEach((b) => {
    b.addEventListener('click', () => {
      const k = b.dataset.outSec;
      state.outSections[k] = !state.outSections[k];
      render();
    });
  });
  root.querySelector('#out-date')?.addEventListener('change', (e) => {
    const v = e.target.value || state.today;
    state.attForm.entry_date = v;
    state.duesForm.entry_date = v;
    render();
  });

  // Collapsible Karigar Accordion Toggle (no auto-filled price — user enters amount manually)
  root.querySelectorAll('[data-w-toggle]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const idx = Number(btn.dataset.wToggle);
      const w = state.attForm.workers[idx];
      w.expanded = !w.expanded;
      render();
    });
  });

  // "+ और दें" button on a karigar who already has a saved entry today
  root.querySelectorAll('[data-w-add-again]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const w = state.attForm.workers[Number(btn.dataset.wAddAgain)];
      w.expanded = true;
      w.paid_today = '';
      w.client_key = makeKey(`att_${w.worker_id}`);
      w.saved_id = '';
      w.auto_status = '';
      render();
    });
  });

  root.querySelectorAll('[data-w-st]').forEach((b) => {
    b.addEventListener('click', () => {
      const [idxStr, st] = b.dataset.wSt.split(':');
      const idx = Number(idxStr);
      const w = state.attForm.workers[idx];
      w.attendance_status = st;
      scheduleAutoSaveWorker(idx);
      render();
    });
  });
  root.querySelectorAll('[data-w-mode]').forEach((b) => {
    b.addEventListener('click', () => {
      const [idxStr, mode] = b.dataset.wMode.split(':');
      const idx = Number(idxStr);
      state.attForm.workers[idx].payment_mode = mode;
      scheduleAutoSaveWorker(idx);
      render();
    });
  });
  root.querySelectorAll('[data-w-f]').forEach((inp) => {
    inp.addEventListener('input', () => {
      const [idxStr, field] = inp.dataset.wF.split(':');
      const idx = Number(idxStr);
      state.attForm.workers[idx][field] = inp.value;
      scheduleAutoSaveWorker(idx);
    });
  });

  // Individual Save button for EACH Karigar!
  root.querySelectorAll('[data-w-save]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const idx = Number(btn.dataset.wSave);
      const w = state.attForm.workers[idx];
      if (!w || w.saving) return;
      clearAutoTimer(`worker_${idx}`);
      w.saving = true;
      render();
      const dt = state.attForm.entry_date || state.today;
      const existing = getWorkerEntriesOnDate(w.worker_id, w.worker_name, dt);
      const ok = await submitEntry(
        'attendance_wages',
        dt,
        {
          workers: [{
            worker_id: w.worker_id,
            worker_name: w.worker_name,
            attendance_status: w.attendance_status,
            overtime_hours: Number(w.overtime_hours) || 0,
            overtime_pay: Number(w.overtime_pay) || 0,
            paid_today: Number(w.paid_today) || 0,
            payment_mode: w.payment_mode || 'cash',
          }],
        },
        [],
        '',
        {
          clientKey: w.client_key,
          existingId: w.saved_id,
          allowAdditional: existing.length > 0,
          confirmDup: existing.length > 0,
          onSuccess: () => {
            w.saving = false;
            w.expanded = false;
            w.paid_today = '';
            w.overtime_hours = '';
            w.overtime_pay = '';
            w.client_key = makeKey(`att_${w.worker_id}`);
            w.saved_id = '';
            w.auto_status = '';
            toast(`✅ ${w.worker_name} की मज़दूरी सेव हो गई!`);
          },
        }
      );
      if (!ok) {
        w.saving = false;
        render();
      }
    });
  });

  // In-Page Inline Expense Toggle & Save (replaces pop-up modal)
  root.querySelectorAll('[data-open-exp-cat]').forEach((b) => {
    b.addEventListener('click', () => {
      const code = b.dataset.openExpCat;
      clearAutoTimer('inlineExp');
      if (state.inlineExp.category_code === code) {
        resetInlineExp('');
        render();
        return;
      }
      resetInlineExp(code);
      render();
      setTimeout(() => {
        const box = document.getElementById('rw-inline-exp-box');
        const amtEl = document.getElementById('iexp-amt');
        box?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        amtEl?.focus();
      }, 40);
    });
  });
  root.querySelector('#iexp-close')?.addEventListener('click', () => {
    clearAutoTimer('inlineExp');
    resetInlineExp('');
    render();
  });
  root.querySelector('#iexp-amt')?.addEventListener('input', (e) => {
    state.inlineExp.amount = e.target.value;
    scheduleAutoSaveInlineExp();
  });
  root.querySelector('#iexp-note')?.addEventListener('input', (e) => {
    state.inlineExp.note = e.target.value;
    scheduleAutoSaveInlineExp();
  });
  root.querySelectorAll('[data-iexp-mode]').forEach((b) => {
    b.addEventListener('click', () => {
      state.inlineExp.payment_mode = b.dataset.iexpMode;
      scheduleAutoSaveInlineExp();
      render();
    });
  });
  root.querySelector('#iexp-mic')?.addEventListener('click', () => {
    startVoiceInput((txt) => {
      state.inlineExp.note = state.inlineExp.note ? `${state.inlineExp.note} ${txt}` : txt;
      scheduleAutoSaveInlineExp();
      render();
    });
  });
  root.querySelector('#iexp-photo')?.addEventListener('change', async (e) => {
    const url = await uploadReceiptFile(e.target.files?.[0]);
    if (url) {
      state.inlineExp.attachments.push(url);
      scheduleAutoSaveInlineExp();
      render();
    }
  });
  root.querySelector('#iexp-save')?.addEventListener('click', async () => {
    const ie = state.inlineExp;
    if (ie.saving) return;
    clearAutoTimer('inlineExp');
    const amt = Number(ie.amount);
    if (!(amt > 0)) {
      toast('कृपया रक़म (₹) लिखें');
      document.getElementById('iexp-amt')?.focus();
      return;
    }
    const cat = state.categories.find((c) => c.code === ie.category_code);
    ie.saving = true;
    render();
    const noteText = ie.note.trim();
    const ok = await submitEntry(
      'daily_expenses',
      state.attForm.entry_date || state.today,
      {
        expenses: [{
          category_code: ie.category_code,
          amount: amt,
          payment_mode: ie.payment_mode || 'cash',
          description: noteText,
        }],
        note: noteText,
      },
      ie.attachments,
      '',
      {
        clientKey: ie.client_key,
        existingId: ie.saved_id,
        onSuccess: () => {
          resetInlineExp('');
          toast(`✅ ${cat?.hi || 'खर्च'} (${money(amt)}) सेव हो गया!`);
        },
      }
    );
    if (!ok) {
      ie.saving = false;
      render();
    }
  });

  // Dues Paid bindings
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
    scheduleAutoSaveDues();
    render();
  });
  root.querySelector('#dues-amt')?.addEventListener('input', (e) => {
    state.duesForm.amount_paid = e.target.value;
    const rem = Math.max(0, Math.round(((Number(state.duesForm.previous_outstanding) || 0) - (Number(e.target.value) || 0)) * 100) / 100);
    const remEl = root.querySelector('#dues-rem');
    if (remEl) remEl.textContent = money(rem);
    scheduleAutoSaveDues();
  });
  root.querySelector('#dues-note')?.addEventListener('input', (e) => {
    state.duesForm.note = e.target.value;
    scheduleAutoSaveDues();
  });
  root.querySelectorAll('[data-dues-mode]').forEach((b) => {
    b.addEventListener('click', () => {
      state.duesForm.payment_mode = b.dataset.duesMode;
      scheduleAutoSaveDues();
      render();
    });
  });
  root.querySelector('#dues-photo')?.addEventListener('change', async (e) => {
    const url = await uploadReceiptFile(e.target.files?.[0]);
    if (url) { state.duesForm.attachments.push(url); scheduleAutoSaveDues(); render(); }
  });
  root.querySelector('#dues-new-cred')?.addEventListener('click', () => {
    openModal({
      title: '+ नया सप्लायर / व्यक्ति जोड़ें',
      html: `
        <div class="rw-field"><label>सप्लायर / व्यक्ति का नाम *</label><input id="cr-name"></div>
        <div class="rw-field"><label>मोबाइल नंबर</label><input type="tel" id="cr-phone"></div>
        <div class="rw-field"><label>पुराना बकाया (₹)</label><input type="number" inputmode="decimal" id="cr-due" placeholder="₹ लिखें"></div>
        <button type="button" class="rw-btn out full" id="cr-save">✅ नाम जोड़ें</button>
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
            toast('नाम जुड़ गया ✓');
            render();
          } else toast(res.error || 'नहीं जुड़ पाया');
        });
      },
    });
  });
  root.querySelector('#dues-submit')?.addEventListener('click', () => {
    clearAutoTimer('duesForm');
    submitEntry('dues_paid', state.duesForm.entry_date, state.duesForm, state.duesForm.attachments, '', {
      clientKey: state.duesForm.client_key,
      existingId: state.duesForm.saved_id,
      onSuccess: () => {
        resetDuesForm();
        toast('✅ बकाया भुगतान सेव हो गया!');
      },
    });
  });

  // HISTORY bindings
  root.querySelectorAll('[data-h-mode]').forEach((b) => {
    b.addEventListener('click', () => { state.historyMode = b.dataset.hMode; render(); });
  });
  root.querySelectorAll('[data-h-sec]').forEach((b) => {
    b.addEventListener('click', () => {
      const k = b.dataset.hSec;
      state.histSections[k] = !state.histSections[k];
      render();
    });
  });
  root.querySelectorAll('[data-h-ord-flt]').forEach((b) => {
    b.addEventListener('click', () => {
      state.histOrderFilter = b.dataset.hOrdFlt;
      render();
    });
  });
  root.querySelectorAll('[data-ord-toggle]').forEach((b) => {
    b.addEventListener('click', () => {
      const id = String(b.dataset.ordToggle || '');
      state.openOrderId = state.openOrderId === id ? '' : id;
      render();
    });
  });
  root.querySelectorAll('[data-ord-share-pay]').forEach((b) => {
    b.addEventListener('click', async (e) => {
      e.stopPropagation();
      const id = String(b.dataset.ordSharePay || '');
      const ord = (state.orders || []).find((x) => String(x.id) === id);
      const ps = await ensurePaymentSettings();
      openWhatsAppPayShare({
        phone: ord?.phone || '',
        customerName: ord?.customer_name || '',
        amount: Number(ord?.due) > 0 ? ord.due : '',
        note: ord?.order_number ? `ऑर्डर #${ord.order_number}` : (ord?.customer_name || 'रुद्र फ़र्नीचर मार्ट'),
        upiId: ps.upi_id || '',
        merchantName: ps.upi_name || 'Rudra Furniture Mart',
      });
    });
  });
  root.querySelector('#hist-date')?.addEventListener('change', (e) => { state.historyDate = e.target.value || state.today; render(); });
  root.querySelector('#hist-prev')?.addEventListener('click', () => { state.historyDate = shiftDate(state.historyDate, -1); render(); });
  root.querySelector('#hist-next')?.addEventListener('click', () => { state.historyDate = shiftDate(state.historyDate, 1); render(); });
  root.querySelector('#hist-today')?.addEventListener('click', () => { state.historyDate = state.today; render(); });

  root.querySelector('#hist-month')?.addEventListener('change', (e) => { state.historyMonth = e.target.value || state.today.slice(0, 7); render(); });
  root.querySelector('#hist-m-prev')?.addEventListener('click', () => { state.historyMonth = shiftMonth(state.historyMonth, -1); render(); });
  root.querySelector('#hist-m-next')?.addEventListener('click', () => { state.historyMonth = shiftMonth(state.historyMonth, 1); render(); });
  root.querySelector('#hist-m-now')?.addEventListener('click', () => { state.historyMonth = state.today.slice(0, 7); render(); });

  root.querySelectorAll('[data-jump-day]').forEach((b) => {
    b.addEventListener('click', () => {
      state.historyDate = b.dataset.jumpDay;
      state.historyMode = 'day';
      state.histSections.in = true;
      state.histSections.out = true;
      render();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  });

  // HISTORY / REPORTS tab switcher & order shortcuts
  root.querySelectorAll('[data-rep-tab]').forEach((b) => {
    b.addEventListener('click', () => {
      state.reportTab = b.dataset.repTab;
      render();
      window.scrollTo({ top: 0, behavior: 'instant' });
    });
  });
  root.querySelectorAll('[data-ord-open-tab]').forEach((b) => {
    b.addEventListener('click', (e) => {
      e.stopPropagation();
      state.openOrderId = String(b.dataset.ordOpenTab || '');
      state.view = 'orders';
      render();
      window.scrollTo({ top: 0, behavior: 'instant' });
    });
  });
  root.querySelectorAll('[data-h-ord-bill]').forEach((b) => {
    b.addEventListener('click', (e) => {
      e.stopPropagation();
      const ord = (state.orders || []).find((x) => String(x.id) === String(b.dataset.hOrdBill || ''));
      if (ord) openBillGeneratorModal(ord, getRwCtx());
    });
  });

  if (state.view === 'orders') {
    bindOrdersView(root, getRwCtx());
  } else if (state.view === 'history' && state.reportTab === 'analytics') {
    bindMgmtAnalyticsView(root, getRwCtx());
  } else if (state.view === 'history' && state.reportTab === 'pnl') {
    bindProfitLossView(root, getRwCtx());
  } else if (state.view === 'history' && state.reportTab === 'marketing') {
    bindMarketingView(root, getRwCtx());
  }

  // Delete attachments
  root.querySelectorAll('[data-del-att]').forEach((b) => {
    b.addEventListener('click', () => {
      const [formKey, idx] = b.dataset.delAtt.split(':');
      const target = formKey === 'in' ? state.inForm : formKey === 'rec' ? state.recForm : state.duesForm;
      target.attachments.splice(Number(idx), 1);
      render();
    });
  });
}

function render() {
  window.__rwBooted = true;
  renderTopbar();
  renderBottomNav();
  const root = document.getElementById('rw-root');
  if (!state.user) {
    renderLogin(root);
    return;
  }

  root.className = 'rw-main';
  root.innerHTML =
    state.view === 'orders' ? renderOrdersView(getRwCtx()) :
    state.view === 'money_in' ? renderMoneyIn() :
    state.view === 'money_out' ? renderMoneyOut() :
    state.view === 'history' ? renderHistory() :
    renderHome();

  bindEvents(root);
}

// Init
async function init() {
  document.documentElement.lang = getLang();
  if (window.__rwInstallPrompt) state.installPrompt = window.__rwInstallPrompt;
  window.addEventListener('rw-install-ready', () => {
    state.installPrompt = window.__rwInstallPrompt;
    render();
  });
  window.addEventListener('rw-install-done', () => {
    state.installPrompt = null;
    render();
  });
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    state.installPrompt = e;
    window.__rwInstallPrompt = e;
    render();
  });
  window.addEventListener('appinstalled', () => {
    state.installPrompt = null;
    window.__rwInstallPrompt = null;
    render();
  });
  window.addEventListener('online', () => {
    if (getDrafts().length > 0 && state.user) toast('इंटरनेट आ गया — ड्राफ़्ट भेज सकते हैं');
    rwLiveChannel?.reconnect?.();
    if (state.user) scheduleLiveSync(200, { refreshAnalytics: true });
    render();
  });
  window.addEventListener('offline', () => render());
  window.addEventListener('focus', () => {
    if (state.user && navigator.onLine) {
      scheduleLiveSync(200, { refreshAnalytics: true });
    }
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && state.user) {
      rwLiveChannel?.reconnect?.();
      scheduleLiveSync(150, { refreshAnalytics: true });
    }
  });
  document.addEventListener('focusout', () => {
    if (pendingRenderAfterEdit && !isUserBusyEditing() && state.user) {
      setTimeout(() => {
        if (pendingRenderAfterEdit && !isUserBusyEditing() && state.user) {
          pendingRenderAfterEdit = false;
          render();
          if (state.view === 'history' && state.reportTab === 'analytics' && state.mgmtAn?._dirty) {
            state.mgmtAn._dirty = false;
            ensureMgmtAnalyticsData(getRwCtx(), { force: true }).catch(() => {});
          }
        }
      }, 150);
    }
  });
  if (!livePollTimer) {
    livePollTimer = setInterval(() => {
      if (document.visibilityState === 'visible' && state.user && navigator.onLine && !isUserBusyEditing()) {
        scheduleLiveSync(50, { refreshAnalytics: true });
      }
    }, 15000);
  }

  // Render immediately: an auth/network stall must never leave the installed app blank.
  render();
  try {
    const sessionResult = await Promise.race([
      sb.auth.getSession(),
      new Promise((_, reject) => setTimeout(() => reject(new Error('AUTH_TIMEOUT')), 12000)),
    ]);
    const session = sessionResult?.data?.session;
    if (session) {
      state.session = session;
      state.token = session.access_token;
      ensureLoginAt('works');
      ensureWorksSessionKeeper();
      const loaded = await Promise.race([
        bootstrap(),
        new Promise((_, reject) => setTimeout(() => reject(new Error('BOOTSTRAP_TIMEOUT')), 15000)),
      ]);
      if (!loaded) render();
    }
  } catch (error) {
    console.warn('RUDRA WORKS startup kept session:', error);
    const cached = getCachedUser('works');
    if (cached && state.session) {
      state.user = cached;
      ensureWorksSessionKeeper();
      ensureWorksScreenLock().checkOnBoot();
      ensureLiveChannel();
      toast('📵 नेटवर्क धीमा है — लॉग इन सुरक्षित है');
      render();
    } else {
      state.loginError = 'डेटा लोड नहीं हो पाया। इंटरनेट जाँचें और दोबारा कोशिश करें।';
      render();
    }
  }
}

init();
