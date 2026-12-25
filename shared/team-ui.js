// Team logins screen (owner only), used by the admin panel and the Rudra Management app.
// mountTeam(element, supabaseClient, { myEmail }) — add / remove logins, set passwords, change roles.
// Everything goes through the "team-admin" function, which checks the caller is the owner.
import { issueForceLogout, fetchForceLogoutPolicy } from './session-guard.js?v=1';
import { broadcastRwCrossTab } from './rw-live.js?v=5';

const FN = 'https://txueuktoagvcidwdxjxe.supabase.co/functions/v1/team-admin';
const PROD_PROXY_FN = 'https://rudrafurnituremart.com/api/team-admin';
const SB_KEY = 'sb_publishable_cgK84vg1sY7R1TOxGfsYjw_02uy6ulI';
const PROXY_FN = '/api/team-admin';
const ROLE = { staff: ['👔', 'MD', 'MD'], senior_carpenter: ['🔨', 'Rudra Chief', 'Rudra Chief'], admin: ['👑', 'एडमिन', 'Admin'] };
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const when = (t) => t ? new Date(t).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '';

async function getFreshAccessToken(supabase) {
  let { data: { session } } = await supabase.auth.getSession();
  if (!session) return null;
  const nowSec = Math.floor(Date.now() / 1000);
  if (session.expires_at && session.expires_at < nowSec + 45) {
    try {
      const { data } = await supabase.auth.refreshSession();
      if (data?.session) session = data.session;
    } catch { /* use existing session */ }
  }
  return session?.access_token || null;
}

async function fallbackTeamListFromDb(supabase) {
  // Primary direct read: team_people() RPC (already live in Supabase & returns id, name, email, role)
  try {
    const [pplRes, invRes] = await Promise.all([
      supabase.rpc('team_people'),
      supabase.from('staff_invites').select('email,role'),
    ]);
    if (!pplRes.error && Array.isArray(pplRes.data)) {
      const byEmail = new Map();
      for (const p of pplRes.data) {
        const em = String(p.email || '').trim().toLowerCase();
        if (!em) continue;
        byEmail.set(em, {
          id: p.id || p.user_id || '',
          email: em,
          role: p.role || 'staff',
          status: 'active',
          last_sign_in_at: null,
        });
      }
      for (const inv of Array.isArray(invRes.data) ? invRes.data : []) {
        const em = String(inv.email || '').trim().toLowerCase();
        if (em && !byEmail.has(em)) {
          byEmail.set(em, { email: em, role: inv.role || 'staff', status: 'invited', last_sign_in_at: null });
        }
      }
      if (byEmail.size > 0) return { ok: true, team: [...byEmail.values()] };
    }
  } catch { /* try next */ }
  try {
    const { data: rpcList, error: rpcErr } = await supabase.rpc('team_admin_list');
    if (!rpcErr && Array.isArray(rpcList)) return { ok: true, team: rpcList };
  } catch { /* ignore */ }
  return null;
}

