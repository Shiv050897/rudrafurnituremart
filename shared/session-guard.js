// Shared Persistent Session Keeper & Admin Force-Logout Guard
// Used by RUDRA WORKS (/works/), Rudra Management (/app/), and Admin (/admin/).
// Guarantees mobile apps stay signed in until either:
//   (1) the user explicitly taps Log out, OR
//   (2) an Admin forces logout from the Admin dashboard (site_settings: rfm_force_logout_v1).

export const FORCE_LOGOUT_KEY = 'rfm_force_logout_v1';

const LOGIN_AT_PREFIX = 'rfm_login_at_';
const USER_CACHE_PREFIX = 'rfm_user_cache_';
const KEEP_ALIVE_MS = 5 * 60 * 1000; // proactive token refresh check every 5 min
const POLICY_POLL_MS = 30 * 1000;    // verify force-logout policy every 30s when visible & online

export function cleanReason(v) {
  return String(v ?? '').trim().slice(0, 160);
}

export function getLoginAt(appKey) {
  try {
    const n = Number(localStorage.getItem(LOGIN_AT_PREFIX + appKey) || 0);
    return Number.isFinite(n) && n > 0 ? n : 0;
  } catch {
    return 0;
  }
}

export function recordLoginAt(appKey, ts = Date.now()) {
  try {
    const n = Number(ts) || Date.now();
    localStorage.setItem(LOGIN_AT_PREFIX + appKey, String(n));
    return n;
  } catch {
    return Date.now();
  }
}

export function ensureLoginAt(appKey) {
  const existing = getLoginAt(appKey);
  if (existing > 0) return existing;
  return recordLoginAt(appKey, Date.now());
}

export function saveCachedUser(appKey, user) {
  if (!user || typeof user !== 'object') return;
  try {
    const safe = {
      id: user.id || '',
      email: user.email || '',
      name: user.name || '',
      role: user.role || '',
      isManager: Boolean(user.isManager),
      canViewAnalytics: Boolean(user.canViewAnalytics),
      isAdmin: Boolean(user.isAdmin),
      savedAt: Date.now(),
    };
    localStorage.setItem(USER_CACHE_PREFIX + appKey, JSON.stringify(safe));
  } catch {
    // ignore storage quota errors
  }
}

export function getCachedUser(appKey) {
  try {
    const raw = JSON.parse(localStorage.getItem(USER_CACHE_PREFIX + appKey) || 'null');
    if (raw && typeof raw === 'object' && raw.id && raw.role) return raw;
    return null;
  } catch {
    return null;
  }
}

export function clearSessionMeta(appKey) {
  try {
    localStorage.removeItem(LOGIN_AT_PREFIX + appKey);
    localStorage.removeItem(USER_CACHE_PREFIX + appKey);
  } catch {
    // ignore
  }
}

export function normalizePolicy(val) {
  const raw = val && typeof val === 'object' ? val : {};
  return {
    users: raw.users && typeof raw.users === 'object' ? { ...raw.users } : {},
    emails: raw.emails && typeof raw.emails === 'object' ? { ...raw.emails } : {},
    apps: raw.apps && typeof raw.apps === 'object' ? { ...raw.apps } : {},
    history: Array.isArray(raw.history) ? raw.history.slice(0, 30) : [],
  };
}

export async function fetchForceLogoutPolicy(sb) {
  try {
    const { data, error } = await sb
      .from('site_settings')
      .select('value')
      .eq('key', FORCE_LOGOUT_KEY)
      .maybeSingle();
    if (error) return null; // network/RLS error -> do NOT treat as forced logout
    return normalizePolicy(data?.value);
  } catch {
    return null;
  }
}

