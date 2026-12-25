// Shared Business Capital Ledger for Rudra Furniture Mart
// Stored in Supabase site_settings (key: rfm_capital_v1).
// All authenticated team apps (Admin, Rudra Management, RUDRA WORKS) read it as the
// base for shop analytics. Only Admin (role === 'admin') can set, increase, decrease,
// or remove capital entries.

export const CAPITAL_KEY = 'rfm_capital_v1';

const escHtml = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
}[c]));

const num = (v) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : 0;
};

const posNum = (v) => Math.max(0, num(v));

const todayIST = () => new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);

const fmtInr = (v) => {
  const n = Math.round(Number(v) || 0);
  const abs = Math.abs(n).toLocaleString('en-IN');
  return n < 0 ? `-₹${abs}` : `₹${abs}`;
};

const fmtSignedInr = (v) => {
  const n = Math.round(Number(v) || 0);
  if (n === 0) return '₹0';
  return `${n > 0 ? '+' : '-'}₹${Math.abs(n).toLocaleString('en-IN')}`;
};

const cleanStr = (v, max = 180) => String(v ?? '').trim().slice(0, max);

const cleanDate = (v) => {
  const s = String(v || '').trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : todayIST();
};

export function replayCapitalHistory(history = []) {
  const list = Array.isArray(history) ? history : [];
  let running = 0;
  let opening = 0;
  let totalAdded = 0;
  let totalWithdrawn = 0;
  let hasOpening = false;
  let effectiveDate = '';

  const normalized = list
    .filter((h) => h && typeof h === 'object' && ['set', 'increase', 'decrease'].includes(h.kind))
    .map((h) => {
      const amount = posNum(h.amount);
      const prev = running;
      if (h.kind === 'set') {
        running = amount;
        opening = amount;
        totalAdded = 0;
        totalWithdrawn = 0;
        hasOpening = true;
        effectiveDate = cleanDate(h.date || h.at?.slice?.(0, 10));
      } else if (h.kind === 'increase') {
        running = Math.round((running + amount) * 100) / 100;
        totalAdded = Math.round((totalAdded + amount) * 100) / 100;
        if (!hasOpening) {
          hasOpening = true;
          effectiveDate = cleanDate(h.date || h.at?.slice?.(0, 10));
        }
      } else if (h.kind === 'decrease') {
        running = Math.max(0, Math.round((running - amount) * 100) / 100);
        totalWithdrawn = Math.round((totalWithdrawn + amount) * 100) / 100;
      }
      return {
        id: cleanStr(h.id || `cap_${Math.random().toString(36).slice(2, 10)}`, 60),
        kind: h.kind,
        amount,
        prev_capital: prev,
        new_capital: running,
        date: cleanDate(h.date || h.at?.slice?.(0, 10)),
        note: cleanStr(h.note, 200),
        by: cleanStr(h.by, 120),
        at: String(h.at || new Date().toISOString()),
      };
    });

  return {
    opening_capital: opening,
    current_capital: running,
    total_added: totalAdded,
    total_withdrawn: totalWithdrawn,
    effective_date: effectiveDate,
    history: normalized,
  };
}

export function normalizeCapital(raw) {
  if (!raw || typeof raw !== 'object') {
    return {
      opening_capital: 0,
      current_capital: 0,
      total_added: 0,
      total_withdrawn: 0,
      effective_date: '',
      note: '',
      history: [],
      updated_at: '',
      updated_by: '',
    };
  }
  const hasHist = Array.isArray(raw.history) && raw.history.length > 0;
  if (hasHist) {
    const replayed = replayCapitalHistory(raw.history);
    return {
      ...replayed,
      note: cleanStr(raw.note, 200),
      updated_at: String(raw.updated_at || ''),
      updated_by: cleanStr(raw.updated_by, 120),
    };
  }
  const base = posNum(raw.current_capital ?? raw.opening_capital);
  return {
    opening_capital: posNum(raw.opening_capital ?? base),
    current_capital: base,
    total_added: posNum(raw.total_added),
    total_withdrawn: posNum(raw.total_withdrawn),
    effective_date: raw.effective_date ? cleanDate(raw.effective_date) : '',
    note: cleanStr(raw.note, 200),
    history: [],
    updated_at: String(raw.updated_at || ''),
    updated_by: cleanStr(raw.updated_by, 120),
  };
}

