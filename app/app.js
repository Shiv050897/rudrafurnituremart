// Rudra Management — the team's phone app (installable from rudrafurnituremart.com/app/).
// Home, attendance, cash book, orders/enquiries/payments, wages, monthly summary, workers.
// Attendance, daily cash book, wages and a monthly summary for a small workshop.
// Data lives in Supabase tables shop_workers, shop_attendance, shop_worker_payments, shop_cashbook.
// Only signed-in admin/staff can read or write them (enforced by database policies).
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.119.0';
import { toCSV, toXLSX, saveFile } from './export.js?v=1';
import { createProjectModule } from './projects.js?v=3';
import { createInventoryPlus } from './inventory-plus.js?v=1';
import { createAnalyticsModule } from './analytics.js?v=2';
import { buildReceipt } from './receipt.js?v=1';
import { createKhataModule, makeCustomerId, extractCustomerId, stripCustomerIdTag, upsertCustomerIdTag } from './khata.js?v=2';
import { createRwApprovalsModule } from './rw-approvals.js?v=7';
import { isTaggedRwPlan, publishOrdersMirror, broadcastRwCrossTab } from '../shared/rw-live.js?v=8';
import {
  fetchCapital,
  normalizeCapital,
  computeCapitalMetrics,
  buildCapitalBannerHtml,
  mountCapitalManager,
} from '../shared/capital.js?v=1';
import { fetchGstStore, buildGstLiabilityBannerHtml } from '../shared/gst.js?v=1';
import {
  createSessionKeeper,
  recordLoginAt,
  ensureLoginAt,
  getLoginAt,
  saveCachedUser,
  getCachedUser,
  clearSessionMeta,
  formatForceLogoutMessage,
} from '../shared/session-guard.js?v=1';
import { createScreenLock, clearScreenLockForUser } from '../shared/screen-lock.js?v=1';
import { getQuickPayUrl, openWhatsAppPayShare, copyQuickPayLink, shareQuickPayNative } from '../shared/pay-share.js?v=2';

const MGMT_AUTH_KEY = 'rfm-auth-management';
const supabase = createClient('https://txueuktoagvcidwdxjxe.supabase.co', 'sb_publishable_cgK84vg1sY7R1TOxGfsYjw_02uy6ulI', {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    storageKey: MGMT_AUTH_KEY,
  },
});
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
const ORDER_INCOME_CAT = 'बिक्री / ऑर्डर पैसा';
const CATS = {
  in: [
    ['🛋️', ORDER_INCOME_CAT, 'Product sale, advance, installment or balance'],
    ['🔧', 'मरम्मत का काम', 'Repair work'],
    ['➕', 'अन्य आमदनी', 'Other income'],
  ],
  out: [['🪵', 'लकड़ी / प्लाई', 'Wood / ply'], ['🔩', 'हार्डवेयर / कील-पेंच', 'Hardware'], ['🎨', 'पॉलिश / पेंट', 'Polish / paint'], ['🧵', 'फोम / कपड़ा', 'Foam / cloth'], ['🚚', 'ढुलाई / डीज़ल', 'Transport'], ['💡', 'बिजली', 'Electricity'], ['🏠', 'किराया', 'Rent'], ['🛠️', 'औज़ार / मशीन मरम्मत', 'Tools / repair'], ['☕', 'चाय-नाश्ता', 'Tea / snacks'], ['👪', 'घर ख़र्च (एडमिन)', 'Admin home use'], ['➖', 'अन्य ख़र्च', 'Other expense']],
};
const CAT_OUT_GROUPS = [
  { id: 'daily', icon: '⭐', hi: 'रोज़ के', en: 'Daily', defaults: ['चाय-नाश्ता', 'लकड़ी / प्लाई', 'हार्डवेयर / कील-पेंच', 'ढुलाई / डीज़ल'] },
  { id: 'mat', icon: '🪵', hi: 'माल', en: 'Material', keys: ['लकड़ी / प्लाई', 'हार्डवेयर / कील-पेंच', 'पॉलिश / पेंट', 'फोम / कपड़ा'] },
  { id: 'shop', icon: '🏪', hi: 'दुकान', en: 'Shop', keys: ['चाय-नाश्ता', 'ढुलाई / डीज़ल', 'औज़ार / मशीन मरम्मत', 'बिजली', 'किराया'] },
  { id: 'other', icon: '🏠', hi: 'घर/अन्य', en: 'Other', keys: ['घर ख़र्च (एडमिन)', 'अन्य ख़र्च'] },
];
let cashOutGroup = 'daily';
const QUICK = [100, 500, 1000, 2000, 5000, 10000];
let cashMode = 'cash';

let workers = [];
let attDir = 'in';
let payKind = 'wage';

function toast(text) { const t = $('#toast'); t.textContent = text; t.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('show'), 1800); }
function msg(sel, text, ok) { const n = $(sel); n.textContent = text; n.className = 'msg ' + (ok ? 'ok' : 'bad'); }
function friendly(error) {
  const m = String(error?.message || error || '');
  if (/^(🎟️|🤝|🎁|🧾)/u.test(m)) return m;
  if (/row-level security|permission|Not authorized/i.test(m)) return 'अनुमति नहीं है। कंपनी के खाते से लॉग इन करें।';
  if (/phone/i.test(m)) return 'मोबाइल नंबर 10 अंकों का होना चाहिए।';
  if (/foreign key|violates.*restrict/i.test(m)) return 'इस कारीगर के भुगतान दर्ज हैं, इसलिए हटा नहीं सकते। “अभी काम कर रहा है” का निशान हटा दें।';
  if (/check constraint|violates|invalid input/i.test(m)) return 'सेव नहीं हुआ — कोई जानकारी सही नहीं है। नाम, मोबाइल, पता और दाम देखें। / Some detail is not valid — check name, mobile, address and price.';
  return 'सेव नहीं हुआ। इंटरनेट देखें और दोबारा कोशिश करें।';
}

// ---------- login ----------
let started = false;
let myRole = 'staff', myEmail = '', myUserId = '';
let mgmtSessionKeeper = null;
let mgmtScreenLock = null;
let mgmtManualLogout = false;
const ROLE_NAME = { admin: '👑 एडमिन / Admin', staff: '👔 MD', senior_carpenter: '🔨 Rudra Chief' };
const isOwner = () => myRole === 'admin';

function updateMgmtScreenLockUi(enabled) {
  const st = $('#sl-status');
  const openBtn = $('#sl-open-btn');
  const nowBtn = $('#sl-lock-now-btn');
  if (st) {
    st.textContent = enabled ? '✅ स्क्रीन पासवर्ड चालू · ON' : '⚪ अभी बंद है · OFF';
    st.style.color = enabled ? '#166534' : '#6B7280';
  }
  if (openBtn) {
    openBtn.textContent = enabled ? '⚙️ पासवर्ड बदलें / बंद करें · Settings' : '🔒 स्क्रीन पासवर्ड लगाएँ · Set Password';
  }
  if (nowBtn) nowBtn.hidden = !enabled;
}

async function mgmtForceSignOutNoConfirm() {
  const oldUid = myUserId || '';
  mgmtManualLogout = true;
  try { mgmtScreenLock?.unlockAndClear?.(oldUid); } catch { /* ignore */ }
  if (oldUid) clearScreenLockForUser('app', oldUid);
  try { if (remTimer) clearInterval(remTimer); } catch { /* ignore */ }
  try { mgmtSessionKeeper?.destroy?.(); } catch { /* ignore */ }
  mgmtSessionKeeper = null;
  try { _rwApprovalsMod?.stopLive?.(); } catch { /* ignore */ }
  try { await supabase.auth.signOut({ scope: 'local' }); } catch { /* ignore */ }
  try { localStorage.removeItem(MGMT_AUTH_KEY); sessionStorage.clear(); } catch { /* ignore */ }
  clearSessionMeta('app');
  myUserId = '';
  location.replace(location.pathname);
}

function ensureMgmtScreenLock() {
  if (mgmtScreenLock) return mgmtScreenLock;
  mgmtScreenLock = createScreenLock({
    appKey: 'app',
    appTitle: 'Rudra Management',
    iconUrl: 'icon-192.png?v=3',
    getUser: () => (myUserId ? { id: myUserId, email: myEmail, name: myEmail } : null),
    onForgotLogout: mgmtForceSignOutNoConfirm,
    onChange: updateMgmtScreenLockUi,
    toast,
  });
  return mgmtScreenLock;
}

async function performMgmtForceLogout(res) {
  const oldUid = myUserId || '';
  mgmtManualLogout = true;
  try { mgmtScreenLock?.unlockAndClear?.(oldUid); } catch { /* ignore */ }
  if (oldUid) clearScreenLockForUser('app', oldUid);
  try { if (remTimer) clearInterval(remTimer); } catch { /* ignore */ }
  try { mgmtSessionKeeper?.destroy?.(); } catch { /* ignore */ }
  mgmtSessionKeeper = null;
  try { _rwApprovalsMod?.stopLive?.(); } catch { /* ignore */ }
  try { await supabase.auth.signOut({ scope: 'local' }); } catch { /* ignore */ }
  try { localStorage.removeItem(MGMT_AUTH_KEY); } catch { /* ignore */ }
  clearSessionMeta('app');
  myUserId = '';
  const msgText = formatForceLogoutMessage(res);
  toast(msgText);
  lock(msgText);
  mgmtManualLogout = false;
}

function ensureMgmtSessionKeeper() {
  if (mgmtSessionKeeper) return;
  mgmtSessionKeeper = createSessionKeeper(supabase, {
    appKey: 'app',
    getContext: () => ({
      userId: myUserId,
      email: myEmail,
      role: myRole,
      loginAt: getLoginAt('app'),
    }),
    onForceLogout: (res) => performMgmtForceLogout(res),
  });
}

async function start() {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) {
    // Only show login screen if there truly is no persisted session.
    return lock('दुकान का ऐप खोलने के लिए लॉग इन करें। / Log in to open the shop app.');
  }
  let role = null;
  let roleErr = null;
  try {
    const r = await supabase.from('admin_users').select('role').eq('user_id', session.user.id).maybeSingle();
    role = r.data || null;
    roleErr = r.error || null;
  } catch (e) {
    roleErr = e;
  }
  // Never auto-logout on transient network/offline error — fall back to last verified cached role!
  if (roleErr || (!role && navigator.onLine === false)) {
    const cached = getCachedUser('app');
    if (cached && cached.id === session.user.id && ['admin', 'staff'].includes(cached.role)) {
      role = { role: cached.role };
    } else if (roleErr) {
      toast('📵 नेटवर्क धीमा है — फिर कोशिश हो रही है');
      return;
    }
  }
  if (!role || !['admin', 'staff', 'senior_carpenter'].includes(role.role)) {
    mgmtManualLogout = true;
    try { await supabase.auth.signOut({ scope: 'local' }); } catch { /* ignore */ }
    try { localStorage.removeItem(MGMT_AUTH_KEY); } catch { /* ignore */ }
    clearSessionMeta('app');
    mgmtManualLogout = false;
    return lock('इस खाते को अनुमति नहीं है। एडमिन से बात करें। / This account is not allowed.');
  }
  if (role.role === 'senior_carpenter') {
    mgmtManualLogout = true;
    try { await supabase.auth.signOut({ scope: 'local' }); } catch { /* ignore */ }
    try { localStorage.removeItem(MGMT_AUTH_KEY); } catch { /* ignore */ }
    clearSessionMeta('app');
    mgmtManualLogout = false;
    return lock(
      'यह केवल MD और एडमिन का Rudra Management ऐप है। Rudra Chief अपने अलग RUDRA WORKS ऐप से लॉग इन करें। / This app is only for MD & Admin. Rudra Chief must use the separate RUDRA WORKS app.',
      { wrongAppUrl: '/works/', wrongAppLabel: '🛠️ RUDRA WORKS ऐप खोलें (/works/)' }
    );
  }
  $('#locked').hidden = true; $('#app').hidden = false; document.body.classList.add('signed-in');
  myRole = role.role; myEmail = session.user.email; myUserId = session.user.id;
  ensureLoginAt('app');
  saveCachedUser('app', { id: myUserId, email: myEmail, role: myRole, isManager: true, isAdmin: myRole === 'admin' });
  ensureMgmtSessionKeeper();
  ensureMgmtScreenLock().checkOnBoot();
  updateMgmtScreenLockUi(Boolean(mgmtScreenLock?.isEnabled?.()));
  mgmtSessionKeeper?.verifyNow?.();
  document.body.classList.toggle('role-owner', myRole === 'admin');
  document.body.classList.toggle('role-carp', false);
  $('#who').textContent = '👤 ' + session.user.email + ' · ' + ROLE_NAME[myRole];
  $('#team-card').hidden = myRole !== 'admin';
  if (!started) { started = true; setupForms(); }
  if (myRole !== 'senior_carpenter') {
    await loadWorkers();
    fetchCapital(supabase).then((c) => {
      capitalState = c;
      if (currentTab === 'month') loadMonth();
    }).catch(() => {});
    fetchGstStore(supabase).then((g) => {
      gstComplianceState = g;
      if (currentTab === 'month') loadMonth();
    }).catch(() => {});
  }
  $('#bell').hidden = false; startReminderWatch();
  if (myRole !== 'senior_carpenter') {
    getRwApprovalsMod().startLive();
    scheduleOrdersMirrorSync(true, 1200);
  }
  const initialTab = (location.hash || (myRole === 'senior_carpenter' ? '#work' : '#home')).slice(1);
  initBackTrap(initialTab);
  showTab(initialTab);
}
function lock(text, opts = {}) {
  document.body.classList.remove('signed-in');
  closeMenu();
  $('#locked-msg').textContent = text;
  const link = $('#locked-app-link');
  if (link) {
    if (opts.wrongAppUrl) {
      link.href = opts.wrongAppUrl;
      link.textContent = opts.wrongAppLabel || 'सही ऐप खोलें';
      link.hidden = false;
    } else {
      link.hidden = true;
    }
  }
  $('#locked').hidden = false;
  $('#app').hidden = true;
}
$('#login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.target; const email = f.email.value.trim(); const password = f.password.value;
  if (!email) { msg('#login-msg', 'ईमेल लिखें। / Enter email.'); f.email.focus(); return; }
  if (!password) { msg('#login-msg', 'पासवर्ड लिखें। / Enter password.'); f.password.focus(); return; }
  const btn = f.querySelector('[type=submit]'); btn.disabled = true; msg('#login-msg', 'रुकिए… / Please wait…', true);
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  btn.disabled = false; f.password.value = '';
  if (error) { msg('#login-msg', /invalid/i.test(error.message) ? 'ईमेल या पासवर्ड ग़लत है। / Wrong email or password.' : 'लॉग इन नहीं हुआ, इंटरनेट देखें। / Could not log in.'); return; }
  msg('#login-msg', '');
  recordLoginAt('app');
  start();
});
// Log out: works even without internet. Stops this phone's notifications for this person, clears the saved login, reloads.
async function logOut() {
  if (!confirm('बाहर निकलें? / Log out?')) return;
  const oldUid = myUserId || '';
  mgmtManualLogout = true;
  try { mgmtScreenLock?.unlockAndClear?.(oldUid); } catch { /* ignore */ }
  if (oldUid) clearScreenLockForUser('app', oldUid);
  try { if (remTimer) clearInterval(remTimer); } catch { /* ignore */ }
  try { mgmtSessionKeeper?.destroy?.(); } catch { /* ignore */ }
  mgmtSessionKeeper = null;
  try { _rwApprovalsMod?.stopLive?.(); } catch { /* ignore */ }
  try {
    const reg = await navigator.serviceWorker?.getRegistration(); const sub = await reg?.pushManager?.getSubscription();
    if (sub) { await supabase.from('push_subscriptions').delete().eq('endpoint', sub.endpoint); await sub.unsubscribe(); }
  } catch { /* ignore */ }
  try { await supabase.auth.signOut({ scope: 'local' }); } catch { /* ignore */ }
  try { localStorage.removeItem(MGMT_AUTH_KEY); sessionStorage.clear(); } catch { /* ignore */ }
  clearSessionMeta('app');
  location.replace(location.pathname);
}
document.querySelectorAll('#logout, [data-logout]').forEach((b) => b.addEventListener('click', logOut));
document.querySelectorAll('[data-screen-lock], #sl-open-btn').forEach((b) => b.addEventListener('click', () => {
  closeMenu();
  ensureMgmtScreenLock().openSettings();
}));
$('#sl-lock-now-btn')?.addEventListener('click', () => {
  closeMenu();
  ensureMgmtScreenLock().lock();
});
// Do NOT auto-lock on background refresh glitches; only lock on explicit logout or Admin force-logout!
supabase.auth.onAuthStateChange((event) => {
  if (event === 'SIGNED_OUT' && mgmtManualLogout) {
    lock('दोबारा लॉग इन करें। / Please log in again.');
  }
});

// ---------- side menu (all functions) ----------
function openMenu() { pushBackStep('menu'); $('#side').classList.add('open'); $('#side-scrim').hidden = false; $('#menu-open').setAttribute('aria-expanded', 'true'); }
function closeMenu() { $('#side')?.classList.remove('open'); if ($('#side-scrim')) $('#side-scrim').hidden = true; $('#menu-open')?.setAttribute('aria-expanded', 'false'); }
$('#menu-open').addEventListener('click', openMenu);
$('#menu-close').addEventListener('click', closeMenu);
$('#side-scrim').addEventListener('click', closeMenu);
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    if (_analyticsMod?.closeAny?.()) return;
    closeMenu();
  }
});

// ---------- tabs & global back navigation ----------
let _projectsMod = null;
function getProjectsMod() {
  if (!_projectsMod) {
    _projectsMod = createProjectModule({
      supabase, $, esc, rupee, toast, friendly, isOwner,
      getWorkers: () => workers,
      editOrder, openRecord, showTab, callBtns, MODE,
    });
  }
  return _projectsMod;
}

let _analyticsMod = null;
function openWagesFor({ mode = 'month', date = null, from = null, to = null, workerId = '' } = {}) {
  wageMode = mode;
  if (mode === 'day' && date && $('#wage-day')) $('#wage-day').value = date;
  if (mode === 'month' && date && $('#wage-month')) $('#wage-month').value = String(date).slice(0, 7);
  if (mode === 'range') {
    if (from && $('#wage-from')) $('#wage-from').value = from;
    if (to && $('#wage-to')) $('#wage-to').value = to;
  }
  syncWageFilterUI();
  if ($('#wage-worker-filter')) $('#wage-worker-filter').value = workerId || '';
  showTab('wage');
}
let capitalState = normalizeCapital(null);
let gstComplianceState = null;
let capitalMgr = null;

function getAnalyticsMod() {
  if (!_analyticsMod) {
    _analyticsMod = createAnalyticsModule({
      supabase, $, esc, rupee, toast, friendly,
      getWorkers: () => workers,
      getCapital: () => capitalState,
      isAdmin: () => myRole === 'admin',
      editOrder, showTab,
      todayISO, monthISO, monthStart, monthEnd, hiDate,
      DAY_HI, MODE, MODE_ICON, KIND, STEP, ORDER_STEPS, PAYST,
      wageForAtt, workerWageForAtt, isContractWorker, baseWorkType, parseContractJob, isStatusLog,
      openWagesFor,
    });
  }
  return _analyticsMod;
}

let _khataMod = null;
function getKhataMod() {
  if (!_khataMod) {
    _khataMod = createKhataModule({
      supabase, $, esc, rupee, hiDate, todayISO, toast, msg, friendly,
      isOwner, showTab, startFreshOrderForCustomer, editOrder,
    });
  }
  return _khataMod;
}

let _rwApprovalsMod = null;
let _rwPendingCount = 0;
let _liveTabTimer = null;
let _liveTabBusy = false;

let _mirrorSyncTimer = null;
let _mirrorSyncBusy = false;
let _mirrorLastAt = 0;

function scheduleOrdersMirrorSync(force = false, delayMs = 900) {
  if (myRole === 'senior_carpenter' || !['admin', 'staff'].includes(myRole)) return;
  if (!navigator.onLine) return;
  clearTimeout(_mirrorSyncTimer);
  _mirrorSyncTimer = setTimeout(async () => {
    if (_mirrorSyncBusy) return;
    if (!force && Date.now() - _mirrorLastAt < 12000) return;
    _mirrorSyncBusy = true;
    try {
      const res = await publishOrdersMirror(supabase, { limit: 500 });
      if (res?.ok) {
        _mirrorLastAt = Date.now();
      }
    } catch { /* non-blocking background mirror sync */ }
    finally {
      _mirrorSyncBusy = false;
    }
  }, delayMs);
}

function broadcastMgmtLive(entity, extra = {}) {
  try {
    _rwApprovalsMod?.broadcast?.({
      type: 'rw:data',
      entity,
      source: 'app',
      ...extra,
    });
  } catch { /* non-blocking */ }
  if (['orders', 'payments', 'bills', 'all'].includes(entity)) {
    scheduleOrdersMirrorSync(true, 500);
  }
}

function isMgmtBusyEditing() {
  const ae = document.activeElement;
  if (ae && (ae.tagName === 'INPUT' || ae.tagName === 'TEXTAREA' || ae.tagName === 'SELECT')) return true;
  if (document.querySelector('.sheet:not([hidden])')) return true;
  const prjWs = $('#prj-workspace');
  if (prjWs && !prjWs.hidden) return true;
  const wpv = $('#worker-profile-view');
  if (wpv && !wpv.hidden) return true;
  return false;
}

function scheduleMgmtLiveRefresh(ev) {
  if (!started || $('#app')?.hidden) return;
  const tEv = ev?.type || '';
  if (tEv === 'rw:force_logout' || tEv === 'db_force_logout') {
    mgmtSessionKeeper?.verifyNow?.();
    return;
  }
  if (tEv === 'rw:capital' || tEv === 'db_capital') {
    fetchCapital(supabase).then((c) => {
      capitalState = c;
      if (capitalMgr) capitalMgr.setCapital(c);
      if (currentTab === 'month') loadMonth();
      else if (currentTab === 'home') loadHome();
    }).catch(() => {});
    return;
  }
  if (tEv === 'rw:gst' || tEv === 'db_gst') {
    fetchGstStore(supabase).then((g) => {
      gstComplianceState = g;
      if (currentTab === 'month') loadMonth();
      else if (currentTab === 'gst') loadGst();
    }).catch(() => {});
    return;
  }
  const ent = ev?.entity || '';
  const isPoll = Boolean(ev?.poll);
  const allMatch = tEv === 'refresh' || ent === 'all';
  const match = (...keys) => allMatch || keys.includes(tEv) || keys.includes(ent);

  clearTimeout(_liveTabTimer);
  _liveTabTimer = setTimeout(async () => {
    if (_liveTabBusy || isMgmtBusyEditing() || !navigator.onLine) return;
    _liveTabBusy = true;
    try {
      if (match('db_orders', 'db_order_items', 'db_payments', 'db_bills', 'db_inquiries', 'orders', 'payments', 'bills')) {
        if (currentTab === 'orders') await loadOrders();
        else if (currentTab === 'bills') await loadBills();
        else if (!isPoll) loadOrdersBadges();
        if (!isPoll && match('db_orders', 'db_order_items', 'db_payments', 'db_bills')) {
          scheduleOrdersMirrorSync(false, 1200);
        }
      }
      if (match('db_cashbook', 'db_orders', 'db_payments', 'cashbook', 'orders', 'payments', 'rw:decision')) {
        if (currentTab === 'cash') await loadCash();
      }
      if (match('db_attendance', 'db_workers', 'attendance', 'workers', 'rw:decision')) {
        if (currentTab === 'att') await loadAttendance();
      }
      if (match('db_worker_payments', 'db_attendance', 'db_workers', 'wages', 'attendance', 'workers')) {
        if (currentTab === 'wage') await loadWages();
      }
      if (match('db_workers', 'workers')) {
        if (currentTab === 'workers') await loadWorkers().then(() => renderWorkers());
        else if (!isPoll) loadWorkers().catch(() => {});
      }
      if (match('db_dues', 'db_orders', 'db_payments', 'dues', 'orders', 'payments')) {
        if (currentTab === 'khata') await getKhataMod().loadKhata();
      }
      if (currentTab === 'home' && !isPoll) {
        await loadHome();
      } else if (currentTab === 'home' && isPoll) {
        await loadHome();
      } else if (currentTab === 'month' && !isPoll && match('db_cashbook', 'db_worker_payments', 'db_attendance', 'db_orders', 'db_payments', 'cashbook', 'wages', 'attendance', 'orders', 'payments')) {
        await loadMonth();
      } else if (currentTab === 'kpi' && !isPoll && match('db_attendance', 'db_work_log', 'db_workers', 'attendance', 'work_log', 'workers')) {
        await loadKpi();
      }

      // Refresh the currently open operational module when another app changes it.
      // The database remains the source of truth; these handlers only re-fetch rows.
      if (match('db_projects') && currentTab === 'projects') {
        await getProjectsMod().loadProjects();
      }
      if (match('db_inventory', 'db_suppliers') && currentTab === 'inv') {
        await loadInv();
      }
      if (match('db_work_assignments') && ['tasks', 'mytasks'].includes(currentTab)) {
        if (currentTab === 'tasks') await loadTasks();
        else await loadMyTasks();
      }
      if (match('db_customers') && currentTab === 'custs') {
        await loadCusts();
      }
      if (match('db_day_plans') && currentTab === 'plan') {
        await loadPlan();
      }
      if (match('db_work_log') && currentTab === 'daywork') {
        await loadDayWork();
      }
      if (match('db_reminders', 'db_alerts') && currentTab === 'remind') {
        await loadRemind();
      }
      if (match('db_settings', 'db_content') && currentTab === 'sync') {
        await loadSync();
      }
      if (match('db_accounting') && currentTab === 'accounts') {
        await loadAccounts();
      }
    } catch {
      // non-blocking background refresh
    } finally {
      _liveTabBusy = false;
    }
  }, isPoll ? 150 : 450);
}

function getRwApprovalsMod() {
  if (!_rwApprovalsMod) {
    _rwApprovalsMod = createRwApprovalsModule({
      supabase, $, esc, rupee, toast,
      getWorkers: () => workers,
      onLiveEvent: (ev) => scheduleMgmtLiveRefresh(ev),
      onDataApproved: () => {
        broadcastMgmtLive('all', { reason: 'approval' });
        if (currentTab === 'home') loadHome();
        if (currentTab === 'cash') loadCash();
        if (currentTab === 'att') loadAttendance();
        if (currentTab === 'wage') loadWages();
        if (currentTab === 'orders') loadOrders();
        if (currentTab === 'khata') getKhataMod().loadKhata();
      },
      onPendingCount: (n) => {
        const changed = n !== _rwPendingCount;
        _rwPendingCount = n;
        if (changed && currentTab === 'home') loadHome();
      },
    });
  }
  return _rwApprovalsMod;
}

const loaders = { rwapprove: () => getRwApprovalsMod().load(), khata: () => getKhataMod().loadKhata(), projects: () => getProjectsMod().loadProjects(), plan: loadPlan, inv: loadInv, refer: loadRefer, sync: loadSync, custs: loadCusts, daywork: loadDayWork, remind: loadRemind, order: openOrderForm, tasks: loadTasks, kpi: loadKpi, report: loadReport, mytasks: loadMyTasks, myearn: loadMyEarn, bills: loadBills, recv: loadRecv, accounts: loadAccounts, gst: loadGst, work: loadWork, watt: loadWatt, history: () => loadHistory(true), bin: loadBin, export: loadExport, more: loadTeam, home: loadHome, att: loadAttendance, cash: loadCash, orders: loadOrders, wage: loadWages, month: loadMonth, workers: () => { if (!pendingWorkerProfileId) closeWorkerProfile(true); renderWorkers(); } };
const UNDER_MORE = ['rwapprove', 'khata', 'projects', 'plan', 'inv', 'refer', 'sync', 'custs', 'daywork', 'remind', 'more', 'wage', 'month', 'workers', 'export', 'history', 'bin', 'gst', 'accounts', 'bills', 'order', 'tasks', 'kpi', 'report', 'myearn'];
const CARP_TABS = ['projects', 'work', 'mytasks', 'watt', 'recv', 'myearn', 'remind', 'refer', 'inv', 'plan', 'more'];
const navStack = [];
let currentTab = null;
let backTrapArmed = false;
let handlingPopBack = false;
let lastExitPromptAt = 0;
const defaultHomeTab = () => (myRole === 'senior_carpenter' ? 'work' : 'home');

function guardUrl(tab) {
  return location.pathname + location.search + '#' + (tab || currentTab || defaultHomeTab());
}
function pushBackStep(kind, tab) {
  if (!backTrapArmed || $('#app')?.hidden || handlingPopBack) return;
  try {
    const t = tab || currentTab || defaultHomeTab();
    history.pushState({ rfmGuard: true, kind, tab: t, ts: Date.now() }, '', guardUrl(t));
  } catch { /* ignore history restrictions */ }
}
function initBackTrap(initialTab) {
  if (backTrapArmed) return;
  backTrapArmed = true;
  try {
    const tab = initialTab || defaultHomeTab();
    history.replaceState({ rfmRoot: true }, '', location.pathname + location.search);
    history.pushState({ rfmGuard: true, kind: 'init', tab }, '', guardUrl(tab));
  } catch { /* ignore history restrictions */ }
}
function ensureBackGuard() {
  if (!backTrapArmed || $('#app')?.hidden) return;
  try {
    if (!history.state?.rfmGuard) {
      history.pushState({ rfmGuard: true, kind: 'gesture', tab: currentTab || defaultHomeTab() }, '', guardUrl());
    }
  } catch { /* ignore */ }
}
// Arm guard on user gestures so Android Chrome always honours hardware Back even on the first screen
document.addEventListener('pointerdown', ensureBackGuard, { passive: true, capture: true });

// Automatically push a real gestured history entry whenever any .sheet modal or #prj-workspace opens
const modalBackObserver = new MutationObserver((mutations) => {
  for (const m of mutations) {
    if (m.type === 'attributes' && m.attributeName === 'hidden') {
      const el = m.target;
      if (!el.hidden) pushBackStep('overlay');
    }
  }
});
document.querySelectorAll('.sheet, #prj-workspace').forEach((el) => {
  modalBackObserver.observe(el, { attributes: true, attributeFilter: ['hidden'] });
});

function closeAnyOpenSheet() {
  if (_analyticsMod?.closeAny?.()) return true;
  const openSheets = [...document.querySelectorAll('.sheet:not([hidden])')];
  if (openSheets.length) {
    openSheets[openSheets.length - 1].hidden = true;
    return true;
  }
  return false;
}

function goBack() {
  if (closeAnyOpenSheet()) return true;
  if ($('#side')?.classList.contains('open')) {
    closeMenu();
    return true;
  }
  if (currentTab === 'projects' && $('#prj-workspace') && !$('#prj-workspace').hidden) {
    $('#prj-ws-back')?.click();
    return true;
  }
  if (currentTab === 'workers' && $('#worker-profile-view') && !$('#worker-profile-view').hidden) {
    closeWorkerProfile();
    return true;
  }
  const home = defaultHomeTab();
  while (navStack.length) {
    const prev = navStack.pop();
    if (prev && prev !== currentTab) {
      showTab(prev, { fromBack: true });
      return true;
    }
  }
  if (currentTab && currentTab !== home) {
    showTab(home, { fromBack: true });
    return true;
  }
  return false;
}

window.addEventListener('popstate', () => {
  if (!backTrapArmed || $('#app')?.hidden) return;
  handlingPopBack = true;
  setTimeout(() => { handlingPopBack = false; }, 60);

  const navigatedBack = goBack();
  if (navigatedBack) {
    lastExitPromptAt = 0;
    // Keep at least one guard state above rfmRoot so the next Back press stays inside the app
    if (!history.state?.rfmGuard) {
      try { history.pushState({ rfmGuard: true, kind: 'rearm', tab: currentTab || defaultHomeTab() }, '', guardUrl()); } catch { /* ignore */ }
    }
    return;
  }

  // Already on Home with nothing open: require a quick second Back press to exit the PWA
  const now = Date.now();
  if (now - lastExitPromptAt < 2500) {
    lastExitPromptAt = 0;
    backTrapArmed = false;
    history.back();
    return;
  }
  lastExitPromptAt = now;
  toast('बाहर जाने के लिए फिर से Back दबाएँ · Press Back again to exit');
  try { history.pushState({ rfmGuard: true, kind: 'exit-guard', tab: currentTab || defaultHomeTab() }, '', guardUrl()); } catch { /* ignore */ }
});

function syncBackBtn() { /* Hardware mobile Back button handles navigation */ }

function showTab(name, { fromBack = false } = {}) {
  const home = defaultHomeTab();
  if (!document.getElementById('tab-' + name)) name = home;
  if (myRole === 'senior_carpenter' && !CARP_TABS.includes(name)) name = 'work';
  if (!isOwner() && ['history', 'bin', 'gst', 'accounts'].includes(name)) name = 'more';
  const prevTab = currentTab;
  if (!fromBack && prevTab && prevTab !== name) {
    if (navStack[navStack.length - 1] !== prevTab) {
      navStack.push(prevTab);
      if (navStack.length > 30) navStack.shift();
    }
  }
  if (name === home) navStack.length = 0;
  currentTab = name;
  lastExitPromptAt = 0;
  const tab = UNDER_MORE.includes(name) ? 'more' : name;
  document.querySelectorAll('.tabs button').forEach((b) => b.classList.toggle('is-on', b.dataset.tab === tab));
  try {
    if (!fromBack && prevTab && prevTab !== name) {
      pushBackStep('tab', name);
    } else if (backTrapArmed && !history.state?.rfmGuard) {
      history.pushState({ rfmGuard: true, kind: 'tab', tab: name }, '', guardUrl(name));
    } else if (location.hash !== '#' + name) {
      history.replaceState({ rfmGuard: true, kind: 'tab', tab: name }, '', guardUrl(name));
    }
  } catch { /* ignore */ }
  document.querySelectorAll('.panel').forEach((p) => { p.hidden = p.id !== 'tab-' + name; });
  document.querySelectorAll('#side [data-go]').forEach((b) => b.classList.toggle('is-on', b.dataset.go === name && (name !== 'orders' || b.dataset.seg === ordSeg) && !b.dataset.team));
  loaders[name]?.();
  window.scrollTo({ top: 0 });
}
document.querySelectorAll('.tabs button').forEach((b) => b.addEventListener('click', () => {
  if (b.dataset.tab === 'orders') ordSeg = 'ord';
  showTab(b.dataset.tab);
}));
document.querySelectorAll('[data-go]').forEach((b) => b.addEventListener('click', (e) => {
  e.preventDefault(); if (b.dataset.qa) useAdd('qa', b.dataset.qa); if (b.dataset.seg) ordSeg = b.dataset.seg; closeMenu(); showTab(b.dataset.go);
  if (b.dataset.team) setTimeout(() => $('#team-card')?.scrollIntoView({ behavior: 'smooth' }), 150);
  if (b.dataset.dir) $(`#cash-form [data-dir="${b.dataset.dir}"]`)?.click();
}));

// ---------- home (today) ----------
const ACTIVE_ORDER = ['received', 'confirmed', 'design_approved', 'manufacturing', 'finishing', 'ready_for_delivery', 'out_for_delivery'];
async function loadHome() {
  const now = new Date(); const h = now.getHours();
  $('#hello').innerHTML = `${h < 12 ? 'सुप्रभात 🌅' : h < 17 ? 'नमस्ते 🙏' : 'शुभ संध्या 🌇'} <small class="en">Today's work</small>`;
  // most-used shortcuts first inside each group
  const used = useGet('qa');
  document.querySelectorAll('#qa-groups .qa').forEach((qa) => [...qa.children].map((b, i) => [b, used[b.dataset.qa] || 0, i]).sort((a, b) => b[1] - a[1] || a[2] - b[2]).forEach(([b]) => qa.appendChild(b)));
  $('#today-date').textContent = hiDate(todayISO());
  const day = todayISO();
  const [att, pay, enq, ord, cash] = await Promise.all([
    supabase.from('shop_attendance').select('worker_id', { count: 'exact', head: true }).eq('work_date', day),
    supabase.from('customer_payment_submissions').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
    supabase.from('custom_inquiries').select('id', { count: 'exact', head: true }).eq('status', 'new'),
    supabase.from('orders').select('status'),
    supabase.from('shop_cashbook').select('direction,amount').eq('entry_date', day),
  ]);
  const active = workers.filter((w) => w.is_active).length;
  const marked = att.count || 0;
  const orders = ord.data || [];
  const open = orders.filter((o) => ACTIVE_ORDER.includes(o.status)).length;
  const ready = orders.filter((o) => o.status === 'ready_for_delivery').length;
  const items = [];
  if (!active) items.push(['👥', 'पहले अपने कारीगर जोड़ें', 'Add your workers first', 'workers', 'warn']);
  else if (marked < active) items.push(['✅', `आज की हाज़िरी बाक़ी: ${active - marked} लोग`, `Attendance pending for ${active - marked}`, 'att', 'warn']);
  else items.push(['✅', 'आज की हाज़िरी पूरी ✓', 'Attendance done', 'att', 'ok']);
  if (pay.count) items.push(['💳', `${pay.count} भुगतान जाँचने हैं`, `${pay.count} payments to check`, 'orders', 'warn', 'pay']);
  if (enq.count) items.push(['📝', `${enq.count} नई पूछताछ — कॉल करें`, `${enq.count} new enquiries, call them`, 'orders', 'warn', 'enq']);
  if (ready) items.push(['🚚', `${ready} ऑर्डर डिलीवरी को तैयार`, `${ready} ready for delivery`, 'orders', 'warn', 'ord']);
  items.push(['🛒', `${open} ऑर्डर चल रहे हैं`, `${open} orders in progress`, 'orders', 'info', 'ord']);
  if (myRole !== 'senior_carpenter') {
    const { data: iv } = await supabase.rpc('inv_overview');
    if (iv) { inv = iv; invBadges(); const b = invBuyItems(); const urgent = b.filter((i) => i.status === 'now').length;
      if (b.length) items.splice(1, 0, ['📦', `${b.length} सामान मँगाना है${urgent ? ` (${urgent} अभी)` : ''} · ~${rupee(iv.buy_total)}`, `${b.length} items to buy · est. ${rupee(iv.buy_total)}`, 'inv', urgent ? 'warn' : 'info']); }
  }
  if (myRole !== 'senior_carpenter') {
    const [{ count: logged }, { data: outc }, { count: tdone }] = await Promise.all([
      supabase.from('daily_work_log').select('id', { count: 'exact', head: true }).eq('work_date', day),
      supabase.from('daily_outcome').select('outcome').eq('work_date', day).maybeSingle(),
      supabase.from('work_assignments').select('id', { count: 'exact', head: true }).eq('status', 'done').gte('completed_at', day + 'T00:00:00+05:30').lt('completed_at', nextDay(day) + 'T00:00:00+05:30'),
    ]);
    const n = (logged || 0) + (tdone || 0);
    items.unshift(['🏁', outc?.outcome ? `आज का पूरा काम: ${n} काम दर्ज · नतीजा लिखा ✓` : `आज का पूरा काम लिखें — अभी ${n} काम दर्ज`, outc?.outcome ? `Today's completed work: ${n} logged · outcome saved` : `Fill today's completed work — ${n} logged so far`, 'daywork', outc?.outcome ? 'ok' : 'warn']);
    if (_rwPendingCount > 0) {
      items.unshift(['🛠️', `RUDRA WORKS: ${_rwPendingCount} एंट्री मंज़ूरी बाकी`, `${_rwPendingCount} RUDRA WORKS entries waiting for approval`, 'rwapprove', 'warn']);
    }
  }
  $('#todo').innerHTML = items.map(([ic, hi, en, go, cls, seg]) => `<button type="button" class="todo-item ${cls}" data-to="${go}" data-seg="${seg || ''}"><span class="ic">${ic}</span><span><b>${hi}</b><small>${en}</small></span><span class="go">›</span></button>`).join('');
  $('#todo').querySelectorAll('[data-to]').forEach((b) => b.addEventListener('click', () => { if (b.dataset.seg) ordSeg = b.dataset.seg; showTab(b.dataset.to); }));
  const rows = cash.data || [];
  const tin = rows.filter((r) => r.direction === 'in').reduce((s, r) => s + Number(r.amount), 0);
  const tout = rows.filter((r) => r.direction === 'out').reduce((s, r) => s + Number(r.amount), 0);
  // money is folded: amounts show only after tapping (today's cash + बकाया both ways)
  const hm = $('#home-money'); const wasOpen = hm.querySelector('details')?.open;
  const { data: du } = await supabase.rpc('dues_list');
  const nOpen = (k) => (du?.rows || []).filter((r) => r.kind === k && !r.settled_at).length;
  const cm = computeCapitalMetrics(capitalState, { netProfit: tin - tout });
  hm.innerHTML = `<details class="hm-fold" ${wasOpen ? 'open' : ''}><summary><span>💰 आज का हिसाब और बकाया<small>Today's money &amp; dues — tap to see</small></span></summary>
    <div class="hm-body">
      ${cm.configured ? `<div class="hm-row cap-home-row"><span>🏦 आधार पूँजी → आज के बाद<small>Base Capital → After today (${cm.roiPct >= 0 ? '+' : ''}${cm.roiPct}%)</small></span><b>${rupee(cm.baseCapital)} → ${rupee(cm.closingCapital)}</b></div>` : ''}
      <div class="hm-row"><span>⬇️ आज आया<small>Money in today</small></span><b class="in">${rupee(tin)}</b></div>
      <div class="hm-row"><span>⬆️ आज गया<small>Money out today</small></span><b class="out">${rupee(tout)}</b></div>
      <div class="hm-row tot"><span>= आज की बचत<small>Net today</small></span><b>${rupee(tin - tout)}</b></div>
      <div class="hm-row"><span>📒 कंपनी को देना है<small>Company owes${nOpen('we_owe') ? ` · ${nOpen('we_owe')} जगह` : ''}</small></span><b class="out">${rupee(du?.we_owe || 0)}</b></div>
      <div class="hm-row"><span>📒 कंपनी को लेना है<small>Owed to company${nOpen('they_owe') ? ` · ${nOpen('they_owe')} लोग` : ''}</small></span><b class="in">${rupee(du?.they_owe || 0)}</b></div>
      <div class="row-btns"><button type="button" class="btn btn-soft small" data-hm="cash">💰 हिसाब खोलें<small>Cash book</small></button><button type="button" class="btn btn-soft small" data-hm="dues">📒 बकाया देखें<small>Dues</small></button></div>
    </div></details>`;
  hm.querySelector('[data-hm=cash]').addEventListener('click', () => showTab('cash'));
  hm.querySelector('[data-hm=dues]').addEventListener('click', () => { showTab('cash'); const d = $('#dues-box'); d.open = true; d.scrollIntoView({ behavior: 'smooth', block: 'start' }); });
  const qb = $('#qa-pay'); qb.hidden = !pay.count; qb.textContent = pay.count || '';
  $('#orders-dot').hidden = !(pay.count || enq.count);
}

// ---------- orders, enquiries, payment checks ----------
let ordSeg = 'ord';
const ORDER_STEPS = [
  ['received', '📥', 'ऑर्डर हुआ', 'Ordered'], ['confirmed', '🤝', 'पक्का हुआ', 'Confirmed'], ['design_approved', '📐', 'डिज़ाइन तय', 'Design OK'],
  ['manufacturing', '🔨', 'बन रहा है', 'Making'], ['finishing', '🎨', 'पॉलिश / फ़िनिशिंग', 'Finishing'], ['ready_for_delivery', '📦', 'डिलीवरी को तैयार', 'Ready'],
  ['out_for_delivery', '🚚', 'रास्ते में', 'On the way'], ['delivered', '🏠', 'पहुँच गया', 'Delivered'], ['cancelled', '❌', 'रद्द', 'Cancelled'],
];
const STEP = Object.fromEntries(ORDER_STEPS.map((s) => [s[0], s]));
const ENQ = { new: ['🆕', 'नई', 'New'], contacted: ['📞', 'बात हुई', 'Called'], quoted: ['💬', 'दाम बताया', 'Price told'], in_progress: ['🔨', 'काम चल रहा', 'In progress'], completed: ['✅', 'पूरा', 'Done'], closed: ['🔒', 'बंद', 'Closed'] };
const PAYST = { pending: '⏳ पैसे बाक़ी', paid: '✅ पैसे मिले', partial: '🌗 आधे पैसे', refunded: '↩️ लौटाए' };
const SEG_HINT = {
  pay: '👆 ग्राहक (वेबसाइट से) या Rudra Chief ने जो पैसे दर्ज किए हैं, वे यहाँ हैं। फ़ोन/बैंक या हाथ में पैसे देखकर ✅ या ❌ दबाएँ। फिर “✅ पक्के हुए” में बिल बनाएँ। <span class="en">Payments sent by customers or collected by Rudra Chief. Check the money, tap ✅ or ❌, then make the bill under Verified.</span>',
  enq: '👆 ग्राहक को कॉल या WhatsApp करें, फिर बटन से बताएँ क्या हुआ। <span class="en">Call or WhatsApp, then tap what happened.</span>',
  ord: '👆 किसी भी ऑर्डर पर टैप करें — सारी जानकारी और बटन खुलेंगे। <span class="en">Tap any order to open full details &amp; actions.</span>',
};
const NO_PHONE_SENTINEL = '9000000000';
const phone10 = (p) => String(p || '').replace(/\D/g, '').slice(-10);
const validPhone10 = (p) => { const d = phone10(p); return /^[6-9]\d{9}$/.test(d) && d !== NO_PHONE_SENTINEL ? d : ''; };
const callBtns = (p, text) => {
  const d = validPhone10(p);
  if (!d) return '';
  return `<a class="btn btn-soft small" href="tel:${d}">📞 कॉल</a><a class="btn btn-soft small wa" target="_blank" rel="noopener" href="https://wa.me/91${d}?text=${encodeURIComponent(text)}">💬 WhatsApp</a>`;
};
const ago = (iso) => { if (!iso) return ''; const t = new Date(iso); const d = Math.floor((new Date().setHours(0, 0, 0, 0) - new Date(t).setHours(0, 0, 0, 0)) / 86400000); const dt = t.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: t.getFullYear() === new Date().getFullYear() ? undefined : 'numeric' }); return `📅 ${dt}${d <= 0 ? ' · आज' : d === 1 ? ' · कल' : ''}`; };

let ordersCache = [], enqCache = [], ordSearchTimer = null, ordSearchSeq = 0;
let orderSerialMap = new Map();

async function refreshOrderSerialMap() {
  const { data } = await supabase
    .from('orders')
    .select('id')
    .order('created_at', { ascending: true })
    .order('id', { ascending: true });
  if (!Array.isArray(data)) return;
  const next = new Map();
  data.forEach((r, idx) => next.set(r.id, idx + 1));
  orderSerialMap = next;
}
function orderSerialNo(orderId, fallback) {
  return orderSerialMap.get(orderId) || fallback;
}

// Format ISO timestamp/date with Hindi + English weekday
function fullDateDay(iso) {
  if (!iso) return { date: '', hiDay: '', enDay: '' };
  const ymd = String(iso).slice(0, 10);
  const d = new Date(ymd + 'T12:00:00');
  if (Number.isNaN(d.getTime())) return { date: ymd, hiDay: '', enDay: '' };
  return { date: hiDate(ymd), hiDay: DAY_HI[d.getDay()], enDay: DAY_EN[d.getDay()], ymd };
}

// Record an order installment along with its exact date received
async function recordOrderInstallment(orderId, { amount, mode = 'cash', ref = '', date = '' }) {
  const paidDate = (date || todayISO()).slice(0, 10);
  const cleanRef = (ref || '').trim() || null;
  const { data, error } = await supabase.rpc('record_payment', {
    p_order_id: orderId,
    p_amount: amount,
    p_mode: mode,
    p_ref: cleanRef,
  });
  if (error || !data?.ok) return { data, error };
  if (paidDate && paidDate !== todayISO()) {
    const isoTs = `${paidDate}T12:00:00+05:30`;
    let payId = data.payment_id || data.id || null;
    if (!payId) {
      const { data: latest } = await supabase
        .from('customer_payment_submissions')
        .select('id')
        .eq('order_id', orderId)
        .eq('status', 'verified')
        .eq('amount', amount)
        .order('submitted_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      payId = latest?.id || null;
    }
    if (payId) {
      await supabase
        .from('customer_payment_submissions')
        .update({ verified_at: isoTs, submitted_at: isoTs })
        .eq('id', payId);
    }
    const { data: cb } = await supabase
      .from('shop_cashbook')
      .select('id')
      .eq('direction', 'in')
      .eq('amount', amount)
      .eq('entry_date', todayISO())
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (cb?.id) {
      await supabase.from('shop_cashbook').update({ entry_date: paidDate }).eq('id', cb.id);
    }
  }
  broadcastMgmtLive('payments', { order_id: orderId });
  return { data, error: null };
}

// Recalculate and sync orders.payment_status after any installment or order total edit
async function syncOrderPaymentStatus(orderId) {
  if (!orderId) return;
  const [{ data: ord }, { data: subs }] = await Promise.all([
    supabase.from('orders').select('total,status').eq('id', orderId).maybeSingle(),
    supabase.from('customer_payment_submissions').select('amount,status').eq('order_id', orderId),
  ]);
  if (!ord) return;
  const total = Number(ord.total || 0);
  const paid = (subs || []).filter((p) => p.status === 'verified').reduce((s, p) => s + Number(p.amount || 0), 0);
  const nextPayStatus = (total > 0 && paid >= total - 0.01) ? 'paid' : (paid > 0.009 ? 'partial' : 'pending');
  await supabase.from('orders').update({ payment_status: nextPayStatus }).eq('id', orderId);
  const hit = ordersCache.find((x) => x.id === orderId);
  if (hit) hit.payment_status = nextPayStatus;
}

// Update an order's date (created_at) directly — available to Manager and Admin
async function saveOrderDateOnly(orderId, newDateIso) {
  const cleanDate = String(newDateIso || '').trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(cleanDate)) {
    return { error: { message: 'सही तारीख़ चुनें / Pick a valid date' } };
  }
  const isoTs = `${cleanDate}T12:00:00+05:30`;
  const { error } = await supabase.from('orders').update({ created_at: isoTs }).eq('id', orderId);
  if (error) return { error };
  broadcastMgmtLive('orders', { order_id: orderId });
  const hit = ordersCache.find((x) => x.id === orderId);
  if (hit) hit.created_at = isoTs;
  return { error: null, created_at: isoTs };
}

// Update an existing installment (date, amount, mode, UTR/ref, and Admin status) + sync shop_cashbook & orders.payment_status
async function saveEditedInstallment({ payId, orderId, paidDate, amount, mode, ref, status, oldDate, oldAmount, oldMode, oldStatus }) {
  const cleanDate = String(paidDate || '').trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(cleanDate)) {
    return { error: { message: 'सही तारीख़ चुनें / Enter a valid date' } };
  }
  const numAmt = Number(amount);
  if (!(numAmt > 0)) {
    return { error: { message: 'सही रक़म लिखें / Enter a valid amount' } };
  }
  const cleanMode = mode === 'upi' ? 'upi' : 'cash';
  const cleanRef = String(ref || '').trim() || null;
  const targetStatus = (isOwner() && ['verified', 'pending'].includes(status)) ? status : (oldStatus || 'verified');
  const isoTs = `${cleanDate}T12:00:00+05:30`;
  const patch = {
    amount: numAmt,
    mode: cleanMode,
    transaction_reference: cleanRef,
    submitted_at: isoTs,
  };
  if (targetStatus === 'verified') {
    patch.verified_at = isoTs;
  }
  if (isOwner() && ['verified', 'pending'].includes(status)) {
    patch.status = status;
  }
  const { error } = await supabase
    .from('customer_payment_submissions')
    .update(patch)
    .eq('id', payId);
  if (error) return { error };

  // Sync matching shop_cashbook entry (best-effort)
  try {
    const prevDate = String(oldDate || '').slice(0, 10);
    const prevAmt = Number(oldAmount || 0);
    if (prevDate && prevAmt > 0) {
      let q = supabase
        .from('shop_cashbook')
        .select('id,mode')
        .eq('direction', 'in')
        .eq('amount', prevAmt)
        .eq('entry_date', prevDate)
        .order('created_at', { ascending: false })
        .limit(5);
      const { data: cbRows } = await q;
      const match = (cbRows || []).find((r) => !oldMode || r.mode === oldMode) || (cbRows || [])[0];
      if (match?.id) {
        await supabase
          .from('shop_cashbook')
          .update({ entry_date: cleanDate, amount: numAmt, mode: cleanMode })
          .eq('id', match.id);
      }
    }
  } catch { /* non-blocking cashbook sync */ }

  await syncOrderPaymentStatus(orderId);
  return { error: null };
}

// Installment Edit Sheet controller
let _oieAfterFn = null;
function setOieMode(mode) {
  const clean = mode === 'upi' ? 'upi' : 'cash';
  $('#oie-mode-seg')?.querySelectorAll('[data-oiem]').forEach((b) => {
    b.classList.toggle('is-on', b.dataset.oiem === clean);
  });
}
function getOieMode() {
  return $('#oie-mode-seg [data-oiem].is-on')?.dataset.oiem || 'cash';
}
function openInstallmentEditSheet(inst, orderId, orderNo, afterFn) {
  const sheet = $('#ord-inst-edit-sheet');
  const form = $('#ord-inst-edit-form');
  if (!sheet || !form || !inst) return;
  _oieAfterFn = afterFn || null;
  form.reset();
  msg('#oie-msg', '');
  const curDate = String(inst.verified_at || inst.submitted_at || todayISO()).slice(0, 10);
  const curMode = inst.mode === 'upi' ? 'upi' : 'cash';
  const curStatus = inst.status || 'verified';
  form.pay_id.value = inst.id;
  form.order_id.value = orderId;
  form.old_date.value = curDate;
  form.old_amount.value = String(Number(inst.amount || 0));
  form.old_mode.value = curMode;
  form.old_status.value = curStatus;
  form.paid_date.value = curDate;
  form.amount.value = String(Number(inst.amount || 0));
  form.ref.value = inst.transaction_reference || '';
  setOieMode(curMode);
  const subEl = $('#oie-sub');
  if (subEl) {
    subEl.textContent = `${orderNo ? `ऑर्डर #${orderNo} · ` : ''}${rupee(inst.amount)} (${hiDate(curDate)})`;
  }
  const adminRow = $('#oie-admin-row');
  if (adminRow) {
    const canAdmin = isOwner();
    adminRow.hidden = !canAdmin;
    if (canAdmin && form.status) form.status.value = curStatus === 'pending' ? 'pending' : 'verified';
    const revBtn = $('#oie-reverse-btn');
    if (revBtn) revBtn.hidden = !canAdmin || curStatus !== 'verified';
  }
  sheet.hidden = false;
  setTimeout(() => form.paid_date?.focus(), 40);
}
$('#oie-mode-seg')?.querySelectorAll('[data-oiem]').forEach((b) => b.addEventListener('click', () => setOieMode(b.dataset.oiem)));
$('#oie-cancel')?.addEventListener('click', () => { $('#ord-inst-edit-sheet').hidden = true; });
$('#ord-inst-edit-sheet')?.addEventListener('click', (ev) => { if (ev.target === ev.currentTarget) ev.currentTarget.hidden = true; });
$('#oie-reverse-btn')?.addEventListener('click', async () => {
  if (!isOwner()) return;
  const f = $('#ord-inst-edit-form');
  const payId = f?.pay_id?.value;
  const amt = Number(f?.old_amount?.value || 0);
  if (!payId) return;
  const reason = prompt(`${rupee(amt)} की किस्त वापस (रद्द) करें?\nकारण लिखें / Write the reason:`);
  if (reason === null) return;
  if (!reason.trim()) { msg('#oie-msg', 'कारण लिखना ज़रूरी है / Reason is required.'); return; }
  const btn = $('#oie-reverse-btn'); btn.disabled = true;
  const { data, error } = await supabase.rpc('reverse_payment', { p_id: payId, p_reason: reason.trim() });
  btn.disabled = false;
  if (error || !data?.ok) { msg('#oie-msg', error ? friendly(error) : (data?.message || 'नहीं हुआ')); return; }
  $('#ord-inst-edit-sheet').hidden = true;
  toast(`↩️ किस्त वापस हुई · बाक़ी ${rupee(data.balance)}`);
  if (typeof _oieAfterFn === 'function') await _oieAfterFn();
});
$('#ord-inst-edit-form')?.addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const f = ev.target;
  const btn = $('#oie-save');
  msg('#oie-msg', '');
  const paidDate = (f.paid_date.value || '').trim();
  const amount = Number(f.amount.value);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(paidDate)) { msg('#oie-msg', 'कृपया किस्त की तारीख़ चुनें।'); f.paid_date.focus(); return; }
  if (!(amount > 0)) { msg('#oie-msg', 'कृपया सही रक़म लिखें।'); f.amount.focus(); return; }
  btn.disabled = true;
  const res = await saveEditedInstallment({
    payId: f.pay_id.value,
    orderId: f.order_id.value,
    paidDate,
    amount,
    mode: getOieMode(),
    ref: f.ref.value,
    status: isOwner() ? f.status?.value : f.old_status.value,
    oldDate: f.old_date.value,
    oldAmount: Number(f.old_amount.value || 0),
    oldMode: f.old_mode.value,
    oldStatus: f.old_status.value,
  });
  btn.disabled = false;
  if (res.error) { msg('#oie-msg', friendly(res.error)); return; }
  $('#ord-inst-edit-sheet').hidden = true;
  toast(`✅ किस्त अपडेट हुई (${hiDate(paidDate)} · ${rupee(amount)})`);
  if (typeof _oieAfterFn === 'function') await _oieAfterFn();
});

// Quick Order Date Edit Sheet controller
let _odeAfterFn = null;
function openOrderDateEditSheet(orderId, orderNo, currentDateIso, afterFn) {
  const sheet = $('#ord-date-edit-sheet');
  const form = $('#ord-date-edit-form');
  if (!sheet || !form || !orderId) return;
  _odeAfterFn = afterFn || null;
  form.reset();
  msg('#ode-msg', '');
  const curDate = String(currentDateIso || todayISO()).slice(0, 10);
  form.order_id.value = orderId;
  form.order_date.value = curDate;
  const sub = $('#ode-sub');
  if (sub) sub.textContent = `${orderNo ? `ऑर्डर #${orderNo} · ` : ''}वर्तमान तारीख़: ${hiDate(curDate)}`;
  sheet.hidden = false;
  setTimeout(() => form.order_date?.focus(), 40);
}
$('#ode-cancel')?.addEventListener('click', () => { $('#ord-date-edit-sheet').hidden = true; });
$('#ord-date-edit-sheet')?.addEventListener('click', (ev) => { if (ev.target === ev.currentTarget) ev.currentTarget.hidden = true; });
$('#ord-date-edit-form')?.addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const f = ev.target;
  const btn = $('#ode-save');
  msg('#ode-msg', '');
  const dt = (f.order_date.value || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dt)) { msg('#ode-msg', 'सही ऑर्डर तारीख़ चुनें।'); f.order_date.focus(); return; }
  btn.disabled = true;
  const res = await saveOrderDateOnly(f.order_id.value, dt);
  btn.disabled = false;
  if (res.error) { msg('#ode-msg', friendly(res.error)); return; }
  $('#ord-date-edit-sheet').hidden = true;
  toast(`✅ ऑर्डर तारीख़ अपडेट हुई: ${hiDate(dt)}`);
  if (typeof _odeAfterFn === 'function') await _odeAfterFn();
});

// ---------- Order deadline helpers (persisted cleanly in orders.internal_notes) ----------
const DEADLINE_RE = /\[DEADLINE:(\d{4}-\d{2}-\d{2})\]/;
function extractOrderDeadline(o) {
  if (!o) return '';
  if (o.deadline_date && /^\d{4}-\d{2}-\d{2}$/.test(String(o.deadline_date))) return String(o.deadline_date);
  const src = String(o.internal_notes || o.notes || '');
  const m = src.match(DEADLINE_RE);
  return m ? m[1] : '';
}
function stripDeadlineTag(text) {
  return String(text || '').replace(/\s*\[DEADLINE:\d{4}-\d{2}-\d{2}\]\s*/g, ' ').replace(/\s{2,}/g, ' ').trim();
}
function upsertDeadlineTag(text, dl) {
  const clean = stripDeadlineTag(text);
  const validDl = /^\d{4}-\d{2}-\d{2}$/.test(String(dl || '').trim()) ? String(dl).trim() : '';
  if (!validDl) return clean || null;
  return clean ? `${clean}\n[DEADLINE:${validDl}]` : `[DEADLINE:${validDl}]`;
}
function addDaysISO(days) {
  const d = new Date();
  d.setDate(d.getDate() + Number(days || 0));
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
function deadlineMeta(dl, status) {
  if (!dl) return { cls: 'is-empty', label: '📅 डेडलाइन नहीं है · No deadline' };
  const dtStr = hiDate(dl);
  if (status === 'delivered' || status === 'cancelled') {
    return { cls: 'is-done', label: `📅 डेडलाइन: ${dtStr}` };
  }
  const diff = Math.round((new Date(dl + 'T00:00') - new Date(todayISO() + 'T00:00')) / 86400000);
  if (diff < 0) return { cls: 'is-overdue', label: `🚨 ${Math.abs(diff)} दिन लेट · ${dtStr}` };
  if (diff === 0) return { cls: 'is-soon', label: `⏰ आज डेडलाइन · ${dtStr}` };
  if (diff <= 3) return { cls: 'is-soon', label: `⏰ ${diff} दिन बाक़ी · ${dtStr}` };
  return { cls: 'is-ok', label: `📅 डेडलाइन: ${dtStr} (${diff} दिन बाक़ी)` };
}
async function saveOrderDeadline(orderId, dl, existingInternalNotes) {
  let baseNotes = existingInternalNotes;
  if (baseNotes === undefined) {
    const cached = ordersCache.find((x) => x.id === orderId);
    baseNotes = cached ? cached.internal_notes : '';
  }
  const nextNotes = upsertDeadlineTag(baseNotes, dl);
  const { error } = await supabase.from('orders').update({ internal_notes: nextNotes }).eq('id', orderId);
  if (error) return { error };
  const hit = ordersCache.find((x) => x.id === orderId);
  if (hit) hit.internal_notes = nextNotes;
  return { error: null, internal_notes: nextNotes };
}
function syncBulkDeadlineBar() {
  const bar = $('#ord-bulk-dl');
  if (!bar) return;
  bar.hidden = ordSeg !== 'ord';
  if (ordSeg !== 'ord') return;
  const active = ordersCache.filter((o) => ACTIVE_ORDER.includes(o.status));
  const withDl = active.filter((o) => !!extractOrderDeadline(o)).length;
  const missing = active.length - withDl;
  const statEl = $('#ord-bulk-dl-stat');
  if (statEl) {
    statEl.textContent = active.length
      ? (missing > 0 ? `${withDl}/${active.length} सेट · ${missing} बाक़ी` : `✅ सभी ${active.length} सेट`)
      : '0 चालू ऑर्डर';
  }
}

// Bulk deadline controls on All Orders page
$('#ord-bulk-dl-presets')?.querySelectorAll('[data-dl-days]').forEach((b) => b.addEventListener('click', () => {
  const inp = $('#ord-bulk-dl-date');
  if (inp) inp.value = addDaysISO(Number(b.dataset.dlDays));
}));
$('#ord-bulk-dl-apply')?.addEventListener('click', async () => {
  const dl = ($('#ord-bulk-dl-date')?.value || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dl)) {
    toast('पहले डेडलाइन तारीख़ चुनें / Pick a deadline date first');
    $('#ord-bulk-dl-date')?.focus();
    return;
  }
  const scope = document.querySelector('input[name="ord_bulk_scope"]:checked')?.value || 'missing';
  const active = ordersCache.filter((o) => ACTIVE_ORDER.includes(o.status));
  const targets = scope === 'all_active' ? active : active.filter((o) => !extractOrderDeadline(o));
  if (!targets.length) {
    toast(scope === 'missing' ? 'सभी चालू ऑर्डर की डेडलाइन पहले से सेट है ✓' : 'कोई चालू ऑर्डर नहीं है');
    return;
  }
  const scopeText = scope === 'all_active'
    ? `सभी ${targets.length} चालू ऑर्डर की डेडलाइन ${hiDate(dl)} पर सेट करें?`
    : `बिना डेडलाइन वाले ${targets.length} चालू ऑर्डर पर ${hiDate(dl)} सेट करें?`;
  if (!confirm(`${scopeText}\nApply deadline ${hiDate(dl)} to ${targets.length} active order(s)?`)) return;
  const btn = $('#ord-bulk-dl-apply');
  btn.disabled = true;
  let okCount = 0;
  let firstErr = null;
  await Promise.all(targets.map(async (o) => {
    const r = await saveOrderDeadline(o.id, dl, o.internal_notes);
    if (r.error) { if (!firstErr) firstErr = r.error; }
    else okCount++;
  }));
  btn.disabled = false;
  if (firstErr && !okCount) {
    toast(friendly(firstErr));
    return;
  }
  toast(`✅ ${okCount} ऑर्डर की डेडलाइन ${hiDate(dl)} सेट हुई`);
  if ($('#ord-bulk-dl')) $('#ord-bulk-dl').open = false;
  syncBulkDeadlineBar();
  await applyOrdersView();
});

async function loadOrders() {
  document.querySelectorAll('#orders-seg [data-seg]').forEach((b) => b.classList.toggle('is-on', b.dataset.seg === ordSeg));
  $('#seg-hint').innerHTML = SEG_HINT[ordSeg];
  syncBulkDeadlineBar();
  const box = $('#orders-list'); box.innerHTML = '<div class="empty">लोड हो रहा है… <small>Loading…</small></div>';
  const [pay, enq, ord] = await Promise.all([
    supabase.from('customer_payment_submissions').select('id,order_id,phone,transaction_reference,amount,status,submitted_at,orders(order_number,customer_name,total)').eq('status', 'pending').order('submitted_at', { ascending: false }),
    supabase.from('custom_inquiries').select('id,name,phone,furniture_type,dimensions,material,budget,requirements,status,created_at').order('created_at', { ascending: false }).limit(60),
    supabase.from('orders').select('id,order_number,customer_name,phone,email,address_line,city,state,pincode,subtotal,delivery_charge,discount,total,payment_status,payment_method,payment_plan,advance_amount,status,notes,internal_notes,created_at,order_items(product_name,quantity,unit_price,line_total,selected_size),customer_payment_submissions(id,amount,status,mode,submitted_at,verified_at,transaction_reference)').order('created_at', { ascending: false }).limit(80),
    upiId(),
    refreshOrderSerialMap(),
    getProjectsMod().refreshProjectOrderMap(),
  ]);
  const err = pay.error || enq.error || ord.error;
  if (err) { box.innerHTML = `<div class="empty">${esc(friendly(err))}</div>`; return; }
  enqCache = enq.data || [];
  ordersCache = ord.data || [];
  const enqOpen = enqCache.filter((e) => !['completed', 'closed'].includes(e.status));
  const ordOpen = ordersCache.filter((o) => ACTIVE_ORDER.includes(o.status));
  const badge = (id, n) => { $(id).textContent = n || ''; $(id).hidden = !n; };
  badge('#c-pay', pay.data.length); badge('#c-enq', enqOpen.filter((e) => e.status === 'new').length); badge('#c-ord', ordOpen.length);
  syncBulkDeadlineBar();
  scheduleOrdersMirrorSync(false, 1000);
  await applyOrdersView();
}

async function applyOrdersView() {
  syncBulkDeadlineBar();
  const qRaw = ($('#orders-search')?.value || '').trim();
  const q = qRaw.toLowerCase();
  if (ordSeg === 'pay') {
    await renderPayments(q);
  } else if (ordSeg === 'enq') {
    const filtered = q ? enqCache.filter((e) => [e.name, e.phone, e.furniture_type, e.requirements].some((v) => String(v || '').toLowerCase().includes(q))) : enqCache;
    renderEnquiries(filtered);
  } else {
    if (!q) { renderOrders(ordersCache); return; }
    const local = ordersCache.filter((o) => {
      const sno = orderSerialNo(o.id, '');
      const rName = sno ? `R${sno} ${o.customer_name || ''}` : '';
      return [rName, sno ? `R${sno}` : '', o.order_number, extractCustomerId(o), o.customer_name, o.phone, o.city, extractOrderDeadline(o), ...(o.order_items || []).map((i) => i.product_name)]
        .some((v) => String(v || '').toLowerCase().includes(q));
    });
    if (local.length || qRaw.length < 3) { renderOrders(local, qRaw); return; }
    const clean = qRaw.replace(/[%,()]/g, '');
    const seq = ++ordSearchSeq;
    const { data, error } = await supabase
      .from('orders')
      .select('id,order_number,customer_name,phone,email,address_line,city,state,pincode,subtotal,delivery_charge,discount,total,payment_status,payment_method,payment_plan,advance_amount,status,notes,internal_notes,created_at,order_items(product_name,quantity,unit_price,line_total,selected_size),customer_payment_submissions(id,amount,status,mode,submitted_at,verified_at,transaction_reference)')
      .or(`order_number.ilike.%${clean}%,customer_name.ilike.%${clean}%,phone.ilike.%${clean}%,internal_notes.ilike.%${clean}%`)
      .order('created_at', { ascending: false })
      .limit(40);
    if (seq !== ordSearchSeq) return;
    renderOrders(error ? [] : (data || []), qRaw);
  }
}

let paySub = 'pending';
async function renderPayments(q = '') {
  const box = $('#orders-list');
  const tabs = `<div class="toggle seg" role="group" style="margin-bottom:10px"><button type="button" data-psub="pending" class="${paySub === 'pending' ? 'is-on' : ''}">⏳ जाँचने हैं<small>To verify</small></button><button type="button" data-psub="verified" class="${paySub === 'verified' ? 'is-on' : ''}">✅ पक्के हुए<small>Verified · bills</small></button></div>`;
  const { data, error } = await supabase.rpc('payments_overview', { p_status: paySub });
  if (error) { box.innerHTML = tabs + `<div class="empty">${esc(friendly(error))}</div>`; bindPaySub(); return; }
  const allRows = data || [];
  const rows = q ? allRows.filter((p) => [p.order_number, p.customer_name, p.phone, p.ref, p.invoice].some((v) => String(v || '').toLowerCase().includes(q))) : allRows;
  await upiId();
  const WHO = { admin: 'एडमिन', staff: 'MD', senior_carpenter: 'Rudra Chief' };
  const by = (p) => p.collected_by_role ? `🏢 कंपनी को मिला · Received by the company <small>(${esc(p.collected_by_email)})</small>` : '🌐 ग्राहक ने वेबसाइट से भेजा · sent by customer';
  box.innerHTML = tabs + (rows.map((p, pIdx) => {
    const after = paySub === 'pending' ? Number(p.paid) + Number(p.amount) : Number(p.paid); const bal = Math.max(0, Number(p.total) - after);
    return `<div class="item" data-pid="${p.id}">
    <div class="item-top"><div><div class="item-name"><span class="row-sno">${pIdx + 1}</span>${esc(p.customer_name)}</div><div class="item-sub">🛒 #${esc(p.order_number)} · ${ago(paySub === 'pending' ? p.submitted_at : p.verified_at)}</div></div><div class="amt in">${rupee(p.amount)}</div></div>
    <div class="item-sub">${MODE[p.mode] || p.mode}${p.ref ? ` · 🔢 <b class="mono">${esc(p.ref)}</b>` : ''}</div>
    <div class="item-sub">${by(p)}</div>
    <div class="item-sub">कुल / Total ${rupee(p.total)} · ${paySub === 'pending' ? `पहले मिला / Paid before ${rupee(p.paid)} · इसके बाद बाक़ी / Balance after this <b>${rupee(bal)}</b>` : `मिला / Paid ${rupee(p.paid)} · बाक़ी / Balance <b>${rupee(bal)}</b>`}</div>
    ${paySub === 'verified' ? `<div class="item-sub">✅ ${p.verified_by_email ? esc(p.verified_by_email) : ''} ${p.invoice ? ` · 🧾 बिल / Bill <b>${esc(p.invoice)}</b>` : ' · 🧾 बिल नहीं बना / No bill yet'}</div>` : ''}
    <div class="row-btns">${callBtns(p.phone, 'नमस्ते, रुद्र फ़र्नीचर मार्ट से। आपके भुगतान के बारे में।')}</div>
    ${paySub === 'pending'
      ? `<div class="row-btns two"><button type="button" class="btn btn-main" data-verify="${p.id}" data-amt="${p.amount}" data-order="${p.order_id}">✅ पैसे आ गए — वेरिफ़ाई<small>Verify payment</small></button><button type="button" class="btn btn-danger" data-reject="${p.id}">❌ नहीं आए<small>Not received</small></button></div>`
      : `<div class="row-btns">${p.invoice ? `<a class="btn btn-soft" href="${billWaLink({ customer_name: p.customer_name, phone: p.phone, order_number: p.order_number, total: p.total, paid: p.paid }, p.invoice, bal)}" target="_blank" rel="noopener">💬 WhatsApp पर बिल<small>Share bill</small></a>` : ''}${bal <= 0.009 ? `<button type="button" class="btn btn-main" data-genbill="${p.order_id}" data-bal="${bal}" data-name="${esc(p.customer_name)}">${p.invoice ? '📤 बिल फिर भेजें<small>Re-send bill</small>' : '🧾 बिल बनाएँ और भेजें<small>Make &amp; send bill</small>'}</button>` : `<span class="pill warn">🔒 पूरा भुगतान होने पर बिल बनेगा<small class="en">Full payment needed for bill</small></span>`}${bal > 0.009 ? `<a class="btn btn-soft" href="${reminderLink({ order_number: p.order_number, customer_name: p.customer_name, phone: p.phone, total: p.total, paid: p.paid, created_at: p.order_created }, shopUpi || '')}" target="_blank" rel="noopener">💬 याद दिलाएँ<small>Reminder</small></a>` : ''}</div>`}
    <div class="pay-result"></div></div>`; }).join('') || `<div class="empty">${paySub === 'pending' ? '✅ कोई भुगतान जाँचना बाक़ी नहीं।<br><small>Nothing to verify.</small>' : 'पिछले 45 दिन में कोई पक्का भुगतान नहीं।<br><small>No verified payments in 45 days.</small>'}</div>`);
  bindPaySub();
  box.querySelectorAll('[data-verify]').forEach((b) => b.addEventListener('click', async () => {
    if (!confirm(`क्या ${rupee(b.dataset.amt)} सच में आपके खाते/हाथ में आ गए?\nDid the money really arrive?`)) return;
    b.disabled = true;
    const { data: r, error: e } = await supabase.rpc('verify_payment', { p_id: b.dataset.verify, p_ok: true });
    if (e || !r?.ok) { b.disabled = false; toast(e ? friendly(e) : (r?.message || 'नहीं हुआ')); return; }
    const card = b.closest('.item'); const full = r.payment_status === 'paid' || Number(r.balance || 0) <= 0.009;
    card.querySelector('.row-btns.two').outerHTML = `<div class="card" style="background:#DCFCE7;border-color:#86EFAC"><b>✅ वेरिफ़ाई हो गया · Verified</b><br>मिला / Paid ${rupee(r.paid)} · बाक़ी / Balance <b>${rupee(r.balance)}</b><br>${full ? `🧾 पूरा भुगतान हो गया — ${r.invoice_number ? `बिल ${esc(r.invoice_number)} तैयार है` : 'अब एडमिन बिल बना सकते हैं'}। <span class="en">Full payment finished — Admin can now generate bill.</span>` : 'रसीद ईमेल जा रही है। पूरा भुगतान होने पर ही बिल बनेगा। <span class="en">Receipt emailed. Bill unlocks once full payment is finished.</span>'}
      <div class="row-btns">${full && !r.invoice_number ? `<button type="button" class="btn btn-main" data-genbill="${b.dataset.order}" data-bal="${r.balance}">🧾 बिल बनाएँ और भेजें<small>Generate &amp; email bill</small></button>` : ''}</div></div>`;
    bindGenBill(card); toast('✅ वेरिफ़ाई ✓'); loadOrdersBadges(); broadcastMgmtLive('payments', { order_id: b.dataset.order });
  }));
  box.querySelectorAll('[data-reject]').forEach((b) => b.addEventListener('click', async () => {
    if (!confirm('पैसे नहीं आए — नामंज़ूर करें? / Mark as not received?')) return;
    const { data: r, error: e } = await supabase.rpc('verify_payment', { p_id: b.dataset.reject, p_ok: false });
    if (e || !r?.ok) { toast(e ? friendly(e) : (r?.message || 'नहीं हुआ')); return; } toast('❌ नामंज़ूर किया'); broadcastMgmtLive('payments'); loadOrders();
  }));
  bindGenBill(box);
}
function bindPaySub() { document.querySelectorAll('[data-psub]').forEach((b) => b.addEventListener('click', () => { paySub = b.dataset.psub; renderPayments(); })); }
function bindGenBill(root) {
  root.querySelectorAll('[data-genbill]').forEach((b) => b.addEventListener('click', async () => {
    const bal = Number(b.dataset.bal) || 0;
    if (bal > 0.009) { toast('🔒 पूरा भुगतान होने पर ही एडमिन बिल बना सकते हैं / Finish full payment before generating bill'); return; }
    if (!confirm('बिल बनाकर ग्राहक और कंपनी को ईमेल करें?\nGenerate and email the official bill?')) return;
    b.disabled = true;
    const { data: r, error: e } = await supabase.rpc('generate_bill', { p_order: b.dataset.genbill });
    if (e || !r?.ok) { b.disabled = false; toast(e ? friendly(e) : (r?.message || 'नहीं हुआ')); return; }
    const { data: od } = await supabase.rpc('staff_order_detail', { p_order: b.dataset.genbill });
    const od2 = { ...od, customer_name: od?.name };
    b.outerHTML = `<span class="pill ok">🧾 ${esc(r.invoice_number)} ✓ ${r.email ? '📧' : ''}</span>${od ? `<a class="btn btn-main" href="${billWaLink(od2, r.invoice_number, Math.max(0, Number(od.total) - Number(od.paid)))}" target="_blank" rel="noopener">💬 WhatsApp पर बिल भेजें<small>Share bill on WhatsApp</small></a>` : ''}`;
    toast(`🧾 बिल ${r.invoice_number} बना — ईमेल भेजा जा रहा है`);
    broadcastMgmtLive('bills', { order_id: b.dataset.genbill });
  }));
}
async function loadOrdersBadges() {
  const { count } = await supabase.from('customer_payment_submissions').select('id', { count: 'exact', head: true }).eq('status', 'pending');
  const el = $('#c-pay'); if (el) { el.textContent = count || ''; el.hidden = !count; }
}

function renderEnquiries(rows) {
  const box = $('#orders-list');
  rows = rows || [];
  if (!rows.length) { box.innerHTML = '<div class="empty">अभी कोई पूछताछ नहीं।<br><small>No enquiries yet.</small></div>'; return; }
  box.innerHTML = rows.map((e, eIdx) => { const st = ENQ[e.status] || ENQ.new; const done = ['completed', 'closed'].includes(e.status); return `<div class="item ${done ? 'dim' : ''}">
    <div class="item-top"><div><div class="item-name"><span class="row-sno">${eIdx + 1}</span>${esc(e.name)}</div><div class="item-sub">🛋️ ${esc(e.furniture_type)} · ${ago(e.created_at)}</div></div><span class="pill ${e.status === 'new' ? 'warn' : ''}">${st[0]} ${st[1]}</span></div>
    ${[e.dimensions && '📐 ' + esc(e.dimensions), e.material && '🪵 ' + esc(e.material), e.budget && '💰 ' + esc(e.budget)].filter(Boolean).map((x) => `<span class="chip">${x}</span>`).join(' ')}
    ${e.requirements ? `<p class="note">${esc(e.requirements).slice(0, 300)}</p>` : ''}
    <div class="row-btns">${callBtns(e.phone, `नमस्ते ${e.name} जी, रुद्र फ़र्नीचर मार्ट से। आपने ${e.furniture_type} के बारे में पूछा था।`)}</div>
    <div class="steps">${['contacted', 'quoted', 'in_progress', 'completed', 'closed'].map((k) => `<button type="button" data-enq="${e.id}" data-st="${k}" class="${e.status === k ? 'is-on' : ''}">${ENQ[k][0]} ${ENQ[k][1]}<small>${ENQ[k][2]}</small></button>`).join('')}</div>
    ${isOwner() ? `<button type="button" class="btn btn-soft small btn-danger-soft" data-delenq="${e.id}" data-name="${esc(e.name)}">🗑️ पूछताछ हटाएँ<small>Delete enquiry</small></button>` : ''}
  </div>`; }).join('');
  box.querySelectorAll('[data-delenq]').forEach((b) => b.addEventListener('click', () => ownerDelete('custom_inquiries', b.dataset.delenq, b.dataset.name, loadOrders)));
  box.querySelectorAll('[data-enq]').forEach((b) => b.addEventListener('click', async () => {
    const { error } = await supabase.from('custom_inquiries').update({ status: b.dataset.st }).eq('id', b.dataset.enq);
    if (error) { toast(friendly(error)); return; } toast('सेव ✓ ' + ENQ[b.dataset.st][1]); loadOrders();
  }));
}

const expandedOrderIds = new Set();

function renderOrders(rows, searchTerm = '') {
  const box = $('#orders-list');
  rows = rows || [];
  if (!rows.length) {
    box.innerHTML = searchTerm
      ? `<div class="empty">“${esc(searchTerm)}” के लिए कोई ऑर्डर नहीं मिला।<br><small>No orders found for this Order ID / query.</small></div>`
      : '<div class="empty">अभी कोई ऑर्डर नहीं।<br><small>No orders yet.</small></div>';
    return;
  }
  const chronoFallback = new Map(
    [...rows]
      .sort((a, b) => String(a.created_at || '').localeCompare(String(b.created_at || '')) || String(a.id || '').localeCompare(String(b.id || '')))
      .map((r, i) => [r.id, i + 1])
  );
  const sorted = [...rows].sort((a, b) => (ACTIVE_ORDER.includes(b.status) - ACTIVE_ORDER.includes(a.status)));
  box.innerHTML = sorted.map((o, oIdx) => {
    const sno = orderSerialNo(o.id, chronoFallback.get(o.id) || (rows.length - oIdx));
    const st = STEP[o.status] || STEP.received; const idx = ACTIVE_ORDER.indexOf(o.status);
    const next = idx >= 0 ? STEP[ORDER_STEPS[ORDER_STEPS.findIndex((s) => s[0] === o.status) + 1][0]] : null;
    const items = (o.order_items || []).map((i) => `${esc(i.product_name)} × ${i.quantity}`).join(', ');
    const verifiedPays = (o.customer_payment_submissions || [])
      .filter((p) => p.status === 'verified')
      .sort((a, b) => String(a.verified_at || a.submitted_at || '').localeCompare(String(b.verified_at || b.submitted_at || '')));
    const paidSoFar = verifiedPays.reduce((t, p) => t + Number(p.amount || 0), 0);
    const bal = Math.max(0, Number(o.total || 0) - paidSoFar);
    const canRecord = o.status !== 'cancelled' && bal > 0.009;
    const progress = idx >= 0 ? `<div class="progress"><i style="width:${Math.round(((idx + 1) / 8) * 100)}%"></i></div>` : '';
    const instHtml = verifiedPays.length
      ? `<details class="ord-inst-mini"><summary>💳 किस्तें (${verifiedPays.length} · ${rupee(paidSoFar)}) <small>Installments</small></summary><ul>${verifiedPays.map((p, k) => {
          const dt = fullDateDay(p.verified_at || p.submitted_at);
          return `<li><span>#${k + 1} · 📅 ${dt.date}${dt.hiDay ? ` (${dt.hiDay})` : ''} · ${MODE[p.mode] || p.mode}${p.transaction_reference ? ` · ${esc(p.transaction_reference)}` : ''}</span><span class="ord-inst-mini-r"><b>${rupee(p.amount)}</b><button type="button" class="ord-inst-mini-edit" data-edit-inst="${p.id}" data-oid="${o.id}" title="किस्त बदलें / Edit installment">✏️</button></span></li>`;
        }).join('')}</ul></details>`
      : '';
    const linkedPrj = getProjectsMod().getProjectForOrder(o.id);
    const prjTile = linkedPrj
      ? `<button type="button" class="ord-tool is-prj" data-open-prj-ord="${o.id}"><span class="ot-ic">🏗️</span><b>${esc(linkedPrj.project_code)}</b><small>${Number(linkedPrj.completion_pct || 0)}% पूरा</small></button>`
      : (o.status !== 'cancelled' ? `<button type="button" class="ord-tool" data-open-prj-ord="${o.id}"><span class="ot-ic">🏗️</span><b>प्रोजेक्ट</b><small>Project</small></button>` : '');
    const dlVal = extractOrderDeadline(o);
    const dlInfo = deadlineMeta(dlVal, o.status);
    const dPhone = validPhone10(o.phone);
    const waMsg = `नमस्ते ${o.customer_name} जी, रुद्र फ़र्नीचर मार्ट से। आपका ऑर्डर #${o.order_number}: ${st[2]}`;
    const isOpen = expandedOrderIds.has(o.id);
    const hasPrimary = Boolean(next || canRecord);
    return `<div class="item ord-acc ${isOpen ? 'is-open ' : ''}${idx < 0 ? 'dim' : ''}${dlInfo.cls === 'is-overdue' ? ' is-dl-overdue' : ''}" data-ord-card="${o.id}">
      <div class="ord-acc-head" data-ord-toggle="${o.id}" role="button" tabindex="0" aria-expanded="${isOpen ? 'true' : 'false'}">
        <div class="ord-acc-top">
          <div class="ord-acc-who">
            <span class="ord-acc-name">R${sno} ${esc(o.customer_name)}</span>
          </div>
          <div class="ord-acc-tot-wrap">
            <span class="ord-acc-tot">${rupee(o.total)}</span>
            <span class="ord-acc-chev" aria-hidden="true">▾</span>
          </div>
        </div>
        <div class="ord-acc-prod">${o.order_number ? `#${esc(o.order_number)} · ` : ''}${items ? `🛋️ ${items}` : '🛋️ ऑर्डर आइटम'}</div>
        <div class="ord-acc-ledger">
          <span class="ord-ldg-item is-paid"><em>मिला · Paid</em><b>${rupee(paidSoFar)}</b></span>
          <span class="ord-ldg-sep" aria-hidden="true"></span>
          <span class="ord-ldg-item ${bal > 0.009 ? 'is-due' : 'is-clear'}"><em>${bal > 0.009 ? 'बाक़ी · Due' : 'भुगतान · Paid'}</em><b>${bal > 0.009 ? rupee(bal) : '✅ पूरा मिला'}</b></span>
        </div>
      </div>

      <div class="ord-acc-body" data-ord-body="${o.id}" ${isOpen ? '' : 'hidden'}>
        <div class="ord-exp-meta">
          <div class="ord-exp-id-row">
            <span class="ord-uid-pill">🆔 #${esc(o.order_number)}</span>
            <span class="kh-cid-pill">👤 ${esc(extractCustomerId(o))}</span>
            <button type="button" class="ord-date-chip-btn" data-edit-odate="${o.id}" title="ऑर्डर तारीख़ बदलें / Edit order date">📅 ${hiDate(String(o.created_at || '').slice(0, 10))} ✏️</button>
            ${o.city ? `<span class="ord-exp-sub">${esc(o.city)}</span>` : ''}
          </div>
          <div class="ord-exp-badges">
            <span class="ord-stage-tag">${st[1]} ${st[2]} <small>${st[3]}</small></span>
            <span class="ord-pay-tag ${o.payment_status === 'paid' ? 'is-ok' : 'is-warn'}">${PAYST[o.payment_status] || ''}</span>
            ${o.payment_method === 'cod' && o.payment_status !== 'paid' ? '<span class="ord-pay-tag is-warn">💵 कैश ऑन डिलीवरी · COD</span>' : ''}${o.payment_plan === 'advance' && Number(o.advance_amount) > 0 && paidSoFar < 0.01 ? `<span class="ord-pay-tag is-warn">📱 ${rupee(o.advance_amount)} एडवांस आना है · Advance due</span>` : ''}
          </div>
        </div>

        ${progress}

        <div class="ord-dl-row">
          <span class="ord-dl-pill ${dlInfo.cls}">${dlInfo.label}</span>
          ${o.status !== 'cancelled' ? `<button type="button" class="ord-dl-toggle" data-dl-toggle="${o.id}">${dlVal ? '✏️ डेडलाइन बदलें' : '➕ डेडलाइन जोड़ें'}</button>` : ''}
        </div>
        ${o.status !== 'cancelled' ? `<div class="ord-dl-editor" data-dl-box="${o.id}" hidden>
          <div class="ord-dl-ed-top">
            <input type="date" class="ord-dl-input" value="${esc(dlVal)}" aria-label="डेडलाइन तारीख़">
            <div class="ord-dl-presets">
              <button type="button" data-dl-q="7">+7 दिन</button>
              <button type="button" data-dl-q="15">+15 दिन</button>
              <button type="button" data-dl-q="30">+30 दिन</button>
            </div>
          </div>
          <div class="ord-dl-actions">
            <button type="button" class="btn btn-main small" data-dl-save="${o.id}">✔ डेडलाइन सेव<small>Save deadline</small></button>
            ${dlVal ? `<button type="button" class="btn btn-soft small" data-dl-clear="${o.id}">✖ हटाएँ<small>Clear</small></button>` : ''}
            <button type="button" class="btn btn-soft small" data-dl-close="${o.id}">बंद</button>
          </div>
        </div>` : ''}

        ${hasPrimary ? `<div class="ord-primary-ops ${next && canRecord ? 'is-two' : ''}">
          ${next ? `<button type="button" class="ord-pri-btn is-next" data-next="${o.id}" data-st="${next[0]}"><span class="op-ic">➡️</span><span><b>अगला कदम: ${next[1]} ${next[2]}</b><small>Next: ${next[3]}</small></span></button>` : ''}
          ${canRecord ? `<button type="button" class="ord-pri-btn is-pay" data-rec="${o.id}" data-bal="${bal}" data-name="${esc(o.customer_name)}" data-no="${esc(o.order_number)}"><span class="op-ic">💵</span><span><b>किस्त / पैसे लें</b><small>Record payment</small></span></button>` : ''}
        </div>` : ''}

        <div class="ord-tools-grid">
          <button type="button" class="ord-tool is-wa-bill" data-wa-pdf="${o.id}"><span class="ot-ic">📄</span><b>WhatsApp बिल</b><small>Send PDF</small></button>
          ${dPhone ? `<a class="ord-tool is-call" href="tel:${dPhone}"><span class="ot-ic">📞</span><b>कॉल करें</b><small>Call</small></a>` : ''}
          ${dPhone ? `<a class="ord-tool is-wa" href="https://wa.me/91${dPhone}?text=${encodeURIComponent(waMsg)}" target="_blank" rel="noopener"><span class="ot-ic">💬</span><b>WhatsApp</b><small>Message</small></a>` : ''}
          <button type="button" class="ord-tool" data-view-ord="${o.id}"><span class="ot-ic">📋</span><b>पूरा सारांश</b><small>Summary</small></button>
          <button type="button" class="ord-tool" data-edit-ord="${o.id}"><span class="ot-ic">✏️</span><b>एडिट ऑर्डर</b><small>Edit order</small></button>
          <button type="button" class="ord-tool is-fresh-ord" data-fresh-ord="${o.id}"><span class="ot-ic">🆕</span><b>नया ऑर्डर</b><small>Fresh order</small></button>
          <button type="button" class="ord-tool is-khata-btn" data-open-khata-ord="${o.id}"><span class="ot-ic">📒</span><b>खाता / उधार</b><small>Khata</small></button>
          ${prjTile}
          <button type="button" class="ord-tool" data-rem-title="#${esc(o.order_number)} ${esc(o.customer_name)}" data-rem-order="${o.id}"><span class="ot-ic">⏰</span><b>रिमाइंडर</b><small>Reminder</small></button>
          ${bal > 0.009 && o.status !== 'cancelled' ? `<a class="ord-tool is-due-rem" href="${reminderLink({ ...o, paid: paidSoFar }, shopUpi || '')}" target="_blank" rel="noopener"><span class="ot-ic">🔔</span><b>याद दिलाएँ</b><small>Due alert</small></a>` : ''}
        </div>

        ${instHtml}

        <details class="more ord-more-fold"><summary>⚙️ और बदलाव <small>Stage &amp; advanced options</small></summary>
          ${o.status === 'cancelled'
            ? '<p class="hint" style="color:var(--out)">❌ यह ऑर्डर रद्द है। रद्द ऑर्डर को सीधे यहाँ से नहीं बदला जा सकता। <span class="en">Cancelled orders are locked against accidental edits.</span></p>'
            : `<div class="steps">${ORDER_STEPS.filter((s) => s[0] !== 'cancelled').map((s) => `<button type="button" data-next="${o.id}" data-st="${s[0]}" class="${o.status === s[0] ? 'is-on' : ''}">${s[1]} ${s[2]}<small>${s[3]}</small></button>`).join('')}</div>`}
          ${isOwner() ? `<p class="hint">⚠️ नीचे से बदलने पर बिल/रसीद नहीं बनती — पैसे मिलें तो “💵 किस्त / पैसे लें” दबाएँ। <span class="en">Owner override only; use Record payment for receipts.</span></p>
          <div class="steps">${Object.entries(PAYST).map(([k, v]) => `<button type="button" data-paid="${o.id}" data-st="${k}" class="${o.payment_status === k ? 'is-on' : ''}">${v}</button>`).join('')}</div>` : ''}
          ${isOwner() ? ownerZone(o) : ''}
        </details>
      </div>
    </div>`;
  }).join('');
  const rowById = new Map(sorted.map((r) => [r.id, r]));
  box.querySelectorAll('[data-ord-toggle]').forEach((head) => {
    const toggle = () => {
      const id = head.dataset.ordToggle;
      const card = head.closest('.ord-acc');
      const body = box.querySelector(`[data-ord-body="${id}"]`);
      if (!card || !body) return;
      const willOpen = body.hidden;
      body.hidden = !willOpen;
      card.classList.toggle('is-open', willOpen);
      head.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
      if (willOpen) expandedOrderIds.add(id);
      else expandedOrderIds.delete(id);
    };
    head.addEventListener('click', toggle);
    head.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); toggle(); }
    });
  });
  box.querySelectorAll('[data-wa-pdf]').forEach((b) => b.addEventListener('click', () => sendBillPdfOnWhatsApp(b.dataset.waPdf, b)));
  box.querySelectorAll('[data-dl-toggle]').forEach((b) => b.addEventListener('click', () => {
    const ed = box.querySelector(`[data-dl-box="${b.dataset.dlToggle}"]`);
    if (!ed) return;
    ed.hidden = !ed.hidden;
    if (!ed.hidden) ed.querySelector('.ord-dl-input')?.focus();
  }));
  box.querySelectorAll('[data-dl-close]').forEach((b) => b.addEventListener('click', () => {
    const ed = box.querySelector(`[data-dl-box="${b.dataset.dlClose}"]`);
    if (ed) ed.hidden = true;
  }));
  box.querySelectorAll('[data-dl-q]').forEach((b) => b.addEventListener('click', () => {
    const ed = b.closest('.ord-dl-editor');
    const inp = ed?.querySelector('.ord-dl-input');
    if (inp) inp.value = addDaysISO(Number(b.dataset.dlQ));
  }));
  box.querySelectorAll('[data-dl-save]').forEach((b) => b.addEventListener('click', async () => {
    const id = b.dataset.dlSave;
    const ed = box.querySelector(`[data-dl-box="${id}"]`);
    const dl = (ed?.querySelector('.ord-dl-input')?.value || '').trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dl)) { toast('डेडलाइन तारीख़ चुनें / Pick a date'); ed?.querySelector('.ord-dl-input')?.focus(); return; }
    b.disabled = true;
    const ordRow = rowById.get(id);
    const res = await saveOrderDeadline(id, dl, ordRow?.internal_notes);
    b.disabled = false;
    if (res.error) { toast(friendly(res.error)); return; }
    if (ordRow) ordRow.internal_notes = res.internal_notes;
    toast(`✅ डेडलाइन सेव: ${hiDate(dl)}`);
    syncBulkDeadlineBar();
    renderOrders(rows, searchTerm);
  }));
  box.querySelectorAll('[data-dl-clear]').forEach((b) => b.addEventListener('click', async () => {
    const id = b.dataset.dlClear;
    b.disabled = true;
    const ordRow = rowById.get(id);
    const res = await saveOrderDeadline(id, '', ordRow?.internal_notes);
    b.disabled = false;
    if (res.error) { toast(friendly(res.error)); return; }
    if (ordRow) ordRow.internal_notes = res.internal_notes;
    toast('डेडलाइन हटाई गई');
    syncBulkDeadlineBar();
    renderOrders(rows, searchTerm);
  }));
  box.querySelectorAll('[data-open-prj-ord]').forEach((b) => b.addEventListener('click', () => getProjectsMod().openProjectByOrder(b.dataset.openPrjOrd)));
  box.querySelectorAll('[data-next]').forEach((b) => b.addEventListener('click', async () => {
    if (b.dataset.st === 'cancelled') { toast('🛡️ ऑर्डर रद्द करने के लिए केवल एडमिन पैनल का उपयोग करें।'); return; }
    const { error } = await supabase.from('orders').update({ status: b.dataset.st }).eq('id', b.dataset.next);
    if (error) { toast(friendly(error)); return; } toast('सेव ✓ ' + STEP[b.dataset.st][2]); broadcastMgmtLive('orders', { order_id: b.dataset.next }); loadOrders();
  }));
  box.querySelectorAll('[data-rec]').forEach((b) => b.addEventListener('click', () => openRecord(b.dataset)));
  box.querySelectorAll('[data-view-ord]').forEach((el) => {
    const openSum = () => editOrder(el.dataset.viewOrd, { expandEdit: false });
    el.addEventListener('click', openSum);
    if (el.getAttribute('role') === 'button') {
      el.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); openSum(); } });
    }
  });
  box.querySelectorAll('[data-edit-ord]').forEach((b) => b.addEventListener('click', () => editOrder(b.dataset.editOrd, { expandEdit: true })));
  box.querySelectorAll('[data-fresh-ord]').forEach((b) => b.addEventListener('click', () => {
    const o = rowById.get(b.dataset.freshOrd);
    if (!o) return;
    startFreshOrderForCustomer({
      customer_id: extractCustomerId(o),
      name: o.customer_name,
      phone: validPhone10(o.phone),
      email: o.email || '',
      address: o.address_line || '',
      city: o.city || '',
      pincode: o.pincode || '',
    });
  }));
  box.querySelectorAll('[data-open-khata-ord]').forEach((b) => b.addEventListener('click', () => {
    const o = rowById.get(b.dataset.openKhataOrd);
    if (!o) return;
    getKhataMod().openKhataForCustomer({
      customer_id: extractCustomerId(o),
      name: o.customer_name,
      phone: validPhone10(o.phone),
      email: o.email || '',
      address: o.address_line || '',
      city: o.city || '',
      pincode: o.pincode || '',
    });
  }));
  box.querySelectorAll('[data-edit-odate]').forEach((b) => b.addEventListener('click', () => {
    const ordRow = rowById.get(b.dataset.editOdate);
    if (!ordRow) return;
    openOrderDateEditSheet(ordRow.id, ordRow.order_number, String(ordRow.created_at || '').slice(0, 10), () => loadOrders());
  }));
  box.querySelectorAll('[data-edit-inst]').forEach((b) => b.addEventListener('click', () => {
    const ordRow = rowById.get(b.dataset.oid);
    const inst = (ordRow?.customer_payment_submissions || []).find((p) => p.id === b.dataset.editInst);
    if (!ordRow || !inst) return;
    openInstallmentEditSheet(inst, ordRow.id, ordRow.order_number, () => loadOrders());
  }));
  bindRemindButtons(box);
  box.querySelectorAll('[data-cancel-ord]').forEach((b) => b.addEventListener('click', () => openCancelSheet(b.dataset)));
  box.querySelectorAll('[data-reverse]').forEach((b) => b.addEventListener('click', async () => {
    const reason = prompt(`${b.dataset.amt} का भुगतान वापस (रद्द) करें?\nकारण लिखें / Write the reason:`);
    if (reason === null) return;
    if (!reason.trim()) { toast('कारण लिखना ज़रूरी है'); return; }
    const { data, error } = await supabase.rpc('reverse_payment', { p_id: b.dataset.reverse, p_reason: reason.trim() });
    if (error || !data?.ok) { toast(error ? friendly(error) : (data?.message || 'नहीं हुआ')); return; }
    toast(`↩️ भुगतान वापस हुआ — हिसाब में “पैसा गया” लिखा गया · बाक़ी ${rupee(data.balance)}`); loadOrders();
  }));
  box.querySelectorAll('[data-delorder]').forEach((b) => b.addEventListener('click', () => ownerDelete('orders', b.dataset.delorder, `ऑर्डर #${b.dataset.no}`, loadOrders)));
  box.querySelectorAll('[data-paid]').forEach((b) => b.addEventListener('click', async () => {
    if (!confirm('⚠️ केवल भुगतान स्थिति बदलें (रसीद/हिसाब नहीं जुड़ेगा)?\nOverride payment status without creating a receipt?')) return;
    const { error } = await supabase.from('orders').update({ payment_status: b.dataset.st }).eq('id', b.dataset.paid);
    if (error) { toast(friendly(error)); return; } toast('सेव ✓'); loadOrders();
  }));
}
// Owner-only tools inside an order: authorised cancellation modal, reverse payment, recycle bin.
function ownerZone(o) {
  const paid = (o.customer_payment_submissions || []).filter((p) => p.status === 'verified');
  const paidSum = paid.reduce((s, p) => s + Number(p.amount || 0), 0);
  return `<div class="owner-zone"><h3>👑 एडमिन के लिए <small class="en">Admin only</small></h3>
    ${o.status !== 'cancelled' ? `<button type="button" class="btn btn-soft btn-danger-soft" data-cancel-ord="${o.id}" data-no="${esc(o.order_number)}" data-name="${esc(o.customer_name)}" data-paid="${paidSum}">🛡️ ऑर्डर रद्द करें (कारण सहित)<small>Authorised Cancel Order (requires reason)</small></button>` : ''}
    ${paid.map((p) => `<button type="button" class="btn btn-soft btn-danger-soft" data-reverse="${p.id}" data-amt="${rupee(p.amount)}">↩️ ${rupee(p.amount)} (${MODE[p.mode] || p.mode}) वापस करें<small>Reverse this payment</small></button>`).join('')}
    <button type="button" class="btn btn-soft btn-danger-soft" data-delorder="${o.id}" data-no="${esc(o.order_number)}">🗑️ ऑर्डर हटाएँ (90 दिन बिन में)<small>Delete order — kept 90 days in the bin</small></button>
  </div>`;
}
function openCancelSheet(ds) {
  const f = $('#cancel-form'); if (!f) return;
  f.reset(); f.order_id.value = ds.cancelOrd; msg('#cancel-msg', '');
  const paid = Number(ds.paid || 0);
  $('#cancel-info').innerHTML = `ऑर्डर <b>#${esc(ds.no)}</b> · ${esc(ds.name)}${paid > 0 ? `<br><span style="color:var(--out)">⚠️ इस ऑर्डर में ${rupee(paid)} वेरिफ़ाइड भुगतान दर्ज है — रद्द करने से पहले रिफ़ंड जाँच लें।</span>` : ''}`;
  $('#cancel-sheet').hidden = false;
  setTimeout(() => f.reason.focus(), 80);
}
$('#cancel-close')?.addEventListener('click', () => { $('#cancel-sheet').hidden = true; });
$('#cancel-form')?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.target;
  const reason = f.reason.value.trim();
  const notes = f.notes.value.trim();
  const word = f.confirm_word.value.trim().toUpperCase();
  if (reason.length < 5) { msg('#cancel-msg', 'कम से कम 5 अक्षरों का कारण लिखें। / Enter a reason (min 5 chars).'); f.reason.focus(); return; }
  if (word !== 'CANCEL') { msg('#cancel-msg', 'पुष्टि के लिए CANCEL लिखें। / Type CANCEL to confirm.'); f.confirm_word.focus(); return; }
  const btn = $('#cancel-submit'); btn.disabled = true;
  const { data, error } = await supabase.rpc('cancel_order', {
    p_order_id: f.order_id.value,
    p_reason: reason,
    p_notes: notes || null,
    p_source: 'app_ui',
  });
  btn.disabled = false;
  if (error) {
    const m = String(error.message || '').toLowerCase();
    if (m.includes('could not find the function') || m.includes('42883') || m.includes('pgrst202')) {
      msg('#cancel-msg', 'पहले Supabase में Phase 1B cancellation safeguard SQL चलाएँ। / Run Phase 1B safeguard migration first.');
    } else {
      msg('#cancel-msg', friendly(error));
    }
    return;
  }
  if (!data?.ok) { msg('#cancel-msg', data?.message || 'रद्द नहीं हुआ'); return; }
  $('#cancel-sheet').hidden = true;
  toast(`🛡️ ऑर्डर #${data.order_number || ''} कारण सहित रद्द हुआ`);
  loadOrders();
});
async function ownerDelete(table, id, label, after) {
  const reason = prompt(`${label} हटाएँ? यह 90 दिन तक रीसायकल बिन में रहेगा।\nकारण (ज़रूरी नहीं) / Reason (optional):`, '');
  if (reason === null) return;
  const { data, error } = await supabase.rpc('owner_delete', { p_table: table, p_id: id, p_reason: reason.trim() || null });
  if (error || !data?.ok) { toast(error ? friendly(error) : (data?.message || 'नहीं हटा')); return; }
  toast('🗑️ हटा दिया — रीसायकल बिन से वापस ला सकते हैं'); after?.();
}

// ---------- record an order installment received at the shop ----------
let recMode = 'cash';
function openRecord(ds) {
  const f = $('#rec-form'); f.reset(); f.order_id.value = ds.rec; msg('#rec-msg', '');
  const bal = Math.round(Number(ds.bal) || 0);
  f.amount.value = bal || '';
  if (f.paid_date) { f.paid_date.value = todayISO(); f.paid_date.max = todayISO(); }
  $('#rec-info').innerHTML = `${esc(ds.name)} · ऑर्डर <b>#${esc(ds.no)}</b> · बाक़ी / Balance <b>${rupee(bal)}</b>`;
  $('#rec-quick').innerHTML = [bal, Math.round(bal / 2), 1000, 5000].filter((v, i, a) => v > 0 && v <= bal && a.indexOf(v) === i)
    .map((v) => `<button type="button" data-q="${v}">${v === bal ? 'पूरा ' : ''}${rupee(v)}</button>`).join('');
  $('#rec-quick').querySelectorAll('[data-q]').forEach((q) => q.addEventListener('click', () => { f.amount.value = q.dataset.q; }));
  recMode = 'cash'; $('#rec-mode').querySelectorAll('[data-mode]').forEach((x) => x.classList.toggle('is-on', x.dataset.mode === 'cash'));
  $('#rec-sheet').hidden = false;
}
$('#rec-mode').querySelectorAll('[data-mode]').forEach((b) => b.addEventListener('click', () => { recMode = b.dataset.mode; $('#rec-mode').querySelectorAll('[data-mode]').forEach((x) => x.classList.toggle('is-on', x === b)); }));
$('#rec-cancel').addEventListener('click', () => { $('#rec-sheet').hidden = true; });
$('#rec-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.target; const amount = Number(f.amount.value);
  const paidDate = f.paid_date?.value || todayISO();
  if (!(amount > 0)) { msg('#rec-msg', 'कितने रुपये मिले, लिखें। / Enter the amount.'); f.amount.focus(); return; }
  if (!confirm(`${rupee(amount)} (${MODE[recMode]} · ${hiDate(paidDate)}) सच में मिल गए? वेरिफ़ाई करें?\nVerify this installment?`)) return;
  const btn = f.querySelector('[type=submit]'); btn.disabled = true;
  const { data, error } = await recordOrderInstallment(f.order_id.value, { amount, mode: recMode, ref: f.ref.value, date: paidDate });
  btn.disabled = false;
  if (error) { msg('#rec-msg', friendly(error)); return; }
  if (!data?.ok) { msg('#rec-msg', /more than the balance/i.test(data?.message || '') ? `बाक़ी से ज़्यादा है — बाक़ी ${rupee(data.balance)} / More than balance` : (data?.message || 'सेव नहीं हुआ')); return; }
  $('#rec-sheet').hidden = true;
  toast(data.payment_status === 'paid' ? '✅ पूरा भुगतान — बिल बन गया, रसीद ईमेल हो रही है' : `✅ किस्त दर्ज (${hiDate(paidDate)}) — बाक़ी ${rupee(data.balance)}`);
  loadOrders();
});

document.querySelectorAll('#orders-seg [data-seg]').forEach((b) => b.addEventListener('click', () => { ordSeg = b.dataset.seg; loadOrders(); }));
$('#orders-refresh').addEventListener('click', loadOrders);
$('#orders-search')?.addEventListener('input', () => {
  const v = $('#orders-search').value.trim();
  if (/^rfm-/i.test(v) && ordSeg !== 'ord') {
    ordSeg = 'ord';
    document.querySelectorAll('#orders-seg [data-seg]').forEach((b) => b.classList.toggle('is-on', b.dataset.seg === 'ord'));
    $('#seg-hint').innerHTML = SEG_HINT.ord;
  }
  clearTimeout(ordSearchTimer);
  ordSearchTimer = setTimeout(applyOrdersView, 220);
});
window.addEventListener('hashchange', () => { if (!handlingPopBack && !$('#app').hidden && location.hash) showTab(location.hash.slice(1)); });

// ---------- team logins (owner only) ----------
let teamUi = null;
async function loadTeam() {
  if (myRole !== 'admin') return;
  if (teamUi) { teamUi.reload(); return; }
  const { mountTeam } = await import('../shared/team-ui.js?v=7');
  teamUi = mountTeam($('#team-ui'), supabase, { myEmail });
}

let accountsUi = null;
async function loadAccounts() {
  if (myRole !== 'admin') return;
  if (accountsUi) { accountsUi.reload(); return; }
  const { mountAccounts } = await import('../shared/team-ui.js?v=7');
  accountsUi = mountAccounts($('#accounts-ui'), supabase, { myEmail });
}

// ---------- export: downloads + live Google Sheet link ----------
const DATASETS = [
  ['orders', '🛒', 'ऑर्डर', 'Orders'], ['payments', '💳', 'भुगतान', 'Payments'], ['cashbook', '💰', 'हिसाब', 'Cash book'],
  ['attendance', '✅', 'हाज़िरी', 'Attendance'], ['wages', '👷', 'मज़दूरी', 'Wages'], ['workers', '👥', 'कारीगर', 'Workers'],
  ['enquiries', '📝', 'पूछताछ', 'Enquiries'], ['customers', '🙋', 'ग्राहक', 'Customers'], ['products', '🛋️', 'सामान', 'Products'],
  ['reviews', '⭐', 'राय', 'Reviews'], ['bills', '🧾', 'बिल', 'Bills'],
];
const FEED = 'https://txueuktoagvcidwdxjxe.supabase.co/functions/v1/sheet-feed';
let expPeriod = 'all';
function expRange() {
  const now = new Date(); const y = now.getFullYear(), m = now.getMonth();
  const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  if (expPeriod === 'month') return [iso(new Date(y, m, 1)), null, `${y}-${String(m + 1).padStart(2, '0')}`];
  if (expPeriod === 'lastmonth') { const s = new Date(y, m - 1, 1); return [iso(s), iso(new Date(y, m, 0)), `${s.getFullYear()}-${String(s.getMonth() + 1).padStart(2, '0')}`]; }
  if (expPeriod === 'year') return [iso(new Date(y, 0, 1)), null, String(y)];
  return [null, null, 'all-' + iso(now)];
}
async function fetchDataset(name) {
  const [from, to] = expRange();
  const { data, error } = await supabase.rpc('export_dataset', { p_name: name, p_from: from, p_to: to });
  if (error) throw error;
  return Array.isArray(data) ? data : [];
}
function loadExport() {
  $('#exp-tiles').innerHTML = DATASETS.map(([k, ic, hi, en]) => `<button type="button" data-exp="${k}">${ic}<b>${hi}</b><small>${en}</small></button>`).join('');
  $('#exp-tiles').querySelectorAll('[data-exp]').forEach((b) => b.addEventListener('click', async () => {
    const d = DATASETS.find((x) => x[0] === b.dataset.exp); b.disabled = true;
    try {
      const rows = await fetchDataset(d[0]);
      saveFile(`rudra-${d[0]}-${expRange()[2]}.csv`, toCSV(rows), 'text/csv;charset=utf-8');
      toast(`⬇️ ${d[2]}: ${rows.length} लाइन डाउनलोड`);
    } catch (e) { toast(friendly(e)); }
    b.disabled = false;
  }));
  $('#sheet-card').hidden = myRole !== 'admin';
  if (myRole === 'admin') loadSheetLinks();
}
$('#exp-period').querySelectorAll('[data-p]').forEach((b) => b.addEventListener('click', () => { expPeriod = b.dataset.p; $('#exp-period').querySelectorAll('[data-p]').forEach((x) => x.classList.toggle('is-on', x === b)); }));
$('#exp-all').addEventListener('click', async (e) => {
  const btn = e.currentTarget; btn.disabled = true; const label = btn.innerHTML; btn.innerHTML = '⏳ फ़ाइल बन रही है… <small>Making the file…</small>';
  try {
    const sheets = [];
    for (const [k, , hi, en] of DATASETS) sheets.push({ name: `${hi} ${en}`, rows: await fetchDataset(k) });
    saveFile(`rudra-furniture-all-data-${expRange()[2]}.xlsx`, toXLSX(sheets), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    toast(`⬇️ Excel फ़ाइल तैयार — ${sheets.length} टैब`);
  } catch (err) { toast(friendly(err)); }
  btn.disabled = false; btn.innerHTML = label;
});
async function loadSheetLinks() {
  const { data, error } = await supabase.rpc('list_sheet_links');
  const box = $('#sheet-list');
  if (error) { box.innerHTML = `<div class="empty">${esc(friendly(error))}</div>`; return; }
  box.innerHTML = (data || []).length ? data.map((l) => `<div class="item"><div class="item-top"><div>
      <div class="item-name">🔗 ${esc(l.label)}</div>
      <div class="item-sub">बना: ${hiDate(String(l.created_at).slice(0, 10))} · ${l.last_used_at ? 'आख़िरी बार इस्तेमाल: ' + hiDate(String(l.last_used_at).slice(0, 10)) : 'अभी इस्तेमाल नहीं हुआ / Not used yet'}</div></div>
      <button type="button" class="btn btn-soft small" data-off="${l.id}">⛔ बंद करें<small>Switch off</small></button></div></div>`).join('')
    : '<div class="empty">कोई लिंक नहीं <small>No links yet</small></div>';
  box.querySelectorAll('[data-off]').forEach((b) => b.addEventListener('click', async () => {
    if (!confirm('यह लिंक बंद करें? इससे जुड़ी Google Sheet में नई जानकारी आना बंद हो जाएगा। / Switch off this link?')) return;
    const { error: e2 } = await supabase.rpc('revoke_sheet_link', { p_id: b.dataset.off });
    if (e2) { toast(friendly(e2)); return; } toast('⛔ लिंक बंद'); loadSheetLinks();
  }));
}
$('#sheet-new').addEventListener('click', async () => {
  const label = prompt('इस लिंक का नाम (जैसे: मेरी Google Sheet) / Name for this link', 'Google Sheet');
  if (label === null) return;
  const { data, error } = await supabase.rpc('create_sheet_link', { p_label: label });
  if (error) { toast(friendly(error)); return; }
  const f = (k) => `=IMPORTDATA("${FEED}?k=${data.key}&d=${k}")`;
  const box = $('#sheet-made'); box.hidden = false;
  box.innerHTML = `<div class="note warnbox">⚠️ ये फ़ॉर्मूले अभी कॉपी कर लें — बाद में दोबारा नहीं दिखेंगे। लिंक किसी और को न दें। <span class="en">Copy these now — they will not be shown again. Do not share them.</span></div>
    <ol class="steps-ol"><li><a href="https://sheets.new" target="_blank" rel="noopener"><b>sheets.new</b></a> खोलें (नई Google Sheet) <small class="en">Open a new Google Sheet</small></li>
    <li>नीचे से जो जानकारी चाहिए उसका <b>📋 कॉपी</b> दबाएँ <small class="en">Tap Copy on what you need</small></li>
    <li>शीट के पहले खाने <b>A1</b> में पेस्ट करके Enter दबाएँ ✓ <small class="en">Paste in cell A1 and press Enter</small></li>
    <li>दूसरी जानकारी के लिए नीचे <b>＋</b> से नई टैब बनाकर वही करें <small class="en">Use a new tab (+) for each one</small></li></ol>
    <div class="list">${DATASETS.map(([k, ic, hi, en]) => `<div class="formula"><b>${ic} ${hi} <small>${en}</small></b><code>${esc(f(k))}</code><button type="button" class="btn btn-soft small" data-copy="${esc(f(k))}">📋 कॉपी<small>Copy</small></button></div>`).join('')}</div>`;
  box.querySelectorAll('[data-copy]').forEach((b) => b.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(b.dataset.copy); toast('📋 कॉपी हो गया — Google Sheet के A1 में पेस्ट करें'); }
    catch { prompt('कॉपी करें / Copy', b.dataset.copy); }
  }));
  loadSheetLinks();
});

// ---------- phone app: install, offline notice ----------
let installEvt = null;
const installed = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
if (installed) $('#get-app').hidden = true;
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvt = e; $('#install').hidden = false; $('#install-big').hidden = false; });
$('#install-big').addEventListener('click', () => $('#install').click());
$('#install').addEventListener('click', async () => { if (!installEvt) return; installEvt.prompt(); await installEvt.userChoice; installEvt = null; $('#install').hidden = true; });
window.addEventListener('appinstalled', () => { $('#install').hidden = true; $('#get-app').hidden = true; toast('📲 ऐप फ़ोन में आ गया ✓'); });
const netCheck = () => { $('#net').hidden = navigator.onLine; };
window.addEventListener('online', netCheck); window.addEventListener('offline', netCheck); netCheck();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});

// ---------- usage frequency (local + live 30-day activity) ----------
const useGet = (k) => { try { return JSON.parse(localStorage.getItem('rfm-use-' + k) || '{}'); } catch { return {}; } };
const useAdd = (k, v) => { try { const m = useGet(k); m[v] = (m[v] || 0) + 1; localStorage.setItem('rfm-use-' + k, JSON.stringify(m)); } catch { /* storage off */ } };

// ---------- worker pay-type, contractual jobs & frequent-use ordering ----------
const CONTRACT_RE = /\(\s*(?:ठेका|contract)\s*\)|(?:^|\s)(?:ठेका|contract)(?:\s|$)/i;
const isContractWorker = (w) => CONTRACT_RE.test(String(w?.work_type || ''));
const baseWorkType = (w) => String(w?.work_type || '').replace(/\s*\(\s*(?:ठेका|contract)\s*\)\s*/ig, '').trim() || 'कारीगर';
const encodeWorkType = (role, payType) => {
  const clean = String(role || 'कारीगर').replace(/\s*\(\s*(?:ठेका|contract)\s*\)\s*/ig, '').trim() || 'कारीगर';
  return payType === 'contract' ? `${clean} (ठेका)` : clean;
};
const workerWageForAtt = (a, w) => (isContractWorker(w) ? 0 : wageForAtt(a, w?.daily_wage));
const formatJobQty = (count, rate) => {
  const c = Number(count) || 0;
  const r = Math.round(Number(rate) || 0);
  const tot = Math.round(c * r);
  const cStr = Number.isInteger(c) ? String(c) : String(Number(c.toFixed(2)));
  return `${cStr} × ₹${r} = ₹${tot}`;
};
const parseContractJob = (l) => {
  const q = String(l?.qty || '').trim();
  const m = q.match(/^\s*([0-9]+(?:\.[0-9]+)?)\s*[×x*]\s*₹?\s*([0-9]+(?:\.[0-9]+)?)(?:\s*=\s*₹?\s*([0-9]+(?:\.[0-9]+)?))?/i);
  if (!m) return { isPriced: false, count: 0, rate: 0, total: 0 };
  const count = Number(m[1]) || 0;
  const rate = Number(m[2]) || 0;
  const total = m[3] != null ? Number(m[3]) || Math.round(count * rate) : Math.round(count * rate);
  return { isPriced: true, count, rate, total };
};
const isStatusLog = (l) => /^(?:🟢 कारीगर जुड़ा|⏸ काम रोका|▶ काम फिर शुरू|📋 ठेका किया|📅 रोज़ाना किया)/.test(String(l?.work || ''));
function parseLifecycleLog(l) {
  const txt = String(l?.work || '').trim();
  const detail = String(l?.qty || '').trim();
  const date = String(l?.work_date || l?.created_at || '').slice(0, 10);
  if (txt.startsWith('🟢 कारीगर जुड़ा')) return { id: l.id, kind: 'joined', icon: '🟢', hi: 'कारीगर जुड़ा', en: 'Joined', cls: 'is-join', detail, date, created_at: l.created_at };
  if (txt.startsWith('⏸ काम रोका')) return { id: l.id, kind: 'paused', icon: '⏸', hi: 'काम रोका गया', en: 'Work paused', cls: 'is-pause', detail, date, created_at: l.created_at };
  if (txt.startsWith('▶ काम फिर शुरू')) return { id: l.id, kind: 'restarted', icon: '▶', hi: 'काम फिर शुरू किया', en: 'Work restarted', cls: 'is-resume', detail, date, created_at: l.created_at };
  if (txt.startsWith('📋 ठेका किया')) return { id: l.id, kind: 'mode_contract', icon: '📋', hi: 'ठेका (काम अनुसार) किया गया', en: 'Switched to Contractual', cls: 'is-mode', detail, date, created_at: l.created_at };
  if (txt.startsWith('📅 रोज़ाना किया')) return { id: l.id, kind: 'mode_daily', icon: '📅', hi: 'रोज़ाना मज़दूरी किया गया', en: 'Switched to Daily Wage', cls: 'is-mode', detail, date, created_at: l.created_at };
  return null;
}

let workerFreq = {};
const bumpWorkerFreq = (wid, weight = 1) => {
  if (!wid) return;
  try {
    const m = useGet('worker-freq');
    m[wid] = (Number(m[wid]) || 0) + weight;
    localStorage.setItem('rfm-use-worker-freq', JSON.stringify(m));
  } catch { /* storage off */ }
  workerFreq[wid] = (workerFreq[wid] || 0) + weight;
};
const workerScore = (wid) => {
  const local = Number(useGet('worker-freq')[wid] || 0);
  const db = Number(workerFreq[wid] || 0);
  return db * 2 + local * 3;
};
const sortWorkersByFreq = (list) => [...(list || [])].sort((a, b) => {
  if (!!a.is_active !== !!b.is_active) return a.is_active ? -1 : 1;
  const diff = workerScore(b.id) - workerScore(a.id);
  if (diff !== 0) return diff;
  return String(a.name || '').localeCompare(String(b.name || ''), 'hi');
});

// ---------- Karigar Profile lifecycle modal (Pause / Restart / Theka-Daily Switch — zero data erased) ----------
let workerActionAfterFn = null;
function openWorkerActionModal(wid, actionType, afterFn) {
  const w = workers.find((x) => x.id === wid);
  if (!w) return;
  const sheet = $('#worker-action-sheet');
  const f = $('#worker-action-form');
  if (!sheet || !f) return;
  workerActionAfterFn = afterFn || null;
  f.reset();
  f.worker_id.value = w.id;
  f.action_type.value = actionType;
  f.event_date.value = todayISO();
  f.event_date.max = todayISO();
  msg('#wa-act-msg', '');
  const rateWrap = $('#wa-act-rate-wrap');
  const rateLbl = $('#wa-act-rate-lbl');
  const title = $('#wa-act-title');
  const sub = $('#wa-act-sub');
  const saveBtn = $('#wa-act-save');

  if (actionType === 'pause') {
    title.innerHTML = `⏸ ${esc(w.name)} — काम रोकें <small class="en">Pause work</small>`;
    sub.textContent = 'कारीगर का काम अभी रोकें। बाद में कभी भी फिर शुरू कर सकते हैं — पूरा रिकॉर्ड सुरक्षित रहेगा।';
    rateWrap.hidden = true;
    f.reason.placeholder = 'जैसे: गाँव गए / काम बंद / व्यक्तिगत कारण';
    saveBtn.innerHTML = '⏸ काम रोकें <small>Confirm pause</small>';
  } else if (actionType === 'resume') {
    title.innerHTML = `▶ ${esc(w.name)} — काम फिर शुरू करें <small class="en">Restart work</small>`;
    sub.textContent = 'कारीगर का काम फिर से शुरू करें। जुड़ने से लेकर अब तक का पूरा रिकॉर्ड एक साथ दिखेगा।';
    rateWrap.hidden = true;
    f.reason.placeholder = 'जैसे: वापस काम पर जुड़े / नया काम शुरू';
    saveBtn.innerHTML = '▶ काम फिर शुरू करें <small>Confirm restart</small>';
  } else if (actionType === 'to_contract') {
    title.innerHTML = `📋 ${esc(w.name)} — ठेका करें <small class="en">Switch to Contractual</small>`;
    sub.textContent = 'अब इनकी कमाई पूरे किए काम (रेट × संख्या) से जुड़ेगी। पिछला रोज़ाना हिसाब सुरक्षित रहेगा।';
    rateWrap.hidden = false;
    rateLbl.innerHTML = '💰 प्रति काम रेट ₹ <small>Rate per job</small>';
    f.rate.value = String(Math.round(Number(w.daily_wage) || 0));
    f.reason.placeholder = 'जैसे: बेड / अलमारी का ठेका रेट';
    saveBtn.innerHTML = '📋 ठेका पक्का करें <small>Switch to Contract</small>';
  } else {
    title.innerHTML = `📅 ${esc(w.name)} — रोज़ाना करें <small class="en">Switch to Daily Wage</small>`;
    sub.textContent = 'अब इनकी कमाई रोज़ की हाज़िरी और ओवरटाइम से जुड़ेगी। पिछला ठेका हिसाब सुरक्षित रहेगा।';
    rateWrap.hidden = false;
    rateLbl.innerHTML = '💰 रोज़ की मज़दूरी ₹ <small>Daily wage</small>';
    f.rate.value = String(Math.round(Number(w.daily_wage) || 0));
    f.reason.placeholder = 'जैसे: रोज़ाना दिहाड़ी तय हुई';
    saveBtn.innerHTML = '📅 रोज़ाना पक्का करें <small>Switch to Daily</small>';
  }
  sheet.hidden = false;
  setTimeout(() => (rateWrap.hidden ? f.reason.focus() : f.rate.focus()), 50);
}
$('#wa-act-cancel')?.addEventListener('click', () => { $('#worker-action-sheet').hidden = true; });
$('#worker-action-sheet')?.addEventListener('click', (ev) => { if (ev.target === ev.currentTarget) ev.currentTarget.hidden = true; });
$('#worker-action-form')?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.target;
  const wid = f.worker_id.value;
  const actionType = f.action_type.value;
  const w = workers.find((x) => x.id === wid);
  if (!w) return;
  const evDate = f.event_date.value || todayISO();
  const reason = (f.reason.value || '').trim();
  const btn = $('#wa-act-save');
  if (btn) btn.disabled = true;
  msg('#wa-act-msg', '');

  let upd = null;
  let logWork = '';
  let logQty = null;
  let toastText = '';

  if (actionType === 'pause') {
    upd = { is_active: false };
    logWork = '⏸ काम रोका गया';
    logQty = reason || null;
    toastText = `⏸ ${w.name} का काम रोका गया — पूरा रिकॉर्ड सुरक्षित ✓`;
  } else if (actionType === 'resume') {
    upd = { is_active: true };
    logWork = '▶ काम फिर शुरू किया';
    logQty = reason || null;
    toastText = `▶ ${w.name} का काम फिर शुरू हुआ ✓`;
  } else if (actionType === 'to_contract') {
    const rate = Math.max(0, Math.round(Number(f.rate.value) || 0));
    upd = { work_type: encodeWorkType(baseWorkType(w), 'contract'), daily_wage: rate };
    logWork = '📋 ठेका किया गया';
    logQty = `${rupee(rate)}/काम${reason ? ' · ' + reason : ''}`;
    toastText = `📋 ${w.name} अब ठेका कारीगर (${rupee(rate)}/काम) ✓`;
  } else {
    const rate = Math.max(0, Math.round(Number(f.rate.value) || 0));
    upd = { work_type: encodeWorkType(baseWorkType(w), 'daily'), daily_wage: rate };
    logWork = '📅 रोज़ाना किया गया';
    logQty = `${rupee(rate)}/दिन${reason ? ' · ' + reason : ''}`;
    toastText = `📅 ${w.name} अब रोज़ाना कारीगर (${rupee(rate)}/दिन) ✓`;
  }

  const { error } = await supabase.from('shop_workers').update(upd).eq('id', wid);
  if (error) {
    if (btn) btn.disabled = false;
    msg('#wa-act-msg', friendly(error));
    return;
  }
  try {
    await supabase.from('daily_work_log').insert({
      work_date: evDate,
      worker_id: wid,
      work: logWork,
      qty: logQty ? logQty.slice(0, 60) : null,
    });
  } catch { /* keep worker update even if optional log fails */ }

  if (btn) btn.disabled = false;
  $('#worker-action-sheet').hidden = true;
  if (actionType === 'resume' || actionType === 'to_contract' || actionType === 'to_daily') bumpWorkerFreq(wid, 2);
  toast(toastText);
  await loadWorkers();
  if (workerActionAfterFn) {
    const fn = workerActionAfterFn;
    workerActionAfterFn = null;
    fn();
  } else if (activeWorkerProfileId === wid && currentTab === 'workers') {
    openWorkerProfile(wid);
  } else {
    renderWorkers();
  }
});

function toggleWorkerActive(wid, nextActive, afterFn) {
  openWorkerActionModal(wid, nextActive ? 'resume' : 'pause', afterFn);
}
function switchWorkerPayType(wid, afterFn) {
  const w = workers.find((x) => x.id === wid);
  if (!w) return;
  openWorkerActionModal(wid, isContractWorker(w) ? 'to_daily' : 'to_contract', afterFn);
}

// ---------- workers & full permanent Karigar Profile ----------
let activeWorkerProfileId = null;
let pendingWorkerProfileId = null;
let workerProfileState = { month: 'all', kind: 'all' };

function closeWorkerProfile(silent = false) {
  activeWorkerProfileId = null;
  pendingWorkerProfileId = null;
  const pv = $('#worker-profile-view');
  const mv = $('#workers-main-view');
  if (pv) { pv.hidden = true; pv.innerHTML = ''; }
  if (mv) mv.hidden = false;
  if (!silent) renderWorkers();
}

async function loadWorkers() {
  const since = shiftISO(-30);
  const [wRes, aRes, pRes, lRes, lg] = await Promise.all([
    supabase.from('shop_workers').select('*').order('is_active', { ascending: false }).order('name'),
    supabase.from('shop_attendance').select('worker_id').gte('work_date', since).limit(4000),
    supabase.from('shop_worker_payments').select('worker_id').gte('paid_on', since).limit(4000),
    supabase.from('daily_work_log').select('worker_id').gte('work_date', since).limit(4000),
    supabase.rpc('worker_logins'),
  ]);
  if (wRes.error) { toast(friendly(wRes.error)); return; }
  const counts = {};
  (aRes.data || []).forEach((r) => { counts[r.worker_id] = (counts[r.worker_id] || 0) + 1; });
  (pRes.data || []).forEach((r) => { counts[r.worker_id] = (counts[r.worker_id] || 0) + 2; });
  (lRes.data || []).forEach((r) => { counts[r.worker_id] = (counts[r.worker_id] || 0) + 2; });
  workerFreq = counts;
  workers = sortWorkersByFreq(wRes.data || []);
  workerLogins = lg.data || {};
  syncMasterToRudraWorks({
    workers: (wRes.data || []).map((w) => ({
      id: w.id,
      name: w.name,
      phone: w.phone || '',
      role: baseWorkType(w),
      daily_wage: Number(w.daily_wage) || 0,
      active: w.is_active !== false,
    })),
  });
}

async function syncMasterToRudraWorks(patch) {
  if (myRole !== 'admin' && myRole !== 'staff') return;
  try {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session?.access_token) return;
    await fetch('/api/rw/sync-master', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${session.access_token}`,
      },
      body: JSON.stringify(patch),
    });
  } catch {
    // non-blocking background sync to RUDRA WORKS
  }
}
function setWorkerPayType(pt) {
  const f = $('#worker-form');
  if (!f) return;
  const val = pt === 'contract' ? 'contract' : 'daily';
  if (f.pay_type) f.pay_type.value = val;
  document.querySelectorAll('#worker-pay-seg [data-wpt]').forEach((b) => b.classList.toggle('is-on', b.dataset.wpt === val));
  const lbl = $('#wf-rate-label');
  if (lbl) {
    lbl.innerHTML = val === 'contract'
      ? '💰 प्रति काम रेट ₹ <small>Rate per job</small>'
      : '💰 रोज़ की मज़दूरी ₹ <small>Daily wage</small>';
  }
  if (f.daily_wage) f.daily_wage.placeholder = val === 'contract' ? 'जैसे 1200 / काम' : 'जैसे 600';
}

function workerCardHtml(w, idx, isInactive = false) {
  const contract = isContractWorker(w);
  const role = baseWorkType(w);
  const joinedIso = w.created_at ? String(w.created_at).slice(0, 10) : '';
  const rateMeta = contract
    ? `<b class="contract-tag">📋 ठेका</b> · ${rupee(w.daily_wage)}/काम`
    : `📅 रोज़ाना · ${rupee(w.daily_wage)}/दिन`;
  return `<div class="item worker-card-pro${isInactive ? ' is-inactive' : ''}">
    <div class="wcp-head" data-open-wp="${w.id}" role="button" tabindex="0">
      <div class="wcp-info">
        <div class="item-name">
          <span class="row-sno">${idx + 1}</span>
          <span>${esc(w.name)}</span>
          <span class="wcp-st ${isInactive ? 'is-off' : 'is-on'}">${isInactive ? '⏸ रुका' : '✅ चालू'}</span>
        </div>
        <div class="item-sub">${esc(role)} · ${rateMeta}${w.phone ? ' · 📞 ' + esc(w.phone) : ''}${joinedIso ? ' · 📅 जुड़ा ' + hiDate(joinedIso) : ''}</div>
      </div>
      <span class="wcp-open-cta">👤 प्रोफ़ाइल ❯</span>
    </div>
    <div class="row-btns worker-ops wcp-actions">
      <button type="button" class="btn btn-main btn-small" data-open-wp="${w.id}">👤 पूरा प्रोफ़ाइल व हिसाब</button>
      <button type="button" class="btn btn-soft btn-small" data-swpt="${w.id}" title="भुगतान प्रकार बदलें">${contract ? '📅 रोज़ाना करें' : '📋 ठेका करें'}</button>
      <button type="button" class="btn btn-soft btn-small ${isInactive ? '' : 'btn-pause'}" data-toggle-act="${w.id}" data-next="${isInactive ? '1' : '0'}">${isInactive ? '▶ फिर शुरू करें' : '⏸ काम रोकें'}</button>
      <button type="button" class="btn btn-soft btn-small" data-edit="${w.id}">✏️ बदलें</button>
      ${isOwner() ? `<button type="button" class="btn btn-soft btn-small btn-danger-soft" data-delw="${w.id}" data-name="${esc(w.name)}" title="केवल एडमिन हटा सकते हैं">🗑️</button>` : ''}
    </div>
  </div>`;
}

function renderWorkers() {
  const wf = $('#worker-form');
  if (wf && !wf.id.value && wf.joined_on && !wf.joined_on.value) {
    wf.joined_on.value = todayISO();
    wf.joined_on.max = todayISO();
  }
  if (pendingWorkerProfileId) {
    const pid = pendingWorkerProfileId;
    pendingWorkerProfileId = null;
    openWorkerProfile(pid);
    return;
  }
  const box = $('#worker-list');
  const inBox = $('#worker-inactive-box');
  const sorted = sortWorkersByFreq(workers);
  const active = sorted.filter((w) => w.is_active);
  const inactive = sorted.filter((w) => !w.is_active);
  if (!sorted.length) {
    box.innerHTML = '<div class="empty">अभी कोई कारीगर नहीं जुड़ा। ऊपर फ़ॉर्म से जोड़ें।<br><small>No workers yet.</small></div>';
    if (inBox) inBox.innerHTML = '';
    return;
  }
  if (!active.length) {
    box.innerHTML = '<div class="empty">अभी कोई चालू कारीगर नहीं है। नीचे “रुके हुए कारीगर” से प्रोफ़ाइल खोलकर फिर शुरू कर सकते हैं।</div>';
  } else {
    box.innerHTML = active.map((w, idx) => workerCardHtml(w, idx, false)).join('');
  }
  if (inBox) {
    inBox.innerHTML = inactive.length ? `<details class="card inactive-fold" open>
      <summary><b>⏸ रुके हुए कारीगर (${inactive.length})</b> <small>Paused — all records preserved · tap to view profile or restart</small></summary>
      <div class="list inactive-list">
        ${inactive.map((w, idx) => workerCardHtml(w, idx, true)).join('')}
      </div>
    </details>` : '';
  }
  const scope = $('#workers-main-view') || $('#tab-workers');
  scope.querySelectorAll('[data-open-wp]').forEach((el) => {
    el.addEventListener('click', () => openWorkerProfile(el.dataset.openWp));
    if (el.getAttribute('role') === 'button') {
      el.addEventListener('keydown', (ev) => {
        if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); openWorkerProfile(el.dataset.openWp); }
      });
    }
  });
  scope.querySelectorAll('[data-edit]').forEach((b) => b.addEventListener('click', () => editWorker(b.dataset.edit)));
  scope.querySelectorAll('[data-swpt]').forEach((b) => b.addEventListener('click', () => switchWorkerPayType(b.dataset.swpt, renderWorkers)));
  scope.querySelectorAll('[data-toggle-act]').forEach((b) => b.addEventListener('click', () => toggleWorkerActive(b.dataset.toggleAct, b.dataset.next === '1', renderWorkers)));
  scope.querySelectorAll('[data-delw]').forEach((b) => b.addEventListener('click', () => {
    if (!isOwner()) { toast('केवल एडमिन ही कारीगर हटा सकते हैं। / Only admin can erase data.'); return; }
    ownerDelete('shop_workers', b.dataset.delw, b.dataset.name, async () => { await loadWorkers(); renderWorkers(); });
  }));
}

async function openWorkerProfile(wid, { switchTab = false } = {}) {
  if (!wid) return;
  if (switchTab && currentTab !== 'workers') {
    pendingWorkerProfileId = wid;
    showTab('workers');
    return;
  }
  activeWorkerProfileId = wid;
  workerProfileState = { month: 'all', kind: 'all' };
  const mv = $('#workers-main-view');
  const pv = $('#worker-profile-view');
  if (!pv) return;
  if (mv) mv.hidden = true;
  pv.hidden = false;
  pv.innerHTML = `<div class="wp-topbar">
    <button type="button" class="btn btn-soft small" id="wp-back">← सभी कारीगर<small>All workers</small></button>
    <span class="wp-lock-pill">🛡️ रिकॉर्ड सुरक्षित</span>
  </div><div class="empty">⏳ कारीगर का पूरा प्रोफ़ाइल और हिसाब लोड हो रहा है…<br><small>Loading full profile &amp; lifetime payment breakdown…</small></div>`;
  $('#wp-back')?.addEventListener('click', () => closeWorkerProfile());
  window.scrollTo({ top: 0 });

  const [wRes, attRes, payRes, logRes] = await Promise.all([
    supabase.from('shop_workers').select('*').eq('id', wid).maybeSingle(),
    supabase.from('shop_attendance').select('work_date,status,overtime_hours,check_in,check_out').eq('worker_id', wid).order('work_date', { ascending: false }).limit(5000),
    supabase.from('shop_worker_payments').select('id,paid_on,amount,kind,mode,note,created_at').eq('worker_id', wid).order('paid_on', { ascending: false }).order('created_at', { ascending: false }).limit(5000),
    supabase.from('daily_work_log').select('id,work_date,work,qty,created_at').eq('worker_id', wid).order('work_date', { ascending: false }).order('created_at', { ascending: false }).limit(5000),
  ]);

  if (activeWorkerProfileId !== wid) return;
  const w = wRes.data || workers.find((x) => x.id === wid);
  if (!w) {
    pv.innerHTML = `<div class="wp-topbar"><button type="button" class="btn btn-soft small" id="wp-back">← सभी कारीगर</button></div><div class="empty">कारीगर नहीं मिला।</div>`;
    $('#wp-back')?.addEventListener('click', () => closeWorkerProfile());
    return;
  }

  const allAtt = attRes.data || [];
  const allPay = payRes.data || [];
  const allLogs = logRes.data || [];
  const contract = isContractWorker(w);
  const role = baseWorkType(w);
  const loginEmail = workerLogins[w.id] || '';
  const createdIso = w.created_at ? String(w.created_at).slice(0, 10) : '';

  // Split logs into lifecycle events, contract jobs, and general work notes
  const lifecycleEvents = [];
  const contractJobs = [];
  const generalLogs = [];
  allLogs.forEach((l) => {
    const lc = parseLifecycleLog(l);
    if (lc) { lifecycleEvents.push(lc); return; }
    const parsed = parseContractJob(l);
    if (parsed.isPriced) { contractJobs.push({ ...l, parsed }); return; }
    generalLogs.push(l);
  });

  // Compute earliest known joining date across explicit join log, created_at, and first activity
  const explicitJoin = lifecycleEvents.find((e) => e.kind === 'joined');
  const candidateDates = [
    explicitJoin?.date,
    createdIso,
    allAtt.length ? allAtt[allAtt.length - 1].work_date : '',
    allPay.length ? allPay[allPay.length - 1].paid_on : '',
    allLogs.length ? allLogs[allLogs.length - 1].work_date : '',
  ].filter(Boolean).sort();
  const joinedDate = explicitJoin?.date || createdIso || candidateDates[0] || '';

  // Add synthetic joining event if no explicit joining log exists yet
  const timeline = [...lifecycleEvents];
  if (!explicitJoin && joinedDate) {
    timeline.push({
      id: null,
      kind: 'joined',
      icon: '🟢',
      hi: 'कारीगर जुड़ा (प्रोफ़ाइल बना)',
      en: 'Joined (profile created)',
      cls: 'is-join',
      detail: `${contract ? 'ठेका' : 'रोज़ाना'} · ${rupee(w.daily_wage)}/${contract ? 'काम' : 'दिन'}`,
      date: joinedDate,
      created_at: w.created_at || `${joinedDate}T00:00:00Z`,
    });
  }
  timeline.sort((a, b) => {
    const dCmp = String(b.date || '').localeCompare(String(a.date || ''));
    if (dCmp !== 0) return dCmp;
    return String(b.created_at || '').localeCompare(String(a.created_at || ''));
  });

  const pauseCount = timeline.filter((e) => e.kind === 'paused').length;
  const restartCount = timeline.filter((e) => e.kind === 'restarted').length;
  const modeSwitchCount = timeline.filter((e) => e.kind === 'mode_contract' || e.kind === 'mode_daily').length;

  // Compute all-time attendance & earnings
  let fullDays = 0, halfDays = 0, leaveDays = 0, absentDays = 0, otHours = 0, attEarned = 0;
  allAtt.forEach((a) => {
    if (a.status === 'present') fullDays++;
    else if (a.status === 'half') halfDays++;
    else if (a.status === 'paid_leave') leaveDays++;
    else if (a.status === 'absent') absentDays++;
    if (a.status === 'present' || a.status === 'half') otHours += Number(a.overtime_hours) || 0;
    attEarned += workerWageForAtt(a, w);
  });
  const jobsCount = contractJobs.reduce((s, j) => s + j.parsed.count, 0);
  const jobsEarned = contractJobs.reduce((s, j) => s + j.parsed.total, 0);
  const totalEarned = Math.round(attEarned + jobsEarned);

  // Compute all-time payment breakdown
  let wageSum = 0, wageCnt = 0;
  let advSum = 0, advCnt = 0;
  let bonusSum = 0, bonusCnt = 0;
  let cashSum = 0, cashCnt = 0;
  let upiSum = 0, upiCnt = 0;
  allPay.forEach((p) => {
    const amt = Number(p.amount) || 0;
    if (p.kind === 'advance') { advSum += amt; advCnt++; }
    else if (p.kind === 'bonus') { bonusSum += amt; bonusCnt++; }
    else { wageSum += amt; wageCnt++; }
    if (p.mode === 'upi') { upiSum += amt; upiCnt++; }
    else { cashSum += amt; cashCnt++; }
  });
  const totalPaidCore = Math.round(wageSum + advSum);
  const totalPaidAll = Math.round(wageSum + advSum + bonusSum);
  const balanceDue = totalEarned - totalPaidCore;
  const balCls = balanceDue > 0 ? 'is-due' : balanceDue === 0 ? 'is-ok' : 'is-over';
  const balLabel = balanceDue > 0 ? `देना बाक़ी ${rupee(balanceDue)}` : balanceDue === 0 ? 'हिसाब पूरा ✓' : `ज़्यादा दिया ${rupee(-balanceDue)}`;

  // Month-by-month rollup (all time)
  const monthMap = new Map();
  const ensureMonth = (ym) => {
    if (!ym) return null;
    if (!monthMap.has(ym)) {
      monthMap.set(ym, { ym, present: 0, half: 0, leave: 0, absent: 0, ot: 0, jobs: 0, jobEarn: 0, attEarn: 0, paidWage: 0, paidAdv: 0, paidBonus: 0, payCount: 0, items: [] });
    }
    return monthMap.get(ym);
  };
  allAtt.forEach((a) => {
    const m = ensureMonth(String(a.work_date || '').slice(0, 7));
    if (!m) return;
    if (a.status === 'present') m.present++;
    else if (a.status === 'half') m.half++;
    else if (a.status === 'paid_leave') m.leave++;
    else if (a.status === 'absent') m.absent++;
    if (a.status === 'present' || a.status === 'half') m.ot += Number(a.overtime_hours) || 0;
    m.attEarn += workerWageForAtt(a, w);
  });
  contractJobs.forEach((j) => {
    const m = ensureMonth(String(j.work_date || '').slice(0, 7));
    if (!m) return;
    m.jobs += j.parsed.count;
    m.jobEarn += j.parsed.total;
  });
  allPay.forEach((p) => {
    const m = ensureMonth(String(p.paid_on || '').slice(0, 7));
    if (!m) return;
    const amt = Number(p.amount) || 0;
    if (p.kind === 'advance') m.paidAdv += amt;
    else if (p.kind === 'bonus') m.paidBonus += amt;
    else m.paidWage += amt;
    m.payCount++;
  });
  const monthsList = [...monthMap.values()].sort((a, b) => b.ym.localeCompare(a.ym));
  const fmtYm = (ym) => {
    const d = new Date(ym + '-15T12:00:00');
    return isNaN(d.getTime()) ? ym : d.toLocaleDateString('hi-IN', { month: 'long', year: 'numeric' });
  };
  const payMonthOptions = [...new Set(allPay.map((p) => String(p.paid_on || '').slice(0, 7)).filter(Boolean))].sort().reverse();
  const phone10 = String(w.phone || '').replace(/\D/g, '').slice(-10);

  const timelineHtml = timeline.length
    ? `<div class="wp-timeline">${timeline.map((ev) => {
        const dow = ev.date ? DAY_HI[new Date(ev.date + 'T12:00:00').getDay()] : '';
        return `<div class="wp-tl-item ${ev.cls}">
          <div class="wp-tl-dot">${ev.icon}</div>
          <div class="wp-tl-body">
            <div class="wp-tl-top">
              <b>${esc(ev.hi)}</b>
              <span class="wp-tl-date">📅 ${ev.date ? hiDate(ev.date) : '—'}${dow ? ` · ${dow}` : ''}</span>
            </div>
            <div class="wp-tl-sub">${esc(ev.en)}${ev.detail ? ` · <b>${esc(ev.detail)}</b>` : ''}</div>
          </div>
          ${ev.id && isOwner() ? `<button type="button" class="del wp-tl-del" data-wp-del-log="${ev.id}" title="एडमिन: यह लॉग हटाएँ">🗑</button>` : ''}
        </div>`;
      }).join('')}</div>`
    : '<div class="empty">अभी कोई गतिविधि दर्ज नहीं।</div>';

  const monthsHtml = monthsList.length
    ? `<div class="wp-months">${monthsList.map((m, idx) => {
        const mEarn = Math.round(m.attEarn + m.jobEarn);
        const mPaid = Math.round(m.paidWage + m.paidAdv);
        const mDue = mEarn - mPaid;
        return `<details class="wp-month-fold"${idx === 0 ? ' open' : ''}>
          <summary>
            <div>
              <b>🗓️ ${esc(fmtYm(m.ym))}</b>
              <small>${m.present} पूरे · ${m.half} आधे${m.leave ? ` · ${m.leave} छुट्टी` : ''}${m.ot ? ` · +${Number(m.ot)}घं OT` : ''}${m.jobs ? ` · 🔨 ${m.jobs} काम` : ''}</small>
            </div>
            <div class="wp-m-right">
              <span>कमाई <b>${rupee(mEarn)}</b></span>
              <span class="wp-m-paid">दिया <b>${rupee(mPaid + Math.round(m.paidBonus))}</b></span>
            </div>
          </summary>
          <div class="wp-month-grid">
            <div><span>💰 कमाई</span><b>${rupee(mEarn)}</b></div>
            <div><span>💵 मज़दूरी दी</span><b>${rupee(Math.round(m.paidWage))}</b></div>
            <div><span>⏩ एडवांस</span><b>${rupee(Math.round(m.paidAdv))}</b></div>
            <div><span>🎁 बोनस</span><b>${rupee(Math.round(m.paidBonus))}</b></div>
            <div><span>📌 बाक़ी/फ़र्क़</span><b class="${mDue > 0 ? 'amt-out' : 'amt-in'}">${mDue > 0 ? rupee(mDue) : mDue === 0 ? '₹0 ✓' : `+${rupee(-mDue)}`}</b></div>
            <div><span>🧾 भुगतान गिनती</span><b>${m.payCount} बार</b></div>
          </div>
        </details>`;
      }).join('')}</div>`
    : '<div class="empty">अभी कोई हाज़िरी या काम दर्ज नहीं।</div>';

  const contractJobsHtml = contractJobs.length
    ? `<details class="card wp-section-fold">
        <summary><b>🔨 ठेका / पूरे किए काम (${jobsCount} काम · ${rupee(jobsEarned)})</b> <small>All completed contract jobs</small></summary>
        <div class="wp-jobs-list">
          ${contractJobs.map((j, idx) => {
            const dow = j.work_date ? DAY_HI[new Date(j.work_date + 'T12:00:00').getDay()] : '';
            return `<div class="wp-job-row">
              <div>
                <div class="item-name"><span class="row-sno sm">${idx + 1}</span>${esc(j.work)}</div>
                <div class="item-sub">📅 ${hiDate(j.work_date)}${dow ? ` · ${dow}` : ''} · ${j.parsed.count} × ${rupee(j.parsed.rate)}</div>
              </div>
              <div class="wp-job-r">
                <b>${rupee(j.parsed.total)}</b>
                ${isOwner() ? `<button type="button" class="del" data-wp-del-log="${j.id}" title="एडमिन: हटाएँ">🗑 हटाएँ</button>` : ''}
              </div>
            </div>`;
          }).join('')}
        </div>
      </details>`
    : '';

  pv.innerHTML = `
    <div class="wp-topbar">
      <button type="button" class="btn btn-soft small" id="wp-back">← सभी कारीगर<small>All workers</small></button>
      <div class="wp-topbar-r">
        <span class="wp-lock-pill">${isOwner() ? '👑 एडमिन अधिकार' : '🛡️ डेटा सुरक्षित'}</span>
        <button type="button" class="btn btn-soft small" id="wp-refresh">🔄 ताज़ा</button>
      </div>
    </div>

    <div class="card wp-hero">
      <div class="wp-hero-top">
        <div class="wp-avatar">${esc(String(w.name || '?').trim().slice(0, 1).toUpperCase())}</div>
        <div class="wp-id">
          <div class="wp-badges">
            <span class="wp-badge ${w.is_active ? 'is-active' : 'is-paused'}">${w.is_active ? '✅ काम चालू · Active' : '⏸ काम रुका · Paused'}</span>
            <span class="wp-badge ${contract ? 'is-contract' : 'is-daily'}">${contract ? '📋 ठेका · Contractual' : '📅 रोज़ाना · Daily Wage'}</span>
          </div>
          <h2>${esc(w.name)}</h2>
          <div class="wp-subline">${esc(role)} · <b>${rupee(w.daily_wage)}/${contract ? 'काम' : 'दिन'}</b>${phone10 ? ` · 📞 ${esc(phone10)}` : ''}</div>
        </div>
      </div>

      <div class="wp-meta-strip">
        <div><span>📅 जुड़ने की तारीख़ <small>Joined</small></span><b>${joinedDate ? hiDate(joinedDate) : '—'}</b></div>
        <div><span>⏸ कुल बार रुका <small>Paused</small></span><b>${pauseCount} बार</b></div>
        <div><span>▶ फिर शुरू <small>Restarted</small></span><b>${restartCount} बार</b></div>
        <div><span>📋 प्रकार बदलाव <small>Mode changes</small></span><b>${modeSwitchCount} बार</b></div>
      </div>
      ${loginEmail ? `<div class="wp-login-line">📲 ऐप लॉगिन ईमेल: <b>${esc(loginEmail)}</b></div>` : ''}

      <div class="wp-controls">
        <button type="button" class="btn wp-ctrl-theka" id="wp-swpt">${contract ? '📅 रोज़ाना करें' : '📋 ठेका करें'}<small>${contract ? 'Switch to Daily' : 'Switch to Theka'}</small></button>
        <button type="button" class="btn ${w.is_active ? 'wp-ctrl-pause' : 'wp-ctrl-resume'}" id="wp-toggle-act">${w.is_active ? '⏸ काम रोकें' : '▶ काम फिर शुरू करें'}<small>${w.is_active ? 'Pause work' : 'Restart work'}</small></button>
        <button type="button" class="btn btn-main" id="wp-pay-btn">💵 पैसे दें<small>Record payment</small></button>
        ${contract ? '<button type="button" class="btn btn-soft" id="wp-job-btn">🔨 काम जोड़ें<small>Add contract job</small></button>' : ''}
        <button type="button" class="btn btn-soft" id="wp-edit-btn">✏️ प्रोफ़ाइल बदलें<small>Edit details</small></button>
        ${phone10 ? `<a class="btn btn-soft" href="tel:${phone10}">📞 कॉल<small>Call</small></a><a class="btn btn-soft" href="https://wa.me/91${phone10}" target="_blank" rel="noopener">💬 WhatsApp<small>Message</small></a>` : ''}
        ${isOwner() ? `<button type="button" class="btn btn-soft btn-danger-soft" id="wp-del-worker">🗑️ कारीगर हटाएँ<small>Admin only</small></button>` : ''}
      </div>

      <div class="wp-safe-note">🛡️ <b>स्थायी सुरक्षित रिकॉर्ड:</b> जुड़ने, रुकने, फिर शुरू करने और हर रुपये का भुगतान हमेशा सुरक्षित रहता है। किसी भी स्थिति में डेटा नहीं मिटता — ${isOwner() ? 'केवल एडमिन (आप) ही डेटा हटा सकते हैं।' : 'डेटा हटाने का अधिकार केवल एडमिन के पास है।'}</div>
    </div>

    <div class="card wp-card">
      <h3 class="wp-card-title">💰 कुल कमाई और भुगतान का हिसाब <small>All-time money breakdown</small></h3>
      <div class="wp-kpis">
        <div class="wp-kpi is-earn"><span>कुल कमाई · Earned</span><b>${rupee(totalEarned)}</b><small>${fullDays} पूरे · ${halfDays} आधे${leaveDays ? ` · ${leaveDays} छुट्टी` : ''}${otHours ? ` · ${otHours}घं OT` : ''}${jobsCount ? ` · ${jobsCount} काम` : ''}</small></div>
        <div class="wp-kpi is-paid"><span>कुल भुगतान · Paid</span><b>${rupee(totalPaidAll)}</b><small>${allPay.length} बार भुगतान दर्ज</small></div>
        <div class="wp-kpi ${balCls}"><span>बैलेंस · Balance</span><b>${balLabel}</b><small>${bonusSum ? `बोनस ${rupee(Math.round(bonusSum))} अलग से` : 'मज़दूरी + एडवांस के आधार पर'}</small></div>
      </div>

      <div class="wp-breakdown-grid">
        <div class="wp-bd-box">
          <h4>भुगतान प्रकार अनुसार <small>By type</small></h4>
          <div class="wp-bd-row"><span>💰 मज़दूरी (Wage)</span><b>${rupee(Math.round(wageSum))} <small>(${wageCnt})</small></b></div>
          <div class="wp-bd-row"><span>⏩ एडवांस (Advance)</span><b>${rupee(Math.round(advSum))} <small>(${advCnt})</small></b></div>
          <div class="wp-bd-row"><span>🎁 बोनस (Bonus)</span><b>${rupee(Math.round(bonusSum))} <small>(${bonusCnt})</small></b></div>
        </div>
        <div class="wp-bd-box">
          <h4>भुगतान माध्यम अनुसार <small>By mode</small></h4>
          <div class="wp-bd-row"><span>💵 नकद (Cash)</span><b>${rupee(Math.round(cashSum))} <small>(${cashCnt})</small></b></div>
          <div class="wp-bd-row"><span>📱 UPI / ऑनलाइन</span><b>${rupee(Math.round(upiSum))} <small>(${upiCnt})</small></b></div>
          <div class="wp-bd-row"><span>📊 कुल दिए गए पैसे</span><b>${rupee(totalPaidAll)}</b></div>
        </div>
      </div>
    </div>

    <div class="card wp-card">
      <h3 class="wp-card-title">📅 जुड़ने, रुकने और फिर शुरू होने का रिकॉर्ड <small>Joining, Pause &amp; Restart history</small></h3>
      ${timelineHtml}
    </div>

    <div class="card wp-card">
      <div class="wp-pay-head">
        <h3 class="wp-card-title" style="margin:0">💵 सभी भुगतानों का पूरा विवरण <small>Complete payment breakdown (${allPay.length})</small></h3>
        <div class="wp-pay-filters">
          <select id="wp-pay-month" class="an-select" aria-label="महीना चुनें">
            <option value="all">📅 सभी महीने · All time</option>
            ${payMonthOptions.map((ym) => `<option value="${ym}">${esc(fmtYm(ym))}</option>`).join('')}
          </select>
          <div class="mini-seg" id="wp-pay-kind" role="group" aria-label="भुगतान प्रकार फ़िल्टर">
            <button type="button" data-wpk="all" class="is-on">सभी</button>
            <button type="button" data-wpk="wage">मज़दूरी</button>
            <button type="button" data-wpk="advance">एडवांस</button>
            <button type="button" data-wpk="bonus">बोनस</button>
          </div>
        </div>
      </div>
      <div id="wp-pay-summary-line" class="wp-pay-sumline"></div>
      <div id="wp-pay-rows" class="wp-pay-rows"></div>
    </div>

    ${contractJobsHtml}

    <div class="card wp-card">
      <h3 class="wp-card-title">🗓️ महीनेवार हाज़िरी और कमाई <small>Month-by-month summary (${monthsList.length})</small></h3>
      ${monthsHtml}
    </div>
  `;

  function renderProfilePayments() {
    const filtered = allPay.filter((p) => {
      if (workerProfileState.month !== 'all' && String(p.paid_on || '').slice(0, 7) !== workerProfileState.month) return false;
      if (workerProfileState.kind !== 'all' && p.kind !== workerProfileState.kind) return false;
      return true;
    });
    const sum = filtered.reduce((s, p) => s + Number(p.amount || 0), 0);
    const sumLine = $('#wp-pay-summary-line');
    if (sumLine) sumLine.innerHTML = `दिखाए गए भुगतान: <b>${filtered.length}</b> · कुल रक़म: <b>${rupee(Math.round(sum))}</b>`;
    const rowsBox = $('#wp-pay-rows');
    if (!rowsBox) return;
    if (!filtered.length) {
      rowsBox.innerHTML = '<div class="empty">इस फ़िल्टर में कोई भुगतान नहीं मिला।<br><small>No payments in this filter.</small></div>';
      return;
    }
    rowsBox.innerHTML = filtered.map((p, idx) => {
      const dow = p.paid_on ? DAY_HI[new Date(p.paid_on + 'T12:00:00').getDay()] : '';
      return `<div class="wp-pay-row">
        <div class="wp-pay-l">
          <div class="wp-pay-title"><span class="row-sno sm">${idx + 1}</span><b>${KIND[p.kind] || esc(p.kind)}</b> · <span>${MODE_ICON[p.mode] || ''} ${MODE[p.mode] || esc(p.mode)}</span></div>
          <div class="wp-pay-meta">📅 ${hiDate(p.paid_on)}${dow ? ` · ${dow}` : ''}${p.note ? ` · 📝 ${esc(p.note)}` : ''}</div>
        </div>
        <div class="wp-pay-r">
          <div class="amt-out">${rupee(p.amount)}</div>
          ${isOwner() ? `<div class="wp-pay-admin-ops"><button type="button" class="del edit" data-wp-editpay="${p.id}">✏️ ठीक करें</button><button type="button" class="del" data-wp-delpay="${p.id}" data-amt="${rupee(p.amount)}">🗑 हटाएँ</button></div>` : ''}
        </div>
      </div>`;
    }).join('');

    rowsBox.querySelectorAll('[data-wp-editpay]').forEach((b) => b.addEventListener('click', () => {
      if (!isOwner()) { toast('केवल एडमिन ही भुगतान बदल या हटा सकते हैं।'); return; }
      const p = allPay.find((x) => x.id === b.dataset.wpEditpay);
      if (p) openPayEdit(p, w.name);
    }));
    rowsBox.querySelectorAll('[data-wp-delpay]').forEach((b) => b.addEventListener('click', () => {
      if (!isOwner()) { toast('केवल एडमिन ही डेटा हटा सकते हैं। / Only admin can erase data.'); return; }
      ownerDelete('shop_worker_payments', b.dataset.wpDelpay, `${w.name} का भुगतान ${b.dataset.amt}`, () => openWorkerProfile(wid));
    }));
  }

  renderProfilePayments();

  $('#wp-back')?.addEventListener('click', () => closeWorkerProfile());
  $('#wp-refresh')?.addEventListener('click', () => openWorkerProfile(wid));
  $('#wp-swpt')?.addEventListener('click', () => switchWorkerPayType(wid, () => openWorkerProfile(wid)));
  $('#wp-toggle-act')?.addEventListener('click', () => toggleWorkerActive(wid, !w.is_active, () => openWorkerProfile(wid)));
  $('#wp-pay-btn')?.addEventListener('click', () => openPay(wid, w.name, Math.max(0, balanceDue)));
  $('#wp-job-btn')?.addEventListener('click', () => openJobSheet(wid, todayISO(), () => openWorkerProfile(wid)));
  $('#wp-edit-btn')?.addEventListener('click', () => {
    closeWorkerProfile(true);
    renderWorkers();
    editWorker(wid, true);
  });
  $('#wp-del-worker')?.addEventListener('click', () => {
    if (!isOwner()) { toast('केवल एडमिन ही कारीगर हटा सकते हैं।'); return; }
    ownerDelete('shop_workers', wid, w.name, async () => { await loadWorkers(); closeWorkerProfile(); });
  });
  $('#wp-pay-month')?.addEventListener('change', (ev) => {
    workerProfileState.month = ev.target.value;
    renderProfilePayments();
  });
  pv.querySelectorAll('#wp-pay-kind [data-wpk]').forEach((b) => b.addEventListener('click', () => {
    workerProfileState.kind = b.dataset.wpk;
    pv.querySelectorAll('#wp-pay-kind [data-wpk]').forEach((x) => x.classList.toggle('is-on', x === b));
    renderProfilePayments();
  }));
  pv.querySelectorAll('[data-wp-del-log]').forEach((b) => b.addEventListener('click', async () => {
    if (!isOwner()) { toast('केवल एडमिन ही डेटा हटा सकते हैं।'); return; }
    if (!confirm('एडमिन पुष्टि: यह रिकॉर्ड स्थायी रूप से हटाएँ?\nAdmin confirm: erase this log entry?')) return;
    const { error } = await supabase.from('daily_work_log').delete().eq('id', b.dataset.wpDelLog);
    if (error) { toast(friendly(error)); return; }
    toast('🗑 रिकॉर्ड हटाया गया');
    openWorkerProfile(wid);
  }));
}

let workerLogins = {};
let returnToProfileAfterEdit = null;
function editWorker(id, returnToProfile = false) {
  const w = workers.find((x) => x.id === id); if (!w) return;
  returnToProfileAfterEdit = returnToProfile ? id : null;
  const f = $('#worker-form'); if (f.login_email) f.login_email.value = workerLogins[w.id] || '';
  if (f.login_email && workerLogins[w.id] && $('#worker-login-fold')) $('#worker-login-fold').open = true;
  f.id.value = w.id;
  f.name.value = w.name;
  setWorkerPayType(isContractWorker(w) ? 'contract' : 'daily');
  const cleanRole = baseWorkType(w);
  const hasOpt = Array.from(f.work_type.options).some((o) => o.value === cleanRole);
  f.work_type.value = hasOpt ? cleanRole : 'अन्य';
  f.daily_wage.value = w.daily_wage;
  f.phone.value = w.phone || '';
  if (f.joined_on) {
    f.joined_on.value = w.created_at ? String(w.created_at).slice(0, 10) : todayISO();
    f.joined_on.disabled = true;
  }
  f.is_active.checked = w.is_active;
  $('#worker-save').innerHTML = '✔ बदलाव सेव करें <small>Save changes</small>';
  $('#worker-cancel').hidden = false;
  f.scrollIntoView({ behavior: 'smooth' });
}
function resetWorkerForm() {
  const f = $('#worker-form');
  f.reset();
  f.id.value = '';
  if (f.login_email) f.login_email.value = '';
  if ($('#worker-login-fold')) $('#worker-login-fold').open = false;
  if (f.joined_on) { f.joined_on.disabled = false; f.joined_on.value = todayISO(); f.joined_on.max = todayISO(); }
  setWorkerPayType('daily');
  f.is_active.checked = true;
  $('#worker-save').innerHTML = '➕ कारीगर जोड़ें <small>Add worker</small>';
  $('#worker-cancel').hidden = true;
}

// ---------- attendance ----------
let attTypeFilter = 'all';
const DAY_HI = ['रविवार', 'सोमवार', 'मंगलवार', 'बुधवार', 'गुरुवार', 'शुक्रवार', 'शनिवार'], DAY_EN = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const dayName = (iso) => { const d = new Date(iso + 'T00:00'); return `${DAY_HI[d.getDay()]} · ${DAY_EN[d.getDay()]}`; };
let workSet = null;
async function getWorkSet() { if (!workSet) { const { data } = await supabase.rpc('work_settings'); workSet = data || { start: '09:00', end: '18:00', grace: 10 }; } return workSet; }
const lateMark = (tin, ws) => { if (!tin) return ''; const [h, m] = ws.start.split(':').map(Number); const [a, b] = tin.split(':').map(Number); const d = a * 60 + b - (h * 60 + m); return d > Number(ws.grace || 0) ? `<span class="late">⏰ ${d} मिनट देर · Late ${d} min</span>` : '<span class="ontime">✔ समय पर · On time</span>'; };
function inoutHtml(wid, a, ws) {
  return `<div class="inout"><div class="io"><button type="button" data-io="in" data-w="${wid}" class="${a.check_in || a.in ? 'set' : ''}">⏱ आया<small> In</small></button><input type="time" data-iot="in" data-w="${wid}" value="${(a.check_in || a.in || '').slice(0, 5)}"></div>
    <div class="io"><button type="button" data-io="out" data-w="${wid}" class="${a.check_out || a.out ? 'set' : ''}">⏱ गया<small> Out</small></button><input type="time" data-iot="out" data-w="${wid}" value="${(a.check_out || a.out || '').slice(0, 5)}"></div></div>
    <div class="item-sub">${lateMark((a.check_in || a.in || '').slice(0, 5), ws)}</div>`;
}
function bindInOut(box, day, after) {
  box.querySelectorAll('[data-io]').forEach((b) => b.addEventListener('click', async () => {
    const { data, error } = await supabase.rpc('attendance_time', { p_worker: b.dataset.w, p_date: day, p_kind: b.dataset.io });
    if (error || !data?.ok) { toast(error ? friendly(error) : data.message); return; }
    bumpWorkerFreq(b.dataset.w, 1);
    toast(`${b.dataset.io === 'in' ? 'आया' : 'गया'} ${data.time} ✓`); after();
  }));
  box.querySelectorAll('[data-iot]').forEach((inp) => inp.addEventListener('change', async () => {
    if (!inp.value) return;
    const { data, error } = await supabase.rpc('attendance_time', { p_worker: inp.dataset.w, p_date: day, p_kind: inp.dataset.iot, p_time: inp.value });
    if (error || !data?.ok) { toast(error ? friendly(error) : data.message); return; }
    bumpWorkerFreq(inp.dataset.w, 1);
    toast('समय सेव ✓'); after();
  }));
}
function attJobHtml(w, jobs) {
  const jobEarn = jobs.reduce((s, j) => s + j.parsed.total, 0);
  const jobCount = jobs.reduce((s, j) => s + j.parsed.count, 0);
  const defRate = Number(w.daily_wage) || '';
  const listHtml = jobs.length ? `<div class="att-job-list">${jobs.map((j, idx) => `<div class="att-job-row">
    <span><span class="row-sno sm">${idx + 1}</span><b>${esc(j.work)}</b> · ${j.parsed.count} × ${rupee(j.parsed.rate)} = <b class="att-job-tot">${rupee(j.parsed.total)}</b></span>
    ${isOwner() ? `<button type="button" class="del" data-aj-del="${j.id}" aria-label="हटाएँ">✖</button>` : ''}
  </div>`).join('')}</div>` : '';
  return `<div class="att-job-box" data-aj-box="${w.id}">
    <div class="ap-head">
      <b>🔨 आज पूरे हुए काम <small>Completed jobs (Contract)</small></b>
      ${jobEarn > 0 ? `<span class="ap-tot">${jobCount} काम · ${rupee(jobEarn)}</span>` : `<span class="aj-rate-hint">${rupee(w.daily_wage)}/काम</span>`}
    </div>
    ${listHtml}
    <div class="att-job-form">
      <input type="text" data-aj-work="${w.id}" maxlength="200" autocomplete="off" placeholder="काम का नाम (जैसे: डबल बेड)">
      <div class="att-job-nums">
        <label><span>काम</span><input type="number" inputmode="decimal" min="0.25" step="any" value="1" data-aj-cnt="${w.id}"></label>
        <span class="aj-x">×</span>
        <label><span>रेट ₹</span><input type="number" inputmode="numeric" min="1" step="1" value="${defRate}" placeholder="₹" data-aj-rate="${w.id}"></label>
        <button type="button" class="btn btn-main small" data-aj-save="${w.id}">➕ जोड़ें</button>
      </div>
    </div>
  </div>`;
}
function attPayHtml(w, pays, paidSum) {
  const listHtml = pays.length ? `<div class="ap-paid-list">${pays.map((p, idx) => `<div class="ap-paid-row">
      <span><span class="row-sno sm">${idx + 1}</span><b>${rupee(p.amount)}</b> · ${KIND[p.kind] || esc(p.kind)} · ${MODE_ICON[p.mode] || ''} ${MODE[p.mode] || esc(p.mode)}${p.note ? `<small>📝 ${esc(p.note)}</small>` : ''}</span>
      ${isOwner() ? `<button type="button" class="del" data-ap-del="${p.id}" data-ap-amt="${rupee(p.amount)}">🗑 हटाएँ</button>` : ''}
    </div>`).join('')}</div>` : '';
  return `<div class="att-pay-box" data-ap-box="${w.id}">
    <div class="ap-head">
      <b>💰 आज दिए पैसे<small>Money paid</small></b>
      <div class="ap-head-r">
        ${paidSum > 0 ? `<span class="ap-tot">कुल ${rupee(paidSum)}</span>` : ''}
        <button type="button" class="ap-check-btn" data-ap-check="${w.id}">📊 पूरा हिसाब देखें</button>
      </div>
    </div>
    ${listHtml}
    <div class="ap-input-row">
      <input type="number" inputmode="numeric" min="1" step="1" enterkeyhint="done" data-ap-amt="${w.id}" placeholder="₹ रक़म / Amount">
      <button type="button" class="btn btn-main small" data-ap-save="${w.id}">✔ सेव</button>
    </div>
    <div class="ap-pills">
      <div class="ap-grp" data-ap-kind-grp="${w.id}">
        <button type="button" data-ap-kind="wage" class="is-on">💰 मज़दूरी</button>
        <button type="button" data-ap-kind="advance">⏩ एडवांस</button>
      </div>
      <div class="ap-grp" data-ap-mode-grp="${w.id}">
        <button type="button" data-ap-mode="cash" class="is-on">💵 नकद</button>
        <button type="button" data-ap-mode="upi">📱 UPI</button>
      </div>
    </div>
    <input type="text" class="ap-note" data-ap-note="${w.id}" maxlength="120" autocomplete="off" placeholder="📝 नोट (ज़रूरी नहीं) / Note">
  </div>`;
}

async function loadAttendance() {
  const day = $('#att-date').value;
  const ws = await getWorkSet();
  const dd = new Date(day + 'T12:00:00');
  $('#att-day').innerHTML = `${day === todayISO() ? 'आज · ' : ''}${dd.getDate()} ${dd.toLocaleDateString('hi-IN', { month: 'long' })} ${dd.getFullYear()} · ${DAY_HI[dd.getDay()]}<small>${DAY_EN[dd.getDay()]} · ${ws.start}–${ws.end}</small>`;
  const sortedAll = sortWorkersByFreq(workers);
  const allActive = sortedAll.filter((w) => w.is_active);
  const hasContract = allActive.some(isContractWorker);
  const typeSeg = $('#att-type-seg');
  if (typeSeg) {
    typeSeg.hidden = !hasContract;
    if (!hasContract) attTypeFilter = 'all';
    typeSeg.querySelectorAll('[data-at]').forEach((b) => b.classList.toggle('is-on', b.dataset.at === attTypeFilter));
  }
  const active = allActive.filter((w) => {
    if (attTypeFilter === 'contract') return isContractWorker(w);
    if (attTypeFilter === 'daily') return !isContractWorker(w);
    return true;
  });
  const box = $('#att-list');
  if (!allActive.length) {
    box.innerHTML = '<div class="empty">👥 पहले “कारीगर” में कारीगर जोड़ें।<br><small>Add workers first.</small></div>';
    $('#att-summary').innerHTML = '';
    if ($('#att-done-flag')) $('#att-done-flag').textContent = '';
    return;
  }
  const [attRes, payRes, logRes] = await Promise.all([
    supabase.from('shop_attendance').select('worker_id,status,overtime_hours,check_in,check_out').eq('work_date', day),
    supabase.from('shop_worker_payments').select('id,worker_id,amount,kind,mode,note').eq('paid_on', day).order('created_at', { ascending: true }),
    supabase.from('daily_work_log').select('id,worker_id,work,qty,created_at').eq('work_date', day).order('created_at', { ascending: true }),
  ]);
  if (attRes.error) { toast(friendly(attRes.error)); return; }
  const map = Object.fromEntries((attRes.data || []).map((a) => [a.worker_id, a]));
  const payByWorker = {};
  let dayPaidTotal = 0;
  (payRes.data || []).forEach((p) => {
    (payByWorker[p.worker_id] = payByWorker[p.worker_id] || []).push(p);
    dayPaidTotal += Number(p.amount || 0);
  });
  const jobsByWorker = {};
  (logRes.data || []).forEach((l) => {
    if (isStatusLog(l)) return;
    const parsed = parseContractJob(l);
    if (!parsed.isPriced) return;
    (jobsByWorker[l.worker_id] = jobsByWorker[l.worker_id] || []).push({ ...l, parsed });
  });

  if (!active.length) {
    box.innerHTML = '<div class="empty">इस प्रकार में कोई कारीगर नहीं है।</div>';
  } else {
    box.innerHTML = active.map((w, idx) => {
      const a = map[w.id] || {};
      const contract = isContractWorker(w);
      const role = baseWorkType(w);
      const wPays = payByWorker[w.id] || [];
      const wPaid = wPays.reduce((s, p) => s + Number(p.amount || 0), 0);
      const wJobs = jobsByWorker[w.id] || [];
      const wJobCnt = wJobs.reduce((s, j) => s + j.parsed.count, 0);
      const wJobEarn = wJobs.reduce((s, j) => s + j.parsed.total, 0);
      const subParts = [
        contract ? `<b class="contract-tag">ठेका</b> · ${esc(role)}` : esc(role),
        wJobEarn > 0 ? `<b class="af-job-amt">🔨 ${wJobCnt} काम · ${rupee(wJobEarn)}</b>` : '',
        wPaid > 0 ? `<b class="af-paid-amt">${rupee(wPaid)} दिया</b>` : '',
      ].filter(Boolean);
      const sub = subParts.join(' · ');
      const b = (s, label) => `<button type="button" data-w="${w.id}" data-s="${s}" class="${a.status === s ? 'is-on' : ''}">${label}</button>`;
      const otOrJobs = contract
        ? attJobHtml(w, wJobs)
        : `<label class="ot">⏱ ओवरटाइम घंटे <small>Overtime hours</small> <input type="number" min="0" max="12" step="0.5" inputmode="decimal" data-ot="${w.id}" value="${a.overtime_hours ? Number(a.overtime_hours) : ''}" placeholder="0"></label>`;
      return attFold('att', w, a, ws, sub, `<div class="att-btns">${b('present', '<span class="ic">✅</span>हाज़िर<small>Present</small>')}${b('half', '<span class="ic">🌗</span>आधा दिन<small>Half day</small>')}${b('absent', '<span class="ic">❌</span>नहीं आया<small>Absent</small>')}${b('paid_leave', '<span class="ic">🏖️</span>छुट्टी<small>Paid leave</small>')}</div>
        ${inoutHtml(w.id, a, ws)}
        ${otOrJobs}
        ${attPayHtml(w, wPays, wPaid)}`, idx + 1);
    }).join('');
  }
  bindFold(box, 'att');
  box.querySelectorAll('[data-undo-att]').forEach((b) => b.addEventListener('click', async () => {
    if (!isOwner()) { toast('केवल एडमिन ही हाज़िरी हटा सकते हैं। / Only admin can erase data.'); return; }
    const w = allActive.find((x) => x.id === b.dataset.undoAtt);
    if (!confirm(`${w?.name || ''} की ${day} की हाज़िरी हटाएँ?\nUndo this attendance?`)) return;
    const { error: e } = await supabase.from('shop_attendance').delete().eq('worker_id', b.dataset.undoAtt).eq('work_date', day);
    if (e) { toast(friendly(e)); return; } toast('↩️ हाज़िरी हटा दी'); loadAttendance();
  }));
  box.querySelectorAll('.att-btns button').forEach((btn) => btn.addEventListener('click', () => markAttendance(btn.dataset.w, btn.dataset.s)));
  box.querySelectorAll('[data-ot]').forEach((inp) => inp.addEventListener('change', () => saveOvertime(inp.dataset.ot, inp.value)));
  bindInOut(box, day, loadAttendance);

  // Contractual inline completed-job handlers
  async function saveAttJob(wid) {
    const wrap = box.querySelector(`[data-aj-box="${wid}"]`);
    if (!wrap) return;
    const workInp = wrap.querySelector(`[data-aj-work="${wid}"]`);
    const cntInp = wrap.querySelector(`[data-aj-cnt="${wid}"]`);
    const rateInp = wrap.querySelector(`[data-aj-rate="${wid}"]`);
    const work = (workInp?.value || '').trim();
    const count = Number(cntInp?.value) || 0;
    const rate = Math.round(Number(rateInp?.value) || 0);
    if (!work) { toast('पहले काम का नाम लिखें'); workInp?.focus(); return; }
    if (!(count > 0)) { toast('काम की संख्या लिखें'); cntInp?.focus(); return; }
    if (!(rate > 0)) { toast('प्रति काम रेट लिखें'); rateInp?.focus(); return; }
    const btn = wrap.querySelector(`[data-aj-save="${wid}"]`);
    if (btn) btn.disabled = true;
    const { error } = await supabase.from('daily_work_log').insert({
      work_date: day,
      worker_id: wid,
      work,
      qty: formatJobQty(count, rate),
    });
    if (btn) btn.disabled = false;
    if (error) { toast(friendly(error)); return; }
    bumpWorkerFreq(wid, 2);
    useAdd('dwork', work);
    attOpen.att = wid;
    toast(`✅ ${work} (${count} × ${rupee(rate)} = ${rupee(Math.round(count * rate))}) सेव ✓`);
    loadAttendance();
  }
  box.querySelectorAll('[data-aj-save]').forEach((b) => b.addEventListener('click', () => saveAttJob(b.dataset.ajSave)));
  box.querySelectorAll('[data-aj-work], [data-aj-cnt], [data-aj-rate]').forEach((inp) => inp.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter') {
      ev.preventDefault();
      saveAttJob(inp.dataset.ajWork || inp.dataset.ajCnt || inp.dataset.ajRate);
    }
  }));
  box.querySelectorAll('[data-aj-del]').forEach((b) => b.addEventListener('click', async () => {
    if (!isOwner()) { toast('केवल एडमिन ही डेटा हटा सकते हैं। / Only admin can erase data.'); return; }
    if (!confirm('यह पूरा हुआ काम हटाएँ?\nDelete this completed job?')) return;
    const { error: e } = await supabase.from('daily_work_log').delete().eq('id', b.dataset.ajDel);
    if (e) { toast(friendly(e)); return; }
    toast('🗑 काम हटा दिया');
    loadAttendance();
  }));

  // Inline per-worker payment bindings
  box.querySelectorAll('.ap-grp button').forEach((b) => b.addEventListener('click', () => {
    b.closest('.ap-grp').querySelectorAll('button').forEach((x) => x.classList.toggle('is-on', x === b));
  }));
  async function saveAttPayment(wid) {
    const wrap = box.querySelector(`[data-ap-box="${wid}"]`);
    if (!wrap) return;
    const amtInp = wrap.querySelector(`[data-ap-amt="${wid}"]`);
    const amount = Math.round(Number(amtInp?.value) || 0);
    if (!(amount > 0)) { toast('पहले रक़म लिखें / Enter amount first'); amtInp?.focus(); return; }
    const kind = wrap.querySelector('[data-ap-kind].is-on')?.dataset.apKind || 'wage';
    const mode = wrap.querySelector('[data-ap-mode].is-on')?.dataset.apMode || 'cash';
    const note = (wrap.querySelector(`[data-ap-note="${wid}"]`)?.value || '').trim() || null;
    const btn = wrap.querySelector(`[data-ap-save="${wid}"]`);
    const w = allActive.find((x) => x.id === wid);
    if (btn) btn.disabled = true;
    const { error } = await supabase.from('shop_worker_payments').insert({ worker_id: wid, amount, kind, mode, paid_on: day, note });
    if (btn) btn.disabled = false;
    if (error) { toast(friendly(error)); return; }
    bumpWorkerFreq(wid, 2);
    attOpen.att = wid;
    toast(`✅ ${w?.name || 'कारीगर'} को ${rupee(amount)} (${KIND[kind]} · ${MODE[mode]}) सेव ✓`);
    loadAttendance();
  }
  box.querySelectorAll('[data-ap-save]').forEach((b) => b.addEventListener('click', () => saveAttPayment(b.dataset.apSave)));
  box.querySelectorAll('[data-ap-amt], [data-ap-note]').forEach((inp) => inp.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter') { ev.preventDefault(); saveAttPayment(inp.dataset.apAmt || inp.dataset.apNote); }
  }));
  box.querySelectorAll('[data-ap-del]').forEach((b) => b.addEventListener('click', async () => {
    if (!isOwner()) { toast('केवल एडमिन ही डेटा हटा सकते हैं। / Only admin can erase data.'); return; }
    return ownerDelete('shop_worker_payments', b.dataset.apDel, `भुगतान ${b.dataset.apAmt} / Wage payment`, loadAttendance);
  }));

  box.querySelectorAll('[data-ap-check]').forEach((b) => b.addEventListener('click', () => {
    getAnalyticsMod().openWageAnalytics({ period: 'month', date: day, workerId: b.dataset.apCheck, focusPaid: true });
  }));

  summariseAttendance(map, allActive.length, ws, dayPaidTotal);
}
// Folded worker rows: one line each (name, status, in–out); tap a name to open only that worker.
const attOpen = { att: null, watt: null };
const AF_ST = { present: ['✅', 'हाज़िर'], half: ['🌗', 'आधा दिन'], absent: ['❌', 'नहीं आया'], paid_leave: ['🏖️', 'छुट्टी'] };
function attFold(screen, w, a, ws, sub, body, sno = null) {
  const st = AF_ST[a.status]; const tin = (a.check_in || '').slice(0, 5), tout = (a.check_out || '').slice(0, 5);
  const late = ws && lateMin(tin, ws); const ot = !isContractWorker(w) ? (Number(a.overtime_hours) || 0) : 0;
  const time = [tin && `${tin}${tout ? '–' + tout : ''}`, late && '⏰ देर', ot && `+${ot}घं OT`].filter(Boolean).join(' · ');
  return `<details class="item att-item att-fold ${a.status ? 'st-' + a.status : 'st-none'}" data-wid="${w.id}" ${attOpen[screen] === w.id ? 'open' : ''}>
    <summary><span class="af-name">${sno != null ? `<span class="row-sno">${sno}</span>` : ''}<span class="af-name-txt"><b>${esc(w.name)}</b><small>${sub}${time ? ' · ' + time : ''}</small></span></span><span class="af-st af-${a.status || 'none'}">${st ? `${st[0]} ${st[1]}` : '⏳ बाक़ी'}</span><span class="af-arrow" aria-hidden="true">›</span></summary>
    <div class="af-body">${body}${a.status && isOwner() ? `<button type="button" class="btn btn-soft small af-undo" data-undo-att="${w.id}">↩️ हाज़िरी हटाएँ<small>Undo (Admin)</small></button>` : ''}</div></details>`;
}
function bindFold(box, screen) {
  box.querySelectorAll('details.att-fold').forEach((d) => d.addEventListener('toggle', () => {
    if (d.open) {
      attOpen[screen] = d.dataset.wid;
      bumpWorkerFreq(d.dataset.wid, 0.5);
      box.querySelectorAll('details.att-fold[open]').forEach((o) => { if (o !== d) o.open = false; });
    }
    else if (attOpen[screen] === d.dataset.wid) attOpen[screen] = null;
  }));
}
const lateMin = (tin, ws) => { if (!tin) return 0; const [h, m] = ws.start.split(':').map(Number); const [a, b] = tin.split(':').map(Number); const d = a * 60 + b - (h * 60 + m); return d > Number(ws.grace || 0) ? d : 0; };
function summariseAttendance(map, total, ws, dayPaidTotal = 0) {
  const c = { present: 0, half: 0, absent: 0, paid_leave: 0, late: 0 };
  Object.values(map).forEach((a) => { if (c[a.status] != null) c[a.status]++; if (ws && lateMin((a.check_in || '').slice(0, 5), ws)) c.late++; });
  const left = total - Object.keys(map).filter((id) => workers.some((w) => w.id === id && w.is_active)).length;
  const flag = $('#att-done-flag');
  if (flag) {
    flag.classList.toggle('is-left', left > 0);
    flag.textContent = left > 0 ? `${left} बाक़ी` : '✓ सब हो गया';
  }
  $('#att-summary').innerHTML = `
    <div class="att-stat is-in"><span>हाज़िर</span><b>${c.present}</b>${c.half > 0 ? `<small>आधा ${c.half}</small>` : ''}</div>
    <div class="att-stat is-out"><span>नहीं आए</span><b>${c.absent}</b>${c.paid_leave > 0 ? `<small>छुट्टी ${c.paid_leave}</small>` : ''}</div>
    <div class="att-stat${c.late > 0 ? ' is-late' : ''}"><span>देर</span><b>${c.late}</b></div>
    <button type="button" class="att-stat is-paid is-paid-btn" id="att-paid-stat"><span>💵 आज दिया</span><b>${rupee(dayPaidTotal)}</b><small>देखें ›</small></button>`;
  $('#att-paid-stat')?.addEventListener('click', () => {
    getAnalyticsMod().openWageAnalytics({ period: 'day', date: $('#att-date')?.value || todayISO(), focusPaid: true });
  });
}
// Month report: one card per worker with counts, late days, overtime / jobs, money paid, score and a calendar of icons.
async function loadAttMonth() {
  const m = $('#att-month').value || todayISO().slice(0, 7); const ws = await getWorkSet();
  const active = sortWorkersByFreq(workers.filter((w) => w.is_active)); const box = $('#att-month-list');
  if (!active.length) { box.innerHTML = '<div class="empty">👥 पहले कारीगर जोड़ें।<br><small>Add workers first.</small></div>'; return; }
  const [attRes, payRes, logRes] = await Promise.all([
    supabase.from('shop_attendance').select('worker_id,work_date,status,overtime_hours,check_in').gte('work_date', monthStart(m)).lte('work_date', monthEnd(m)),
    supabase.from('shop_worker_payments').select('worker_id,amount').gte('paid_on', monthStart(m)).lte('paid_on', monthEnd(m)),
    supabase.from('daily_work_log').select('worker_id,work,qty').gte('work_date', monthStart(m)).lte('work_date', monthEnd(m)),
  ]);
  if (attRes.error) { toast(friendly(attRes.error)); return; }
  const by = {}; (attRes.data || []).forEach((a) => { (by[a.worker_id] = by[a.worker_id] || {})[a.work_date] = a; });
  const paidBy = {}; (payRes.data || []).forEach((p) => { paidBy[p.worker_id] = (paidBy[p.worker_id] || 0) + Number(p.amount || 0); });
  const jobsBy = {};
  (logRes.data || []).forEach((l) => {
    if (isStatusLog(l)) return;
    const p = parseContractJob(l);
    if (!p.isPriced) return;
    if (!jobsBy[l.worker_id]) jobsBy[l.worker_id] = { count: 0, total: 0 };
    jobsBy[l.worker_id].count += p.count;
    jobsBy[l.worker_id].total += p.total;
  });
  const [y, mo] = m.split('-').map(Number); const last = new Date(y, mo, 0).getDate(); const first = new Date(y, mo - 1, 1).getDay();
  const ICON = { present: '✅', half: '🌗', absent: '❌', paid_leave: '🏖️' };
  box.innerHTML = active.map((w, idx) => {
    const r = by[w.id] || {}; const list = Object.values(r); const n = (st) => list.filter((a) => a.status === st).length;
    const late = list.filter((a) => lateMin((a.check_in || '').slice(0, 5), ws)).length; const ot = list.reduce((x, a) => x + Number(a.overtime_hours || 0), 0);
    const mPaid = paidBy[w.id] || 0;
    const contract = isContractWorker(w);
    const jb = jobsBy[w.id] || { count: 0, total: 0 };
    const marked = list.length; const worked = n('present') + n('half') * 0.5 + n('paid_leave');
    const score = marked ? Math.round((worked / marked) * 70 + (1 - late / Math.max(1, n('present') + n('half'))) * 30) : null;
    const cells = Array.from({ length: first }, () => '<i></i>').concat(Array.from({ length: last }, (_, i) => { const d = `${m}-${String(i + 1).padStart(2, '0')}`; const a = r[d]; const lt = a && lateMin((a.check_in || '').slice(0, 5), ws); return `<i class="${a ? 'm-' + a.status : ''}${lt ? ' lt' : ''}${d === todayISO() ? ' td' : ''}"><b>${i + 1}</b>${a ? ICON[a.status] || '' : ''}</i>`; })).join('');
    return `<div class="item am-card"><div class="item-top"><div><div class="item-name"><span class="row-sno">${idx + 1}</span>${esc(w.name)}</div><div class="item-sub">${contract ? `<b class="contract-tag">ठेका</b> · ${esc(baseWorkType(w))}` : esc(baseWorkType(w))}${jb.total > 0 ? ` · <b class="af-job-amt">🔨 ${jb.count} काम (${rupee(jb.total)})</b>` : ''}${mPaid > 0 ? ` · <b class="af-paid-amt">${rupee(mPaid)} दिया</b>` : ''}</div></div>${score == null ? '' : `<div class="am-score ${score >= 85 ? 'hi' : score >= 60 ? 'mid' : 'lo'}">${score}<small>स्कोर · Score</small></div>`}</div>
      <div class="am-counts"><span class="in">✅ ${n('present')}<small>हाज़िर</small></span><span class="half">🌗 ${n('half')}<small>आधा</small></span><span class="out">❌ ${n('absent')}<small>नहीं आए</small></span><span class="leave">🏖️ ${n('paid_leave')}<small>छुट्टी</small></span><span class="late">⏰ ${late}<small>देर</small></span>${contract ? `<span>🔨 ${jb.count}<small>पूरे काम</small></span>` : `<span>➕ ${ot}<small>OT घंटे</small></span>`}</div>
      <div class="am-cal"><em>र</em><em>सो</em><em>मं</em><em>बु</em><em>गु</em><em>शु</em><em>श</em>${cells}</div></div>`;
  }).join('');
}
async function markAttendance(workerId, status) {
  const day = $('#att-date').value;
  const ot = document.querySelector(`[data-ot="${workerId}"]`)?.value;
  const { error } = await supabase.from('shop_attendance').upsert({ worker_id: workerId, work_date: day, status, overtime_hours: status === 'present' || status === 'half' ? Number(ot) || 0 : 0 }, { onConflict: 'worker_id,work_date' });
  if (error) { toast(friendly(error)); return; }
  bumpWorkerFreq(workerId, 2);
  toast('सेव हो गया ✓');
  loadAttendance();
}
async function saveOvertime(workerId, value) {
  const day = $('#att-date').value;
  const { data } = await supabase.from('shop_attendance').select('status').eq('worker_id', workerId).eq('work_date', day).maybeSingle();
  if (!data) { toast('पहले हाज़िरी लगाएँ, फिर ओवरटाइम'); return; }
  const { error } = await supabase.from('shop_attendance').update({ overtime_hours: Math.min(12, Math.max(0, Number(value) || 0)) }).eq('worker_id', workerId).eq('work_date', day);
  if (error) { toast(friendly(error)); return; }
  bumpWorkerFreq(workerId, 1);
  toast('ओवरटाइम सेव ✓');
}
// ---------- cash book ----------
let cboMode = 'existing';
let cboOrders = [];
let cboOrdersLoaded = false;
let cboSelected = null;
let cboPayType = 'किस्त';
let cboPayTypeManual = false;
let cboNewStage = 'received';
let cboNewStageManual = false;
let cboCustTimer = null;
let cboCustSeq = 0;

const isOrderIncome = () => attDir === 'in' && $('#cash-form')?.category?.value === ORDER_INCOME_CAT;

function syncCashOrderPanel() {
  const panel = $('#cb-order-panel');
  const row2 = $('#cq-party-note-row');
  if (!panel) return;
  const active = isOrderIncome();
  panel.hidden = !active;
  if (row2) row2.classList.toggle('is-note-only', active);
  if (!active) return;
  $('#cbo-existing').hidden = cboMode !== 'existing';
  $('#cbo-new').hidden = cboMode !== 'new';
  document.querySelectorAll('#cbo-mode-tabs [data-omode]').forEach((b) => {
    const on = b.dataset.omode === cboMode;
    b.classList.toggle('is-on', on);
    b.setAttribute('aria-selected', on ? 'true' : 'false');
  });
  if (cboMode === 'existing') {
    if (!cboOrdersLoaded) loadCashOrders();
    renderCashPickedOrder();
  }
  renderCashOrderMath();
}

async function loadCashOrders(force = false) {
  const listEl = $('#cbo-list');
  if (!listEl) return;
  if (cboOrdersLoaded && !force) { renderCashOrdersList(); return; }
  listEl.innerHTML = '<div class="cbo-empty">⏳ ऑर्डर लोड हो रहे हैं…</div>';
  const { data, error } = await supabase
    .from('orders')
    .select('id,order_number,customer_name,phone,total,status,created_at,order_items(product_name,quantity),customer_payment_submissions(amount,status)')
    .neq('status', 'cancelled')
    .order('created_at', { ascending: false })
    .limit(120);
  if (error) {
    listEl.innerHTML = `<div class="cbo-empty">${esc(friendly(error))}</div>`;
    return;
  }
  cboOrders = (data || []).map((o) => {
    const paid = (o.customer_payment_submissions || [])
      .filter((p) => p.status === 'verified')
      .reduce((s, p) => s + Number(p.amount || 0), 0);
    const total = Number(o.total || 0);
    const balance = Math.max(0, total - paid);
    const itemsText = (o.order_items || [])
      .map((i) => (Number(i.quantity) > 1 ? `${i.product_name} ×${i.quantity}` : i.product_name))
      .filter(Boolean)
      .join(', ');
    return {
      id: o.id,
      order_number: o.order_number || '',
      customer_name: o.customer_name || 'ग्राहक',
      phone: String(o.phone || '').slice(-10),
      total,
      paid,
      balance,
      itemsText: itemsText || 'फ़र्नीचर ऑर्डर',
      created_at: String(o.created_at || '').slice(0, 10),
      status: o.status || 'confirmed',
    };
  });
  cboOrders.sort((a, b) => {
    const ap = a.balance > 0.009 ? 0 : 1;
    const bp = b.balance > 0.009 ? 0 : 1;
    if (ap !== bp) return ap - bp;
    return b.created_at.localeCompare(a.created_at);
  });
  cboOrdersLoaded = true;
  if (cboSelected) {
    cboSelected = cboOrders.find((x) => x.id === cboSelected.id) || null;
  }
  renderCashOrdersList();
  renderCashPickedOrder();
  renderCashOrderMath();
}

function renderCashOrdersList() {
  const listEl = $('#cbo-list');
  if (!listEl) return;
  const q = ($('#cbo-search')?.value || '').trim().toLowerCase();
  let rows = cboOrders;
  if (q) {
    rows = cboOrders.filter((o) =>
      o.order_number.toLowerCase().includes(q) ||
      o.customer_name.toLowerCase().includes(q) ||
      o.phone.includes(q) ||
      o.itemsText.toLowerCase().includes(q)
    );
  } else {
    const dueOnly = cboOrders.filter((o) => o.balance > 0.009);
    rows = dueOnly.length ? dueOnly : cboOrders.slice(0, 20);
  }
  if (!rows.length) {
    listEl.innerHTML = `<div class="cbo-empty">${q ? 'कोई मिलता ऑर्डर नहीं मिला। नया ऑर्डर बनाने के लिए ऊपर “➕ नया ऑर्डर / बिक्री” दबाएँ।' : 'कोई बाक़ी ऑर्डर नहीं है। “➕ नया ऑर्डर / बिक्री” चुनें।'}</div>`;
    return;
  }
  listEl.innerHTML = rows.slice(0, 40).map((o, idx) => `
    <button type="button" class="cbo-item" data-cbord="${o.id}">
      <span class="row-sno sm">${idx + 1}</span>
      <span class="cbo-item-l">
        <b>#${esc(o.order_number)} · ${esc(o.customer_name)}</b>
        <small>${esc(o.itemsText)}${o.phone ? ` · 📱 ${esc(o.phone)}` : ''}</small>
      </span>
      <span class="cbo-item-r">
        <b class="${o.balance > 0.009 ? '' : 'is-paid'}">${o.balance > 0.009 ? `बाक़ी ${rupee(o.balance)}` : '✅ पूरा'}</b>
        <small>कुल ${rupee(o.total)} · मिला ${rupee(o.paid)}</small>
      </span>
    </button>
  `).join('');
  listEl.querySelectorAll('[data-cbord]').forEach((b) => b.addEventListener('click', () => {
    const found = cboOrders.find((x) => x.id === b.dataset.cbord);
    if (!found) return;
    cboSelected = found;
    cboPayTypeManual = false;
    renderCashPickedOrder();
    renderCashOrderMath();
    cbPreview();
    const amtInput = $('#cash-form')?.amount;
    if (amtInput && !amtInput.value) amtInput.focus({ preventScroll: true });
  }));
}

function renderCashPickedOrder() {
  const pickedEl = $('#cbo-picked');
  const pickerEl = $('#cbo-picker');
  const ptEl = $('#cbo-paytype');
  if (!pickedEl || !pickerEl) return;
  if (!cboSelected) {
    pickedEl.hidden = true;
    pickedEl.innerHTML = '';
    pickerEl.hidden = false;
    if (ptEl) ptEl.hidden = true;
    return;
  }
  pickerEl.hidden = true;
  pickedEl.hidden = false;
  if (ptEl) ptEl.hidden = false;
  pickedEl.innerHTML = `
    <div class="cbo-picked-l">
      <b>#${esc(cboSelected.order_number)} · ${esc(cboSelected.customer_name)}</b>
      <small>${esc(cboSelected.itemsText)}${cboSelected.phone ? ` · 📱 ${esc(cboSelected.phone)}` : ''}</small>
    </div>
    <button type="button" class="cbo-chg-btn" id="cbo-change-ord">बदलें / Change</button>
  `;
  $('#cbo-change-ord')?.addEventListener('click', () => {
    cboSelected = null;
    cboPayTypeManual = false;
    renderCashPickedOrder();
    renderCashOrderMath();
    cbPreview();
    $('#cbo-search')?.focus();
  });
}

function setCboPayType(pt, manual = false) {
  cboPayType = pt;
  if (manual) cboPayTypeManual = true;
  document.querySelectorAll('#cbo-paytype [data-pt]').forEach((b) => b.classList.toggle('is-on', b.dataset.pt === cboPayType));
}

function setCboNewStage(st, manual = false) {
  cboNewStage = st;
  if (manual) cboNewStageManual = true;
  document.querySelectorAll('#cbo-stage-btns [data-ost]').forEach((b) => b.classList.toggle('is-on', b.dataset.ost === cboNewStage));
}

function renderCashOrderMath() {
  const box = $('#cbo-math');
  if (!box) return;
  if (!isOrderIncome()) { box.hidden = true; return; }
  const amt = Number($('#cash-form')?.amount?.value) || 0;

  if (cboMode === 'existing') {
    if (!cboSelected) { box.hidden = true; return; }
    if (!cboPayTypeManual && amt > 0) {
      setCboPayType(amt >= cboSelected.balance - 0.01 ? 'बाक़ी पैसा' : 'किस्त', false);
    }
    const afterBal = Math.max(0, cboSelected.balance - amt);
    const over = amt > cboSelected.balance + 0.01;
    const paidFull = cboSelected.balance <= 0.009;
    box.hidden = false;
    box.className = 'cbo-math is-4';
    box.innerHTML = `
      <div><span>कुल</span><b>${rupee(cboSelected.total)}</b></div>
      <div><span>पहले मिला</span><b>${rupee(cboSelected.paid)}</b></div>
      <div class="is-in"><span>अभी मिला</span><b>${amt ? `+${rupee(amt)}` : '₹0'}</b></div>
      <div class="${afterBal > 0.009 ? 'is-out' : 'is-in'}"><span>नया बाक़ी</span><b>${afterBal > 0.009 ? rupee(afterBal) : '✅ पूरा'}</b></div>
      ${paidFull ? '<p class="cbo-math-warn">⚠️ इस ऑर्डर का पूरा पैसा पहले ही मिल चुका है।</p>' : over ? `<p class="cbo-math-warn">⚠️ बाक़ी सिर्फ़ ${rupee(cboSelected.balance)} है — इससे ज़्यादा नहीं जोड़ सकते।</p>` : ''}
    `;
    return;
  }

  const price = Number($('#cbo-price')?.value) || 0;
  if (!price && !amt) { box.hidden = true; return; }
  const rem = Math.max(0, price - amt);
  const over = price > 0 && amt > price + 0.01;
  box.hidden = false;
  box.className = 'cbo-math';
  box.innerHTML = `
    <div><span>कुल कीमत</span><b>${price ? rupee(price) : '₹ ?'}</b></div>
    <div class="is-in"><span>आज मिला</span><b>${amt ? rupee(amt) : '₹0'}</b></div>
    <div class="${price > 0 && rem > 0.009 ? 'is-out' : 'is-in'}"><span>बाक़ी</span><b>${!price ? '—' : rem > 0.009 ? rupee(rem) : '✅ पूरा'}</b></div>
    ${over ? `<p class="cbo-math-warn">⚠️ आज मिली रक़म (${rupee(amt)}) कुल कीमत (${rupee(price)}) से ज़्यादा है।</p>` : ''}
  `;
}

async function suggestCashCustomer(val) {
  const box = $('#cbo-cust-sugg');
  if (!box) return;
  const q = String(val || '').trim().replace(/[%,()]/g, '');
  const isDigits = /^\d+$/.test(q);
  if (q.length < (isDigits ? 4 : 2)) { box.hidden = true; box.innerHTML = ''; return; }
  const seq = ++cboCustSeq;
  const { data } = await supabase
    .from('orders')
    .select('customer_name,phone,city')
    .or(`customer_name.ilike.%${q}%,phone.ilike.%${q}%`)
    .order('created_at', { ascending: false })
    .limit(10);
  if (seq !== cboCustSeq) return;
  const seen = new Set();
  const picks = [];
  for (const r of (data || [])) {
    const ph = String(r.phone || '').replace(/\D/g, '').slice(-10);
    const key = ph || (r.customer_name || '').toLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    picks.push({ name: r.customer_name || '', ph, city: r.city || '' });
    if (picks.length >= 4) break;
  }
  if (!picks.length) { box.hidden = true; box.innerHTML = ''; return; }
  box.hidden = false;
  box.innerHTML = picks.map((c, idx) => `<button type="button" data-cbcs="${idx}"><b>🙋 ${esc(c.name)}</b><small>📱 ${esc(c.ph)}${c.city ? ` · ${esc(c.city)}` : ''}</small></button>`).join('');
  box.querySelectorAll('[data-cbcs]').forEach((b) => b.addEventListener('click', () => {
    const c = picks[Number(b.dataset.cbcs)];
    if (!c) return;
    if ($('#cbo-cname')) $('#cbo-cname').value = c.name;
    if ($('#cbo-cphone')) $('#cbo-cphone').value = c.ph;
    box.hidden = true; box.innerHTML = '';
    cbPreview();
    if (!$('#cbo-item')?.value.trim()) $('#cbo-item')?.focus();
    else $('#cbo-price')?.focus();
  }));
}

function resetCashOrderInputs() {
  cboSelected = null;
  cboPayTypeManual = false;
  cboNewStageManual = false;
  setCboPayType('किस्त', false);
  setCboNewStage('received', false);
  if ($('#cbo-search')) $('#cbo-search').value = '';
  if ($('#cbo-cname')) $('#cbo-cname').value = '';
  if ($('#cbo-cphone')) $('#cbo-cphone').value = '';
  if ($('#cbo-item')) $('#cbo-item').value = '';
  if ($('#cbo-qty')) $('#cbo-qty').value = '1';
  if ($('#cbo-price')) $('#cbo-price').value = '';
  if ($('#cbo-deadline')) $('#cbo-deadline').value = '';
  if ($('#cbo-cust-sugg')) { $('#cbo-cust-sugg').hidden = true; $('#cbo-cust-sugg').innerHTML = ''; }
}

function fillCategories(keepSelected = false) {
  const f = $('#cash-form');
  if (!keepSelected) f.category.value = '';
  const curVal = f.category.value;
  const used = useGet('cat-' + attDir);
  const box = $('#cat-tiles');

  const tileHtml = (list, firstSpan = false) => `<div class="cq-cat-grid">${list.map(([icon, hi, en], idx) => {
    const span = (firstSpan && idx === 0) || (!firstSpan && list.length % 2 === 1 && idx === list.length - 1) ? ' span2' : '';
    const on = curVal === hi ? ' is-on' : '';
    return `<button type="button" class="cq-cat-tile${span}${on}" data-cat="${esc(hi)}" data-ic="${esc(icon)}"><span class="cq-cat-ic">${icon}</span><span class="cq-cat-txt"><b>${esc(hi)}</b><small>${esc(en)}</small></span></button>`;
  }).join('')}</div>`;

  if (attDir === 'in') {
    box.innerHTML = tileHtml(CATS.in, true);
  } else {
    const byKey = Object.fromEntries(CATS.out.map((c) => [c[1], c]));
    const grp = CAT_OUT_GROUPS.find((g) => g.id === cashOutGroup) || CAT_OUT_GROUPS[0];
    let list;
    if (grp.id === 'daily') {
      const topUsed = Object.entries(used)
        .filter(([k, n]) => n > 0 && byKey[k])
        .sort((a, b) => b[1] - a[1])
        .map(([k]) => k);
      const picked = [...new Set([...topUsed, ...grp.defaults])].slice(0, 4);
      list = picked.map((k) => byKey[k]).filter(Boolean);
    } else {
      list = grp.keys.map((k) => byKey[k]).filter(Boolean);
    }
    const tabsHtml = `<div class="cq-grp-tabs" role="tablist" aria-label="ख़र्च के भाग">${CAT_OUT_GROUPS.map((g) => `<button type="button" role="tab" class="cq-grp-tab${g.id === grp.id ? ' is-on' : ''}" data-cgrp="${g.id}" aria-selected="${g.id === grp.id}">${g.icon} ${g.hi}<small>${g.en}</small></button>`).join('')}</div>`;
    const hint = grp.id === 'daily' ? '<p class="cq-cat-hint">👆 रोज़ के ख़र्च ऊपर हैं — बाक़ी के लिए माल, दुकान या घर/अन्य दबाएँ</p>' : '';
    box.innerHTML = tabsHtml + tileHtml(list, false) + hint;
    box.querySelectorAll('[data-cgrp]').forEach((tb) => tb.addEventListener('click', () => {
      cashOutGroup = tb.dataset.cgrp;
      fillCategories(true);
    }));
  }

  box.querySelectorAll('.cq-cat-tile').forEach((t) => t.addEventListener('click', () => {
    f.category.value = t.dataset.cat;
    box.querySelectorAll('.cq-cat-tile').forEach((x) => x.classList.toggle('is-on', x === t));
    syncCashOrderPanel();
    cbPreview();
    if (t.dataset.cat === ORDER_INCOME_CAT && attDir === 'in') {
      $('#cb-order-panel')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    } else if (!f.amount.value) {
      f.amount.focus({ preventScroll: true });
    } else {
      document.activeElement?.blur?.();
    }
  }));
  $('#cb-cat-q').innerHTML = attDir === 'in' ? 'पैसा कहाँ से आया? <small>Money in from</small>' : 'पैसा कहाँ गया? <small>Money spent on</small>';
  $('#cash-form').classList.toggle('is-out', attDir === 'out');
  const parties = Object.entries(useGet('party')).sort((a, b) => b[1] - a[1]).slice(0, 30).map((x) => x[0]);
  $('#cq-parties').innerHTML = parties.map((p) => `<option value="${esc(p)}">`).join('');
  syncCashOrderPanel();
  cbPreview();
}
// One plain sentence of what will be saved, so the person can check before saving.
function cbPreview() {
  const f = $('#cash-form'); const amt = Number(f.amount.value) || 0; const inn = attDir === 'in';
  const day = !f.entry_date.value ? '📅 ?' : f.entry_date.value === todayISO() ? 'आज' : hiDate(f.entry_date.value);
  const pickedEl = $('#cb-cat-picked');
  if (pickedEl) {
    const match = (CATS[attDir] || []).find((c) => c[1] === f.category.value);
    pickedEl.hidden = !f.category.value;
    pickedEl.textContent = f.category.value ? `✓ ${match ? match[0] + ' ' : ''}${f.category.value}` : '';
  }
  const btn = $('#cb-save');
  btn.className = `btn btn-big ${inn ? 'cb-in' : 'cb-out'}`;

  if (isOrderIncome()) {
    renderCashOrderMath();
    if (cboMode === 'existing') {
      const ordTxt = cboSelected ? `ऑर्डर #${esc(cboSelected.order_number)} (${esc(cboSelected.customer_name)}) · ${esc(cboPayType)}` : '<i>नीचे से ऑर्डर चुनें</i>';
      $('#cb-preview').innerHTML = [day, `⬇️ आया <b>${amt ? rupee(amt) : '₹ ?'}</b>`, ordTxt, `${MODE_ICON[cashMode]} ${MODE[cashMode]}`].join(' · ');
      btn.innerHTML = '✔ ऑर्डर में जोड़ें और सेव करें<small>Add to order &amp; save cash in</small>';
      return;
    }
    const nm = ($('#cbo-cname')?.value || '').trim();
    const it = ($('#cbo-item')?.value || '').trim();
    const pr = Number($('#cbo-price')?.value) || 0;
    const parts = [day, `⬇️ आया <b>${amt ? rupee(amt) : '₹ ?'}</b>`, `नया ऑर्डर${it ? `: ${esc(it)}` : ''}${pr ? ` (कुल ${rupee(pr)})` : ''}`];
    if (nm) parts.push(`ग्राहक: ${esc(nm)}`);
    parts.push(`${MODE_ICON[cashMode]} ${MODE[cashMode]}`);
    $('#cb-preview').innerHTML = parts.join(' · ');
    btn.innerHTML = '✔ नया ऑर्डर बनाएँ और सेव करें<small>Create order &amp; save cash in</small>';
    return;
  }

  const parts = [day, `${inn ? '⬇️ आया' : '⬆️ गया'} <b>${amt ? rupee(amt) : '₹ ?'}</b>`, f.category.value ? esc(f.category.value) : '<i>किस काम का?</i>', `${MODE_ICON[cashMode]} ${MODE[cashMode]}`];
  if (f.party.value.trim()) parts.push(`${inn ? 'से' : 'को'}: ${esc(f.party.value.trim())}`);
  $('#cb-preview').innerHTML = parts.join(' · ');
  btn.innerHTML = inn ? '✔ आया — सेव करें<small>Save money in</small>' : '✔ गया — सेव करें<small>Save money out</small>';
}
async function loadCashToday() {
  const { data } = await supabase.from('shop_cashbook').select('direction,amount').eq('entry_date', todayISO());
  const rows = data || [];
  const ti = rows.filter((r) => r.direction === 'in').reduce((x, r) => x + Number(r.amount), 0), to = rows.filter((r) => r.direction === 'out').reduce((x, r) => x + Number(r.amount), 0);
  $('#cash-today').innerHTML = `<p>📅 आज का हिसाब <small>Today · ${hiDate(todayISO())}</small></p><div><span class="in">⬇️ आया<b>${rupee(ti)}</b></span><span class="out">⬆️ गया<b>${rupee(to)}</b></span><span>💰 बचा<b>${rupee(ti - to)}</b></span></div>`;
}
async function loadCash() {
  loadDues();
  cboOrdersLoaded = false;
  if (isOrderIncome() && cboMode === 'existing') loadCashOrders(true);
  const m = $('#cash-month').value;
  const { data, error } = await supabase.from('shop_cashbook').select('*').gte('entry_date', monthStart(m)).lte('entry_date', monthEnd(m)).order('entry_date', { ascending: false }).order('created_at', { ascending: false });
  if (error) { toast(friendly(error)); return; }
  const rows = data || [];
  const tin = rows.filter((r) => r.direction === 'in').reduce((s, r) => s + Number(r.amount), 0);
  const tout = rows.filter((r) => r.direction === 'out').reduce((s, r) => s + Number(r.amount), 0);
  $('#cash-totals').innerHTML = `<div class="tot in"><span>⬇️ आया · In</span><b>${rupee(tin)}</b></div><div class="tot out"><span>⬆️ गया · Out</span><b>${rupee(tout)}</b></div><div class="tot"><span>💰 बचा · Left</span><b>${rupee(tin - tout)}</b></div>`;
  loadCashToday();
  const box = $('#cash-list');
  if (!rows.length) { box.innerHTML = '<div class="empty">इस महीने अभी कोई हिसाब नहीं लिखा।<br><small>No entries this month.</small></div>'; return; }
  const days = {}; rows.forEach((r) => { (days[r.entry_date] = days[r.entry_date] || []).push(r); });
  box.innerHTML = Object.entries(days).map(([d, list]) => {
    const di = list.filter((r) => r.direction === 'in').reduce((x, r) => x + Number(r.amount), 0), dout = list.filter((r) => r.direction === 'out').reduce((x, r) => x + Number(r.amount), 0);
    return `<details class="cb-day"><summary class="cb-day-head"><div class="cb-day-l"><b>📅 ${d === todayISO() ? 'आज · ' : ''}${hiDate(d)}</b><small>${dayName(d)} · ${list.length} एंट्री</small></div><span class="cb-day-r"><span class="amt-in">+${rupee(di)}</span><span class="amt-out">−${rupee(dout)}</span></span></summary><div class="cb-day-body">
      ${list.map((r, rIdx) => `<div class="cb-row ${r.direction}"><span class="row-sno sm">${rIdx + 1}</span><span class="cb-arrow">${r.direction === 'in' ? '⬇️' : '⬆️'}</span><div class="cb-what"><b>${esc(r.category)}</b><small>${MODE_ICON[r.mode] || ''} ${MODE[r.mode] || r.mode}${r.party ? ' · ' + esc(r.party) : ''}${r.note ? ' · ' + esc(r.note) : ''}</small></div><div class="cb-amt"><div class="${r.direction === 'in' ? 'amt-in' : 'amt-out'}">${r.direction === 'in' ? '+' : '−'}${rupee(r.amount)}</div>${(r.worker_payment_id || r.order_id) && !isOwner() ? `<small>${r.worker_payment_id ? 'मज़दूरी से' : 'ऑर्डर से'}</small>` : `<button type="button" class="del" data-del="${r.id}" data-cat="${esc(r.category)}">🗑 हटाएँ</button>`}</div></div>`).join('')}</div></details>`;
  }).join('');
  box.querySelectorAll('[data-del]').forEach((b) => b.addEventListener('click', async () => {
    if (isOwner()) return ownerDelete('shop_cashbook', b.dataset.del, b.dataset.cat, loadCash);
    if (!confirm('यह एंट्री हटा दें? एडमिन को “बदलाव का रिकॉर्ड” में दिखेगा।\nDelete? The admin will see it in the change history.')) return;
    const { error: e } = await supabase.from('shop_cashbook').delete().eq('id', b.dataset.del);
    if (e) { toast(friendly(e)); return; }
    toast('हटा दिया'); loadCash();
  }));
}

// ---------- wages (totals, date-wise filter, contractual jobs, bulk entry) ----------
let wageMode = 'month';
let wageTypeFilter = 'all';
let lastWageRows = [];
let bulkKind = 'wage';
let bulkMode = 'cash';
let bulkDayEarned = {};
let bulkDayPaid = {};
let jobOnSaved = null;
const ATT_LABEL = { present: '✅ हाज़िर', half: '🌗 आधा दिन', absent: '❌ नहीं आए', paid_leave: '🏖️ छुट्टी' };
const shiftISO = (days) => { const d = new Date(); d.setDate(d.getDate() + days); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const wageForAtt = (a, dailyWage) => {
  const dw = Number(dailyWage) || 0;
  const base = (a.status === 'present' || a.status === 'paid_leave') ? dw : a.status === 'half' ? dw / 2 : 0;
  const ot = (a.status === 'present' || a.status === 'half') ? (Number(a.overtime_hours) || 0) * (dw / 8) : 0;
  return base + ot;
};
function wageRange() {
  if (wageMode === 'day') {
    const d = $('#wage-day')?.value || todayISO();
    const short = d === todayISO() ? 'आज' : hiDate(d);
    return { from: d, to: d, label: `📆 ${hiDate(d)} · ${dayName(d)}`, short };
  }
  if (wageMode === 'range') {
    let from = $('#wage-from')?.value || monthStart(monthISO());
    let to = $('#wage-to')?.value || todayISO();
    if (from > to) { [from, to] = [to, from]; if ($('#wage-from')) $('#wage-from').value = from; if ($('#wage-to')) $('#wage-to').value = to; }
    const days = Math.round((new Date(to + 'T00:00') - new Date(from + 'T00:00')) / 86400000) + 1;
    return { from, to, label: `🗓️ ${hiDate(from)} – ${hiDate(to)} · ${days} दिन`, short: `${hiDate(from)}–${hiDate(to)}` };
  }
  const m = $('#wage-month')?.value || monthISO();
  const s = monthStart(m), e = monthEnd(m);
  return { from: s, to: e, label: `📅 ${hiDate(s)} – ${hiDate(e)}`, short: `${hiDate(s)}–${hiDate(e)}` };
}
function syncWageFilterUI() {
  document.querySelectorAll('#wage-mode-seg [data-wm]').forEach((b) => b.classList.toggle('is-on', b.dataset.wm === wageMode));
  document.querySelectorAll('#wage-type-seg [data-wt]').forEach((b) => b.classList.toggle('is-on', b.dataset.wt === wageTypeFilter));
  if ($('#wf-month-row')) $('#wf-month-row').hidden = wageMode !== 'month';
  if ($('#wf-day-row')) $('#wf-day-row').hidden = wageMode !== 'day';
  if ($('#wf-range-row')) $('#wf-range-row').hidden = wageMode !== 'range';
  const sel = $('#wage-worker-filter');
  if (sel) {
    const cur = sel.value;
    const sorted = sortWorkersByFreq(workers);
    const sig = sorted.map((w) => `${w.id}:${w.name}:${w.work_type}:${w.is_active ? 1 : 0}`).join('|');
    if (sel.dataset.sig !== sig) {
      sel.innerHTML = '<option value="">सभी कारीगर · All</option>' + sorted.map((w) => `<option value="${w.id}">${esc(w.name)} · ${esc(baseWorkType(w))}${isContractWorker(w) ? ' (ठेका)' : ''}${w.is_active ? '' : ' (रुका)'}</option>`).join('');
      sel.dataset.sig = sig;
    }
    sel.value = cur;
  }
}
function updateJobCalc() {
  const f = $('#job-form');
  if (!f) return;
  const c = Number(f.count?.value) || 0;
  const r = Number(f.rate?.value) || 0;
  const tot = Math.round(c * r);
  const bar = $('#job-calc-bar');
  if (bar) bar.innerHTML = `${c || 0} काम × ${rupee(r)} = <b>${rupee(tot)}</b>`;
}
function openJobSheet(workerId, defaultDate, onSaved) {
  const w = workers.find((x) => x.id === workerId);
  if (!w) return;
  const f = $('#job-form');
  f.reset();
  f.worker_id.value = w.id;
  f.work_date.value = defaultDate || (wageMode === 'day' ? ($('#wage-day')?.value || todayISO()) : todayISO());
  f.count.value = '1';
  f.rate.value = Number(w.daily_wage) > 0 ? String(Math.round(Number(w.daily_wage))) : '';
  $('#job-title').innerHTML = `🔨 ${esc(w.name)} — पूरा काम <small class="en">Log completed job</small>`;
  msg('#job-msg', '');
  jobOnSaved = onSaved || loadWages;
  updateJobCalc();
  $('#job-sheet').hidden = false;
  setTimeout(() => f.work.focus(), 60);
}
async function loadWages() {
  syncWageFilterUI();
  const { from, to, label, short } = wageRange();
  const filterWorker = $('#wage-worker-filter')?.value || '';
  const typeTag = wageTypeFilter === 'contract' ? 'ठेका' : wageTypeFilter === 'daily' ? 'रोज़ाना' : '';
  const wTag = filterWorker ? (workers.find((w) => w.id === filterWorker)?.name || '') : '';
  const periodText = [label, wTag, typeTag].filter(Boolean).join(' · ');
  const compactText = [short, wTag, typeTag].filter(Boolean).join(' · ');
  if ($('#wage-period-label')) $('#wage-period-label').textContent = periodText;
  if ($('#wage-filter-val')) $('#wage-filter-val').textContent = compactText;
  const box = $('#wage-list');
  const inBox = $('#wage-inactive-box');
  const payBox = $('#pay-list');
  box.innerHTML = '<div class="empty">लोड हो रहा है… <small>Loading…</small></div>';

  const [attRes, payRes, logRes] = await Promise.all([
    supabase.from('shop_attendance').select('worker_id,work_date,status,overtime_hours').gte('work_date', from).lte('work_date', to).order('work_date', { ascending: false }).limit(5000),
    supabase.from('shop_worker_payments').select('id,worker_id,paid_on,amount,kind,mode,note').gte('paid_on', from).lte('paid_on', to).order('paid_on', { ascending: false }).limit(5000),
    supabase.from('daily_work_log').select('id,worker_id,work_date,work,qty,created_at').gte('work_date', from).lte('work_date', to).order('work_date', { ascending: false }).limit(5000),
  ]);
  const err = attRes.error || payRes.error || logRes.error;
  if (err) { toast(friendly(err)); box.innerHTML = `<div class="empty">${esc(friendly(err))}</div>`; return; }

  const allAtt = attRes.data || [];
  const allPay = payRes.data || [];
  const allLogs = (logRes.data || []).filter((l) => !isStatusLog(l));
  wagePays = allPay;

  const sortedWorkers = sortWorkersByFreq(workers);
  const workerMap = new Map();
  sortedWorkers.forEach((w) => {
    workerMap.set(w.id, {
      id: w.id, name: w.name, work_type: w.work_type || '', role: baseWorkType(w),
      is_contract: isContractWorker(w), daily_wage: Number(w.daily_wage) || 0, is_active: !!w.is_active,
      full_days: 0, half_days: 0, leave_days: 0, absent_days: 0, ot_hours: 0,
      jobs_count: 0, jobs_earned: 0, jobs: [],
      earned: 0, advance: 0, wage_paid: 0, bonus: 0, days: [], payments: [],
    });
  });

  const matchesType = (w) => {
    if (!w) return false;
    if (wageTypeFilter === 'contract') return w.is_contract;
    if (wageTypeFilter === 'daily') return !w.is_contract;
    return true;
  };
  const matchesFilter = (w) => {
    if (!w) return false;
    if (filterWorker && w.id !== filterWorker) return false;
    return matchesType(w);
  };

  const byDate = {};
  const ensureDay = (d) => { if (!byDate[d]) byDate[d] = { date: d, present: 0, half: 0, jobs: 0, earned: 0, paid: 0 }; return byDate[d]; };

  allAtt.forEach((a) => {
    const w = workerMap.get(a.worker_id);
    if (!w) return;
    const e = w.is_contract ? 0 : wageForAtt(a, w.daily_wage);
    if (a.status === 'present') w.full_days++;
    else if (a.status === 'half') w.half_days++;
    else if (a.status === 'paid_leave') w.leave_days++;
    else if (a.status === 'absent') w.absent_days++;
    if (!w.is_contract && (a.status === 'present' || a.status === 'half')) w.ot_hours += Number(a.overtime_hours) || 0;
    w.earned += e;
    w.days.push({ date: a.work_date, status: a.status, ot: w.is_contract ? 0 : (Number(a.overtime_hours) || 0), earned: e });
    if (matchesFilter(w)) {
      const d = ensureDay(a.work_date);
      if (a.status === 'present' || a.status === 'paid_leave') d.present++;
      else if (a.status === 'half') d.half++;
      d.earned += e;
    }
  });

  allLogs.forEach((l) => {
    const w = workerMap.get(l.worker_id);
    if (!w) return;
    const parsed = parseContractJob(l);
    if (!parsed.isPriced) return;
    w.jobs_count += parsed.count;
    w.jobs_earned += parsed.total;
    w.earned += parsed.total;
    w.jobs.push({ ...l, parsed });
    if (matchesFilter(w)) {
      const d = ensureDay(l.work_date);
      d.jobs += parsed.count;
      d.earned += parsed.total;
    }
  });

  allPay.forEach((p) => {
    const w = workerMap.get(p.worker_id);
    const amt = Number(p.amount) || 0;
    if (w) {
      if (p.kind === 'advance') w.advance += amt;
      else if (p.kind === 'bonus') w.bonus += amt;
      else w.wage_paid += amt;
      w.payments.push(p);
    }
    if (matchesFilter(w)) {
      const d = ensureDay(p.paid_on);
      d.paid += amt;
    }
  });

  const allList = [...workerMap.values()]
    .filter((w) => w.is_active || w.days.length || w.jobs.length || w.payments.length)
    .map((w) => {
      const earned = Math.round(w.earned);
      const wagePaid = Math.round(w.wage_paid);
      const advance = Math.round(w.advance);
      const bonus = Math.round(w.bonus);
      const totalPaid = wagePaid + advance;
      const due = earned - totalPaid;
      return { ...w, earned, wage_paid: wagePaid, advance, bonus, total_paid: totalPaid, due };
    });

  lastWageRows = allList;
  const list = allList.filter((w) => matchesFilter(w));
  const allowedIds = new Set(list.map((w) => w.id));
  const payRows = allPay.filter((p) => allowedIds.has(p.worker_id));

  // Inactive workers with zero activity in this period (open full Karigar profile to review or restart)
  const silentInactive = [...workerMap.values()].filter((w) => !w.is_active && !w.days.length && !w.jobs.length && !w.payments.length && matchesFilter(w));
  if (inBox) {
    inBox.innerHTML = silentInactive.length ? `<details class="card inactive-fold">
      <summary><b>⏸ रुके हुए कारीगर (${silentInactive.length})</b> <small>Paused — open Karigar profile</small></summary>
      <div class="list inactive-list">
        ${silentInactive.map((w, idx) => `<div class="item is-inactive"><div class="item-top"><div><div class="item-name"><span class="row-sno">${idx + 1}</span>${esc(w.name)}</div><div class="item-sub">${esc(w.role)} · ${w.is_contract ? `ठेका · ${rupee(w.daily_wage)}/काम` : `रोज़ाना · ${rupee(w.daily_wage)}/दिन`}</div></div><button type="button" class="btn btn-soft btn-small" data-wage-profile="${w.id}">👤 प्रोफ़ाइल खोलें</button></div></div>`).join('')}
      </div>
    </details>` : '';
    inBox.querySelectorAll('[data-wage-profile]').forEach((b) => b.addEventListener('click', () => openWorkerProfile(b.dataset.wageProfile, { switchTab: true })));
  }

  // Total Wage Summary KPIs
  const totEarned = list.reduce((s, w) => s + w.earned, 0);
  const totWageOnly = list.reduce((s, w) => s + w.wage_paid, 0);
  const totAdvance = list.reduce((s, w) => s + w.advance, 0);
  const totBonus = list.reduce((s, w) => s + w.bonus, 0);
  const totPaid = totWageOnly + totAdvance;
  const totRemaining = list.reduce((s, w) => s + Math.max(0, w.due), 0);
  const totOverpaid = list.reduce((s, w) => s + Math.max(0, -w.due), 0);
  const remCount = list.filter((w) => w.due > 0).length;
  const totDays = list.reduce((s, w) => s + w.full_days + w.leave_days + w.half_days * 0.5, 0);
  const totJobs = list.reduce((s, w) => s + w.jobs_count, 0);

  $('#wage-totals').innerHTML = `
    <div class="tot neutral">
      <span>💰 कुल कमाई · Total earned</span>
      <b>${rupee(totEarned)}</b>
      <small>${list.length} कारीगर · ${totDays} दिन${totJobs ? ` · ${totJobs} काम` : ''}</small>
    </div>
    <div class="tot in">
      <span>✅ कुल भुगतान · Total paid</span>
      <b>${rupee(totPaid)}</b>
      <small>मज़दूरी ${rupee(totWageOnly)} · एडवांस ${rupee(totAdvance)}${totBonus ? ` · बोनस ${rupee(totBonus)}` : ''}</small>
    </div>
    <div class="tot ${totRemaining > 0 ? 'out' : 'in'}">
      <span>📌 देना बाक़ी · Remaining</span>
      <b>${rupee(totRemaining)}</b>
      <small>${remCount ? `${remCount} कारीगरों का बाक़ी` : 'सबका हिसाब पूरा ✓'}${totOverpaid ? ` · ज़्यादा ${rupee(totOverpaid)}` : ''}</small>
    </div>`;

  // Worker-wise cards
  if (!list.length) {
    box.innerHTML = '<div class="empty">चुनी हुई तारीख़ में कोई कारीगर या हिसाब नहीं मिला।<br><small>No records in this filter.</small></div>';
  } else {
    box.innerHTML = list.map((w, wIdx) => {
      const due = w.due;
      const cls = due > 0 ? 'pos' : due === 0 ? 'zero' : 'neg';
      const dueText = due > 0 ? `देना बाक़ी ${rupee(due)}<small>Remaining to pay</small>` : due === 0 ? 'हिसाब पूरा ✓<small>Settled</small>' : `ज़्यादा दिया ${rupee(-due)}<small>Overpaid</small>`;
      const peekMain = due > 0 ? `बाक़ी ${rupee(due)}` : due === 0 ? 'हिसाब पूरा ✓' : `ज़्यादा ${rupee(-due)}`;
      const payByDay = {};
      w.payments.forEach((p) => { payByDay[p.paid_on] = (payByDay[p.paid_on] || 0) + Number(p.amount || 0); });
      const attByDay = Object.fromEntries(w.days.map((d) => [d.date, d]));
      const jobsByDay = {};
      w.jobs.forEach((j) => { (jobsByDay[j.work_date] = jobsByDay[j.work_date] || []).push(j); });
      const allDates = [...new Set([...w.days.map((d) => d.date), ...w.jobs.map((j) => j.work_date), ...w.payments.map((p) => p.paid_on)])].sort().reverse();
      const detailsHtml = allDates.length ? `<details class="wage-details"><summary>📅 तारीख़वार विवरण (${allDates.length} दिन)</summary>
        <table class="wage-day-table"><thead><tr><th>#</th><th>तारीख़</th><th>${w.is_contract ? 'हाज़िरी / पूरे काम' : 'हाज़िरी'}</th><th class="r">कमाई</th><th class="r">दिया</th></tr></thead><tbody>
        ${allDates.map((d, dIdx) => {
          const a = attByDay[d]; const pd = payByDay[d] || 0; const dJobs = jobsByDay[d] || [];
          const dJobEarn = dJobs.reduce((s, j) => s + j.parsed.total, 0);
          const dayEarned = (a ? a.earned : 0) + dJobEarn;
          const attPart = a ? `${ATT_LABEL[a.status] || a.status}${a.ot ? ` +${a.ot}घं` : ''}` : '';
          const jobPart = dJobs.map((j) => `<div class="wd-job-line">🔨 ${esc(j.work)} (${j.parsed.count}×${rupee(j.parsed.rate)})${isOwner() ? ` <button type="button" class="del" data-del-job="${j.id}" aria-label="हटाएँ">✖</button>` : ''}</div>`).join('');
          return `<tr><td>${dIdx + 1}</td><td>${hiDate(d)}</td><td>${attPart || (jobPart ? '' : '—')}${jobPart}</td><td class="r">${dayEarned ? rupee(dayEarned) : '—'}</td><td class="r">${pd ? `<b class="bulk-row__paid">${rupee(pd)}</b>` : '—'}</td></tr>`;
        }).join('')}
        </tbody></table></details>` : '';

      const rateBlock = w.is_contract
        ? `<div class="wage-base">रेट प्रति काम<small>Per job rate</small><b>${rupee(w.daily_wage)}</b></div>`
        : `<div class="wage-base">रोज़ की मज़दूरी<small>Daily wage</small><b>${rupee(w.daily_wage)}</b></div>`;

      const statsGrid = w.is_contract
        ? `<div class="wage-grid"><div>🔨 पूरे काम<small>Jobs done</small><b>${w.jobs_count}</b></div><div>📅 हाज़िर दिन<small>Present days</small><b>${w.full_days + w.half_days * 0.5}</b></div><div>💰 कमाई<small>Job earnings</small><b>${rupee(w.earned)}</b></div><div>⏩ एडवांस<small>Advance</small><b>${rupee(w.advance)}</b></div><div>💵 कुल दिया<small>Paid</small><b>${rupee(w.total_paid)}</b></div><div>📌 बाक़ी<small>Due</small><b>${rupee(Math.max(0, due))}</b></div></div>`
        : `<div class="wage-grid"><div>✅ पूरे दिन<small>Full days</small><b>${w.full_days}</b></div><div>🌗 आधे दिन<small>Half days</small><b>${w.half_days}</b></div><div>🏖️ छुट्टी · ⏱ OT<small>Leave · OT</small><b>${w.leave_days} · ${Number(w.ot_hours)}घं</b></div><div>💰 कमाई<small>Earned</small><b>${rupee(w.earned)}</b></div><div>⏩ एडवांस<small>Advance</small><b>${rupee(w.advance)}</b></div><div>💵 कुल दिया<small>Paid</small><b>${rupee(w.total_paid)}</b></div></div>`;

      const statusMeta = [
        w.is_contract ? '<b class="contract-tag">📋 ठेका</b>' : '',
        esc(w.role),
        `दिया ${rupee(w.total_paid)}`,
        w.is_active ? '' : '<b class="paused-tag">⏸ रुका</b>',
      ].filter(Boolean).join(' · ');

      return `<div class="item wage-item${w.is_active ? '' : ' is-inactive'}"><div class="item-top"><div><div class="item-name"><span class="row-sno">${wIdx + 1}</span>${esc(w.name)}</div><div class="item-sub">${statusMeta}</div></div><div class="wage-peek ${cls}"><b>${peekMain}</b><small>कमाई ${rupee(w.earned)}</small></div></div>
        <div class="wage-head"><div class="due ${cls}">${dueText}</div>${rateBlock}</div>
        ${statsGrid}
        ${w.bonus ? `<div class="item-sub" style="margin-top:6px">🎁 बोनस / Bonus: <b>${rupee(w.bonus)}</b></div>` : ''}
        <div class="row-btns" style="margin-top:10px">
          ${w.is_contract ? `<button type="button" class="btn btn-soft btn-small btn-job-add" data-add-job="${w.id}">🔨 पूरा काम जोड़ें</button>` : ''}
          <button type="button" class="btn btn-main btn-small" data-pay="${w.id}" data-name="${esc(w.name)}" data-due="${Math.max(0, due)}">💵 पैसे दें</button>
          <button type="button" class="btn btn-soft btn-small" data-wage-profile="${w.id}">👤 प्रोफ़ाइल देखें</button>
          ${isOwner() && w.total_paid + w.bonus > 0 ? `<button type="button" class="btn btn-soft btn-small btn-reduce" data-reduce="${w.id}" data-name="${esc(w.name)}">➖ घटाएँ</button>` : ''}
        </div>
        ${detailsHtml}</div>`;
    }).join('');
    box.querySelectorAll('[data-add-job]').forEach((b) => b.addEventListener('click', () => openJobSheet(b.dataset.addJob)));
    box.querySelectorAll('[data-pay]').forEach((b) => b.addEventListener('click', () => openPay(b.dataset.pay, b.dataset.name, b.dataset.due)));
    box.querySelectorAll('[data-reduce]').forEach((b) => b.addEventListener('click', () => openReduce(b.dataset.reduce, b.dataset.name)));
    box.querySelectorAll('[data-wage-profile]').forEach((b) => b.addEventListener('click', () => openWorkerProfile(b.dataset.wageProfile, { switchTab: true })));
    box.querySelectorAll('[data-del-job]').forEach((b) => b.addEventListener('click', async () => {
      if (!isOwner()) { toast('केवल एडमिन ही डेटा हटा सकते हैं। / Only admin can erase data.'); return; }
      if (!confirm('यह पूरा हुआ काम हटाएँ?\nDelete this completed job?')) return;
      const { error: e } = await supabase.from('daily_work_log').delete().eq('id', b.dataset.delJob);
      if (e) { toast(friendly(e)); return; }
      toast('🗑 काम हटा दिया');
      loadWages();
    }));
  }

  // Date-wise breakdown table (multi-day periods)
  const dateSec = $('#wage-date-section');
  const dateEntries = Object.values(byDate).sort((a, b) => b.date.localeCompare(a.date));
  if (from !== to && dateEntries.length) {
    dateSec.hidden = false;
    $('#wage-date-box').innerHTML = `<div class="card" style="padding:10px"><table class="wage-day-table wage-date-table">
      <thead><tr><th>#</th><th>तारीख़</th><th class="r">हाज़िर / काम</th><th class="r">कमाई</th><th class="r">भुगतान</th></tr></thead>
      <tbody>${dateEntries.map((d, dIdx) => `<tr data-pick-day="${d.date}"><td>${dIdx + 1}</td><td><b>${hiDate(d.date)}</b> <small>${DAY_HI[new Date(d.date + 'T00:00').getDay()]}</small></td><td class="r">${d.present}${d.half ? ` + ${d.half}½` : ''}${d.jobs ? ` · 🔨${d.jobs}` : ''}</td><td class="r">${rupee(d.earned)}</td><td class="r"><b class="bulk-row__paid">${rupee(d.paid)}</b></td></tr>`).join('')}</tbody>
    </table></div>`;
    $('#wage-date-box').querySelectorAll('[data-pick-day]').forEach((tr) => tr.addEventListener('click', () => {
      wageMode = 'day';
      $('#wage-day').value = tr.dataset.pickDay;
      loadWages();
    }));
  } else {
    dateSec.hidden = true;
  }

  // Date & day-wise collapsible payments history
  if ($('#pay-list-heading')) {
    const paySum = payRows.reduce((s, p) => s + Number(p.amount || 0), 0);
    $('#pay-list-heading').innerHTML = `💵 दिए गए पैसे (${payRows.length} · ${rupee(paySum)}) <small class="en">Payments</small>`;
  }
  if (!payRows.length) {
    payBox.innerHTML = '<div class="empty">इस अवधि में कोई भुगतान दर्ज नहीं।<br><small>No payments in this period.</small></div>';
  } else {
    const name = (id) => workers.find((w) => w.id === id)?.name || '';
    const grouped = [];
    const gmap = new Map();
    payRows.forEach((p, idx) => {
      if (!gmap.has(p.paid_on)) { const g = { date: p.paid_on, total: 0, items: [] }; gmap.set(p.paid_on, g); grouped.push(g); }
      const g = gmap.get(p.paid_on);
      g.total += Number(p.amount || 0);
      g.items.push({ p, idx });
    });
    payBox.innerHTML = grouped.map((g) => {
      const dow = new Date(g.date + 'T12:00:00').getDay();
      return `<details class="card pay-day-fold">
        <summary class="pay-day-summary">
          <span class="pay-day-title">
            <b>📅 ${hiDate(g.date)} · ${DAY_HI[dow]}</b>
            <small>${DAY_EN[dow]} · ${g.items.length} भुगतान</small>
          </span>
          <span class="pay-day-sum">${rupee(g.total)}</span>
        </summary>
        <div class="pay-day-body">
          ${g.items.map(({ p, idx }, pIdx) => `<div class="item pay-row-item" data-nofold data-pworker="${p.worker_id}"><div class="item-top"><div><div class="item-name"><span class="row-sno sm">${pIdx + 1}</span>${esc(name(p.worker_id))} · ${KIND[p.kind] || p.kind}</div><div class="item-sub">${hiDate(p.paid_on)} · ${MODE_ICON[p.mode] || ''} ${MODE[p.mode] || p.mode}${p.note ? ' · ' + esc(p.note) : ''}</div></div><div style="text-align:right"><div class="amt-out">${rupee(p.amount)}</div>${isOwner() ? `<button type="button" class="del edit" data-editpay="${idx}">✏️ ठीक करें</button> <button type="button" class="del" data-delpay="${p.id}">🗑 हटाएँ</button>` : ''}</div></div></div>`).join('')}
        </div>
      </details>`;
    }).join('');
    payBox.querySelectorAll('[data-editpay]').forEach((b) => b.addEventListener('click', () => {
      if (!isOwner()) { toast('केवल एडमिन ही भुगतान बदल या हटा सकते हैं।'); return; }
      const p = payRows[b.dataset.editpay]; openPayEdit(p, name(p.worker_id));
    }));
    payBox.querySelectorAll('[data-delpay]').forEach((b) => b.addEventListener('click', async () => {
      if (!isOwner()) { toast('केवल एडमिन ही डेटा हटा सकते हैं। / Only admin can erase data.'); return; }
      return ownerDelete('shop_worker_payments', b.dataset.delpay, 'मज़दूरी भुगतान / Wage payment', loadWages);
    }));
  }

  if (!$('#bulk-pay-card')?.hidden) refreshBulkContext(true);
}

// ---------- bulk wage entry (one date for all employees) ----------
function setBulkKind(k) { bulkKind = k; document.querySelectorAll('#bulk-kind [data-kind]').forEach((b) => b.classList.toggle('is-on', b.dataset.kind === k)); }
function setBulkMode(m) { bulkMode = m; document.querySelectorAll('#bulk-mode [data-mode]').forEach((b) => b.classList.toggle('is-on', b.dataset.mode === m)); }
function updateBulkLive() {
  let count = 0, total = 0;
  document.querySelectorAll('#bulk-rows .bulk-amt').forEach((inp) => {
    const v = Number(inp.value) || 0;
    inp.closest('.bulk-row')?.classList.toggle('has-val', v > 0);
    if (v > 0) { count++; total += v; }
  });
  const live = $('#bulk-live');
  if (live) live.innerHTML = `<span>${count} कारीगर · <small>${count} workers</small></span><b>${rupee(total)}</b>`;
}
async function refreshBulkContext(preserveValues = false) {
  const date = $('#bulk-date')?.value || todayISO();
  const prev = {};
  if (preserveValues) {
    document.querySelectorAll('#bulk-rows .bulk-amt').forEach((inp) => { if (inp.value) prev[inp.dataset.wid] = inp.value; });
  }
  const rowsBox = $('#bulk-rows');
  const dueMap = Object.fromEntries(lastWageRows.map((w) => [w.id, w.due]));
  const activeList = sortWorkersByFreq(workers.filter((w) => w.is_active || (dueMap[w.id] || 0) > 0));
  if (!activeList.length) {
    rowsBox.innerHTML = '<div class="empty">पहले “कारीगर” में कारीगर जोड़ें।</div>';
    updateBulkLive();
    return;
  }
  const [attRes, payRes, logRes] = await Promise.all([
    supabase.from('shop_attendance').select('worker_id,status,overtime_hours').eq('work_date', date),
    supabase.from('shop_worker_payments').select('worker_id,amount,kind').eq('paid_on', date),
    supabase.from('daily_work_log').select('worker_id,work,qty').eq('work_date', date),
  ]);
  const attMap = Object.fromEntries((attRes.data || []).map((a) => [a.worker_id, a]));
  const jobMap = {};
  (logRes.data || []).forEach((l) => {
    if (isStatusLog(l)) return;
    const p = parseContractJob(l);
    if (!p.isPriced) return;
    if (!jobMap[l.worker_id]) jobMap[l.worker_id] = { count: 0, total: 0 };
    jobMap[l.worker_id].count += p.count;
    jobMap[l.worker_id].total += p.total;
  });
  bulkDayEarned = {};
  bulkDayPaid = {};
  (payRes.data || []).forEach((p) => { bulkDayPaid[p.worker_id] = (bulkDayPaid[p.worker_id] || 0) + (Number(p.amount) || 0); });
  activeList.forEach((w) => {
    const a = attMap[w.id];
    const jb = jobMap[w.id];
    const attEarn = a ? workerWageForAtt(a, w) : 0;
    bulkDayEarned[w.id] = Math.round(attEarn + (jb ? jb.total : 0));
  });

  rowsBox.innerHTML = activeList.map((w, bIdx) => {
    const a = attMap[w.id];
    const jb = jobMap[w.id];
    const contract = isContractWorker(w);
    const dayEarn = bulkDayEarned[w.id] || 0;
    const paidToday = bulkDayPaid[w.id] || 0;
    const due = dueMap[w.id] ?? 0;
    const workMeta = contract
      ? `${jb ? `🔨 ${jb.count} काम (${rupee(jb.total)})` : 'आज कोई काम नहीं'}${a ? ` · ${ATT_LABEL[a.status] || a.status}` : ''}`
      : (a ? `${ATT_LABEL[a.status] || a.status}${a.overtime_hours ? ` +${Number(a.overtime_hours)}घं` : ''} (${rupee(dayEarn)})` : 'हाज़िरी नहीं लगी');
    return `<div class="bulk-row${prev[w.id] ? ' has-val' : ''}">
      <div class="bulk-row__info">
        <div class="bulk-row__name"><span class="row-sno sm">${bIdx + 1}</span>${esc(w.name)}${contract ? ' <span class="contract-tag">ठेका</span>' : ''}</div>
        <div class="bulk-row__meta">${esc(baseWorkType(w))} · ${rupee(w.daily_wage)}/${contract ? 'काम' : 'दिन'} · ${workMeta}</div>
        <div class="bulk-row__meta">${due > 0 ? `<span class="bulk-row__due">बाक़ी ${rupee(due)}</span>` : 'बाक़ी ₹0'}${paidToday ? ` · <span class="bulk-row__paid">${hiDate(date)} को दिया ${rupee(paidToday)}</span>` : ''}</div>
      </div>
      <input type="number" class="bulk-amt" data-wid="${w.id}" inputmode="numeric" min="0" step="1" placeholder="₹ 0" aria-label="${esc(w.name)} की रक़म" value="${esc(prev[w.id] || '')}">
    </div>`;
  }).join('');
  rowsBox.querySelectorAll('.bulk-amt').forEach((inp) => inp.addEventListener('input', updateBulkLive));
  updateBulkLive();
}
function openBulkPay() {
  const card = $('#bulk-pay-card');
  const opening = card.hidden;
  card.hidden = !opening;
  if (!opening) return;
  $('#bulk-date').value = wageMode === 'day' ? ($('#wage-day').value || todayISO()) : todayISO();
  msg('#bulk-msg', '');
  refreshBulkContext(false);
  card.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

// ➖ Reduce: take an amount off what was paid in the selected period (newest payment first; a payment that reaches 0 is removed)
let wagePays = [], reduceWorker = null;
function paidByKind(workerId) { const t = { wage: 0, advance: 0, bonus: 0 }; wagePays.filter((p) => p.worker_id === workerId).forEach((p) => { t[p.kind] += Number(p.amount) || 0; }); return t; }
function reduceInfo() {
  const t = paidByKind(reduceWorker); const f = $('#pay-form');
  $('#pay-was').innerHTML = `इस महीने दिया: 💰 मज़दूरी <b>${rupee(t.wage)}</b> · ⏩ एडवांस <b>${rupee(t.advance)}</b> · 🎁 बोनस <b>${rupee(t.bonus)}</b><br>${KIND[payKind]} में से ज़्यादा से ज़्यादा ${rupee(t[payKind])} घटा सकते हैं। <span class="en">Paid this month; you can reduce up to ${rupee(t[payKind])} from ${payKind}.</span>`;
  f.amount.max = t[payKind] || '';
}
function openReduce(workerId, name) {
  if (!isOwner()) { toast('केवल एडमिन ही भुगतान घटा या हटा सकते हैं। / Only admin can erase data.'); return; }
  const f = $('#pay-form'); f.reset(); f.worker_id.value = workerId; f.pay_id.value = ''; f.dataset.mode = 'reduce'; reduceWorker = workerId;
  const t = paidByKind(workerId);
  setPayKind(t.wage > 0 ? 'wage' : t.advance > 0 ? 'advance' : 'bonus');
  $('#pay-title').textContent = `➖ ${name} — दिया हुआ घटाएँ`; $('#pay-msg').textContent = '';
  $('#pay-was').hidden = false; reduceInfo();
  $('#pay-hint').innerHTML = 'ग़लत ज़्यादा लिखा था? जितना ज़्यादा लिखा, उतना यहाँ लिखें। “रोज़ का हिसाब” भी अपने आप ठीक हो जाएगा। <span class="en">Enter how much was entered too much; the cash book is corrected too.</span>';
  document.querySelectorAll('.pay-only').forEach((x) => { x.hidden = true; });
  $('#pay-sheet').hidden = false; f.amount.focus();
}
async function saveReduce() {
  if (!isOwner()) { toast('केवल एडमिन ही भुगतान घटा या हटा सकते हैं।'); return; }
  const f = $('#pay-form'); const amt = Math.round(Number(f.amount.value) * 100) / 100; const t = paidByKind(reduceWorker);
  if (!(amt > 0)) { msg('#pay-msg', 'कितना घटाना है, लिखें। / Enter the amount to reduce.'); f.amount.focus(); return; }
  if (amt > t[payKind] + 0.001) { msg('#pay-msg', `${KIND[payKind]} में इस महीने सिर्फ़ ${rupee(t[payKind])} दिया है। / Only ${rupee(t[payKind])} paid as ${payKind}.`); f.amount.focus(); return; }
  if (!confirm(`${KIND[payKind]} में से ${rupee(amt)} घटाएँ? “रोज़ का हिसाब” भी बदल जाएगा।\nReduce ${payKind} by ${rupee(amt)}?`)) return;
  const btn = f.querySelector('[type=submit]'); btn.disabled = true;
  let left = amt; const why = f.note.value.trim();
  const list = wagePays.filter((p) => p.worker_id === reduceWorker && p.kind === payKind).sort((a, b) => (b.paid_on > a.paid_on ? 1 : b.paid_on < a.paid_on ? -1 : 0));
  for (const p of list) {
    if (left <= 0.001) break;
    const take = Math.min(left, Number(p.amount)); const rest = Math.round((Number(p.amount) - take) * 100) / 100;
    const note = `${p.note ? p.note + ' · ' : ''}घटाया ₹${take}${why ? ' (' + why + ')' : ''}`.slice(0, 200);
    const { error } = rest > 0.001
      ? await supabase.from('shop_worker_payments').update({ amount: rest, note }).eq('id', p.id)
      : await supabase.rpc('owner_delete', { p_table: 'shop_worker_payments', p_id: p.id, p_reason: why || `घटाया ₹${take}` });
    if (error) { btn.disabled = false; msg('#pay-msg', friendly(error)); loadWages(); return; }
    left = Math.round((left - take) * 100) / 100;
  }
  btn.disabled = false; $('#pay-sheet').hidden = true; toast(`➖ ${rupee(amt)} घटा दिया ✓`); loadWages();
}
function openPayEdit(p, name) {
  if (!isOwner()) { toast('केवल एडमिन ही भुगतान बदल सकते हैं। / Admin only.'); return; }
  const f = $('#pay-form'); f.reset(); f.worker_id.value = p.worker_id; f.pay_id.value = p.id; f.dataset.mode = ''; document.querySelectorAll('.pay-only').forEach((x) => { x.hidden = false; });
  f.amount.value = Number(p.amount); f.mode.value = p.mode; f.paid_on.value = p.paid_on; f.note.value = p.note || '';
  setPayKind(p.kind); $('#pay-title').textContent = `✏️ ${name} का भुगतान ठीक करें`; $('#pay-msg').textContent = '';
  $('#pay-was').hidden = false; $('#pay-was').innerHTML = `पहले दर्ज: <b>${rupee(p.amount)}</b> ${KIND[p.kind]} · ${hiDate(p.paid_on)} · ${MODE[p.mode]} <span class="en">Saved earlier — change the amount and save. To remove it fully, use 🗑 हटाएँ.</span>`;
  $('#pay-hint').innerHTML = '“रोज़ का हिसाब” की एंट्री भी अपने आप ठीक हो जाएगी, और बदलाव रिकॉर्ड में रहेगा। <span class="en">The cash book entry is corrected too; the change is kept in Change history.</span>';
  $('#pay-sheet').hidden = false; f.amount.focus(); f.amount.select();
}
function openPay(workerId, name, due) {
  const f = $('#pay-form'); f.reset(); f.worker_id.value = workerId; f.pay_id.value = ''; f.dataset.mode = ''; f.amount.removeAttribute('max'); document.querySelectorAll('.pay-only').forEach((x) => { x.hidden = false; });
  f.paid_on.value = wageMode === 'day' ? ($('#wage-day')?.value || todayISO()) : todayISO();
  $('#pay-was').hidden = true; $('#pay-hint').innerHTML = 'यह रक़म “रोज़ का हिसाब” में भी अपने आप जुड़ जाएगी। <span class="en">Also added to the cash book.</span>';
  if (Number(due) > 0) f.amount.value = due;
  setPayKind('wage'); $('#pay-title').textContent = `${name} को पैसे दें`; $('#pay-msg').textContent = '';
  $('#pay-sheet').hidden = false; f.amount.focus();
}
function setPayKind(k) { payKind = k; document.querySelectorAll('#pay-form [data-kind]').forEach((b) => b.classList.toggle('is-on', b.dataset.kind === k)); }

// ---------- month summary ----------
async function loadMonth() {
  const m = $('#sum-month').value;
  const wasCapOpen = Boolean($('#cap-mgr-month')?.open);
  const [{ data, error }, wages, latestCap, latestGst] = await Promise.all([
    supabase.rpc('shop_month_summary', { p_month: monthStart(m) }),
    supabase.rpc('shop_wage_summary', { p_month: monthStart(m) }),
    fetchCapital(supabase),
    fetchGstStore(supabase),
  ]);
  if (latestCap) capitalState = latestCap;
  if (latestGst) gstComplianceState = latestGst;
  if (error) { $('#sum-box').innerHTML = `<div class="empty">${esc(friendly(error))}</div>`; return; }
  const s = data; const w = wages.data || [];
  const moneyIn = Number(s.money_in) || 0;
  const moneyOut = Number(s.money_out) || 0;
  const saving = moneyIn - moneyOut;
  const earned = w.reduce((a, x) => a + Number(x.earned), 0);
  const paid = w.reduce((a, x) => a + Number(x.wage_paid || 0) + Number(x.advance || 0), 0);
  const due = w.reduce((a, x) => a + Math.max(0, Number(x.due)), 0);
  const cat = (dir) => (s.by_category || []).filter((c) => c.direction === dir).map((c) => `<tr><td>${esc(c.category)}</td><td>${rupee(c.total)}</td></tr>`).join('') || '<tr><td>—</td><td></td></tr>';
  const capBanner = buildCapitalBannerHtml(capitalState, {
    netProfit: saving,
    totalIn: moneyIn,
    totalOut: moneyOut,
    periodLabel: 'इस माह बचत · Saving',
    isAdmin: myRole === 'admin',
  });
  const gstBanner = gstComplianceState
    ? buildGstLiabilityBannerHtml(gstComplianceState, { lang: 'hi', periodType: 'monthly', periodValue: m })
    : '';
  const capAdminBox = myRole === 'admin'
    ? `<details class="hm-fold cap-mgr-fold" id="cap-mgr-month" ${wasCapOpen ? 'open' : ''}>
        <summary><span>👑 पूँजी सेट / बढ़ाएँ / घटाएँ <small>Admin only — Manage Base Capital</small></span></summary>
        <div id="cap-mgr-month-host" style="padding:10px 6px 4px"></div>
      </details>`
    : '';
  const acctAdminStrip = myRole === 'admin'
    ? `<div class="cap-banner" style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;padding:10px 12px;margin:8px 0;background:#F8FAFC;border:1px solid #CBD5E1;border-radius:12px">
        <div style="font-size:13px;color:#0F1A2E"><b>📚 एकल स्वामित्व लेखा व माइग्रेशन</b><br><small style="color:#475569">Sole Proprietorship · Double-Entry, Opening BS, Register Migration &amp; 17 Reports</small></div>
        <a class="btn btn-main small" href="../admin/#sec-accounting" target="_blank" rel="noopener" style="text-decoration:none;white-space:nowrap">खोलें →</a>
      </div>`
    : '';
  $('#sum-box').innerHTML = `
    ${capBanner}
    ${capAdminBox}
    ${gstBanner}
    ${acctAdminStrip}
    <div class="sum-big">
      <div class="tot in"><span>⬇️ कुल पैसा आया · Money in</span><b>${rupee(moneyIn)}</b></div>
      <div class="tot out"><span>⬆️ कुल पैसा गया · Money out</span><b>${rupee(moneyOut)}</b></div>
      <div class="tot"><span>💰 बचत · Saving</span><b>${rupee(saving)}</b></div>
      <div class="tot"><span>💵 नकद में बदलाव · Cash change</span><b>${rupee(s.cash_change)}</b></div>
    </div>
    <h2>⬇️ कहाँ से आया <small class="en">Money in by type</small></h2><table class="cat">${cat('in')}</table>
    <h2>⬆️ कहाँ गया <small class="en">Money out by type</small></h2><table class="cat">${cat('out')}</table>
    <h2>👷 कारीगर <small class="en">Workers</small></h2>
    <div class="sum-big">
      <div class="tot"><span>कुल हाज़िरी (दिन) · Work days</span><b>${Number(s.attendance_days)}</b></div>
      <div class="tot"><span>बनी मज़दूरी · Wages earned</span><b>${rupee(earned)}</b></div>
      <div class="tot in"><span>कुल मज़दूरी दी · Wages paid</span><b>${rupee(paid)}</b></div>
      <div class="tot ${due > 0 ? 'out' : 'in'}"><span>मज़दूरी बाक़ी · Remaining due</span><b>${rupee(due)}</b></div>
    </div>
    <h2>🛒 ऑर्डर <small class="en">Orders</small></h2>
    <div class="sum-big"><div class="tot"><span>इस महीने ऑर्डर · Orders</span><b>${s.orders_count}</b></div><div class="tot"><span>ऑर्डर की रक़म · Order value</span><b>${rupee(s.orders_value)}</b></div><div class="tot out"><span>ग्राहकों से लेना बाक़ी · To collect</span><b>${rupee(s.unpaid_orders_value)}</b></div></div>
    <p class="hint">“बचत” सिर्फ़ यहाँ लिखे हिसाब से बनती है। <span class="en">Saving counts only entries written here.</span></p>`;
  if (myRole === 'admin') {
    const host = $('#cap-mgr-month-host');
    if (host) {
      capitalMgr = mountCapitalManager(host, supabase, {
        isAdmin: true,
        actorEmail: myEmail,
        initialCapital: capitalState,
        compact: true,
        getStats: () => ({ netProfit: saving, totalIn: moneyIn, totalOut: moneyOut }),
        onUpdated: (nextCap) => {
          capitalState = nextCap;
          const ev = { type: 'rw:capital', source: 'app', current_capital: nextCap.current_capital };
          try { _rwApprovalsMod?.broadcast?.(ev); } catch {}
          try { broadcastRwCrossTab(ev); } catch {}
          loadMonth();
        },
      });
    }
  } else {
    capitalMgr = null;
  }
}

// ---------- forms ----------
function setupForms() {
  $('#att-date').value = todayISO();
  $('#att-date').max = todayISO();
  $('#cash-month').value = $('#wage-month').value = $('#sum-month').value = monthISO();
  $('#att-date').addEventListener('change', loadAttendance);
  document.querySelectorAll('#tab-att [data-step]').forEach((b) => b.addEventListener('click', () => {
    const d = new Date($('#att-date').value + 'T12:00:00'); d.setDate(d.getDate() + Number(b.dataset.step));
    const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    if (iso > todayISO()) { toast('आगे की तारीख़ नहीं'); return; } $('#att-date').value = iso; loadAttendance();
  }));
  $('#att-today').addEventListener('click', () => { $('#att-date').value = todayISO(); loadAttendance(); });
  $('#att-month').value = todayISO().slice(0, 7); $('#att-month').addEventListener('change', loadAttMonth);
  $('#att-view').querySelectorAll('[data-v]').forEach((b) => b.addEventListener('click', () => {
    $('#att-view').querySelectorAll('[data-v]').forEach((x) => x.classList.toggle('is-on', x === b));
    $('#att-day-view').hidden = b.dataset.v !== 'day'; $('#att-month-view').hidden = b.dataset.v !== 'month';
    b.dataset.v === 'day' ? loadAttendance() : loadAttMonth();
  }));
  $('#att-wage-analytics')?.addEventListener('click', () => {
    getAnalyticsMod().openWageAnalytics({ period: 'month', date: $('#att-date')?.value || todayISO(), focusPaid: false });
  });
  document.querySelectorAll('#att-type-seg [data-at]').forEach((b) => b.addEventListener('click', () => {
    attTypeFilter = b.dataset.at;
    loadAttendance();
  }));
  $('#att-check-wages')?.addEventListener('click', () => {
    getAnalyticsMod().openWageAnalytics({ period: 'day', date: $('#att-date')?.value || todayISO(), focusPaid: true });
  });
  $('#ord-analytics-open')?.addEventListener('click', () => {
    getAnalyticsMod().openOrderAnalytics({ period: 'all' });
  });
  $('#cash-month').addEventListener('change', loadCash);
  $('#wage-day').value = todayISO();
  $('#wage-from').value = shiftISO(-6);
  $('#wage-to').value = todayISO();
  $('#bulk-date').value = todayISO();
  $('#wage-filter-toggle')?.addEventListener('click', () => {
    const dr = $('#wage-filter-drawer');
    if (!dr) return;
    dr.hidden = !dr.hidden;
    $('#wage-filter-toggle').setAttribute('aria-expanded', String(!dr.hidden));
  });
  $('#wage-filter-close')?.addEventListener('click', () => {
    const dr = $('#wage-filter-drawer');
    if (dr) dr.hidden = true;
    $('#wage-filter-toggle')?.setAttribute('aria-expanded', 'false');
  });
  document.querySelectorAll('#wage-type-seg [data-wt]').forEach((b) => b.addEventListener('click', () => {
    wageTypeFilter = b.dataset.wt;
    loadWages();
  }));
  $('#wage-month').addEventListener('change', loadWages);
  $('#wage-day').addEventListener('change', loadWages);
  $('#wage-from').addEventListener('change', loadWages);
  $('#wage-to').addEventListener('change', loadWages);
  $('#wage-worker-filter').addEventListener('change', () => {
    const wid = $('#wage-worker-filter').value;
    if (wid) bumpWorkerFreq(wid, 1);
    loadWages();
  });
  document.querySelectorAll('#wage-mode-seg [data-wm]').forEach((b) => b.addEventListener('click', () => {
    wageMode = b.dataset.wm;
    loadWages();
  }));
  document.querySelectorAll('[data-wpreset]').forEach((b) => b.addEventListener('click', () => {
    const p = b.dataset.wpreset;
    if (p === 'today') { wageMode = 'day'; $('#wage-day').value = todayISO(); }
    else if (p === 'yesterday') { wageMode = 'day'; $('#wage-day').value = shiftISO(-1); }
    else if (p === '7d') { wageMode = 'range'; $('#wage-from').value = shiftISO(-6); $('#wage-to').value = todayISO(); }
    else if (p === 'week') {
      const now = new Date(); const back = (now.getDay() + 6) % 7;
      wageMode = 'range'; $('#wage-from').value = shiftISO(-back); $('#wage-to').value = todayISO();
    } else if (p === 'month') {
      wageMode = 'range'; $('#wage-from').value = monthStart(monthISO()); $('#wage-to').value = todayISO();
    }
    loadWages();
  }));
  $('#bulk-pay-toggle').addEventListener('click', openBulkPay);
  $('#bulk-pay-close').addEventListener('click', () => { $('#bulk-pay-card').hidden = true; });
  $('#bulk-date').addEventListener('change', () => refreshBulkContext(true));
  document.querySelectorAll('#bulk-kind [data-kind]').forEach((b) => b.addEventListener('click', () => setBulkKind(b.dataset.kind)));
  document.querySelectorAll('#bulk-mode [data-mode]').forEach((b) => b.addEventListener('click', () => setBulkMode(b.dataset.mode)));
  $('#bulk-fill-day').addEventListener('click', () => {
    let n = 0;
    document.querySelectorAll('#bulk-rows .bulk-amt').forEach((inp) => {
      const v = Math.round(bulkDayEarned[inp.dataset.wid] || 0);
      inp.value = v > 0 ? String(v) : '';
      if (v > 0) n++;
    });
    updateBulkLive();
    toast(n ? `${n} कारीगरों की कमाई भरी ✓` : 'इस तारीख़ की कोई कमाई दर्ज नहीं है');
  });
  $('#bulk-fill-due').addEventListener('click', () => {
    const dueMap = Object.fromEntries(lastWageRows.map((w) => [w.id, Math.max(0, w.due)]));
    let n = 0;
    document.querySelectorAll('#bulk-rows .bulk-amt').forEach((inp) => {
      const v = Math.round(dueMap[inp.dataset.wid] || 0);
      inp.value = v > 0 ? String(v) : '';
      if (v > 0) n++;
    });
    updateBulkLive();
    toast(n ? `${n} कारीगरों की बाक़ी रक़म भरी ✓` : 'किसी की बाक़ी रक़म नहीं है');
  });
  $('#bulk-clear').addEventListener('click', () => {
    document.querySelectorAll('#bulk-rows .bulk-amt').forEach((inp) => { inp.value = ''; });
    updateBulkLive();
  });
  $('#bulk-pay-card').addEventListener('submit', async (e) => {
    e.preventDefault();
    const date = $('#bulk-date').value;
    if (!date) { msg('#bulk-msg', 'तारीख़ चुनें।'); $('#bulk-date').focus(); return; }
    const note = $('#bulk-note').value.trim() || null;
    const rows = [];
    document.querySelectorAll('#bulk-rows .bulk-amt').forEach((inp) => {
      const amount = Math.round(Number(inp.value) || 0);
      if (amount > 0) rows.push({ worker_id: inp.dataset.wid, amount, kind: bulkKind, mode: bulkMode, paid_on: date, note });
    });
    if (!rows.length) { msg('#bulk-msg', 'कम से कम एक कारीगर की रक़म भरें।'); return; }
    const total = rows.reduce((s, r) => s + r.amount, 0);
    if (!confirm(`${hiDate(date)} के लिए ${rows.length} कारीगरों को कुल ${rupee(total)} (${KIND[bulkKind]} · ${MODE[bulkMode]}) सेव करें?`)) return;
    const btn = $('#bulk-save'); btn.disabled = true; msg('#bulk-msg', 'सेव हो रहा है…', true);
    const { error } = await supabase.from('shop_worker_payments').insert(rows);
    btn.disabled = false;
    if (error) { msg('#bulk-msg', friendly(error)); return; }
    rows.forEach((r) => bumpWorkerFreq(r.worker_id, 2));
    $('#bulk-note').value = '';
    $('#bulk-pay-card').hidden = true;
    msg('#bulk-msg', '');
    toast(`✅ ${rows.length} कारीगरों की ${KIND[bulkKind]} (${rupee(total)}) सेव ✓`);
    const cur = wageRange();
    if (date < cur.from || date > cur.to) {
      if (wageMode === 'month') $('#wage-month').value = date.slice(0, 7);
      else if (wageMode === 'day') $('#wage-day').value = date;
      else { if (date < cur.from) $('#wage-from').value = date; if (date > cur.to) $('#wage-to').value = date; }
    }
    loadWages();
  });
  $('#sum-month').addEventListener('change', loadMonth);

  const cf = $('#cash-form'); cf.entry_date.value = todayISO(); cf.entry_date.max = todayISO(); fillCategories();
  $('#cash-mode').querySelectorAll('[data-mode]').forEach((b) => b.addEventListener('click', () => { cashMode = b.dataset.mode; $('#cash-mode').querySelectorAll('[data-mode]').forEach((x) => x.classList.toggle('is-on', x === b)); cbPreview(); }));
  ['amount', 'party', 'entry_date'].forEach((n) => cf[n].addEventListener('input', cbPreview));
  cf.querySelectorAll('[data-dir]').forEach((b) => b.addEventListener('click', () => { attDir = b.dataset.dir; cf.querySelectorAll('[data-dir]').forEach((x) => x.classList.toggle('is-on', x === b)); fillCategories();
    // quick entry: form to the top, cursor in the amount
    cf.scrollIntoView({ behavior: 'smooth', block: 'start' }); setTimeout(() => cf.amount.focus({ preventScroll: true }), 300); }));

  // Wire unified Product Sale / Order Payment panel controls
  document.querySelectorAll('#cbo-mode-tabs [data-omode]').forEach((b) => b.addEventListener('click', () => {
    cboMode = b.dataset.omode;
    syncCashOrderPanel();
    cbPreview();
  }));
  $('#cbo-search')?.addEventListener('input', renderCashOrdersList);
  $('#cbo-refresh')?.addEventListener('click', () => loadCashOrders(true));
  document.querySelectorAll('#cbo-paytype [data-pt]').forEach((b) => b.addEventListener('click', () => {
    setCboPayType(b.dataset.pt, true);
    cbPreview();
  }));
  document.querySelectorAll('#cbo-stage-btns [data-ost]').forEach((b) => b.addEventListener('click', () => {
    setCboNewStage(b.dataset.ost, true);
    cbPreview();
  }));
  document.querySelectorAll('#cbo-item-chips [data-cpreset]').forEach((b) => b.addEventListener('click', () => {
    const it = $('#cbo-item');
    if (it) it.value = b.dataset.cpreset;
    cbPreview();
    if (!$('#cbo-price')?.value) $('#cbo-price')?.focus();
  }));
  $('#cbo-eq-amt')?.addEventListener('click', () => {
    const amt = Number(cf.amount.value) || 0;
    if (!(amt > 0)) { toast('पहले ऊपर मिली रक़म (₹) लिखें'); cf.amount.focus(); return; }
    if ($('#cbo-price')) $('#cbo-price').value = String(Math.round(amt));
    cbPreview();
  });
  ['#cbo-cname', '#cbo-cphone', '#cbo-item', '#cbo-qty', '#cbo-price'].forEach((sel) => {
    $(sel)?.addEventListener('input', cbPreview);
  });
  $('#cbo-cname')?.addEventListener('input', (ev) => {
    clearTimeout(cboCustTimer);
    cboCustTimer = setTimeout(() => suggestCashCustomer(ev.target.value), 260);
  });
  $('#cbo-cphone')?.addEventListener('input', (ev) => {
    clearTimeout(cboCustTimer);
    cboCustTimer = setTimeout(() => suggestCashCustomer(ev.target.value), 260);
  });

  cf.addEventListener('submit', async (e) => {
    e.preventDefault();
    const amount = Number(cf.amount.value);
    if (!cf.category.value) { msg('#cash-msg', '👆 पहले बताएँ किस काम का पैसा है। / Choose what it was for.'); $('#cat-tiles').scrollIntoView({ behavior: 'smooth', block: 'center' }); return; }
    if (!(amount > 0)) { msg('#cash-msg', 'सही रक़म लिखें। / Enter the amount.'); cf.amount.focus(); return; }
    const entryDate = cf.entry_date.value || todayISO();
    const noteText = cf.note.value.trim();

    if (isOrderIncome()) {
      const btn = cf.querySelector('[type=submit]');
      if (cboMode === 'existing') {
        if (!cboSelected) {
          msg('#cash-msg', '👆 पहले सूची में से ऑर्डर चुनें (या “नया ऑर्डर / बिक्री” दबाएँ)। / Pick an order first.');
          $('#cb-order-panel')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
          return;
        }
        if (cboSelected.balance <= 0.009) {
          msg('#cash-msg', 'इस ऑर्डर का पूरा पैसा पहले ही मिल चुका है। / This order is already fully paid.');
          return;
        }
        if (amount > cboSelected.balance + 0.01) {
          msg('#cash-msg', `इस ऑर्डर का बाक़ी सिर्फ़ ${rupee(cboSelected.balance)} है। / Remaining balance is only ${rupee(cboSelected.balance)}.`);
          cf.amount.focus();
          return;
        }
        const refText = [cboPayType, noteText].filter(Boolean).join(' · ');
        btn.disabled = true;
        const { data, error } = await recordOrderInstallment(cboSelected.id, { amount, mode: cashMode, ref: refText, date: entryDate });
        btn.disabled = false;
        if (error || !data?.ok) {
          msg('#cash-msg', error ? friendly(error) : (data?.message || 'सेव नहीं हुआ'));
          return;
        }
        const ordId = cboSelected.id;
        const ordNo = cboSelected.order_number;
        const custNm = cboSelected.customer_name;
        const newBal = Math.max(0, cboSelected.balance - amount);
        const mEl = $('#cash-msg');
        mEl.className = 'msg ok';
        mEl.innerHTML = `✅ सेव हो गया — ऑर्डर <b>#${esc(ordNo)}</b> (${esc(custNm)}) में ${rupee(amount)} (${esc(cboPayType)}) जुड़ा · ${newBal > 0.009 ? `अब बाक़ी ${rupee(newBal)}` : 'पूरा भुगतान ✅'} <button type="button" class="cbo-open-ord" data-open-ord="${ordId}">📋 ऑर्डर देखें</button>`;
        mEl.querySelector('[data-open-ord]')?.addEventListener('click', () => editOrder(ordId));
        toast('✅ ऑर्डर और हिसाब दोनों में सेव');
        cf.amount.value = ''; cf.note.value = '';
        resetCashOrderInputs();
        cboOrdersLoaded = false;
        fillCategories(true);
        $('#cash-month').value = entryDate.slice(0, 7);
        loadCash();
        loadCashOrders(true);
        return;
      }

      // Mode B: Create new order with total price + record today's advance / full payment
      const custName = ($('#cbo-cname')?.value || '').trim();
      const custPhone = ($('#cbo-cphone')?.value || '').replace(/\D/g, '').slice(-10);
      const itemName = ($('#cbo-item')?.value || '').trim();
      const qty = Math.max(1, Math.round(Number($('#cbo-qty')?.value) || 1));
      const totalPrice = Number($('#cbo-price')?.value) || 0;

      if (!custName) { msg('#cash-msg', 'ग्राहक का नाम लिखें। / Enter customer name.'); $('#cbo-cname')?.focus(); return; }
      if (custPhone && !/^[6-9]\d{9}$/.test(custPhone)) { msg('#cash-msg', 'मोबाइल लिखें तो सही 10 अंकों का लिखें (या खाली छोड़ दें)। / Enter a valid 10-digit mobile or leave blank.'); $('#cbo-cphone')?.focus(); return; }
      if (!itemName) { msg('#cash-msg', 'सामान का नाम लिखें या ऊपर से चुनें। / Enter product name.'); $('#cbo-item')?.focus(); return; }
      if (!(totalPrice > 0)) { msg('#cash-msg', 'ऑर्डर की कुल कीमत (₹) लिखें। / Enter total order price.'); $('#cbo-price')?.focus(); return; }
      if (amount > totalPrice + 0.01) {
        msg('#cash-msg', `आज मिली रक़म (${rupee(amount)}) कुल कीमत (${rupee(totalPrice)}) से ज़्यादा है। / Received amount cannot exceed total price.`);
        $('#cbo-price')?.focus();
        return;
      }

      const itemsPayload = qty > 1 && totalPrice % qty === 0
        ? [{ name: itemName, qty, rate: totalPrice / qty }]
        : [{ name: qty > 1 ? `${itemName} (×${qty})` : itemName, qty: 1, rate: totalPrice }];

      btn.disabled = true;
      const ordRes = await createOrderWithOptionalPhone({
        cust: { name: custName, phone: custPhone },
        items: itemsPayload,
        date: entryDate,
        status: cboNewStage,
        note: noteText || null,
        offers: null,
      });
      if (ordRes.error || !ordRes.data?.ok) {
        btn.disabled = false;
        msg('#cash-msg', ordRes.error ? friendly(ordRes.error) : (ordRes.data?.message || 'ऑर्डर सेव नहीं हुआ'));
        return;
      }
      const newOrdId = ordRes.data.order_id;
      const newOrdNo = ordRes.data.order_number;
      const cboDl = ($('#cbo-deadline')?.value || '').trim();
      if (/^\d{4}-\d{2}-\d{2}$/.test(cboDl)) {
        await supabase.from('orders').update({ internal_notes: upsertDeadlineTag('', cboDl) }).eq('id', newOrdId);
      }
      const payLabel = amount >= totalPrice - 0.01 ? 'सामान बिक्री' : 'एडवांस';
      const refText = [payLabel, noteText].filter(Boolean).join(' · ');
      const payRes = await recordOrderInstallment(newOrdId, { amount, mode: cashMode, ref: refText, date: entryDate });
      btn.disabled = false;
      if (payRes.error || !payRes.data?.ok) {
        msg('#cash-msg', `ऑर्डर #${newOrdNo} बन गया, पर भुगतान दर्ज नहीं हुआ: ${payRes.error ? friendly(payRes.error) : (payRes.data?.message || '')}`);
        cboOrdersLoaded = false;
        loadCashOrders(true);
        return;
      }
      const rem = Math.max(0, totalPrice - amount);
      const mEl = $('#cash-msg');
      mEl.className = 'msg ok';
      mEl.innerHTML = `✅ नया ऑर्डर <b>#${esc(newOrdNo)}</b> (${esc(custName)}) बना और ${rupee(amount)} जुड़ा · कुल ${rupee(totalPrice)} · ${rem > 0.009 ? `बाक़ी ${rupee(rem)}` : 'पूरा भुगतान ✅'} <button type="button" class="cbo-open-ord" data-open-ord="${newOrdId}">📋 ऑर्डर / बिल देखें</button>`;
      mEl.querySelector('[data-open-ord]')?.addEventListener('click', () => editOrder(newOrdId));
      toast(`✅ नया ऑर्डर #${newOrdNo} सेव`);
      cf.amount.value = ''; cf.note.value = '';
      resetCashOrderInputs();
      cboOrdersLoaded = false;
      fillCategories(true);
      $('#cash-month').value = entryDate.slice(0, 7);
      broadcastMgmtLive('orders', { order_id: newOrdId });
      loadCash();
      loadCashOrders(true);
      return;
    }

    const btn = cf.querySelector('[type=submit]'); btn.disabled = true;
    const { error } = await supabase.from('shop_cashbook').insert({ direction: attDir, category: cf.category.value, amount, mode: cashMode, entry_date: entryDate, party: cf.party.value.trim() || null, note: noteText || null });
    btn.disabled = false;
    if (error) { msg('#cash-msg', friendly(error)); return; }
    msg('#cash-msg', `✅ सेव हो गया — ${attDir === 'in' ? 'आया' : 'गया'} ${rupee(amount)} · ${cf.category.value}. अगली एंट्री भरें 👇`, true); toast('✅ सेव हो गया');
    useAdd('cat-' + attDir, cf.category.value); if (cf.party.value.trim()) useAdd('party', cf.party.value.trim());
    cf.amount.value = ''; cf.party.value = ''; cf.note.value = ''; fillCategories(); // direction, mode and date stay for the next entry
    cf.scrollIntoView({ behavior: 'smooth', block: 'start' });
    $('#cash-month').value = entryDate.slice(0, 7); broadcastMgmtLive('cashbook'); loadCash();
  });

  const wf = $('#worker-form');
  document.querySelectorAll('#worker-pay-seg [data-wpt]').forEach((b) => b.addEventListener('click', () => setWorkerPayType(b.dataset.wpt)));
  $('#worker-cancel').addEventListener('click', () => {
    const retId = returnToProfileAfterEdit;
    returnToProfileAfterEdit = null;
    resetWorkerForm();
    if (retId) openWorkerProfile(retId);
  });
  wf.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!wf.name.value.trim()) { msg('#worker-msg', 'नाम लिखें।'); wf.name.focus(); return; }
    const payType = wf.pay_type?.value === 'contract' ? 'contract' : 'daily';
    if (wf.daily_wage.value === '' || Number(wf.daily_wage.value) < 0) {
      msg('#worker-msg', payType === 'contract' ? 'प्रति काम रेट लिखें।' : 'रोज़ की मज़दूरी लिखें।');
      wf.daily_wage.focus(); return;
    }
    const phone = wf.phone.value.replace(/\D/g, '').slice(-10);
    if (phone && !/^[6-9]\d{9}$/.test(phone)) { msg('#worker-msg', 'मोबाइल नंबर 10 अंकों का होना चाहिए।'); return; }
    const row = {
      name: wf.name.value.trim(),
      work_type: encodeWorkType(wf.work_type.value, payType),
      daily_wage: Number(wf.daily_wage.value) || 0,
      phone: phone || null,
      is_active: wf.is_active.checked,
    };
    const id = wf.id.value;
    const prevWorker = id ? workers.find((x) => x.id === id) : null;
    const res = id ? await supabase.from('shop_workers').update(row).eq('id', id).select('id').single() : await supabase.from('shop_workers').insert(row).select('id').single();
    const error = res.error;
    if (error) { msg('#worker-msg', friendly(error)); return; }
    broadcastMgmtLive('workers');
    const le = (wf.login_email?.value || '').trim().toLowerCase(); const wid = res.data?.id || id;
    if (wid) bumpWorkerFreq(wid, 1);
    // Record permanent joining / lifecycle event in daily_work_log
    if (!id && wid) {
      try {
        await supabase.from('daily_work_log').insert({
          work_date: wf.joined_on?.value || todayISO(),
          worker_id: wid,
          work: '🟢 कारीगर जुड़ा',
          qty: `${payType === 'contract' ? 'ठेका' : 'रोज़ाना'} · ${rupee(row.daily_wage)}/${payType === 'contract' ? 'काम' : 'दिन'}`.slice(0, 60),
        });
      } catch { /* optional */ }
    } else if (id && prevWorker) {
      try {
        if (!!prevWorker.is_active !== !!row.is_active) {
          await supabase.from('daily_work_log').insert({
            work_date: todayISO(),
            worker_id: wid,
            work: row.is_active ? '▶ काम फिर शुरू किया' : '⏸ काम रोका गया',
            qty: null,
          });
        }
        if (isContractWorker(prevWorker) !== (payType === 'contract')) {
          await supabase.from('daily_work_log').insert({
            work_date: todayISO(),
            worker_id: wid,
            work: payType === 'contract' ? '📋 ठेका किया गया' : '📅 रोज़ाना किया गया',
            qty: `${rupee(row.daily_wage)}/${payType === 'contract' ? 'काम' : 'दिन'}`.slice(0, 60),
          });
        }
      } catch { /* optional */ }
    }
    if (wid && le !== (workerLogins[wid] || '')) {
      const { data: lk, error: le2 } = await supabase.rpc('link_worker_login', { p_worker: wid, p_email: le || null });
      if (le2 || !lk?.ok) { msg('#worker-msg', le2 ? friendly(le2) : lk.message); await loadWorkers(); renderWorkers(); return; }
    }
    msg('#worker-msg', id ? 'बदलाव सेव हो गया ✓' : `${row.name} जुड़ गए ✓`, true);
    const retId = returnToProfileAfterEdit;
    returnToProfileAfterEdit = null;
    resetWorkerForm(); await loadWorkers();
    if (retId && retId === wid) openWorkerProfile(wid);
    else renderWorkers();
  });

  const pf = $('#pay-form');
  pf.querySelectorAll('[data-kind]').forEach((b) => b.addEventListener('click', () => { setPayKind(b.dataset.kind); if (pf.dataset.mode === 'reduce') reduceInfo(); }));
  $('#pay-cancel').addEventListener('click', () => { $('#pay-sheet').hidden = true; });
  pf.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (pf.dataset.mode === 'reduce') return saveReduce();
    const amount = Number(pf.amount.value);
    if (!(amount > 0)) { msg('#pay-msg', 'सही रक़म लिखें।'); pf.amount.focus(); return; }
    const row = { amount, kind: payKind, mode: pf.mode.value, paid_on: pf.paid_on.value || todayISO(), note: pf.note.value.trim() || null };
    const editId = pf.pay_id.value;
    if (editId && !isOwner()) { msg('#pay-msg', 'केवल एडमिन ही भुगतान बदल सकते हैं।'); return; }
    if (editId && !confirm(`भुगतान ${rupee(amount)} कर दें? “रोज़ का हिसाब” भी बदल जाएगा।`)) return;
    const { error } = editId
      ? await supabase.from('shop_worker_payments').update(row).eq('id', editId)
      : await supabase.from('shop_worker_payments').insert({ worker_id: pf.worker_id.value, ...row });
    if (error) { msg('#pay-msg', friendly(error)); return; }
    bumpWorkerFreq(pf.worker_id.value, 2);
    $('#pay-sheet').hidden = true;
    toast(editId ? `✏️ ठीक हो गया — अब ${rupee(amount)}` : `${KIND[payKind]} ${rupee(amount)} सेव ✓`);
    if (currentTab === 'workers' && activeWorkerProfileId) openWorkerProfile(activeWorkerProfileId);
    else loadWages();
  });

  const jf = $('#job-form');
  if (jf) {
    $('#job-cancel')?.addEventListener('click', () => { $('#job-sheet').hidden = true; });
    $('#job-sheet')?.addEventListener('click', (ev) => { if (ev.target === $('#job-sheet')) $('#job-sheet').hidden = true; });
    document.querySelectorAll('#job-chips [data-jpreset]').forEach((b) => b.addEventListener('click', () => {
      jf.work.value = b.dataset.jpreset;
      jf.rate.focus();
    }));
    jf.count?.addEventListener('input', updateJobCalc);
    jf.rate?.addEventListener('input', updateJobCalc);
    jf.addEventListener('submit', async (e) => {
      e.preventDefault();
      const wid = jf.worker_id.value;
      const work = jf.work.value.trim();
      const workDate = jf.work_date.value || todayISO();
      const count = Number(jf.count.value) || 0;
      const rate = Math.round(Number(jf.rate.value) || 0);
      if (!work) { msg('#job-msg', 'काम का नाम लिखें।'); jf.work.focus(); return; }
      if (!(count > 0)) { msg('#job-msg', 'काम की संख्या लिखें।'); jf.count.focus(); return; }
      if (!(rate > 0)) { msg('#job-msg', 'प्रति काम रेट लिखें।'); jf.rate.focus(); return; }
      const btn = $('#job-save'); if (btn) btn.disabled = true;
      const { error } = await supabase.from('daily_work_log').insert({
        work_date: workDate,
        worker_id: wid,
        work,
        qty: formatJobQty(count, rate),
      });
      if (btn) btn.disabled = false;
      if (error) { msg('#job-msg', friendly(error)); return; }
      bumpWorkerFreq(wid, 2);
      useAdd('dwork', work);
      $('#job-sheet').hidden = true;
      toast(`✅ ${work} (${count} × ${rupee(rate)} = ${rupee(Math.round(count * rate))}) सेव ✓`);
      if (jobOnSaved) jobOnSaved(); else loadWages();
    });
  }
}

start();


// ---------- workshop: orders (senior carpenter; no prices) ----------
const WORK_STEPS = ['design_approved', 'manufacturing', 'finishing', 'ready_for_delivery'];
async function loadWork() {
  const box = $('#work-list'); box.innerHTML = '<div class="empty">लोड हो रहा है… <small>Loading…</small></div>';
  const [{ data, error }] = await Promise.all([supabase.rpc('workshop_orders'), refreshOrderSerialMap()]);
  if (error) { box.innerHTML = `<div class="empty">${esc(friendly(error))}</div>`; return; }
  const rows = (data || []).filter((o) => o.status !== 'out_for_delivery');
  if (!rows.length) { box.innerHTML = '<div class="empty">✅ अभी कोई सामान बनाना बाक़ी नहीं।<br><small>Nothing to make right now.</small></div>'; return; }
  box.innerHTML = rows.map((o, oIdx) => {
    const sno = orderSerialNo(o.id, oIdx + 1);
    const st = STEP[o.status] || STEP.received; const at = WORK_STEPS.indexOf(o.status);
    const items = (o.items || []).map((i) => `<li><b>${esc(i.name)}</b> × ${Number(i.qty) || 1}${i.size || i.dims ? ` <span class="chip">📐 ${esc(i.size || i.dims)}</span>` : ''}</li>`).join('');
    return `<div class="item">
      <div class="item-top"><div><div class="item-name">R${sno} ${esc(o.customer || 'ग्राहक')}</div><div class="item-sub">#${esc(o.order_number)} · ${esc(o.city || '')} · ${ago(o.created_at)}</div></div><span class="pill big">${st[1]} ${st[2]}<small>${st[3]}</small></span></div>
      <ul class="note">${items}</ul>
      ${o.notes ? `<p class="note">📝 ${esc(o.notes).slice(0, 300)}</p>` : ''}
      <div class="work-steps">${WORK_STEPS.map((k, i) => `<button type="button" data-wo="${o.id}" data-st="${k}" class="${o.status === k ? 'is-on' : i < at ? 'done' : ''}">${STEP[k][1]} ${STEP[k][2]}<small>${STEP[k][3]}</small></button>`).join('')}</div>
    </div>`;
  }).join('');
  box.querySelectorAll('[data-wo]').forEach((b) => b.addEventListener('click', async () => {
    if (b.classList.contains('is-on')) return;
    if (!confirm(`काम “${STEP[b.dataset.st][2]}” पर पहुँच गया?\nMark as ${STEP[b.dataset.st][3]}?`)) return;
    b.disabled = true;
    const { data: r, error: e } = await supabase.rpc('workshop_set_status', { p_order: b.dataset.wo, p_status: b.dataset.st });
    if (e || !r?.ok) { b.disabled = false; toast(e ? friendly(e) : (r?.message || 'नहीं हुआ')); return; }
    toast('सेव ✓ ' + STEP[b.dataset.st][2]); loadWork();
  }));
}
$('#work-refresh').addEventListener('click', loadWork);

// ---------- workshop: attendance (senior carpenter; today or yesterday, no wages) ----------
let wattBack = 0;
const wattDay = () => { const d = new Date(); d.setDate(d.getDate() - wattBack); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
async function loadWatt() {
  const day = wattDay(); $('#watt-date').textContent = `${hiDate(day)} · ${dayName(day)}`; const ws = await getWorkSet();
  $('#watt-day').querySelectorAll('[data-d]').forEach((b) => b.classList.toggle('is-on', Number(b.dataset.d) === wattBack));
  const box = $('#watt-list');
  const { data, error } = await supabase.rpc('workshop_attendance', { p_date: day });
  if (error) { box.innerHTML = `<div class="empty">${esc(friendly(error))}</div>`; return; }
  const list = data?.workers || [];
  if (!list.length) { box.innerHTML = '<div class="empty">अभी कोई कारीगर नहीं जुड़ा। कंपनी से जुड़वाएँ।<br><small>No workers yet. Ask the company to add them.</small></div>'; $('#watt-summary').innerHTML = ''; return; }
  box.innerHTML = list.map((w, idx) => {
    const b = (s, label) => `<button type="button" data-ww="${w.id}" data-s="${s}" class="${w.status === s ? 'is-on' : ''}">${label}</button>`;
    return attFold('watt', w, { status: w.status, check_in: w.in, check_out: w.out, overtime_hours: w.overtime }, ws, esc(w.work_type || ''), `<div class="att-btns">${b('present', '<span class="ic">✅</span>हाज़िर<small>Present</small>')}${b('half', '<span class="ic">🌗</span>आधा दिन<small>Half day</small>')}${b('absent', '<span class="ic">❌</span>नहीं आया<small>Absent</small>')}${b('paid_leave', '<span class="ic">🏖️</span>छुट्टी<small>Leave</small>')}</div>${inoutHtml(w.id, w, ws)}`, idx + 1);
  }).join('');
  bindFold(box, 'watt');
  box.querySelectorAll('[data-undo-att]').forEach((b) => b.addEventListener('click', async () => {
    if (!isOwner()) { toast('केवल एडमिन ही हाज़िरी हटा सकते हैं। / Only admin can erase data.'); return; }
    const w = list.find((x) => x.id === b.dataset.undoAtt);
    if (!confirm(`${w?.name || ''} की हाज़िरी हटाएँ?\nUndo this attendance?`)) return;
    const { data: r, error: e } = await supabase.rpc('workshop_clear_attendance', { p_worker: b.dataset.undoAtt, p_date: day });
    if (e || !r?.ok) { toast(e ? friendly(e) : r.message); return; } toast('↩️ हाज़िरी हटा दी'); loadWatt();
  }));
  const c = { present: 0, half: 0, absent: 0, paid_leave: 0 }; let left = 0;
  list.forEach((w) => { if (c[w.status] != null) c[w.status]++; else left++; });
  $('#watt-summary').innerHTML = `<span class="chip in">✅ ${c.present}</span><span class="chip half">🌗 ${c.half}</span><span class="chip out">❌ ${c.absent}</span><span class="chip leave">🏖️ ${c.paid_leave}</span>${left ? `<span class="chip">⏳ बाक़ी / Left ${left}</span>` : '<span class="chip in">सबकी हाज़िरी लग गई / All done</span>'}`;
  box.querySelectorAll('[data-ww]').forEach((b) => b.addEventListener('click', async () => {
    const { data: r, error: e } = await supabase.rpc('workshop_mark_attendance', { p_worker: b.dataset.ww, p_status: b.dataset.s, p_date: day });
    if (e || !r?.ok) { toast(e ? friendly(e) : (r?.message || 'नहीं हुआ')); return; }
    toast('सेव हो गया ✓'); loadWatt();
  }));
  bindInOut(box, day, loadWatt);
}
$('#watt-day').querySelectorAll('[data-d]').forEach((b) => b.addEventListener('click', () => { wattBack = Number(b.dataset.d); loadWatt(); }));

// ---------- owner: change history ----------
const TABLE_HI = { orders: '🛒 ऑर्डर', order_items: '🛋️ ऑर्डर का सामान', customer_payment_submissions: '💳 भुगतान', shop_cashbook: '💰 हिसाब', shop_workers: '👥 कारीगर', shop_worker_payments: '👷 मज़दूरी', shop_attendance: '✅ हाज़िरी', products: '🛋️ सामान', categories: '📂 श्रेणी', bill_requests: '🧾 बिल', admin_users: '🔑 टीम', staff_invites: '🔑 टीम न्योता', site_settings: '⚙️ सेटिंग', coupons: '🎟️ कूपन', banners: '🖼️ बैनर', custom_inquiries: '📝 पूछताछ', customer_reviews: '⭐ राय', testimonials: '💬 ग्राहक बोले', gallery_items: '📷 गैलरी' };
const ACT_HI = { INSERT: ['➕', 'जोड़ा', 'Added'], UPDATE: ['✏️', 'बदला', 'Changed'], DELETE: ['🗑️', 'हटाया', 'Deleted'] };
const WHO_HI = { admin: '👑 एडमिन', staff: '👔 MD', senior_carpenter: '🔨 Rudra Chief', customer: '🙋 ग्राहक', website: '🌐 वेबसाइट', system: '⚙️ सिस्टम' };
const HIDE_KEYS = new Set(['id', 'created_at', 'updated_at', 'created_by', 'marked_by', 'user_id', 'search_vector']);
let histBefore = null;
const short = (v) => { const t = typeof v === 'string' ? v : JSON.stringify(v); return esc(String(t ?? '—').slice(0, 80)); };
function histLabel(r) { const d = r.new_data || r.old_data || {}; return d.order_number || d.customer_name || d.name || d.category || d.title || d.status || ''; }
async function loadHistory(fresh) {
  if (fresh) { histBefore = null; $('#hist-list').innerHTML = '<div class="empty">लोड हो रहा है… <small>Loading…</small></div>'; }
  const { data, error } = await supabase.rpc('audit_list', { p_limit: 50, p_table: $('#hist-table').value || null, p_before: histBefore });
  if (error) { $('#hist-list').innerHTML = `<div class="empty">${esc(friendly(error))}</div>`; return; }
  const rows = data || [];
  const html = rows.map((r) => {
    const a = ACT_HI[r.action] || ACT_HI.UPDATE;
    let detail = '';
    if (r.action === 'UPDATE') detail = Object.keys(r.new_data || {}).filter((k) => !HIDE_KEYS.has(k)).map((k) => `<div class="hist-change">${esc(k)}: <s>${short(r.old_data?.[k])}</s> → <b>${short(r.new_data[k])}</b></div>`).join('');
    else { const d = r.new_data || r.old_data || {}; const amt = d.amount ?? d.total; detail = amt != null ? `<div class="hist-change">${r.action === 'DELETE' ? '<s>' : '<b>'}${rupee(amt)}${r.action === 'DELETE' ? '</s>' : '</b>'}</div>` : ''; }
    const when = new Date(r.at).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
    return `<div class="item"><div class="item-top"><div><div class="item-name">${a[0]} ${TABLE_HI[r.table_name] || esc(r.table_name)} ${a[1]} <small class="en">${a[2]}</small></div>
      <div class="item-sub">${WHO_HI[r.actor_role] || esc(r.actor_role)}${r.actor_email ? ' · ' + esc(r.actor_email) : ''} · ${when}</div></div></div>
      ${histLabel(r) ? `<div class="item-sub">${short(histLabel(r))}</div>` : ''}${detail}</div>`;
  }).join('');
  if (fresh) $('#hist-list').innerHTML = html || '<div class="empty">अभी कोई बदलाव नहीं।<br><small>No changes yet.</small></div>';
  else $('#hist-list').insertAdjacentHTML('beforeend', html);
  histBefore = rows.length ? rows[rows.length - 1].at : histBefore;
  $('#hist-more').hidden = rows.length < 50;
}
$('#hist-table').addEventListener('change', () => loadHistory(true));
$('#hist-more').addEventListener('click', () => loadHistory(false));

// ---------- owner: recycle bin ----------
async function loadBin() {
  const box = $('#bin-list'); box.innerHTML = '<div class="empty">लोड हो रहा है… <small>Loading…</small></div>';
  const { data, error } = await supabase.rpc('bin_list');
  if (error) { box.innerHTML = `<div class="empty">${esc(friendly(error))}</div>`; return; }
  const rows = data || [];
  if (!rows.length) { box.innerHTML = '<div class="empty">🗑️ बिन ख़ाली है।<br><small>The bin is empty.</small></div>'; return; }
  box.innerHTML = rows.map((r) => `<div class="item"><div class="item-top"><div>
      <div class="item-name">${TABLE_HI[r.table_name] || esc(r.table_name)} · ${esc(r.label || '')}</div>
      <div class="item-sub">${ago(r.deleted_at)}${r.deleted_by ? ' · ' + esc(r.deleted_by) : ''} · ⏳ ${r.days_left} दिन बाक़ी / days left</div>
      ${r.reason ? `<div class="item-sub">📝 ${esc(r.reason)}</div>` : ''}</div></div>
    <button type="button" class="btn btn-main btn-big" data-restore="${r.id}">♻️ वापस लाएँ<small>Restore</small></button></div>`).join('');
  box.querySelectorAll('[data-restore]').forEach((b) => b.addEventListener('click', async () => {
    if (!confirm('इसे वापस लाएँ? / Restore this?')) return;
    b.disabled = true;
    const { data: r, error: e } = await supabase.rpc('owner_restore', { p_bin: Number(b.dataset.restore) });
    if (e || !r?.ok) { b.disabled = false; toast(e ? friendly(e) : (r?.message || 'नहीं हुआ')); return; }
    toast('♻️ वापस आ गया ✓'); if (r.table === 'shop_workers') loadWorkers(); loadBin();
  }));
}


// ---------- owner: GST number, default rate, per-product rates ----------
const GST_RATES = [0, 5, 12, 18, 28, 40];
const GSTIN_RE = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
let gst = { gstin: null, enabled: false, default_rate: null, products: [] }, gstRate = null, gstOn = false;
const rateTxt = (r) => (r == null ? '—' : Number(r) + '%');
async function loadGst() {
  const gstTab = $('#tab-gst');
  if (gstTab && !$('#gst-console-banner')) {
    const b = document.createElement('div');
    b.id = 'gst-console-banner';
    b.className = 'card';
    b.style.cssText = 'background:#F0F7FF;border:1.5px solid #93C5FD;margin-bottom:10px;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px';
    b.innerHTML = `<div style="font-size:13.5px;color:#0F1A2E"><b>🧾 पूरा GST, HSN, Purchase ITC &amp; GSTR-1/3B/2B कंसोल</b><br><small style="color:#475569">17 शुरुआती HSN कोड, खरीद ITC पात्रता, Credit/Debit Note, ऑडिट लॉग व CSV रिपोर्ट</small></div><a class="btn btn-main small" href="../admin/#sec-gst" target="_blank" rel="noopener" style="text-decoration:none;white-space:nowrap">कंसोल खोलें →</a>`;
    const head = gstTab.querySelector('.head');
    if (head) head.insertAdjacentElement('afterend', b);
    else gstTab.prepend(b);
  }
  $('#gst-products').innerHTML = '<div class="empty">लोड हो रहा है… <small>Loading…</small></div>';
  const { data, error } = await supabase.rpc('gst_overview');
  if (error) { $('#gst-products').innerHTML = `<div class="empty">${esc(friendly(error))}</div>`; return; }
  gst = data; gstRate = data.default_rate == null ? null : Number(data.default_rate); gstOn = !!data.enabled;
  $('#gst-no').value = data.gstin || ''; msg('#gst-msg', '');
  $('#gst-status').textContent = data.active ? '✅ बिल पर GST चालू · On' : '⛔ GST बंद · Off';
  $('#gst-status').className = 'pill ' + (data.active ? 'ok' : 'warn');
  gstNoHint(); drawGstRates(); drawGstOnOff(); drawGstProducts();
}
function gstNoHint() {
  const v = $('#gst-no').value.trim().toUpperCase();
  $('#gst-no-hint').textContent = !v ? 'GST नंबर नहीं डाला है — बिल बिना GST के बनेंगे। / No GSTIN: bills are made without GST.'
    : !GSTIN_RE.test(v) ? `⚠️ ${v.length}/15 — नंबर पूरा और सही लिखें। / Type the full, correct GSTIN.`
    : v.slice(0, 2) !== '09' ? '⚠️ उत्तर प्रदेश का GST नंबर 09 से शुरू होता है — एक बार जाँच लें। / UP GSTINs start with 09; please check.'
    : '✅ नंबर सही दिख रहा है। / GSTIN looks right.';
}
$('#gst-no').addEventListener('input', gstNoHint);
function drawGstRates() {
  $('#gst-rates').innerHTML = GST_RATES.map((r) => `<button type="button" data-r="${r}" class="${gstRate === r ? 'is-on' : ''}">${r}%</button>`).join('');
  $('#gst-rate-own').value = gstRate != null && !GST_RATES.includes(gstRate) ? gstRate : '';
  $('#gst-rates').querySelectorAll('[data-r]').forEach((b) => b.addEventListener('click', () => { gstRate = Number(b.dataset.r); drawGstRates(); }));
  gstExample();
}
$('#gst-rate-own').addEventListener('input', (e) => { const v = e.target.value; gstRate = v === '' ? null : Number(v); $('#gst-rates').querySelectorAll('[data-r]').forEach((b) => b.classList.toggle('is-on', Number(b.dataset.r) === gstRate)); gstExample(); });
function drawGstOnOff() { $('#gst-onoff').querySelectorAll('[data-on]').forEach((b) => b.classList.toggle('is-on', (b.dataset.on === '1') === gstOn)); gstExample(); }
$('#gst-onoff').querySelectorAll('[data-on]').forEach((b) => b.addEventListener('click', () => { gstOn = b.dataset.on === '1'; drawGstOnOff(); }));
function gstExample() {
  if (!gstOn) { $('#gst-example').textContent = 'GST बंद है — बिल पर टैक्स नहीं दिखेगा। / GST off: bills show no tax.'; return; }
  const r = gstRate ?? 18; const price = 11800; const base = price / (1 + r / 100); const half = (price - base) / 2;
  $('#gst-example').innerHTML = `उदाहरण: ग्राहक ने ${rupee(price)} दिए → बिल पर सामान ${rupee(base)} + CGST ${r / 2}% ${rupee(half)} + SGST ${r / 2}% ${rupee(half)}। ग्राहक की रक़म नहीं बदलती — दाम में GST शामिल है।<br><span class="en">Example: customer pays ${rupee(price)} → bill shows ${rupee(base)} + CGST ${rupee(half)} + SGST ${rupee(half)}. Prices include GST; the customer pays the same.</span>`;
}
async function saveGst(gstin, enabled, rate, okText) {
  const { data, error } = await supabase.rpc('gst_settings_save', { p_gstin: gstin, p_enabled: enabled, p_default_rate: rate });
  if (error || !data?.ok) { msg('#gst-msg', error ? friendly(error) : data.message); toast(error ? friendly(error) : data.message); return false; }
  toast(okText); await loadGst(); return true;
}
$('#gst-no-save').addEventListener('click', () => {
  const v = $('#gst-no').value.trim().toUpperCase();
  if (!GSTIN_RE.test(v)) { toast('GST नंबर पूरा और सही लिखें'); $('#gst-no').focus(); return; }
  saveGst(v, gst.enabled, gst.default_rate == null ? null : Number(gst.default_rate), '✅ GST नंबर सेव हो गया');
});
$('#gst-no-del').addEventListener('click', () => {
  if (!gst.gstin) { toast('कोई GST नंबर नहीं है'); return; }
  if (!confirm('GST नंबर हटाएँ? बिल पर GST बंद हो जाएगा। पुराने बिल नहीं बदलेंगे।\nDelete the GSTIN? GST on new bills turns off; old bills stay as they are.')) return;
  saveGst('', false, gst.default_rate == null ? null : Number(gst.default_rate), '🗑️ GST नंबर हटा दिया — GST बंद');
});
$('#gst-apply').addEventListener('click', () => {
  if (gstRate != null && !(gstRate >= 0 && gstRate <= 40)) { toast('रेट 0 से 40% के बीच लिखें'); return; }
  const v = $('#gst-no').value.trim().toUpperCase() || gst.gstin || '';
  if (gstOn && !GSTIN_RE.test(v)) { toast('पहले सही GST नंबर डालें'); $('#gst-no').focus(); return; }
  if (gstOn && !confirm(`अब से नए बिलों पर GST लगेगा (सामान्य रेट ${rateTxt(gstRate)})। पुराने बिल नहीं बदलेंगे। लागू करें?\nApply GST to new bills from now on?`)) return;
  saveGst(v, gstOn, gstRate, gstOn ? '✅ GST लागू — नए बिलों पर दिखेगा' : '⛔ GST बंद कर दिया');
});
function drawGstProducts() {
  const q = $('#gst-search').value.trim().toLowerCase();
  const list = (gst.products || []).filter((p) => !q || (p.name || '').toLowerCase().includes(q) || (p.category || '').toLowerCase().includes(q));
  if (!list.length) { $('#gst-products').innerHTML = '<div class="empty">कोई सामान नहीं मिला।<br><small>No products.</small></div>'; return; }
  const def = gst.default_rate == null ? null : Number(gst.default_rate);
  $('#gst-products').innerHTML = list.map((p) => {
    const r = p.gst_rate == null ? null : Number(p.gst_rate);
    return `<div class="item gst-row ${p.is_active ? '' : 'dim'}"><div class="item-top"><div><div class="item-name">${esc(p.name)}</div><div class="item-sub">${esc(p.category || '')}${p.is_active ? '' : ' · बंद / hidden'} · अभी / now: <b>${r == null ? `सामान्य (${rateTxt(def)})` : rateTxt(r)}</b></div></div></div>
      <div class="rates"><button type="button" data-pg="${p.id}" data-r="" class="${r == null ? 'is-on' : ''}">सामान्य<br><small>Default</small></button>${GST_RATES.map((x) => `<button type="button" data-pg="${p.id}" data-r="${x}" class="${r === x ? 'is-on' : ''}">${x}%</button>`).join('')}</div>
      <div class="hsn">HSN <input data-hsn="${p.id}" inputmode="numeric" maxlength="8" value="${esc(p.hsn_code || '')}" placeholder="जैसे 9403"><small class="en">optional</small></div></div>`;
  }).join('');
  $('#gst-products').querySelectorAll('[data-pg]').forEach((b) => b.addEventListener('click', () => {
    const p = gst.products.find((x) => x.id === b.dataset.pg);
    setProductGst(p, b.dataset.r === '' ? null : Number(b.dataset.r), p.hsn_code);
  }));
  $('#gst-products').querySelectorAll('[data-hsn]').forEach((inp) => inp.addEventListener('change', () => {
    const p = gst.products.find((x) => x.id === inp.dataset.hsn);
    setProductGst(p, p.gst_rate == null ? null : Number(p.gst_rate), inp.value.trim() || null);
  }));
}
async function setProductGst(p, rate, hsn) {
  const { data, error } = await supabase.rpc('product_gst_set', { p_product: p.id, p_rate: rate, p_hsn: hsn });
  if (error || !data?.ok) { toast(error ? friendly(error) : data.message); drawGstProducts(); return; }
  p.gst_rate = rate; p.hsn_code = hsn; toast(`सेव ✓ ${p.name}: ${rate == null ? 'सामान्य' : rate + '%'}`); drawGstProducts();
}
$('#gst-search').addEventListener('input', drawGstProducts);
async function fillGst(onlyEmpty) {
  let rate = gst.default_rate == null ? null : Number(gst.default_rate);
  if (!onlyEmpty || rate == null) { const v = prompt('सब सामान पर कितना GST %? (0, 5, 12, 18, 28, 40)\nWhich GST % for these products?', rate ?? ''); if (v === null) return; rate = Number(v); }
  if (!(rate >= 0 && rate <= 40)) { toast('रेट 0 से 40% के बीच लिखें'); return; }
  if (!onlyEmpty && !confirm(`सारे ${gst.products.length} सामान पर ${rate}% लगाएँ? अलग रेट वाले भी बदल जाएँगे।\nSet ${rate}% on all products?`)) return;
  const { data, error } = await supabase.rpc('gst_apply_all', { p_rate: rate, p_only_empty: onlyEmpty });
  if (error || !data?.ok) { toast(error ? friendly(error) : data.message); return; }
  toast(`✅ ${data.updated} सामान पर ${rate}% लगा`); loadGst();
}
$('#gst-fill-empty').addEventListener('click', () => fillGst(true));
$('#gst-fill-all').addEventListener('click', () => fillGst(false));


// ---------- receive money: shop QR / UPI ID, QR with amount, record the payment ----------
let recvSet = null, recvOrders = [], recvMode2 = 'upi';
const canVerify = () => myRole === 'admin' || myRole === 'staff';
const upiLink = (amt, note) => `upi://pay?pa=${encodeURIComponent(recvSet.upi_id)}&pn=${encodeURIComponent(recvSet.upi_name || 'Rudra Furniture Mart')}${amt ? `&am=${Number(amt).toFixed(2)}` : ''}&cu=INR${note ? `&tn=${encodeURIComponent(note)}` : ''}`;
const qrImg = (data, px = 300) => `https://api.qrserver.com/v1/create-qr-code/?size=${px}x${px}&margin=10&data=${encodeURIComponent(data)}`;
function currentRecvShareOpts() {
  const id = $('#recv-order')?.value || '';
  const o = recvOrders.find((x) => x.id === id);
  const amt = Number($('#recv-amt')?.value) || (o ? Math.round(Number(o.balance) || 0) : 0);
  return {
    customerName: o?.customer || '',
    amount: amt > 0 ? amt : '',
    note: o ? `Order #${o.order_number}` : '',
    upiId: recvSet?.upi_id || '',
    merchantName: recvSet?.upi_name || 'Rudra Furniture Mart',
  };
}
function refreshRecvShareUrl() {
  const elUrl = $('#recv-pay-url');
  if (elUrl) elUrl.textContent = getQuickPayUrl({ note: currentRecvShareOpts().note });
}
async function loadRecv() {
  refreshRecvShareUrl();
  if (!recvSet) {
    const { data } = await supabase.rpc('get_public_payment_settings');
    recvSet = data || {};
    $('#recv-upi-id').textContent = recvSet.upi_id || '—';
    $('#recv-upi-name').textContent = recvSet.upi_name ? `नाम / Name: ${recvSet.upi_name}` : '';
    const qr = $('#recv-shop-qr');
    qr.onerror = () => { if (recvSet.upi_id) qr.src = qrImg(upiLink()); };
    qr.src = recvSet.upi_qr_url ? (recvSet.upi_qr_url.startsWith('http') ? recvSet.upi_qr_url : '..' + recvSet.upi_qr_url) : qrImg(upiLink());
  }
  $('#recv-step3').innerHTML = canVerify() ? '3️⃣ भुगतान वेरिफ़ाई करें <small class="en">Verify payment</small>' : '3️⃣ पैसे मिले — कंपनी को भेजें <small class="en">Money collected — send for verification</small>';
  $('#recv-check').innerHTML = canVerify()
    ? '📱 UPI: अपने PhonePe / बैंक ऐप में देखें कि पैसे सच में आ गए और UTR मिलाएँ। 💵 नकद: पैसे गिन लें। फिर नीचे बटन दबाएँ। <span class="en">UPI: check your PhonePe/bank that the money really arrived and match the UTR. Cash: count it. Then tap the button.</span>'
    : '';
  $('#recv-who').innerHTML = canVerify()
    ? 'वेरिफ़ाई करते ही पैसा हिसाब में जुड़ेगा और रसीद ईमेल होगी। फिर बिल बनाकर ग्राहक को ईमेल और WhatsApp से भेज सकते हैं। <span class="en">Verifying adds it to the cash book and emails the receipt. Then make the bill and send it to the customer by email and WhatsApp.</span>'
    : 'भेजने पर कंपनी को सूचना जाएगी। कंपनी पैसे जाँचकर वेरिफ़ाई करेगी और बिल बनाएगी। <span class="en">The company is told; it verifies the money and makes the bill.</span>';
  $('#recv-save').innerHTML = canVerify() ? '✅ पैसे आ गए — वेरिफ़ाई करें<small>Money received — verify</small>' : '📤 कंपनी को भेजें<small>Send for verification</small>';
  const sel = $('#recv-order');
  const { data, error } = await supabase.rpc('receive_orders');
  if (error) { sel.innerHTML = `<option value="">${esc(friendly(error))}</option>`; return; }
  recvOrders = data || [];
  sel.innerHTML = `<option value="">— ऑर्डर चुनें / Choose order (${recvOrders.length}) —</option>` + recvOrders.map((o) => `<option value="${o.id}">#${esc(o.order_number)} · ${esc(o.customer)} · बाक़ी ${rupee(o.balance)}</option>`).join('')
    + (canVerify() ? '<option value="none">बिना ऑर्डर — सीधी बिक्री / No order (direct sale)</option>' : '');
  recvPick();
}
function recvPick() {
  const id = $('#recv-order').value; const o = recvOrders.find((x) => x.id === id);
  $('#recv-amt-box').hidden = true;
  if (o) {
    $('#recv-bal').innerHTML = `कुल / Total ${rupee(o.total)} · मिला / Paid ${rupee(o.paid)}${Number(o.waiting) ? ` · जाँच में / Waiting ${rupee(o.waiting)}` : ''} · <b>बाक़ी / Balance ${rupee(o.balance)}</b>`;
    $('#recv-amt').value = Math.round(o.balance);
    const b = Math.round(o.balance);
    $('#recv-quick').innerHTML = [b, Math.round(b / 2), 1000, 5000].filter((v, i, a) => v > 0 && v <= b && a.indexOf(v) === i).map((v) => `<button type="button" data-q="${v}">${v === b ? 'पूरा ' : ''}${rupee(v)}</button>`).join('');
  } else {
    $('#recv-bal').textContent = id === 'none' ? 'हिसाब में “बिक्री” के रूप में जुड़ेगा। / Added to the cash book as a sale.' : '';
    $('#recv-quick').innerHTML = QUICK.map((v) => `<button type="button" data-q="${v}">${rupee(v)}</button>`).join('');
  }
  $('#recv-quick').querySelectorAll('[data-q]').forEach((q) => q.addEventListener('click', () => { $('#recv-amt').value = q.dataset.q; $('#recv-amt-box').hidden = true; }));
  refreshRecvShareUrl();
}
$('#recv-order').addEventListener('change', recvPick);
$('#recv-amt').addEventListener('input', () => { $('#recv-amt-box').hidden = true; });
$('#recv-copy').addEventListener('click', async () => { try { await navigator.clipboard.writeText(recvSet?.upi_id || ''); toast('UPI ID कॉपी हो गई ✓'); } catch { toast(recvSet?.upi_id || ''); } });
$('#recv-copy-link')?.addEventListener('click', async () => {
  const r = await copyQuickPayLink(currentRecvShareOpts());
  toast(r.ok ? 'भुगतान लिंक कॉपी हो गया ✓' : r.url);
});
$('#recv-share-wa')?.addEventListener('click', () => {
  openWhatsAppPayShare(currentRecvShareOpts());
});
$('#recv-share-native')?.addEventListener('click', async () => {
  const r = await shareQuickPayNative(currentRecvShareOpts());
  if (!r.shared && !r.aborted) toast('भुगतान लिंक कॉपी हो गया ✓');
});
document.querySelectorAll('[data-share-pay-quick]').forEach((btn) => {
  btn.addEventListener('click', async () => {
    closeMenu();
    const r = await shareQuickPayNative({ upiId: recvSet?.upi_id || '' });
    if (!r.shared && !r.aborted) toast('भुगतान लिंक कॉपी हो गया ✓ — अब WhatsApp पर भेजें');
  });
});
$('#recv-make').addEventListener('click', () => {
  const amt = Number($('#recv-amt').value);
  if (!recvSet?.upi_id) { toast('UPI ID सेट नहीं है — एडमिन सेटिंग में डालें'); return; }
  if (!(amt > 0)) { toast('पहले रक़म लिखें'); $('#recv-amt').focus(); return; }
  const o = recvOrders.find((x) => x.id === $('#recv-order').value);
  if (o && amt > Number(o.balance) + 0.01) { toast(`बाक़ी से ज़्यादा — बाक़ी ${rupee(o.balance)}`); return; }
  $('#recv-amt-qr').src = qrImg(upiLink(amt, o ? `Order ${o.order_number}` : 'Rudra Furniture Mart'), 320);
  $('#recv-amt-show').textContent = rupee(amt);
  $('#recv-amt-box').hidden = false;
  $('#recv-amt-box').scrollIntoView({ behavior: 'smooth', block: 'center' });
});
$('#recv-mode').querySelectorAll('[data-mode]').forEach((b) => b.addEventListener('click', () => {
  recvMode2 = b.dataset.mode; $('#recv-mode').querySelectorAll('[data-mode]').forEach((x) => x.classList.toggle('is-on', x === b));
  $('#recv-utr-row').hidden = recvMode2 === 'cash';
}));
$('#recv-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const id = $('#recv-order').value, amt = Number($('#recv-amt').value), utr = $('#recv-utr').value.trim();
  if (!id) { msg('#recv-msg', 'पहले ऑर्डर चुनें। / Choose the order first.'); $('#recv-order').focus(); return; }
  if (!(amt > 0)) { msg('#recv-msg', 'रक़म लिखें। / Enter the amount.'); $('#recv-amt').focus(); return; }
  if (recvMode2 === 'upi' && !/^[A-Za-z0-9]{6,40}$/.test(utr)) { msg('#recv-msg', 'UPI का UTR नंबर लिखें (ग्राहक के फ़ोन में दिखेगा)। / Enter the UTR.'); $('#recv-utr').focus(); return; }
  if (!confirm(`${rupee(amt)} (${MODE[recvMode2]}) सच में मिल गए?\nDid you really receive the money?`)) return;
  const btn = $('#recv-save'); btn.disabled = true;
  let res;
  if (id === 'none') {
    res = await supabase.from('shop_cashbook').insert({ entry_date: todayISO(), direction: 'in', category: 'बिक्री (सामान बिका)', amount: amt, mode: recvMode2, note: utr ? 'UTR ' + utr : null });
    res = res.error ? { error: res.error } : { data: { ok: true, payment_status: 'cash' } };
  } else if (canVerify()) {
    res = await supabase.rpc('record_payment', { p_order_id: id, p_amount: amt, p_mode: recvMode2, p_ref: utr || null });
  } else {
    res = await supabase.rpc('staff_payment_submit', { p_order: id, p_amount: amt, p_mode: recvMode2, p_ref: utr || null });
  }
  btn.disabled = false;
  if (res.error) { msg('#recv-msg', friendly(res.error)); return; }
  const d = res.data;
  if (!d?.ok) { msg('#recv-msg', /balance/i.test(d?.message || '') ? `बाक़ी से ज़्यादा — बाक़ी ${rupee(d.balance)} / More than balance` : (d?.message || 'सेव नहीं हुआ')); return; }
  msg('#recv-msg', d.status === 'pending' ? '✅ भेज दिया — कंपनी जाँचकर वेरिफ़ाई करेगी। / Sent for verification.'
    : id === 'none' ? '✅ हिसाब में जुड़ गया। / Added to the cash book.' : '', true);
  toast(d.status === 'pending' ? 'भेज दिया ✓' : 'वेरिफ़ाई ✓');
  $('#recv-utr').value = ''; $('#recv-amt-box').hidden = true;
  if (id !== 'none' && d.status !== 'pending') showVerifiedCard(id, d);
  else loadRecv();
});


// ---------- bills (owner + MD): make / re-send, emailed to customer + company ----------
let billSeg = 'todo';
async function loadBills() {
  document.querySelectorAll('#bills-seg [data-b]').forEach((b) => b.classList.toggle('is-on', b.dataset.b === billSeg));
  const box = $('#bills-list'); box.innerHTML = '<div class="empty">लोड हो रहा है… <small>Loading…</small></div>';
  await upiId();
  const [{ data, error }] = await Promise.all([supabase.rpc('bills_overview'), refreshOrderSerialMap()]);
  if (error) { box.innerHTML = `<div class="empty">${esc(friendly(error))}</div>`; return; }
  const all = data || [];
  const full = (o) => Number(o.paid) >= Number(o.total) - 0.01;
  const groups = { todo: all.filter((o) => full(o) && o.bill_status !== 'approved'), done: all.filter((o) => o.bill_status === 'approved'), unpaid: all.filter((o) => !full(o)) };
  const n = groups.todo.length; $('#c-btodo').textContent = n || ''; $('#c-btodo').hidden = !n;
  const rows = groups[billSeg];
  if (!rows.length) { box.innerHTML = `<div class="empty">${billSeg === 'todo' ? '✅ कोई बिल बनाना बाक़ी नहीं।<br><small>No bills to make.</small>' : 'कुछ नहीं।<br><small>Nothing here.</small>'}</div>`; return; }
  box.innerHTML = rows.map((o, bIdx) => {
    const sno = orderSerialNo(o.order_id, bIdx + 1);
    const made = o.bill_status === 'approved', bal = Math.max(0, Number(o.total) - Number(o.paid));
    return `<div class="item"><div class="item-top"><div><div class="item-name">R${sno} ${esc(o.customer_name)}</div><div class="item-sub">#${esc(o.order_number)}${made ? ' · 🧾 ' + esc(o.invoice_number) : o.bill_status === 'pending' ? ' · ⏳ ग्राहक ने बिल माँगा / Customer asked' : ''}</div></div><div class="amt">${rupee(o.total)}</div></div>
      <div class="item-sub">${ago(o.created_at)}${o.approved_at ? ` · 🧾 बिल ${new Date(o.approved_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}` : ''}</div>
      <div class="item-sub">💰 मिला / Paid ${rupee(o.paid)}${bal > 0.009 ? ` · बाक़ी / Balance <b>${rupee(bal)}</b>` : ' ✓'} · ${o.email ? '📧 ' + esc(o.email) : '📧 ईमेल नहीं — WhatsApp से भेजें / No email: send on WhatsApp'}</div>
      <div class="row-btns">
        ${!made ? `<button type="button" class="btn btn-soft" data-edit-ord="${o.order_id}">✏️ बदलें<small>Edit details / items</small></button>` : ''}
        ${bal > 0.009 ? `<a class="btn btn-soft" href="${reminderLink(o, shopUpi || '')}" target="_blank" rel="noopener">💬 याद दिलाएँ<small>WhatsApp reminder</small></a><button type="button" class="btn btn-soft" data-gorecv="${o.order_id}">💵 पैसे दर्ज करें<small>Record payment</small></button><span class="pill warn">🔒 पूरा भुगतान होने पर बिल बनेगा<small class="en">Full payment required</small></span>`
          : `<button type="button" class="btn btn-main" data-bill="${o.order_id}" data-bal="${bal}" data-name="${esc(o.customer_name)}">${made ? '📤 बिल फिर से भेजें<small>Re-send bill</small>' : '🧾 बिल बनाएँ और भेजें<small>Make &amp; send bill</small>'}</button>`}
        ${made ? `<button type="button" class="btn btn-main" data-pdf="${o.order_id}" data-inv="${esc(o.invoice_number)}" data-name="${esc(o.customer_name)}">📄 बिल PDF भेजें<small>Share PDF</small></button><a class="btn btn-soft" href="${billWaLink(o, o.invoice_number, bal)}" target="_blank" rel="noopener">💬 WhatsApp पर बिल<small>Share bill on WhatsApp</small></a>` : ''}
      </div></div>`;
  }).join('');
  box.querySelectorAll('[data-bill]').forEach((b) => b.addEventListener('click', async () => {
    if ((Number(b.dataset.bal) || 0) > 0.009) { toast('🔒 पूरा भुगतान होने पर ही बिल बन सकता है / Finish full payment first'); return; }
    if (!confirm(`${b.dataset.name} का बिल बनाकर ईमेल करें? (ग्राहक और कंपनी को)\nMake and email the bill?`)) return;
    b.disabled = true;
    const { data: r, error: e } = await supabase.rpc('generate_bill', { p_order: b.dataset.bill });
    b.disabled = false;
    if (e || !r?.ok) { toast(e ? friendly(e) : (r?.message || 'नहीं हुआ')); return; }
    toast(`🧾 बिल ${r.invoice_number} बना — ईमेल भेजा जा रहा है`); loadBills();
  }));
  box.querySelectorAll('[data-edit-ord]').forEach((b) => b.addEventListener('click', () => editOrder(b.dataset.editOrd)));
  box.querySelectorAll('[data-pdf]').forEach((b) => b.addEventListener('click', () => shareBillPdf(b.dataset.pdf, b.dataset.name, b.dataset.inv, b)));
  box.querySelectorAll('[data-gorecv]').forEach((b) => b.addEventListener('click', () => { showTab('recv'); setTimeout(() => { const sel = $('#recv-order'); if ([...sel.options].some((x) => x.value === b.dataset.gorecv)) { sel.value = b.dataset.gorecv; sel.dispatchEvent(new Event('change')); } }, 700); }));
}
document.querySelectorAll('#bills-seg [data-b]').forEach((b) => b.addEventListener('click', () => { billSeg = b.dataset.b; loadBills(); }));
$('#bills-refresh').addEventListener('click', loadBills);


// ---------- WhatsApp payment reminder from the staff member's own phone ----------
let shopUpi = null;
async function upiId() { if (shopUpi === null) { const { data } = await supabase.rpc('get_public_payment_settings'); shopUpi = data?.upi_id || ''; } return shopUpi; }
function reminderLink(o, upi) {
  const bal = Math.max(0, Number(o.total) - Number(o.paid || 0));
  const dt = o.created_at ? new Date(o.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
  const text = `नमस्ते ${o.customer_name || o.name || ''} जी 🙏\nरुद्र फ़र्नीचर मार्ट से याद दिला रहे हैं — आपके ऑर्डर ${o.order_number}${dt ? ` (${dt})` : ''} का भुगतान बाक़ी है।\nकुल: ₹${Math.round(o.total).toLocaleString('en-IN')}\nमिला: ₹${Math.round(o.paid || 0).toLocaleString('en-IN')}\n*बाक़ी: ₹${Math.round(bal).toLocaleString('en-IN')}*\n${upi ? `UPI से भेजें: ${upi}\n` : ''}भुगतान के बाद UTR नंबर भेज दें। धन्यवाद! 📞 94517 13626`;
  const d = validPhone10(o.phone);
  return d ? `https://wa.me/91${d}?text=${encodeURIComponent(text)}` : `https://wa.me/?text=${encodeURIComponent(text)}`;
}

// Build complete, instant WhatsApp Bill directly from an order's submitted details & live current status
function orderListBillWaLink(o, upi = '', verifiedPaysArg = null) {
  const st = STEP[o.status] || STEP.received;
  const custName = String(o.customer_name || o.name || 'ग्राहक').trim();
  const ph = validPhone10(o.phone);
  const dt = o.created_at ? new Date(o.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
  const dl = extractOrderDeadline(o);
  const items = Array.isArray(o.order_items) ? o.order_items : (Array.isArray(o.items) ? o.items : []);
  const pays = Array.isArray(verifiedPaysArg)
    ? verifiedPaysArg
    : (o.customer_payment_submissions || [])
        .filter((p) => p.status === 'verified')
        .sort((a, b) => String(a.verified_at || a.submitted_at || '').localeCompare(String(b.verified_at || b.submitted_at || '')));
  const total = Math.round(Number(o.total) || 0);
  const paid = o.paid != null && !pays.length
    ? Math.round(Number(o.paid) || 0)
    : Math.round(pays.reduce((t, p) => t + (Number(p.amount) || 0), 0));
  const bal = Math.max(0, total - paid);
  const deliv = Math.round(Number(o.delivery_charge) || 0);
  const disc = Math.round(Number(o.discount) || 0);
  const sub = Math.round(Number(o.subtotal) || Math.max(0, total - deliv + disc));
  const payStLabel = bal <= 0 && total > 0
    ? '✅ पूरा भुगतान प्राप्त (Fully Paid)'
    : paid > 0
      ? '🌗 आंशिक भुगतान (Partially Paid)'
      : (PAYST[o.payment_status] || '⏳ भुगतान बाक़ी (Pending)');

  const fmtInr = (n) => `₹${Math.round(Number(n) || 0).toLocaleString('en-IN')}`;
  const lines = [
    '*🪵 RUDRA FURNITURE MART · रुद्र फ़र्नीचर मार्ट*',
    '*🧾 ऑर्डर बिल / Order Bill*',
    '━━━━━━━━━━━━━━━━━━',
    `🆔 *ऑर्डर नंबर:* #${o.order_number || ''}`,
  ];
  if (dt) lines.push(`📅 *ऑर्डर तारीख़:* ${dt}`);
  lines.push(`📌 *वर्तमान स्थिति (Status):* ${st[1]} ${st[2]} (${st[3]})`);
  if (dl && o.status !== 'delivered' && o.status !== 'cancelled') {
    lines.push(`⏰ *लक्ष्य तारीख़ (Deadline):* ${hiDate(dl)}`);
  }
  lines.push('', `👤 *ग्राहक:* ${custName}`);
  if (ph) lines.push(`📱 *मोबाइल:* ${ph}`);
  const rawAddr = String(o.address_line || o.address || '').trim();
  const cleanAddr = /shop counter sale|दुकान से ख़रीद/i.test(rawAddr) ? '' : rawAddr;
  const addrStr = [cleanAddr, o.city, o.pincode].filter(Boolean).join(', ');
  if (addrStr) lines.push(`📍 *पता:* ${addrStr}`);

  if (items.length) {
    lines.push('', '*🛋️ सामान का विवरण (Items):*');
    items.forEach((it, i) => {
      const nm = String(it.product_name || it.name || 'फ़र्नीचर').trim();
      const sz = String(it.selected_size || it.size || '').trim();
      const qty = Number(it.quantity ?? it.qty ?? 1) || 1;
      const rate = Number(it.unit_price ?? it.rate ?? 0) || 0;
      const lineTot = Number(it.line_total ?? (qty * rate)) || 0;
      const priceStr = lineTot > 0 ? (qty > 1 && rate > 0 ? ` @ ${fmtInr(rate)} = ${fmtInr(lineTot)}` : ` = ${fmtInr(lineTot)}`) : '';
      lines.push(`${i + 1}. ${nm}${sz ? ` (${sz})` : ''} × ${qty}${priceStr}`);
    });
  }

  lines.push('', '*💰 भुगतान विवरण (Payment Summary):*');
  if (deliv > 0 || disc > 0) lines.push(`• उप-कुल (Subtotal): ${fmtInr(sub)}`);
  if (deliv > 0) lines.push(`• डिलीवरी (Delivery): +${fmtInr(deliv)}`);
  if (disc > 0) lines.push(`• छूट (Discount): −${fmtInr(disc)}`);
  lines.push(`• *कुल बिल (Total): ${fmtInr(total)}*`);
  lines.push(`• *मिला (Paid): ${fmtInr(paid)}*`);
  lines.push(bal > 0 ? `• *बाक़ी (Balance Due): ${fmtInr(bal)}*` : '• *बाक़ी: ₹0 (पूरा भुगतान हो गया ✓)*');
  lines.push(`• *भुगतान स्थिति:* ${payStLabel}`);

  if (pays.length) {
    lines.push('', `*💳 प्राप्त किस्तें (${pays.length}):*`);
    pays.forEach((p, idx) => {
      const pDt = hiDate(String(p.verified_at || p.submitted_at || '').slice(0, 10));
      const m = MODE[p.mode] || p.mode || '';
      lines.push(`• #${idx + 1} (${pDt}): ${fmtInr(p.amount)}${m ? ` · ${m}` : ''}${p.transaction_reference ? ` · Ref: ${p.transaction_reference}` : ''}`);
    });
  }

  const noteStr = String(o.notes || '').trim();
  if (noteStr) lines.push('', `📝 *नोट:* ${noteStr}`);
  if (bal > 0 && o.status !== 'cancelled' && upi) {
    lines.push('', `💳 *UPI भुगतान:* ${upi}`);
  }
  lines.push('━━━━━━━━━━━━━━━━━━', 'धन्यवाद! 🙏', '*Rudra Furniture Mart, Jaunpur*', '📞 94517 13626 · https://rudrafurnituremart.com');

  const text = lines.join('\n');
  return ph ? `https://wa.me/91${ph}?text=${encodeURIComponent(text)}` : `https://wa.me/?text=${encodeURIComponent(text)}`;
}

// ---------- new bill / order, or edit an old order (fast mobile-first flow + unique ID lookup, full details & installments) ----------
let ordPaidBefore = 0, ordPriorInstCount = 0, ordPayMode = 'advance', ordCurrentNumber = '', ordLookupTimer = null, ordLookupSeq = 0;
let ordCustTimer = null, ordCustSeq = 0;
// Offers on the bill: ordOffer = live preview from the server, ordOfferOld = offers already saved on the order (edit)
let ordOffer = null, ordOfferOld = null, ordBilled = false, offTimer = null, offSeq = 0;

function ordItemRow(it = {}) {
  const d = document.createElement('div'); d.className = 'ord-item';
  d.innerHTML = `<div class="oi-fast-top">
      <b class="oi-no"></b>
      <input class="nm" data-f="name" maxlength="160" enterkeyhint="next" placeholder="सामान का नाम (जैसे: शीशम पलंग)" value="${esc(it.name || '')}">
      <button type="button" class="rm" aria-label="हटाएँ">✖</button>
    </div>
    <div class="oi-fast-grid">
      <label class="oi-size-fld">साइज़/रंग <small>Optional</small><input data-f="size" maxlength="120" enterkeyhint="next" placeholder="जैसे: 6x6" value="${esc(it.size || '')}"></label>
      <div class="oi-fast-qty"><label>नग <small>Qty</small><div class="qstep"><button type="button" data-d="-1" aria-label="कम">−</button><input data-f="qty" type="number" inputmode="numeric" min="1" step="1" value="${it.qty || 1}"><button type="button" data-d="1" aria-label="ज़्यादा">+</button></div></label></div>
      <label class="oi-rate">दाम ₹ * <small>Price</small><input data-f="rate" type="number" inputmode="numeric" min="0" step="1" enterkeyhint="done" placeholder="₹" value="${it.rate != null ? Math.round(it.rate) : ''}"></label>
    </div>
    <div class="oi-fast-foot"><p class="ln">= ₹0</p></div>`;
  d.querySelectorAll('input').forEach((i) => i.addEventListener('input', () => { ordCalc(); ordOfferRefresh(); }));
  d.querySelector('.nm').addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter') { ev.preventDefault(); d.querySelector('[data-f="rate"]')?.focus(); }
  });
  d.querySelector('[data-f="size"]').addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter') { ev.preventDefault(); d.querySelector('[data-f="rate"]')?.focus(); }
  });
  d.querySelectorAll('[data-d]').forEach((b) => b.addEventListener('click', () => { const q = d.querySelector('[data-f=qty]'); q.value = Math.max(1, (Number(q.value) || 1) + Number(b.dataset.d)); ordCalc(); ordOfferRefresh(); }));
  d.querySelector('.rm').addEventListener('click', () => { if (document.querySelectorAll('#ord-items .ord-item').length > 1) d.remove(); else d.querySelectorAll('input').forEach((i) => { i.value = i.dataset.f === 'qty' ? 1 : ''; }); ordCalc(); ordOfferRefresh(); });
  $('#ord-items').appendChild(d); ordCalc();
  return d;
}

function ordInstRow(init = {}) {
  const box = $('#ord-inst-rows');
  const d = document.createElement('div');
  d.className = 'ord-inst-row';
  const modeVal = init.mode || 'cash';
  const dateVal = init.date || todayISO();
  const amtVal = init.amount > 0 ? Math.round(init.amount) : '';
  d.innerHTML = `<div class="ord-inst-top"><b class="oi-inst-no">💳 किस्त</b><button type="button" class="rm" aria-label="हटाएँ">✖ हटाएँ</button></div>
    <div class="row">
      <label>📅 तारीख़ <small>Date received</small><input type="date" data-if="date" value="${esc(dateVal)}" max="${todayISO()}"></label>
      <label>💰 रक़म ₹ <small>Amount</small><input type="number" class="amount" data-if="amount" inputmode="numeric" min="1" step="1" placeholder="₹" value="${amtVal}"></label>
    </div>
    <div class="toggle" data-imode-wrap role="group" aria-label="कैसे मिला">
      <button type="button" data-imode="cash" class="${modeVal === 'cash' ? 'is-on' : ''}">💵 नकद<small>Cash</small></button>
      <button type="button" data-imode="upi" class="${modeVal === 'upi' ? 'is-on' : ''}">📱 UPI<small>UPI</small></button>
    </div>
    <details class="ord-utr-box"${init.ref ? ' open' : ''}>
      <summary>🔢 UTR / नोट जोड़ें <small>Optional · वैकल्पिक</small></summary>
      <div class="ord-utr-body">
        <input type="text" data-if="ref" maxlength="100" autocomplete="off" placeholder="UTR नंबर या नोट (ज़रूरी नहीं)" value="${esc(init.ref || '')}">
      </div>
    </details>`;
  d.dataset.mode = modeVal;
  d.querySelectorAll('[data-imode]').forEach((b) => b.addEventListener('click', () => {
    d.dataset.mode = b.dataset.imode;
    d.querySelectorAll('[data-imode]').forEach((x) => x.classList.toggle('is-on', x === b));
    ordCalc();
  }));
  d.querySelectorAll('input').forEach((i) => i.addEventListener('input', () => {
    if (ordPayMode === 'full' && i.dataset.if === 'amount') {
      const left = Math.max(0, ordTotal() - ordPaidBefore);
      const val = Number(i.value) || 0;
      if (Math.abs(val - left) > 0.5) {
        ordPayMode = document.querySelectorAll('#ord-inst-rows .ord-inst-row').length > 1 ? 'installment' : 'advance';
        ordRenumberInst();
      }
    }
    ordCalc();
  }));
  d.querySelector('.rm').addEventListener('click', () => {
    d.remove();
    const remCount = document.querySelectorAll('#ord-inst-rows .ord-inst-row').length;
    if (remCount === 0) ordPayMode = 'none';
    else if (ordPayMode === 'full') ordPayMode = remCount > 1 ? 'installment' : 'advance';
    ordRenumberInst();
    ordCalc();
  });
  box.appendChild(d);
  ordRenumberInst();
  ordCalc();
  return d;
}

function ordRenumberInst() {
  let n = 0;
  document.querySelectorAll('#ord-inst-rows .ord-inst-row').forEach((r) => {
    n++;
    let lbl;
    if (ordPayMode === 'full' && n === 1) lbl = '✅ पूरा भुगतान · Full Payment';
    else if (ordPriorInstCount === 0 && n === 1) lbl = '💵 एडवांस · Advance (#1)';
    else lbl = `💳 किस्त #${ordPriorInstCount + n} · Installment #${ordPriorInstCount + n}`;
    r.querySelector('.oi-inst-no').textContent = lbl;
  });
  const hasOrder = !!$('#ord-form')?.id.value;
  const saveNow = $('#ord-inst-save-now');
  if (saveNow) saveNow.hidden = !(hasOrder && n > 0);
}

function syncOrdPayUI() {
  const tot = ordTotal();
  const paidNow = ordPaidNow();
  const totalPaid = ordPaidBefore + paidNow;
  const bal = Math.max(0, tot - totalPaid);
  const fullChk = $('#ord-inst-full-chk');
  const fullWrap = $('#ord-fullpaid-wrap');
  const isFullChecked = ordPayMode === 'full';
  if (fullChk) fullChk.checked = isFullChecked;
  if (fullWrap) fullWrap.classList.toggle('is-checked', isFullChecked);

  $('#ord-inst-adv')?.classList.toggle('is-on', ordPayMode === 'advance');
  $('#ord-inst-add')?.classList.toggle('is-on', ordPayMode === 'installment');
  $('#ord-inst-none')?.classList.toggle('is-on', ordPayMode === 'none');

  const stEl = $('#ord-pay-status');
  if (!stEl) return;
  stEl.classList.remove('is-full', 'is-none');
  if (tot > 0 && totalPaid >= tot - 0.01) {
    stEl.classList.add('is-full');
    stEl.textContent = `✅ पूरा भुगतान (Full Paid): ${rupee(totalPaid)} · बाक़ी ₹0`;
  } else if (totalPaid > 0) {
    stEl.textContent = `💵 केवल एडवांस / किस्त भुगतान (Advance Paid): ${rupee(totalPaid)}${tot > 0 ? ` · बाक़ी ${rupee(bal)}` : ''}`;
  } else if (ordPayMode === 'none') {
    stEl.classList.add('is-none');
    stEl.textContent = `⏳ अभी कोई भुगतान नहीं · Pay later${tot > 0 ? ` (बाक़ी ${rupee(tot)})` : ''}`;
  } else {
    stEl.textContent = '💵 एडवांस / किस्त रक़म भरें — पूरा भुगतान चुनना वैकल्पिक है · Enter Advance / Installment';
  }
}

function ordNewInstallments() {
  return [...document.querySelectorAll('#ord-inst-rows .ord-inst-row')]
    .map((r) => ({
      date: r.querySelector('[data-if="date"]')?.value || todayISO(),
      amount: Number(r.querySelector('[data-if="amount"]')?.value) || 0,
      mode: r.dataset.mode || 'cash',
      ref: (r.querySelector('[data-if="ref"]')?.value || '').trim(),
    }))
    .filter((x) => x.amount > 0);
}

function ordItems() { return [...document.querySelectorAll('#ord-items .ord-item')].map((r) => ({ name: r.querySelector('[data-f=name]').value.trim(), size: r.querySelector('[data-f=size]').value.trim(), qty: Number(r.querySelector('[data-f=qty]').value) || 0, rate: Number(r.querySelector('[data-f=rate]').value) || 0 })); }
function ordSubtotal() { return ordItems().reduce((t, i) => t + i.qty * i.rate, 0); }
function ordDelivery() { return Math.max(0, Number($('#ord-form')?.delivery?.value) || 0); }
function ordDiscount() {
  if (ordOfferOld) return Number(ordOfferOld.discount) || 0;
  return ordOffer && Math.abs(Number(ordOffer.subtotal) - ordSubtotal()) < 0.01 ? Number(ordOffer.discount) || 0 : 0;
}
function ordTotal() { return Math.max(0, ordSubtotal() + ordDelivery() - ordDiscount()); }
// Only the parts that passed go to the server, so a bad code never blocks saving the bill
function ordOffersToSend() {
  if (ordOfferOld || !ordOffer || Math.abs(Number(ordOffer.subtotal) - ordSubtotal()) >= 0.01) return null;
  const o = {};
  if (ordOffer.coupon?.ok) o.coupon = ordOffer.coupon.code;
  if (ordOffer.referral?.ok) o.referral = ordOffer.referral.code;
  if (Number(ordOffer.reward?.used) > 0) o.reward = Number(ordOffer.reward.used);
  return Object.keys(o).length ? o : null;
}
function offerLines(x) {
  // x: saved offers (orders) or preview → [[label, amount]]
  if (!x) return [];
  if (x.coupon !== undefined || x.referral !== undefined || x.reward?.available !== undefined) {
    return [x.coupon?.ok && [`🎟️ कूपन ${x.coupon.code}`, x.coupon.discount], x.referral?.ok && [`🤝 रेफ़रल ${x.referral.code}`, x.referral.discount], Number(x.reward?.used) > 0 && ['🎁 रेफ़रल इनाम', x.reward.used]].filter(Boolean);
  }
  return [x.coupon_code && [`🎟️ कूपन ${x.coupon_code}`, x.coupon_discount], x.referral_code && [`🤝 रेफ़रल ${x.referral_code}`, x.referral_discount], Number(x.reward_used) > 0 && [`🎁 रेफ़रल इनाम${x.reward_code ? ' (' + x.reward_code + ')' : ''}`, x.reward_used]].filter(Boolean);
}
function ordOfferRender() {
  const box = $('#ord-off-msg'); const p = ordOffer; const f = $('#ord-form');
  const parts = [];
  if (p?.coupon) parts.push(p.coupon.ok ? `<p class="ok">✅ कूपन ${esc(p.coupon.code)}: −${rupee(p.coupon.discount)}</p>` : `<p class="bad">${esc(p.coupon.message)}</p>`);
  if (p?.referral) parts.push(p.referral.ok ? `<p class="ok">✅ रेफ़रल ${esc(p.referral.code)} (${esc(p.referral.owner)} ने भेजा): −${rupee(p.referral.discount)}</p>` : `<p class="bad">${esc(p.referral.message)}</p>`);
  if (p?.reward && Number(p.reward.used) > 0) parts.push(`<p class="ok">✅ रेफ़रल इनाम: −${rupee(p.reward.used)}</p>`);
  else if (p?.reward?.message) parts.push(`<p class="bad">${esc(p.reward.message)}</p>`);
  box.innerHTML = parts.join('');
  const avail = Number(p?.reward?.available) || 0;
  $('#ord-rw-row').hidden = !(avail > 0);
  if (avail > 0) $('#ord-rw-text').innerHTML = `🎁 इस ग्राहक का रेफ़रल इनाम <b>${rupee(avail)}</b> बाक़ी है — इस बिल में लगाएँ <small>Use referral reward on this bill</small>`;
  else f.usereward.checked = false;
}
async function ordOfferFetch() {
  offTimer = null;
  if (ordOfferOld || ordBilled) return;
  const f = $('#ord-form'); const sub = ordSubtotal(); const phone = f.phone.value.replace(/\D/g, '').slice(-10);
  const coupon = f.coupon.value.trim(), referral = f.referral.value.trim();
  if (!(sub > 0) || (!coupon && !referral && !/^[6-9]\d{9}$/.test(phone))) { ordOffer = null; ordOfferRender(); ordCalc(); return; }
  const my = ++offSeq;
  const { data, error } = await supabase.rpc('staff_offer_preview', { p_subtotal: sub, p_phone: phone || null, p_coupon: coupon || null, p_referral: referral || null, p_reward: f.usereward.checked ? 1e9 : 0, p_order: f.id.value || null });
  if (my !== offSeq) return;
  if (error) { ordOffer = null; $('#ord-off-msg').innerHTML = `<p class="bad">${esc(friendly(error))}</p>`; ordCalc(); return; }
  ordOffer = data; ordOfferRender(); ordCalc();
}
function ordOfferRefresh() { clearTimeout(offTimer); offTimer = setTimeout(ordOfferFetch, 350); }
function ordOfferOldRender(o) {
  const old = $('#ord-off-old'); const lines = offerLines(o.offers);
  ordOfferOld = lines.length ? o.offers : null;
  $('#ord-off-new').hidden = !!ordOfferOld || ordBilled;
  $('#ord-offers').hidden = ordBilled && !ordOfferOld;
  old.hidden = !ordOfferOld;
  old.innerHTML = ordOfferOld ? `<div class="off-saved">${lines.map(([k, v]) => `<p>${esc(k)} <b>−${rupee(v)}</b></p>`).join('')}
      <p class="hint">कुल छूट ${rupee(ordOfferOld.discount)} · Total discount</p>
      ${ordBilled ? '' : `<button type="button" class="btn btn-soft small" id="ord-off-clear">✖ छूट हटाएँ<small>Remove offers</small></button>`}</div>` : '';
  $('#ord-off-clear')?.addEventListener('click', async () => {
    if (!confirm('इस बिल की सारी छूट हटाएँ? (कूपन, रेफ़रल, इनाम वापस हो जाएँगे)\nRemove all offers from this bill?')) return;
    const { data, error } = await supabase.rpc('staff_apply_offers', { p_order: o.id, p_offers: { clear: 'true' } });
    if (error || !data?.ok) { toast(error ? friendly(error) : data.message); return; }
    toast('✓ छूट हटा दी'); editOrder(o.id);
  });
}
function ordPaidNow() { return ordNewInstallments().reduce((t, x) => t + x.amount, 0); }
function ordCalc() {
  let n = 0;
  document.querySelectorAll('#ord-items .ord-item').forEach((r) => {
    const q = Number(r.querySelector('[data-f=qty]').value) || 0;
    const p = Number(r.querySelector('[data-f=rate]').value) || 0;
    r.querySelector('.ln').textContent = `= ${rupee(q * p)}`;
    r.querySelector('.oi-no').textContent = `#${++n}`;
  });
  const tot = ordTotal(), disc = ordDiscount(), deliv = ordDelivery();
  if (ordPayMode === 'full') {
    const left = Math.max(0, tot - ordPaidBefore);
    const firstAmt = $('#ord-inst-rows .ord-inst-row [data-if="amount"]');
    if (firstAmt && document.activeElement !== firstAmt) {
      firstAmt.value = left > 0 ? Math.round(left) : '';
    }
  }
  const paid = ordPaidNow();
  $('#ord-total').textContent = rupee(tot);
  const subParts = [];
  if (deliv > 0) subParts.push(`डिलीवरी +${rupee(deliv)}`);
  if (disc > 0) subParts.push(`छूट −${rupee(disc)}`);
  $('#ord-disc').hidden = !subParts.length;
  $('#ord-disc').textContent = subParts.join(' · ');
  $('#ord-paid-sum').textContent = rupee(ordPaidBefore + paid);
  $('#ord-pending').textContent = rupee(Math.max(0, tot - ordPaidBefore - paid));
  syncOrdPayUI();
  ordPeek();
}
// ----- order stage as tick buttons (all 8 stages) -----
const STAGE_HI = {
  received: '📥 ऑर्डर हुआ (Ordered)',
  confirmed: '🤝 पक्का (Confirmed)',
  design_approved: '📐 डिज़ाइन पास',
  manufacturing: '🔨 बन रहा',
  finishing: '🎨 पॉलिश',
  ready_for_delivery: '📦 तैयार',
  out_for_delivery: '🚚 रास्ते में',
  delivered: '🏠 सामान दे दिया',
  cancelled: '❌ रद्द (Cancelled)',
};
let ordOrigStatus = '';
let ordOrigDate = '';
let ordSubmitting = false;
function setOrdStage(v) {
  const f = $('#ord-form');
  if (v === 'cancelled') {
    f.status.value = 'cancelled';
    $('#ord-stage').querySelectorAll('[data-st]').forEach((b) => { b.classList.remove('is-on'); b.setAttribute('aria-checked', 'false'); b.disabled = true; });
    ordPeek();
    return;
  }
  if (!STAGE_HI[v]) v = 'confirmed';
  f.status.value = v;
  $('#ord-stage').querySelectorAll('[data-st]').forEach((b) => { b.disabled = false; const on = b.dataset.st === v; b.classList.toggle('is-on', on); b.setAttribute('aria-checked', on ? 'true' : 'false'); });
  ordPeek();
}
// ----- compact live badges on each card header (no auto-scroll / no keyboard hijack) -----
function ordPeek() {
  const f = $('#ord-form'); if (!f) return;
  const its = ordItems().filter((i) => i.name || i.rate);
  if ($('#peek-items')) $('#peek-items').textContent = its.length ? `${its.length} · ${rupee(ordSubtotal() + ordDelivery())}` : '₹0';
  const d = ordDiscount();
  if ($('#peek-off')) $('#peek-off').textContent = d > 0 ? `−${rupee(d)}` : '';
  const insts = ordNewInstallments();
  const paid = insts.reduce((t, x) => t + x.amount, 0);
  if ($('#peek-pay')) {
    $('#peek-pay').textContent = paid > 0
      ? `${insts.length} नई · ${rupee(paid)}`
      : (ordPaidBefore > 0 ? `मिला ${rupee(ordPaidBefore)}` : '₹0');
  }
  if ($('#peek-stage')) $('#peek-stage').textContent = STAGE_HI[f.status.value] || '';
}
function ordFoldAll(open) { document.querySelectorAll('#ord-form details.ob-extra').forEach((d) => { d.open = open; }); }
// open any parent folded section that holds a field, then focus it cleanly
function openFocus(el) {
  if (!el) return;
  el.closest('details')?.setAttribute('open', '');
  el.scrollIntoView({ behavior: 'smooth', block: 'center' });
  setTimeout(() => el.focus(), 180);
}

// ----- bill PDF (identical to email PDF): share via WhatsApp with warm greeting message -----
let _pdfLibPromise = null;
function getPdfLib() {
  if (!_pdfLibPromise) _pdfLibPromise = import('https://esm.sh/pdf-lib@1.17.1');
  return _pdfLibPromise;
}
const pdfUnq = (v) => {
  let t = typeof v === 'string' ? v : JSON.stringify(v ?? '');
  for (let i = 0; i < 4; i++) t = t.replace(/^\\?"+|\\?"+$/g, '').replace(/\\"/g, '"');
  return t.trim();
};
const pdfIstDate = (d = new Date()) => new Date(d).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', year: 'numeric' });
const PDF_MODE_EN = { upi: 'UPI', cash: 'Cash', bank: 'Bank transfer' };
const PDF_PAY_METHOD_EN = { upi: 'UPI', cod: 'Cash on delivery', store: 'Paid at shop', online: 'Online payment' };

function buildBillGreetingText(meta) {
  const who = meta.customerName ? `${meta.customerName} जी` : 'जी';
  const ref = meta.docNo ? ` (${meta.docNo})` : '';
  return `नमस्ते ${who} 🙏\nरुद्र फ़र्नीचर मार्ट, जौनपुर से जुड़ने के लिए आपका हार्दिक धन्यवाद! आपका बिल${ref} इस संदेश के साथ PDF के रूप में भेजा जा रहा है।\n\nकिसी भी सहायता के लिए हमें कॉल या WhatsApp करें: 94517 13626`;
}

let _waPdfLastFile = null;
$('#wa-pdf-close')?.addEventListener('click', () => { const s = $('#wa-pdf-sheet'); if (s) s.hidden = true; });
$('#wa-pdf-sheet')?.addEventListener('click', (ev) => { if (ev.target === ev.currentTarget) ev.currentTarget.hidden = true; });
$('#wa-pdf-dl-again')?.addEventListener('click', () => { if (_waPdfLastFile) downloadFile(_waPdfLastFile); });

async function buildOrderBillPdf(orderId) {
  const [ordRes, itemsRes, paysRes, billRes, setRes] = await Promise.all([
    supabase.from('orders').select('*').eq('id', orderId).maybeSingle(),
    supabase.from('order_items').select('product_name,quantity,unit_price,line_total,selected_size,custom_dimensions').eq('order_id', orderId),
    supabase.from('customer_payment_submissions').select('id,amount,transaction_reference,status,mode,submitted_at,verified_at').eq('order_id', orderId).eq('status', 'verified').order('verified_at', { ascending: true, nullsFirst: true }).order('submitted_at', { ascending: true }),
    supabase.from('bill_requests').select('invoice_number,bill_data').eq('order_id', orderId).eq('request_status', 'approved').order('approved_at', { ascending: false }).limit(1).maybeSingle(),
    supabase.from('site_settings').select('key,value').in('key', ['business_address', 'business_gstin', 'phone', 'email']),
  ]);
  const o = ordRes.data;
  if (!o) throw new Error('ऑर्डर नहीं मिला / Order not found');
  const items = itemsRes.data || [];
  const pays = paysRes.data || [];
  const bill = billRes.data || null;
  const sm = {};
  (setRes.data || []).forEach((r) => { sm[r.key] = pdfUnq(r.value); });
  const shop = {
    address: sm.business_address || 'Vishwakarma Nagar, Bataubeer, Shahpur Badlapur, Jaunpur, Uttar Pradesh - 222125',
    gstin: /^[0-9A-Z]{15}$/.test(sm.business_gstin || '') ? sm.business_gstin : '',
    phone: '94517 13626',
    email: 'rudrafurnituremartsupport@gmail.com',
  };

  const total = Number(o.total || 0);
  const paid = pays.length ? pays.reduce((s, p) => s + Number(p.amount || 0), 0) : (o.payment_status === 'paid' ? total : 0);
  const balance = Math.max(0, total - paid);
  const lastPay = pays.length ? pays[pays.length - 1] : null;
  const discounts = [];
  if (Number(o.coupon_discount) > 0 && o.coupon_code) discounts.push({ label: `Coupon ${o.coupon_code}`, amount: Number(o.coupon_discount) });
  if (Number(o.referral_discount) > 0 && o.referral_code) discounts.push({ label: `Referral discount (${o.referral_code})`, amount: Number(o.referral_discount) });
  if (Number(o.reward_used) > 0) discounts.push({ label: 'Referral reward used', amount: Number(o.reward_used) });
  const discRest = Number(o.discount || 0) - discounts.reduce((t, x) => t + x.amount, 0);
  if (discRest > 0.009) discounts.push({ label: o.coupon_code && !discounts.length ? `Coupon ${o.coupon_code}` : 'Discount', amount: discRest });

  const subtotalVal = Number(o.subtotal || 0) || items.reduce((s, i) => s + Number(i.line_total ?? Number(i.unit_price || 0) * Number(i.quantity || 1)), 0) || total;
  const dPhone = validPhone10(o.phone);
  const bd = bill?.bill_data || {};
  const docNo = bill?.invoice_number || o.order_number || 'BILL';

  const d = {
    docTitle: bd.gst_applied ? 'TAX INVOICE' : 'BILL / INVOICE',
    receiptNo: docNo,
    receiptDate: pdfIstDate(new Date()),
    shopAddress: shop.address,
    shopPhone: shop.phone,
    shopEmail: shop.email,
    gstin: bd.gstin || shop.gstin,
    customerName: o.customer_name || 'Customer',
    customerPhone: dPhone ? dPhone.replace(/(\d{5})(\d{5})/, '$1 $2') : '',
    customerEmail: o.email || '',
    customerAddress: [o.address_line, o.city, o.state].filter(Boolean).join(', ') + (o.pincode ? ' - ' + o.pincode : ''),
    orderNo: o.order_number || '',
    orderDate: pdfIstDate(o.created_at),
    payMode: [...new Set(pays.map((p) => PDF_MODE_EN[p.mode] || 'UPI'))].join(' + ') || (PDF_PAY_METHOD_EN[o.payment_method] || 'Pending'),
    payRef: lastPay?.transaction_reference || '',
    paidOn: lastPay ? pdfIstDate(lastPay.verified_at || lastPay.submitted_at) : (paid > 0 ? pdfIstDate(o.created_at) : 'Pending'),
    items: items.map((i) => ({
      name: i.product_name,
      detail: i.selected_size || i.custom_dimensions || '',
      qty: i.quantity,
      rate: Number(i.unit_price || 0),
      amount: Number(i.line_total ?? Number(i.unit_price || 0) * Number(i.quantity || 1)),
    })),
    subtotal: subtotalVal,
    delivery: Number(o.delivery_charge || 0),
    discount: Number(o.discount || 0),
    discounts,
    total,
    paid,
    thisPayment: 0,
    balance,
    isPartial: balance > 0.009,
  };

  if (bd.gst_applied && Array.isArray(bd.items) && bd.items.length) {
    const by = {};
    const gross = Number(d.subtotal || 0);
    const factor = gross > 0 && d.discount > 0 ? Math.max(0, (gross - d.discount) / gross) : 1;
    for (const it of bd.items) {
      const r = Number(it.gst_rate || 0); const q = Number(it.quantity || 1);
      const base = Number(it.unit_price || 0) * q * factor;
      by[r] = by[r] || { taxable: 0, tax: 0 };
      by[r].taxable += base; by[r].tax += base * r / 100;
    }
    d.gst = Object.entries(by).filter(([r]) => Number(r) > 0).map(([r, v]) => ({ rate: Number(r), taxable: v.taxable, cgst: v.tax / 2, sgst: v.tax / 2 }));
    d.items = bd.items.map((it) => ({
      name: it.name,
      detail: [it.selected_size || it.custom_dimensions, it.hsn_code ? 'HSN ' + it.hsn_code : '', it.gst_rate ? `GST ${Number(it.gst_rate)}% incl.` : ''].filter(Boolean).join(' · '),
      qty: it.quantity,
      rate: Number(it.mrp_incl_gst ?? it.unit_price),
      amount: Number(it.line_total ?? Number(it.mrp_incl_gst ?? it.unit_price) * Number(it.quantity || 1)),
    }));
  }

  const pdfLib = await getPdfLib();
  const bytes = await buildReceipt(pdfLib, d);
  const safeDoc = String(docNo).replace(/[^A-Za-z0-9_-]+/g, '-');
  const filename = `Rudra-Furniture-Bill-${safeDoc}.pdf`;
  const file = new File([bytes], filename, { type: 'application/pdf' });
  return { file, filename, docNo, customerName: o.customer_name || '', phone: dPhone, total, paid, balance };
}

async function billPdfFile(orderId) {
  try {
    const { data, error } = await supabase.functions.invoke('send-alert', { body: { bill_for: orderId } });
    if (!error && data?.ok && data?.pdf) {
      const bin = atob(data.pdf); const u8 = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
      return new File([u8], data.filename, { type: 'application/pdf' });
    }
  } catch { /* fall through to identical client-side builder */ }
  const built = await buildOrderBillPdf(orderId);
  return built.file;
}
function downloadFile(file) {
  const url = URL.createObjectURL(file); const a = document.createElement('a'); a.href = url; a.download = file.name;
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 60000);
}
async function sendBillPdfOnWhatsApp(orderId, btn) {
  const old = btn ? btn.innerHTML : '';
  if (btn) { btn.disabled = true; btn.innerHTML = '<span class="ot-ic">⏳</span><b>PDF बन रहा…</b><small>Making PDF</small>'; }
  try {
    const built = await buildOrderBillPdf(orderId);
    const greeting = buildBillGreetingText(built);
    if (navigator.canShare && navigator.canShare({ files: [built.file] })) {
      await navigator.share({ files: [built.file], title: built.filename, text: greeting });
    } else {
      _waPdfLastFile = built.file;
      downloadFile(built.file);
      const waHref = built.phone
        ? `https://wa.me/91${built.phone}?text=${encodeURIComponent(greeting)}`
        : `https://wa.me/?text=${encodeURIComponent(greeting)}`;
      const sheet = $('#wa-pdf-sheet');
      const waBtn = $('#wa-pdf-open-wa');
      const sub = $('#wa-pdf-sub');
      if (waBtn) waBtn.href = waHref;
      if (sub) sub.textContent = `${built.customerName || 'ग्राहक'} · ${built.filename}`;
      if (sheet) sheet.hidden = false;
      else toast('📄 बिल PDF डाउनलोड हो गया — WhatsApp में लगाकर भेजें');
    }
  } catch (e) {
    if (e?.name !== 'AbortError') toast('PDF नहीं बना: ' + (e?.message || e));
  } finally {
    if (btn) { btn.disabled = false; btn.innerHTML = old; }
  }
}
async function shareBillPdf(orderId, name, inv, btn) {
  return sendBillPdfOnWhatsApp(orderId, btn);
}

// ----- after saving: 1 verify payment → 2 make bill → 3 share; each section folds -----
async function renderOrdQuick(orderId, first) {
  const box = $('#ord-done');
  const [{ data: o }, { data: bill }, { data: pend }] = await Promise.all([
    supabase.rpc('staff_order_detail', { p_order: orderId }),
    supabase.from('bill_requests').select('invoice_number').eq('order_id', orderId).eq('request_status', 'approved').order('approved_at', { ascending: false }).limit(1).maybeSingle(),
    supabase.from('customer_payment_submissions').select('id,amount,mode,transaction_reference,submitted_at').eq('order_id', orderId).eq('status', 'pending').order('submitted_at'),
  ]);
  box.hidden = false;
  if (!o) { box.innerHTML = '<div class="empty">ऑर्डर नहीं मिला</div>'; return; }
  ordCurrentNumber = o.order_number || '';
  if (ordCurrentNumber && $('#ord-uid-text')) {
    if ($('#ord-uid-banner')) $('#ord-uid-banner').hidden = false;
    $('#ord-uid-text').innerHTML = `🆔 यूनिक ऑर्डर ID: <b>#${esc(ordCurrentNumber)}</b><small>Unique Order ID — searchable anytime</small>`;
    if ($('#ord-uid-copy')) $('#ord-uid-copy').hidden = false;
  }
  const total = Number(o.total), paid = Number(o.paid), bal = Math.max(0, total - paid), inv = bill?.invoice_number || '', pending = pend || [];
  const order = { ...o, customer_name: o.name }; const upi = await upiId();
  const offTxt = offerLines(o.offers).map(([k, v]) => `${esc(k)} −${rupee(v)}`).join(' · ');
  const paidUp = bal <= 0.009 && !pending.length, canBill = paidUp;
  const step = inv ? 3 : (!paidUp ? 1 : 2);
  const custCid = extractCustomerId(o);
  msg('#ord-msg', `✅ सेव हो गया — ऑर्डर ID #${o.order_number}`, true);
  box.innerHTML = `<div class="card oq-head"><p class="ord-total"><b>🆔 #${esc(o.order_number)}</b> · ${esc(o.name)} <span class="kh-cid-pill">👤 ${esc(custCid)}</span></p>
      <p class="hint">कुल ${rupee(total)}${offTxt ? ` (${offTxt})` : ''} · मिला ${rupee(paid)} · <b>बाक़ी ${rupee(bal)}</b></p></div>
    <details class="card oq-step ${paidUp ? 'done' : ''}" ${step === 1 ? 'open' : ''}>
      <summary><h2><span class="ob-n">1</span> 💵 किस्त / पैसे वेरिफ़ाई करें <small class="en">Add installment / verify payment</small></h2><span class="ob-peek">${paidUp ? '✅ पूरा मिला' : `बाक़ी ${rupee(bal)}`}</span></summary>
      ${pending.map((p) => `<div class="oq-pend"><span>⏳ ${rupee(p.amount)} · ${MODE[p.mode] || esc(p.mode)}${p.transaction_reference ? ' · ' + esc(p.transaction_reference) : ''}<small>दर्ज हुआ, जाँचना बाक़ी — पैसे आए हों तो ✅ दबाएँ</small></span>
          <div class="row-btns"><button type="button" class="btn btn-main small" data-vok="${p.id}">✅ आ गए<small>Received</small></button><button type="button" class="btn btn-soft small" data-vno="${p.id}">❌ नहीं<small>Not received</small></button></div></div>`).join('')}
      ${bal > 0.009 ? `<div class="oq-pay"><div class="row"><label>कितने मिले? <small>Amount ₹</small><input id="oq-amt" class="amount" type="number" inputmode="numeric" min="1" step="1" value="${Math.round(bal)}"></label><label>📅 मिलने की तारीख़ <small>Date received</small><input id="oq-date" type="date" value="${todayISO()}" max="${todayISO()}"></label></div>
          <div class="toggle" id="oq-mode" role="group"><button type="button" data-m="cash" class="is-on">💵 नकद<small>Cash</small></button><button type="button" data-m="upi">📱 UPI</button></div>
          <details class="ord-utr-box" id="oq-ref-row"><summary>🔢 UTR / नोट जोड़ें <small>Optional · वैकल्पिक</small></summary><div class="ord-utr-body"><input id="oq-ref" maxlength="40" autocomplete="off" placeholder="UTR नंबर या नोट (ज़रूरी नहीं)"></div></details>
          <button type="button" class="btn btn-main btn-big" id="oq-pay">✅ किस्त मिल गई — पक्का करें<small>Record &amp; verify installment</small></button>
          <a class="btn btn-soft" href="${reminderLink(order, upi)}" target="_blank" rel="noopener">💬 बाक़ी की याद दिलाएँ<small>WhatsApp reminder</small></a></div>` : (pending.length ? '' : '<p class="hint">✅ सारा पैसा मिल गया और पक्का है। <span class="en">Fully paid and verified.</span></p>')}
    </details>
    <details class="card oq-step ${inv ? 'done' : ''}" ${step === 2 ? 'open' : ''}>
      <summary><h2><span class="ob-n">2</span> 🧾 बिल बनाएँ <small class="en">Generate bill</small></h2><span class="ob-peek">${inv ? '✅ ' + esc(inv) : canBill ? 'तैयार' : '🔒 पूरा भुगतान बाक़ी'}</span></summary>
      ${inv ? `<p class="hint">🧾 बिल <b>${esc(inv)}</b> बन गया${o.email ? ` — ईमेल ${esc(o.email)} पर भेजा गया` : ''}। <span class="en">Bill made${o.email ? ' and emailed' : ''}.</span></p>`
        : canBill ? `<button type="button" class="btn btn-main btn-big" id="oq-bill">🧾 बिल बनाएँ<small>Make bill${o.email ? ' — also emailed to customer' : ''}</small></button>`
        : `<p class="hint">${pending.length ? '⏳ पहले ऊपर दर्ज भुगतान वेरिफ़ाई करें।' : `🔒 पूरा भुगतान (${rupee(bal)} बाक़ी) मिलने के बाद ही एडमिन ऑफ़िशियल बिल बना सकते हैं। <span class="en">Bill unlocks after full payment is finished &amp; verified.</span>`}</p>`}
    </details>
    <details class="card oq-step" ${step === 3 ? 'open' : ''}>
      <summary><h2><span class="ob-n">3</span> 📤 बिल भेजें <small class="en">Share bill</small></h2><span class="ob-peek">${inv ? 'PDF · WhatsApp' : 'PDF तैयार'}</span></summary>
      ${inv ? `<div class="row-btns oq-share"><button type="button" class="btn btn-main btn-big" id="oq-pdf">📄 बिल PDF भेजें<small>Share PDF (WhatsApp etc.)</small></button>
          <a class="btn btn-soft" href="${billWaLink(order, inv, bal)}" target="_blank" rel="noopener">💬 WhatsApp मैसेज<small>Message with bill no.</small></a>
          <button type="button" class="btn btn-soft" id="oq-dl">⬇️ PDF डाउनलोड<small>Download</small></button></div>`
        : `<div class="row-btns oq-share"><button type="button" class="btn btn-main" id="oq-pdf">📄 बिल PDF भेजें<small>Share PDF on WhatsApp</small></button>
          <button type="button" class="btn btn-soft" id="oq-dl">⬇️ PDF डाउनलोड<small>Download</small></button></div>`}
    </details>
    <div class="row-btns">
      <button type="button" class="btn btn-main small" id="ord-same-cust">🆕 इसी ग्राहक का नया ऑर्डर<small>Fresh order for ${esc(custCid)}</small></button>
      <button type="button" class="btn btn-soft small" id="ord-open-khata">📒 ग्राहक का खाता<small>Open Khata</small></button>
      <button type="button" class="btn btn-soft small" id="ord-new">➕ नया ग्राहक ऑर्डर<small>Another</small></button>
      <button type="button" class="btn btn-soft small" id="oq-edit">✏️ एडिट ऑर्डर<small>Edit</small></button>
    </div>`;
  const again = () => renderOrdQuick(orderId);
  $('#ord-new').addEventListener('click', () => { openOrderForm(); window.scrollTo({ top: 0 }); });
  $('#ord-same-cust')?.addEventListener('click', () => startFreshOrderForCustomer({
    customer_id: custCid,
    name: o.name,
    phone: validPhone10(o.phone),
    email: o.email || '',
    address: o.address || '',
  }));
  $('#ord-open-khata')?.addEventListener('click', () => getKhataMod().openKhataForCustomer({
    customer_id: custCid,
    name: o.name,
    phone: validPhone10(o.phone),
    email: o.email || '',
    address: o.address || '',
  }));
  $('#oq-edit').addEventListener('click', () => editOrder(orderId, { expandEdit: true }));
  $('#oq-pdf-now')?.addEventListener('click', (ev) => shareBillPdf(orderId, o.name, inv, ev.target.closest('button')));
  $('#oq-dl-now')?.addEventListener('click', async (ev) => {
    const b = ev.target.closest('button'); b.disabled = true;
    try { downloadFile(await billPdfFile(orderId)); } catch (e) { toast('PDF नहीं बना: ' + (e?.message || e)); } finally { b.disabled = false; }
  });
  let qMode = 'cash';
  box.querySelectorAll('#oq-mode [data-m]').forEach((b) => b.addEventListener('click', () => { qMode = b.dataset.m; box.querySelectorAll('#oq-mode [data-m]').forEach((x) => x.classList.toggle('is-on', x === b)); }));
  $('#oq-pay')?.addEventListener('click', async (ev) => {
    const amt = Number($('#oq-amt').value); if (!(amt > 0)) { toast('रक़म लिखें / Enter amount'); return; }
    if (amt > bal + 0.01) { toast(`बाक़ी सिर्फ़ ${rupee(bal)} है`); return; }
    const pDate = $('#oq-date')?.value || todayISO();
    if (!confirm(`${rupee(amt)} (${MODE[qMode]} · ${hiDate(pDate)}) मिले — पक्का करें?\nRecord & verify ${rupee(amt)}?`)) return;
    const b = ev.target.closest('button'); b.disabled = true;
    const { data: r, error } = await recordOrderInstallment(orderId, { amount: amt, mode: qMode, ref: $('#oq-ref')?.value || '', date: pDate });
    if (error || !r?.ok) { b.disabled = false; toast(error ? friendly(error) : r.message); return; }
    toast(`✅ ${rupee(amt)} पक्का (${hiDate(pDate)}) — रसीद ईमेल हो रही है`); again();
  });
  box.querySelectorAll('[data-vok],[data-vno]').forEach((b) => b.addEventListener('click', async () => {
    const ok = !!b.dataset.vok; if (!ok && !confirm('यह भुगतान नहीं आया — रद्द करें?\nReject this payment?')) return;
    b.disabled = true;
    const { data: r, error } = await supabase.rpc('verify_payment', { p_id: b.dataset.vok || b.dataset.vno, p_ok: ok, p_note: ok ? 'Verified in order page' : 'Not received' });
    if (error || !r?.ok) { b.disabled = false; toast(error ? friendly(error) : r.message); return; }
    toast(ok ? '✅ भुगतान पक्का' : '❌ रद्द किया'); again();
  }));
  $('#oq-bill')?.addEventListener('click', async (ev) => {
    const b = ev.target.closest('button'); b.disabled = true;
    const { data: r, error } = await supabase.rpc('generate_bill', { p_order: orderId });
    if (error || !r?.ok) { b.disabled = false; toast(error ? friendly(error) : r.message); return; }
    toast(`🧾 बिल ${r.invoice_number} बन गया`); again();
  });
  $('#oq-pdf')?.addEventListener('click', (ev) => shareBillPdf(orderId, o.name, inv, ev.target.closest('button')));
  $('#oq-dl')?.addEventListener('click', async (ev) => {
    const b = ev.target.closest('button'); b.disabled = true;
    try { downloadFile(await billPdfFile(orderId)); } catch (e) { toast('PDF नहीं बना: ' + (e?.message || e)); } finally { b.disabled = false; }
  });
  if (first) box.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function renderOrdInstHistory(orderId, subs) {
  const box = $('#ord-inst-history');
  const list = (subs || []).filter((p) => p.status !== 'rejected');
  if (!list.length) { box.hidden = true; box.innerHTML = ''; return; }
  const verified = list.filter((p) => p.status === 'verified');
  const vSum = verified.reduce((s, p) => s + Number(p.amount || 0), 0);
  const byId = new Map(list.map((p) => [p.id, p]));
  box.hidden = false;
  let k = 0;
  box.innerHTML = `<div class="ord-inst-hist">
    <h3>📋 मिली हुई किस्तें (${verified.length} · ${rupee(vSum)}) <small class="en">Received installments</small></h3>
    ${list.map((p) => {
      const dt = fullDateDay(p.verified_at || p.submitted_at);
      const isVer = p.status === 'verified';
      const label = isVer ? `किस्त #${++k}` : '⏳ जाँच बाक़ी';
      return `<div class="ord-inst-hrow">
        <div>
          <b>${label} · 📅 ${dt.date}${dt.hiDay ? ` (${dt.hiDay})` : ''}</b>
          <small>${dt.enDay ? `${dt.enDay} · ` : ''}${MODE_ICON[p.mode] || ''} ${MODE[p.mode] || p.mode}${p.transaction_reference ? ` · 🔢 ${esc(p.transaction_reference)}` : ''}</small>
        </div>
        <div class="ord-inst-hamt">
          <b>${rupee(p.amount)}</b>
          <div class="ord-inst-hacts">
            <button type="button" class="del is-edit" data-ord-edit-inst="${p.id}">✏️ बदलें</button>
            ${isVer && isOwner() ? `<button type="button" class="del" data-ordrev="${p.id}" data-amt="${rupee(p.amount)}">↩️ वापस</button>` : ''}
          </div>
        </div>
      </div>`;
    }).join('')}
  </div>`;
  box.querySelectorAll('[data-ord-edit-inst]').forEach((b) => b.addEventListener('click', () => {
    const inst = byId.get(b.dataset.ordEditInst);
    if (!inst) return;
    openInstallmentEditSheet(inst, orderId, ordCurrentNumber, () => editOrder(orderId, { expandEdit: true }));
  }));
  box.querySelectorAll('[data-ordrev]').forEach((b) => b.addEventListener('click', async () => {
    const reason = prompt(`${b.dataset.amt} की किस्त वापस (रद्द) करें?\nकारण लिखें / Write the reason:`);
    if (reason === null) return;
    if (!reason.trim()) { toast('कारण लिखना ज़रूरी है'); return; }
    const { data, error } = await supabase.rpc('reverse_payment', { p_id: b.dataset.ordrev, p_reason: reason.trim() });
    if (error || !data?.ok) { toast(error ? friendly(error) : (data?.message || 'नहीं हुआ')); return; }
    toast(`↩️ किस्त वापस हुई · बाक़ी ${rupee(data.balance)}`);
    editOrder(orderId, { expandEdit: true });
  }));
}

function renderOrderSummaryView(o, extra, subs, upi, invoiceNo = '') {
  const box = $('#ord-summary-view');
  if (!box) return;
  const total = Number(o.total || 0);
  const paid = Number(o.paid || 0);
  const bal = Math.max(0, total - paid);
  const deliv = Number(extra.delivery_charge || 0);
  const offers = offerLines(o.offers);
  const items = Array.isArray(o.items) ? o.items : [];
  const itemsSubtotal = Number(extra.subtotal || 0) || items.reduce((s, it) => s + Number(it.line_total ?? (Number(it.qty ?? it.quantity ?? 1) * Number(it.rate ?? it.unit_price ?? 0))), 0);
  const totalDisc = Number(extra.discount || 0) || offers.reduce((s, [, v]) => s + (Number(v) || 0), 0);
  const st = STEP[extra.status] || STEP.received;
  const payStatusKey = bal <= 0.009 && total > 0 ? 'paid' : (paid > 0 ? 'partial' : 'pending');
  const dlVal = extractOrderDeadline(extra);
  const dlInfo = deadlineMeta(dlVal, extra.status);
  const cleanNote = String(extra.notes || '').trim();
  const cleanInternal = stripCustomerIdTag(stripDeadlineTag(extra.internal_notes));
  const custCid = extractCustomerId({ ...o, internal_notes: extra.internal_notes });
  const ph = validPhone10(o.phone);
  const rawAddr = String(o.address || '').trim();
  const cleanAddr = rawAddr && !/^shop counter$/i.test(rawAddr) ? rawAddr : '';
  const cityVal = String(extra.city || '').trim();
  const pinVal = String(extra.pincode || '').trim();
  const emailVal = String(o.email || '').trim();
  const dt = fullDateDay(o.created_at);
  const validSubs = (subs || []).filter((p) => p.status !== 'rejected');
  const linkedPrj = getProjectsMod().getProjectForOrder(o.id);
  const invText = invoiceNo || '';
  const payMethodsUsed = [...new Set(validSubs.map((p) => MODE[p.mode] || p.mode).filter(Boolean))].join(', ');
  const offerCodes = [
    extra.coupon_code ? `🎟️ कूपन: ${extra.coupon_code}${Number(extra.coupon_discount) > 0 ? ` (−${rupee(extra.coupon_discount)})` : ''}` : '',
    extra.referral_code ? `🤝 रेफ़रल: ${extra.referral_code}${Number(extra.referral_discount) > 0 ? ` (−${rupee(extra.referral_discount)})` : ''}` : '',
    Number(extra.reward_used) > 0 ? `🎁 रेफ़रल इनाम: −${rupee(extra.reward_used)}` : '',
  ].filter(Boolean);

  if ($('#ord-uid-banner')) $('#ord-uid-banner').hidden = true;
  box.hidden = false;
  box.innerHTML = `<div class="ord-detail-wrap">
    <!-- 1. Order Overview Banner -->
    <div class="card os-card os-hero-card">
      <div class="os-hero-top">
        <div>
          <div class="os-kicker">📋 पूरा ऑर्डर विवरण · Full Order Summary</div>
          <h2 class="os-cust-name">${esc(o.name || 'ग्राहक')}</h2>
          <div class="os-id-strip">
            <span class="ord-uid-pill">🆔 #${esc(o.order_number)}</span>
            <button type="button" class="os-copy-btn" id="os-copy-id">📋 कॉपी</button>
            <span class="kh-cid-pill">👤 ${esc(custCid)}</span>
            ${invText ? `<span class="os-inv-badge">🧾 बिल: ${esc(invText)}</span>` : ''}
          </div>
        </div>
        <div class="os-status-col">
          <span class="os-stage-pill">${st[1]} ${st[2]} <small>${st[3]}</small></span>
          <span class="os-pay-pill ${payStatusKey === 'paid' ? 'is-paid' : 'is-due'}">${PAYST[payStatusKey] || ''}</span>
        </div>
      </div>

      <div class="os-meta-grid">
        <div class="os-meta-box">
          <div class="os-meta-box-head">
            <span>📅 ऑर्डर तारीख़ · Order Date</span>
            <button type="button" class="os-date-edit-btn" id="ord-sum-edit-date">✏️ तारीख़ बदलें</button>
          </div>
          <b>${dt.date}${dt.hiDay ? ` (${dt.hiDay})` : ''}</b>
          ${dt.enDay ? `<small>${dt.enDay}</small>` : ''}
        </div>
        <div class="os-meta-box ${dlInfo.cls === 'is-overdue' ? 'is-overdue' : dlInfo.cls === 'is-soon' ? 'is-soon' : dlInfo.cls === 'is-ok' ? 'is-ok' : ''}">
          <span>⏰ डेडलाइन तारीख़ · Deadline</span>
          <b>${dlVal ? hiDate(dlVal) : 'सेट नहीं · Not set'}</b>
          <small>${dlVal ? dlInfo.label : 'नीचे एडिट में जोड़ सकते हैं'}</small>
        </div>
      </div>
    </div>

    <!-- 2. Customer Full Details -->
    <div class="card os-card">
      <div class="os-sec-head">
        <h3>🙋 ग्राहक का पूरा विवरण <small>Customer Details</small></h3>
      </div>
      <div class="os-kv-grid">
        <div class="os-kv"><span>पूरा नाम · Full Name</span><b>${esc(o.name || '—')}</b></div>
        <div class="os-kv"><span>ग्राहक ID · Customer ID</span><b>${esc(custCid)}</b></div>
        <div class="os-kv"><span>मोबाइल नंबर · Mobile</span><b class="${ph ? '' : 'is-muted'}">${ph ? esc(ph) : 'दर्ज नहीं · Not provided'}</b></div>
        <div class="os-kv"><span>ईमेल · Email</span><b class="${emailVal ? '' : 'is-muted'}">${emailVal ? esc(emailVal) : 'दर्ज नहीं · Not provided'}</b></div>
        <div class="os-kv"><span>शहर / गाँव · City</span><b class="${cityVal ? '' : 'is-muted'}">${cityVal ? esc(cityVal) : 'दर्ज नहीं'}</b></div>
        <div class="os-kv"><span>पिन कोड · Pincode</span><b class="${pinVal ? '' : 'is-muted'}">${pinVal ? esc(pinVal) : 'दर्ज नहीं'}</b></div>
        <div class="os-kv os-kv-wide"><span>पूरा पता · Full Address</span><b class="${cleanAddr ? '' : 'is-muted'}">${cleanAddr ? esc(cleanAddr) : 'शॉप काउंटर / दर्ज नहीं'}</b></div>
      </div>
      ${ph ? `<div class="os-contact-row">${callBtns(ph, `नमस्ते ${o.name} जी, रुद्र फ़र्नीचर मार्ट से। आपका ऑर्डर #${o.order_number}: ${st[2]}`)}</div>` : ''}
    </div>

    <!-- 3. Ordered Items Full Breakdown -->
    <div class="card os-card">
      <div class="os-sec-head">
        <h3>🛋️ ऑर्डर किए गए सामान (${items.length}) <small>Ordered Items</small></h3>
      </div>
      ${items.length ? `<div class="os-items-list">
        ${items.map((it, i) => {
          const qty = Number(it.qty ?? it.quantity ?? 1);
          const rate = Number(it.rate ?? it.unit_price ?? 0);
          const line = Number(it.line_total ?? (qty * rate));
          const sz = it.size || it.selected_size || it.custom_dimensions || '';
          return `<div class="os-item-row">
            <div class="os-item-main">
              <div class="os-item-title"><span class="os-item-no">${i + 1}</span><b>${esc(it.name || it.product_name || 'सामान')}</b></div>
              ${sz ? `<div class="os-item-spec">📐 नाप / विवरण: ${esc(sz)}</div>` : ''}
              <div class="os-item-calc">मात्रा (Qty): <b>${qty}</b> × दर (Rate): <b>${rupee(rate)}</b></div>
            </div>
            <div class="os-item-total">${rupee(line)}</div>
          </div>`;
        }).join('')}
      </div>` : '<p class="hint" style="margin:0">कोई सामान दर्ज नहीं।</p>'}
    </div>

    <!-- 4. Complete Financial & Pricing Ledger -->
    <div class="card os-card">
      <div class="os-sec-head">
        <h3>💰 बिल और भुगतान का पूरा हिसाब <small>Price &amp; Payment Breakdown</small></h3>
      </div>
      <div class="os-ledger">
        <div class="os-ledger-row"><span>सामान का कुल · Items Subtotal</span><b>${rupee(itemsSubtotal)}</b></div>
        <div class="os-ledger-row"><span>🚚 डिलीवरी चार्ज · Delivery Charge</span><b>${deliv > 0 ? `+ ${rupee(deliv)}` : '₹0'}</b></div>
        ${offers.length
          ? offers.map(([k, v]) => `<div class="os-ledger-row is-disc"><span>🏷️ ${esc(k)}</span><b>− ${rupee(v)}</b></div>`).join('')
          : (totalDisc > 0 ? `<div class="os-ledger-row is-disc"><span>🏷️ छूट · Discount</span><b>− ${rupee(totalDisc)}</b></div>` : `<div class="os-ledger-row"><span>🏷️ छूट / कूपन · Discount</span><b>₹0</b></div>`)}
        <div class="os-ledger-row is-grand"><span>कुल ऑर्डर रक़म · Grand Total</span><b>${rupee(total)}</b></div>
        <div class="os-ledger-row is-paid"><span>✅ अब तक मिला भुगतान · Total Paid</span><b>${rupee(paid)}</b></div>
        <div class="os-ledger-row ${bal > 0.009 ? 'is-due' : 'is-paid'}"><span>${bal > 0.009 ? '⏳ बाक़ी रक़म · Balance Due' : '✅ बाक़ी रक़म · Balance Due'}</span><b>${bal > 0.009 ? rupee(bal) : '₹0 (पूरा भुगतान मिला)'}</b></div>
      </div>
    </div>

    <!-- 5. Detailed Payments & Installments History -->
    <div class="card os-card">
      <div class="os-sec-head">
        <h3>💳 एडवांस व किस्तों का रिकॉर्ड (${validSubs.length}) <small>Payments &amp; Installments</small></h3>
        ${bal > 0.009 && extra.status !== 'cancelled' ? `<button type="button" class="btn btn-soft small" id="ord-sum-addpay">➕ किस्त दर्ज करें</button>` : ''}
      </div>
      ${payMethodsUsed ? `<div class="os-pay-modes">भुगतान माध्यम · Modes: <b>${esc(payMethodsUsed)}</b></div>` : ''}
      ${validSubs.length ? `<div class="os-inst-list">
        ${validSubs.map((p, k) => {
          const pdt = fullDateDay(p.verified_at || p.submitted_at);
          const isVer = p.status === 'verified';
          return `<div class="os-inst-card">
            <div class="os-inst-top">
              <b>${isVer ? `किस्त #${k + 1} · Installment #${k + 1}` : '⏳ जाँच बाक़ी · Pending Verification'}</b>
              <div class="os-inst-head-r">
                <span class="os-inst-amt">${rupee(p.amount)}</span>
                <button type="button" class="os-inst-edit-btn" data-sum-edit-inst="${p.id}">✏️ बदलें</button>
              </div>
            </div>
            <div class="os-inst-details">
              <span>📅 ${pdt.date}${pdt.hiDay ? ` (${pdt.hiDay})` : ''}${pdt.enDay ? ` · ${pdt.enDay}` : ''}</span>
              <span>${MODE_ICON[p.mode] || '💳'} ${MODE[p.mode] || esc(p.mode)}</span>
              <span class="os-inst-st ${isVer ? 'is-ver' : 'is-pend'}">${isVer ? '✅ पक्का / Verified' : '⏳ Pending'}</span>
            </div>
            ${p.transaction_reference ? `<div class="os-inst-ref">🔢 UTR / नोट: <b>${esc(p.transaction_reference)}</b></div>` : ''}
          </div>`;
        }).join('')}
      </div>` : '<p class="hint" style="margin:0">अभी कोई एडवांस या किस्त दर्ज नहीं हुई है। / No payments recorded yet.</p>'}
    </div>

    <!-- 6. Notes, Offers & Workshop Details -->
    <div class="card os-card">
      <div class="os-sec-head">
        <h3>📝 नोट, ऑफ़र और वर्कशॉप विवरण <small>Notes, Offers &amp; Workshop</small></h3>
      </div>
      <div class="os-notes-grid">
        <div class="os-note-box">
          <span>📝 ऑर्डर / ग्राहक नोट · Order Note</span>
          <p class="${cleanNote ? '' : 'is-muted'}">${cleanNote ? esc(cleanNote) : 'कोई नोट दर्ज नहीं · None'}</p>
        </div>
        <div class="os-note-box">
          <span>🔒 अंदरूनी / वर्कशॉप नोट · Internal Note</span>
          <p class="${cleanInternal ? '' : 'is-muted'}">${cleanInternal ? esc(cleanInternal) : 'कोई वर्कशॉप नोट नहीं · None'}</p>
        </div>
        ${offerCodes.length ? `<div class="os-note-box">
          <span>🎟️ लागू ऑफ़र · Offers &amp; Codes</span>
          <p>${offerCodes.map((c) => esc(c)).join('<br>')}</p>
        </div>` : ''}
        <div class="os-note-box">
          <span>🏗️ लिंक्ड प्रोजेक्ट · Linked Project</span>
          <p>${linkedPrj ? `<b>${esc(linkedPrj.project_code)}</b> · ${Number(linkedPrj.completion_pct || 0)}% पूरा` : '<span class="is-muted">अभी लिंक नहीं · Not linked yet</span>'}</p>
        </div>
      </div>
    </div>

    <!-- 7. Quick Bill & Manager Actions -->
    <div class="card os-card os-actions-card">
      <div class="os-actions-grid">
        <button type="button" class="btn ord-wa-bill-btn os-act-wa" id="ord-sum-wa-pdf">📄💬 WhatsApp बिल PDF भेजें<small>Send PDF bill + greeting on WhatsApp</small></button>
        <button type="button" class="btn btn-soft small" id="ord-sum-dl-pdf">⬇️ बिल PDF डाउनलोड<small>Download same PDF</small></button>
        <button type="button" class="btn btn-soft small" id="ord-sum-bill">🧾 बिल / ईमेल<small>Make &amp; email bill</small></button>
        <button type="button" class="btn btn-main small" id="ord-sum-fresh-ord">🆕 नया ऑर्डर / बिल<small>Fresh order for ${esc(custCid)}</small></button>
        <button type="button" class="btn btn-soft small" id="ord-sum-khata">📒 ग्राहक खाता<small>Khata &amp; dues</small></button>
        <button type="button" class="btn btn-soft small" id="ord-sum-prj">🏗️ ${linkedPrj ? esc(linkedPrj.project_code) : 'प्रोजेक्ट'}<small>Open project</small></button>
        ${bal > 0.009 && extra.status !== 'cancelled' && ph ? `<a class="btn btn-soft small" href="${reminderLink({ order_number: o.order_number, customer_name: o.name, phone: ph, total, paid, created_at: o.created_at }, upi || '')}" target="_blank" rel="noopener">🔔 बक़ाया याद दिलाएँ<small>Payment reminder</small></a>` : ''}
      </div>
    </div>
  </div>`;

  const subMap = new Map(validSubs.map((p) => [p.id, p]));
  $('#os-copy-id')?.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(o.order_number || ''); toast(`📋 कॉपी हुआ: #${o.order_number}`); }
    catch { toast(`#${o.order_number}`); }
  });
  $('#ord-sum-edit-date')?.addEventListener('click', () => {
    openOrderDateEditSheet(o.id, o.order_number, String(o.created_at || '').slice(0, 10), () => editOrder(o.id, { expandEdit: false }));
  });
  box.querySelectorAll('[data-sum-edit-inst]').forEach((b) => b.addEventListener('click', () => {
    const inst = subMap.get(b.dataset.sumEditInst);
    if (!inst) return;
    openInstallmentEditSheet(inst, o.id, o.order_number, () => editOrder(o.id, { expandEdit: false }));
  }));
  $('#ord-sum-wa-pdf')?.addEventListener('click', (ev) => sendBillPdfOnWhatsApp(o.id, ev.currentTarget));
  $('#ord-sum-dl-pdf')?.addEventListener('click', async (ev) => {
    const b = ev.currentTarget; const old = b.innerHTML; b.disabled = true; b.innerHTML = '⏳ PDF बन रहा…';
    try { const built = await buildOrderBillPdf(o.id); downloadFile(built.file); toast('📄 बिल PDF डाउनलोड हो गया'); }
    catch (e) { toast('PDF नहीं बना: ' + (e?.message || e)); }
    finally { b.disabled = false; b.innerHTML = old; }
  });
  $('#ord-sum-bill')?.addEventListener('click', () => renderOrdQuick(o.id, true));
  $('#ord-sum-fresh-ord')?.addEventListener('click', () => startFreshOrderForCustomer({
    customer_id: custCid,
    name: o.name,
    phone: ph,
    email: emailVal,
    address: cleanAddr,
    city: cityVal,
    pincode: pinVal,
  }));
  $('#ord-sum-khata')?.addEventListener('click', () => getKhataMod().openKhataForCustomer({
    customer_id: custCid,
    name: o.name,
    phone: ph,
    email: emailVal,
    address: cleanAddr,
    city: cityVal,
    pincode: pinVal,
  }));
  $('#ord-sum-prj')?.addEventListener('click', () => getProjectsMod().openProjectByOrder(o.id));
  $('#ord-sum-addpay')?.addEventListener('click', () => openRecord({ rec: o.id, bal, name: o.name, no: o.order_number }));
}

let ordLinkedCustId = '';
let ordEcSeq = 0;
let ordEcTimer = null;

function clearLinkedCustomerBanner() {
  ordLinkedCustId = '';
  const picked = $('#ord-ec-picked');
  if (picked) { picked.hidden = true; picked.innerHTML = ''; }
  const res = $('#ord-ec-results');
  if (res) { res.hidden = true; res.innerHTML = ''; }
  if ($('#ord-ec-search')) $('#ord-ec-search').value = '';
}

function applyExistingCustomerToNewOrder(c, { focusItems = true } = {}) {
  const f = $('#ord-form');
  if (!f || !c) return;
  const ph = validPhone10(c.phone);
  const nm = String(c.name || c.customer_name || '').trim();
  const cid = (c.customer_id && /^RFM-C-/i.test(c.customer_id))
    ? c.customer_id.toUpperCase()
    : makeCustomerId(ph, nm, c.email);
  ordLinkedCustId = cid;
  f.name.value = nm;
  f.phone.value = ph;
  if (f.email) f.email.value = c.email || '';
  if (f.address) f.address.value = c.address || c.address_line || '';
  if (f.city) f.city.value = c.city || '';
  if (f.pincode) f.pincode.value = c.pincode || '';
  const hasExtra = !!(f.email?.value || (f.address?.value && !/^shop counter$/i.test(f.address.value.trim())) || (f.city?.value && !/^jaunpur$/i.test(f.city.value.trim())) || (f.pincode?.value && f.pincode.value !== '222125'));
  if ($('#ob-cust-extra')) $('#ob-cust-extra').open = hasExtra;
  if ($('#ord-ec-results')) { $('#ord-ec-results').hidden = true; $('#ord-ec-results').innerHTML = ''; }
  if ($('#ord-ec-search')) $('#ord-ec-search').value = '';
  if ($('#ord-cust-sugg')) { $('#ord-cust-sugg').hidden = true; $('#ord-cust-sugg').innerHTML = ''; }
  const picked = $('#ord-ec-picked');
  if (picked) {
    picked.hidden = false;
    picked.innerHTML = `<div>
      <b>✅ पुराना ग्राहक: ${esc(nm || ph)} · 🆔 ${esc(cid)}</b>
      <small>इस ग्राहक के लिए नया ताज़ा ऑर्डर और अलग बिल बनेगा · Fresh order &amp; bill for existing Customer ID</small>
    </div>
    <button type="button" class="btn btn-soft small" id="ord-ec-clear">✖ बदलें</button>`;
    $('#ord-ec-clear')?.addEventListener('click', () => {
      clearLinkedCustomerBanner();
      f.name.value = ''; f.phone.value = '';
      if (f.email) f.email.value = '';
      if (f.address) f.address.value = '';
      if (f.city) f.city.value = '';
      if (f.pincode) f.pincode.value = '';
      ordOfferRefresh(); ordPeek();
      f.name.focus();
    });
  }
  ordOfferRefresh();
  ordPeek();
  toast(`🆔 ${cid} (${nm || ph}) चुना गया — नया ऑर्डर भरें`);
  if (focusItems) {
    setTimeout(() => {
      const firstNm = $('#ord-items .nm');
      if (firstNm && !firstNm.value.trim()) firstNm.focus();
    }, 60);
  }
}

function startFreshOrderForCustomer(cust) {
  if (!cust) return;
  try {
    sessionStorage.setItem('rfm-new-order-cust', JSON.stringify(cust));
    sessionStorage.removeItem('rfm-edit-order');
    sessionStorage.removeItem('rfm-edit-order-expand');
  } catch { /* ignore */ }
  showTab('order');
}

async function searchExistingCustomerForNewOrder() {
  const inp = $('#ord-ec-search');
  const box = $('#ord-ec-results');
  if (!inp || !box) return;
  const qRaw = inp.value.trim();
  const q = qRaw.replace(/[%,()]/g, '');
  if (q.length < 2) { box.hidden = true; box.innerHTML = ''; return; }
  const seq = ++ordEcSeq;
  box.hidden = false;
  box.innerHTML = '<div class="ord-ec-empty">⏳ ग्राहक खोज रहे हैं…</div>';

  const [ordRes, custRes, khataHits] = await Promise.all([
    supabase.from('orders')
      .select('customer_name,phone,email,address_line,city,pincode,order_number,internal_notes,created_at')
      .or(`customer_name.ilike.%${q}%,phone.ilike.%${q}%,order_number.ilike.%${q}%,internal_notes.ilike.%${q}%`)
      .order('created_at', { ascending: false })
      .limit(20),
    supabase.rpc('customer_database', { p_q: q, p_filter: 'all', p_limit: 12, p_offset: 0 }),
    getKhataMod().searchKhataPersons(q),
  ]);
  if (seq !== ordEcSeq) return;

  const seen = new Map();
  const addHit = (c) => {
    const nm = String(c.name || '').trim();
    const ph = validPhone10(c.phone);
    const cid = c.customer_id || makeCustomerId(ph, nm, c.email);
    if (!nm && !ph) return;
    const key = ph || cid;
    if (seen.has(key)) return;
    seen.set(key, {
      customer_id: cid,
      name: nm || ph,
      phone: ph,
      email: String(c.email || '').trim(),
      address: String(c.address || '').trim(),
      city: String(c.city || '').trim(),
      pincode: String(c.pincode || '').trim(),
      meta: c.meta || '',
    });
  };

  for (const p of (khataHits || [])) {
    addHit({
      customer_id: p.customer_id,
      name: p.name,
      phone: p.phone,
      email: p.email,
      address: p.address,
      city: p.city,
      pincode: p.pincode,
      meta: '📒 खाता',
    });
  }
  for (const r of (ordRes.data || [])) {
    const cid = extractCustomerId(r);
    addHit({
      customer_id: cid,
      name: r.customer_name,
      phone: r.phone,
      email: r.email,
      address: r.address_line,
      city: r.city,
      pincode: r.pincode,
      meta: r.order_number ? `#${r.order_number}` : '',
    });
  }
  for (const r of (custRes.data?.rows || [])) {
    addHit({
      customer_id: makeCustomerId(r.phone, r.name, r.email),
      name: r.name,
      phone: r.phone,
      email: r.email,
      city: r.city,
      meta: r.orders ? `${r.orders} ऑर्डर` : 'ग्राहक सूची',
    });
  }

  const hits = [...seen.values()].slice(0, 8);
  if (!hits.length) {
    box.innerHTML = `<div class="ord-ec-empty">“${esc(qRaw)}” से कोई पुराना ग्राहक नहीं मिला। नीचे नया नाम लिखकर ऑर्डर बना सकते हैं।</div>`;
    return;
  }
  box.innerHTML = hits.map((c, idx) => `<button type="button" class="ord-ec-hit" data-ec-pick="${idx}">
    <span>
      <b>🙋 ${esc(c.name)} <i class="kh-cid-pill">🆔 ${esc(c.customer_id)}</i></b>
      <small>${[c.phone && `📱 ${esc(c.phone)}`, c.city && `📍 ${esc(c.city)}`, c.meta && esc(c.meta)].filter(Boolean).join(' · ')}</small>
    </span>
    <span class="ord-ec-go">🆕 चुनें</span>
  </button>`).join('');
  box.querySelectorAll('[data-ec-pick]').forEach((b) => b.addEventListener('click', () => {
    const c = hits[Number(b.dataset.ecPick)];
    if (c) applyExistingCustomerToNewOrder(c);
  }));
}

async function openOrderForm() {
  const f = $('#ord-form');
  const editId = sessionStorage.getItem('rfm-edit-order');
  const wantExpandEdit = sessionStorage.getItem('rfm-edit-order-expand') === '1';
  const prefillRaw = sessionStorage.getItem('rfm-new-order-cust');
  sessionStorage.removeItem('rfm-edit-order');
  sessionStorage.removeItem('rfm-edit-order-expand');
  sessionStorage.removeItem('rfm-new-order-cust');
  const editFold = $('#ord-edit-fold');
  const summaryBox = $('#ord-summary-view');
  f.reset(); $('#ord-items').innerHTML = ''; $('#ord-inst-rows').innerHTML = ''; $('#ord-inst-history').hidden = true; $('#ord-inst-history').innerHTML = '';
  $('#ord-done').hidden = true; $('#ord-done').innerHTML = ''; msg('#ord-msg', '');
  if (summaryBox) { summaryBox.hidden = true; summaryBox.innerHTML = ''; }
  clearLinkedCustomerBanner();
  if ($('#ord-existing-cust-box')) $('#ord-existing-cust-box').hidden = !!editId;
  ordPaidBefore = 0; ordPriorInstCount = 0; ordPayMode = 'advance'; ordCurrentNumber = ''; f.id.value = '';
  if ($('#ord-inst-full-chk')) $('#ord-inst-full-chk').checked = false;
  f.date.value = todayISO(); f.date.max = todayISO(); f.date.disabled = false;
  if (f.delivery) { f.delivery.value = ''; f.delivery.disabled = false; }
  $('#ord-save').hidden = false;
  if ($('#ord-cancel')) $('#ord-cancel').hidden = false;
  $('#ord-inst-save-now').hidden = true;
  if ($('#ord-new-reset')) $('#ord-new-reset').hidden = !editId;
  if ($('#ord-lookup')) $('#ord-lookup').hidden = true;
  if ($('#ord-id-search')) $('#ord-id-search').value = '';
  if ($('#ord-id-results')) { $('#ord-id-results').hidden = true; $('#ord-id-results').innerHTML = ''; }
  if ($('#ord-cust-sugg')) { $('#ord-cust-sugg').hidden = true; $('#ord-cust-sugg').innerHTML = ''; }
  if ($('#ord-uid-banner')) $('#ord-uid-banner').hidden = true;
  if ($('#ord-uid-text')) $('#ord-uid-text').innerHTML = '';
  if ($('#ord-uid-copy')) $('#ord-uid-copy').hidden = true;
  if ($('#ord-quick-links')) { $('#ord-quick-links').hidden = true; $('#ord-quick-links').innerHTML = ''; }
  if ($('#ob-cust-extra')) $('#ob-cust-extra').open = false;
  if ($('#ob-more-details')) $('#ob-more-details').open = false;
  document.querySelectorAll('#ord-item-chips button').forEach((b) => { b.disabled = false; });
  ordOffer = null; ordOfferOld = null; ordBilled = false; $('#ord-off-msg').innerHTML = ''; $('#ord-off-old').hidden = true; $('#ord-off-old').innerHTML = '';
  $('#ord-off-new').hidden = false; $('#ord-offers').hidden = false; $('#ord-rw-row').hidden = true;
  $('#ord-status-row').hidden = false;
  if ($('#ord-paid-before')) { $('#ord-paid-before').hidden = true; $('#ord-paid-before').textContent = ''; }
  $('#ord-add').disabled = false;
  $('#ord-title').innerHTML = '➕ नया ऑर्डर <small class="en">New order / bill</small>';
  setOrdStage('received');
  const cancelTopBtn = $('#ord-cancel-top');
  if (!editId) {
    if (cancelTopBtn) cancelTopBtn.innerHTML = '✖ रद्द करें';
    if (editFold) { editFold.classList.add('is-new-mode'); editFold.open = true; }
    ordItemRow();
    ordInstRow({ date: todayISO(), mode: 'cash' });
    if (prefillRaw) {
      try {
        const preCust = JSON.parse(prefillRaw);
        if (preCust && (preCust.name || preCust.phone)) {
          applyExistingCustomerToNewOrder(preCust, { focusItems: true });
        }
      } catch { /* ignore */ }
    }
    ordCalc();
    return;
  }

  if (cancelTopBtn) cancelTopBtn.innerHTML = '← वापस';
  if (editFold) { editFold.classList.remove('is-new-mode'); editFold.open = wantExpandEdit; }
  const [detRes, extraRes, subRes, billRes] = await Promise.all([
    supabase.rpc('staff_order_detail', { p_order: editId }),
    supabase.from('orders').select('city,state,pincode,notes,internal_notes,status,delivery_charge,subtotal,discount,coupon_code,coupon_discount,referral_code,referral_discount,reward_used,payment_method,payment_status').eq('id', editId).maybeSingle(),
    supabase.from('customer_payment_submissions').select('id,amount,mode,status,transaction_reference,submitted_at,verified_at').eq('order_id', editId).order('submitted_at', { ascending: true }),
    supabase.from('bill_requests').select('invoice_number').eq('order_id', editId).eq('request_status', 'approved').order('approved_at', { ascending: false }).limit(1).maybeSingle(),
  ]);
  const { data: o, error } = detRes;
  if (error || !o) { msg('#ord-msg', error ? friendly(error) : 'ऑर्डर नहीं मिला'); ordItemRow(); return; }
  const extra = extraRes.data || {};
  const subs = subRes.data || [];
  const invoiceNo = billRes.data?.invoice_number || '';

  f.id.value = o.id; f.name.value = o.name || ''; f.phone.value = validPhone10(o.phone); f.email.value = o.email || ''; f.address.value = o.address || '';
  if (f.city) f.city.value = extra.city || '';
  if (f.pincode) f.pincode.value = extra.pincode || '';
  if (f.note) f.note.value = extra.notes || '';
  if (f.deadline) f.deadline.value = extractOrderDeadline(extra);
  if (f.internal_notes) f.internal_notes.value = stripCustomerIdTag(stripDeadlineTag(extra.internal_notes));
  ordLinkedCustId = extractCustomerId({ ...o, internal_notes: extra.internal_notes });
  const lockBilled = !!o.billed && !isOwner();
  if (f.delivery) { f.delivery.value = Number(extra.delivery_charge) || ''; f.delivery.disabled = lockBilled; }
  f.date.value = String(o.created_at).slice(0, 10); f.date.disabled = false; f.date.removeAttribute('max');
  ordOrigDate = f.date.value;
  ordOrigStatus = extra.status || '';
  setOrdStage(extra.status || 'received');

  // Auto-open optional drawers on edit only when they actually have data
  const hasCustExtra = !!(o.email || (o.address && !/^shop counter$/i.test(o.address.trim())) || (extra.city && !/^jaunpur$/i.test(extra.city.trim())) || (extra.pincode && extra.pincode !== '222125'));
  if ($('#ob-cust-extra')) $('#ob-cust-extra').open = hasCustExtra;
  const hasMoreDetails = !!(extra.notes || stripCustomerIdTag(stripDeadlineTag(extra.internal_notes)) || offerLines(o.offers).length);
  if ($('#ob-more-details')) $('#ob-more-details').open = hasMoreDetails;

  ordPaidBefore = Number(o.paid) || 0;
  ordPriorInstCount = subs.filter((p) => p.status === 'verified').length;
  ordCurrentNumber = o.order_number || '';
  const bal = Math.max(0, Number(o.total || 0) - ordPaidBefore);
  ordPayMode = bal > 0.009 ? 'installment' : 'none';

  $('#ord-title').innerHTML = `📋 ऑर्डर #${esc(o.order_number)} <small class="en">${new Date(o.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}</small>`;
  if ($('#ord-uid-banner')) $('#ord-uid-banner').hidden = true;

  const upi = await upiId();
  if ($('#ord-quick-links')) { $('#ord-quick-links').hidden = true; $('#ord-quick-links').innerHTML = ''; }
  renderOrderSummaryView(o, extra, subs, upi, invoiceNo);

  renderOrdInstHistory(o.id, subs);
  if ($('#ord-paid-before')) {
    $('#ord-paid-before').hidden = false;
    $('#ord-paid-before').innerHTML = o.billed && isOwner()
      ? '👑 एडमिन पूर्ण अधिकार — बिल बन चुका है, फिर भी आप ऑर्डर तारीख़, सामान, दाम, किस्तें और सभी विवरण बदल सकते हैं। <span class="en">Admin full authority: edit order date, items, prices, installments &amp; all details.</span>'
      : o.billed
        ? '🧾 बिल बन चुका है — सामान नहीं बदलेगा, लेकिन ऑर्डर तारीख़, किस्तें, ग्राहक विवरण, स्थिति और नोट अपडेट कर सकते हैं। <span class="en">Bill made: items locked, but you can edit order date, installments &amp; details.</span>'
        : `पहले मिला / Paid so far: <b>${rupee(ordPaidBefore)}</b> · बाक़ी / Remaining: <b>${rupee(bal)}</b>`;
  }

  (o.items || []).forEach((it) => ordItemRow(it)); if (!(o.items || []).length) ordItemRow();
  if (lockBilled) {
    document.querySelectorAll('#ord-items input, #ord-items button, #ord-add, #ord-item-chips button').forEach((x) => { x.disabled = true; });
  }
  ordBilled = !!o.billed; ordOfferOldRender(o);
  ordCalc(); ordOfferRefresh();
  if (wantExpandEdit && editFold) {
    setTimeout(() => editFold.scrollIntoView({ behavior: 'smooth', block: 'start' }), 70);
  }
}
function editOrder(id, opts = {}) {
  sessionStorage.setItem('rfm-edit-order', id);
  if (opts && opts.expandEdit) sessionStorage.setItem('rfm-edit-order-expand', '1');
  else sessionStorage.removeItem('rfm-edit-order-expand');
  showTab('order');
}

// Live Unique Order ID & Customer ID lookup right inside #tab-order
async function searchOrderById() {
  const inp = $('#ord-id-search'); const resBox = $('#ord-id-results');
  const qRaw = (inp?.value || '').trim();
  if (qRaw.length < 2) { resBox.hidden = true; resBox.innerHTML = ''; return; }
  const clean = qRaw.replace(/[%,()]/g, '');
  const seq = ++ordLookupSeq;
  const { data, error } = await supabase
    .from('orders')
    .select('id,order_number,customer_name,phone,email,address_line,city,pincode,internal_notes,total,status,created_at,customer_payment_submissions(amount,status)')
    .or(`order_number.ilike.%${clean}%,customer_name.ilike.%${clean}%,phone.ilike.%${clean}%,internal_notes.ilike.%${clean}%`)
    .order('created_at', { ascending: false })
    .limit(12);
  if (seq !== ordLookupSeq) return;
  if (error) { resBox.hidden = false; resBox.innerHTML = `<div class="empty">${esc(friendly(error))}</div>`; return; }
  const rows = data || [];
  resBox.hidden = false;
  if (!rows.length) {
    resBox.innerHTML = `<div class="empty">“${esc(qRaw)}” से कोई ऑर्डर या ग्राहक ID नहीं मिला। <small>No matching order or Customer ID.</small></div>`;
    return;
  }
  const byId = new Map(rows.map((r) => [r.id, r]));
  resBox.innerHTML = rows.map((o) => {
    const paid = (o.customer_payment_submissions || []).filter((p) => p.status === 'verified').reduce((s, p) => s + Number(p.amount || 0), 0);
    const bal = Math.max(0, Number(o.total || 0) - paid);
    const ph = validPhone10(o.phone);
    const cid = extractCustomerId(o);
    return `<div class="ord-id-hit-wrap">
      <button type="button" class="ord-id-hit" data-pick-ord="${o.id}">
        <span><b>🆔 #${esc(o.order_number)} · ${esc(o.customer_name)}</b><small>👤 ${esc(cid)}${ph ? ` · 📱 ${esc(ph)}` : ''} · ${hiDate(String(o.created_at).slice(0, 10))} · ${(STEP[o.status] || STEP.received)[2]}</small></span>
        <span class="ord-id-amt"><b>${rupee(o.total)}</b><small>${bal > 0.009 ? `बाक़ी ${rupee(bal)}` : '✅ पूरा'}</small></span>
      </button>
      <button type="button" class="btn btn-main small ord-id-fresh-btn" data-fresh-hit="${o.id}">🆕 नया ऑर्डर<small>Fresh bill</small></button>
    </div>`;
  }).join('');
  resBox.querySelectorAll('[data-pick-ord]').forEach((b) => b.addEventListener('click', () => {
    resBox.hidden = true;
    editOrder(b.dataset.pickOrd);
  }));
  resBox.querySelectorAll('[data-fresh-hit]').forEach((b) => b.addEventListener('click', () => {
    const o = byId.get(b.dataset.freshHit);
    if (!o) return;
    resBox.hidden = true;
    if ($('#ord-lookup')) $('#ord-lookup').hidden = true;
    startFreshOrderForCustomer({
      customer_id: extractCustomerId(o),
      name: o.customer_name,
      phone: validPhone10(o.phone),
      email: o.email || '',
      address: o.address_line || '',
      city: o.city || '',
      pincode: o.pincode || '',
    });
  }));
}

// Smart 1-tap customer auto-fill while typing name or phone on a new order
async function suggestOrderCustomer(val) {
  const box = $('#ord-cust-sugg'); const f = $('#ord-form');
  if (!box || !f || f.id.value) return;
  const q = String(val || '').trim().replace(/[%,()]/g, '');
  const isDigits = /^\d+$/.test(q);
  if (q.length < (isDigits ? 4 : 2)) { box.hidden = true; box.innerHTML = ''; return; }
  const seq = ++ordCustSeq;
  const { data } = await supabase
    .from('orders')
    .select('customer_name,phone,email,address_line,city,pincode,internal_notes')
    .or(`customer_name.ilike.%${q}%,phone.ilike.%${q}%`)
    .order('created_at', { ascending: false })
    .limit(12);
  if (seq !== ordCustSeq) return;
  const seen = new Set();
  const picks = [];
  for (const r of (data || [])) {
    const ph = validPhone10(r.phone);
    const cid = extractCustomerId(r);
    const key = ph || cid || (r.customer_name || '').toLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    picks.push({ ...r, ph, cid });
    if (picks.length >= 4) break;
  }
  if (!picks.length) { box.hidden = true; box.innerHTML = ''; return; }
  box.hidden = false;
  box.innerHTML = picks.map((c, idx) => `<button type="button" data-csugg="${idx}">
    <b>🙋 ${esc(c.customer_name || '')} · 🆔 ${esc(c.cid)}</b>
    <small>${c.ph ? `📱 ${esc(c.ph)}` : ''}${c.city ? `${c.ph ? ' · ' : ''}${esc(c.city)}` : ''}</small>
  </button>`).join('');
  box.querySelectorAll('[data-csugg]').forEach((b) => b.addEventListener('click', () => {
    const c = picks[Number(b.dataset.csugg)];
    if (!c) return;
    applyExistingCustomerToNewOrder({
      customer_id: c.cid,
      name: c.customer_name || '',
      phone: c.ph || '',
      email: c.email || '',
      address: c.address_line || '',
      city: c.city || '',
      pincode: c.pincode || '',
    });
  }));
}

$('#ord-ec-search')?.addEventListener('input', () => {
  clearTimeout(ordEcTimer);
  ordEcTimer = setTimeout(searchExistingCustomerForNewOrder, 220);
});
$('#ord-lookup-toggle')?.addEventListener('click', () => {
  const box = $('#ord-lookup');
  if (!box) return;
  box.hidden = !box.hidden;
  if (!box.hidden) setTimeout(() => $('#ord-id-search')?.focus(), 50);
});
$('#ord-lookup-close')?.addEventListener('click', () => {
  if ($('#ord-lookup')) $('#ord-lookup').hidden = true;
  if ($('#ord-id-search')) $('#ord-id-search').value = '';
  if ($('#ord-id-results')) { $('#ord-id-results').hidden = true; $('#ord-id-results').innerHTML = ''; }
});
$('#ord-id-search')?.addEventListener('input', () => { clearTimeout(ordLookupTimer); ordLookupTimer = setTimeout(searchOrderById, 240); });
$('#ord-new-reset')?.addEventListener('click', () => openOrderForm());
$('#ord-uid-copy')?.addEventListener('click', async () => {
  if (!ordCurrentNumber) return;
  try { await navigator.clipboard.writeText(ordCurrentNumber); toast(`कॉपी हुआ: #${ordCurrentNumber} ✓`); }
  catch { prompt('Order ID', ordCurrentNumber); }
});

// 1-tap furniture quick-chips: fills empty item row or adds a new one, then jumps right to Price ₹
$('#ord-item-chips')?.querySelectorAll('[data-preset]').forEach((b) => b.addEventListener('click', () => {
  if (ordBilled && !isOwner()) return;
  const rows = [...document.querySelectorAll('#ord-items .ord-item')];
  let target = rows.find((r) => !r.querySelector('[data-f="name"]').value.trim() && !r.querySelector('[data-f="rate"]').value.trim());
  if (target) target.querySelector('[data-f="name"]').value = b.dataset.preset;
  else target = ordItemRow({ name: b.dataset.preset });
  ordCalc(); ordOfferRefresh();
  target.querySelector('[data-f="rate"]')?.focus();
}));

$('#ord-add').addEventListener('click', () => { const r = ordItemRow(); r.querySelector('.nm').focus(); });
$('#ord-form').delivery?.addEventListener('input', ordCalc);
$('#ord-stage').querySelectorAll('[data-st]').forEach((b) => b.addEventListener('click', () => { setOrdStage(b.dataset.st); }));
$('#ord-form-dl-presets')?.querySelectorAll('[data-fdl]').forEach((b) => b.addEventListener('click', () => {
  const inp = $('#ord-deadline-input');
  if (!inp) return;
  inp.value = b.dataset.fdl === 'clear' ? '' : addDaysISO(Number(b.dataset.fdl));
}));

// Smooth Enter/Next keyboard navigation & customer auto-suggest
$('#ord-form').name.addEventListener('input', (ev) => {
  ordPeek();
  clearTimeout(ordCustTimer);
  ordCustTimer = setTimeout(() => suggestOrderCustomer(ev.target.value), 260);
});
$('#ord-form').phone.addEventListener('input', (ev) => {
  ordPeek();
  clearTimeout(ordCustTimer);
  ordCustTimer = setTimeout(() => suggestOrderCustomer(ev.target.value), 260);
});
$('#ord-form').name.addEventListener('keydown', (ev) => {
  if (ev.key === 'Enter') { ev.preventDefault(); $('#ord-form').phone.focus(); }
});
$('#ord-form').phone.addEventListener('keydown', (ev) => {
  if (ev.key === 'Enter') {
    ev.preventDefault();
    if ($('#ord-cust-sugg')) $('#ord-cust-sugg').hidden = true;
    const nm = $('#ord-items .nm');
    if (nm && !nm.value.trim()) nm.focus();
    else $('#ord-items [data-f="rate"]')?.focus();
  }
});
['coupon', 'referral', 'phone'].forEach((n) => $('#ord-form')[n].addEventListener('input', ordOfferRefresh));
$('#ord-form').usereward.addEventListener('change', ordOfferRefresh);

function cancelOrderForm() {
  const f = $('#ord-form');
  const alreadySaved = !$('#ord-done')?.hidden;
  const viewingSummaryOnly = !!(f?.id?.value && !$('#ord-edit-fold')?.open);
  const hasDraft = !alreadySaved && !viewingSummaryOnly && (
    f?.name?.value.trim()
    || f?.phone?.value.trim()
    || f?.note?.value.trim()
    || ordItems().some((i) => i.name || i.rate > 0)
    || ordNewInstallments().length > 0
  );
  if (hasDraft && !confirm('क्या ऑर्डर भरना रद्द करें? भरा हुआ विवरण सेव नहीं होगा।\nCancel filling this order? Unsaved details will be discarded.')) return;
  f?.reset();
  if ($('#ord-items')) $('#ord-items').innerHTML = '';
  if ($('#ord-inst-rows')) $('#ord-inst-rows').innerHTML = '';
  msg('#ord-msg', '');
  ordSeg = 'ord';
  const prev = navStack.pop();
  const dest = prev && prev !== 'order' ? prev : 'orders';
  if (!viewingSummaryOnly && !alreadySaved) toast('✖ ऑर्डर भरना रद्द किया गया · Cancelled');
  showTab(dest, { fromBack: true });
}
$('#ord-cancel-top')?.addEventListener('click', cancelOrderForm);
$('#ord-cancel')?.addEventListener('click', cancelOrderForm);

$('#ord-inst-adv')?.addEventListener('click', () => {
  ordPayMode = 'advance';
  const rows = document.querySelectorAll('#ord-inst-rows .ord-inst-row');
  if (!rows.length) {
    const r = ordInstRow({ date: todayISO(), mode: 'cash' });
    r.querySelector('[data-if="amount"]')?.focus();
  } else {
    ordRenumberInst();
    ordCalc();
    const firstAmt = rows[0].querySelector('[data-if="amount"]');
    if (firstAmt) { firstAmt.focus(); firstAmt.select?.(); }
  }
});
$('#ord-inst-add')?.addEventListener('click', () => {
  ordPayMode = 'installment';
  const r = ordInstRow({ date: todayISO(), mode: 'cash' });
  r.querySelector('[data-if="amount"]')?.focus();
});
$('#ord-inst-full-chk')?.addEventListener('change', (ev) => {
  const chk = ev.target;
  if (chk.checked) {
    const tot = ordTotal();
    if (!(tot > 0)) {
      chk.checked = false;
      toast('पहले सामान का दाम लिखें / Enter item price first');
      $('#ord-items [data-f="rate"]')?.focus();
      syncOrdPayUI();
      return;
    }
    const left = Math.max(0, tot - ordPaidBefore);
    if (!(left > 0)) {
      chk.checked = false;
      toast('कोई रक़म बाक़ी नहीं है ✓');
      syncOrdPayUI();
      return;
    }
    ordPayMode = 'full';
    $('#ord-inst-rows').innerHTML = '';
    ordInstRow({ date: todayISO(), amount: left, mode: 'cash' });
    toast(`✅ पूरा भुगतान ${rupee(left)} चुना गया`);
  } else {
    ordPayMode = 'advance';
    $('#ord-inst-rows').innerHTML = '';
    const r = ordInstRow({ date: todayISO(), mode: 'cash' });
    r.querySelector('[data-if="amount"]')?.focus();
    toast('💵 एडवांस / किस्त मोड — जितनी रक़म मिली, लिखें');
  }
});
$('#ord-inst-none')?.addEventListener('click', () => {
  ordPayMode = 'none';
  $('#ord-inst-rows').innerHTML = '';
  ordRenumberInst();
  ordCalc();
  toast('⏳ अभी कोई पैसा नहीं — बाक़ी में दर्ज होगा');
});
$('#ord-inst-save-now')?.addEventListener('click', async () => {
  const orderId = $('#ord-form').id.value;
  if (!orderId) return;
  const insts = ordNewInstallments();
  if (!insts.length) { toast('पहले किस्त की रक़म लिखें / Enter installment amount'); return; }
  const left = Math.max(0, ordTotal() - ordPaidBefore);
  const sum = insts.reduce((s, x) => s + x.amount, 0);
  if (sum > left + 0.01) { toast(`किस्तें बाक़ी (${rupee(left)}) से ज़्यादा हैं`); return; }
  if (!confirm(`${insts.length} किस्त (कुल ${rupee(sum)}) सेव और वेरिफ़ाई करें?\nSave ${insts.length} installment(s) totaling ${rupee(sum)}?`)) return;
  const btn = $('#ord-inst-save-now'); btn.disabled = true;
  const ordered = [...insts].sort((a, b) => a.date.localeCompare(b.date));
  for (const inst of ordered) {
    const { data, error } = await recordOrderInstallment(orderId, inst);
    if (error || !data?.ok) {
      btn.disabled = false;
      msg('#ord-msg', error ? friendly(error) : (data?.message || 'किस्त सेव नहीं हुई'));
      return;
    }
  }
  btn.disabled = false;
  toast(`✅ ${ordered.length} किस्त (${rupee(sum)}) सेव हो गई`);
  editOrder(orderId);
});

async function createOrderWithOptionalPhone({ cust, items, date, status, note, offers }) {
  const cleanCust = { ...cust, phone: validPhone10(cust.phone) };
  let res = await supabase.rpc('staff_new_order', {
    p_customer: cleanCust,
    p_items: items,
    p_payment: null,
    p_date: date || todayISO(),
    p_status: status === 'cancelled' || !status ? 'received' : status,
    p_note: note || null,
    p_offers: offers || null,
  });
  if (!res.error && res.data?.ok) return res;

  const isPhoneReject = !cleanCust.phone && /मोबाइल|mobile/i.test(String(res.data?.message || res.error?.message || ''));
  if (!isPhoneReject) return res;

  // Fallback 1: direct insert with blank phone (no placeholder needed when RLS permits)
  try {
    const dStr = (date || todayISO()).slice(0, 10);
    const yymmdd = dStr.replace(/-/g, '').slice(2);
    const rand5 = Math.random().toString(36).slice(2, 7).toUpperCase().padEnd(5, 'X');
    const orderNo = `RFM-${yymmdd}-${rand5}`;
    const subtotal = items.reduce((t, i) => t + Math.round(Number(i.qty) * Number(i.rate) * 100) / 100, 0);
    const safeStatus = ['received', 'confirmed', 'design_approved', 'manufacturing', 'finishing', 'ready_for_delivery', 'out_for_delivery', 'delivered'].includes(status) ? status : 'received';
    const createdAt = dStr === todayISO() ? new Date().toISOString() : `${dStr}T12:00:00+05:30`;
    const ins = await supabase.from('orders').insert({
      order_number: orderNo,
      user_id: null,
      customer_name: cleanCust.name,
      phone: '',
      email: cleanCust.email || null,
      address_line: cleanCust.address || 'दुकान से ख़रीद · Shop counter sale',
      city: cleanCust.city || 'Jaunpur',
      state: 'Uttar Pradesh',
      pincode: cleanCust.pincode || '222125',
      notes: note || null,
      subtotal,
      delivery_charge: 0,
      discount: 0,
      total: subtotal,
      payment_method: 'store',
      payment_status: 'pending',
      status: safeStatus,
      internal_notes: `Made in Rudra Management by ${myRole || 'team'}`,
      created_at: createdAt,
    }).select('id,order_number').single();
    if (!ins.error && ins.data?.id) {
      const oid = ins.data.id;
      const itemRows = items.map((x) => ({
        order_id: oid,
        product_id: null,
        product_name: String(x.name || '').slice(0, 160),
        unit_price: Number(x.rate),
        quantity: Math.round(Number(x.qty)),
        line_total: Math.round(Number(x.qty) * Number(x.rate) * 100) / 100,
        selected_size: x.size ? String(x.size).slice(0, 120) : null,
      }));
      const itemIns = await supabase.from('order_items').insert(itemRows);
      if (!itemIns.error) {
        if (offers) await supabase.rpc('staff_apply_offers', { p_order: oid, p_offers: offers });
        return { data: { ok: true, order_id: oid, order_number: ins.data.order_number, total: subtotal, paid: 0, balance: subtotal }, error: null };
      }
    }
  } catch { /* fall through to RPC sentinel fallback */ }

  // Fallback 2: create via RPC with sentinel phone then clear phone on orders row
  res = await supabase.rpc('staff_new_order', {
    p_customer: { ...cleanCust, phone: NO_PHONE_SENTINEL },
    p_items: items,
    p_payment: null,
    p_date: date || todayISO(),
    p_status: status === 'cancelled' ? 'confirmed' : status,
    p_note: note || null,
    p_offers: offers || null,
  });
  if (!res.error && res.data?.ok && res.data?.order_id) {
    await supabase.from('orders').update({ phone: '' }).eq('id', res.data.order_id);
  }
  return res;
}

async function updateOrderWithOptionalPhone({ orderId, cust, items }) {
  const cleanCust = { ...cust, phone: validPhone10(cust.phone) };
  let res = await supabase.rpc('staff_update_order', { p_order: orderId, p_customer: cleanCust, p_items: items });
  if (!res.error && res.data?.ok) return res;
  const isPhoneReject = !cleanCust.phone && /मोबाइल|mobile/i.test(String(res.data?.message || res.error?.message || ''));
  if (!isPhoneReject) return res;

  res = await supabase.rpc('staff_update_order', { p_order: orderId, p_customer: { ...cleanCust, phone: NO_PHONE_SENTINEL }, p_items: items });
  if (!res.error && res.data?.ok) {
    await supabase.from('orders').update({ phone: '' }).eq('id', orderId);
  }
  return res;
}

$('#ord-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.target; const items = ordItems().filter((i) => i.name || i.rate);
  const cust = {
    name: f.name.value.trim(),
    phone: f.phone.value.trim(),
    email: f.email.value.trim(),
    address: f.address.value.trim(),
    city: f.city?.value.trim() || '',
    pincode: f.pincode?.value.trim() || '',
  };
  if (!cust.name) { msg('#ord-msg', 'ग्राहक का नाम लिखें। / Enter the name.'); openFocus(f.name); return; }
  const cleanPhone = cust.phone.replace(/\D/g, '').slice(-10);
  if (cleanPhone && !/^[6-9]\d{9}$/.test(cleanPhone)) {
    msg('#ord-msg', 'मोबाइल लिखें तो सही 10 अंकों का लिखें (या खाली छोड़ दें)। / Enter a valid 10-digit mobile or leave blank.');
    openFocus(f.phone);
    return;
  }
  cust.phone = cleanPhone;
  if (cust.pincode && !/^[1-9]\d{5}$/.test(cust.pincode)) { msg('#ord-msg', 'पिन कोड 6 अंकों का लिखें। / PIN must be 6 digits.'); openFocus(f.pincode); return; }
  if (!items.length || items.some((i) => !i.name || !(i.qty > 0))) {
    msg('#ord-msg', 'हर सामान का नाम और नग लिखें। / Fill every item.');
    const badNm = [...document.querySelectorAll('#ord-items .nm')].find((x) => !x.value.trim()) || $('#ord-items .nm');
    openFocus(badNm);
    return;
  }
  if (items.some((i) => !(i.rate > 0))) {
    msg('#ord-msg', 'हर सामान का दाम लिखें। / Enter the price of every item.');
    const badRate = [...document.querySelectorAll('#ord-items [data-f="rate"]')].find((x) => !(Number(x.value) > 0)) || $('#ord-items [data-f="rate"]');
    openFocus(badRate);
    return;
  }
  if (offTimer) { clearTimeout(offTimer); await ordOfferFetch(); }
  const offers = ordOffersToSend(); const disc = ordDiscount(); const deliv = ordDelivery();
  const typed = (f.coupon.value.trim() && !offers?.coupon) || (f.referral.value.trim() && !offers?.referral);
  if (typed && !ordOfferOld && !confirm('⚠️ लिखा हुआ कूपन/रेफ़रल कोड नहीं चला — बिना उस छूट के सेव करें?\nThe code you typed did not work. Save without it?')) return;
  const sub = items.reduce((t, i) => t + i.qty * i.rate, 0);
  const total = Math.max(0, sub + deliv - disc);
  const insts = ordNewInstallments().sort((a, b) => a.date.localeCompare(b.date));
  const paid = insts.reduce((t, x) => t + x.amount, 0);
  if (paid > total - ordPaidBefore + 0.01) {
    msg('#ord-msg', `किस्तों का कुल बाक़ी से ज़्यादा है — बाक़ी ${rupee(total - ordPaidBefore)} / More than the balance`);
    openFocus($('#ord-inst-rows [data-if="amount"]'));
    return;
  }
  const paySummaryLabel = (ordPaidBefore + paid) >= total - 0.01 && total > 0
    ? `✅ पूरा भुगतान (${rupee(paid)})`
    : (paid > 0 ? `💵 एडवांस / किस्त ${insts.length} (${rupee(paid)})` : '⏳ ₹0 (अभी नहीं)');
  if (!confirm(`${deliv > 0 ? `डिलीवरी +${rupee(deliv)} · ` : ''}${disc > 0 ? `छूट −${rupee(disc)}\n` : ''}कुल ${rupee(total)} · ${paySummaryLabel} · बाक़ी ${rupee(Math.max(0, total - ordPaidBefore - paid))}\nसेव करें? / Save?`)) return;

  if (ordSubmitting) return;
  ordSubmitting = true;
  const btn = $('#ord-save'); btn.disabled = true;
  let res, orderId = f.id.value;
  try {
  if (!orderId) {
    res = await createOrderWithOptionalPhone({
      cust,
      items,
      date: f.date.value || todayISO(),
      status: f.status.value === 'cancelled' || !f.status.value ? 'received' : f.status.value,
      note: f.note?.value.trim() || null,
      offers,
    });
    if (!res.error && res.data?.ok) {
      orderId = res.data.order_id;
      const extraPatch = {};
      const finalCustId = ordLinkedCustId || makeCustomerId(cust.phone, cust.name, cust.email);
      const mergedInternalNotes = upsertCustomerIdTag(upsertDeadlineTag(f.internal_notes?.value || '', f.deadline?.value || ''), finalCustId);
      if (mergedInternalNotes) extraPatch.internal_notes = mergedInternalNotes;
      if (deliv > 0) { extraPatch.delivery_charge = deliv; extraPatch.total = total; }
      if (Object.keys(extraPatch).length) await supabase.from('orders').update(extraPatch).eq('id', orderId);
    }
  } else {
    const newDateIso = (f.date.value || '').trim().slice(0, 10);
    const itemsDisabled = !!document.querySelector('#ord-items input:disabled');
    const finalCustId = ordLinkedCustId || makeCustomerId(cust.phone, cust.name, cust.email);
    const adminDirectUpdateOrder = async () => {
      const cleanPhoneDirect = validPhone10(cust.phone);
      const ordPatch = {
        customer_name: cust.name,
        phone: cleanPhoneDirect,
        email: cust.email || null,
        address_line: cust.address || 'दुकान से ख़रीद · Shop counter sale',
        city: cust.city || 'Jaunpur',
        pincode: cust.pincode || '222125',
        notes: f.note?.value.trim() || null,
        internal_notes: upsertCustomerIdTag(upsertDeadlineTag(f.internal_notes?.value || '', f.deadline?.value || ''), finalCustId),
        subtotal: sub,
        delivery_charge: deliv,
        discount: disc,
        total,
      };
      if (newDateIso && /^\d{4}-\d{2}-\d{2}$/.test(newDateIso) && newDateIso !== ordOrigDate) {
        ordPatch.created_at = `${newDateIso}T12:00:00+05:30`;
      }
      if (ordOrigStatus !== 'cancelled' && f.status.value && f.status.value !== 'cancelled' && f.status.value !== ordOrigStatus) {
        ordPatch.status = f.status.value;
      }
      const { error: uErr } = await supabase.from('orders').update(ordPatch).eq('id', orderId);
      if (uErr) return { data: null, error: uErr };
      if (!itemsDisabled && items.length) {
        const { error: dErr } = await supabase.from('order_items').delete().eq('order_id', orderId);
        if (dErr) return { data: null, error: dErr };
        const rowsToIns = items.map((x) => ({
          order_id: orderId,
          product_id: null,
          product_name: String(x.name || '').slice(0, 160),
          unit_price: Number(x.rate),
          quantity: Math.round(Number(x.qty)),
          line_total: Math.round(Number(x.qty) * Number(x.rate) * 100) / 100,
          selected_size: x.size ? String(x.size).slice(0, 120) : null,
        }));
        const { error: iErr } = await supabase.from('order_items').insert(rowsToIns);
        if (iErr) return { data: null, error: iErr };
      }
      await syncOrderPaymentStatus(orderId);
      return { data: { ok: true, order_id: orderId }, error: null };
    };

    if (isOwner() && ordBilled) {
      res = await adminDirectUpdateOrder();
    } else {
      res = await updateOrderWithOptionalPhone({ orderId, cust, items: itemsDisabled ? null : items });
      if ((res.error || !res.data?.ok) && isOwner()) {
        res = await adminDirectUpdateOrder();
      } else {
        if (!res.error && res.data?.ok && offers) res = await supabase.rpc('staff_apply_offers', { p_order: orderId, p_offers: offers });
        if (!res.error && res.data?.ok) {
          const extraPatch = {
            city: cust.city || 'Jaunpur',
            pincode: cust.pincode || '222125',
            notes: f.note?.value.trim() || null,
            internal_notes: upsertCustomerIdTag(upsertDeadlineTag(f.internal_notes?.value || '', f.deadline?.value || ''), finalCustId),
          };
          if (newDateIso && /^\d{4}-\d{2}-\d{2}$/.test(newDateIso) && newDateIso !== ordOrigDate) {
            extraPatch.created_at = `${newDateIso}T12:00:00+05:30`;
          }
          // Only update status when order wasn't cancelled and user actually chose a different valid non-cancelled stage
          if (ordOrigStatus !== 'cancelled' && f.status.value && f.status.value !== 'cancelled' && f.status.value !== ordOrigStatus) {
            extraPatch.status = f.status.value;
          }
          if (!ordBilled || isOwner()) { extraPatch.delivery_charge = deliv; extraPatch.total = total; }
          await supabase.from('orders').update(extraPatch).eq('id', orderId);
          await syncOrderPaymentStatus(orderId);
        }
      }
    }
  }

  if (!res.error && res.data?.ok && insts.length) {
    for (const inst of insts) {
      const pr = await recordOrderInstallment(orderId, inst);
      if (pr.error || !pr.data?.ok) {
        msg('#ord-msg', pr.error ? friendly(pr.error) : (pr.data?.message || 'किस्त सेव नहीं हुई'));
        return;
      }
    }
  }
  } finally {
    ordSubmitting = false;
    btn.disabled = false;
  }

  if (!res.error && res.data?.ok) {
    btn.hidden = true;
    if ($('#ord-cancel')) $('#ord-cancel').hidden = true;
    refreshOrderSerialMap();
    broadcastMgmtLive('orders', { order_id: orderId });
  }
  if (res.error || !res.data?.ok) { msg('#ord-msg', res.error ? friendly(res.error) : res.data.message); return; }
  ordFoldAll(false);
  const savedFold = $('#ord-edit-fold');
  if (savedFold) { savedFold.classList.remove('is-new-mode'); savedFold.open = false; }
  if ($('#ord-cancel-top')) $('#ord-cancel-top').innerHTML = '← वापस';
  if ($('#ord-new-reset')) $('#ord-new-reset').hidden = false;
  try {
    const [detRes, extraRes, subRes, billRes, upi] = await Promise.all([
      supabase.rpc('staff_order_detail', { p_order: orderId }),
      supabase.from('orders').select('city,state,pincode,notes,internal_notes,status,delivery_charge,subtotal,discount,coupon_code,coupon_discount,referral_code,referral_discount,reward_used,payment_method,payment_status').eq('id', orderId).maybeSingle(),
      supabase.from('customer_payment_submissions').select('id,amount,mode,status,transaction_reference,submitted_at,verified_at').eq('order_id', orderId).order('submitted_at', { ascending: true }),
      supabase.from('bill_requests').select('invoice_number').eq('order_id', orderId).eq('request_status', 'approved').order('approved_at', { ascending: false }).limit(1).maybeSingle(),
      upiId(),
    ]);
    if (detRes.data) {
      f.id.value = orderId;
      renderOrderSummaryView(detRes.data, extraRes.data || {}, subRes.data || [], upi, billRes.data?.invoice_number || '');
    }
  } catch { /* non-blocking summary refresh */ }
  await renderOrdQuick(orderId, true);
  // Ensure linked project exists & show shortcut button
  supabase.rpc('ensure_project_for_order', { p_order_id: orderId }).then(() => {
    getProjectsMod().refreshProjectOrderMap();
    $('#ord-done')?.insertAdjacentHTML('beforeend', `<div class="row-btns" style="margin-top:8px"><button type="button" class="btn btn-main" data-go-new-prj="${orderId}">🏗️ प्रोजेक्ट वर्कस्पेस खोलें<small>Open Linked Project</small></button></div>`);
    $('#ord-done [data-go-new-prj]')?.addEventListener('click', () => getProjectsMod().openProjectByOrder(orderId));
  });
  supabase.rpc('inv_order_needs', { p_order: orderId }).then(({ data: nd }) => {
    if (!nd?.length) return;
    const short = nd.filter((x) => x.status !== 'ok');
    $('#ord-done').insertAdjacentHTML('beforeend', `<div class="card inv-need ${short.length ? 'warn' : ''}"><h2 class="sub">📦 इस ऑर्डर में लगेगा <small class="en">Material for this order</small></h2>
      ${nd.map((x) => `<p class="inv-sumrow"><span>${esc(x.item)} <small>(${x.abc})</small></span><span>${qn(x.need)} ${esc(x.unit)}</span>${x.status === 'ok' ? '<span class="in">✓</span>' : `<span class="out">मँगाएँ ${qn(x.suggest)}${x.est_cost ? ` ~${rupee(x.est_cost)}` : ''}</span>`}</p>`).join('')}
      ${short.length ? '<p class="hint">🔔 मैनेजर को ख़रीदने की याद भेज दी गई है। <span class="en">Buy reminder sent.</span></p><button type="button" class="btn btn-soft small" data-go-inv>🛒 ख़रीद सूची<small>Buy list</small></button>' : ''}</div>`);
    $('#ord-done [data-go-inv]')?.addEventListener('click', () => { invSeg = 'buy'; showTab('inv'); });
  });
});

// ---------- customer contacts (admin + MD): the promotional database ----------
let cuTimer = null;
async function loadCusts() {
  const { data, error } = await supabase.rpc('customer_database', { p_q: $('#cu-q').value.trim() || null, p_filter: 'all', p_limit: 150, p_offset: 0 });
  if (error) { $('#cu-list').innerHTML = `<div class="empty">${esc(friendly(error))}</div>`; return; }
  const rows = data.rows || []; const st = data.stats || {};
  $('#cu-count').textContent = `कुल ग्राहक ${st.all || 0} · मोबाइल वाले ${st.phone || 0} · ख़रीदार ${st.buyers || 0} — दिख रहे ${rows.length} / Total ${st.all || 0}`;
  $('#cu-list').innerHTML = rows.length ? rows.map((r, i) => {
      const cid = makeCustomerId(r.phone, r.name, r.email);
      return `<div class="item cu-item ${r.allow_promo ? '' : 'off'}"><div class="item-top"><div><div class="item-name"><span class="row-sno">${i + 1}</span>${esc(r.name || r.phone || r.email)} <span class="kh-cid-pill">🆔 ${esc(cid)}</span></div>
      <div class="item-sub">${[r.phone && '📱 ' + esc(r.phone), r.city && '📍 ' + esc(r.city), r.email && '📧 ' + esc(r.email)].filter(Boolean).join(' · ')}</div>
      <div class="item-sub">${r.orders ? `🛒 ${r.orders} ऑर्डर · ${rupee(r.spent)}` : r.enquiries ? `📝 पूछताछ${(r.interests || []).length ? ': ' + esc(r.interests.join(', ')) : ''}` : 'अभी ऑर्डर नहीं'}${(r.tags || []).map((t) => ` · 🏷️ ${esc(t)}`).join('')}${r.allow_promo ? '' : ' · 🚫 संपर्क न करें'}</div>
      ${r.note ? `<div class="item-sub">📝 ${esc(r.note)}</div>` : ''}</div></div>
      <div class="row-btns">
        <button type="button" class="btn btn-main small" data-cuneword="${i}">🆕<small>नया ऑर्डर</small></button>
        <button type="button" class="btn btn-soft small" data-cukhata="${i}">📒<small>खाता / उधार</small></button>
        ${r.phone ? `<a class="btn btn-soft small" href="tel:${r.phone}">📞<small>कॉल</small></a><a class="btn btn-soft small" target="_blank" rel="noopener" href="https://wa.me/91${r.phone}">💬<small>WhatsApp</small></a>` : ''}
        <button type="button" class="btn btn-soft small" data-cuedit="${i}">✏️<small>बदलें</small></button>
        <button type="button" class="btn btn-soft small" data-cupromo="${i}">${r.allow_promo ? '🚫<small>संपर्क न करें</small>' : '✅<small>ऑफ़र भेज सकते</small>'}</button>
      </div></div>`;
    }).join('')
    : '<div class="empty">अभी कोई ग्राहक नहीं। ऊपर से जोड़ें — ऑर्डर और पूछताछ वाले ग्राहक अपने आप जुड़ते हैं।<br><small>No customers yet.</small></div>';
  $('#cu-list').querySelectorAll('[data-cuneword]').forEach((b) => b.addEventListener('click', () => {
    const r = rows[b.dataset.cuneword];
    if (!r) return;
    startFreshOrderForCustomer({
      customer_id: makeCustomerId(r.phone, r.name, r.email),
      name: r.name || r.phone || '',
      phone: validPhone10(r.phone),
      email: r.email || '',
      city: r.city || '',
    });
  }));
  $('#cu-list').querySelectorAll('[data-cukhata]').forEach((b) => b.addEventListener('click', () => {
    const r = rows[b.dataset.cukhata];
    if (!r) return;
    getKhataMod().openKhataForCustomer({
      customer_id: makeCustomerId(r.phone, r.name, r.email),
      name: r.name || r.phone || '',
      phone: validPhone10(r.phone),
      email: r.email || '',
      city: r.city || '',
      note: r.note || '',
    });
  }));
  $('#cu-list').querySelectorAll('[data-cupromo]').forEach((b) => b.addEventListener('click', async () => {
    const r = rows[b.dataset.cupromo];
    const { data: d, error: e } = await supabase.rpc('customer_contact_save', { p_phone: r.phone, p_email: r.email, p_name: r.name, p_city: null, p_address: null, p_tags: null, p_note: null, p_allow: !r.allow_promo });
    if (e || !d?.ok) { toast(e ? friendly(e) : d.message); return; } toast('✓ बदल गया'); loadCusts();
  }));
  $('#cu-list').querySelectorAll('[data-cuedit]').forEach((b) => b.addEventListener('click', () => {
    const r = rows[b.dataset.cuedit]; const f = $('#cu-form');
    f.name.value = r.name || ''; f.phone.value = r.phone || ''; f.email.value = r.email || ''; f.city.value = r.city || ''; f.tags.value = (r.tags || []).join(', '); f.note.value = r.note || ''; f.allow.checked = r.allow_promo;
    msg('#cu-msg', '✏️ बदलकर “सेव” दबाएँ / Edit and save'); f.scrollIntoView({ behavior: 'smooth' }); f.name.focus();
  }));
}
$('#cu-q').addEventListener('input', () => { clearTimeout(cuTimer); cuTimer = setTimeout(loadCusts, 300); });
$('#cu-form').addEventListener('submit', async (e) => {
  e.preventDefault(); const f = e.target;
  const phone = f.phone.value.replace(/\D/g, '').slice(-10), email = f.email.value.trim();
  if (!phone && !email) { msg('#cu-msg', 'मोबाइल या ईमेल लिखें। / Enter a mobile or email.'); f.phone.focus(); return; }
  if (phone && !/^[6-9]\d{9}$/.test(phone)) { msg('#cu-msg', 'सही 10 अंकों का मोबाइल लिखें। / Enter a valid mobile.'); f.phone.focus(); return; }
  const tags = f.tags.value.split(',').map((x) => x.trim()).filter(Boolean).slice(0, 10);
  const { data, error } = await supabase.rpc('customer_contact_save', { p_phone: phone || null, p_email: email || null, p_name: f.name.value.trim() || null, p_city: f.city.value.trim() || null, p_address: null, p_tags: tags, p_note: f.note.value.trim() || null, p_allow: f.allow.checked });
  if (error || !data?.ok) { msg('#cu-msg', error ? friendly(error) : data.message); return; }
  msg('#cu-msg', `✅ सेव हो गया — ${esc(f.name.value.trim() || phone || email)}`, true); toast('✅ ग्राहक सेव');
  f.reset(); f.allow.checked = true; f.name.focus(); loadCusts();
});

// ---------- synced phone contacts (kept apart from customers) ----------
let sySeg = 'all', syTimer = null;
const hasPicker = () => 'contacts' in navigator && 'ContactsManager' in window;
async function loadSync() {
  $('#sy-pick-hint').innerHTML = hasPicker() ? '👆 बटन दबाएँ → फ़ोन अनुमति माँगेगा → “सभी चुनें” (Select all) दबाकर “Done”। <span class="en">The phone asks for permission; choose Select all, then Done.</span>'
    : '⚠️ इस फ़ोन/ब्राउज़र में सीधे संपर्क चुनना नहीं चलता (Android के Chrome में चलता है)। नीचे “फ़ाइल से” इस्तेमाल करें: फ़ोन के Contacts ऐप → Export → .vcf फ़ाइल। <span class="en">Direct picking works in Chrome on Android. Otherwise export a .vcf file from the Contacts app and import it below.</span>';
  $('#sy-pick').disabled = !hasPicker();
  let q = supabase.from('synced_contacts').select('id,name,phone,email,source,synced_at,made_customer', { count: 'exact' }).order('name', { ascending: true, nullsFirst: false }).limit(300);
  const term = $('#sy-q').value.trim().replace(/[%,()]/g, '');
  if (term) q = q.or(`name.ilike.%${term}%,phone.ilike.%${term}%,email.ilike.%${term}%`);
  if (sySeg === 'new') q = q.eq('made_customer', false); else if (sySeg === 'made') q = q.eq('made_customer', true);
  const { data, error, count } = await q;
  if (error) { $('#sy-list').innerHTML = `<div class="empty">${esc(friendly(error))}</div>`; return; }
  const rows = data || [];
  $('#sy-count').textContent = `${count ?? rows.length} संपर्क${(count || 0) > rows.length ? ` — पहले ${rows.length} दिख रहे, खोजकर ढूँढें` : ''} / ${count ?? rows.length} contacts`;
  $('#sy-list').innerHTML = rows.length ? rows.map((r, i) => `<div class="item sy-item ${r.made_customer ? 'made' : ''}"><div class="item-top"><div><div class="item-name"><span class="row-sno">${i + 1}</span>${esc(r.name || r.phone || r.email)}</div>
      <div class="item-sub">${[r.phone && '📱 ' + esc(r.phone), r.email && '📧 ' + esc(r.email)].filter(Boolean).join(' · ')} · ${r.source === 'file' ? '📁' : '📲'} ${new Date(r.synced_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}</div></div>
      ${r.made_customer ? '<span class="pill ok">✓ ग्राहक</span>' : `<button type="button" class="btn btn-soft small" data-mk="${i}">➕<small>ग्राहक बनाएँ</small></button>`}</div></div>`).join('')
    : '<div class="empty">अभी कोई संपर्क सिंक नहीं हुआ।<br><small>No synced contacts yet.</small></div>';
  $('#sy-list').querySelectorAll('[data-mk]').forEach((b) => b.addEventListener('click', async () => {
    const r = rows[b.dataset.mk];
    if (!confirm(`${r.name || r.phone} को ग्राहक सूची में जोड़ें? क्या यह ग्राहक ऑफ़र लेने को राज़ी है?\nOK = हाँ, ऑफ़र भेज सकते · Cancel = नहीं जोड़ें`)) return;
    const { data: d, error: e } = await supabase.rpc('customer_contact_save', { p_phone: r.phone, p_email: r.email, p_name: r.name, p_city: null, p_address: null, p_tags: ['फ़ोन संपर्क'], p_note: null, p_allow: true });
    if (e || !d?.ok) { toast(e ? friendly(e) : d.message); return; }
    await supabase.from('synced_contacts').update({ made_customer: true }).eq('id', r.id);
    toast('✅ ग्राहक सूची में जुड़ गया'); loadSync();
  }));
}
async function pushContacts(list, source) {
  const seen = new Set(); const rows = [];
  for (const c of list) { const k = c.phone || c.email; if (!k || seen.has(k)) continue; seen.add(k); rows.push(c); }
  if (!rows.length) { msg('#sy-msg', 'कोई मोबाइल नंबर नहीं मिला। / No mobile numbers found.'); return; }
  let nw = 0, up = 0, sk = 0;
  for (let i = 0; i < rows.length; i += 500) {
    msg('#sy-msg', `⏳ सिंक हो रहा है… ${Math.min(i + 500, rows.length)} / ${rows.length}`, true);
    const { data, error } = await supabase.rpc('sync_contacts', { p_rows: rows.slice(i, i + 500), p_source: source });
    if (error || !data?.ok) { msg('#sy-msg', error ? friendly(error) : data.message); return; }
    nw += data.new; up += data.updated; sk += data.skipped;
  }
  msg('#sy-msg', `✅ सिंक पूरा — ${nw} नए, ${up} पहले से थे${sk ? `, ${sk} बिना मोबाइल छोड़े` : ''} / Synced: ${nw} new, ${up} updated`, true);
  toast('✅ संपर्क सिंक हो गए'); loadSync();
}
const mobileOf = (tels) => { for (const t of tels || []) { const d = String(t).replace(/\D/g, '').slice(-10); if (/^[6-9]\d{9}$/.test(d)) return d; } return ''; };
$('#sy-pick').addEventListener('click', async () => {
  if (!hasPicker()) return;
  try {
    const props = ['name', 'tel']; try { if ((await navigator.contacts.getProperties()).includes('email')) props.push('email'); } catch { /* older */ }
    const picked = await navigator.contacts.select(props, { multiple: true });
    if (!picked?.length) { msg('#sy-msg', 'कोई संपर्क नहीं चुना। / Nothing selected.'); return; }
    await pushContacts(picked.map((c) => ({ name: (c.name || [])[0] || '', phone: mobileOf(c.tel), email: (c.email || [])[0] || '' })), 'phone');
  } catch (e) { msg('#sy-msg', 'अनुमति नहीं मिली या रद्द हुआ। / Permission denied or cancelled.'); }
});
function parseVcf(text) {
  const out = []; for (const card of text.split(/BEGIN:VCARD/i).slice(1)) {
    const lines = card.replace(/\r?\n[ \t]/g, '').split(/\r?\n/);
    const get = (re) => lines.filter((l) => re.test(l)).map((l) => l.slice(l.indexOf(':') + 1).trim());
    const fn = get(/^FN[;:]/i)[0] || (get(/^N[;:]/i)[0] || '').split(';').filter(Boolean).reverse().join(' ');
    out.push({ name: fn, phone: mobileOf(get(/^(item\d+\.)?TEL[;:]/i)), email: get(/^(item\d+\.)?EMAIL[;:]/i)[0] || '' });
  } return out;
}
function parseCsv(text) {
  const rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) { const ch = text[i];
    if (q) { if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (ch === '"') q = false; else cell += ch; }
    else if (ch === '"') q = true; else if (ch === ',') { row.push(cell); cell = ''; } else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; } else cell += ch; }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  const h = (rows.shift() || []).map((x) => x.toLowerCase());
  const nameI = h.findIndex((x) => /^name$|full name|display name/.test(x)), firstI = h.findIndex((x) => /first name|given name/.test(x)), lastI = h.findIndex((x) => /last name|family name/.test(x));
  const telI = h.map((x, i) => (/phone|mobile|tel/.test(x) && /value|number|phone$|mobile$|^tel/.test(x) ? i : -1)).filter((i) => i >= 0);
  const mailI = h.findIndex((x) => /e-?mail/.test(x) && !/type|label/.test(x));
  return rows.filter((r) => r.some((c) => c.trim())).map((r) => ({ name: (nameI >= 0 ? r[nameI] : [r[firstI], r[lastI]].filter(Boolean).join(' ')) || '', phone: mobileOf(telI.flatMap((i) => String(r[i] || '').split(/:::|;/))), email: mailI >= 0 ? (r[mailI] || '').split(/:::|;/)[0].trim() : '' }));
}
$('#sy-file').addEventListener('change', async (e) => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  if (f.size > 15e6) { msg('#sy-msg', 'फ़ाइल बहुत बड़ी है (15 MB तक)। / File too big.'); return; }
  const text = await f.text();
  const list = /BEGIN:VCARD/i.test(text) ? parseVcf(text) : parseCsv(text);
  await pushContacts(list, 'file');
});
$('#sy-q').addEventListener('input', () => { clearTimeout(syTimer); syTimer = setTimeout(loadSync, 300); });
$('#sy-seg').querySelectorAll('[data-sy]').forEach((b) => b.addEventListener('click', () => { sySeg = b.dataset.sy; $('#sy-seg').querySelectorAll('[data-sy]').forEach((x) => x.classList.toggle('is-on', x === b)); loadSync(); }));

// ---------- today's completed work: who did what + final outcome ----------
const nextDay = (iso) => { const d = new Date(iso + 'T12:00:00'); d.setDate(d.getDate() + 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
let dwRate = null;
async function loadDayWork() {
  const inp = $('#dw-date'); if (!inp.value) { inp.value = todayISO(); inp.max = todayISO(); }
  const day = inp.value; const dd = new Date(day + 'T12:00:00');
  $('#dw-dayline').innerHTML = `📅 <b>${day === todayISO() ? 'आज · ' : ''}${dd.getDate()} ${dd.toLocaleDateString('hi-IN', { month: 'long' })} ${dd.getFullYear()} · ${DAY_HI[dd.getDay()]}</b><small>${DAY_EN[dd.getDay()]}</small>`;
  const from = day + 'T00:00:00+05:30', to = nextDay(day) + 'T00:00:00+05:30';
  const [att, logs, tasks, outc, cash, ords] = await Promise.all([
    supabase.from('shop_attendance').select('worker_id,status,check_in,check_out,overtime_hours').eq('work_date', day),
    supabase.from('daily_work_log').select('id,worker_id,work,qty,created_at').eq('work_date', day).order('created_at'),
    supabase.from('work_assignments').select('id,worker_id,title,completion_note,completed_at,orders(order_number)').eq('status', 'done').gte('completed_at', from).lt('completed_at', to),
    supabase.from('daily_outcome').select('outcome,rating').eq('work_date', day).maybeSingle(),
    supabase.from('shop_cashbook').select('direction,amount').eq('entry_date', day),
    supabase.from('orders').select('id,total').gte('created_at', from).lt('created_at', to),
  ]);
  const amap = Object.fromEntries((att.data || []).map((a) => [a.worker_id, a]));
  const L = (logs.data || []).filter((l) => !isStatusLog(l)), TD = tasks.data || [];
  const cin = (cash.data || []).filter((r) => r.direction === 'in').reduce((x, r) => x + Number(r.amount), 0), cout = (cash.data || []).filter((r) => r.direction === 'out').reduce((x, r) => x + Number(r.amount), 0);
  const present = (att.data || []).filter((a) => a.status === 'present' || a.status === 'half').length;
  $('#dw-stats').innerHTML = `<span>👷 ${present}<small>काम पर · At work</small></span><span>🔨 ${L.length + TD.length}<small>काम हुए · Jobs done</small></span><span>🛒 ${(ords.data || []).length}<small>नए ऑर्डर · New orders</small></span><span class="in">⬇️ ${rupee(cin)}<small>आया · In</small></span><span class="out">⬆️ ${rupee(cout)}<small>गया · Out</small></span>`;
  const ST = { present: '✅ हाज़िर', half: '🌗 आधा दिन', absent: '❌ नहीं आया', paid_leave: '🏖️ छुट्टी' };
  const active = sortWorkersByFreq(workers.filter((w) => w.is_active || L.some((l) => l.worker_id === w.id)));
  const order = (w) => { const a = amap[w.id]; return a ? (a.status === 'present' ? 0 : a.status === 'half' ? 1 : 3) : 2; };
  const box = $('#dw-list');
  if (!active.length) { box.innerHTML = '<div class="empty">👥 पहले कारीगर जोड़ें।<br><small>Add workers first.</small></div>'; }
  else box.innerHTML = active.sort((a, b) => (order(a) - order(b)) || (workerScore(b.id) - workerScore(a.id))).map((w, wIdx) => {
    const a = amap[w.id]; const mine = L.filter((l) => l.worker_id === w.id); const done = TD.filter((t) => t.worker_id === w.id);
    const time = a?.check_in ? ` · ⏱ ${a.check_in.slice(0, 5)}${a.check_out ? '–' + a.check_out.slice(0, 5) : ''}` : '';
    return `<div class="item dw-w ${a ? 'st-' + a.status : 'st-none'}"><div class="item-top"><div><div class="item-name"><span class="row-sno">${wIdx + 1}</span>${esc(w.name)}</div><div class="item-sub">${esc(baseWorkType(w))}${isContractWorker(w) ? ' · <b class="contract-tag">ठेका</b>' : ''} · ${a ? ST[a.status] : '⏳ हाज़िरी नहीं लगी'}${time}</div></div><b class="dw-n">${mine.length + done.length}</b></div>
      <ul class="dw-jobs">${done.map((t) => `<li class="task">📋 ${esc(t.title)}${t.orders?.order_number ? ` <small>#${esc(t.orders.order_number)}</small>` : ''}${t.completion_note ? ` <small>— ${esc(t.completion_note)}</small>` : ''} <small>✓ सौंपा काम पूरा</small></li>`).join('')}${mine.map((l) => `<li>🔨 ${esc(l.work)}${l.qty ? ` <b>· ${esc(l.qty)}</b>` : ''}${isOwner() ? `<button type="button" class="del" data-dwdel="${l.id}" aria-label="हटाएँ">✖</button>` : ''}</li>`).join('')}${!done.length && !mine.length ? '<li class="none">अभी कुछ नहीं लिखा · Nothing yet</li>' : ''}</ul>
      <form class="dw-add" data-w="${w.id}"><input name="work" maxlength="300" placeholder="क्या काम किया? जैसे: पलंग का ढाँचा" autocomplete="off" list="dw-sugg"><input name="qty" maxlength="60" placeholder="कितना" autocomplete="off"><button type="submit">➕<small>जोड़ें</small></button></form></div>`;
  }).join('');
  const sugg = Object.entries(useGet('dwork')).sort((a, b) => b[1] - a[1]).slice(0, 30).map((x) => x[0]);
  let dl = $('#dw-sugg'); if (!dl) { dl = document.createElement('datalist'); dl.id = 'dw-sugg'; document.body.appendChild(dl); }
  dl.innerHTML = sugg.map((x) => `<option value="${esc(x)}">`).join('');
  box.querySelectorAll('.dw-add').forEach((f) => f.addEventListener('submit', async (e) => {
    e.preventDefault(); const work = f.work.value.trim(); if (!work) { f.work.focus(); return; }
    const { error } = await supabase.from('daily_work_log').insert({ work_date: day, worker_id: f.dataset.w, work, qty: f.qty.value.trim() || null });
    if (error) { toast(friendly(error)); return; }
    bumpWorkerFreq(f.dataset.w, 1);
    useAdd('dwork', work); toast('➕ जुड़ गया ✓'); await loadDayWork();
    box.querySelector(`.dw-add[data-w="${f.dataset.w}"] input[name=work]`)?.focus();
  }));
  box.querySelectorAll('[data-dwdel]').forEach((b) => b.addEventListener('click', async () => {
    if (!isOwner()) { toast('केवल एडमिन ही डेटा हटा सकते हैं। / Only admin can erase data.'); return; }
    if (!confirm('यह काम हटाएँ? / Remove this entry?')) return;
    const { error } = await supabase.from('daily_work_log').delete().eq('id', b.dataset.dwdel);
    if (error) { toast(friendly(error)); return; } loadDayWork();
  }));
  $('#dw-outcome').value = outc.data?.outcome || ''; setDwRate(outc.data?.rating || null); msg('#dw-msg', outc.data?.outcome ? '✓ इस दिन का नतीजा लिखा जा चुका है — बदल सकते हैं / Saved; you can edit it' : '');
}
function setDwRate(r) { dwRate = r; document.querySelectorAll('#dw-rate [data-rate]').forEach((b) => b.classList.toggle('is-on', Number(b.dataset.rate) === r)); }
document.querySelectorAll('#dw-rate [data-rate]').forEach((b) => b.addEventListener('click', () => setDwRate(Number(b.dataset.rate))));
$('#dw-date').addEventListener('change', loadDayWork);
$('#dw-today').addEventListener('click', () => { $('#dw-date').value = todayISO(); loadDayWork(); });
document.querySelectorAll('[data-dwstep]').forEach((b) => b.addEventListener('click', () => {
  const d = new Date(($('#dw-date').value || todayISO()) + 'T12:00:00'); d.setDate(d.getDate() + Number(b.dataset.dwstep));
  const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  if (iso > todayISO()) { toast('आगे की तारीख़ नहीं'); return; } $('#dw-date').value = iso; loadDayWork();
}));
$('#dw-save').addEventListener('click', async () => {
  const day = $('#dw-date').value || todayISO(); const outcome = $('#dw-outcome').value.trim();
  if (!outcome && !dwRate) { msg('#dw-msg', 'दिन कैसा रहा चुनें या नतीजा लिखें। / Pick a rating or write the outcome.'); return; }
  const { error } = await supabase.from('daily_outcome').upsert({ work_date: day, outcome: outcome || null, rating: dwRate, updated_at: new Date().toISOString() }, { onConflict: 'work_date' });
  if (error) { msg('#dw-msg', friendly(error)); return; }
  msg('#dw-msg', '✅ दिन का नतीजा सेव हो गया / Saved', true); toast('✅ सेव हो गया');
});

// ---------- assign work (owner + MD) ----------
let taskSeg = 'new';
const TSTAT = { new: ['🆕', 'नया', 'New'], in_progress: ['🔨', 'चल रहा', 'In progress'], done: ['✅', 'पूरा', 'Done'], cancelled: ['✖', 'रद्द', 'Cancelled'] };
const dtt = (iso) => iso ? new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '';
async function loadTasks() {
  const f = $('#task-form'); const active = workers.filter((w) => w.is_active);
  if (!f.worker.options.length || f.worker.dataset.n != active.length) { f.worker.innerHTML = active.map((w) => `<option value="${w.id}">${esc(w.name)} · ${esc(w.work_type)}</option>`).join('') || '<option value="">पहले कारीगर जोड़ें / Add workers first</option>'; f.worker.dataset.n = active.length; }
  if (!f.due.value) f.due.value = todayISO();
  const ro = await supabase.from('orders').select('id,order_number,customer_name').not('status', 'in', '(delivered,cancelled)').order('created_at', { ascending: false }).limit(80);
  const keep = f.order.value; f.order.innerHTML = '<option value="">— कोई नहीं / None —</option>' + (ro.data || []).map((o) => `<option value="${o.id}">#${esc(o.order_number)} · ${esc(o.customer_name)}</option>`).join(''); f.order.value = keep;
  document.querySelectorAll('#task-seg [data-t]').forEach((b) => b.classList.toggle('is-on', b.dataset.t === taskSeg));
  const box = $('#task-list'); box.innerHTML = '<div class="empty">लोड हो रहा है… <small>Loading…</small></div>';
  let q = supabase.from('work_assignments').select('id,title,details,status,due_date,assigned_at,started_at,completed_at,completion_note,worker_id,orders(order_number)').eq('status', taskSeg).order(taskSeg === 'done' ? 'completed_at' : 'assigned_at', { ascending: false }).limit(100);
  const { data, error } = await q;
  if (error) { box.innerHTML = `<div class="empty">${esc(friendly(error))}</div>`; return; }
  const name = (id) => workers.find((w) => w.id === id)?.name || '—';
  box.innerHTML = (data || []).map((t, tIdx) => { const late = t.due_date && t.status !== 'done' && t.due_date < todayISO(); return `<div class="item">
    <div class="item-top"><div><div class="item-name"><span class="row-sno">${tIdx + 1}</span>${esc(t.title)}</div><div class="item-sub">👷 ${esc(name(t.worker_id))}${t.orders ? ' · 🛒 #' + esc(t.orders.order_number) : ''}</div></div><span class="pill ${t.status === 'done' ? 'ok' : late ? 'warn' : ''}">${TSTAT[t.status][0]} ${TSTAT[t.status][1]}</span></div>
    ${t.details ? `<p class="note">${esc(t.details)}</p>` : ''}
    <div class="item-sub">📅 सौंपा / Assigned ${dtt(t.assigned_at)}${t.due_date ? ` · ⏳ कब तक / Due ${hiDate(t.due_date)}${late ? ' <span class="late">देर / Late</span>' : ''}` : ''}${t.started_at ? ` · ▶ ${dtt(t.started_at)}` : ''}${t.completed_at ? ` · ✅ ${dtt(t.completed_at)}` : ''}</div>
    ${t.completion_note ? `<div class="item-sub">📝 ${esc(t.completion_note)}</div>` : ''}
    <div class="row-btns">${t.status !== 'done' ? `<button type="button" class="btn btn-soft small" data-tst="${t.id}" data-s="done">✅ पूरा<small>Done</small></button>` : `<button type="button" class="btn btn-soft small" data-tst="${t.id}" data-s="in_progress">↩ फिर से खोलें<small>Reopen</small></button>`}
      <button type="button" class="btn btn-soft small" data-rem-title="${esc(t.title)}" data-rem-task="${t.id}">⏰<small>Reminder</small></button>
      ${isOwner() ? `<button type="button" class="btn btn-soft small btn-danger-soft" data-tdel="${t.id}" data-name="${esc(t.title)}">🗑️<small>Delete</small></button>` : `<button type="button" class="btn btn-soft small" data-tcan="${t.id}">✖ रद्द<small>Cancel</small></button>`}</div></div>`; }).join('') || '<div class="empty">कुछ नहीं।<br><small>Nothing here.</small></div>';
  box.querySelectorAll('[data-tst]').forEach((b) => b.addEventListener('click', async () => { const { data: r, error: e } = await supabase.rpc('work_update', { p_id: b.dataset.tst, p_status: b.dataset.s }); if (e || !r?.ok) { toast(e ? friendly(e) : r.message); return; } toast('सेव ✓'); loadTasks(); }));
  box.querySelectorAll('[data-tcan]').forEach((b) => b.addEventListener('click', async () => { if (!confirm('यह काम रद्द करें? / Cancel this task?')) return; const { error: e } = await supabase.from('work_assignments').update({ status: 'cancelled' }).eq('id', b.dataset.tcan); if (e) { toast(friendly(e)); return; } toast('रद्द ✓'); loadTasks(); }));
  box.querySelectorAll('[data-tdel]').forEach((b) => b.addEventListener('click', () => ownerDelete('work_assignments', b.dataset.tdel, b.dataset.name, loadTasks)));
  bindRemindButtons(box);
}
document.querySelectorAll('#task-seg [data-t]').forEach((b) => b.addEventListener('click', () => { taskSeg = b.dataset.t; loadTasks(); }));
$('#task-form').addEventListener('submit', async (e) => {
  e.preventDefault(); const f = e.target;
  if (!f.worker.value) { msg('#task-msg', 'कारीगर चुनें। / Choose a worker.'); return; }
  if (!f.title.value.trim()) { msg('#task-msg', 'काम लिखें। / Write the work.'); f.title.focus(); return; }
  const { error } = await supabase.from('work_assignments').insert({ worker_id: f.worker.value, title: f.title.value.trim(), details: f.details.value.trim() || null, order_id: f.order.value || null, due_date: f.due.value || null });
  if (error) { msg('#task-msg', friendly(error)); return; }
  msg('#task-msg', `✅ ${workers.find((w) => w.id === f.worker.value)?.name || ''} को काम सौंप दिया — उनके ऐप में दिखेगा / Assigned`, true);
  f.title.value = ''; f.details.value = ''; f.order.value = ''; taskSeg = 'new'; loadTasks();
});

// ---------- workers KPI ----------
async function loadKpi() {
  const mi = $('#kpi-month'); if (!mi.value) mi.value = monthISO();
  const box = $('#kpi-list'); box.innerHTML = '<div class="empty">लोड हो रहा है… <small>Loading…</small></div>';
  const { data, error } = await supabase.rpc('workers_kpi', { p_month: mi.value + '-01' });
  if (error) { box.innerHTML = `<div class="empty">${esc(friendly(error))}</div>`; return; }
  const s = data.settings; $('#kpi-start').value = s.start; $('#kpi-end').value = s.end; $('#kpi-grace').value = s.grace;
  $('#kpi-hint').innerHTML = `समय पर = ${s.start} + ${s.grace} मिनट तक · स्कोर: हाज़िरी 40 + समय पर आना 35 + ओवरटाइम 15 + काम समय पर 10 <span class="en">On time = by ${s.start} + ${s.grace} min · Score: attendance 40 + punctuality 35 + overtime 15 + work on time 10</span>`;
  const list = data.workers || [];
  if (!list.length) { box.innerHTML = '<div class="empty">कोई कारीगर नहीं।<br><small>No workers.</small></div>'; return; }
  box.innerHTML = list.map((w, i) => {
    const pct = w.with_time ? Math.round((w.on_time / w.with_time) * 100) : null; const sc = Number(w.score);
    const tag = i === 0 && sc >= 75 ? '⭐ इनाम के लायक · Reward this month' : sc >= 85 ? '👍 बहुत अच्छा · Excellent' : sc < 60 ? '⚠️ बात करें · Needs a talk' : '';
    return `<div class="item kpi-card"><div class="item-top"><div><div class="item-name">${i < 3 ? `<span class="medal">${['🥇', '🥈', '🥉'][i]}</span> ` : ''}${esc(w.name)}</div><div class="item-sub">${esc(w.work_type || '')}${tag ? ' · <b>' + tag + '</b>' : ''}</div></div><div class="amt">${sc}<small>/100</small></div></div>
      <div class="kbar"><i style="width:${Math.min(100, sc)}%"></i></div>
      <div class="kpi-grid"><div>✅ दिन काम<small> Days worked</small><b>${w.worked}</b></div><div>⏰ समय पर<small> On time</small><b>${pct == null ? '—' : pct + '%'}</b></div><div>🐢 देर से<small> Late</small><b>${w.late}</b></div>
        <div>🕘 औसत आना<small> Avg in</small><b>${w.avg_in || '—'}</b></div><div>🕕 औसत जाना<small> Avg out</small><b>${w.avg_out || '—'}</b></div><div>🏃 जल्दी गए<small> Left early</small><b>${w.early_leave}</b></div>
        <div>❌ नहीं आए<small> Absent</small><b>${w.absent}</b></div><div>⏱ ओवरटाइम<small> OT hrs</small><b>${Number(w.ot)}</b></div><div>🔨 काम पूरे<small> Tasks</small><b>${w.tasks_done}${w.tasks_done ? ` (${w.tasks_on_time} समय पर)` : ''}</b></div></div></div>`;
  }).join('');
}
$('#kpi-month').addEventListener('change', loadKpi);
$('#kpi-save').addEventListener('click', async () => {
  const st = $('#kpi-start').value, en = $('#kpi-end').value, g = Math.max(0, Math.min(60, Number($('#kpi-grace').value) || 0));
  if (!st || !en) { toast('समय भरें'); return; }
  const { error } = await supabase.from('site_settings').upsert([{ key: 'work_start_time', value: st }, { key: 'work_end_time', value: en }, { key: 'late_grace_min', value: g }], { onConflict: 'key' });
  if (error) { toast(friendly(error)); return; } workSet = null; toast('समय सेव ✓'); loadKpi();
});

// ---------- work report: daily and monthly ----------
let repSeg = 'day';
async function loadReport() {
  document.querySelectorAll('#rep-seg [data-r]').forEach((b) => b.classList.toggle('is-on', b.dataset.r === repSeg));
  $('#rep-day-row').hidden = repSeg !== 'day'; $('#rep-month-row').hidden = repSeg !== 'month';
  if (!$('#rep-day').value) { $('#rep-day').value = todayISO(); $('#rep-day').max = todayISO(); }
  if (!$('#rep-month').value) $('#rep-month').value = monthISO();
  const from = repSeg === 'day' ? $('#rep-day').value : $('#rep-month').value + '-01';
  const to = repSeg === 'day' ? from : monthEnd($('#rep-month').value);
  const out = $('#rep-out'); out.innerHTML = '<div class="empty">लोड हो रहा है… <small>Loading…</small></div>';
  const { data, error } = await supabase.rpc('work_report', { p_from: from, p_to: to });
  if (error || !data?.ok) { out.innerHTML = `<div class="empty">${esc(error ? friendly(error) : data.message)}</div>`; return; }
  const STEPN = (s) => STEP[s] ? `${STEP[s][1]} ${STEP[s][2]}` : s;
  if (repSeg === 'day') {
    const att = (data.attendance || [])[0];
    out.innerHTML = `<div class="day-block"><h3>📅 ${hiDate(from)} · ${dayName(from)}</h3>
      <p>👷 हाज़िर / Present: <b>${att ? att.present : 0}</b>${att && att.half ? ` · आधा दिन ${att.half}` : ''}</p>
      <h3>🔨 पूरे हुए काम <small class="en">Work finished</small> (${data.tasks.length})</h3>
      ${data.tasks.map((t) => `<p>✅ <b>${t.time}</b> · ${esc(t.worker || '—')} — ${esc(t.title)}${t.order_number ? ` · #${esc(t.order_number)}` : ''}${t.late ? ' <span class="late">देर / Late</span>' : ''}${t.note ? `<br><small>📝 ${esc(t.note)}</small>` : ''}</p>`).join('') || '<p class="hint">कोई काम पूरा नहीं दर्ज। / None recorded.</p>'}
      <h3>📦 ऑर्डर आगे बढ़े <small class="en">Order steps</small> (${data.steps.length})</h3>
      ${data.steps.map((s) => `<p>➡️ <b>${s.time}</b> · #${esc(s.order_number)} → ${STEPN(s.status)}</p>`).join('') || '<p class="hint">कुछ नहीं। / None.</p>'}</div>`;
    return;
  }
  // month: per worker + per day
  const per = {}; (data.workers || []).forEach((w) => { per[w.name] = { done: 0, late: 0 }; });
  data.tasks.forEach((t) => { const k = t.worker || '—'; per[k] = per[k] || { done: 0, late: 0 }; per[k].done++; if (t.late) per[k].late++; });
  const days = {}; for (let d = new Date(from + 'T00:00'); d <= new Date(to + 'T00:00'); d.setDate(d.getDate() + 1)) { const k = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; if (k > todayISO()) break; days[k] = { tasks: 0, steps: 0, present: 0 }; }
  data.tasks.forEach((t) => { if (days[t.date]) days[t.date].tasks++; }); data.steps.forEach((s) => { if (days[s.date]) days[s.date].steps++; }); (data.attendance || []).forEach((a) => { if (days[a.date]) days[a.date].present = a.present + (a.half ? a.half / 2 : 0); });
  out.innerHTML = `<div class="day-block"><h3>👷 कारीगर के हिसाब से <small class="en">By worker</small></h3><table class="rep-table"><thead><tr><th>कारीगर / Worker</th><th class="r">काम पूरे / Done</th><th class="r">देर से / Late</th></tr></thead><tbody>${Object.entries(per).sort((a, b) => b[1].done - a[1].done).map(([n, v]) => `<tr><td>${esc(n)}</td><td class="r"><b>${v.done}</b></td><td class="r">${v.late}</td></tr>`).join('')}</tbody></table>
    <p class="hint">कुल काम पूरे / Total done: <b>${data.tasks.length}</b> · ऑर्डर के कदम / Order steps: <b>${data.steps.length}</b></p></div>
    <div class="day-block"><h3>📅 रोज़ का हिसाब <small class="en">Day by day</small></h3><table class="rep-table"><thead><tr><th>दिन / Day</th><th class="r">हाज़िर</th><th class="r">काम</th><th class="r">ऑर्डर कदम</th></tr></thead><tbody>${Object.entries(days).reverse().map(([d, v]) => `<tr data-day="${d}" style="cursor:pointer"><td>${hiDate(d)} <small>${DAY_HI[new Date(d + 'T00:00').getDay()]}</small></td><td class="r">${v.present}</td><td class="r"><b>${v.tasks}</b></td><td class="r">${v.steps}</td></tr>`).join('')}</tbody></table><p class="hint">किसी दिन पर दबाएँ — उस दिन का पूरा काम दिखेगा। / Tap a day to see its details.</p></div>`;
  out.querySelectorAll('[data-day]').forEach((r) => r.addEventListener('click', () => { repSeg = 'day'; $('#rep-day').value = r.dataset.day; loadReport(); }));
}
document.querySelectorAll('#rep-seg [data-r]').forEach((b) => b.addEventListener('click', () => { repSeg = b.dataset.r; loadReport(); }));
$('#rep-day').addEventListener('change', loadReport); $('#rep-month').addEventListener('change', loadReport);

// ---------- carpenter: my tasks ----------
let mtSeg = 'new';
async function loadMyTasks() {
  document.querySelectorAll('#mt-seg [data-t]').forEach((b) => b.classList.toggle('is-on', b.dataset.t === mtSeg));
  const box = $('#mt-list'); box.innerHTML = '<div class="empty">लोड हो रहा है… <small>Loading…</small></div>';
  const { data, error } = await supabase.rpc('my_work');
  if (error) { box.innerHTML = `<div class="empty">${esc(friendly(error))}</div>`; return; }
  if (!data.linked) { box.innerHTML = '<div class="empty">आपका खाता किसी कारीगर से जुड़ा नहीं है। कंपनी से “कारीगर” में आपका ईमेल जुड़वाएँ।<br><small>Your login is not linked to a worker yet. Ask the company to add your email in Workers.</small></div>'; return; }
  const all = data.tasks || []; const n = all.filter((t) => t.status === 'new').length; $('#c-mtnew').textContent = n || ''; $('#c-mtnew').hidden = !n;
  const rows = all.filter((t) => t.status === mtSeg);
  box.innerHTML = rows.map((t, tIdx) => { const late = t.due_date && t.status !== 'done' && t.due_date < todayISO(); return `<div class="item">
    <div class="item-top"><div><div class="item-name"><span class="row-sno">${tIdx + 1}</span>${esc(t.title)}</div><div class="item-sub">${t.order_number ? `🛒 #${esc(t.order_number)} · ${esc(t.customer || '')}` : ''}</div></div><span class="pill ${late ? 'warn' : ''}">${TSTAT[t.status][0]} ${TSTAT[t.status][1]}</span></div>
    ${(t.items || []).length ? `<ul class="note">${t.items.map((i) => `<li><b>${esc(i.name)}</b> × ${i.qty}${i.size ? ` <span class="chip">📐 ${esc(i.size)}</span>` : ''}</li>`).join('')}</ul>` : ''}
    ${t.details ? `<p class="note">📝 ${esc(t.details)}</p>` : ''}
    <div class="item-sub">📅 मिला / Given ${dtt(t.assigned_at)}${t.due_date ? ` · ⏳ कब तक / Due <b>${hiDate(t.due_date)}</b>${late ? ' <span class="late">देर हो रही / Late</span>' : ''}` : ''}${t.started_at ? ` · ▶ ${dtt(t.started_at)}` : ''}${t.completed_at ? ` · ✅ ${dtt(t.completed_at)}` : ''}</div>
    ${t.status === 'new' ? `<button type="button" class="btn btn-main btn-big" data-mt="${t.id}" data-s="in_progress">▶ काम शुरू किया<small>Start</small></button>` : ''}
    ${t.status === 'in_progress' ? `<button type="button" class="btn btn-main btn-big" data-mt="${t.id}" data-s="done">✅ काम पूरा हुआ<small>Mark done</small></button>` : ''}
    ${t.status !== 'done' ? `<button type="button" class="btn btn-soft small" data-rem-title="${esc(t.title)}" data-rem-task="${t.id}">⏰ रिमाइंडर लगाएँ<small>Set reminder</small></button>` : ''}</div>`; }).join('') || `<div class="empty">${mtSeg === 'new' ? '🎉 कोई नया काम नहीं।<br><small>No new work.</small>' : 'कुछ नहीं।<br><small>Nothing here.</small>'}</div>`;
  bindRemindButtons(box);
  if (pushSupported() && !(await pushIsOn())) {
    box.insertAdjacentHTML('afterbegin', '<div class="card" style="border:2px solid var(--gold)"><b>🔔 नया काम आते ही फ़ोन पर पता चले?</b><br><span class="en">Get a phone alert when new work is given?</span><button type="button" class="btn btn-main btn-big" data-push-on>🔔 सूचना चालू करें<small>Turn on notifications</small></button></div>');
    box.querySelector('[data-push-on]').addEventListener('click', async () => { await turnOnPush(); loadMyTasks(); });
  }
  box.querySelectorAll('[data-mt]').forEach((b) => b.addEventListener('click', async () => {
    let note = null;
    if (b.dataset.s === 'done') { note = prompt('काम के बारे में कुछ लिखना है? (ज़रूरी नहीं)\nAny note? (optional)', ''); if (note === null) return; }
    const { data: r, error: e } = await supabase.rpc('work_update', { p_id: b.dataset.mt, p_status: b.dataset.s, p_note: note });
    if (e || !r?.ok) { toast(e ? friendly(e) : r.message); return; }
    toast(b.dataset.s === 'done' ? '✅ पूरा — कंपनी को दिखेगा' : '▶ शुरू ✓'); mtSeg = b.dataset.s; loadMyTasks();
  }));
}
document.querySelectorAll('#mt-seg [data-t]').forEach((b) => b.addEventListener('click', () => { mtSeg = b.dataset.t; loadMyTasks(); }));
$('#mt-refresh').addEventListener('click', loadMyTasks);

// ---------- carpenter: my earnings & attendance ----------
async function loadMyEarn() {
  const mi = $('#me-month'); if (!mi.value) mi.value = monthISO();
  const out = $('#me-out'); out.innerHTML = '<div class="empty">लोड हो रहा है… <small>Loading…</small></div>';
  const { data, error } = await supabase.rpc('my_worker_summary', { p_month: mi.value + '-01' });
  if (error) { out.innerHTML = `<div class="empty">${esc(friendly(error))}</div>`; return; }
  if (!data.linked) { out.innerHTML = '<div class="empty">आपका खाता किसी कारीगर से जुड़ा नहीं है। कंपनी से जुड़वाएँ।<br><small>Ask the company to link your login in Workers.</small></div>'; return; }
  const m = data.money; const due = Number(m.earned) - Number(m.advance) - Number(m.paid);
  out.innerHTML = `<div class="card"><h2>👷 ${esc(data.name)} <small class="en">${rupee(data.daily_wage)} रोज़ / per day</small></h2>
    <div class="kpi-grid"><div>✅ पूरे दिन<small> Full</small><b>${m.full}</b></div><div>🌗 आधे दिन<small> Half</small><b>${m.half}</b></div><div>🏖️ छुट्टी<small> Leave</small><b>${m.leave}</b></div>
      <div>❌ नहीं आए<small> Absent</small><b>${m.absent}</b></div><div>⏱ ओवरटाइम<small> OT</small><b>${Number(m.ot)} घं</b></div><div>💰 कमाई<small> Earned</small><b>${rupee(m.earned)}</b></div>
      <div>⏩ एडवांस<small> Advance</small><b>${rupee(m.advance)}</b></div><div>💵 मिला<small> Paid</small><b>${rupee(m.paid)}</b></div><div>${due >= 0 ? '📌 मिलना बाक़ी<small> To get</small>' : '➖ ज़्यादा मिला<small> Extra paid</small>'}<b>${rupee(Math.abs(due))}</b></div></div>
    ${Number(m.bonus) ? `<p class="hint">🎁 बोनस / Bonus: ${rupee(m.bonus)}</p>` : ''}</div>
    <h2>📅 हाज़िरी <small class="en">Attendance</small></h2>
    <div class="list">${(data.days || []).map((d, dIdx) => `<div class="item"><div class="item-top"><div><div class="item-name"><span class="row-sno sm">${dIdx + 1}</span>${hiDate(d.date)} · ${dayName(d.date)}</div><div class="item-sub">${{ present: '✅ हाज़िर', half: '🌗 आधा दिन', absent: '❌ नहीं आए', paid_leave: '🏖️ छुट्टी' }[d.status] || d.status}${Number(d.ot) ? ` · ⏱ OT ${Number(d.ot)} घं` : ''}</div></div>
      <div style="text-align:right">${d.in ? `🕘 ${d.in}` : ''}${d.out ? ` → 🕕 ${d.out}` : ''}<br>${d.in ? (d.late ? '<span class="late">देर से / Late</span>' : '<span class="ontime">समय पर / On time</span>') : ''}</div></div></div>`).join('') || '<div class="empty">इस महीने कोई हाज़िरी नहीं।<br><small>No attendance this month.</small></div>'}</div>
    ${(m.payments || []).length ? `<h2>💵 मिले पैसे <small class="en">Money received</small></h2><div class="list">${m.payments.map((p, pIdx) => `<div class="item"><div class="item-top"><div><div class="item-name"><span class="row-sno sm">${pIdx + 1}</span>${KIND[p.kind] || p.kind}</div><div class="item-sub">📅 ${hiDate(p.date)} · ${MODE[p.mode] || p.mode}</div></div><div class="amt">${rupee(p.amount)}</div></div></div>`).join('')}</div>` : ''}`;
}
$('#me-month').addEventListener('change', loadMyEarn);


// ---------- reminders (everyone): set for self or a team member, ring when due ----------
let remSeg = 'due', remPeople = null, remPrefill = null, remTimer = null;
const remWhen = (iso) => { const d = new Date(iso); return d.toLocaleString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }); };
const REP = { none: '', daily: '🔁 रोज़ / daily', weekly: '🔁 हर हफ़्ते / weekly', monthly: '🔁 हर महीने / monthly' };
function bindRemindButtons(box) {
  box.querySelectorAll('[data-rem-title]').forEach((b) => b.addEventListener('click', () => { remPrefill = { title: b.dataset.remTitle, task: b.dataset.remTask || '', order: b.dataset.remOrder || '' }; showTab('remind'); }));
}
function setRemTime(d) { const f = $('#rem-form'); f.date.value = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; f.time.value = `${pad(d.getHours())}:${pad(d.getMinutes())}`; }
async function loadRemind() {
  const f = $('#rem-form'); const { data: { session } } = await supabase.auth.getSession(); const me = session?.user?.id;
  if (!remPeople) { const { data } = await supabase.rpc('team_people'); remPeople = data || []; }
  if (!f.for.options.length) {
    const label = (p) => `${p.id === me ? '🙋 मैं / Me' : (p.name ? p.name + ' · ' : '') + p.email} · ${ROLE_NAME[p.role] || p.role}`;
    f.for.innerHTML = remPeople.sort((a, b) => (a.id === me ? -1 : b.id === me ? 1 : 0)).map((p) => `<option value="${p.id}">${esc(label(p))}</option>`).join('');
  }
  if (myRole !== 'senior_carpenter' && f.order.options.length <= 1) {
    const ro = await supabase.from('orders').select('id,order_number,customer_name').neq('status', 'cancelled').order('created_at', { ascending: false }).limit(80);
    f.order.innerHTML = '<option value="">— कोई नहीं / None —</option>' + (ro.data || []).map((o) => `<option value="${o.id}">#${esc(o.order_number)} · ${esc(o.customer_name)}</option>`).join('');
  }
  f.order.closest('label').hidden = myRole === 'senior_carpenter';
  if (!f.date.value) { const d = new Date(Date.now() + 3600e3); d.setMinutes(0); setRemTime(d); }
  if (remPrefill) { f.title.value = remPrefill.title; f.task.value = remPrefill.task; if (remPrefill.order) f.order.value = remPrefill.order; remPrefill = null; f.title.focus(); }
  showPushStatus();
  document.querySelectorAll('#rem-seg [data-r]').forEach((b) => b.classList.toggle('is-on', b.dataset.r === remSeg));
  const box = $('#rem-list'); box.innerHTML = '<div class="empty">लोड हो रहा है… <small>Loading…</small></div>';
  let q = supabase.from('reminders').select('id,title,note,remind_at,repeat,for_user,created_by,done_at,order_id,orders(order_number,customer_name,phone),work_assignments(title)');
  const nowIso = new Date().toISOString();
  q = remSeg === 'due' ? q.is('done_at', null).lte('remind_at', nowIso).order('remind_at') : remSeg === 'soon' ? q.is('done_at', null).gt('remind_at', nowIso).order('remind_at') : q.not('done_at', 'is', null).order('done_at', { ascending: false }).limit(60);
  const { data, error } = await q;
  if (error) { box.innerHTML = `<div class="empty">${esc(friendly(error))}</div>`; return; }
  const who = (id) => { if (id === me) return 'मैं / Me'; const p = (remPeople || []).find((x) => x.id === id); return p ? (p.name || p.email) : '—'; };
  box.innerHTML = (data || []).map((r, rIdx) => `<div class="item ${remSeg === 'due' ? 'rem-due' : ''}">
    <div class="item-top"><div><div class="item-name"><span class="row-sno">${rIdx + 1}</span>⏰ ${esc(r.title)}</div><div class="item-sub">🕘 ${remWhen(r.remind_at)} ${REP[r.repeat] ? '· ' + REP[r.repeat] : ''}</div></div></div>
    ${r.note ? `<p class="note">🗒️ ${esc(r.note)}</p>` : ''}
    <div class="item-sub">👤 ${r.for_user === r.created_by ? esc(who(r.for_user)) : `${esc(who(r.created_by))} → ${esc(who(r.for_user))}`}${r.orders ? ` · 🛒 #${esc(r.orders.order_number)} ${esc(r.orders.customer_name)}` : ''}${r.work_assignments ? ` · 🔨 ${esc(r.work_assignments.title)}` : ''}${r.done_at ? ` · ✅ ${remWhen(r.done_at)}` : ''}</div>
    <div class="row-btns">
      ${!r.done_at ? `<button type="button" class="btn btn-main small" data-rdone="${r.id}">✅ हो गया<small>Done</small></button><button type="button" class="btn btn-soft small" data-rsnooze="${r.id}">😴 1 घंटा बाद<small>Snooze 1 h</small></button>` : ''}
      ${r.orders?.phone ? `<a class="btn btn-soft small" href="tel:${String(r.orders.phone).slice(-10)}">📞<small>Call</small></a>` : ''}
      <button type="button" class="btn btn-soft small btn-danger-soft" data-rdel="${r.id}">🗑️<small>Delete</small></button></div></div>`).join('')
    || `<div class="empty">${remSeg === 'due' ? '🎉 अभी कोई रिमाइंडर नहीं।<br><small>Nothing due now.</small>' : 'कुछ नहीं।<br><small>Nothing here.</small>'}</div>`;
  box.querySelectorAll('[data-rdone]').forEach((b) => b.addEventListener('click', () => remDone(b.dataset.rdone)));
  box.querySelectorAll('[data-rsnooze]').forEach((b) => b.addEventListener('click', () => remSnooze(b.dataset.rsnooze, 60)));
  box.querySelectorAll('[data-rdel]').forEach((b) => b.addEventListener('click', async () => {
    if (!confirm('यह रिमाइंडर हटाएँ? / Delete this reminder?')) return;
    const { error: e } = await supabase.from('reminders').delete().eq('id', b.dataset.rdel); if (e) { toast(friendly(e)); return; } toast('हटा दिया ✓'); loadRemind(); checkReminders();
  }));
}
async function remDone(id) { const { data, error } = await supabase.rpc('reminder_done', { p_id: id }); if (error || !data?.ok) { toast(error ? friendly(error) : data.message); return; } toast(data.done ? '✅ हो गया' : `🔁 अगला: ${remWhen(data.next)}`); closeRemBanner(); if (!$('#tab-remind').hidden) loadRemind(); checkReminders(); }
async function remSnooze(id, mins) { const { error } = await supabase.from('reminders').update({ remind_at: new Date(Date.now() + mins * 60e3).toISOString() }).eq('id', id); if (error) { toast(friendly(error)); return; } toast(`😴 ${mins} मिनट बाद फिर याद दिलाएँगे`); closeRemBanner(); if (!$('#tab-remind').hidden) loadRemind(); checkReminders(); }
document.querySelectorAll('#rem-seg [data-r]').forEach((b) => b.addEventListener('click', () => { remSeg = b.dataset.r; loadRemind(); }));
$('#rem-quick').querySelectorAll('button').forEach((b) => b.addEventListener('click', () => {
  const d = new Date();
  if (b.dataset.in) d.setTime(Date.now() + Number(b.dataset.in) * 60e3);
  else if (b.dataset.at === 'evening') { d.setHours(18, 0, 0, 0); if (d < new Date()) d.setDate(d.getDate() + 1); }
  else { d.setDate(d.getDate() + 1); d.setHours(10, 0, 0, 0); }
  setRemTime(d); toast(`⏰ ${remWhen(d)}`);
}));
$('#rem-form').addEventListener('submit', async (e) => {
  e.preventDefault(); const f = e.target;
  if (!f.title.value.trim()) { msg('#rem-msg', 'क्या याद दिलाना है, लिखें। / Write what to remind.'); f.title.focus(); return; }
  if (!f.date.value || !f.time.value) { msg('#rem-msg', 'तारीख़ और समय चुनें। / Choose date and time.'); return; }
  const at = new Date(`${f.date.value}T${f.time.value}`);
  const { data: { session } } = await supabase.auth.getSession();
  const row = { title: f.title.value.trim(), note: f.note.value.trim() || null, remind_at: at.toISOString(), repeat: f.repeat.value, for_user: f.for.value || session.user.id, created_by: session.user.id, order_id: f.order.value || null, task_id: f.task.value || null };
  const { error } = await supabase.from('reminders').insert(row);
  if (error) { msg('#rem-msg', friendly(error)); return; }
  const forMe = row.for_user === session.user.id;
  msg('#rem-msg', `✅ रिमाइंडर लगा — ${remWhen(at)}${forMe ? '' : ' · उनके ऐप में बजेगा / will ring in their app'}`, true);
  f.title.value = ''; f.note.value = ''; f.task.value = ''; f.order.value = ''; f.repeat.value = 'none';
  remSeg = at <= new Date() ? 'due' : 'soon'; loadRemind(); checkReminders();
  if (!(await pushIsOn())) $('#rem-notify-hint').scrollIntoView({ behavior: 'smooth', block: 'center' });
});
// due watcher: badge on the bell, a banner, phone notification and vibration
const rung = new Set(JSON.parse(sessionStorage.getItem('rfm-rung') || '[]'));
function closeRemBanner() { document.querySelector('.rem-banner')?.remove(); }
async function checkReminders() {
  const { data: { session } } = await supabase.auth.getSession(); if (!session) return;
  const { data } = await supabase.from('reminders').select('id,title,remind_at,orders(order_number)').eq('for_user', session.user.id).is('done_at', null).lte('remind_at', new Date().toISOString()).order('remind_at');
  const due = data || []; const n = due.length;
  $('#bell-n').textContent = n; $('#bell-n').hidden = !n; $('#c-rdue').textContent = n || ''; $('#c-rdue').hidden = !n;
  const fresh = due.filter((r) => !rung.has(r.id + r.remind_at));
  if (!fresh.length) return;
  const r = fresh[0]; fresh.forEach((x) => rung.add(x.id + x.remind_at)); sessionStorage.setItem('rfm-rung', JSON.stringify([...rung]));
  $('#bell').classList.remove('ring'); void $('#bell').offsetWidth; $('#bell').classList.add('ring');
  try { navigator.vibrate?.([300, 150, 300]); } catch { /* ignore */ }
  try { if ('Notification' in window && Notification.permission === 'granted') { const reg = await navigator.serviceWorker?.getRegistration(); const opt = { body: `${r.orders ? '#' + r.orders.order_number + ' · ' : ''}${remWhen(r.remind_at)}`, icon: 'icon-192.png', tag: r.id, renotify: true }; if (reg) reg.showNotification(`⏰ ${r.title}`, opt); else new Notification(`⏰ ${r.title}`, opt); } } catch { /* ignore */ }
  closeRemBanner();
  const b = document.createElement('div'); b.className = 'rem-banner'; b.setAttribute('role', 'alert');
  b.innerHTML = `<span style="font-size:30px">⏰</span><div style="flex:1"><b>${esc(r.title)}</b><small>${remWhen(r.remind_at)}${n > 1 ? ` · +${n - 1} और / more` : ''}</small></div><button type="button" style="background:#15803D;color:#fff" data-x="done">✅</button><button type="button" style="background:#F2E3C8" data-x="snooze">😴 10′</button><button type="button" style="background:transparent;color:#FFF3DC" data-x="close">✖</button>`;
  document.body.appendChild(b);
  b.querySelector('[data-x=done]').addEventListener('click', () => remDone(r.id));
  b.querySelector('[data-x=snooze]').addEventListener('click', () => remSnooze(r.id, 10));
  b.querySelector('[data-x=close]').addEventListener('click', closeRemBanner);
  b.querySelector('div').addEventListener('click', () => { remSeg = 'due'; showTab('remind'); });
}
// ----- phone push (rings even when the app is closed) -----
const PUSH_FN = 'https://txueuktoagvcidwdxjxe.supabase.co/functions/v1/push';
const pushSupported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const b64 = (s) => { const p = '='.repeat((4 - (s.length % 4)) % 4); const raw = atob((s + p).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from([...raw].map((c) => c.charCodeAt(0))); };
async function pushIsOn() { if (!pushSupported() || Notification.permission !== 'granted') return false; const reg = await navigator.serviceWorker.getRegistration(); return !!(await reg?.pushManager.getSubscription()); }
async function savePushSub(sub) {
  const j = sub.toJSON();
  const { data, error } = await supabase.rpc('push_register', { p_endpoint: j.endpoint, p_p256dh: j.keys.p256dh, p_auth: j.keys.auth, p_device: navigator.userAgent.slice(0, 200) });
  return !error && data?.ok;
}
async function turnOnPush() {
  if (!pushSupported()) { toast('यह फ़ोन/ब्राउज़र सूचना नहीं दिखा सकता। iPhone पर पहले ऐप को होम स्क्रीन पर डालें।'); return; }
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') { toast('सूचना की अनुमति नहीं मिली — फ़ोन की सेटिंग में Chrome/ऐप के लिए Notifications चालू करें'); showPushStatus(); return; }
  try {
    const r = await fetch(PUSH_FN, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"key":true}' }); const k = await r.json();
    const reg = await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64(k.key) });
    if (!(await savePushSub(sub))) { toast('सेव नहीं हुआ, फिर कोशिश करें'); return; }
    const { data: { session } } = await supabase.auth.getSession();
    await fetch(PUSH_FN, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + session.access_token }, body: '{"test":true}' });
    toast('✅ चालू — एक टेस्ट सूचना आ रही है');
  } catch (e) { toast('चालू नहीं हुआ: ' + (e?.message || e)); }
  showPushStatus();
}
async function showPushStatus() {
  const box = $('#rem-notify-hint'); if (!box) return;
  if (!pushSupported()) { box.innerHTML = '📵 इस ब्राउज़र में फ़ोन सूचना नहीं चलती। iPhone पर: Safari → शेयर → “Add to Home Screen”, फिर ऐप वहीं से खोलें। <span class="en">This browser can’t show phone notifications. On iPhone, add the app to the Home Screen first and open it from there.</span>'; return; }
  if (await pushIsOn()) { box.innerHTML = '✅ <b>इस फ़ोन पर रिमाइंडर चालू हैं</b> — ऐप बंद होने पर भी बजेंगे। <span class="en">Phone notifications are on: reminders and new work ring even when the app is closed.</span>'; return; }
  box.innerHTML = `<div class="card" style="border:2px solid var(--gold)"><b>🔔 ऐप बंद होने पर भी रिमाइंडर बजे?</b><br><span class="en">Ring reminders even when the app is closed?</span>
    <button type="button" class="btn btn-main btn-big" id="push-on">🔔 इस फ़ोन पर रिमाइंडर चालू करें<small>Turn on phone notifications</small></button>
    ${Notification.permission === 'denied' ? '<p class="hint">⚠️ पहले मना किया गया था — फ़ोन की Settings → Apps → Chrome → Notifications चालू करें। <span class="en">Notifications were blocked; allow them in phone settings first.</span></p>' : ''}</div>`;
  $('#push-on').addEventListener('click', turnOnPush);
}
// keep this phone linked to whoever is logged in (e.g. after logging in as a different person)
async function refreshPushSub() { try { if (!(await pushIsOn())) return; const reg = await navigator.serviceWorker.getRegistration(); const sub = await reg.pushManager.getSubscription(); if (sub) await savePushSub(sub); } catch { /* ignore */ } }
function startReminderWatch() { refreshPushSub(); if (remTimer) return; checkReminders(); remTimer = setInterval(checkReminders, 60e3); document.addEventListener('visibilitychange', () => { if (!document.hidden) checkReminders(); }); }


// ---------- after verifying: make the bill, email it, share on WhatsApp ----------
function billWaLink(o, invoice) {
  const text = buildBillGreetingText({ customerName: o.customer_name || o.name || '', docNo: invoice || o.order_number || '' });
  const d = validPhone10(o.phone);
  return d ? `https://wa.me/91${d}?text=${encodeURIComponent(text)}` : `https://wa.me/?text=${encodeURIComponent(text)}`;
}
async function showVerifiedCard(orderId, d) {
  const box = $('#recv-done');
  const { data: o } = await supabase.rpc('staff_order_detail', { p_order: orderId });
  const bal = Math.max(0, Number(o.total) - Number(o.paid));
  const { data: bill } = await supabase.from('bill_requests').select('invoice_number').eq('order_id', orderId).eq('request_status', 'approved').maybeSingle();
  const inv = bill?.invoice_number || d.invoice_number || '';
  const order = { ...o, customer_name: o.name };
  box.hidden = false;
  box.innerHTML = `<div class="card" style="background:#DCFCE7;border:2px solid #15803D">
    <h2>✅ भुगतान वेरिफ़ाई हो गया <small class="en">Payment verified</small></h2>
    <p>${esc(o.name)} · #${esc(o.order_number)}<br>कुल / Total ${rupee(o.total)} · मिला / Paid <b>${rupee(o.paid)}</b> · बाक़ी / Balance <b>${rupee(bal)}</b></p>
    <p class="hint">🧾 रसीद ईमेल हो रही है${o.email ? ` — ग्राहक (${esc(o.email)}) और कंपनी को` : ' — कंपनी को (ग्राहक का ईमेल नहीं है)'}। <span class="en">Receipt is being emailed.</span></p>
    <div class="row-btns" id="recv-bill-btns">
      ${inv ? `<span class="pill ok">🧾 ${esc(inv)} ✓</span>` : bal <= 0.009 ? `<button type="button" class="btn btn-main btn-big" id="recv-genbill">🧾 बिल बनाएँ और ईमेल करें<small>Make &amp; email bill — customer + company</small></button>` : `<span class="pill warn">🔒 पूरा भुगतान होने पर बिल बनेगा (${rupee(bal)} बाक़ी)<small class="en">Bill unlocks once full payment is done</small></span>`}
      ${inv ? `<button type="button" class="btn btn-main" id="recv-pdf">📄 बिल PDF भेजें<small>Share PDF</small></button><a class="btn btn-soft" href="${billWaLink(order, inv, bal)}" target="_blank" rel="noopener">💬 WhatsApp पर बिल भेजें<small>Share bill on WhatsApp</small></a>` : ''}
      ${bal > 0.009 ? `<a class="btn btn-soft" href="${reminderLink(order, shopUpi || '')}" target="_blank" rel="noopener">💬 बाक़ी की याद<small>Balance reminder</small></a>` : ''}
    </div>
    <button type="button" class="btn btn-soft" id="recv-next">➕ अगला भुगतान<small>Next payment</small></button></div>`;
  box.scrollIntoView({ behavior: 'smooth', block: 'center' });
  $('#recv-next').addEventListener('click', () => { box.hidden = true; box.innerHTML = ''; msg('#recv-msg', ''); loadRecv(); window.scrollTo({ top: 0 }); });
  $('#recv-genbill')?.addEventListener('click', async (ev) => {
    const b = ev.target.closest('button'); b.disabled = true;
    const { data: r, error: e } = await supabase.rpc('generate_bill', { p_order: orderId });
    if (e || !r?.ok) { b.disabled = false; toast(e ? friendly(e) : r.message); return; }
    toast(`🧾 बिल ${r.invoice_number} बना — ईमेल जा रहा है`);
    $('#recv-bill-btns').innerHTML = `<span class="pill ok">🧾 ${esc(r.invoice_number)} ✓ 📧</span>
      <button type="button" class="btn btn-main btn-big" id="recv-pdf">📄 बिल PDF भेजें<small>Share PDF</small></button>
      <a class="btn btn-soft" href="${billWaLink(order, r.invoice_number, bal)}" target="_blank" rel="noopener">💬 WhatsApp पर बिल भेजें<small>Share bill on WhatsApp</small></a>
      ${bal > 0.009 ? `<a class="btn btn-soft" href="${reminderLink(order, shopUpi || '')}" target="_blank" rel="noopener">💬 बाक़ी की याद<small>Balance reminder</small></a>` : ''}`;
    $('#recv-pdf').addEventListener('click', (e2) => shareBillPdf(orderId, o.name, r.invoice_number, e2.target.closest('button')));
  });
  $('#recv-pdf')?.addEventListener('click', (e2) => shareBillPdf(orderId, o.name, inv, e2.target.closest('button')));
}

// ---------- referral (admin, MD, senior carpenter): own code, share link, rewards ----------
const REF_KIND = { earned: '✅ इनाम मिला', used_on_bill: '🧾 बिल में लगा', paid_cash: '💵 नकद मिला', reversed: '↩️ इनाम वापस', refund: '↩️ बिल से इनाम लौटा' };
async function loadRefer() {
  const box = $('#ref-box');
  const { data: r, error } = await supabase.rpc('my_referral');
  if (error || !r) { box.innerHTML = `<div class="empty">${esc(error ? friendly(error) : 'कोड नहीं बना')}</div>`; return; }
  const link = `${location.origin}/refer.html?code=${encodeURIComponent(r.code)}`;
  const share = `नमस्ते 🙏 रुद्र फ़र्नीचर मार्ट (जौनपुर) से ₹5,000 या ज़्यादा की ख़रीद पर ₹500 की छूट पाएँ! बिल बनवाते समय मेरा कोड बताएँ: ${r.code}\n${link}`;
  const ST = (x) => x.status === 'qualified' ? `<span class="pill ok">✅ इनाम ${rupee(x.reward)}</span>` : x.status === 'cancelled' ? '<span class="pill">❌ रद्द</span>' : '<span class="pill warn">⏳ पूरा भुगतान बाक़ी</span>';
  box.innerHTML = `<div class="card ref-card">
      <p class="hint">आपका रेफ़रल कोड <small class="en">Your referral code</small></p>
      <p class="ref-code">${esc(r.code)}</p>
      <div class="row-btns"><a class="btn btn-main" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(share)}">💬 WhatsApp पर भेजें<small>Share on WhatsApp</small></a>
        <button type="button" class="btn btn-soft" id="ref-copy">📋 लिंक कॉपी<small>Copy link</small></button></div>
      <p class="hint">नए ग्राहक को ₹5,000+ के बिल पर <b>₹500 छूट</b>। ग्राहक का पूरा भुगतान होते ही आपको इनाम: 1–2 रेफ़रल पर ₹500, 3–5 पर ₹750, 6 से आगे ₹1,000 हर एक।<span class="en">New customer gets ₹500 off a ₹5,000+ bill. You earn ₹500 (1–2), ₹750 (3–5), ₹1,000 (6+) once their order is fully paid.</span></p>
    </div>
    <div class="ref-stats">
      <span class="big">बाक़ी इनाम<small>Balance</small><b>${rupee(r.balance)}</b></span>
      <span>कमाया<small>Earned</small><b>${rupee(r.earned)}</b></span>
      <span>बिल में लगा<small>Used on bills</small><b>${rupee(r.used)}</b></span>
      <span>नकद मिला<small>Paid in cash</small><b>${rupee(r.paid)}</b></span>
      <span>पूरे रेफ़रल<small>Done</small><b>${r.qualified}</b></span>
      <span>अगला इनाम<small>Next reward</small><b>${rupee(r.next_reward)}</b></span>
    </div>
    <p class="hint">💵 इनाम नकद लेने के लिए एडमिन से कहें, या अपनी ख़रीद के बिल में लगवाएँ${r.phone ? ` (आपका मोबाइल ${esc(r.phone)} बिल पर लिखा हो)` : ' — इसके लिए एडमिन आपके खाते में मोबाइल नंबर जोड़ दें'}। <span class="en">Ask the admin for cash, or use it on your own bill${r.phone ? ` (bill mobile ${esc(r.phone)})` : ''}.</span></p>
    <h2 class="sub">🙋 मेरे रेफ़रल <small class="en">My referrals</small></h2>
    <div class="list">${(r.referrals || []).length ? r.referrals.map((x) => `<div class="item"><div class="item-top"><div><div class="item-name">${esc(x.friend || 'ग्राहक')}</div>
        <div class="item-sub">${new Date(x.date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}${x.order_number ? ' · #' + esc(x.order_number) : ''}${x.order_total ? ' · ' + rupee(x.order_total) : ''}${x.seq ? ' · रेफ़रल #' + x.seq : ''}</div></div>${ST(x)}</div></div>`).join('')
      : '<div class="empty">अभी कोई रेफ़रल नहीं। ऊपर से अपना कोड भेजें।<br><small>No referrals yet — share your code.</small></div>'}</div>
    ${(r.ledger || []).length ? `<h2 class="sub">📒 इनाम का हिसाब <small class="en">Reward history</small></h2><div class="list">${r.ledger.map((l) => `<div class="item"><div class="item-top"><div><div class="item-name">${REF_KIND[l.kind] || esc(l.kind)}</div>
        <div class="item-sub">${new Date(l.date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}${l.order_number ? ' · #' + esc(l.order_number) : ''}${l.note ? ' · ' + esc(l.note) : ''}</div></div><b class="${l.amount > 0 ? 'in' : 'out'}">${l.amount > 0 ? '+' : '−'}${rupee(Math.abs(l.amount))}</b></div></div>`).join('')}</div>` : ''}`;
  $('#ref-copy').addEventListener('click', async () => { try { await navigator.clipboard.writeText(link); toast('📋 लिंक कॉपी हो गया'); } catch { prompt('लिंक कॉपी करें / Copy link', link); } });
}
$('#ref-refresh').addEventListener('click', loadRefer);

// ---------- inventory: A/B/C stock, stock in / used, buy list, recipes ----------
// A = essential + urgent · B = essential, not urgent · C = not essential, not urgent
const INV_CAT = { wood: '🪵', ply: '🟫', hardware: '🔩', polish: '🎨', foam: '🧵', glass: '🪟', accessory: '✨', other: '📦' };
const INV_ABC = { A: ['🔴 A — ज़रूरी और जल्दी', 'Essential & urgent'], B: ['🟠 B — ज़रूरी, जल्दी नहीं', 'Essential, not urgent'], C: ['🟢 C — ज़रूरी नहीं, जल्दी नहीं', 'Not essential, not urgent'] };
const INV_KIND = { in: ['⬇️ आया', 'In'], use: ['⬆️ लगा', 'Used'], waste: ['🗑️ ख़राब', 'Waste'], adjust: ['⚖️ गिनती ठीक', 'Correction'] };
const qn = (n) => { const v = Math.round((Number(n) || 0) * 100) / 100; return v.toLocaleString('en-IN', { maximumFractionDigits: 2 }); };
let inv = null, invSeg = null, invKind = 'in', invMode = 'cash', invLogFrom = '', invLogTo = '', invLogItem = '', invRecipes = [];
const canInv = () => myRole !== 'senior_carpenter';
async function loadInv() {
  if (!invSeg) invSeg = canInv() ? 'buy' : 'stock';
  const { data, error } = await supabase.rpc('inv_overview');
  if (error) { $('#inv-body').innerHTML = `<div class="empty">${esc(friendly(error))}</div>`; return; }
  inv = data; invBadges(); invFillSelects(); renderInv();
}
function invBuyItems() { return (inv?.items || []).filter((i) => i.status !== 'ok'); }
function invBadges() {
  const n = invBuyItems().length;
  [['#c-ibuy'], ['#side-inv-n'], ['#qa-inv']].forEach(([s]) => { const e = $(s); if (e) { e.textContent = n || ''; e.hidden = !n; } });
}
function invStatusPill(i) {
  return i.status === 'now' ? '<span class="pill bad">🚨 अभी मँगाएँ<small>Buy now</small></span>' : i.status === 'soon' ? '<span class="pill warn">⏳ जल्दी मँगाएँ<small>Buy soon</small></span>' : '<span class="pill ok">✓ ठीक</span>';
}
function invFillSelects() {
  const f = $('#inv-move-form'); const cur = f.item.value;
  f.item.innerHTML = '<option value="">— सामान चुनें / choose —</option>' + ['A', 'B', 'C'].map((g) => {
    const its = inv.items.filter((i) => i.abc === g); if (!its.length) return '';
    return `<optgroup label="${INV_ABC[g][0]}">${its.map((i) => `<option value="${i.id}">${INV_CAT[i.category] || ''} ${esc(i.name)} (${qn(i.stock)} ${esc(i.unit)})</option>`).join('')}</optgroup>`;
  }).join('');
  f.item.value = cur;
  const oc = f.order.value;
  f.order.innerHTML = '<option value="">— कोई नहीं / none —</option>' + (inv.open_orders || []).map((o) => `<option value="${o.id}">#${esc(o.order_number)} · ${esc(o.name)} — ${esc(o.items || '')}</option>`).join('');
  f.order.value = oc;
}
let invPlus = null;
const getInvPlus = () => invPlus || (invPlus = createInventoryPlus({
  supabase, $, esc, rupee, toast, friendly, isOwner, todayISO, hiDate, qn,
  getInv: () => inv, reloadInv: loadInv,
  setSeg: (seg, opts) => { invSeg = seg; invCloseForms(); renderInv(opts); },
}));
function renderInv(opts = {}) {
  document.querySelectorAll('#inv-seg [data-iseg]').forEach((b) => b.classList.toggle('is-on', b.dataset.iseg === invSeg));
  const box = $('#inv-body');
  $('.inv-actions').hidden = ['show', 'sup', 'count'].includes(invSeg);
  if (invSeg === 'show') return getInvPlus().renderShowroom(box);
  if (invSeg === 'sup') return getInvPlus().renderSuppliers(box, opts);
  if (invSeg === 'count') return getInvPlus().renderCount(box);
  if (!inv.items.length && invSeg !== 'log' && invSeg !== 'recipe') {
    box.innerHTML = `<div class="empty">अभी कोई सामान नहीं जोड़ा। ${canInv() ? 'ऊपर “➕ नया सामान” से प्लाई, लकड़ी, कब्ज़े, पॉलिश, फोम जैसे सारे माल जोड़ें।' : 'एडमिन/MD से सामान जुड़वाएँ।'}<br><small>No inventory items yet.</small></div>`; return;
  }
  if (invSeg === 'buy') return renderInvBuy(box);
  if (invSeg === 'stock') return renderInvStock(box);
  if (invSeg === 'log') return renderInvLog(box);
  if (invSeg === 'recipe') return renderInvRecipes(box);
}
function renderInvBuy(box) {
  const list = invBuyItems();
  if (!list.length) { box.innerHTML = '<div class="empty">✅ अभी कुछ ख़रीदना नहीं है — सारा माल काफ़ी है।<br><small>Nothing to buy right now.</small></div>'; return; }
  const total = list.reduce((t, i) => t + (Number(i.est_cost) || 0), 0);
  const text = `🛒 ख़रीद सूची — रुद्र फ़र्नीचर मार्ट (${hiDate(todayISO())})\n` + ['A', 'B', 'C'].map((g) => { const its = list.filter((i) => i.abc === g); return its.length ? `\n${g}:\n` + its.map((i) => `• ${i.name} — ${qn(i.suggest)} ${i.unit}${i.est_cost ? ` (~${rupee(i.est_cost)})` : ''}${i.supplier ? ` · ${i.supplier}` : ''}`).join('\n') : ''; }).join('') + `\n\nकुल अनुमान: ${rupee(total)}`;
  box.innerHTML = `<div class="card inv-total"><p>कुल अनुमानित ख़र्च <small class="en">Estimated cost of everything to buy</small></p><b>${rupee(total)}</b>
      <div class="row-btns"><a class="btn btn-soft small" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(text)}">💬 सूची भेजें<small>Share list</small></a><button type="button" class="btn btn-soft small" id="inv-copy">📋 कॉपी<small>Copy</small></button></div>
      <p class="hint">🚨 अभी = ऑर्डर के लिए माल कम है या ख़त्म · ⏳ जल्दी = आने के दिनों में कम से कम से नीचे चला जाएगा। मात्रा में चल रहे ऑर्डर, रोज़ की खपत और आने के दिन जुड़े हैं। <span class="en">Quantity covers open orders, daily use during delivery days and the minimum stock.</span></p></div>
    ${['A', 'B', 'C'].map((g) => { const its = list.filter((i) => i.abc === g); if (!its.length) return '';
      return `<h2 class="sub inv-g inv-g${g}">${INV_ABC[g][0]} <small class="en">${INV_ABC[g][1]} · ~${rupee(its.reduce((t, i) => t + (Number(i.est_cost) || 0), 0))}</small></h2>
      <div class="list">${its.map((i, idx) => `<div class="item inv-item ${i.status}"><div class="item-top"><div><div class="item-name"><span class="row-sno">${idx + 1}</span>${INV_CAT[i.category] || ''} ${esc(i.name)}</div>
          <div class="item-sub">स्टॉक ${qn(i.stock)} ${esc(i.unit)}${Number(i.reserved) ? ` · ऑर्डर के लिए ${qn(i.reserved)}` : ''} · कम से कम ${qn(i.min_stock)}${Number(i.avg_daily) ? ` · रोज़ ~${qn(i.avg_daily)}` : ''} · ${i.lead_days} दिन में आता</div>
          <div class="item-sub"><b>मँगाएँ ${qn(i.suggest)} ${esc(i.unit)}</b>${i.est_cost ? ` · ~${rupee(i.est_cost)} (₹${qn(i.unit_cost)}/${esc(i.unit)})` : ''}${i.supplier ? ` · 🏪 ${esc(i.supplier)}` : ''}</div></div>${invStatusPill(i)}</div>
        <div class="row-btns"><button type="button" class="btn btn-main small" data-invin="${i.id}">⬇️ माल आ गया<small>Received</small></button></div></div>`).join('')}</div>`; }).join('')}`;
  $('#inv-copy').addEventListener('click', async () => { try { await navigator.clipboard.writeText(text); toast('📋 सूची कॉपी हो गई'); } catch { prompt('Copy', text); } });
  box.querySelectorAll('[data-invin]').forEach((b) => b.addEventListener('click', () => { const i = inv.items.find((x) => x.id === b.dataset.invin); openInvMove('in', i.id, i.suggest); }));
}
function renderInvStock(box) {
  box.innerHTML = `${inv.stock_value != null ? `<p class="hint">स्टॉक की कुल क़ीमत ~${rupee(inv.stock_value)} <span class="en">Stock value</span></p>` : ''}
    ${['A', 'B', 'C'].map((g) => { const its = inv.items.filter((i) => i.abc === g); if (!its.length) return '';
      return `<h2 class="sub inv-g inv-g${g}">${INV_ABC[g][0]} <small class="en">${INV_ABC[g][1]} · ${its.length}</small></h2><div class="list">${its.map((i, idx) => {
        const pct = Math.max(4, Math.min(100, (Number(i.stock) / Math.max(Number(i.min_stock) * 2, Number(i.reserved) + Number(i.min_stock), 1)) * 100));
        return `<div class="item inv-item ${i.status}"><div class="item-top"><div><div class="item-name"><span class="row-sno">${idx + 1}</span>${INV_CAT[i.category] || ''} ${esc(i.name)}</div>
          <div class="item-sub"><b>${qn(i.stock)} ${esc(i.unit)}</b>${Number(i.reserved) ? ` · ऑर्डर के लिए ${qn(i.reserved)} · बचा ${qn(i.available)}` : ''}${Number(i.avg_daily) ? ` · रोज़ ~${qn(i.avg_daily)}${i.days_left != null ? ` · ~${qn(i.days_left)} दिन चलेगा` : ''}` : ''}</div>
          ${i.abc_hint && i.abc_hint !== i.abc ? `<div class="item-sub">💡 पिछले 90 दिन की खपत से सुझाव: ग्रुप ${i.abc_hint} <span class="en">(suggested by usage value)</span></div>` : ''}</div>${invStatusPill(i)}</div>
          <div class="inv-bar"><i style="width:${pct}%"></i><em style="left:${Math.min(100, (Number(i.min_stock) / Math.max(Number(i.min_stock) * 2, Number(i.reserved) + Number(i.min_stock), 1)) * 100)}%"></em></div>
          <div class="row-btns">${canInv() ? `<button type="button" class="btn btn-soft small" data-sin="${i.id}">⬇️ आया<small>In</small></button>` : ''}<button type="button" class="btn btn-soft small" data-suse="${i.id}">⬆️ लगा<small>Used</small></button>
            <button type="button" class="btn btn-soft small" data-shist="${i.id}">📒 हिसाब<small>History</small></button>${canInv() ? `<button type="button" class="btn btn-soft small" data-sedit="${i.id}">✏️<small>बदलें</small></button>` : ''}</div></div>`; }).join('')}</div>`; }).join('')}`;
  box.querySelectorAll('[data-sin]').forEach((b) => b.addEventListener('click', () => openInvMove('in', b.dataset.sin)));
  box.querySelectorAll('[data-suse]').forEach((b) => b.addEventListener('click', () => openInvMove('use', b.dataset.suse)));
  box.querySelectorAll('[data-shist]').forEach((b) => b.addEventListener('click', () => { invLogItem = b.dataset.shist; invSeg = 'log'; renderInv(); }));
  box.querySelectorAll('[data-sedit]').forEach((b) => b.addEventListener('click', () => openInvItem(inv.items.find((x) => x.id === b.dataset.sedit))));
}
async function renderInvLog(box) {
  if (!invLogFrom) { const d = new Date(); d.setDate(d.getDate() - 6); invLogFrom = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; invLogTo = todayISO(); }
  box.innerHTML = `<div class="card inv-filter"><div class="inv-2"><label>से <small>From</small><input type="date" id="il-from" value="${invLogFrom}" max="${todayISO()}"></label><label>तक <small>To</small><input type="date" id="il-to" value="${invLogTo}" max="${todayISO()}"></label></div>
      <label>सामान <small>Item</small><select id="il-item" class="recv-select"><option value="">सारा सामान / all items</option>${inv.items.map((i) => `<option value="${i.id}" ${i.id === invLogItem ? 'selected' : ''}>${esc(i.name)}</option>`).join('')}</select></label></div>
    <div id="il-sum"></div><div class="list" id="il-list"><div class="empty">⏳</div></div>`;
  const reload = () => { invLogFrom = $('#il-from').value; invLogTo = $('#il-to').value; invLogItem = $('#il-item').value; renderInvLog(box); };
  ['#il-from', '#il-to', '#il-item'].forEach((s) => $(s).addEventListener('change', reload));
  const { data, error } = await supabase.rpc('inv_history', { p_item: invLogItem || null, p_from: invLogFrom || null, p_to: invLogTo || null, p_limit: 500 });
  if (error) { $('#il-list').innerHTML = `<div class="empty">${esc(friendly(error))}</div>`; return; }
  const rows = data || [];
  const sum = {}; rows.forEach((m) => { const s = sum[m.item_id] || (sum[m.item_id] = { name: m.item, unit: m.unit, in: 0, out: 0, val: 0 }); if (m.delta > 0) s.in += Number(m.delta); else s.out += -Number(m.delta); if (m.kind === 'in') s.val += Number(m.value) || 0; });
  const ss = Object.values(sum);
  $('#il-sum').innerHTML = ss.length ? `<div class="card"><h2 class="sub">कुल <small class="en">Totals for these dates</small></h2>${ss.map((s) => `<p class="inv-sumrow"><span>${esc(s.name)}</span><span class="in">+${qn(s.in)}</span><span class="out">−${qn(s.out)}</span><small>${esc(s.unit)}</small></p>`).join('')}
      ${canInv() ? `<p class="hint">ख़रीद का कुल: ${rupee(ss.reduce((t, s) => t + s.val, 0))} <span class="en">Purchases value</span></p>` : ''}</div>` : '';
  $('#il-list').innerHTML = rows.length ? rows.map((m, idx) => `<div class="item"><div class="item-top"><div><div class="item-name"><span class="row-sno sm">${idx + 1}</span>${INV_KIND[m.kind][0]} · ${esc(m.item)}</div>
      <div class="item-sub">${hiDate(m.date)}${m.order_number ? ' · #' + esc(m.order_number) : ''}${m.by ? ' · ' + esc(m.by) : ''}${m.note ? ' · ' + esc(m.note) : ''}${m.cash ? ' · 💰 हिसाब में' : ''}</div></div>
      <div class="inv-delta"><b class="${m.delta > 0 ? 'in' : 'out'}">${m.delta > 0 ? '+' : '−'}${qn(Math.abs(m.delta))} ${esc(m.unit)}</b>${m.value ? `<small>${rupee(m.value)}</small>` : ''}</div></div>
      ${m.mine || isOwner() ? `<div class="row-btns"><button type="button" class="btn btn-soft small" data-undo="${m.id}">↩️ ग़लत था, हटाएँ<small>Undo</small></button></div>` : ''}</div>`).join('')
    : '<div class="empty">इन तारीख़ों में कुछ दर्ज नहीं।<br><small>Nothing logged for these dates.</small></div>';
  $('#il-list').querySelectorAll('[data-undo]').forEach((b) => b.addEventListener('click', async () => {
    if (!confirm('यह एंट्री हटाएँ? स्टॉक वापस ठीक हो जाएगा।\nUndo this entry?')) return;
    const { data: r, error: e } = await supabase.rpc('inv_move_undo', { p_id: Number(b.dataset.undo) });
    if (e || !r?.ok) { toast(e ? friendly(e) : r.message); return; } toast('↩️ हटा दिया'); await loadInv();
  }));
}
async function renderInvRecipes(box) {
  const { data, error } = await supabase.rpc('inv_recipes_list');
  if (error) { box.innerHTML = `<div class="empty">${esc(friendly(error))}</div>`; return; }
  invRecipes = data || [];
  box.innerHTML = `<p class="hint">हर फ़र्नीचर में कितना माल लगता है, यहाँ लिखें। नया ऑर्डर आते ही उतना माल उस ऑर्डर के लिए गिना जाता है और कम हो तो 🔔 याद आती है — अंदाज़े के ख़र्च के साथ। <span class="en">Set what each furniture type uses; new orders reserve it and raise buy alerts with estimated cost.</span></p>
    <button type="button" class="btn btn-main" id="inv-recipe-new">➕ नया फ़र्नीचर जोड़ें<small>New recipe</small></button>
    <div class="list">${invRecipes.length ? invRecipes.map((r, k) => `<div class="item ${r.is_active ? '' : 'off'}"><div class="item-top"><div><div class="item-name"><span class="row-sno">${k + 1}</span>🧩 ${esc(r.name)}</div>
        <div class="item-sub">🔎 ${r.keywords.map(esc).join(', ')}</div>
        <div class="item-sub">${r.lines.map((l) => `${esc(l.item)} ${qn(l.qty)} ${esc(l.unit)}`).join(' · ')}</div></div><button type="button" class="btn btn-soft small" data-redit="${k}">✏️<small>बदलें</small></button></div></div>`).join('')
      : '<div class="empty">अभी कुछ नहीं। जैसे: “डबल बेड” — पहचान शब्द “पलंग, बेड” — प्लाई 40 sqft, कब्ज़ा 8, पॉलिश 2 L।</div>'}</div>`;
  $('#inv-recipe-new').addEventListener('click', () => openInvRecipe());
  box.querySelectorAll('[data-redit]').forEach((b) => b.addEventListener('click', () => openInvRecipe(invRecipes[b.dataset.redit])));
}

// ----- forms -----
function invCloseForms() { document.querySelectorAll('.inv-form').forEach((f) => { f.hidden = true; }); }
function setInvKind(k) {
  if (!canInv() && (k === 'in' || k === 'adjust')) k = 'use';
  invKind = k; $('#inv-kind').querySelectorAll('[data-kind]').forEach((b) => b.classList.toggle('is-on', b.dataset.kind === k));
  $('#inv-move-title').innerHTML = { in: '⬇️ माल आया <small class="en">Stock in (purchase)</small>', use: '⬆️ माल लगा <small class="en">Material used</small>', waste: '🗑️ माल ख़राब हुआ <small class="en">Wasted / damaged</small>', adjust: '⚖️ गिनती ठीक करें <small class="en">Stock correction (+ or −)</small>' }[k];
  $('#inv-cost-row').hidden = k !== 'in' || !canInv(); $('#inv-cash-row').hidden = k !== 'in' || !canInv(); $('#inv-order-row').hidden = k !== 'use';
  $('#inv-move-form').cash.checked = false; $('#inv-mode').hidden = true;
  $('#inv-qty-label').innerHTML = k === 'adjust' ? 'कितना जोड़ें/घटाएँ <small>+ to add, − to reduce</small>' : 'कितना <small>Quantity</small>';
  invMoveInfo();
}
function invMoveInfo() {
  const f = $('#inv-move-form'); const i = inv?.items.find((x) => x.id === f.item.value);
  $('#inv-move-stock').innerHTML = i ? `अभी स्टॉक: <b>${qn(i.stock)} ${esc(i.unit)}</b>${Number(i.reserved) ? ` · ऑर्डर के लिए ${qn(i.reserved)}` : ''} ${invStatusPill(i)}` : '';
  if (i && invKind === 'in' && !f.cost.value && i.unit_cost) f.cost.value = i.unit_cost;
  const q = Number(f.qty.value) || 0, c = Number(f.cost.value) || 0;
  $('#inv-move-total').textContent = invKind === 'in' && q > 0 && c > 0 ? `कुल ${rupee(q * c)} · Total` : '';
}
function openInvMove(kind, itemId, qty) {
  invCloseForms(); const f = $('#inv-move-form'); f.reset(); f.date.value = todayISO(); f.date.max = todayISO(); msg('#inv-move-msg', '');
  if (itemId) f.item.value = itemId; if (qty) f.qty.value = qty;
  setInvKind(kind); f.hidden = false; f.scrollIntoView({ behavior: 'smooth', block: 'start' }); (itemId ? f.qty : f.item).focus();
}
$('#inv-kind').querySelectorAll('[data-kind]').forEach((b) => b.addEventListener('click', () => setInvKind(b.dataset.kind)));
$('#inv-mode').querySelectorAll('[data-mode]').forEach((b) => b.addEventListener('click', () => { invMode = b.dataset.mode; $('#inv-mode').querySelectorAll('[data-mode]').forEach((x) => x.classList.toggle('is-on', x === b)); }));
['item', 'qty', 'cost'].forEach((n) => $('#inv-move-form')[n].addEventListener('input', invMoveInfo));
$('#inv-move-form').item.addEventListener('change', () => { $('#inv-move-form').cost.value = ''; invMoveInfo(); });
$('#inv-move-form').cash.addEventListener('change', (e) => { $('#inv-mode').hidden = !e.target.checked; });
$('#inv-move-form').addEventListener('submit', async (e) => {
  e.preventDefault(); const f = e.target;
  if (!f.item.value) { msg('#inv-move-msg', 'सामान चुनें। / Choose the item.'); f.item.focus(); return; }
  const q = Number(f.qty.value);
  if (!q || (invKind !== 'adjust' && q < 0)) { msg('#inv-move-msg', 'मात्रा लिखें। / Enter the quantity.'); f.qty.focus(); return; }
  if (f.cash.checked && !(Number(f.cost.value) > 0)) { msg('#inv-move-msg', 'हिसाब में लिखने के लिए दाम लिखें। / Enter the price to add it to the cash book.'); f.cost.focus(); return; }
  const btn = f.querySelector('[type=submit]'); btn.disabled = true;
  const { data, error } = await supabase.rpc('inv_move', { p_item: f.item.value, p_kind: invKind, p_qty: q, p_unit_cost: Number(f.cost.value) || null, p_order: (invKind === 'use' && f.order.value) || null, p_note: f.note.value.trim() || null, p_date: f.date.value || null, p_cash: f.cash.checked, p_mode: invMode });
  btn.disabled = false;
  if (error || !data?.ok) { msg('#inv-move-msg', error ? friendly(error) : data.message); return; }
  const i = inv.items.find((x) => x.id === f.item.value);
  toast(`✅ ${i?.name || ''}: अब ${qn(data.stock)} ${i?.unit || ''}${data.cash ? ' · हिसाब में जुड़ा' : ''}`);
  const keep = invKind; f.hidden = true; await loadInv();
  if (keep === 'use' && myRole === 'senior_carpenter') openInvMove('use');
});
function openInvItem(i) {
  invCloseForms(); const f = $('#inv-item-form'); f.reset(); msg('#inv-item-msg', '');
  f.id.value = i?.id || ''; $('#inv-item-title').innerHTML = i ? `✏️ ${esc(i.name)} <small class="en">Edit item</small>` : '➕ नया सामान <small class="en">New inventory item</small>';
  $('#inv-opening-row').hidden = !!i; $('#inv-active-row').hidden = !i;
  if (i) {
    f.name.value = i.name; f.category.value = i.category; f.unit.value = i.unit; f.querySelector(`[name=abc][value=${i.abc}]`).checked = true;
    f.min_stock.value = i.min_stock; f.reorder_qty.value = i.reorder_qty; f.unit_cost.value = i.unit_cost ?? ''; f.lead_days.value = i.lead_days; f.supplier.value = i.supplier || ''; f.note.value = i.note || ''; f.active.checked = true;
  } else { f.lead_days.value = 3; f.unit.value = 'pcs'; }
  $('#inv-abc-hint').textContent = i?.abc_hint ? `💡 पिछले 90 दिन की खपत के हिसाब से सुझाव: ग्रुप ${i.abc_hint} · Suggested by 90-day usage value: ${i.abc_hint}` : '🔔 A और B का माल कम होते ही याद आती है; C की सिर्फ़ ख़त्म होने/ऑर्डर के लिए कम पड़ने पर। · A and B alert early; C only when it runs out.';
  f.hidden = false; f.scrollIntoView({ behavior: 'smooth', block: 'start' }); f.name.focus();
}
$('#inv-new-item').addEventListener('click', () => openInvItem());
$('#inv-item-form').addEventListener('submit', async (e) => {
  e.preventDefault(); const f = e.target;
  if (!f.name.value.trim()) { msg('#inv-item-msg', 'सामान का नाम लिखें। / Enter the name.'); f.name.focus(); return; }
  const p = { id: f.id.value || null, name: f.name.value.trim(), category: f.category.value, unit: f.unit.value.trim() || 'pcs', abc: f.querySelector('[name=abc]:checked')?.value || 'B',
    min_stock: f.min_stock.value, reorder_qty: f.reorder_qty.value, unit_cost: f.unit_cost.value, lead_days: f.lead_days.value, supplier: f.supplier.value.trim(), note: f.note.value.trim(),
    opening: f.id.value ? null : f.opening.value, is_active: f.id.value ? f.active.checked : true };
  const { data, error } = await supabase.rpc('inv_item_save', { p });
  if (error || !data?.ok) { msg('#inv-item-msg', error ? friendly(error) : data.message); return; }
  toast('✅ सामान सेव'); f.hidden = true; invSeg = 'stock'; loadInv();
});
function invRecipeLine(l = {}) {
  const d = document.createElement('div'); d.className = 'inv-rline';
  d.innerHTML = `<select class="recv-select" data-f="item"><option value="">— माल चुनें / material —</option>${inv.items.map((i) => `<option value="${i.id}" ${i.id === l.item_id ? 'selected' : ''}>${esc(i.name)} (${esc(i.unit)})</option>`).join('')}</select>
    <input data-f="qty" type="number" inputmode="decimal" min="0" step="any" placeholder="कितना / qty per piece" value="${l.qty ?? ''}"><button type="button" class="rm" aria-label="हटाएँ">✖</button>`;
  d.querySelector('.rm').addEventListener('click', () => d.remove());
  $('#inv-rlines').appendChild(d); return d;
}
function openInvRecipe(r) {
  invCloseForms(); const f = $('#inv-recipe-form'); f.reset(); msg('#inv-recipe-msg', ''); $('#inv-rlines').innerHTML = '';
  f.id.value = r?.id || ''; f.name.value = r?.name || ''; f.keywords.value = (r?.keywords || []).join(', '); f.note.value = r?.note || '';
  (r?.lines?.length ? r.lines : [{}]).forEach((l) => invRecipeLine(l));
  $('#inv-recipe-del').hidden = !r; f.hidden = false; f.scrollIntoView({ behavior: 'smooth', block: 'start' }); f.name.focus();
}
$('#inv-rline-add').addEventListener('click', () => invRecipeLine().querySelector('select').focus());
$('#inv-recipe-form').addEventListener('submit', async (e) => {
  e.preventDefault(); const f = e.target;
  const lines = [...document.querySelectorAll('#inv-rlines .inv-rline')].map((d) => ({ item_id: d.querySelector('[data-f=item]').value, qty: Number(d.querySelector('[data-f=qty]').value) || 0 })).filter((l) => l.item_id && l.qty > 0);
  const p = { id: f.id.value || null, name: f.name.value.trim(), keywords: f.keywords.value.split(/[,،]/).map((x) => x.trim()).filter(Boolean), note: f.note.value.trim(), lines };
  const { data, error } = await supabase.rpc('inv_recipe_save', { p });
  if (error || !data?.ok) { msg('#inv-recipe-msg', error ? friendly(error) : data.message); return; }
  toast('✅ सेव हो गया'); f.hidden = true; await loadInv();
});
$('#inv-recipe-del').addEventListener('click', async () => {
  const f = $('#inv-recipe-form'); if (!f.id.value || !confirm('इसे हटाएँ? / Delete this recipe?')) return;
  const { data, error } = await supabase.rpc('inv_recipe_delete', { p_id: f.id.value });
  if (error || !data?.ok) { toast(error ? friendly(error) : 'नहीं हटा'); return; } f.hidden = true; loadInv();
});
document.querySelectorAll('.inv-form [data-close]').forEach((b) => b.addEventListener('click', () => { b.closest('form').hidden = true; }));
document.querySelectorAll('[data-invmove]').forEach((b) => b.addEventListener('click', () => openInvMove(b.dataset.invmove)));
document.querySelectorAll('#inv-seg [data-iseg]').forEach((b) => b.addEventListener('click', () => { invSeg = b.dataset.iseg; invCloseForms(); renderInv(); }));
$('#inv-refresh').addEventListener('click', loadInv);

// ---------- folding for every list: one line per card, tap to open only that card ----------
// Works on any list of .item cards whose first child is .item-top and that has more below it.
// Buttons on the top line keep working without opening the card; one card open per list.
const foldOpen = {};
const foldKey = (el) => el.querySelector('.item-name')?.textContent.trim() || '';
function foldify(box) {
  if (!box || box.nodeType !== 1 || box.closest('form, #ord-done, .sheet, details.fold')) return;
  const items = [...box.children].filter((el) => el.matches('div.item') && !el.matches('[data-nofold]') && el.firstElementChild?.matches('.item-top') && el.children.length > 1);
  if (!items.length) return;
  const cid = box.id || box.closest('[id]')?.id || '';
  items.forEach((el) => {
    const d = document.createElement('details');
    for (const at of el.attributes) d.setAttribute(at.name, at.value);
    d.classList.add('fold');
    const sm = document.createElement('summary'); sm.appendChild(el.firstElementChild);
    const ar = document.createElement('span'); ar.className = 'fold-arrow'; ar.setAttribute('aria-hidden', 'true'); ar.textContent = '›'; sm.appendChild(ar);
    const body = document.createElement('div'); body.className = 'fold-body';
    while (el.firstChild) body.appendChild(el.firstChild);
    d.append(sm, body);
    if (foldOpen[cid] && foldOpen[cid] === foldKey(d)) d.open = true;
    sm.addEventListener('click', (e) => { if (e.target !== sm && e.target.closest('button, input, select, textarea, label')) e.preventDefault(); });
    d.addEventListener('toggle', () => {
      if (d.open) { foldOpen[cid] = foldKey(d); box.querySelectorAll(':scope > details.fold[open]').forEach((o) => { if (o !== d) o.open = false; }); }
      else if (foldOpen[cid] === foldKey(d)) foldOpen[cid] = null;
    });
    el.replaceWith(d);
  });
}
new MutationObserver((muts) => { const seen = new Set(); for (const m of muts) if (!seen.has(m.target)) { seen.add(m.target); foldify(m.target); } })
  .observe(document.getElementById('app'), { childList: true, subtree: true });

// ---------- बकाया (dues): what the company owes and what others owe; folded, details on tap ----------
let duesKind = 'we_owe', dues = null;
async function loadDues() {
  const { data, error } = await supabase.rpc('dues_list');
  if (error) { $('#dues-list').innerHTML = `<div class="empty">${esc(friendly(error))}</div>`; return; }
  dues = data; renderDues();
  if (Array.isArray(data?.rows)) {
    const openRows = data.rows.filter((r) => !r.settled_at);
    const creditors = openRows
      .filter((r) => r.kind === 'we_owe')
      .map((r) => ({
        id: `sb_${r.id}`,
        name: r.party,
        phone: r.phone || '',
        opening_due: Number(r.amount) || 0,
        paid_total: Number(r.paid) || 0,
        remaining_due: Number(r.left) || 0,
        note: r.note || '',
      }));
    if (creditors.length) syncMasterToRudraWorks({ creditors });
  }
}
function renderDues() {
  const d = dues || { rows: [], we_owe: 0, they_owe: 0 };
  const nOpenAll = d.rows.filter((r) => !r.settled_at).length;
  $('#dues-peek').textContent = nOpenAll ? `${nOpenAll} खुले · देखने के लिए दबाएँ` : 'दबाएँ';   // amounts only after opening
  $('#dues-tot').innerHTML = `<span class="out">⬆️ कंपनी को देना <b>${rupee(d.we_owe)}</b></span><span class="in">⬇️ कंपनी को लेना <b>${rupee(d.they_owe)}</b></span>`;
  const open = (k) => d.rows.filter((r) => r.kind === k && !r.settled_at).length;
  $('#dues-n-we').textContent = open('we_owe') ? `· ${open('we_owe')}` : ''; $('#dues-n-they').textContent = open('they_owe') ? `· ${open('they_owe')}` : '';
  $('#dues-seg').querySelectorAll('[data-k]').forEach((b) => b.classList.toggle('is-on', b.dataset.k === duesKind));
  const rows = d.rows.filter((r) => r.kind === duesKind);
  const we = duesKind === 'we_owe';
  const box = $('#dues-list');
  box.innerHTML = rows.length ? rows.map((r, i) => {
    const late = !r.settled_at && r.due_date && r.due_date < todayISO();
    return `<div class="item due-item ${r.settled_at ? 'settled' : ''} ${late ? 'late' : ''}"><div class="item-top"><div><div class="item-name">${esc(r.party)}</div>
        <div class="item-sub">${[r.note && esc(r.note), hiDate(r.entry_date), r.due_date && `${late ? '⚠️ ' : '⏰ '}${hiDate(r.due_date)} तक`].filter(Boolean).join(' · ')}</div></div>
        <div class="due-left ${we ? 'out' : 'in'}">${r.settled_at ? '✓ चुकता<small>Settled</small>' : `${rupee(r.left)}<small>${we ? 'देना बाक़ी' : 'लेना बाक़ी'}</small>`}</div></div>
      <p class="hint">कुल ${rupee(r.amount)} · ${we ? 'दिया' : 'मिला'} ${rupee(r.paid)}${r.phone ? ` · 📱 ${esc(r.phone)}` : ''}</p>
      ${r.settled_at ? '' : `<form class="due-settle" data-i="${i}" novalidate><input name="amt" class="amount" type="number" inputmode="numeric" min="1" step="1" value="${Math.round(r.left)}" aria-label="रक़म">
        <select name="mode" class="recv-select"><option value="cash">💵 नकद</option><option value="upi">📱 UPI</option></select>
        <button type="submit" class="btn btn-main">${we ? '⬆️ चुकाया<small>Paid — adds money out</small>' : '⬇️ पैसे मिले<small>Received — adds money in</small>'}</button></form>`}
      <div class="row-btns">
        ${!we ? `<button type="button" class="btn btn-soft small kh-qbtn-borrow" data-dborrow="${i}">💸 फिर उधार जोड़ें<small>Borrow again</small></button><button type="button" class="btn btn-soft small" data-dkhata="${i}">📒 पूरा खाता<small>Full Khata</small></button>` : ''}
        ${!we && r.phone && !r.settled_at ? `<a class="btn btn-soft small" target="_blank" rel="noopener" href="https://wa.me/91${r.phone}?text=${encodeURIComponent(`नमस्ते ${r.party} जी 🙏 रुद्र फ़र्नीचर मार्ट से याद दिला रहे हैं — आपका ₹${Math.round(r.left).toLocaleString('en-IN')} बाक़ी है${r.note ? ` (${r.note})` : ''}। कृपया जल्दी भेज दें। धन्यवाद! 📞 94517 13626`)}">💬 याद दिलाएँ<small>Reminder</small></a>` : ''}
        <button type="button" class="btn btn-soft small" data-dedit="${i}">✏️ बदलें<small>Edit</small></button>${r.payments.length ? '' : `<button type="button" class="btn btn-soft small" data-ddel="${i}">🗑️ हटाएँ<small>Delete</small></button>`}</div>
      ${r.payments.length ? `<div class="due-pays">${r.payments.map((p) => `<p><span>${hiDate(p.paid_on)} · ${MODE[p.mode] || p.mode}${p.note ? ' · ' + esc(p.note) : ''}</span><b>${rupee(p.amount)}</b><button type="button" class="del" data-pundo="${p.id}">↩️</button></p>`).join('')}</div>` : ''}
    </div>`;
  }).join('') : `<div class="empty">${we ? 'कंपनी पर कोई बकाया नहीं।' : 'किसी पर कंपनी का बकाया नहीं।'}<br><small>${we ? 'Nothing the company owes.' : 'Nobody owes the company.'}</small></div>`;
  box.querySelectorAll('.due-settle').forEach((f) => f.addEventListener('submit', async (e) => {
    e.preventDefault(); const r = rows[f.dataset.i]; const amt = Number(f.amt.value);
    if (!(amt > 0)) { toast('रक़म लिखें'); return; }
    if (!confirm(`${r.party}: ${rupee(amt)} ${we ? 'चुकाया' : 'मिला'} — “रोज़ का हिसाब” में भी जुड़ेगा।\n${we ? 'Paid' : 'Received'} ${rupee(amt)}?`)) return;
    const b = f.querySelector('button'); b.disabled = true;
    const { data: res, error } = await supabase.rpc('due_settle', { p_id: r.id, p_amount: amt, p_mode: f.mode.value, p_note: null, p_date: null });
    b.disabled = false;
    if (error || !res?.ok) { toast(error ? friendly(error) : res.message); return; }
    toast(res.left > 0 ? `✓ ${rupee(amt)} — अभी ${rupee(res.left)} बाक़ी` : '✓ पूरा चुकता'); loadCash();
  }));
  const openDueInKhata = (r, preselectTx) => {
    if (!r) return;
    getKhataMod().openKhataForCustomer({
      name: r.party,
      phone: r.phone || '',
      note: r.note || '',
      seedAmount: Number(r.left) > 0 ? Number(r.left) : 0,
      seedType: 'due',
      seedDate: r.entry_date || todayISO(),
      seedReason: r.note || 'पिछला बक़ाया',
    }, { navigate: true, preselectTx });
  };
  box.querySelectorAll('[data-dborrow]').forEach((b) => b.addEventListener('click', () => openDueInKhata(rows[b.dataset.dborrow], 'borrow')));
  box.querySelectorAll('[data-dkhata]').forEach((b) => b.addEventListener('click', () => openDueInKhata(rows[b.dataset.dkhata], null)));
  box.querySelectorAll('[data-dedit]').forEach((b) => b.addEventListener('click', () => openDueForm(rows[b.dataset.dedit])));
  box.querySelectorAll('[data-ddel]').forEach((b) => b.addEventListener('click', async () => {
    const r = rows[b.dataset.ddel]; if (!confirm(`${r.party} का बकाया हटाएँ?\nDelete this due?`)) return;
    const { data: res, error } = await supabase.rpc('due_delete', { p_id: r.id });
    if (error || !res?.ok) { toast(error ? friendly(error) : res.message); return; } toast('हटा दिया'); loadDues();
  }));
  box.querySelectorAll('[data-pundo]').forEach((b) => b.addEventListener('click', async () => {
    if (!confirm('यह भुगतान ग़लत था? हटाने से “रोज़ का हिसाब” से भी हट जाएगा।\nUndo this payment?')) return;
    const { data: res, error } = await supabase.rpc('due_payment_undo', { p_id: b.dataset.pundo });
    if (error || !res?.ok) { toast(error ? friendly(error) : res.message); return; } toast('↩️ हटा दिया'); loadCash();
  }));
}
function openDueForm(r) {
  const f = $('#due-form'); f.reset(); msg('#due-msg', ''); f.id.value = r?.id || '';
  f.entry_date.value = r?.entry_date || todayISO(); f.entry_date.disabled = !!r;
  if (r) { f.party.value = r.party; f.amount.value = Number(r.amount); f.phone.value = r.phone || ''; f.due_date.value = r.due_date || ''; f.note.value = r.note || ''; }
  $('#due-form-title').textContent = r ? `✏️ ${r.party} — बदलें / Edit` : (duesKind === 'we_owe' ? '⬆️ कंपनी को किसे देना है? · Company owes' : '⬇️ किससे लेना है? · Owed to the company');
  f.hidden = false; f.party.focus();
}
$('#dues-seg').querySelectorAll('[data-k]').forEach((b) => b.addEventListener('click', () => { duesKind = b.dataset.k; $('#due-form').hidden = true; renderDues(); }));
$('#due-add-open').addEventListener('click', () => openDueForm());
$('#due-cancel').addEventListener('click', () => { $('#due-form').hidden = true; });
$('#due-form').addEventListener('submit', async (e) => {
  e.preventDefault(); const f = e.target;
  const p = { id: f.id.value || null, kind: duesKind, party: f.party.value.trim(), amount: f.amount.value, phone: f.phone.value.trim(), entry_date: f.entry_date.value, due_date: f.due_date.value, note: f.note.value.trim() };
  if (!p.party) { msg('#due-msg', 'नाम लिखें / Enter the name'); f.party.focus(); return; }
  if (!(Number(p.amount) > 0)) { msg('#due-msg', 'रक़म लिखें / Enter the amount'); f.amount.focus(); return; }
  const { data, error } = await supabase.rpc('due_save', { p });
  if (error || !data?.ok) { msg('#due-msg', error ? friendly(error) : data.message); return; }
  f.hidden = true; toast('✓ बकाया सेव'); loadDues();
});

// ---------- मेरी योजना: plan the day, reminders, pending / done ----------
let planDay = null, planWho = 'me', planUid = null;
const istISO = (d) => { const x = new Date(d); return `${x.getFullYear()}-${pad(x.getMonth() + 1)}-${pad(x.getDate())}`; };
const addDays = (iso, n) => { const d = new Date(iso + 'T12:00:00'); d.setDate(d.getDate() + n); return istISO(d); };
const remAt = (iso, t) => new Date(`${iso}T${t}:00+05:30`).toISOString();
async function loadPlan() {
  if (!planDay) planDay = todayISO();
  if (!planUid) { const { data: { session } } = await supabase.auth.getSession(); planUid = session?.user?.id; }
  const dd = new Date(planDay + 'T12:00:00');
  $('#plan-date-txt').textContent = `${planDay === todayISO() ? 'आज · ' : ''}${hiDate(planDay)} · ${DAY_HI[dd.getDay()]}`;
  $('#plan-who').querySelectorAll('[data-who]').forEach((b) => b.classList.toggle('is-on', b.dataset.who === planWho));
  $('#plan-mine').hidden = planWho !== 'me'; $('#plan-team').hidden = planWho !== 'team';
  if (planWho === 'team') return loadPlanTeam();
  const [{ data, error }, { data: old }] = await Promise.all([
    supabase.from('day_plans').select('*').eq('user_id', planUid).eq('plan_date', planDay).order('plan_time', { ascending: true, nullsFirst: false }).order('created_at'),
    planDay === todayISO() ? supabase.from('day_plans').select('id,title,plan_date,plan_time,reminder_id').eq('user_id', planUid).eq('status', 'pending').lt('plan_date', planDay).order('plan_date', { ascending: false }).limit(30) : Promise.resolve({ data: [] }),
  ]);
  if (error) { $('#plan-pending').innerHTML = `<div class="empty">${esc(friendly(error))}</div>`; return; }
  const rows = (data || []).filter((r) => !isTaggedRwPlan(r.title));
  const cleanOld = (old || []).filter((r) => !isTaggedRwPlan(r.title));
  const pend = rows.filter((r) => r.status === 'pending'), done = rows.filter((r) => r.status === 'done');
  $('#plan-chips').innerHTML = `<span class="chip half">⏳ बाक़ी ${pend.length}</span><span class="chip in">✅ हो गया ${done.length}</span>${cleanOld.length ? `<span class="chip out">📌 पुराना बाक़ी ${cleanOld.length}</span>` : ''}`;
  if (planDay === todayISO()) { const q = $('#qa-plan'); if (q) { q.textContent = pend.length || ''; q.hidden = !pend.length; } }
  const row = (r) => `<div class="item plan-item ${r.status}" data-nofold><div class="item-top">
      <button type="button" class="plan-tick ${r.status === 'done' ? 'on' : ''}" data-ptick="${r.id}" aria-label="${r.status === 'done' ? 'वापस बाक़ी करें' : 'हो गया'}"></button>
      <div class="plan-main"><div class="item-name">${esc(r.title)}</div><div class="item-sub">${[r.plan_time && '⏰ ' + r.plan_time.slice(0, 5), r.reminder_id && r.status === 'pending' && '🔔', r.note && esc(r.note), r.done_at && '✓ ' + new Date(r.done_at).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })].filter(Boolean).join(' · ')}</div></div>
      ${r.status === 'pending' ? `<button type="button" class="del" data-pnext="${r.id}" title="कल पर डालें">➡️ कल</button>` : ''}<button type="button" class="del" data-pdel="${r.id}" aria-label="हटाएँ">🗑</button></div></div>`;
  $('#plan-pending').innerHTML = pend.length ? pend.map(row).join('') : `<div class="empty">${rows.length ? '🎉 सब काम हो गए!' : 'अभी कुछ नहीं लिखा। ऊपर से आज का काम जोड़ें।'}<br><small>${rows.length ? 'All done!' : 'Nothing planned yet.'}</small></div>`;
  $('#plan-done').innerHTML = done.length ? done.map(row).join('') : '<div class="empty">अभी कुछ नहीं हुआ।<br><small>Nothing done yet.</small></div>';
  $('#plan-done-n').textContent = done.length ? `· ${done.length}` : '';
  $('#plan-old').innerHTML = cleanOld.length ? `<details class="card plan-old"><summary>📌 पिछले दिनों का बाक़ी काम <small class="en">Pending from earlier days</small> <b>${cleanOld.length}</b></summary>
      <div class="list">${cleanOld.map((r) => `<div class="item" data-nofold><div class="item-top"><div><div class="item-name">${esc(r.title)}</div><div class="item-sub">${hiDate(r.plan_date)}</div></div><button type="button" class="btn btn-soft small" data-pbring="${r.id}">⬇️ आज में<small>Move to today</small></button></div></div>`).join('')}</div>
      <button type="button" class="btn btn-soft small" id="plan-bring-all">⬇️ सब आज में लाएँ<small>Move all to today</small></button></details>` : '';
  bindPlan(rows.concat(cleanOld));
}
function bindPlan(all) {
  const find = (id) => all.find((r) => r.id === id);
  document.querySelectorAll('#tab-plan [data-ptick]').forEach((b) => b.addEventListener('click', async () => {
    const r = find(b.dataset.ptick); const done = r.status !== 'done';
    const { error } = await supabase.from('day_plans').update({ status: done ? 'done' : 'pending', done_at: done ? new Date().toISOString() : null }).eq('id', r.id);
    if (error) { toast(friendly(error)); return; }
    if (done && r.reminder_id) await supabase.from('reminders').update({ done_at: new Date().toISOString() }).eq('id', r.reminder_id).is('done_at', null);
    toast(done ? '✅ हो गया' : '⏳ वापस बाक़ी'); loadPlan(); checkReminders?.();
  }));
  document.querySelectorAll('#tab-plan [data-pdel]').forEach((b) => b.addEventListener('click', async () => {
    const r = find(b.dataset.pdel); if (!confirm(`“${r.title}” हटाएँ?\nDelete?`)) return;
    if (r.reminder_id) await supabase.from('reminders').delete().eq('id', r.reminder_id);
    const { error } = await supabase.from('day_plans').delete().eq('id', r.id);
    if (error) { toast(friendly(error)); return; } toast('हटा दिया'); loadPlan();
  }));
  const move = async (r, to) => {
    const { error } = await supabase.from('day_plans').update({ plan_date: to }).eq('id', r.id);
    if (error) { toast(friendly(error)); return false; }
    if (r.reminder_id && r.plan_time) await supabase.from('reminders').update({ remind_at: remAt(to, r.plan_time.slice(0, 5)), done_at: null }).eq('id', r.reminder_id);
    return true;
  };
  document.querySelectorAll('#tab-plan [data-pnext]').forEach((b) => b.addEventListener('click', async () => { const r = find(b.dataset.pnext); if (await move(r, addDays(r.plan_date, 1))) { toast('➡️ कल पर डाल दिया'); loadPlan(); } }));
  document.querySelectorAll('#tab-plan [data-pbring]').forEach((b) => b.addEventListener('click', async () => { if (await move(find(b.dataset.pbring), todayISO())) { toast('⬇️ आज में आ गया'); loadPlan(); } }));
  $('#plan-bring-all')?.addEventListener('click', async () => { for (const r of all.filter((x) => x.plan_date < todayISO() && x.status !== 'done')) await move(r, todayISO()); toast('⬇️ सब आज में आ गए'); loadPlan(); });
}
async function loadPlanTeam() {
  const box = $('#plan-team'); box.innerHTML = '<div class="empty">⏳</div>';
  const [{ data, error }, { data: people }] = await Promise.all([
    supabase.from('day_plans').select('user_id,title,plan_time,status,done_at').eq('plan_date', planDay).order('plan_time', { ascending: true, nullsFirst: false }),
    supabase.rpc('team_people'),
  ]);
  if (error) { box.innerHTML = `<div class="empty">${esc(friendly(error))}</div>`; return; }
  const by = {}; (data || []).filter((r) => !isTaggedRwPlan(r.title)).forEach((r) => { (by[r.user_id] = by[r.user_id] || []).push(r); });
  const WHO = { admin: '👑 एडमिन', staff: '👔 MD', senior_carpenter: '🔨 Rudra Chief' };
  const ppl = (people || []).filter((p) => by[p.id]).concat(Object.keys(by).filter((id) => !(people || []).some((p) => p.id === id)).map((id) => ({ id, email: '', role: '' })));
  box.innerHTML = ppl.length ? `<div class="list">${ppl.map((p) => { const rs = by[p.id]; const dn = rs.filter((r) => r.status === 'done').length;
      return `<div class="item"><div class="item-top"><div><div class="item-name">${esc(p.name || (p.email || '').split('@')[0] || 'टीम')}</div><div class="item-sub">${WHO[p.role] || ''}</div></div><span class="pill ${dn === rs.length ? 'ok' : 'warn'}">✅ ${dn} / ${rs.length}</span></div>
        <div class="plan-team-list">${rs.map((r) => `<p class="${r.status}"><span>${r.status === 'done' ? '✅' : '⏳'}</span>${esc(r.title)}${r.plan_time ? ` <small>⏰ ${r.plan_time.slice(0, 5)}</small>` : ''}</p>`).join('')}</div></div>`; }).join('')}</div>`
    : '<div class="empty">इस दिन किसी ने योजना नहीं लिखी।<br><small>No plans for this day.</small></div>';
}
$('#plan-form').addEventListener('submit', async (e) => {
  e.preventDefault(); const f = e.target; const title = f.title.value.trim();
  if (!title) { msg('#plan-msg', 'क्या करना है, लिखें। / Write the task.'); f.title.focus(); return; }
  const t = f.time.value; let reminder_id = null;
  if (t && f.remind.checked) {
    const at = remAt(planDay, t);
    if (new Date(at) > new Date()) {
      const { data: rm, error: re } = await supabase.from('reminders').insert({ title: '📝 ' + title, note: f.note.value.trim() || null, remind_at: at, for_user: planUid, created_by: planUid }).select('id').single();
      if (re) { msg('#plan-msg', friendly(re)); return; } reminder_id = rm.id;
    } else toast('⏰ यह समय निकल चुका है — याद नहीं दिलाएँगे');
  }
  const { error } = await supabase.from('day_plans').insert({ plan_date: planDay, title, note: f.note.value.trim() || null, plan_time: t || null, reminder_id });
  if (error) { msg('#plan-msg', friendly(error)); if (reminder_id) await supabase.from('reminders').delete().eq('id', reminder_id); return; }
  msg('#plan-msg', ''); f.reset(); f.remind.checked = true; toast(reminder_id ? `✅ जुड़ गया · 🔔 ${t} पर याद` : '✅ जुड़ गया'); f.title.focus(); loadPlan();
});
document.querySelectorAll('#tab-plan [data-pday]').forEach((b) => b.addEventListener('click', () => { const n = Number(b.dataset.pday); planDay = n === 0 ? todayISO() : addDays(planDay || todayISO(), n); loadPlan(); }));
$('#plan-who').querySelectorAll('[data-who]').forEach((b) => b.addEventListener('click', () => { planWho = b.dataset.who; loadPlan(); }));
$('#plan-refresh').addEventListener('click', loadPlan);