export function evaluateForceLogout(policy, { userId = '', email = '', appKey = '', role = '', loginAt = 0 } = {}) {
  if (!policy || !(loginAt > 0)) return { forced: false };
  const emailKey = String(email || '').trim().toLowerCase();
  const candidates = [];

  if (userId && policy.users?.[userId]?.ms) candidates.push({ scope: 'user', ...policy.users[userId] });
  if (emailKey && policy.emails?.[emailKey]?.ms) candidates.push({ scope: 'email', ...policy.emails[emailKey] });
  if (appKey && policy.apps?.[appKey]?.ms) candidates.push({ scope: appKey, ...policy.apps[appKey] });
  if (role && policy.apps?.[`role_${role}`]?.ms) candidates.push({ scope: `role_${role}`, ...policy.apps[`role_${role}`] });
  if (policy.apps?.all?.ms && (appKey === 'works' || appKey === 'app')) {
    candidates.push({ scope: 'all', ...policy.apps.all });
  }

  let newest = null;
  for (const c of candidates) {
    const ms = Number(c.ms) || 0;
    // Strict comparison: logins strictly after Admin's force-logout click stay signed in.
    if (ms > loginAt && (!newest || ms > newest.ms)) {
      newest = { ...c, ms };
    }
  }
  if (!newest) return { forced: false };
  return {
    forced: true,
    scope: newest.scope,
    ms: newest.ms,
    at: newest.at || new Date(newest.ms).toISOString(),
    by: cleanReason(newest.by),
    reason: cleanReason(newest.reason),
  };
}

export async function checkForceLogoutNow(sb, ctx) {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return { forced: false, offline: true };
  }
  const policy = await fetchForceLogoutPolicy(sb);
  if (!policy) return { forced: false, unknown: true };
  return evaluateForceLogout(policy, ctx);
}

export function formatForceLogoutMessage(res) {
  const r = cleanReason(res?.reason);
  return r
    ? `🔒 एडमिन द्वारा लॉग आउट किया गया (${r})। कृपया फिर से लॉग इन करें। / Logged out by Admin.`
    : '🔒 एडमिन द्वारा लॉग आउट किया गया। कृपया फिर से लॉग इन करें। / Logged out by Admin.';
}

export async function refreshSessionSafely(sb, { force = false, minTtlSec = 180 } = {}) {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    try {
      const { data } = await sb.auth.getSession();
      return data?.session || null;
    } catch {
      return null;
    }
  }
  try {
    const { data: sessData } = await sb.auth.getSession();
    const cur = sessData?.session || null;
    if (!cur) return null;
    const nowSec = Math.floor(Date.now() / 1000);
    if (!force && cur.expires_at && cur.expires_at > nowSec + minTtlSec) {
      return cur;
    }
    const { data: refData, error } = await sb.auth.refreshSession();
    if (!error && refData?.session) return refData.session;
    // Never wipe session on transient refresh failure; return existing session so app stays open.
    return cur;
  } catch {
    return null;
  }
}