export function computeCapitalMetrics(capitalRaw, metrics = {}) {
  const cap = normalizeCapital(capitalRaw);
  const baseCapital = cap.current_capital;
  const netProfit = num(metrics.netProfit);
  const totalIn = posNum(metrics.totalIn);
  const totalOut = posNum(metrics.totalOut);
  const orderValue = posNum(metrics.orderValue);
  const collected = posNum(metrics.collected);
  const receivables = posNum(metrics.receivables);
  const payables = posNum(metrics.payables);

  const closingCapital = Math.round((baseCapital + netProfit) * 100) / 100;
  const roiPct = baseCapital > 0 ? Math.round((netProfit / baseCapital) * 1000) / 10 : 0;
  const orderOfCapPct = baseCapital > 0 ? Math.round((orderValue / baseCapital) * 1000) / 10 : 0;
  const collectedOfCapPct = baseCapital > 0 ? Math.round((collected / baseCapital) * 1000) / 10 : 0;
  const receivablesOfCapPct = baseCapital > 0 ? Math.round((receivables / baseCapital) * 1000) / 10 : 0;
  const expenseOfCapPct = baseCapital > 0 ? Math.round((totalOut / baseCapital) * 1000) / 10 : 0;
  const incomeOfCapPct = baseCapital > 0 ? Math.round((totalIn / baseCapital) * 1000) / 10 : 0;
  const netWorth = Math.round((closingCapital + receivables - payables) * 100) / 100;

  return {
    configured: baseCapital > 0 || cap.history.length > 0,
    baseCapital,
    openingCapital: cap.opening_capital,
    totalAdded: cap.total_added,
    totalWithdrawn: cap.total_withdrawn,
    effectiveDate: cap.effective_date,
    netProfit,
    closingCapital,
    roiPct,
    orderOfCapPct,
    collectedOfCapPct,
    receivablesOfCapPct,
    expenseOfCapPct,
    incomeOfCapPct,
    netWorth,
    updatedAt: cap.updated_at,
    updatedBy: cap.updated_by,
  };
}

export async function fetchCapital(sb) {
  try {
    const { data, error } = await sb
      .from('site_settings')
      .select('value')
      .eq('key', CAPITAL_KEY)
      .maybeSingle();
    if (error || !data?.value) return normalizeCapital(null);
    return normalizeCapital(data.value);
  } catch {
    return normalizeCapital(null);
  }
}

async function verifyCallerIsAdmin(sb) {
  try {
    const { data: uData } = await sb.auth.getUser();
    const user = uData?.user;
    if (!user) return { ok: false, email: '', error: 'लॉग इन आवश्यक है · Sign in required' };
    let role = '';
    const { data: row } = await sb
      .from('admin_users')
      .select('role')
      .eq('user_id', user.id)
      .maybeSingle();
    role = String(row?.role || '').toLowerCase();
    if (!role) {
      const { data: rpcRole } = await sb.rpc('my_role');
      if (typeof rpcRole === 'string') role = rpcRole.toLowerCase();
    }
    if (role !== 'admin') {
      return { ok: false, email: user.email || '', error: 'केवल Admin पूँजी बदल सकते हैं · Only Admin can modify capital' };
    }
    return { ok: true, email: user.email || '' };
  } catch (err) {
    return { ok: false, email: '', error: err?.message || 'Permission check failed' };
  }
}

async function persistCapital(sb, payload) {
  const { error } = await sb
    .from('site_settings')
    .upsert({ key: CAPITAL_KEY, value: payload }, { onConflict: 'key' });
  if (error) return { ok: false, error: error.message || 'सेव नहीं हुआ' };
  return { ok: true, capital: normalizeCapital(payload) };
}