async function callTeamAdmin(supabase, body) {
  const token = await getFreshAccessToken(supabase);
  if (!token) return { ok: false, message: 'दोबारा लॉग इन करें · Please log in again' };

  const init = {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: SB_KEY,
      Authorization: 'Bearer ' + token,
    },
    body: JSON.stringify(body),
  };

  const isProdSite = /^(www\.)?rudrafurnituremart\.com$/i.test(window.location.hostname || '');
  const tryUrl = async (url, extra = {}) => {
    try {
      const r = await fetch(url, { ...init, ...extra });
      const ct = String(r.headers.get('content-type') || '').toLowerCase();
      if (r.status !== 404 && r.status !== 405 && ct.includes('application/json')) {
        const data = await r.json().catch(() => null);
        if (data && typeof data === 'object') return data;
      }
    } catch { /* fall through */ }
    return null;
  };

  // Order:
  // 1) Same-origin /api/team-admin (Express server or Cloudflare Pages Function)
  // 2) Direct Supabase Edge Function (works on rudrafurnituremart.com)
  // 3) Production Cloudflare Pages proxy (works on preview/run.app origins too)
  const urls = isProdSite
    ? [[FN, {}], [PROXY_FN, { credentials: 'same-origin' }]]
    : [[PROXY_FN, { credentials: 'same-origin' }], [PROD_PROXY_FN, {}], [FN, {}]];

  for (const [u, extra] of urls) {
    const res = await tryUrl(u, extra);
    if (res) return res;
  }

  // Fallback for reading team list directly from Supabase RPC (team_people)
  if (body?.action === 'list') {
    const fb = await fallbackTeamListFromDb(supabase);
    if (fb) return fb;
  }

  if (!navigator.onLine) {
    return { ok: false, message: 'इंटरनेट बंद है · You appear to be offline' };
  }
  return {
    ok: false,
    message: isProdSite
      ? 'टीम सेवा से संपर्क नहीं हो पाया — कृपया दोबारा कोशिश करें · Could not reach team service, please retry'
      : 'कृपया rudrafurnituremart.com/admin/ से खोलकर टीम लॉगिन बदलें · Please open rudrafurnituremart.com/admin/ to edit team logins',
  };
}
const CSS = `
.rt-team{--ok:#15803D;--bad:#B42318;--ln:#E2D0B3;font-size:16px}
.rt-team h3{margin:14px 0 6px;font-size:18px}.rt-team h3 small,.rt-team label small,.rt-team .sub{display:block;font-size:12.5px;font-weight:500;opacity:.75}
.rt-team label{display:block;font-weight:700;margin:10px 0 4px}
.rt-team input{width:100%;box-sizing:border-box;min-height:52px;font-size:17px;border:1px solid var(--ln);border-radius:12px;padding:8px 12px;background:#fff}
.rt-team .pw{display:flex;gap:6px}.rt-team .pw input{flex:1}
.rt-team button{min-height:50px;border-radius:12px;border:2px solid var(--ln);background:#fff;font:inherit;font-weight:700;cursor:pointer;padding:6px 12px;color:inherit}
.rt-team button small{display:block;font-size:12px;font-weight:500;opacity:.75}
.rt-team .main{width:100%;margin-top:12px;background:#3B2618;border-color:#C79A52;color:#FFF4DF;font-size:18px;min-height:58px}
.rt-team .roles{display:grid;grid-template-columns:repeat(3,1fr);gap:6px;margin-top:6px}
.rt-team .roles .on{background:#DCFCE7;border-color:var(--ok)}
.rt-team .msg{margin:8px 0 0;font-weight:700}.rt-team .msg.ok{color:var(--ok)}.rt-team .msg.bad{color:var(--bad)}
.rt-team .member{border:1px solid var(--ln);border-radius:14px;padding:12px;margin:10px 0;background:#fff}
.rt-team .member b{font-size:17px;word-break:break-all}
.rt-team .acts{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}
.rt-team .danger{border-color:#F4A79D;color:var(--bad)}
.rt-team .pill{display:inline-block;padding:2px 10px;border-radius:999px;background:#F2E3C8;font-size:13px;font-weight:700;margin-right:4px}
.rt-team .box{margin-top:8px;padding:10px;border-radius:12px;background:#FBF5EA}
.rt-team .hint{font-size:13.5px;opacity:.85;margin:6px 0}`;

