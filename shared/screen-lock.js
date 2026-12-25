// Shared Screen Password Lock for RUDRA WORKS (/works/) and Rudra Management (/app/).
// Keeps the user's persistent login intact while protecting the screen on shared phones.
// Passwords are NEVER stored in plaintext — only a salted PBKDF2-SHA-256 hash is saved locally.

const STORE_PREFIX = 'rfm_screen_lock_v1_';
const TRIES_PREFIX = 'rfm_screen_lock_tries_v1_';
const BG_AT_PREFIX = 'rfm_screen_lock_bg_v1_';
const PBKDF2_ITERATIONS = 120000;
const MIN_LEN = 4;
const MAX_LEN = 20;
const MAX_FREE_TRIES = 5;

export const TIMEOUT_OPTIONS = [
  { value: 0, label: 'तुरंत (Immediately on minimize)' },
  { value: 1, label: '1 मिनट बाद (After 1 min)' },
  { value: 5, label: '5 मिनट बाद (After 5 min)' },
  { value: 15, label: '15 मिनट बाद (After 15 min)' },
  { value: -1, label: 'केवल ऐप दोबारा खोलने पर (On reopen only)' },
];

export function isValidScreenPassword(pw) {
  const s = String(pw ?? '').trim();
  if (s.length < MIN_LEN) {
    return { ok: false, message: `कम से कम ${MIN_LEN} अक्षर या अंक लिखें · At least ${MIN_LEN} characters or digits` };
  }
  if (s.length > MAX_LEN) {
    return { ok: false, message: `अधिकतम ${MAX_LEN} अक्षर या अंक लिखें · Maximum ${MAX_LEN} characters` };
  }
  return { ok: true, value: s };
}

export function normalizeLockConfig(raw) {
  if (!raw || typeof raw !== 'object') return null;
  if (typeof raw.salt !== 'string' || typeof raw.hash !== 'string' || !raw.salt || !raw.hash) return null;
  const iter = Number(raw.iter);
  const timeoutMin = Number(raw.timeoutMin);
  const validTimeouts = new Set([0, 1, 5, 15, -1]);
  return {
    salt: raw.salt,
    hash: raw.hash,
    iter: Number.isFinite(iter) && iter >= 10000 ? iter : PBKDF2_ITERATIONS,
    timeoutMin: validTimeouts.has(timeoutMin) ? timeoutMin : 1,
    updatedAt: Number(raw.updatedAt) || 0,
  };
}

export function computeLockoutMs(fails) {
  const n = Math.floor(Number(fails) || 0);
  if (n < MAX_FREE_TRIES) return 0;
  const step = Math.floor((n - MAX_FREE_TRIES) / 3);
  if (step <= 0) return 30 * 1000;
  if (step === 1) return 60 * 1000;
  return 120 * 1000;
}

function getCryptoSubtle() {
  return globalThis.crypto && globalThis.crypto.subtle ? globalThis.crypto.subtle : null;
}

