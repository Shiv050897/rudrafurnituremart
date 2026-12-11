// "Shop & catalogue" page: the admin decides how the website works for online customers
// (prices + add to cart) and for the showroom catalogue link (pictures only).
import { sb } from './sb.js?v=1';
const T = (en, hi) => `<span class="L-en">${en}</span><span class="L-hi">${hi}</span>`;
const sec = document.getElementById('sec-storefront');
const DEF = { home_mode: 'shop', show_prices: true, cart_enabled: true, catalogue_enabled: true, online_pay: false };
let cfg = { ...DEF };
async function load() {
  const { data } = await sb.from('site_settings').select('value').eq('key', 'storefront').maybeSingle();
  let v = data?.value; if (typeof v === 'string') { try { v = JSON.parse(v); } catch { v = null; } }
  cfg = { ...DEF, ...(v && typeof v === 'object' ? v : {}) };
  const { data: p } = await sb.from('products').select('id,price,price_type,sales_mode').eq('is_active', true);
  const all = p || [], cart = all.filter((x) => x.price_type === 'fixed' && x.price != null).length;
  const tog = (k, en, hi, sub) => `<label class="sf-row"><input type="checkbox" data-k="${k}" ${cfg[k] ? 'checked' : ''}><span><b>${T(en, hi)}</b><small>${sub}</small></span></label>`;
  sec.innerHTML = `<div class="panel-head"><div><div class="kicker">${T('WEBSITE · TWO WAYS', 'वेबसाइट · दो तरीक़े')}</div><h2>🛍️ ${T('Shop & catalogue', 'दुकान और कैटलॉग')}</h2></div></div>
    <div class="sf-grid">
      <div class="sf-card"><h3>🛒 ${T('Online shop — home page', 'ऑनलाइन दुकान — होम पेज')}</h3><p class="subtle">rudrafurnituremart.com</p>
        <div class="sf-modes"><label><input type="radio" name="home_mode" value="shop" ${cfg.home_mode !== 'catalogue' ? 'checked' : ''}> ${T('Shop: prices + add to cart', 'दुकान: दाम + कार्ट')}</label>
        <label><input type="radio" name="home_mode" value="catalogue" ${cfg.home_mode === 'catalogue' ? 'checked' : ''}> ${T('Catalogue only (no prices)', 'सिर्फ़ कैटलॉग (दाम नहीं)')}</label></div>
        ${tog('show_prices', 'Show prices', 'दाम दिखाएँ', 'Fixed-price products show their price')}
        ${tog('cart_enabled', 'Allow add to cart & online order', 'कार्ट और ऑनलाइन ऑर्डर चालू', 'Customers order directly (COD / UPI)')}
        ${tog('online_pay', 'Razorpay online payment', 'Razorpay ऑनलाइन भुगतान', 'UPI / card / net banking at checkout; paid orders get the bill by email')}
        <p class="sf-note">✅ ${cart} / ${all.length} ${T('products can be ordered online. All products show on the home page; those with a fixed price get the price and Add to cart. To add a price: All products → edit → Price type “Fixed” and price.', 'प्रोडक्ट ऑनलाइन ऑर्डर हो सकते हैं। सारे प्रोडक्ट होम पेज पर दिखते हैं; जिनका पक्का दाम है उन पर दाम और कार्ट बटन आता है। दाम डालने के लिए: All products → बदलें → Price type “Fixed” और दाम।')}</p></div>
      <div class="sf-card"><h3>📖 ${T('Showroom catalogue', 'शोरूम कैटलॉग')}</h3><p class="subtle">rudrafurnituremart.com/catalogue/</p>
        ${tog('catalogue_enabled', 'Catalogue link on', 'कैटलॉग लिंक चालू', 'Pictures and details only — no prices, no cart. The team opens it from the Rudra Management app to show customers in the shop.')}
        <p><a class="secondary-btn" href="/catalogue/" target="_blank" rel="noopener">👁️ ${T('Open catalogue', 'कैटलॉग खोलें')}</a> <a class="secondary-btn" href="/" target="_blank" rel="noopener">👁️ ${T('Open shop', 'दुकान खोलें')}</a></p></div>
    </div>
    <button type="button" class="primary-btn" id="sf-save">✔ ${T('Save', 'सेव करें')}</button> <span class="message" id="sf-msg"></span>`;
  sec.querySelector('#sf-save').addEventListener('click', save);
}
async function save() {
  sec.querySelectorAll('[data-k]').forEach((c) => { cfg[c.dataset.k] = c.checked; });
  cfg.home_mode = sec.querySelector('[name=home_mode]:checked')?.value || 'shop';
  const { error } = await sb.from('site_settings').upsert({ key: 'storefront', value: cfg }, { onConflict: 'key' });
  sec.querySelector('#sf-msg').textContent = error ? '⚠️ ' + error.message : '✅ Saved — live on the website now / सेव हो गया';
}
let started = false;
async function check() {
  if (document.getElementById('dashboard').hidden || started) return;
  const { data: { session } } = await sb.auth.getSession(); if (!session) return;
  started = true; load();
}
new MutationObserver(check).observe(document.getElementById('dashboard'), { attributes: true, attributeFilter: ['hidden'] });
check();