export function createSessionKeeper(sb, {
  appKey,
  getContext,
  onForceLogout,
  onTokenRefreshed,
} = {}) {
  let destroyed = false;
  let keepTimer = null;
  let policyTimer = null;
  let checking = false;
  let authSub = null;

  const verifyPolicy = async () => {
    if (destroyed || checking) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
    const ctx = typeof getContext === 'function' ? getContext() : null;
    if (!ctx?.userId && !ctx?.email) return;
    checking = true;
    try {
      const loginAt = ctx.loginAt || getLoginAt(appKey);
      if (!(loginAt > 0)) return;
      const res = await checkForceLogoutNow(sb, {
        userId: ctx.userId || '',
        email: ctx.email || '',
        appKey,
        role: ctx.role || '',
        loginAt,
      });
      if (res?.forced && !destroyed && typeof onForceLogout === 'function') {
        await onForceLogout(res);
      }
    } finally {
      checking = false;
    }
  };

  const keepAlive = async () => {
    if (destroyed) return;
    const sess = await refreshSessionSafely(sb, { minTtlSec: 600 });
    if (sess && typeof onTokenRefreshed === 'function') {
      onTokenRefreshed(sess);
    }
  };

  const onVis = () => {
    if (document.visibilityState === 'visible') {
      keepAlive();
      verifyPolicy();
    }
  };
  const onFocus = () => {
    keepAlive();
    verifyPolicy();
  };
  const onOnline = () => {
    keepAlive();
    verifyPolicy();
  };

  try {
    const { data } = sb.auth.onAuthStateChange((event, session) => {
      if (destroyed) return;
      if ((event === 'TOKEN_REFRESHED' || event === 'SIGNED_IN') && session && typeof onTokenRefreshed === 'function') {
        onTokenRefreshed(session);
      }
    });
    authSub = data?.subscription || null;
  } catch { /* ignore */ }

  document.addEventListener('visibilitychange', onVis);
  window.addEventListener('focus', onFocus);
  window.addEventListener('online', onOnline);

  keepTimer = setInterval(() => {
    if (typeof navigator === 'undefined' || navigator.onLine !== false) {
      keepAlive();
    }
  }, KEEP_ALIVE_MS);

  policyTimer = setInterval(() => {
    if (document.visibilityState === 'visible' && (typeof navigator === 'undefined' || navigator.onLine !== false)) {
      verifyPolicy();
    }
  }, POLICY_POLL_MS);

  return {
    verifyNow: verifyPolicy,
    refreshNow: () => refreshSessionSafely(sb, { force: true }),
    destroy() {
      destroyed = true;
      if (keepTimer) { clearInterval(keepTimer); keepTimer = null; }
      if (policyTimer) { clearInterval(policyTimer); policyTimer = null; }
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('online', onOnline);
      try { authSub?.unsubscribe?.(); } catch { /* ignore */ }
      authSub = null;
    },
  };
}

// ---------- Admin Dashboard Action: Save Force Logout Policy ----------
export async function issueForceLogout(sb, {
  targetType = 'user', // 'user' | 'app' | 'role' | 'all'
  userId = '',
  email = '',
  appKey = '',
  role = '',
  reason = '',
  byEmail = '',
} = {}) {
  const nowMs = Date.now();
  const at = new Date(nowMs).toISOString();
  const cleanBy = cleanReason(byEmail || 'Admin');
  const cleanR = cleanReason(reason);

  const cur = await fetchForceLogoutPolicy(sb);
  const next = normalizePolicy(cur || {});
  const entry = {
    ms: nowMs,
    at,
    by: cleanBy,
    reason: cleanR,
  };

  let label = '';
  const em = String(email || '').trim().toLowerCase();

  if (targetType === 'user') {
    if (userId) next.users[userId] = entry;
    if (em) next.emails[em] = entry;
    label = em || userId;
  } else if (targetType === 'role' && role) {
    next.apps[`role_${role}`] = entry;
    label = role === 'senior_carpenter' ? 'All Rudra Chief (/works/)' : role === 'staff' ? 'All MD (/app/)' : `Role: ${role}`;
  } else if (targetType === 'app' && appKey) {
    next.apps[appKey] = entry;
    label = appKey === 'works' ? 'RUDRA WORKS (/works/)' : appKey === 'app' ? 'Rudra Management (/app/)' : appKey;
  } else if (targetType === 'all') {
    next.apps.all = entry;
    next.apps.works = entry;
    next.apps.app = entry;
    label = 'All Mobile Apps (/works/ & /app/)';
  } else {
    return { ok: false, message: 'Invalid force-logout target' };
  }

  next.history = [
    {
      id: `fl_${nowMs.toString(36)}`,
      target: label,
      targetType,
      userId: userId || '',
      email: em,
      appKey: appKey || '',
      role: role || '',
      reason: cleanR,
      by: cleanBy,
      at,
      ms: nowMs,
    },
    ...(next.history || []),
  ].slice(0, 30);

  const { error } = await sb
    .from('site_settings')
    .upsert({ key: FORCE_LOGOUT_KEY, value: next }, { onConflict: 'key' });

  if (error) {
    return { ok: false, message: error.message || 'Could not save force logout command' };
  }
  return { ok: true, entry, label, policy: next };
}