function bytesToB64(bytes) {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

function b64ToBytes(b64) {
  const bin = atob(String(b64 || ''));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function timingSafeEq(a, b) {
  if (!a || !b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

export async function hashScreenPassword(password, saltB64 = '', iterations = PBKDF2_ITERATIONS) {
  const subtle = getCryptoSubtle();
  if (!subtle) {
    throw new Error('SECURE_CRYPTO_UNAVAILABLE');
  }
  const salt = saltB64 ? b64ToBytes(saltB64) : globalThis.crypto.getRandomValues(new Uint8Array(16));
  const enc = new TextEncoder();
  const keyMat = await subtle.importKey('raw', enc.encode(String(password ?? '')), 'PBKDF2', false, ['deriveBits']);
  const bits = await subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations },
    keyMat,
    256
  );
  return {
    salt: bytesToB64(salt),
    hash: bytesToB64(new Uint8Array(bits)),
    iter: iterations,
  };
}

export async function verifyScreenPasswordHash(password, cfg) {
  const norm = normalizeLockConfig(cfg);
  if (!norm) return false;
  const derived = await hashScreenPassword(String(password ?? ''), norm.salt, norm.iter);
  try {
    return timingSafeEq(b64ToBytes(derived.hash), b64ToBytes(norm.hash));
  } catch {
    return false;
  }
}

function keyFor(prefix, appKey, userId) {
  return `${prefix}${appKey}_${String(userId || 'default').replace(/[^a-zA-Z0-9_-]/g, '')}`;
}

export function clearScreenLockForUser(appKey, userId) {
  try {
    localStorage.removeItem(keyFor(STORE_PREFIX, appKey, userId));
    localStorage.removeItem(keyFor(TRIES_PREFIX, appKey, userId));
    localStorage.removeItem(keyFor(BG_AT_PREFIX, appKey, userId));
  } catch { /* ignore */ }
}

function readJson(k) {
  try {
    const raw = localStorage.getItem(k);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function writeJson(k, val) {
  try {
    localStorage.setItem(k, JSON.stringify(val));
  } catch { /* ignore */ }
}

function removeKey(k) {
  try { localStorage.removeItem(k); } catch { /* ignore */ }
}

function injectStyles() {
  if (document.getElementById('rfm-sl-css')) return;
  const style = document.createElement('style');
  style.id = 'rfm-sl-css';
  style.textContent = `
.rfm-sl-backdrop{
  position:fixed;inset:0;z-index:99990;display:flex;align-items:center;justify-content:center;
  padding:18px;background:rgba(17,24,39,.92);backdrop-filter:blur(10px);
  font-family:'Mukta','Plus Jakarta Sans',system-ui,-apple-system,sans-serif;
  box-sizing:border-box;overflow:auto;
}
.rfm-sl-backdrop.is-works{background:linear-gradient(160deg,#1F140C 0%,#0D5E3D 100%)}
.rfm-sl-backdrop.is-app{background:linear-gradient(160deg,#0A2540 0%,#0F4C81 100%)}
.rfm-sl-backdrop.is-settings{background:rgba(15,23,42,.62);backdrop-filter:blur(4px);z-index:99980}
.rfm-sl-card{
  width:100%;max-width:400px;background:#FFFDF9;color:#1F2937;border-radius:20px;
  padding:22px 20px;box-shadow:0 24px 60px rgba(0,0,0,.38);box-sizing:border-box;
  border:1px solid rgba(255,255,255,.25);
}
.rfm-sl-card.is-dark-accent{border-top:5px solid #0D5E3D}
.rfm-sl-card.is-blue-accent{border-top:5px solid #0F4C81}
.rfm-sl-brand{display:flex;align-items:center;gap:10px;margin-bottom:12px}
.rfm-sl-brand img{width:44px;height:44px;border-radius:12px;object-fit:cover;flex:0 0 auto}
.rfm-sl-brand b{display:block;font-size:17px;line-height:1.15;color:#111827}
.rfm-sl-brand small{display:block;font-size:12.5px;color:#4B5563;word-break:break-word}
.rfm-sl-head{display:flex;align-items:flex-start;justify-content:space-between;gap:10px;margin-bottom:10px}
.rfm-sl-head h2{margin:0;font-size:20px;line-height:1.25;color:#111827}
.rfm-sl-head h2 small{display:block;font-size:12.5px;font-weight:600;color:#6B7280;margin-top:2px}
.rfm-sl-close{
  min-width:38px;min-height:38px;border-radius:10px;border:1px solid #D1D5DB;background:#F9FAFB;
  color:#111827;font-size:16px;font-weight:700;cursor:pointer;flex:0 0 auto;
}
.rfm-sl-lock-icon{
  width:58px;height:58px;border-radius:16px;margin:4px auto 10px;display:flex;align-items:center;
  justify-content:center;font-size:28px;background:#F3F4F6;border:1px solid #E5E7EB;
}
.rfm-sl-card.is-dark-accent .rfm-sl-lock-icon{background:#ECFDF3;border-color:#A7DFBE}
.rfm-sl-card.is-blue-accent .rfm-sl-lock-icon{background:#EFF6FF;border-color:#BFDBFE}
.rfm-sl-center{text-align:center}
.rfm-sl-status{
  display:inline-flex;align-items:center;gap:6px;padding:4px 11px;border-radius:999px;
  font-size:13px;font-weight:800;margin-bottom:12px;
}
.rfm-sl-status.on{background:#DCFCE7;color:#166534;border:1px solid #86EFAC}
.rfm-sl-status.off{background:#F3F4F6;color:#4B5563;border:1px solid #D1D5DB}
.rfm-sl-lbl{display:block;font-size:14px;font-weight:700;color:#1F2937;margin:10px 0 4px;text-align:left}
.rfm-sl-lbl small{font-weight:500;color:#6B7280}
.rfm-sl-pw-row{display:flex;gap:6px;align-items:stretch}
.rfm-sl-inp,.rfm-sl-sel{
  width:100%;min-height:48px;border-radius:12px;border:1.5px solid #D1D5DB;background:#FFFFFF;
  color:#111827;font:600 17px inherit;padding:8px 12px;box-sizing:border-box;
}
.rfm-sl-inp:focus,.rfm-sl-sel:focus{outline:none;border-color:#0F4C81;box-shadow:0 0 0 3px rgba(15,76,129,.15)}
.rfm-sl-card.is-dark-accent .rfm-sl-inp:focus,.rfm-sl-card.is-dark-accent .rfm-sl-sel:focus{
  border-color:#0D5E3D;box-shadow:0 0 0 3px rgba(13,94,61,.16);
}
.rfm-sl-eye{
  min-width:48px;min-height:48px;border-radius:12px;border:1.5px solid #D1D5DB;
  background:#F9FAFB;color:#111827;font-size:18px;cursor:pointer;flex:0 0 auto;
}
.rfm-sl-btn{
  width:100%;min-height:48px;border-radius:12px;border:0;font:800 16px inherit;cursor:pointer;
  padding:10px 14px;margin-top:10px;display:flex;align-items:center;justify-content:center;gap:6px;
}
.rfm-sl-btn.primary{background:#0F4C81;color:#FFFFFF}
.rfm-sl-card.is-dark-accent .rfm-sl-btn.primary{background:#0D5E3D}
.rfm-sl-btn.soft{background:#F3F4F6;color:#1F2937;border:1px solid #D1D5DB}
.rfm-sl-btn.danger{background:#FEF2F2;color:#B42318;border:1.5px solid #FCA5A5}
.rfm-sl-btn.danger-solid{background:#B42318;color:#FFFFFF}
.rfm-sl-btn:disabled{opacity:.55;cursor:not-allowed}
.rfm-sl-msg{min-height:20px;margin:8px 0 0;font-size:13.5px;font-weight:700;text-align:center}
.rfm-sl-msg.ok{color:#15803D}
.rfm-sl-msg.bad{color:#B42318}
.rfm-sl-hint{margin:8px 0 0;font-size:12.5px;color:#6B7280;line-height:1.4;text-align:center}
.rfm-sl-divider{height:1px;background:#E5E7EB;margin:14px 0}
.rfm-sl-section-title{margin:0 0 6px;font-size:14.5px;font-weight:800;color:#111827}
.rfm-sl-link{
  background:none;border:0;color:#4B5563;font:700 13px inherit;cursor:pointer;
  text-decoration:underline;padding:6px 4px;margin-top:10px;width:100%;
}
.rfm-sl-link.is-armed{color:#B42318;background:#FEF2F2;border-radius:10px;text-decoration:none;border:1px solid #FCA5A5}
body.rfm-sl-scroll-lock{overflow:hidden!important}
`;
  document.head.appendChild(style);
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined && text !== null) node.textContent = String(text);
  return node;
}

function makePwInput(placeholder, autocomplete = 'new-password') {
  const row = el('div', 'rfm-sl-pw-row');
  const inp = el('input', 'rfm-sl-inp');
  inp.type = 'password';
  inp.placeholder = placeholder;
  inp.autocomplete = autocomplete;
  inp.maxLength = MAX_LEN;
  inp.enterKeyHint = 'done';
  inp.setAttribute('spellcheck', 'false');
  const eye = el('button', 'rfm-sl-eye', '👁');
  eye.type = 'button';
  eye.setAttribute('aria-label', 'Show or hide password');
  eye.addEventListener('click', () => {
    inp.type = inp.type === 'password' ? 'text' : 'password';
    eye.textContent = inp.type === 'password' ? '👁' : '🙈';
    inp.focus();
  });
  row.append(inp, eye);
  return { row, inp };
}

export function createScreenLock({
  appKey = 'works',
  appTitle = 'RUDRA WORKS',
  iconUrl = 'icon-192.png?v=3',
  getUser = () => null,
  onForgotLogout = async () => {},
  onChange = () => {},
  toast = () => {},
} = {}) {
  let lockOverlay = null;
  let settingsOverlay = null;
  let cooldownTimer = null;
  let lockedNow = false;
  let unlockedThisBootFor = '';
  let destroyed = false;

  const isWorks = appKey === 'works';

  const getActiveUserId = () => {
    const u = typeof getUser === 'function' ? getUser() : null;
    return String(u?.id || '').trim();
  };

  const getConfig = (uid = getActiveUserId()) => {
    if (!uid) return null;
    return normalizeLockConfig(readJson(keyFor(STORE_PREFIX, appKey, uid)));
  };

  const isEnabled = () => Boolean(getConfig());

  const getTries = (uid) => {
    const t = readJson(keyFor(TRIES_PREFIX, appKey, uid));
    return {
      fails: Math.max(0, Math.floor(Number(t?.fails) || 0)),
      untilMs: Math.max(0, Number(t?.untilMs) || 0),
    };
  };

  const saveTries = (uid, fails, untilMs) => {
    writeJson(keyFor(TRIES_PREFIX, appKey, uid), { fails, untilMs });
  };

  const clearTries = (uid) => {
    removeKey(keyFor(TRIES_PREFIX, appKey, uid));
  };

  const stopCooldownTimer = () => {
    if (cooldownTimer) { clearInterval(cooldownTimer); cooldownTimer = null; }
  };

  const setBodyScrollLock = (on) => {
    document.body.classList.toggle('rfm-sl-scroll-lock', Boolean(on));
  };

  const closeSettings = () => {
    if (settingsOverlay) {
      settingsOverlay.remove();
      settingsOverlay = null;
    }
    if (!lockedNow) setBodyScrollLock(false);
  };

  const removeLockOverlay = () => {
    stopCooldownTimer();
    if (lockOverlay) {
      lockOverlay.remove();
      lockOverlay = null;
    }
    lockedNow = false;
    if (!settingsOverlay) setBodyScrollLock(false);
  };

  const lock = () => {
    if (destroyed) return;
    const uid = getActiveUserId();
    const cfg = getConfig(uid);
    if (!uid || !cfg) return;
    closeSettings();
    if (lockedNow && lockOverlay) return;
    injectStyles();
    lockedNow = true;
    setBodyScrollLock(true);

    const user = typeof getUser === 'function' ? getUser() : null;
    const backdrop = el('div', `rfm-sl-backdrop ${isWorks ? 'is-works' : 'is-app'}`);
    backdrop.setAttribute('role', 'dialog');
    backdrop.setAttribute('aria-modal', 'true');
    backdrop.setAttribute('aria-label', 'Screen Locked');

    const card = el('div', `rfm-sl-card rfm-sl-center ${isWorks ? 'is-dark-accent' : 'is-blue-accent'}`);

    const brand = el('div', 'rfm-sl-brand');
    const img = el('img');
    img.src = iconUrl;
    img.alt = appTitle;
    const bTxt = el('div');
    bTxt.style.textAlign = 'left';
    bTxt.append(el('b', '', appTitle), el('small', '', user?.name || user?.email || ''));
    brand.append(img, bTxt);

    const iconBox = el('div', 'rfm-sl-lock-icon', '🔒');
    const title = el('h2', '', 'स्क्रीन लॉक है');
    title.style.margin = '0';
    title.style.fontSize = '21px';
    const sub = el('p', 'rfm-sl-hint', 'ऐप खोलने के लिए अपना स्क्रीन पासवर्ड डालें · Enter screen password');
    sub.style.marginTop = '2px';

    const form = el('form');
    form.noValidate = true;
    form.style.marginTop = '12px';
    const { row, inp } = makePwInput('स्क्रीन पासवर्ड / Screen Password', 'current-password');
    const submitBtn = el('button', 'rfm-sl-btn primary', '🔓 खोलें · Unlock');
    submitBtn.type = 'submit';
    const msgNode = el('p', 'rfm-sl-msg');
    msgNode.setAttribute('role', 'status');

    form.append(row, submitBtn, msgNode);

    const forgotBtn = el('button', 'rfm-sl-link', 'पासवर्ड भूल गए? खाते से लॉग आउट करें · Forgot? Sign out');
    forgotBtn.type = 'button';
    let armedForgot = false;
    let armedForgotTimer = null;
    forgotBtn.addEventListener('click', async () => {
      if (!armedForgot) {
        armedForgot = true;
        forgotBtn.classList.add('is-armed');
        forgotBtn.textContent = '⚠️ पक्का लॉग आउट करें? दोबारा दबाएँ · Tap again to sign out';
        armedForgotTimer = setTimeout(() => {
          armedForgot = false;
          forgotBtn.classList.remove('is-armed');
          forgotBtn.textContent = 'पासवर्ड भूल गए? खाते से लॉग आउट करें · Forgot? Sign out';
        }, 6000);
        return;
      }
      if (armedForgotTimer) clearTimeout(armedForgotTimer);
      forgotBtn.disabled = true;
      clearScreenLockForUser(appKey, uid);
      removeLockOverlay();
      await onForgotLogout();
    });

    const updateCooldown = () => {
      const tr = getTries(uid);
      const remainMs = tr.untilMs - Date.now();
      if (remainMs > 0) {
        const sec = Math.ceil(remainMs / 1000);
        submitBtn.disabled = true;
        inp.disabled = true;
        msgNode.className = 'rfm-sl-msg bad';
        msgNode.textContent = `⏳ कई ग़लत प्रयास — ${sec} सेकंड रुकें · Wait ${sec}s`;
        return true;
      }
      submitBtn.disabled = false;
      inp.disabled = false;
      stopCooldownTimer();
      return false;
    };

    const startCooldownWatch = () => {
      stopCooldownTimer();
      if (updateCooldown()) {
        cooldownTimer = setInterval(() => {
          if (!updateCooldown() && lockOverlay) {
            msgNode.textContent = '';
            inp.focus();
          }
        }, 500);
      }
    };

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (updateCooldown()) return;
      const val = inp.value.trim();
      if (!val) {
        msgNode.className = 'rfm-sl-msg bad';
        msgNode.textContent = 'स्क्रीन पासवर्ड लिखें · Enter password';
        inp.focus();
        return;
      }
      submitBtn.disabled = true;
      msgNode.className = 'rfm-sl-msg';
      msgNode.textContent = 'जाँच हो रही है… Checking…';
      let ok = false;
      try {
        ok = await verifyScreenPasswordHash(val, getConfig(uid));
      } catch {
        msgNode.className = 'rfm-sl-msg bad';
        msgNode.textContent = 'इस ब्राउज़र में सुरक्षा जाँच उपलब्ध नहीं · HTTPS required';
        submitBtn.disabled = false;
        return;
      }
      if (ok) {
        clearTries(uid);
        removeKey(keyFor(BG_AT_PREFIX, appKey, uid));
        unlockedThisBootFor = uid;
        removeLockOverlay();
        return;
      }
      const prev = getTries(uid);
      const nextFails = prev.fails + 1;
      const waitMs = computeLockoutMs(nextFails);
      const nextUntil = waitMs > 0 ? Date.now() + waitMs : 0;
      saveTries(uid, nextFails, nextUntil);
      inp.value = '';
      if (waitMs > 0) {
        startCooldownWatch();
      } else {
        submitBtn.disabled = false;
        msgNode.className = 'rfm-sl-msg bad';
        const left = MAX_FREE_TRIES - nextFails;
        msgNode.textContent = `❌ ग़लत पासवर्ड · Wrong password${left > 0 ? ` (${left} प्रयास बाक़ी)` : ''}`;
        inp.focus();
      }
    });

    card.append(brand, iconBox, title, sub, form, forgotBtn);
    backdrop.append(card);
    // Block Escape dismissal while locked
    backdrop.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') e.preventDefault();
    });
    document.body.appendChild(backdrop);
    lockOverlay = backdrop;
    startCooldownWatch();
    setTimeout(() => { if (!inp.disabled) inp.focus(); }, 60);
  };

  const openSettings = () => {
    if (destroyed) return;
    const uid = getActiveUserId();
    if (!uid) return;
    closeSettings();
    injectStyles();
    setBodyScrollLock(true);

    const cfg = getConfig(uid);
    const hasLock = Boolean(cfg);

    const backdrop = el('div', 'rfm-sl-backdrop is-settings');
    backdrop.setAttribute('role', 'dialog');
    backdrop.setAttribute('aria-modal', 'true');
    backdrop.setAttribute('aria-label', 'Screen Password Settings');
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) closeSettings();
    });

    const card = el('div', `rfm-sl-card ${isWorks ? 'is-dark-accent' : 'is-blue-accent'}`);

    const head = el('div', 'rfm-sl-head');
    const h2 = el('h2', '', '🔒 स्क्रीन पासवर्ड');
    h2.append(el('small', '', `${appTitle} · Screen Lock Password`));
    const closeBtn = el('button', 'rfm-sl-close', '✖');
    closeBtn.type = 'button';
    closeBtn.setAttribute('aria-label', 'Close');
    closeBtn.addEventListener('click', closeSettings);
    head.append(h2, closeBtn);

    const badge = el('div', `rfm-sl-status ${hasLock ? 'on' : 'off'}`, hasLock ? '✅ स्क्रीन पासवर्ड चालू · ON' : '⚪ अभी बंद है · OFF');
    card.append(head, badge);

    const msgNode = el('p', 'rfm-sl-msg');
    msgNode.setAttribute('role', 'status');
    const showMsg = (text, ok) => {
      msgNode.className = `rfm-sl-msg ${ok ? 'ok' : 'bad'}`;
      msgNode.textContent = text;
    };

    const makeTimeoutSelect = (selectedVal) => {
      const lbl = el('label', 'rfm-sl-lbl', 'अपने आप लॉक हो · Auto-lock timing');
      const sel = el('select', 'rfm-sl-sel');
      for (const opt of TIMEOUT_OPTIONS) {
        const o = document.createElement('option');
        o.value = String(opt.value);
        o.textContent = opt.label;
        if (opt.value === selectedVal) o.selected = true;
        sel.appendChild(o);
      }
      return { lbl, sel };
    };

    if (!hasLock) {
      const hint = el('p', 'rfm-sl-hint', 'ऐप लॉग इन बना रहेगा, लेकिन खोलते समय यह पासवर्ड माँगेगा। · Stay logged in while keeping your screen private.');
      hint.style.textAlign = 'left';
      hint.style.marginTop = '0';

      const form = el('form');
      form.noValidate = true;
      const l1 = el('label', 'rfm-sl-lbl', 'नया स्क्रीन पासवर्ड (4–20 अंक/अक्षर) · New password');
      const p1 = makePwInput('जैसे: 1234 या rudra@1', 'new-password');
      const l2 = el('label', 'rfm-sl-lbl', 'पासवर्ड दोबारा लिखें · Confirm password');
      const p2 = makePwInput('दोबारा लिखें / Confirm', 'new-password');
      const tSel = makeTimeoutSelect(1);
      const saveBtn = el('button', 'rfm-sl-btn primary', '✅ स्क्रीन पासवर्ड चालू करें · Enable Lock');
      saveBtn.type = 'submit';

      form.append(l1, p1.row, l2, p2.row, tSel.lbl, tSel.sel, saveBtn, msgNode);
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const v1 = isValidScreenPassword(p1.inp.value);
        if (!v1.ok) { showMsg(v1.message, false); p1.inp.focus(); return; }
        if (v1.value !== String(p2.inp.value || '').trim()) {
          showMsg('दोनों पासवर्ड एक जैसे नहीं हैं · Passwords do not match', false);
          p2.inp.focus();
          return;
        }
        saveBtn.disabled = true;
        try {
          const hashed = await hashScreenPassword(v1.value);
          writeJson(keyFor(STORE_PREFIX, appKey, uid), {
            ...hashed,
            timeoutMin: Number(tSel.sel.value),
            updatedAt: Date.now(),
          });
          clearTries(uid);
          unlockedThisBootFor = uid;
          onChange(true);
          toast('✅ स्क्रीन पासवर्ड सेट हो गया · Screen lock enabled');
          closeSettings();
        } catch {
          showMsg('सुरक्षित लॉक के लिए HTTPS ज़रूरी है · HTTPS required for screen lock', false);
          saveBtn.disabled = false;
        }
      });

      card.append(hint, form);
    } else {
      const lockNowBtn = el('button', 'rfm-sl-btn primary', '🔒 अभी स्क्रीन लॉक करें · Lock Now');
      lockNowBtn.type = 'button';
      lockNowBtn.style.marginTop = '4px';
      lockNowBtn.addEventListener('click', () => {
        closeSettings();
        lock();
      });

      const tSel = makeTimeoutSelect(cfg.timeoutMin);
      tSel.sel.addEventListener('change', () => {
        const cur = getConfig(uid);
        if (!cur) return;
        writeJson(keyFor(STORE_PREFIX, appKey, uid), {
          ...cur,
          timeoutMin: Number(tSel.sel.value),
          updatedAt: Date.now(),
        });
        showMsg('✅ समय अपडेट हो गया · Auto-lock timing saved', true);
      });

      const div1 = el('div', 'rfm-sl-divider');
      const chTitle = el('p', 'rfm-sl-section-title', '🔑 पासवर्ड बदलें · Change password');
      const form = el('form');
      form.noValidate = true;
      const curL = el('label', 'rfm-sl-lbl', 'पुराना स्क्रीन पासवर्ड · Current password');
      const curP = makePwInput('पुराना पासवर्ड', 'current-password');
      const newL = el('label', 'rfm-sl-lbl', 'नया स्क्रीन पासवर्ड · New password');
      const newP = makePwInput('नया पासवर्ड (4–20)', 'new-password');
      const cnfL = el('label', 'rfm-sl-lbl', 'नया पासवर्ड दोबारा · Confirm new password');
      const cnfP = makePwInput('दोबारा लिखें', 'new-password');
      const chBtn = el('button', 'rfm-sl-btn soft', '✔ पासवर्ड बदलें · Save New Password');
      chBtn.type = 'submit';
      form.append(curL, curP.row, newL, newP.row, cnfL, cnfP.row, chBtn);

      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const cur = getConfig(uid);
        if (!cur) return;
        const okCur = await verifyScreenPasswordHash(curP.inp.value.trim(), cur).catch(() => false);
        if (!okCur) { showMsg('❌ पुराना पासवर्ड ग़लत है · Current password is wrong', false); curP.inp.focus(); return; }
        const vNew = isValidScreenPassword(newP.inp.value);
        if (!vNew.ok) { showMsg(vNew.message, false); newP.inp.focus(); return; }
        if (vNew.value !== String(cnfP.inp.value || '').trim()) {
          showMsg('दोनों नए पासवर्ड एक जैसे नहीं हैं · New passwords do not match', false);
          cnfP.inp.focus();
          return;
        }
        chBtn.disabled = true;
        try {
          const hashed = await hashScreenPassword(vNew.value);
          writeJson(keyFor(STORE_PREFIX, appKey, uid), {
            ...hashed,
            timeoutMin: Number(tSel.sel.value),
            updatedAt: Date.now(),
          });
          clearTries(uid);
          toast('✅ स्क्रीन पासवर्ड बदल गया · Screen password updated');
          closeSettings();
        } catch {
          showMsg('सुरक्षित लॉक के लिए HTTPS ज़रूरी है · HTTPS required', false);
          chBtn.disabled = false;
        }
      });

      const div2 = el('div', 'rfm-sl-divider');
      const rmBtn = el('button', 'rfm-sl-btn danger', '🗑️ स्क्रीन पासवर्ड बंद करें · Turn Off Lock');
      rmBtn.type = 'button';
      rmBtn.addEventListener('click', async () => {
        const cur = getConfig(uid);
        if (!cur) return;
        const curVal = curP.inp.value.trim();
        if (!curVal) {
          showMsg('बंद करने के लिए ऊपर पुराना पासवर्ड लिखें · Enter current password above first', false);
          curP.inp.focus();
          return;
        }
        const okCur = await verifyScreenPasswordHash(curVal, cur).catch(() => false);
        if (!okCur) {
          showMsg('❌ पुराना पासवर्ड ग़लत है · Current password is wrong', false);
          curP.inp.focus();
          return;
        }
        clearScreenLockForUser(appKey, uid);
        onChange(false);
        toast('स्क्रीन पासवर्ड बंद हो गया · Screen lock turned off');
        closeSettings();
      });

      card.append(lockNowBtn, tSel.lbl, tSel.sel, div1, chTitle, form, div2, rmBtn, msgNode);
    }

    backdrop.append(card);
    document.body.appendChild(backdrop);
    settingsOverlay = backdrop;
  };

  const checkOnBoot = () => {
    if (destroyed) return;
    const uid = getActiveUserId();
    if (!uid) { removeLockOverlay(); return; }
    const cfg = getConfig(uid);
    onChange(Boolean(cfg));
    if (!cfg) { removeLockOverlay(); return; }
    if (unlockedThisBootFor === uid) return;
    lock();
  };

  const onVisChange = () => {
    if (destroyed) return;
    const uid = getActiveUserId();
    const cfg = getConfig(uid);
    if (!uid || !cfg) return;
    const bgKey = keyFor(BG_AT_PREFIX, appKey, uid);
    if (document.visibilityState === 'hidden') {
      writeJson(bgKey, Date.now());
      return;
    }
    if (document.visibilityState === 'visible') {
      if (cfg.timeoutMin === -1) return; // manual / reopen only
      const bgAt = Number(readJson(bgKey)) || 0;
      removeKey(bgKey);
      if (bgAt > 0) {
        const elapsedMs = Date.now() - bgAt;
        if (elapsedMs >= cfg.timeoutMin * 60 * 1000) {
          lock();
        }
      }
    }
  };

  const onPageHide = () => {
    const uid = getActiveUserId();
    if (!uid || !getConfig(uid)) return;
    writeJson(keyFor(BG_AT_PREFIX, appKey, uid), Date.now());
  };

  document.addEventListener('visibilitychange', onVisChange);
  window.addEventListener('pagehide', onPageHide);

  return {
    isEnabled,
    isLocked: () => lockedNow,
    checkOnBoot,
    lock,
    openSettings,
    unlockAndClear: (uid = getActiveUserId()) => {
      if (uid) clearScreenLockForUser(appKey, uid);
      unlockedThisBootFor = '';
      closeSettings();
      removeLockOverlay();
      onChange(false);
    },
    destroy() {
      destroyed = true;
      document.removeEventListener('visibilitychange', onVisChange);
      window.removeEventListener('pagehide', onPageHide);
      closeSettings();
      removeLockOverlay();
    },
  };
}