export async function saveCapitalChange(sb, { kind, amount, date, note = '', actorEmail = '' } = {}) {
  const perm = await verifyCallerIsAdmin(sb);
  if (!perm.ok) return { ok: false, error: perm.error };

  if (!['set', 'increase', 'decrease'].includes(kind)) {
    return { ok: false, error: 'ग़लत प्रकार · Invalid action' };
  }
  const amt = posNum(amount);
  if (kind !== 'set' && !(amt > 0)) {
    return { ok: false, error: 'कृपया 0 से बड़ी रक़म लिखें · Enter amount greater than 0' };
  }
  if (kind === 'set' && amt < 0) {
    return { ok: false, error: 'सही पूँजी रक़म लिखें · Enter a valid capital amount' };
  }

  const current = await fetchCapital(sb);
  const entryDate = cleanDate(date);
  const cleanNote = cleanStr(note, 200);
  const by = cleanStr(actorEmail || perm.email, 120) || 'admin';
  const nowIso = new Date().toISOString();

  const newEntry = {
    id: `cap_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    kind,
    amount: amt,
    prev_capital: current.current_capital,
    new_capital: kind === 'set'
      ? amt
      : kind === 'increase'
        ? Math.round((current.current_capital + amt) * 100) / 100
        : Math.max(0, Math.round((current.current_capital - amt) * 100) / 100),
    date: entryDate,
    note: cleanNote,
    by,
    at: nowIso,
  };

  const nextHistory = [...(current.history || []), newEntry];
  // Cap history at latest 200 entries while preserving running base via a rolled-up 'set' entry
  let trimmedHistory = nextHistory;
  if (nextHistory.length > 200) {
    const cut = nextHistory.length - 199;
    const dropped = nextHistory.slice(0, cut);
    const tail = nextHistory.slice(cut);
    const rollBase = dropped[dropped.length - 1]?.new_capital ?? 0;
    trimmedHistory = [
      {
        id: `cap_roll_${Date.now().toString(36)}`,
        kind: 'set',
        amount: posNum(rollBase),
        prev_capital: 0,
        new_capital: posNum(rollBase),
        date: dropped[dropped.length - 1]?.date || entryDate,
        note: 'Rolled-up prior capital',
        by,
        at: nowIso,
      },
      ...tail,
    ];
  }

  const replayed = replayCapitalHistory(trimmedHistory);
  const payload = {
    ...replayed,
    note: cleanNote || current.note || '',
    updated_at: nowIso,
    updated_by: by,
  };
  return persistCapital(sb, payload);
}

export async function deleteCapitalEntry(sb, entryId, { actorEmail = '' } = {}) {
  const perm = await verifyCallerIsAdmin(sb);
  if (!perm.ok) return { ok: false, error: perm.error };

  const current = await fetchCapital(sb);
  const nextHistory = (current.history || []).filter((h) => h.id !== entryId);
  if (nextHistory.length === (current.history || []).length) {
    return { ok: false, error: 'रिकॉर्ड नहीं मिला · Entry not found' };
  }
  const replayed = replayCapitalHistory(nextHistory);
  const payload = {
    ...replayed,
    note: current.note || '',
    updated_at: new Date().toISOString(),
    updated_by: cleanStr(actorEmail || perm.email, 120) || 'admin',
  };
  return persistCapital(sb, payload);
}

// ---------- Compact Capital Base Analytics Banner (Used across ALL analytics screens) ----------
export function buildCapitalBannerHtml(capitalRaw, opts = {}) {
  const {
    netProfit = 0,
    totalIn = 0,
    totalOut = 0,
    orderValue = 0,
    collected = 0,
    receivables = 0,
    payables = 0,
    periodLabel = 'इस अवधि में',
    periodLabelEn = 'This period',
    mode = 'pnl', // 'pnl' | 'orders'
    lang = 'hi',
    isAdmin = false,
    manageHint = '',
    showNetWorth = false,
    className = '',
  } = opts;

  const isEn = lang === 'en';
  const m = computeCapitalMetrics(capitalRaw, {
    netProfit,
    totalIn,
    totalOut,
    orderValue,
    collected,
    receivables,
    payables,
  });

  if (!m.configured) {
    return `
      <div class="cap-banner is-empty ${escHtml(className)}">
        <div class="cap-banner-main">
          <span class="cap-banner-ic">🏦</span>
          <div>
            <strong>${isEn ? 'Business Capital (Base) not set yet' : 'दुकान की पूँजी (Base Capital) अभी सेट नहीं है'}</strong>
            <small>${isAdmin
              ? (isEn ? 'Set opening capital so every analytics screen runs above it as base.' : 'पूँजी दर्ज करें ताकि हर एनालिटिक्स उसके ऊपर आधार (Base) से चले।')
              : (isEn ? 'Admin can set the shop capital from Admin Dashboard or Management App.' : 'Admin डैशबोर्ड या मैनेजमेंट ऐप से पूँजी सेट कर सकते हैं।')}</small>
          </div>
        </div>
        ${manageHint ? `<div class="cap-banner-act">${manageHint}</div>` : ''}
      </div>
    `;
  }

  const netPos = m.netProfit >= 0;
  const cells = mode === 'orders'
    ? `
      <div class="cap-cell">
        <small>${isEn ? 'Base Capital' : 'आधार पूँजी · Base'}</small>
        <b class="num">${fmtInr(m.baseCapital)}</b>
      </div>
      <div class="cap-cell">
        <small>${isEn ? 'Orders vs Capital' : 'ऑर्डर / पूँजी'}</small>
        <b class="num">${fmtInr(orderValue)} <em>(${m.orderOfCapPct}%)</em></b>
      </div>
      <div class="cap-cell is-ok">
        <small>${isEn ? 'Collected vs Capital' : 'वसूली / पूँजी'}</small>
        <b class="num">${fmtInr(collected)} <em>(${m.collectedOfCapPct}%)</em></b>
      </div>
      <div class="cap-cell ${receivables > 0 ? 'is-warn' : 'is-ok'}">
        <small>${isEn ? 'Due vs Capital' : 'बाक़ी / पूँजी'}</small>
        <b class="num">${fmtInr(receivables)} <em>(${m.receivablesOfCapPct}%)</em></b>
      </div>
    `
    : `
      <div class="cap-cell">
        <small>${isEn ? 'Base Capital' : 'आधार पूँजी · Base'}</small>
        <b class="num">${fmtInr(m.baseCapital)}</b>
      </div>
      <div class="cap-cell ${netPos ? 'is-ok' : 'is-bad'}">
        <small>${escHtml(isEn ? periodLabelEn : periodLabel)}</small>
        <b class="num">${fmtSignedInr(m.netProfit)}</b>
      </div>
      <div class="cap-cell is-hero ${netPos ? 'is-ok' : 'is-bad'}">
        <small>${isEn ? 'Capital Now (Base + Net)' : 'अब कुल पूँजी (Base + Net)'}</small>
        <b class="num">${fmtInr(m.closingCapital)}</b>
      </div>
      <div class="cap-cell ${netPos ? 'is-ok' : 'is-bad'}">
        <small>${isEn ? 'Return on Capital (ROI)' : 'पूँजी पर वृद्धि · ROI'}</small>
        <b class="num">${m.roiPct > 0 ? '+' : ''}${m.roiPct}%</b>
      </div>
    `;

  const subParts = [];
  if (m.effectiveDate) subParts.push(`${isEn ? 'Since' : 'प्रारंभ'}: ${escHtml(m.effectiveDate)}`);
  if (m.totalAdded > 0) subParts.push(`+${fmtInr(m.totalAdded)} ${isEn ? 'added' : 'बढ़ी'}`);
  if (m.totalWithdrawn > 0) subParts.push(`−${fmtInr(m.totalWithdrawn)} ${isEn ? 'withdrawn' : 'घटी'}`);
  if (showNetWorth && (receivables > 0 || payables > 0)) {
    subParts.push(`${isEn ? 'Net Worth (incl. dues)' : 'बकाया सहित शुद्ध पूँजी'}: ${fmtInr(m.netWorth)}`);
  }

  return `
    <div class="cap-banner ${netPos ? 'is-pos' : 'is-neg'} ${escHtml(className)}">
      <div class="cap-banner-head">
        <span class="cap-banner-title">🏦 ${isEn ? 'Capital Base Analytics' : 'पूँजी आधार (Capital Base)'}</span>
        <span class="cap-banner-lock">${isAdmin ? (isEn ? '👑 Admin managed' : '👑 Admin नियंत्रित') : (isEn ? '🔒 Admin-only edit' : '🔒 केवल Admin बदलें')}</span>
      </div>
      <div class="cap-banner-grid">${cells}</div>
      ${subParts.length || manageHint ? `
        <div class="cap-banner-foot">
          <span>${subParts.join(' · ')}</span>
          ${manageHint ? `<span>${manageHint}</span>` : ''}
        </div>
      ` : ''}
    </div>
  `;
}

// ---------- Interactive Admin Capital Manager Widget ----------
export function mountCapitalManager(el, sb, opts = {}) {
  if (!el) return null;
  const {
    isAdmin = false,
    actorEmail = '',
    onUpdated = null,
    getLang = () => document.documentElement.dataset.lang || 'hi',
    getStats = () => ({}),
    compact = false,
    titleHi = '🏦 दुकान की पूँजी (Business Capital)',
    titleEn = 'Business Capital Base',
  } = opts;

  let state = {
    capital: normalizeCapital(opts.initialCapital || null),
    mode: 'increase', // 'set' | 'increase' | 'decrease'
    busy: false,
    msg: '',
    msgOk: true,
    confirmDeleteId: null,
    historyOpen: !compact,
  };

  const render = () => {
    const isEn = getLang() === 'en';
    const cap = state.capital;
    const stats = getStats() || {};
    const m = computeCapitalMetrics(cap, stats);
    const hasHistory = Array.isArray(cap.history) && cap.history.length > 0;
    const histDesc = [...(cap.history || [])].reverse();

    if (!cap.current_capital && !hasHistory && state.mode === 'increase') {
      state.mode = 'set';
    }

    const kindBadge = (k) => {
      if (k === 'set') return `<span class="cap-h-badge is-set">${isEn ? 'Base Set' : 'पूँजी सेट'}</span>`;
      if (k === 'increase') return `<span class="cap-h-badge is-inc">${isEn ? '+ Increase' : '➕ बढ़ी'}</span>`;
      return `<span class="cap-h-badge is-dec">${isEn ? '− Decrease' : '− घटी'}</span>`;
    };

    const formTitle = state.mode === 'set'
      ? (isEn ? 'Set Base Capital (₹)' : 'मूल पूँजी सेट करें (₹)')
      : state.mode === 'increase'
        ? (isEn ? 'Increase Capital (+ ₹)' : 'पूँजी बढ़ाएँ (+ ₹)')
        : (isEn ? 'Decrease Capital (− ₹)' : 'पूँजी घटाएँ (− ₹)');

    const submitLabel = state.mode === 'set'
      ? (isEn ? '✔ Save Base Capital' : '✔ पूँजी सेट करें')
      : state.mode === 'increase'
        ? (isEn ? '➕ Add to Capital' : '➕ पूँजी बढ़ाएँ')
        : (isEn ? '− Reduce Capital' : '− पूँजी घटाएँ');

    el.innerHTML = `
      <div class="cap-mgr ${compact ? 'is-compact' : ''}">
        <div class="cap-mgr-head">
          <div>
            <div class="cap-mgr-kicker">${isEn ? 'ANALYTICS BASE · ADMIN CONTROL' : 'एनालिटिक्स का आधार · ADMIN नियंत्रण'}</div>
            <h3 class="cap-mgr-title">${escHtml(isEn ? titleEn : titleHi)}</h3>
          </div>
          <span class="cap-mgr-role ${isAdmin ? 'is-admin' : 'is-ro'}">${isAdmin ? (isEn ? '👑 Admin can edit' : '👑 Admin बदल सकते हैं') : (isEn ? '🔒 Read-only' : '🔒 सिर्फ़ देखने हेतु')}</span>
        </div>

        <div class="cap-mgr-kpis">
          <div class="cap-mkpi is-base">
            <small>${isEn ? 'Current Base Capital' : 'मौजूदा आधार पूँजी'}</small>
            <strong class="num">${fmtInr(m.baseCapital)}</strong>
            <span>${m.effectiveDate ? `${isEn ? 'Since' : 'प्रारंभ'}: ${escHtml(m.effectiveDate)}` : (isEn ? 'Not set yet' : 'अभी सेट नहीं')}</span>
          </div>
          <div class="cap-mkpi is-inc">
            <small>${isEn ? 'Total Increased' : 'कुल बढ़ाई पूँजी'}</small>
            <strong class="num">+${fmtInr(m.totalAdded)}</strong>
            <span>${isEn ? 'Opening' : 'शुरुआती'}: ${fmtInr(m.openingCapital)}</span>
          </div>
          <div class="cap-mkpi is-dec">
            <small>${isEn ? 'Total Decreased' : 'कुल घटाई / निकाली'}</small>
            <strong class="num">−${fmtInr(m.totalWithdrawn)}</strong>
            <span>${cap.updated_at ? escHtml(String(cap.updated_at).slice(0, 10)) : '—'}</span>
          </div>
          ${stats.netProfit !== undefined ? `
            <div class="cap-mkpi ${m.netProfit >= 0 ? 'is-ok' : 'is-bad'}">
              <small>${isEn ? 'Capital Now (Base + Net)' : 'अब कुल पूँजी (Base + Net)'}</small>
              <strong class="num">${fmtInr(m.closingCapital)}</strong>
              <span>${m.netProfit >= 0 ? '+' : ''}${m.roiPct}% ROI</span>
            </div>
          ` : ''}
        </div>

        ${isAdmin ? `
          <div class="cap-mgr-tabs" role="group" aria-label="Capital action">
            <button type="button" data-cap-mode="increase" class="${state.mode === 'increase' ? 'is-on is-inc' : ''}">${isEn ? '➕ Increase' : '➕ बढ़ाएँ'}</button>
            <button type="button" data-cap-mode="decrease" class="${state.mode === 'decrease' ? 'is-on is-dec' : ''}">${isEn ? '− Decrease' : '− घटाएँ'}</button>
            <button type="button" data-cap-mode="set" class="${state.mode === 'set' ? 'is-on is-set' : ''}">${isEn ? '⚙️ Set Base' : '⚙️ पूँजी सेट'}</button>
          </div>
          <form class="cap-mgr-form" data-cap-form>
            <label>
              <span>${formTitle}</span>
              <input type="number" name="amount" inputmode="decimal" min="${state.mode === 'set' ? '0' : '1'}" step="any" required placeholder="${state.mode === 'set' ? 'e.g. 500000' : 'e.g. 50000'}">
            </label>
            <label>
              <span>${isEn ? 'Date' : 'तारीख़'}</span>
              <input type="date" name="date" value="${todayIST()}" required>
            </label>
            <label class="cap-mgr-wide">
              <span>${isEn ? 'Reason / Note' : 'कारण / नोट (वैकल्पिक)'}</span>
              <input type="text" name="note" maxlength="160" placeholder="${state.mode === 'increase' ? (isEn ? 'e.g. Additional owner investment / machine' : 'जैसे: नई मशीन, अतिरिक्त निवेश') : (state.mode === 'decrease' ? (isEn ? 'e.g. Owner withdrawal / asset sale' : 'जैसे: पूँजी निकासी') : (isEn ? 'e.g. Opening business capital' : 'जैसे: दुकान की शुरुआती पूँजी'))}">
            </label>
            <button type="submit" class="cap-mgr-submit ${state.mode === 'decrease' ? 'is-dec' : state.mode === 'set' ? 'is-set' : 'is-inc'}" ${state.busy ? 'disabled' : ''}>
              ${state.busy ? (isEn ? 'Saving…' : 'सेव हो रहा है…') : submitLabel}
            </button>
          </form>
        ` : `
          <div class="cap-mgr-ro-note">
            🔒 ${isEn ? 'All shop analytics run above this Capital Base. Only Admin can set, increase, or decrease capital.' : 'दुकान के सभी एनालिटिक्स इस पूँजी के ऊपर चलते हैं। पूँजी सिर्फ़ Admin सेट, बढ़ा या घटा सकते हैं।'}
          </div>
        `}

        ${state.msg ? `<p class="cap-mgr-msg ${state.msgOk ? 'is-ok' : 'is-err'}" role="status">${escHtml(state.msg)}</p>` : ''}

        ${hasHistory ? `
          <details class="cap-mgr-hist" ${state.historyOpen ? 'open' : ''}>
            <summary>📜 ${isEn ? `Capital change log (${histDesc.length})` : `पूँजी बदलाव का इतिहास (${histDesc.length})`}</summary>
            <div class="cap-h-list">
              ${histDesc.slice(0, 40).map((h) => `
                <div class="cap-h-row">
                  <div class="cap-h-left">
                    ${kindBadge(h.kind)}
                    <b>${h.kind === 'decrease' ? '−' : h.kind === 'increase' ? '+' : ''}${fmtInr(h.amount)}</b>
                    <span class="cap-h-flow">${fmtInr(h.prev_capital)} → <b>${fmtInr(h.new_capital)}</b></span>
                    <div class="cap-h-meta">📅 ${escHtml(h.date)}${h.note ? ` · ${escHtml(h.note)}` : ''}${h.by ? ` · 👤 ${escHtml(h.by)}` : ''}</div>
                  </div>
                  ${isAdmin ? (
                    state.confirmDeleteId === h.id
                      ? `<div class="cap-h-acts">
                          <button type="button" class="cap-h-del-ok" data-cap-del-ok="${escHtml(h.id)}" ${state.busy ? 'disabled' : ''}>${isEn ? 'Confirm?' : 'हटाएँ?'}</button>
                          <button type="button" class="cap-h-del-no" data-cap-del-no>${isEn ? 'No' : 'नहीं'}</button>
                        </div>`
                      : `<button type="button" class="cap-h-del" data-cap-del="${escHtml(h.id)}" title="${isEn ? 'Remove entry' : 'हटाएँ'}">🗑️</button>`
                  ) : ''}
                </div>
              `).join('')}
            </div>
          </details>
        ` : ''}
      </div>
    `;

    const det = el.querySelector('.cap-mgr-hist');
    det?.addEventListener('toggle', () => { state.historyOpen = det.open; });

    el.querySelectorAll('[data-cap-mode]').forEach((b) => {
      b.addEventListener('click', () => {
        state.mode = b.dataset.capMode;
        state.msg = '';
        render();
      });
    });

    const form = el.querySelector('[data-cap-form]');
    form?.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (state.busy || !isAdmin) return;
      const fd = new FormData(form);
      state.busy = true;
      state.msg = '';
      render();
      const res = await saveCapitalChange(sb, {
        kind: state.mode,
        amount: fd.get('amount'),
        date: fd.get('date'),
        note: fd.get('note'),
        actorEmail,
      });
      state.busy = false;
      if (!res.ok) {
        state.msg = res.error || 'सेव नहीं हुआ';
        state.msgOk = false;
      } else {
        state.capital = res.capital;
        state.msgOk = true;
        state.msg = state.mode === 'set'
          ? (isEn ? `Base capital saved: ${fmtInr(res.capital.current_capital)}` : `मूल पूँजी सेव हुई: ${fmtInr(res.capital.current_capital)}`)
          : state.mode === 'increase'
            ? (isEn ? `Capital increased! New base: ${fmtInr(res.capital.current_capital)}` : `पूँजी बढ़ी! नई पूँजी: ${fmtInr(res.capital.current_capital)}`)
            : (isEn ? `Capital reduced! New base: ${fmtInr(res.capital.current_capital)}` : `पूँजी घटी! नई पूँजी: ${fmtInr(res.capital.current_capital)}`);
        if (typeof onUpdated === 'function') onUpdated(res.capital);
      }
      render();
    });

    el.querySelectorAll('[data-cap-del]').forEach((b) => {
      b.addEventListener('click', () => {
        state.confirmDeleteId = b.dataset.capDel;
        render();
      });
    });
    el.querySelector('[data-cap-del-no]')?.addEventListener('click', () => {
      state.confirmDeleteId = null;
      render();
    });
    el.querySelectorAll('[data-cap-del-ok]').forEach((b) => {
      b.addEventListener('click', async () => {
        if (state.busy || !isAdmin) return;
        state.busy = true;
        render();
        const res = await deleteCapitalEntry(sb, b.dataset.capDelOk, { actorEmail });
        state.busy = false;
        state.confirmDeleteId = null;
        if (!res.ok) {
          state.msg = res.error || 'हटाया नहीं जा सका';
          state.msgOk = false;
        } else {
          state.capital = res.capital;
          state.msgOk = true;
          state.msg = isEn ? 'Entry removed and capital recalculated.' : 'रिकॉर्ड हटाया गया और पूँजी दोबारा जुड़ी।';
          if (typeof onUpdated === 'function') onUpdated(res.capital);
        }
        render();
      });
    });
  };

  render();
  return {
    setCapital(next) {
      state.capital = normalizeCapital(next);
      render();
    },
    getCapital() {
      return state.capital;
    },
    refresh: async () => {
      const latest = await fetchCapital(sb);
      state.capital = latest;
      render();
      return latest;
    },
    rerender: render,
  };
}
