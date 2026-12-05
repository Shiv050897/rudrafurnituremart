// Language switch for the admin portal: English (default) or Hindi.
// The pages are written bilingually ("हिंदी <small class=en>English</small>",
// "हिंदी / English", "<b>हिंदी</b><small>English</small>"). This script shows only the
// chosen language, also for text that the page adds later and for alert/confirm/prompt boxes.
const DEV = /[ऀ-ॿ]/;
const LAT = /[A-Za-z]/;
const KEY = 'rfm-admin-lang';
let lang = (() => { try { return localStorage.getItem(KEY) === 'hi' ? 'hi' : 'en'; } catch { return 'en'; } })();
const pairs = new WeakMap();   // text node / attribute owner -> {en, hi}
const setByMe = new WeakMap(); // text node -> value we wrote
const SKIP = new Set(['SCRIPT', 'STYLE', 'TEXTAREA', 'INPUT', 'CODE', 'PRE']);

// English-only UI text that should also read in Hindi.
const EN_HI = {
  'STORE CONTROL': 'दुकान नियंत्रण', 'CATALOGUE EDITOR': 'सामान संपादक', 'YOUR INVENTORY': 'आपका सामान', 'STORE CONFIGURATION': 'दुकान सेटिंग',
  'CUSTOMER LEADS': 'ग्राहक पूछताछ', 'BILLING CONTROL': 'बिल नियंत्रण', 'CUSTOMER VOICE': 'ग्राहकों की आवाज़', 'TEAM OPERATIONS': 'टीम का काम',
  'PAYMENT VERIFICATION': 'भुगतान जाँच', 'SALES & FULFILMENT': 'बिक्री और डिलीवरी', 'SECURE ADMIN ACCESS': 'सुरक्षित एडमिन लॉगिन', 'SECURE ADMIN ACCESS · ADMIN ONLY': 'सुरक्षित एडमिन लॉगिन · सिर्फ़ एडमिन',
  'TEAM ACCESS · ADMIN ONLY': 'टीम लॉगिन · सिर्फ़ एडमिन', 'ALL ACCOUNTS · ADMIN ONLY': 'सारे खाते · सिर्फ़ एडमिन', 'OVERVIEW': 'एक नज़र में',
  'Search products...': 'सामान ढूँढें...', 'Loading products...': 'सामान लोड हो रहा है...', 'View website': 'वेबसाइट देखें', 'items': 'सामान',
};
const HI_EN = Object.fromEntries(Object.entries(EN_HI).map(([e, h]) => [h, e]));

// "हिंदी / English" -> {en, hi}. Also handles the "·" separator inside messages.
function split(s, allowDot) {
  if (!DEV.test(s) || !LAT.test(s)) return null;
  const lead = s.match(/^\s*/)[0], trail = s.match(/\s*$/)[0];
  const body = s.trim();
  const re = allowDot ? /\s+(?:\/|·)\s+/ : /\s+\/\s+/;
  const parts = body.split(re);
  if (parts.length < 2) return null;
  const hi = parts.filter((p) => DEV.test(p));
  const en = parts.filter((p) => !DEV.test(p) && LAT.test(p));
  if (!hi.length || !en.length) return null;
  const sym = (parts[0].match(/^[^\p{L}\p{N}]+/u) || [''])[0];
  let enS = en.join(' / ');
  if (sym.trim() && DEV.test(parts[0]) && !enS.startsWith(sym.trim())) enS = sym + enS;
  return { en: lead + enS + trail, hi: lead + hi.join(' / ') + trail };
}
function dictPair(s) {
  const t = s.trim(); if (!t) return null;
  const lead = s.match(/^\s*/)[0], trail = s.match(/\s*$/)[0];
  if (EN_HI[t]) return { en: s, hi: lead + EN_HI[t] + trail };
  if (HI_EN[t]) return { en: lead + HI_EN[t] + trail, hi: s };
  return null;
}

function doText(node) {
  const cur = node.data;
  if (setByMe.get(node) === cur) return;
  const p = split(cur, !!node.parentElement?.closest('.msg,[data-msg],.message,.status')) || dictPair(cur);
  if (!p) { pairs.delete(node); return; }
  pairs.set(node, p);
  const v = p[lang];
  if (v !== cur) { setByMe.set(node, v); node.data = v; } else setByMe.set(node, cur);
}

const ATTRS = ['placeholder', 'title', 'aria-label'];
function doAttrs(el) {
  for (const a of ATTRS) {
    const v = el.getAttribute(a); if (!v) continue;
    const key = '__i18n_' + a;
    if (el[key] && (el[key].en === v || el[key].hi === v)) { const want = el[key][lang]; if (want !== v) el.setAttribute(a, want); continue; }
    const p = split(v, true) || dictPair(v);
    if (p) { el[key] = p; if (p[lang] !== v) el.setAttribute(a, p[lang]); }
  }
}