export function mountTeam(el, supabase, opts = {}) {
  if (!document.getElementById('rt-team-css')) { const s = document.createElement('style'); s.id = 'rt-team-css'; s.textContent = CSS; document.head.appendChild(s); }
  const me = String(opts.myEmail || '').toLowerCase();
  let role = 'staff';
  el.classList.add('rt-team');
  el.innerHTML = `
    <div class="box" style="margin:0 0 14px;border:1.5px solid #F4A79D;background:#FFF7F6">
      <h3 style="margin:0 0 4px">🚪 मोबाइल ऐप लॉग आउट नियंत्रण <small>Force Logout Mobile Apps (users stay logged in unless forced here or they log out)</small></h3>
      <label style="margin:8px 0 4px">कारण (वैकल्पिक) <small>Optional reason shown on user phone</small><input data-fl-reason maxlength="120" placeholder="जैसे: पासवर्ड बदलें / Please re-login"></label>
      <div class="acts" style="margin-top:8px">
        <button type="button" class="danger" data-fl-role="senior_carpenter">🔨 सभी Rudra Chief<small>Force Logout /works/</small></button>
        <button type="button" class="danger" data-fl-role="staff">👔 सभी MD<small>Force Logout /app/</small></button>
        <button type="button" class="danger" data-fl-all>🚪 सभी मोबाइल ऐप<small>Force Logout All Apps</small></button>
      </div>
      <p class="msg" data-fl-msg role="status"></p>
      <div data-fl-history style="margin-top:8px"></div>
    </div>
    <h3>➕ नया खाता बनाएँ <small>Create a login</small></h3>
    <form data-f="new" novalidate>
      <label>📧 ईमेल <small>Email</small><input name="email" type="email" inputmode="email" autocomplete="off" placeholder="e.g. rfmart.work@gmail.com / जैसे: rfmart.work@gmail.com"></label>
      <label>🔑 पासवर्ड <small>Password — at least 8, letters and numbers</small></label>
      <div class="pw"><input name="password" type="password" autocomplete="new-password" minlength="8"><button type="button" data-eye>👁<small>दिखाएँ</small></button></div>
      <label>पद <small>Role</small></label>
      <div class="roles">${Object.entries(ROLE).map(([k, r]) => `<button type="button" data-role="${k}" class="${k === role ? 'on' : ''}">${r[0]} ${r[1]}<small>${r[2]}</small></button>`).join('')}</div>
      <p class="hint">पासवर्ड उस व्यक्ति को फ़ोन पर या मिलकर बताएँ — ग्रुप में न भेजें। वह ऐप में इसी ईमेल-पासवर्ड से लॉग इन करेगा। <span class="sub">Tell the password privately. They log in with this email and password.</span></p>
      <button type="submit" class="main">✔ खाता बनाएँ<small>Create login</small></button>
      <p class="msg" data-msg role="status"></p>
    </form>
    <h3>👥 टीम <small>Team</small></h3>
    <div data-list><p class="hint">लोड हो रहा है… Loading…</p></div>`;
  const f = el.querySelector('[data-f=new]'), list = el.querySelector('[data-list]');
  const flMsg = el.querySelector('[data-fl-msg]'), flHist = el.querySelector('[data-fl-history]'), flReasonInp = el.querySelector('[data-fl-reason]');
  const say = (node, t, ok) => { if (!node) return; node.textContent = t; node.className = 'msg ' + (ok ? 'ok' : 'bad'); };

  const notifyForceLogoutLive = (payload) => {
    try {
      if (typeof window.__adminBroadcastForceLogout === 'function') {
        window.__adminBroadcastForceLogout(payload);
      } else {
        broadcastRwCrossTab({ type: 'rw:force_logout', source: 'admin', ...payload });
      }
    } catch { /* non-blocking */ }
  };

  async function loadForceHistory() {
    if (!flHist) return;
    const pol = await fetchForceLogoutPolicy(supabase);
    const items = Array.isArray(pol?.history) ? pol.history.slice(0, 6) : [];
    if (!items.length) {
      flHist.innerHTML = '<p class="hint" style="margin:4px 0">अभी कोई फ़ोर्स लॉगआउट नहीं किया गया · No force logouts yet</p>';
      return;
    }
    flHist.innerHTML = `<div class="sub" style="font-weight:700;margin-bottom:4px">हाल के फ़ोर्स लॉगआउट / Recent force logouts:</div>` +
      items.map((h) => `<div class="sub">🚪 <b>${esc(h.target || '')}</b> · ${esc(when(h.at))}${h.reason ? ` · ${esc(h.reason)}` : ''}${h.by ? ` · by ${esc(h.by)}` : ''}</div>`).join('');
  }

  let armedBtn = null;
  let armedTimer = null;
  const resetArmed = () => {
    if (armedTimer) { clearTimeout(armedTimer); armedTimer = null; }
    if (armedBtn) {
      if (armedBtn.dataset.origHtml) armedBtn.innerHTML = armedBtn.dataset.origHtml;
      delete armedBtn.dataset.flArmed;
      delete armedBtn.dataset.origHtml;
      armedBtn.style.background = '';
      armedBtn.style.color = '';
      armedBtn = null;
    }
  };

  async function triggerForceLogout(spec, confirmText, btn) {
    if (btn && !btn.dataset.flArmed) {
      resetArmed();
      btn.dataset.flArmed = '1';
      btn.dataset.origHtml = btn.innerHTML;
      btn.style.background = '#B42318';
      btn.style.color = '#fff';
      btn.innerHTML = '⚠️ पक्का लॉग आउट?<small>Tap again to confirm</small>';
      say(flMsg, `${confirmText.split('\n')[0]} — दोबारा बटन दबाएँ`, false);
      armedBtn = btn;
      armedTimer = setTimeout(resetArmed, 6000);
      return;
    }
    resetArmed();
    if (btn) btn.disabled = true;
    const reason = flReasonInp?.value?.trim() || '';
    const r = await issueForceLogout(supabase, { ...spec, reason, byEmail: me });
    if (btn) btn.disabled = false;
    if (!r.ok) {
      say(flMsg, r.message || 'फ़ोर्स लॉगआउट सेव नहीं हो पाया · Could not force logout', false);
      return;
    }
    notifyForceLogoutLive({
      targetType: spec.targetType,
      user_id: spec.userId || '',
      email: spec.email || '',
      role: spec.role || '',
      app: spec.appKey || '',
      ms: r.entry.ms,
      reason,
    });
    if (flReasonInp) flReasonInp.value = '';
    say(flMsg, `✅ लॉग आउट आदेश भेजा गया · Forced logout sent to ${r.label}`, true);
    loadForceHistory();
  }

  const call = (body) => callTeamAdmin(supabase, body);

  function draw(team) {
    list.innerHTML = (team || []).map((m) => {
      const r = ROLE[m.role] || ['', m.role, m.role]; const mine = m.email === me;
      return `<div class="member" data-email="${esc(m.email)}" data-uid="${esc(m.id || '')}" data-urole="${esc(m.role || '')}">
        <b>${esc(m.email)}</b>
        <div><span class="pill">${r[0]} ${r[1]} · ${r[2]}</span>${m.status === 'active' ? `✅ चालू${m.last_sign_in_at ? ' · आख़िरी लॉग इन ' + when(m.last_sign_in_at) : ' · अभी लॉग इन नहीं किया'}` : '⏳ खाता अभी नहीं बना · No login yet'}${mine ? ' · <b>आप / You</b>' : ''}</div>
        <div class="acts">
          ${m.status !== 'active' ? `<button type="button" data-make>🔑 खाता बनाएँ<small>Create login</small></button>` : `<button type="button" data-pwopen>🔑 पासवर्ड बदलें<small>Change password</small></button>`}
          ${!mine && m.status === 'active' ? `<button type="button" class="danger" data-fl-user>🚪 लॉग आउट करें<small>Force logout</small></button>` : ''}
          ${!mine && m.status === 'active' ? `<button type="button" data-roleopen>🔄 पद बदलें<small>Change role</small></button>` : ''}
          ${!mine ? `<button type="button" class="danger" data-rm>🚫 हटाएँ<small>Remove</small></button>` : ''}
        </div>
        <div class="box" data-pwbox hidden><div class="pw"><input type="password" autocomplete="new-password" placeholder="नया पासवर्ड / New password"><button type="button" data-eye>👁</button></div><button type="button" class="main" data-pwsave>✔ पासवर्ड सेव करें<small>Save password</small></button><p class="msg"></p></div>
        <div class="box" data-rolebox hidden><div class="roles">${Object.entries(ROLE).map(([k, x]) => `<button type="button" data-setrole="${k}" class="${k === m.role ? 'on' : ''}">${x[0]} ${x[1]}<small>${x[2]}</small></button>`).join('')}</div><p class="msg"></p></div>
      </div>`;
    }).join('') || '<p class="hint">अभी कोई नहीं · Nobody yet</p>';
  }

  async function load() {
    list.innerHTML = '<p class="hint">लोड हो रहा है… Loading…</p>';
    const r = await call({ action: 'list' });
    if (r.ok) draw(r.team);
    else list.innerHTML = `<p class="msg bad">${esc(r.message)}</p><button type="button" data-retry style="margin-top:8px">🔄 फिर कोशिश करें<small>Retry</small></button>`;
  }

  el.addEventListener('click', async (e) => {
    const t = e.target.closest('button'); if (!t || !el.contains(t)) return;
    if (t.hasAttribute('data-retry')) { load(); return; }
    if (t.hasAttribute('data-fl-all')) {
      await triggerForceLogout(
        { targetType: 'all' },
        'सभी मोबाइल ऐप (RUDRA WORKS और Rudra Management) से सभी को तुरंत लॉग आउट करें?\nForce logout everyone from all mobile apps?',
        t
      );
      return;
    }
    if (t.dataset.flRole) {
      const rKey = t.dataset.flRole;
      const rName = rKey === 'senior_carpenter' ? 'Rudra Chief (/works/)' : 'MD (/app/)';
      await triggerForceLogout(
        { targetType: 'role', role: rKey },
        `सभी ${rName} खातों को तुरंत लॉग आउट करें?\nForce logout all ${rName} devices?`,
        t
      );
      return;
    }
    const card = t.closest('.member'); const email = card?.dataset.email;
    if (t.hasAttribute('data-fl-user') && email) {
      await triggerForceLogout(
        { targetType: 'user', userId: card.dataset.uid || '', email, role: card.dataset.urole || '' },
        `${email} को सभी मोबाइल ऐप से तुरंत लॉग आउट करें?\nForce logout ${email} from all mobile apps?`,
        t
      );
      return;
    }
    if (t.hasAttribute('data-eye')) { const i = t.parentElement.querySelector('input'); i.type = i.type === 'password' ? 'text' : 'password'; return; }
    if (t.dataset.role) { role = t.dataset.role; f.querySelectorAll('[data-role]').forEach((b) => b.classList.toggle('on', b === t)); return; }
    if (t.hasAttribute('data-make')) { f.email.value = email; f.password.focus(); f.scrollIntoView({ behavior: 'smooth' }); return; }
    if (t.hasAttribute('data-pwopen')) { const b = card.querySelector('[data-pwbox]'); b.hidden = !b.hidden; b.querySelector('input').focus(); return; }
    if (t.hasAttribute('data-roleopen')) { const b = card.querySelector('[data-rolebox]'); b.hidden = !b.hidden; return; }
    if (t.hasAttribute('data-pwsave')) {
      const box = card.querySelector('[data-pwbox]'); const pw = box.querySelector('input').value; const m = box.querySelector('.msg');
      t.disabled = true; const r = await call({ action: 'password', email, password: pw }); t.disabled = false;
      say(m, r.message, r.ok); if (r.ok) box.querySelector('input').value = ''; return;
    }
    if (t.dataset.setrole) {
      const nr = t.dataset.setrole; if (nr === 'admin' && !confirm('इन्हें एडमिन बनाएँ? एडमिन सब कुछ बदल सकता है।\nMake admin? An admin can change everything.')) return;
      const r = await call({ action: 'role', email, role: nr }); if (r.ok) draw(r.team); else say(card.querySelector('[data-rolebox] .msg'), r.message, false); return;
    }
    if (t.hasAttribute('data-rm')) {
      if (!confirm(`${email} का खाता हटाएँ? वह तुरंत लॉग आउट हो जाएगा और दोबारा लॉग इन नहीं कर पाएगा। उसका पुराना रिकॉर्ड बना रहेगा।\nRemove this login? They are signed out at once.`)) return;
      t.disabled = true; const r = await call({ action: 'remove', email }); t.disabled = false;
      if (r.ok) { draw(r.team); } else alert(r.message);
    }
  });

  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = f.email.value.trim().toLowerCase(), pw = f.password.value, m = f.querySelector('[data-msg]');
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { say(m, 'सही ईमेल लिखें · Enter a valid email'); f.email.focus(); return; }
    if (pw.length < 8 || !/[0-9]/.test(pw) || !/[A-Za-z]/.test(pw)) { say(m, 'पासवर्ड कम से कम 8 अक्षर, अक्षर और अंक दोनों · At least 8, letters and numbers'); f.password.focus(); return; }
    if (role === 'admin' && !confirm('इन्हें एडमिन बनाएँ? / Make admin?')) return;
    const btn = f.querySelector('[type=submit]'); btn.disabled = true; say(m, 'रुकिए… Please wait…', true);
    const r = await call({ action: 'create', email, password: pw, role }); btn.disabled = false;
    say(m, r.ok ? `${r.message} — ${email}` : r.message, r.ok);
    if (r.ok) { f.reset(); draw(r.team); }
  });
  load();
  loadForceHistory();
  return { reload: () => { load(); loadForceHistory(); } };
}

// Every account on the website (customers and team): search, edit name/mobile, set password,
// block / unblock, delete a customer login, and create a customer account.
export function mountAccounts(el, supabase, opts = {}) {
  if (!document.getElementById('rt-team-css')) { const s = document.createElement('style'); s.id = 'rt-team-css'; s.textContent = CSS; document.head.appendChild(s); }
  const me = String(opts.myEmail || '').toLowerCase();
  let q = '', offset = 0, timer = null;
  el.classList.add('rt-team');
  el.innerHTML = `
    <input data-q type="search" placeholder="🔎 ईमेल, नाम या मोबाइल से ढूँढें / 🔎 Search email, name or mobile">
    <p class="hint" data-count></p>
    <div data-list></div>
    <button type="button" data-more hidden>⬇️ और दिखाएँ<small>Show more</small></button>
    <details style="margin-top:14px"><summary style="font-weight:800;cursor:pointer;min-height:44px">➕ ग्राहक का नया खाता बनाएँ <small class="sub">Create a customer account</small></summary>
      <form data-f="cust" novalidate>
        <label>📧 ईमेल <small>Email</small><input name="email" type="email" inputmode="email" autocomplete="off"></label>
        <label>🙋 नाम <small>Name</small><input name="full_name" maxlength="120" autocomplete="off"></label>
        <label>📱 मोबाइल <small>Mobile (10 digits)</small><input name="phone" inputmode="numeric" maxlength="10" autocomplete="off"></label>
        <label>🔑 पासवर्ड <small>Password — at least 8, letters and numbers</small></label>
        <div class="pw"><input name="password" type="password" autocomplete="new-password"><button type="button" data-eye>👁</button></div>
        <button type="submit" class="main">✔ खाता बनाएँ<small>Create account</small></button>
        <p class="msg" data-cmsg></p>
      </form></details>`;
  const list = el.querySelector('[data-list]'), more = el.querySelector('[data-more]'), cf = el.querySelector('[data-f=cust]');
  const say = (node, t, ok) => { node.textContent = t; node.className = 'msg ' + (ok ? 'ok' : 'bad'); };
  const call = (body) => callTeamAdmin(supabase, body);
  const card = (u) => {
    const team = u.role !== 'customer'; const r = ROLE[u.role] || ['🙋', 'ग्राहक', 'Customer']; const mine = u.email === me;
    return `<div class="member" data-email="${esc(u.email)}">
      <b>${esc(u.full_name || u.email)}</b>${u.full_name ? `<div class="sub">${esc(u.email)}</div>` : ''}
      <div><span class="pill">${r[0]} ${r[1]} · ${r[2]}</span>${u.blocked ? '<span class="pill" style="background:#FEE4E2;color:#B42318">🚫 बंद · Blocked</span>' : ''}${mine ? ' <b>आप / You</b>' : ''}</div>
      <div class="sub">${u.phone ? '📱 ' + esc(u.phone) + ' · ' : ''}🛒 ${u.orders} ऑर्डर${Number(u.spent) ? ' · ₹' + Math.round(u.spent).toLocaleString('en-IN') : ''} · बना ${when(u.created_at)}${u.last_sign_in_at ? ' · आख़िरी लॉग इन ' + when(u.last_sign_in_at) : ''}</div>
      <div class="acts">
        <button type="button" data-a="edit">✏️ नाम / मोबाइल<small>Edit</small></button>
        <button type="button" data-a="pw">🔑 पासवर्ड<small>Set password</small></button>
        ${team ? '<span class="hint">टीम का खाता — “टीम लॉगिन” में बदलें · Manage in Team logins</span>'
          : `${u.blocked ? '<button type="button" data-a="unblock">✅ चालू करें<small>Unblock</small></button>' : '<button type="button" class="danger" data-a="block">🚫 बंद करें<small>Block</small></button>'}<button type="button" class="danger" data-a="delete">🗑️ मिटाएँ<small>Delete</small></button>`}
      </div>
      <div class="box" data-box="edit" hidden><label>नाम <small>Name</small><input data-name value="${esc(u.full_name || '')}" maxlength="120"></label><label>मोबाइल <small>Mobile</small><input data-phone value="${esc(u.phone || '')}" inputmode="numeric" maxlength="10"></label><button type="button" class="main" data-a="saveedit">✔ सेव करें<small>Save</small></button><p class="msg"></p></div>
      <div class="box" data-box="pw" hidden><div class="pw"><input type="password" data-pw autocomplete="new-password" placeholder="नया पासवर्ड / New password"><button type="button" data-eye>👁</button></div><button type="button" class="main" data-a="savepw">✔ पासवर्ड सेव करें<small>Save password</small></button><p class="msg"></p></div>
    </div>`;
  };
  async function load(reset) {
    if (reset) { offset = 0; list.innerHTML = '<p class="hint">लोड हो रहा है… Loading…</p>'; }
    const r = await call({ action: 'users', q, offset });
    if (!r.ok) { list.innerHTML = `<p class="msg bad">${esc(r.message)}</p><button type="button" data-retry style="margin-top:8px">🔄 फिर कोशिश करें<small>Retry</small></button>`; return; }
    const html = r.users.map(card).join('');
    if (reset) list.innerHTML = html || '<p class="hint">कोई खाता नहीं मिला · No accounts found</p>'; else list.insertAdjacentHTML('beforeend', html);
    offset += r.users.length;
    el.querySelector('[data-count]').textContent = `कुल ${r.total} खाते · ${r.total} accounts`;
    more.hidden = offset >= r.total;
  }
  el.querySelector('[data-q]').addEventListener('input', (e) => { clearTimeout(timer); timer = setTimeout(() => { q = e.target.value.trim(); load(true); }, 350); });
  more.addEventListener('click', () => load(false));
  el.addEventListener('click', async (e) => {
    const t = e.target.closest('button'); if (!t || !el.contains(t)) return;
    if (t.hasAttribute('data-retry')) { load(true); return; }
    if (t.hasAttribute('data-eye')) { const i = t.parentElement.querySelector('input'); i.type = i.type === 'password' ? 'text' : 'password'; return; }
    const c = t.closest('.member'); if (!c) return; const email = c.dataset.email; const a = t.dataset.a;
    if (a === 'edit' || a === 'pw') { const b = c.querySelector(`[data-box="${a}"]`); b.hidden = !b.hidden; return; }
    if (a === 'saveedit') { const b = c.querySelector('[data-box=edit]'); t.disabled = true; const r = await call({ action: 'profile', email, full_name: b.querySelector('[data-name]').value, phone: b.querySelector('[data-phone]').value }); t.disabled = false; say(b.querySelector('.msg'), r.message, r.ok); return; }
    if (a === 'savepw') { const b = c.querySelector('[data-box=pw]'); t.disabled = true; const r = await call({ action: 'password', email, password: b.querySelector('[data-pw]').value }); t.disabled = false; say(b.querySelector('.msg'), r.message, r.ok); if (r.ok) b.querySelector('[data-pw]').value = ''; return; }
    if (a === 'block' && !confirm(`${email} का खाता बंद करें? वह लॉग इन नहीं कर पाएगा।\nBlock this account?`)) return;
    if (a === 'delete') {
      const typed = prompt(`⚠️ ${email} का खाता हमेशा के लिए मिट जाएगा (उसके ऑर्डर रिकॉर्ड में रहेंगे)।\nपक्का करने के लिए पूरा ईमेल लिखें / Type the full email to confirm:`);
      if (typed === null) return;
      t.disabled = true; const r = await call({ action: 'delete', email, confirm: typed }); t.disabled = false; alert(r.message); if (r.ok) load(true); return;
    }
    if (a === 'block' || a === 'unblock') { t.disabled = true; const r = await call({ action: a, email }); t.disabled = false; if (!r.ok) alert(r.message); load(true); }
  });
  cf.addEventListener('submit', async (e) => {
    e.preventDefault(); const m = cf.querySelector('[data-cmsg]');
    const body = { action: 'create', role: 'customer', email: cf.email.value.trim().toLowerCase(), full_name: cf.full_name.value.trim(), phone: cf.phone.value.trim(), password: cf.password.value };
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(body.email)) { say(m, 'सही ईमेल लिखें · Enter a valid email'); return; }
    if (body.phone && !/^[6-9][0-9]{9}$/.test(body.phone)) { say(m, 'मोबाइल 10 अंकों का हो · Mobile must be 10 digits'); return; }
    const btn = cf.querySelector('[type=submit]'); btn.disabled = true; const r = await call(body); btn.disabled = false;
    say(m, r.message, r.ok); if (r.ok) { cf.reset(); load(true); }
  });
  load(true);
  return { reload: () => load(true) };
}