// <x>हिंदी <small class="en">English</small></x>  and  <b>हिंदी</b><small>English</small>
function doPair(enEl) {
  if (enEl.classList.contains('L-en')) return;
  const t = enEl.textContent;
  if (DEV.test(t) || !LAT.test(t)) return;
  let n = enEl.previousSibling, found = false; const nodes = [];
  while (n) {
    if (n.nodeType === 3) { if (DEV.test(n.data)) { nodes.push(n); found = true; } else if (n.data.trim() && LAT.test(n.data)) break; }
    else if (n.nodeType === 1) {
      if (n.classList.contains('L-hi')) { found = true; }
      else if (['B', 'STRONG', 'SPAN', 'EM'].includes(n.tagName) && DEV.test(n.textContent) && !n.querySelector('input,select,button')) { n.classList.add('L-hi'); found = true; }
      else break;
    }
    n = n.previousSibling;
  }
  if (!found) return;
  for (const tn of nodes) {
    const m = tn.data.match(/^(\s*[^\p{L}\p{N}\s]*\s*)([\s\S]*?)(\s*)$/u);
    const frag = document.createDocumentFragment();
    if (m && m[1]) frag.appendChild(document.createTextNode(m[1]));
    const s = document.createElement('span'); s.className = 'L-hi'; s.textContent = m ? m[2] : tn.data; frag.appendChild(s);
    if (m && m[3]) frag.appendChild(document.createTextNode(m[3]));
    tn.replaceWith(frag);
  }
  enEl.classList.add('L-en');
}

let busy = false;
function process(root) {
  if (!root) return;
  busy = true;
  try {
    if (root.nodeType === 3) { if (!SKIP.has(root.parentElement?.tagName) && !root.parentElement?.closest('[data-noi18n]')) doText(root); return; }
    if (root.nodeType !== 1 || SKIP.has(root.tagName) || root.closest?.('[data-noi18n]')) { if (root.nodeType === 1 && (root.tagName === 'INPUT' || root.tagName === 'TEXTAREA')) doAttrs(root); return; }
    root.querySelectorAll('.en, small, .sub').forEach((el) => { if (!el.closest('[data-noi18n]')) doPair(el); });
    if (root.matches?.('.en, small, .sub')) doPair(root);
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, {
      acceptNode: (n) => n.nodeType === 1 ? (SKIP.has(n.tagName) || n.hasAttribute('data-noi18n') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_SKIP) : NodeFilter.FILTER_ACCEPT,
    });
    let n; while ((n = w.nextNode())) doText(n);
    root.querySelectorAll('input,textarea,[title],[aria-label]').forEach(doAttrs);
    doAttrs(root);
  } finally { busy = false; }
}

function apply() {
  document.documentElement.lang = lang;
  document.documentElement.dataset.lang = lang;
  document.querySelectorAll('[data-lang-btn]').forEach((b) => { b.classList.toggle('on', b.dataset.langBtn === lang); b.setAttribute('aria-pressed', String(b.dataset.langBtn === lang)); });
  busy = true;
  try {
    const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    let n; while ((n = w.nextNode())) { const p = pairs.get(n); if (p && n.data !== p[lang]) { setByMe.set(n, p[lang]); n.data = p[lang]; } }
  } finally { busy = false; }
  process(document.body);
}
export function setLang(l) { lang = l === 'hi' ? 'hi' : 'en'; try { localStorage.setItem(KEY, lang); } catch { /* private mode */ } apply(); document.dispatchEvent(new CustomEvent('langchange', { detail: lang })); }
export const getLang = () => lang;
export const t = (en, hi) => (lang === 'hi' ? hi : en);

// alert / confirm / prompt: show only the chosen language
function pickMsg(m) {
  const s = String(m ?? '');
  const lines = s.split('\n');
  if (lines.length > 1) {
    const hi = lines.filter((l) => DEV.test(l)), en = lines.filter((l) => !DEV.test(l) && LAT.test(l));
    if (hi.length && en.length) return lines.filter((l) => (lang === 'hi' ? !(!DEV.test(l) && LAT.test(l)) : !DEV.test(l))).map((l) => (split(l, true) || { en: l, hi: l })[lang]).join('\n');
  }
  return lines.map((l) => (split(l, true) || { en: l, hi: l })[lang]).join('\n');
}
const _a = window.alert.bind(window), _c = window.confirm.bind(window), _p = window.prompt.bind(window);
window.alert = (m) => _a(pickMsg(m));
window.confirm = (m) => _c(pickMsg(m));
window.prompt = (m, d) => _p(pickMsg(m), d);

document.addEventListener('click', (e) => { const b = e.target.closest('[data-lang-btn]'); if (b) setLang(b.dataset.langBtn); });
new MutationObserver((list) => {
  if (busy) return;
  for (const m of list) {
    if (m.type === 'characterData') process(m.target);
    else if (m.type === 'attributes') doAttrs(m.target);
    else m.addedNodes.forEach(process);
  }
}).observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['placeholder', 'title'] });
apply();
