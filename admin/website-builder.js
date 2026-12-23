// "Menus, Sections & Order" studio (#sec-layout):
// Lets Admin add, edit, delete, show/hide, and change the sequence of:
// 1) Website Sections (reorder/hide/edit built-in sections + create/edit/delete custom sections with photo/video/GIF)
// 2) Collection & Room Menus (add/edit/delete/reorder filter tabs & room cards + sync Supabase categories)
// 3) Header & Footer Navigation Menus (add/edit/delete/reorder links)
// 4) Products Sequence (reorder products ↑/↓/Top/position #, quick Add/Edit/Delete)
import { sb } from './sb.js?v=1';

const T = (en, hi) => `<span class="L-en">${en}</span><span class="L-hi">${hi}</span>`;
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const slugify = (v) => String(v || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || ('item-' + Date.now().toString(36));

const DEFAULT_SECTIONS = [
  { id: 'hero', type: 'builtin', name_hi: 'फ़ुल-विड्थ हीरो बैनर स्लाइडर', name_en: 'Full-Width Hero Banner', desc: 'मुख्य स्लाइडर (फ़ोटो/वीडियो), तीर और डॉट्स', visible: true, editable_head: false },
  { id: 'trust', type: 'builtin', name_hi: 'ऑफ़र काउंटडाउन व "क्यों रुद्र?" पट्टी', name_en: 'Countdown & Why Rudra Strip', desc: 'सेल काउंटडाउन कार्ड और 4 भरोसा कार्ड (ऊपर "ऑफ़र पट्टी व कार्ड" टैब से बदलें)', visible: true, editable_head: false },
  { id: 'collections', type: 'builtin', name_hi: 'कमरे के अनुसार चुनें (6-कार्ड ग्रिड)', name_en: 'Shop By Categories Grid', desc: 'साफ़ चौकोर फ़ोटो व नीचे नाम वाले कार्ड ("श्रेणी कार्ड व मेनू" टैब से बदलें)', visible: true, editable_head: true, default_kicker: '', default_title: 'कमरे के अनुसार चुनें' },
  { id: 'products', type: 'builtin', name_hi: 'हमारा कलेक्शन (सामान सूची)', name_en: 'Product Catalogue & Filters', desc: 'फ़िल्टर मेनू, सर्च और सभी फ़र्नीचर कार्ड', visible: true, editable_head: true, default_kicker: '✦ पसंद करें और पूरा विवरण देखें', default_title: 'हमारा कलेक्शन' },
  { id: 'custom', type: 'builtin', name_hi: 'ऑर्डर पर बनवाएँ', name_en: 'Custom Order & Process', desc: 'मनचाहे नाप में निर्माण और 3 आसान क़दम', visible: true, editable_head: true, default_kicker: 'ऑर्डर पर निर्माण', default_title: 'आपके नाप और पसंद का फ़र्नीचर' },
  { id: 'reviews', type: 'builtin', name_hi: 'ग्राहकों का विश्वास (राय)', name_en: 'Customer Reviews', desc: 'ग्राहकों की रेटिंग और अनुभव', visible: true, editable_head: true, default_kicker: '✦ 1999 से हज़ारों खुश परिवार', default_title: 'ग्राहकों का विश्वास' },
  { id: 'refer', type: 'builtin', name_hi: 'रेफ़रल इनाम पट्टी', name_en: 'Referral Offer Ribbon', desc: 'दोस्त को रेफ़र करें और ₹500–₹1,000 पाएँ', visible: true, editable_head: false },
  { id: 'visit', type: 'builtin', name_hi: 'दुकान पर पधारें व पूछताछ', name_en: 'Showroom Visit & Enquiry Form', desc: 'जौनपुर पता, मैप लिंक, सवाल-जवाब और कॉल-बैक फ़ॉर्म', visible: true, editable_head: true, default_kicker: '✦ हमारा शोरूम व कारख़ाना', default_title: 'दुकान पर पधारें' },
];

const BUILTIN_MAP = Object.fromEntries(DEFAULT_SECTIONS.map((s) => [s.id, s]));

const DEFAULT_ROOMS = [
  { key: 'Living', en: 'Living room', hi: 'बैठक / ड्राइंग रूम', tab_hi: 'बैठक', hiItems: 'सोफ़ा, सेंटर टेबल, टीवी यूनिट', image: 'https://images.unsplash.com/photo-1555041469-a586c61ea9bc?w=900&auto=format&fit=crop&q=80', visible: true },
  { key: 'Bedroom', en: 'Bedroom', hi: 'बेडरूम', tab_hi: 'बेडरूम', hiItems: 'पलंग, अलमारी, ड्रेसिंग टेबल', image: 'https://images.unsplash.com/photo-1505693416388-ac5ce068fe85?w=900&auto=format&fit=crop&q=80', visible: true },
  { key: 'Dining', en: 'Dining', hi: 'डाइनिंग', tab_hi: 'डाइनिंग', hiItems: '4, 6 और 8 कुर्सी वाले सेट', image: 'https://images.unsplash.com/photo-1617806118233-18e1de247200?w=900&auto=format&fit=crop&q=80', visible: true },
  { key: 'Office', en: 'Office', hi: 'ऑफिस', tab_hi: 'ऑफिस', hiItems: 'मेज़, कुर्सी, रैक', image: 'https://images.unsplash.com/photo-1497366754035-f200968a6e72?w=900&auto=format&fit=crop&q=80', visible: true },
  { key: 'Kids', en: 'Kids room', hi: 'बच्चों का कमरा', tab_hi: 'बच्चों का', hiItems: 'सिंगल बेड, पढ़ाई की टेबल, अलमारी', image: 'https://images.unsplash.com/photo-1505693416388-ac5ce068fe85?w=900&auto=format&fit=crop&q=80', visible: true },
  { key: 'Doors', en: 'Doors & woodwork', hi: 'दरवाज़े व लकड़ी का काम', tab_hi: 'दरवाज़े', hiItems: 'मेन गेट, कमरों के दरवाज़े, नक्काशी', image: 'https://images.unsplash.com/photo-1600607687920-4e2a09cf159d?w=900&auto=format&fit=crop&q=80', visible: true },
];

const DEFAULT_NAV_MENU = [
  { id: 'nav-collections', label: 'कमरे के अनुसार', href: '#collections', visible: true, new_tab: false },
  { id: 'nav-products', label: 'फ़र्नीचर', href: '#products', visible: true, new_tab: false },
  { id: 'nav-custom', label: 'ऑर्डर पर बनवाएँ', href: '#custom', visible: true, new_tab: false },
  { id: 'nav-visit', label: 'संपर्क व पता', href: '#visit', visible: true, new_tab: false },
  { id: 'nav-order-bill', label: 'मेरा ऑर्डर / बिल', href: '/order-bill.html#phone-search', visible: true, new_tab: false },
  { id: 'nav-refer', label: '🤝 रेफ़र करें', href: '/refer.html', visible: true, new_tab: false },
];

const DEFAULT_ANNOUNCEMENT = {
  enabled: true,
  text_prefix: '25+ वर्षों का भरोसा · दोस्त को रेफ़र करें, कोड',
  code: 'RUDRA500',
  text_suffix: 'पर ₹500 छूट पाएँ · सीधे कारख़ाने का दाम!',
  href: '/refer.html',
};

const DEFAULT_PROMO_STRIP = {
  countdown: {
    enabled: true,
    badge: 'रुद्र ख़ास सेल',
    heading: 'ऑफ़र समाप्त होने में:',
    end_at: '',
    offer_label: 'UPI / रेफ़रल ऑफ़र',
    offer_text: '₹500 तक सीधी छूट ›',
    href: '#products',
  },
  why_enabled: true,
  why_title: 'क्यों रुद्र?',
  why_items: [
    { icon: 'award', title: '25+ वर्ष भरोसा', subtitle: '', visible: true },
    { icon: 'tag', title: 'सीधे कारख़ाने का दाम', subtitle: '', visible: true },
    { icon: 'truck', title: 'डिलीवरी व फ़िटिंग', subtitle: '', visible: true },
    { icon: 'shield', title: '100% असली लकड़ी', subtitle: '', visible: true },
  ],
};

const WHY_ICONS = [
  ['award', '🏅 Award / Trust'],
  ['tag', '🏷️ Tag / Price'],
  ['truck', '🚚 Delivery Truck'],
  ['shield', '🛡️ Shield / Warranty'],
  ['tools', '🛠️ Fitting / Craft'],
  ['star', '⭐ Star / Rating'],
  ['home', '🏠 Home / Showroom'],
  ['check', '✅ Check / Genuine'],
  ['sparkles', '✨ Sparkles / Offer'],
  ['phone', '📞 Phone / Support'],
];

const VIDEO_EXT_RE = /\.(mp4|webm|mov|m4v|ogv)(\?|#|$)/i;
const GIF_EXT_RE = /\.gif(\?|#|$)/i;

const root = document.getElementById('sec-layout');
let activeTab = 'menus';
let sections = DEFAULT_SECTIONS.map((s) => ({ id: s.id, type: 'builtin', visible: true, custom_kicker: '', custom_title: '' }));
let rooms = DEFAULT_ROOMS.map((r) => ({ ...r }));
let navMenu = DEFAULT_NAV_MENU.map((n) => ({ ...n }));
let announcement = { ...DEFAULT_ANNOUNCEMENT };
let promoStrip = {
  countdown: { ...DEFAULT_PROMO_STRIP.countdown },
  why_enabled: true,
  why_title: DEFAULT_PROMO_STRIP.why_title,
  why_items: DEFAULT_PROMO_STRIP.why_items.map((x) => ({ ...x })),
};
let products = [];
let productOrder = [];
let productThumbnailsMap = {};
let categories = [];
let prodSearch = '';
let prodCatFilter = '';
let editingCustomIdx = -1; // -1 closed, >=0 editing existing, 'new' creating new

function parseSetting(val) {
  if (val == null) return null;
  if (typeof val === 'string') { try { return JSON.parse(val); } catch { return val; } }
  return val;
}

function detectMediaType(url, explicit) {
  if (explicit === 'video' || explicit === 'gif' || explicit === 'image') return explicit;
  const u = String(url || '').trim();
  if (VIDEO_EXT_RE.test(u)) return 'video';
  if (GIF_EXT_RE.test(u)) return 'gif';
  return 'image';
}

function setMsg(text, ok = true) {
  const el = root?.querySelector('#wb-msg');
  if (!el) return;
  el.textContent = text;
  el.style.color = ok ? '#0F7B6C' : '#B42318';
}

function normalizeRooms(raw) {
  if (Array.isArray(raw) && raw.length) {
    return raw
      .filter((r) => r && (r.key || r.hi || r.en))
      .map((r, i) => {
        const key = String(r.key || slugify(r.en || r.hi || ('menu-' + (i + 1)))).trim();
        const def = DEFAULT_ROOMS.find((d) => d.key === key);
        return {
          key,
          en: String(r.en || def?.en || key).trim(),
          hi: String(r.hi || def?.hi || key).trim(),
          tab_hi: String(r.tab_hi || def?.tab_hi || r.hi || key).trim(),
          hiItems: String(r.hiItems ?? def?.hiItems ?? '').trim(),
          image: String(r.image || def?.image || DEFAULT_ROOMS[0].image).trim(),
          category_id: r.category_id || null,
          visible: r.visible !== false,
        };
      });
  }
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    return DEFAULT_ROOMS.map((d) => {
      const ov = raw[d.key] || {};
      return {
        ...d,
        image: (typeof ov.image === 'string' && ov.image.trim()) ? ov.image.trim() : d.image,
        hi: (typeof ov.hi === 'string' && ov.hi.trim()) ? ov.hi.trim() : d.hi,
        tab_hi: (typeof ov.tab_hi === 'string' && ov.tab_hi.trim()) ? ov.tab_hi.trim() : d.tab_hi,
        hiItems: (typeof ov.hiItems === 'string' && ov.hiItems.trim()) ? ov.hiItems.trim() : d.hiItems,
        visible: ov.visible !== false,
      };
    });
  }
  return DEFAULT_ROOMS.map((d) => ({ ...d }));
}

function normalizeSections(raw) {
  if (!Array.isArray(raw) || !raw.length) {
    return DEFAULT_SECTIONS.map((s) => ({ id: s.id, type: 'builtin', visible: true, custom_kicker: '', custom_title: '' }));
  }
  const seen = new Set();
  const out = [];
  raw.forEach((s) => {
    if (!s || !s.id) return;
    if (s.type === 'builtin' && BUILTIN_MAP[s.id]) {
      if (seen.has(s.id)) return;
      seen.add(s.id);
      out.push({
        id: s.id,
        type: 'builtin',
        visible: s.visible !== false,
        custom_kicker: String(s.custom_kicker || '').trim(),
        custom_title: String(s.custom_title || '').trim(),
      });
    } else if (s.type === 'custom') {
      out.push({
        id: String(s.id),
        type: 'custom',
        visible: s.visible !== false,
        kicker: String(s.kicker || '').trim(),
        title: String(s.title || '').trim(),
        body: String(s.body || '').trim(),
        media_url: String(s.media_url || '').trim(),
        media_type: detectMediaType(s.media_url, s.media_type),
        cta_text: String(s.cta_text || '').trim(),
        cta_href: String(s.cta_href || '').trim(),
        theme: ['cream', 'warm', 'dark', 'highlight'].includes(s.theme) ? s.theme : 'warm',
        layout: ['media-right', 'media-left', 'center'].includes(s.layout) ? s.layout : 'media-right',
      });
    }
  });
  // Ensure any newly introduced built-in sections are present
  DEFAULT_SECTIONS.forEach((d) => {
    if (!seen.has(d.id)) {
      out.push({ id: d.id, type: 'builtin', visible: true, custom_kicker: '', custom_title: '' });
    }
  });
  return out;
}

function normalizeNav(raw) {
  if (!Array.isArray(raw) || !raw.length) return DEFAULT_NAV_MENU.map((x) => ({ ...x }));
  const items = raw
    .filter((x) => x && (x.label || x.href))
    .map((x, i) => ({
      id: String(x.id || ('nav-' + (i + 1))),
      label: String(x.label || '').trim(),
      href: String(x.href || '#top').trim(),
      visible: x.visible !== false,
      new_tab: !!x.new_tab,
    }));
  if (!items.some((x) => /order-bill\.html/i.test(x.href))) {
    items.push({ id: 'nav-order-bill', label: 'मेरा ऑर्डर / बिल', href: '/order-bill.html#phone-search', visible: true, new_tab: false });
  }
  if (!items.some((x) => /\/refer\.html/i.test(x.href))) {
    items.push({ id: 'nav-refer', label: '🤝 रेफ़र करें', href: '/refer.html', visible: true, new_tab: false });
  }
  return items;
}

async function uploadMediaFile(file, folder, nameHint) {
  const mime = String(file?.type || '').toLowerCase();
  const ext = (String(file?.name || '').split('.').pop() || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const isVideo = mime.startsWith('video/') || ['mp4', 'webm', 'mov', 'm4v', 'ogv'].includes(ext);
  const isGif = mime === 'image/gif' || ext === 'gif';
  const isImg = mime.startsWith('image/') || ['jpg', 'jpeg', 'png', 'webp', 'avif'].includes(ext);
  if (!isVideo && !isGif && !isImg) throw new Error('Use JPG, PNG, WebP, GIF, MP4 or WebM file.');
  if (file.size > 40 * 1024 * 1024) throw new Error('File must be under 40 MB.');

  const safeExt = isVideo
    ? (['mp4', 'webm', 'mov', 'm4v', 'ogv'].includes(ext) ? ext : 'mp4')
    : isGif ? 'gif' : (['jpg', 'jpeg', 'png', 'webp', 'avif'].includes(ext) ? (ext === 'jpeg' ? 'jpg' : ext) : 'jpg');
  const contentType = mime || (isVideo ? 'video/mp4' : isGif ? 'image/gif' : 'image/jpeg');
  const mediaType = isVideo ? 'video' : isGif ? 'gif' : 'image';
  const safeStem = slugify(nameHint || file.name.replace(/\.[^.]+$/, ''));
  const path = `${folder}/${Date.now()}-${Math.random().toString(36).slice(2, 6)}-${safeStem}.${safeExt}`;

  // Try Supabase Storage first for images
  if (!isVideo) {
    try {
      const { error } = await sb.storage.from('product-images').upload(path, file, { contentType, upsert: false });
      if (!error) {
        const { data } = sb.storage.from('product-images').getPublicUrl(path);
        if (data?.publicUrl) return { url: data.publicUrl, media_type: mediaType };
      }
    } catch {}
  }

  // Fallback to Express media route (handles MP4, WebM, MOV, GIF, images up to 40 MB)
  const { data: { session } } = await sb.auth.getSession();
  const token = session?.access_token;
  if (!token) throw new Error('Please sign in again to upload media.');
  const res = await fetch('/api/hero-media', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': contentType,
      'X-File-Name': `${safeStem}.${safeExt}`,
    },
    body: file,
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || !json?.ok || !json?.url) throw new Error(json?.error || 'Could not upload file.');
  return { url: json.url, media_type: json.media_type || mediaType };
}

function buildShell() {
  root.innerHTML = `
    <div class="panel-head pic-head">
      <div>
        <div class="kicker">${T('WEBSITE BUILDER · MENUS, SECTIONS & SEQUENCE', 'वेबसाइट बिल्डर · मेनू, सेक्शन व क्रम')}</div>
        <h2>📐 ${T('Menus, Sections & Product Order', 'मेनू, सेक्शन व सामान का क्रम')}</h2>
        <p class="subtle pic-sub">${T('Add, delete, show/hide, and change the sequence of every menu, homepage section, and product shown on the website.', 'वेबसाइट के सभी मेनू, कलेक्शन फ़िल्टर, होमपेज सेक्शन और सामान जोड़ें, हटाएँ और उनका क्रम (Sequence) बदलें।')}</p>
      </div>
      <div class="pic-head-actions">
        <a href="#sec-pictures" class="secondary-btn">🖼️ ${T('Banner & Photos', 'बैनर व फ़ोटो')}</a>
        <a href="../" target="_blank" rel="noopener" class="secondary-btn">↗ ${T('View website', 'वेबसाइट देखें')}</a>
        <button type="button" class="secondary-btn" id="wb-refresh">🔄 ${T('Refresh', 'ताज़ा करें')}</button>
      </div>
    </div>
    <div class="pic-tabs" role="tablist">
      <button type="button" role="tab" data-wtab="menus" class="is-on">🏷️ ${T('Category Cards & Menus', 'श्रेणी कार्ड व मेनू')}</button>
      <button type="button" role="tab" data-wtab="cards">🎁 ${T('Announcement & Promo Cards', 'ऑफ़र पट्टी व कार्ड')}</button>
      <button type="button" role="tab" data-wtab="sections">📑 ${T('Website Sections', 'वेबसाइट सेक्शन')}</button>
      <button type="button" role="tab" data-wtab="nav">🧭 ${T('Header & Footer Menu', 'हेडर व फ़ुटर मेनू')}</button>
      <button type="button" role="tab" data-wtab="products">🛋️ ${T('Products Sequence', 'सामान का क्रम')}</button>
    </div>
    <p id="wb-msg" class="message pic-msg" role="status"></p>
    <div id="wb-pane-menus" class="pic-pane"></div>
    <div id="wb-pane-cards" class="pic-pane" hidden></div>
    <div id="wb-pane-sections" class="pic-pane" hidden></div>
    <div id="wb-pane-nav" class="pic-pane" hidden></div>
    <div id="wb-pane-products" class="pic-pane" hidden></div>
  `;
  root.querySelector('#wb-refresh').addEventListener('click', loadAll);
  root.querySelectorAll('[data-wtab]').forEach((b) => {
    b.addEventListener('click', () => switchTab(b.dataset.wtab));
  });
}

function switchTab(tab) {
  activeTab = tab;
  root.querySelectorAll('[data-wtab]').forEach((b) => {
    const on = b.dataset.wtab === tab;
    b.classList.toggle('is-on', on);
    b.setAttribute('aria-selected', String(on));
  });
  ['menus', 'cards', 'sections', 'nav', 'products'].forEach((k) => {
    const p = root.querySelector(`#wb-pane-${k}`);
    if (p) p.hidden = k !== tab;
  });
}

// ============================================================================
// TAB 1: COLLECTION & ROOM MENUS (Filter pills in #tabs + Cards in #rooms)
// ============================================================================
async function syncCategoriesFromRooms() {
  try {
    const { data: existingCats } = await sb.from('categories').select('id,name,slug,sort_order,is_active');
    const list = existingCats || [];
    for (let i = 0; i < rooms.length; i++) {
      const r = rooms[i];
      if (!r.en && !r.hi) continue;
      let match = list.find((c) => (r.category_id && c.id === r.category_id) || c.slug === slugify(r.key) || c.name.toLowerCase() === r.en.toLowerCase());
      if (match) {
        r.category_id = match.id;
        await sb.from('categories').update({ sort_order: i + 1, is_active: r.visible !== false }).eq('id', match.id);
      } else if (!DEFAULT_ROOMS.some((d) => d.key === r.key)) {
        // Auto-create category row for newly added custom collection menus so Admin can assign products to it
        const catName = r.en || r.hi;
        const catSlug = slugify(r.key || catName);
        const { data: inserted } = await sb
          .from('categories')
          .insert({ name: catName, slug: catSlug, sort_order: i + 1, is_active: r.visible !== false })
          .select('id')
          .maybeSingle();
        if (inserted?.id) r.category_id = inserted.id;
      }
    }
    window.dispatchEvent(new CustomEvent('rfm-categories-changed'));
  } catch {
    // Non-fatal: site_settings still stores all collection menus cleanly
  }
}

async function saveRoomsMenu(quietText) {
  const clean = rooms.map((r, i) => ({
    key: String(r.key || slugify(r.en || r.hi || ('menu-' + (i + 1)))).trim(),
    en: String(r.en || r.hi || r.key).trim(),
    hi: String(r.hi || r.en || r.key).trim(),
    tab_hi: String(r.tab_hi || r.hi || r.en || r.key).trim(),
    hiItems: String(r.hiItems || '').trim(),
    image: String(r.image || DEFAULT_ROOMS[0].image).trim(),
    category_id: r.category_id || null,
    visible: r.visible !== false,
  })).filter((r) => r.key && (r.hi || r.en));

  if (!clean.length) {
    setMsg('Keep at least one collection menu item.', false);
    return;
  }
  rooms = clean;
  await syncCategoriesFromRooms();
  const { error } = await sb.from('site_settings').upsert({ key: 'website_rooms', value: rooms }, { onConflict: 'key' });
  if (error) { setMsg('Could not save collection menus: ' + error.message, false); return; }
  window.dispatchEvent(new CustomEvent('rfm-rooms-changed'));
  setMsg(quietText || '✔ Collection & Room menus saved! Website filter pills and room cards are updated.', true);
}

function renderMenusPane() {
  const pane = root.querySelector('#wb-pane-menus');
  if (!pane) return;
  pane.innerHTML = `
    <div class="pic-toolbar">
      <div>
        <strong>${T(`Collection Filter & Room Menus (${rooms.length})`, `कलेक्शन फ़िल्टर व कमरे मेनू (${rooms.length})`)}</strong>
        <p class="subtle wb-hint">${T('Controls the filter buttons (सभी, बैठक, बेडरूम…) under "हमारा कलेक्शन" AND the room cards under "कमरे के अनुसार चुनें".', 'यह "हमारा कलेक्शन" के फ़िल्टर बटन (बैठक, बेडरूम, डाइनिंग…) और "कमरे के अनुसार चुनें" के कार्ड — दोनों का नाम, फ़ोटो और क्रम बदलता है।')}</p>
      </div>
      <div class="pic-toolbar-btns">
        <button type="button" class="secondary-btn" id="wb-room-reset">↩️ ${T('Restore Default 6', 'डिफ़ॉल्ट 6 वापस लाएँ')}</button>
        <button type="button" class="secondary-btn" id="wb-room-add">➕ ${T('Add New Menu', 'नया मेनू जोड़ें')}</button>
        <button type="button" class="primary-btn" id="wb-room-save">✔ ${T('Save Menus & Order', 'मेनू व क्रम सेव करें')}</button>
      </div>
    </div>

    <div class="wb-add-box" id="wb-room-add-box" hidden>
      <h3>➕ ${T('Add New Collection / Category Menu', 'नया कलेक्शन / श्रेणी मेनू जोड़ें')}</h3>
      <div class="two-col">
        <label>${T('Filter Tab Name (Hindi / Short)', 'फ़िल्टर बटन का नाम (छोटा हिंदी नाम)')} *
          <input type="text" id="new-rm-tab" placeholder="जैसे: मंदिर, झूला, अलमारी, बगीचा">
        </label>
        <label>${T('English Category Name (for Products)', 'अंग्रेज़ी श्रेणी नाम (सामान जोड़ने हेतु)')} *
          <input type="text" id="new-rm-en" placeholder="e.g. Temple, Swing, Wardrobe, Outdoor">
        </label>
      </div>
      <div class="two-col">
        <label>${T('Room Card Heading (Hindi)', 'कमरा कार्ड का शीर्षक')}
          <input type="text" id="new-rm-hi" placeholder="जैसे: पूजा मंदिर व लकड़ी का स्टैंड">
        </label>
        <label>${T('Items Subtitle', 'सामान की सूची')}
          <input type="text" id="new-rm-items" placeholder="जैसे: घर का मंदिर, आरती स्टैंड, चौकी">
        </label>
      </div>
      <div class="wb-add-actions">
        <button type="button" class="secondary-btn" id="wb-room-cancel">${T('Cancel', 'रद्द करें')}</button>
        <button type="button" class="primary-btn" id="wb-room-create">➕ ${T('Add & Save Menu', 'मेनू जोड़ें व सेव करें')}</button>
      </div>
    </div>

    <div class="wb-list">
      ${rooms.map((r, i) => `
        <article class="wb-row-card ${r.visible === false ? 'is-muted' : ''}" data-rmidx="${i}">
          <div class="wb-order-col">
            <span class="wb-pos-badge">#${i + 1}</span>
            <button type="button" class="wb-arrow-btn" data-rmmove="${i}:-1" ${i === 0 ? 'disabled' : ''} title="Move up">↑</button>
            <button type="button" class="wb-arrow-btn" data-rmmove="${i}:1" ${i === rooms.length - 1 ? 'disabled' : ''} title="Move down">↓</button>
          </div>
          <div class="wb-thumb-box">
            <img src="${esc(r.image)}" alt="${esc(r.hi)}">
            <label class="wb-thumb-upload" title="Upload photo">
              📷 ${T('Photo', 'फ़ोटो')}
              <input type="file" accept="image/*" data-rmupload="${i}" hidden>
            </label>
          </div>
          <div class="wb-row-fields">
            <div class="wb-row-top-meta">
              <span class="wb-pill-preview">${esc(r.tab_hi || r.hi)}</span>
              <span class="wb-key-tag">Key: ${esc(r.key)}</span>
              <label class="wb-vis-toggle">
                <input type="checkbox" data-rmvis="${i}" ${r.visible !== false ? 'checked' : ''}>
                <span>${r.visible !== false ? T('Visible', 'वेबसाइट पर चालू') : T('Hidden', 'छिपा हुआ')}</span>
              </label>
            </div>
            <div class="wb-grid-4">
              <label>${T('Filter Button Text', 'फ़िल्टर बटन नाम')}<input type="text" data-rmfield="${i}:tab_hi" value="${esc(r.tab_hi || r.hi)}" maxlength="40"></label>
              <label>${T('Room Card Title', 'कमरा कार्ड नाम')}<input type="text" data-rmfield="${i}:hi" value="${esc(r.hi)}" maxlength="60"></label>
              <label>${T('English / Category', 'अंग्रेज़ी नाम')}<input type="text" data-rmfield="${i}:en" value="${esc(r.en)}" maxlength="50"></label>
              <label>${T('Items Subtitle', 'सामान विवरण')}<input type="text" data-rmfield="${i}:hiItems" value="${esc(r.hiItems)}" maxlength="90"></label>
            </div>
          </div>
          <div class="wb-row-actions">
            ${rooms.length > 1 ? `<button type="button" class="secondary-btn pic-sm-btn del-btn" data-rmdel="${i}" title="Delete menu">🗑 ${T('Delete', 'हटाएँ')}</button>` : ''}
          </div>
        </article>
      `).join('')}
    </div>
  `;

  const addBox = pane.querySelector('#wb-room-add-box');
  pane.querySelector('#wb-room-add').addEventListener('click', () => {
    addBox.hidden = !addBox.hidden;
    if (!addBox.hidden) pane.querySelector('#new-rm-tab')?.focus();
  });
  pane.querySelector('#wb-room-cancel').addEventListener('click', () => { addBox.hidden = true; });
  pane.querySelector('#wb-room-create').addEventListener('click', async () => {
    const tabHi = pane.querySelector('#new-rm-tab').value.trim();
    const en = pane.querySelector('#new-rm-en').value.trim();
    const hi = pane.querySelector('#new-rm-hi').value.trim() || tabHi;
    const hiItems = pane.querySelector('#new-rm-items').value.trim();
    if (!tabHi && !en) { setMsg('Please enter a Hindi or English menu name.', false); return; }
    let baseKey = (en || tabHi).replace(/[^a-zA-Z0-9]+/g, '');
    if (!baseKey) baseKey = 'Menu' + (rooms.length + 1);
    let key = baseKey;
    let n = 2;
    while (rooms.some((x) => x.key.toLowerCase() === key.toLowerCase())) { key = baseKey + n; n++; }
    rooms.push({
      key,
      en: en || tabHi,
      hi: hi || en,
      tab_hi: tabHi || hi || en,
      hiItems: hiItems || `${hi || en} के डिज़ाइन`,
      image: DEFAULT_ROOMS[0].image,
      category_id: null,
      visible: true,
    });
    addBox.hidden = true;
    renderMenusPane();
    await saveRoomsMenu(`✔ Added new menu "${tabHi || en}" and published to website!`);
  });

  pane.querySelector('#wb-room-save').addEventListener('click', async (e) => {
    const btn = e.currentTarget; btn.disabled = true;
    await saveRoomsMenu();
    btn.disabled = false;
  });

  pane.querySelector('#wb-room-reset').addEventListener('click', async () => {
    if (!confirm('Restore the default 6 collection/room menus?')) return;
    rooms = DEFAULT_ROOMS.map((d) => ({ ...d }));
    renderMenusPane();
    await saveRoomsMenu('✔ Default 6 menus restored.');
  });

  pane.querySelectorAll('[data-rmfield]').forEach((inp) => {
    const [idx, key] = inp.dataset.rmfield.split(':');
    inp.addEventListener('input', () => {
      rooms[Number(idx)][key] = inp.value;
      if (key === 'tab_hi') {
        const pill = pane.querySelector(`[data-rmidx="${idx}"] .wb-pill-preview`);
        if (pill) pill.textContent = inp.value || rooms[Number(idx)].hi;
      }
    });
  });

  pane.querySelectorAll('[data-rmvis]').forEach((cb) => {
    cb.addEventListener('change', () => {
      const idx = Number(cb.dataset.rmvis);
      rooms[idx].visible = cb.checked;
      renderMenusPane();
    });
  });

  pane.querySelectorAll('[data-rmmove]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const [idxS, dirS] = btn.dataset.rmmove.split(':');
      const idx = Number(idxS), next = idx + Number(dirS);
      if (next < 0 || next >= rooms.length) return;
      [rooms[idx], rooms[next]] = [rooms[next], rooms[idx]];
      renderMenusPane();
      await saveRoomsMenu('✔ Menu sequence updated on website.');
    });
  });

  pane.querySelectorAll('[data-rmdel]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const idx = Number(btn.dataset.rmdel);
      const item = rooms[idx];
      if (!confirm(`Delete menu "${item.tab_hi || item.hi}" from website?`)) return;
      rooms.splice(idx, 1);
      renderMenusPane();
      await saveRoomsMenu(`✔ Removed "${item.tab_hi || item.hi}" menu from website.`);
    });
  });

  pane.querySelectorAll('[data-rmupload]').forEach((inp) => {
    inp.addEventListener('change', async () => {
      const file = inp.files?.[0]; if (!file) return;
      const idx = Number(inp.dataset.rmupload);
      setMsg(`Uploading photo for ${rooms[idx].hi}…`, true);
      try {
        const up = await uploadMediaFile(file, 'website/rooms', `room-${rooms[idx].key}`);
        rooms[idx].image = up.url;
        renderMenusPane();
        await saveRoomsMenu(`✔ Photo updated for "${rooms[idx].hi}".`);
      } catch (err) {
        setMsg('Photo upload failed: ' + (err.message || err), false);
      } finally {
        inp.value = '';
      }
    });
  });
}

// ============================================================================
// TAB 2: WEBSITE SECTIONS (Built-in + Custom Created Sections)
// ============================================================================
async function saveSections(quietText) {
  const { error } = await sb.from('site_settings').upsert({ key: 'website_sections', value: sections }, { onConflict: 'key' });
  if (error) { setMsg('Could not save website sections: ' + error.message, false); return; }
  setMsg(quietText || '✔ Website sections & sequence saved! Homepage order is live.', true);
}

function renderCustomSectionModal() {
  if (editingCustomIdx === -1) return '';
  const isNew = editingCustomIdx === 'new';
  const cur = isNew ? {
    id: 'sec-custom-' + Date.now().toString(36),
    type: 'custom',
    visible: true,
    kicker: '✦ ख़ास जानकारी',
    title: '',
    body: '',
    media_url: '',
    media_type: 'image',
    cta_text: 'WhatsApp पर पूछें →',
    cta_href: '#contact',
    theme: 'warm',
    layout: 'media-right',
  } : sections[editingCustomIdx];

  return `
    <div class="wb-custom-editor" id="wb-custom-editor">
      <div class="wb-custom-head">
        <h3>${isNew ? '➕ ' + T('Create New Website Section', 'वेबसाइट पर नया सेक्शन बनाएँ') : '✏️ ' + T('Edit Custom Section', 'कस्टम सेक्शन बदलें')}</h3>
        <button type="button" class="secondary-btn pic-sm-btn" id="wb-ce-close">✖ ${T('Close', 'बंद करें')}</button>
      </div>
      <div class="two-col">
        <label>${T('Small Tag / Kicker', 'छोटा टैग (Kicker)')}
          <input type="text" id="ce-kicker" value="${esc(cur.kicker || '')}" maxlength="80" placeholder="✦ ख़ास ऑफ़र / फेस्टिवल सेल">
        </label>
        <label>${T('Section Heading', 'सेक्शन शीर्षक')} *
          <input type="text" id="ce-title" value="${esc(cur.title || '')}" maxlength="120" placeholder="शादी-ब्याह का पूरा फ़र्नीचर पैकेज">
        </label>
      </div>
      <label>${T('Description / Content', 'विवरण / जानकारी')}
        <textarea id="ce-body" rows="3" maxlength="1000" placeholder="यहाँ सेक्शन की पूरी जानकारी लिखें…">${esc(cur.body || '')}</textarea>
      </label>
      <div class="two-col">
        <label>${T('Button Text (optional)', 'बटन का नाम (वैकल्पिक)')}
          <input type="text" id="ce-cta-text" value="${esc(cur.cta_text || '')}" maxlength="50" placeholder="अभी पूछें →">
        </label>
        <label>${T('Button Link', 'बटन का लिंक')}
          <input type="text" id="ce-cta-href" value="${esc(cur.cta_href || '')}" maxlength="200" placeholder="#products, #contact, /refer.html, https://...">
        </label>
      </div>
      <div class="two-col">
        <label>${T('Color Style', 'रंग और स्टाइल')}
          <select id="ce-theme">
            <option value="warm" ${cur.theme === 'warm' ? 'selected' : ''}>Warm Heritage Cream / हल्का क्रीम</option>
            <option value="highlight" ${cur.theme === 'highlight' ? 'selected' : ''}>Royal Gold Highlight / सुनहरा ख़ास बॉक्स</option>
            <option value="dark" ${cur.theme === 'dark' ? 'selected' : ''}>Deep Walnut Dark / गहरा लकड़ी थीम</option>
            <option value="cream" ${cur.theme === 'cream' ? 'selected' : ''}>Clean White Card / सफ़ेद कार्ड</option>
          </select>
        </label>
        <label>${T('Layout Style', 'लेआउट')}
          <select id="ce-layout">
            <option value="media-right" ${cur.layout === 'media-right' ? 'selected' : ''}>Text Left + Photo/Video Right</option>
            <option value="media-left" ${cur.layout === 'media-left' ? 'selected' : ''}>Photo/Video Left + Text Right</option>
            <option value="center" ${cur.layout === 'center' ? 'selected' : ''}>Centered Banner (No split)</option>
          </select>
        </label>
      </div>
      <div class="wb-media-row">
        <label class="primary-btn pic-upload-btn">
          🎬 ${T('Upload Photo / Video / GIF', 'फ़ोटो / वीडियो / GIF अपलोड करें')}
          <input type="file" id="ce-file" accept="image/*,video/mp4,video/webm,video/quicktime,.gif,.webp,.mp4,.webm,.mov" hidden>
        </label>
        <input type="url" id="ce-media-url" value="${esc(cur.media_url || '')}" placeholder="${T('Or paste Photo / Video / GIF URL (optional)', 'या फ़ोटो/वीडियो का लिंक डालें (वैकल्पिक)')}">
        ${cur.media_url ? `<button type="button" class="secondary-btn pic-sm-btn" id="ce-media-clear">✖ ${T('Remove Media', 'मीडिया हटाएँ')}</button>` : ''}
      </div>
      ${cur.media_url ? `
        <div class="wb-ce-preview">
          ${detectMediaType(cur.media_url, cur.media_type) === 'video'
            ? `<video src="${esc(cur.media_url)}" autoplay muted loop playsinline></video>`
            : `<img src="${esc(cur.media_url)}" alt="">`}
        </div>
      ` : ''}
      <div class="wb-add-actions">
        <button type="button" class="secondary-btn" id="wb-ce-cancel">${T('Cancel', 'रद्द करें')}</button>
        <button type="button" class="primary-btn" id="wb-ce-save">✔ ${isNew ? T('Create & Publish Section', 'सेक्शन बनाएँ व सेव करें') : T('Save Section Changes', 'बदलाव सेव करें')}</button>
      </div>
    </div>
  `;
}

function renderSectionsPane() {
  const pane = root.querySelector('#wb-pane-sections');
  if (!pane) return;
  pane.innerHTML = `
    <div class="pic-toolbar">
      <div>
        <strong>${T(`Homepage Sections (${sections.length})`, `होमपेज के सभी सेक्शन (${sections.length})`)}</strong>
        <p class="subtle wb-hint">${T('Move sections up/down to rearrange the homepage, hide/show built-in sections, or create brand-new custom sections with text, photos, or videos.', 'होमपेज के किसी भी सेक्शन को ऊपर-नीचे करें, छिपाएँ/दिखाएँ या फ़ोटो/वीडियो के साथ नया सेक्शन बनाएँ।')}</p>
      </div>
      <div class="pic-toolbar-btns">
        <button type="button" class="secondary-btn" id="wb-sec-reset">↩️ ${T('Default Order', 'डिफ़ॉल्ट क्रम')}</button>
        <button type="button" class="secondary-btn" id="wb-sec-add">➕ ${T('Create New Section', 'नया सेक्शन बनाएँ')}</button>
        <button type="button" class="primary-btn" id="wb-sec-save">✔ ${T('Save Sections', 'सेक्शन सेव करें')}</button>
      </div>
    </div>

    ${renderCustomSectionModal()}

    <div class="wb-list">
      ${sections.map((s, i) => {
        const isBuiltin = s.type === 'builtin';
        const meta = isBuiltin ? BUILTIN_MAP[s.id] : null;
        const displayTitle = isBuiltin ? (s.custom_title || meta?.name_hi || s.id) : (s.title || 'Untitled Section');
        const subText = isBuiltin ? `${meta?.name_en || s.id} · ${meta?.desc || ''}` : `${s.kicker ? s.kicker + ' · ' : ''}${(s.body || '').slice(0, 90)}`;
        return `
          <article class="wb-row-card ${s.visible === false ? 'is-muted' : ''}" data-sidx="${i}">
            <div class="wb-order-col">
              <span class="wb-pos-badge">#${i + 1}</span>
              <button type="button" class="wb-arrow-btn" data-smove="${i}:-1" ${i === 0 ? 'disabled' : ''} title="Move up">↑</button>
              <button type="button" class="wb-arrow-btn" data-smove="${i}:1" ${i === sections.length - 1 ? 'disabled' : ''} title="Move down">↓</button>
            </div>
            <div class="wb-row-fields">
              <div class="wb-row-top-meta">
                <span class="wb-type-badge ${isBuiltin ? 'is-builtin' : 'is-custom'}">${isBuiltin ? T('Built-in', 'मूल सेक्शन') : T('Custom Section', 'नया सेक्शन')}</span>
                <strong class="wb-sec-name">${esc(displayTitle)}</strong>
                <span class="wb-key-tag">#${esc(s.id)}</span>
                <label class="wb-vis-toggle">
                  <input type="checkbox" data-svis="${i}" ${s.visible !== false ? 'checked' : ''}>
                  <span>${s.visible !== false ? T('Shown on website', 'वेबसाइट पर दिख रहा') : T('Hidden', 'छिपा हुआ')}</span>
                </label>
              </div>
              <p class="subtle wb-sec-desc">${esc(subText)}</p>
              ${isBuiltin && meta?.editable_head ? `
                <div class="two-col wb-sec-override">
                  <label>${T('Custom Kicker (optional)', 'ऊपर का छोटा टैग (वैकल्पिक)')}
                    <input type="text" data-sfield="${i}:custom_kicker" value="${esc(s.custom_kicker || '')}" placeholder="${esc(meta.default_kicker || '')}" maxlength="80">
                  </label>
                  <label>${T('Custom Heading (optional)', 'सेक्शन शीर्षक बदलें (वैकल्पिक)')}
                    <input type="text" data-sfield="${i}:custom_title" value="${esc(s.custom_title || '')}" placeholder="${esc(meta.default_title || '')}" maxlength="100">
                  </label>
                </div>
              ` : ''}
            </div>
            <div class="wb-row-actions">
              ${!isBuiltin ? `<button type="button" class="secondary-btn pic-sm-btn" data-sedit="${i}">✏️ ${T('Edit', 'बदलें')}</button>` : ''}
              ${!isBuiltin ? `<button type="button" class="secondary-btn pic-sm-btn del-btn" data-sdel="${i}">🗑 ${T('Delete', 'हटाएँ')}</button>` : ''}
              ${isBuiltin && s.id === 'hero' ? `<a href="#sec-pictures" class="secondary-btn pic-sm-btn">🖼️ ${T('Edit Slides', 'स्लाइड बदलें')}</a>` : ''}
            </div>
          </article>
        `;
      }).join('')}
    </div>
  `;

  pane.querySelector('#wb-sec-add').addEventListener('click', () => {
    editingCustomIdx = 'new';
    renderSectionsPane();
    pane.querySelector('#ce-title')?.focus();
  });

  pane.querySelector('#wb-sec-save').addEventListener('click', async (e) => {
    const btn = e.currentTarget; btn.disabled = true;
    await saveSections();
    btn.disabled = false;
  });

  pane.querySelector('#wb-sec-reset').addEventListener('click', async () => {
    if (!confirm('Reset built-in sections back to their original homepage order? (Your custom sections will be kept at the bottom.)')) return;
    const customs = sections.filter((s) => s.type === 'custom');
    sections = [...DEFAULT_SECTIONS.map((d) => ({ id: d.id, type: 'builtin', visible: true, custom_kicker: '', custom_title: '' })), ...customs];
    renderSectionsPane();
    await saveSections('✔ Default section order restored.');
  });

  pane.querySelectorAll('[data-smove]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const [idxS, dirS] = btn.dataset.smove.split(':');
      const idx = Number(idxS), next = idx + Number(dirS);
      if (next < 0 || next >= sections.length) return;
      [sections[idx], sections[next]] = [sections[next], sections[idx]];
      renderSectionsPane();
      await saveSections('✔ Section order updated on homepage.');
    });
  });

  pane.querySelectorAll('[data-svis]').forEach((cb) => {
    cb.addEventListener('change', async () => {
      const idx = Number(cb.dataset.svis);
      sections[idx].visible = cb.checked;
      renderSectionsPane();
      await saveSections(cb.checked ? '✔ Section is now visible on website.' : '✔ Section hidden from website.');
    });
  });

  pane.querySelectorAll('[data-sfield]').forEach((inp) => {
    const [idx, key] = inp.dataset.sfield.split(':');
    inp.addEventListener('input', () => { sections[Number(idx)][key] = inp.value; });
  });

  pane.querySelectorAll('[data-sedit]').forEach((btn) => {
    btn.addEventListener('click', () => {
      editingCustomIdx = Number(btn.dataset.sedit);
      renderSectionsPane();
      pane.querySelector('#wb-custom-editor')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    });
  });

  pane.querySelectorAll('[data-sdel]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const idx = Number(btn.dataset.sdel);
      const sec = sections[idx];
      if (!confirm(`Delete custom section "${sec.title || sec.id}"?`)) return;
      sections.splice(idx, 1);
      if (editingCustomIdx === idx) editingCustomIdx = -1;
      renderSectionsPane();
      await saveSections('✔ Custom section deleted from website.');
    });
  });

  // Custom section editor listeners
  const editor = pane.querySelector('#wb-custom-editor');
  if (editor) {
    const closeEd = () => { editingCustomIdx = -1; renderSectionsPane(); };
    editor.querySelector('#wb-ce-close').addEventListener('click', closeEd);
    editor.querySelector('#wb-ce-cancel').addEventListener('click', closeEd);
    editor.querySelector('#ce-media-clear')?.addEventListener('click', () => {
      editor.querySelector('#ce-media-url').value = '';
      editor.querySelector('.wb-ce-preview')?.remove();
    });
    editor.querySelector('#ce-file').addEventListener('change', async (ev) => {
      const file = ev.target.files?.[0]; if (!file) return;
      setMsg(`Uploading ${file.name}…`, true);
      try {
        const up = await uploadMediaFile(file, 'website/sections', 'custom-section');
        editor.querySelector('#ce-media-url').value = up.url;
        setMsg('✔ File uploaded! Click Save Section Changes to publish.', true);
      } catch (err) {
        setMsg('Upload failed: ' + (err.message || err), false);
      } finally {
        ev.target.value = '';
      }
    });
    editor.querySelector('#wb-ce-save').addEventListener('click', async () => {
      const title = editor.querySelector('#ce-title').value.trim();
      const body = editor.querySelector('#ce-body').value.trim();
      if (!title && !body) { setMsg('Please enter at least a heading or description.', false); return; }
      const mediaUrl = editor.querySelector('#ce-media-url').value.trim();
      const payload = {
        id: editingCustomIdx === 'new' ? ('sec-custom-' + Date.now().toString(36)) : sections[editingCustomIdx].id,
        type: 'custom',
        visible: editingCustomIdx === 'new' ? true : sections[editingCustomIdx].visible !== false,
        kicker: editor.querySelector('#ce-kicker').value.trim(),
        title,
        body,
        media_url: mediaUrl,
        media_type: detectMediaType(mediaUrl),
        cta_text: editor.querySelector('#ce-cta-text').value.trim(),
        cta_href: editor.querySelector('#ce-cta-href').value.trim(),
        theme: editor.querySelector('#ce-theme').value,
        layout: editor.querySelector('#ce-layout').value,
      };
      if (editingCustomIdx === 'new') {
        sections.push(payload);
      } else {
        sections[editingCustomIdx] = payload;
      }
      editingCustomIdx = -1;
      renderSectionsPane();
      await saveSections(`✔ Section "${title || 'Custom section'}" published to website!`);
    });
  }
}

// ============================================================================
// TAB 3: HEADER & FOOTER NAVIGATION MENU
// ============================================================================
async function saveNavMenu(quietText) {
  const clean = navMenu
    .map((n, i) => ({
      id: String(n.id || ('nav-' + (i + 1))),
      label: String(n.label || '').trim(),
      href: String(n.href || '#top').trim(),
      visible: n.visible !== false,
      new_tab: !!n.new_tab,
    }))
    .filter((n) => n.label && n.href);
  if (!clean.length) { setMsg('Keep at least one navigation menu link.', false); return; }
  navMenu = clean;
  const { error } = await sb.from('site_settings').upsert({ key: 'website_nav_menu', value: navMenu }, { onConflict: 'key' });
  if (error) { setMsg('Could not save navigation menu: ' + error.message, false); return; }
  setMsg(quietText || '✔ Header & Footer navigation menu saved!', true);
}

function getSectionQuickTargets() {
  const base = [
    ['#collections', 'कमरे के अनुसार (#collections)'],
    ['#products', 'फ़र्नीचर (#products)'],
    ['#custom', 'ऑर्डर पर बनवाएँ (#custom)'],
    ['#customer-reviews', 'ग्राहक राय (#customer-reviews)'],
    ['#visit', 'संपर्क व पता (#visit)'],
    ['#contact', 'कॉल बैक फ़ॉर्म (#contact)'],
    ['/refer.html', 'रेफ़र करें पेज (/refer.html)'],
    ['/order-bill.html#phone-search', 'ऑर्डर व बिल (/order-bill.html)'],
    ['/feedback.html', 'राय दें पेज (/feedback.html)'],
  ];
  sections.filter((s) => s.type === 'custom').forEach((s) => {
    base.push(['#' + s.id, `${s.title || s.id} (#${s.id})`]);
  });
  return base;
}

function renderNavPane() {
  const pane = root.querySelector('#wb-pane-nav');
  if (!pane) return;
  const quickTargets = getSectionQuickTargets();
  pane.innerHTML = `
    <div class="pic-toolbar">
      <div>
        <strong>${T(`Top Header & Footer Menu Links (${navMenu.length})`, `ऊपर के हेडर व फ़ुटर मेनू लिंक (${navMenu.length})`)}</strong>
        <p class="subtle wb-hint">${T('Add, edit, delete, or change the sequence of menu buttons in the website top bar.', 'वेबसाइट के सबसे ऊपर दिखने वाले मेनू बटन जोड़ें, बदलें, हटाएँ या क्रम बदलें।')}</p>
      </div>
      <div class="pic-toolbar-btns">
        <button type="button" class="secondary-btn" id="wb-nav-reset">↩️ ${T('Default Menu', 'डिफ़ॉल्ट मेनू')}</button>
        <button type="button" class="secondary-btn" id="wb-nav-add">➕ ${T('Add Menu Link', 'नया लिंक जोड़ें')}</button>
        <button type="button" class="primary-btn" id="wb-nav-save">✔ ${T('Save Header Menu', 'मेनू सेव करें')}</button>
      </div>
    </div>

    <div class="wb-list">
      ${navMenu.map((item, i) => `
        <article class="wb-row-card ${item.visible === false ? 'is-muted' : ''}">
          <div class="wb-order-col">
            <span class="wb-pos-badge">#${i + 1}</span>
            <button type="button" class="wb-arrow-btn" data-nmove="${i}:-1" ${i === 0 ? 'disabled' : ''}>↑</button>
            <button type="button" class="wb-arrow-btn" data-nmove="${i}:1" ${i === navMenu.length - 1 ? 'disabled' : ''}>↓</button>
          </div>
          <div class="wb-row-fields">
            <div class="wb-grid-3">
              <label>${T('Menu Label', 'मेनू का नाम')}
                <input type="text" data-nfield="${i}:label" value="${esc(item.label)}" maxlength="40" placeholder="जैसे: ख़ास ऑफ़र">
              </label>
              <label>${T('Link / Section Target', 'लिंक या सेक्शन (#id / URL)')}
                <input type="text" data-nfield="${i}:href" value="${esc(item.href)}" maxlength="200" placeholder="#products">
              </label>
              <label>${T('Quick Pick Section', 'सेक्शन चुनें')}
                <select data-npick="${i}">
                  <option value="">— ${T('Pick a section', 'सेक्शन चुनें')} —</option>
                  ${quickTargets.map(([val, lbl]) => `<option value="${esc(val)}" ${item.href === val ? 'selected' : ''}>${esc(lbl)}</option>`).join('')}
                </select>
              </label>
            </div>
            <div class="wb-nav-flags">
              <label class="wb-vis-toggle">
                <input type="checkbox" data-nvis="${i}" ${item.visible !== false ? 'checked' : ''}>
                <span>${item.visible !== false ? T('Visible', 'दिख रहा है') : T('Hidden', 'छिपा है')}</span>
              </label>
              <label class="wb-vis-toggle">
                <input type="checkbox" data-ntab="${i}" ${item.new_tab ? 'checked' : ''}>
                <span>${T('Open in new tab', 'नए टैब में खुले')}</span>
              </label>
            </div>
          </div>
          <div class="wb-row-actions">
            ${navMenu.length > 1 ? `<button type="button" class="secondary-btn pic-sm-btn del-btn" data-ndel="${i}">🗑 ${T('Delete', 'हटाएँ')}</button>` : ''}
          </div>
        </article>
      `).join('')}
    </div>
  `;

  pane.querySelector('#wb-nav-add').addEventListener('click', () => {
    navMenu.push({ id: 'nav-' + Date.now().toString(36), label: 'नया मेनू', href: '#products', visible: true, new_tab: false });
    renderNavPane();
    setMsg('New menu item added — edit its name & link, then click Save Header Menu.', true);
  });

  pane.querySelector('#wb-nav-save').addEventListener('click', async (e) => {
    const btn = e.currentTarget; btn.disabled = true;
    await saveNavMenu();
    btn.disabled = false;
  });

  pane.querySelector('#wb-nav-reset').addEventListener('click', async () => {
    if (!confirm('Restore the default 5 header menu links?')) return;
    navMenu = DEFAULT_NAV_MENU.map((x) => ({ ...x }));
    renderNavPane();
    await saveNavMenu('✔ Default header menu restored.');
  });

  pane.querySelectorAll('[data-nfield]').forEach((inp) => {
    const [idx, key] = inp.dataset.nfield.split(':');
    inp.addEventListener('input', () => { navMenu[Number(idx)][key] = inp.value; });
  });

  pane.querySelectorAll('[data-npick]').forEach((sel) => {
    sel.addEventListener('change', () => {
      const idx = Number(sel.dataset.npick);
      if (!sel.value) return;
      navMenu[idx].href = sel.value;
      renderNavPane();
    });
  });

  pane.querySelectorAll('[data-nvis]').forEach((cb) => {
    cb.addEventListener('change', () => {
      navMenu[Number(cb.dataset.nvis)].visible = cb.checked;
      renderNavPane();
    });
  });

  pane.querySelectorAll('[data-ntab]').forEach((cb) => {
    cb.addEventListener('change', () => {
      navMenu[Number(cb.dataset.ntab)].new_tab = cb.checked;
    });
  });

  pane.querySelectorAll('[data-nmove]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const [idxS, dirS] = btn.dataset.nmove.split(':');
      const idx = Number(idxS), next = idx + Number(dirS);
      if (next < 0 || next >= navMenu.length) return;
      [navMenu[idx], navMenu[next]] = [navMenu[next], navMenu[idx]];
      renderNavPane();
      await saveNavMenu('✔ Header menu sequence updated.');
    });
  });

  pane.querySelectorAll('[data-ndel]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const idx = Number(btn.dataset.ndel);
      if (!confirm(`Delete "${navMenu[idx].label}" from header menu?`)) return;
      navMenu.splice(idx, 1);
      renderNavPane();
      await saveNavMenu('✔ Menu link removed.');
    });
  });
}

// ============================================================================
// TAB 4: PRODUCTS SEQUENCE (Reorder ↑ / ↓ / Top / Position # + Quick Delete)
// ============================================================================
function applyProductSequence(list) {
  if (!Array.isArray(productOrder) || !productOrder.length) return [...list];
  const rank = new Map(productOrder.map((id, i) => [id, i]));
  return [...list].sort((a, b) => {
    const ra = rank.has(a.id) ? rank.get(a.id) : 999999;
    const rb = rank.has(b.id) ? rank.get(b.id) : 999999;
    if (ra !== rb) return ra - rb;
    return 0;
  });
}

async function saveProductOrder(quietText) {
  const orderedIds = products.map((p) => p.id);
  productOrder = orderedIds;
  const { error } = await sb.from('site_settings').upsert({ key: 'website_product_order', value: orderedIds }, { onConflict: 'key' });
  if (error) { setMsg('Could not save product sequence: ' + error.message, false); return; }
  window.dispatchEvent(new CustomEvent('rfm-products-changed'));
  setMsg(quietText || '✔ Product sequence saved! Customers will now see products in this exact order.', true);
}

function renderProductsPane() {
  const pane = root.querySelector('#wb-pane-products');
  if (!pane) return;
  const cats = [...new Set(products.map((p) => p.categories?.name).filter(Boolean))].sort();
  const q = prodSearch.trim().toLowerCase();
  const isFiltered = Boolean(q || prodCatFilter);
  const shown = products
    .map((p, fullIdx) => ({ p, fullIdx }))
    .filter(({ p }) => {
      if (prodCatFilter && (p.categories?.name || '') !== prodCatFilter) return false;
      if (q && !(p.name + ' ' + (p.categories?.name || '')).toLowerCase().includes(q)) return false;
      return true;
    });

  pane.innerHTML = `
    <div class="pic-toolbar">
      <div>
        <strong>${T(`Products Sequence (${products.length} items)`, `सामान का क्रम (${products.length} सामान)`)}</strong>
        <p class="subtle wb-hint">${T('Use ↑ / ↓, Top, or type a # number to control the exact order products appear on the website.', '↑ / ↓ बटन, सबसे ऊपर (Top) या नंबर लिखकर तय करें कि वेबसाइट पर कौन-सा सामान पहले दिखे।')}</p>
      </div>
      <div class="pic-toolbar-btns">
        <a href="#sec-add" class="secondary-btn">➕ ${T('Add New Product', 'नया सामान जोड़ें')}</a>
        <button type="button" class="primary-btn" id="wb-prod-save">✔ ${T('Save Sequence', 'क्रम सेव करें')}</button>
      </div>
    </div>

    <div class="pic-prod-controls">
      <input type="search" id="wb-psearch" value="${esc(prodSearch)}" placeholder="Search products… / सामान खोजें…">
      <select id="wb-pcat">
        <option value="">All categories / सभी श्रेणी</option>
        ${cats.map((c) => `<option value="${esc(c)}" ${c === prodCatFilter ? 'selected' : ''}>${esc(c)}</option>`).join('')}
      </select>
    </div>

    <div class="wb-list">
      ${shown.length ? shown.map(({ p, fullIdx }) => {
        const imgs = [...(p.product_images || [])].sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0));
        const thEntry = productThumbnailsMap[p.id] || (p.slug && productThumbnailsMap[p.slug]) || null;
        const img = (thEntry?.url && thEntry.url.trim()) ? thEntry.url.trim() : imgs[0]?.url;
        return `
          <article class="wb-row-card wb-prod-row ${p.is_active ? '' : 'is-muted'}">
            <div class="wb-order-col wb-order-col--prod">
              <input type="number" class="wb-pos-input" min="1" max="${products.length}" value="${fullIdx + 1}" data-pjump="${fullIdx}" title="Type position # and press Enter">
              <button type="button" class="wb-arrow-btn" data-pmove="${fullIdx}:top" ${fullIdx === 0 ? 'disabled' : ''} title="Move to #1">⤒</button>
              <button type="button" class="wb-arrow-btn" data-pmove="${fullIdx}:-1" ${fullIdx === 0 ? 'disabled' : ''} title="Move up">↑</button>
              <button type="button" class="wb-arrow-btn" data-pmove="${fullIdx}:1" ${fullIdx === products.length - 1 ? 'disabled' : ''} title="Move down">↓</button>
            </div>
            <div class="wb-thumb-box wb-thumb-box--sm is-thumb-click" data-pthumb="${esc(p.id)}" title="Click to choose thumbnail">
              ${img ? `<img src="${esc(img)}" alt="${esc(p.name)}">` : `<div class="wb-thumb-ph">R</div>`}
              <span class="wb-thumb-badge">🖼️</span>
            </div>
            <div class="wb-row-fields">
              <strong class="wb-sec-name">${esc(p.name)}</strong>
              <p class="subtle wb-sec-desc">${esc(p.categories?.name || 'Uncategorised')} · ${p.is_active ? 'Visible' : 'Hidden'}${p.is_featured ? ' · ★ Featured' : ''}${p.is_bestseller ? ' · 🔥 Bestseller' : ''}</p>
            </div>
            <div class="wb-row-actions">
              <button type="button" class="secondary-btn pic-sm-btn" data-pthumb="${esc(p.id)}">🖼️ ${T('Thumbnail', 'थंबनेल')}</button>
              <button type="button" class="secondary-btn pic-sm-btn" data-pedit="${esc(p.id)}">✏️ ${T('Edit', 'बदलें')}</button>
              <button type="button" class="secondary-btn pic-sm-btn del-btn" data-pdel="${esc(p.id)}">🗑 ${T('Delete', 'हटाएँ')}</button>
            </div>
          </article>
        `;
      }).join('') : `<p class="subtle">${T('No products found.', 'कोई सामान नहीं मिला।')}</p>`}
    </div>
    ${isFiltered ? `<p class="subtle wb-hint" style="margin-top:10px">${T('Tip: You can still type a position number (#) or move items while searching.', 'सुझाव: खोजते समय भी आप नया नंबर (#) लिखकर क्रम बदल सकते हैं।')}</p>` : ''}
  `;

  const searchInp = pane.querySelector('#wb-psearch');
  searchInp.addEventListener('input', () => {
    const pos = searchInp.selectionStart;
    prodSearch = searchInp.value;
    renderProductsPane();
    const again = pane.querySelector('#wb-psearch');
    again?.focus();
    try { again?.setSelectionRange(pos, pos); } catch {}
  });
  pane.querySelector('#wb-pcat').addEventListener('change', (e) => { prodCatFilter = e.target.value; renderProductsPane(); });

  pane.querySelector('#wb-prod-save').addEventListener('click', async (e) => {
    const btn = e.currentTarget; btn.disabled = true;
    await saveProductOrder();
    btn.disabled = false;
  });

  pane.querySelectorAll('[data-pmove]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const [idxS, action] = btn.dataset.pmove.split(':');
      const idx = Number(idxS);
      if (action === 'top') {
        const [item] = products.splice(idx, 1);
        products.unshift(item);
      } else {
        const next = idx + Number(action);
        if (next < 0 || next >= products.length) return;
        [products[idx], products[next]] = [products[next], products[idx]];
      }
      renderProductsPane();
      await saveProductOrder('✔ Product sequence updated.');
    });
  });

  pane.querySelectorAll('[data-pjump]').forEach((inp) => {
    const commit = async () => {
      const fromIdx = Number(inp.dataset.pjump);
      const targetPos = Math.max(1, Math.min(products.length, parseInt(inp.value, 10) || (fromIdx + 1))) - 1;
      if (targetPos === fromIdx) { inp.value = String(fromIdx + 1); return; }
      const [item] = products.splice(fromIdx, 1);
      products.splice(targetPos, 0, item);
      renderProductsPane();
      await saveProductOrder(`✔ Moved "${item.name}" to position #${targetPos + 1}.`);
    };
    inp.addEventListener('change', commit);
  });

  pane.querySelectorAll('[data-pthumb]').forEach((btn) => {
    btn.addEventListener('click', () => {
      window.dispatchEvent(new CustomEvent('rfm-choose-product-thumbnail', { detail: { id: btn.dataset.pthumb } }));
    });
  });

  pane.querySelectorAll('[data-pedit]').forEach((btn) => {
    btn.addEventListener('click', () => {
      window.dispatchEvent(new CustomEvent('rfm-edit-product', { detail: { id: btn.dataset.pedit } }));
    });
  });

  pane.querySelectorAll('[data-pdel]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const p = products.find((x) => x.id === btn.dataset.pdel);
      if (!p) return;
      if (!confirm(`Delete “${p.name}”? This will permanently remove the product from the website.`)) return;
      const { error: imgErr } = await sb.from('product_images').delete().eq('product_id', p.id);
      if (imgErr) { setMsg('Could not delete product images: ' + imgErr.message, false); return; }
      const { error } = await sb.from('products').delete().eq('id', p.id);
      if (error) { setMsg('Could not delete product: ' + error.message, false); return; }
      products = products.filter((x) => x.id !== p.id);
      await saveProductOrder(`✔ Deleted "${p.name}".`);
      renderProductsPane();
    });
  });
}

// ============================================================================
// TAB 5: ANNOUNCEMENT BAR, COUNTDOWN PROMO CARD & WHY RUDRA TRUST CARDS
// ============================================================================
function normalizeAnnouncement(raw) {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_ANNOUNCEMENT };
  return {
    enabled: raw.enabled !== false,
    text_prefix: String(raw.text_prefix ?? DEFAULT_ANNOUNCEMENT.text_prefix).trim(),
    code: String(raw.code ?? DEFAULT_ANNOUNCEMENT.code).trim(),
    text_suffix: String(raw.text_suffix ?? DEFAULT_ANNOUNCEMENT.text_suffix).trim(),
    href: String(raw.href ?? DEFAULT_ANNOUNCEMENT.href).trim() || '/refer.html',
  };
}

function normalizePromoStrip(raw) {
  if (!raw || typeof raw !== 'object') {
    return {
      countdown: { ...DEFAULT_PROMO_STRIP.countdown },
      why_enabled: true,
      why_title: DEFAULT_PROMO_STRIP.why_title,
      why_items: DEFAULT_PROMO_STRIP.why_items.map((x) => ({ ...x })),
    };
  }
  const cd = raw.countdown && typeof raw.countdown === 'object' ? raw.countdown : {};
  const rawItems = Array.isArray(raw.why_items) && raw.why_items.length ? raw.why_items : DEFAULT_PROMO_STRIP.why_items;
  return {
    countdown: {
      enabled: cd.enabled !== false,
      badge: String(cd.badge ?? DEFAULT_PROMO_STRIP.countdown.badge).trim(),
      heading: String(cd.heading ?? DEFAULT_PROMO_STRIP.countdown.heading).trim(),
      end_at: String(cd.end_at || '').trim(),
      offer_label: String(cd.offer_label ?? DEFAULT_PROMO_STRIP.countdown.offer_label).trim(),
      offer_text: String(cd.offer_text ?? DEFAULT_PROMO_STRIP.countdown.offer_text).trim(),
      href: String(cd.href ?? DEFAULT_PROMO_STRIP.countdown.href).trim() || '#products',
    },
    why_enabled: raw.why_enabled !== false,
    why_title: String(raw.why_title ?? DEFAULT_PROMO_STRIP.why_title).trim() || 'क्यों रुद्र?',
    why_items: rawItems.filter((x) => x && typeof x === 'object').map((x) => ({
      icon: WHY_ICONS.some(([k]) => k === x.icon) ? x.icon : 'shield',
      title: String(x.title || '').trim(),
      subtitle: String(x.subtitle || '').trim(),
      visible: x.visible !== false,
    })),
  };
}

function toDatetimeLocalVal(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

async function saveCardsAndBars(quietText) {
  const [aRes, pRes] = await Promise.all([
    sb.from('site_settings').upsert({ key: 'website_announcement', value: announcement }, { onConflict: 'key' }),
    sb.from('site_settings').upsert({ key: 'website_promo_strip', value: promoStrip }, { onConflict: 'key' }),
  ]);
  if (aRes.error || pRes.error) {
    setMsg('Could not save cards/bars: ' + (aRes.error?.message || pRes.error?.message), false);
    return;
  }
  setMsg(quietText || '✔ Announcement bar, promo countdown card & Why Rudra trust cards saved live!', true);
}

function renderCardsPane() {
  const pane = root.querySelector('#wb-pane-cards');
  if (!pane) return;
  const cd = promoStrip.countdown;
  pane.innerHTML = `
    <div class="pic-toolbar">
      <div>
        <strong>${T('Announcement Bar, Promo Countdown & Trust Cards', 'घोषणा पट्टी, ऑफ़र काउंटडाउन व भरोसा कार्ड')}</strong>
        <p class="subtle wb-hint">${T('Customize the top offer bar, the sale countdown card, and the "Why Rudra?" trust icon cards below the hero banner.', 'वेबसाइट की सबसे ऊपर की पट्टी, ऑफ़र काउंटडाउन बॉक्स और "क्यों रुद्र?" भरोसा कार्ड बदलें, जोड़ें या छिपाएँ।')}</p>
      </div>
      <div class="pic-toolbar-btns">
        <button type="button" class="secondary-btn" id="wb-cards-reset">↩️ ${T('Restore Defaults', 'डिफ़ॉल्ट वापस लाएँ')}</button>
        <button type="button" class="primary-btn" id="wb-cards-save">✔ ${T('Save All Cards & Bars', 'सभी कार्ड सेव करें')}</button>
      </div>
    </div>

    <div class="wb-add-box">
      <div class="wb-custom-head">
        <h3>📢 ${T('Top Announcement Bar', 'सबसे ऊपर की घोषणा / ऑफ़र पट्टी')}</h3>
        <label class="wb-vis-toggle">
          <input type="checkbox" id="wb-ann-on" ${announcement.enabled ? 'checked' : ''}>
          <span>${announcement.enabled ? T('Visible', 'वेबसाइट पर चालू') : T('Hidden', 'छिपा हुआ')}</span>
        </label>
      </div>
      <div class="wb-grid-4">
        <label>${T('Text Before Code', 'कोड से पहले का टेक्स्ट')}
          <input type="text" id="wb-ann-prefix" value="${esc(announcement.text_prefix)}" maxlength="120">
        </label>
        <label>${T('Promo Code (Gold Highlight)', 'प्रोमो कोड (सुनहरा)')}
          <input type="text" id="wb-ann-code" value="${esc(announcement.code)}" maxlength="30" placeholder="RUDRA500">
        </label>
        <label>${T('Text After Code', 'कोड के बाद का टेक्स्ट')}
          <input type="text" id="wb-ann-suffix" value="${esc(announcement.text_suffix)}" maxlength="120">
        </label>
        <label>${T('Click Link URL', 'क्लिक लिंक')}
          <input type="text" id="wb-ann-href" value="${esc(announcement.href)}" maxlength="200" placeholder="/refer.html">
        </label>
      </div>
    </div>

    <div class="wb-add-box">
      <div class="wb-custom-head">
        <h3>⏳ ${T('Sale Countdown Promo Card (Left)', 'ऑफ़र काउंटडाउन कार्ड (बायाँ बॉक्स)')}</h3>
        <label class="wb-vis-toggle">
          <input type="checkbox" id="wb-cd-on" ${cd.enabled ? 'checked' : ''}>
          <span>${cd.enabled ? T('Visible', 'वेबसाइट पर चालू') : T('Hidden', 'छिपा हुआ')}</span>
        </label>
      </div>
      <div class="wb-grid-3">
        <label>${T('Badge Text', 'बैज टेक्स्ट')}
          <input type="text" id="wb-cd-badge" value="${esc(cd.badge)}" maxlength="40" placeholder="रुद्र ख़ास सेल">
        </label>
        <label>${T('Timer Heading', 'टाइमर शीर्षक')}
          <input type="text" id="wb-cd-heading" value="${esc(cd.heading)}" maxlength="50" placeholder="ऑफ़र समाप्त होने में:">
        </label>
        <label>${T('Offer End Date & Time', 'ऑफ़र समाप्ति तारीख़ व समय')}
          <input type="datetime-local" id="wb-cd-end" value="${esc(toDatetimeLocalVal(cd.end_at))}">
        </label>
      </div>
      <div class="wb-grid-3">
        <label>${T('Offer Small Label', 'ऑफ़र छोटा नाम')}
          <input type="text" id="wb-cd-olabel" value="${esc(cd.offer_label)}" maxlength="50" placeholder="UPI / रेफ़रल ऑफ़र">
        </label>
        <label>${T('Offer Highlight Text', 'ऑफ़र मुख्य टेक्स्ट')}
          <input type="text" id="wb-cd-otext" value="${esc(cd.offer_text)}" maxlength="60" placeholder="₹500 तक सीधी छूट ›">
        </label>
        <label>${T('Card Link URL', 'कार्ड क्लिक लिंक')}
          <input type="text" id="wb-cd-href" value="${esc(cd.href)}" maxlength="200" placeholder="#products">
        </label>
      </div>
    </div>

    <div class="wb-add-box">
      <div class="wb-custom-head">
        <h3>✨ ${T('"Why Rudra?" Trust Cards (Right)', '"क्यों रुद्र?" भरोसा कार्ड (दायाँ बॉक्स)')}</h3>
        <div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap">
          <label class="wb-vis-toggle">
            <input type="checkbox" id="wb-why-on" ${promoStrip.why_enabled ? 'checked' : ''}>
            <span>${promoStrip.why_enabled ? T('Visible', 'वेबसाइट पर चालू') : T('Hidden', 'छिपा हुआ')}</span>
          </label>
          <button type="button" class="secondary-btn pic-sm-btn" id="wb-why-add">➕ ${T('Add Trust Card', 'नया कार्ड जोड़ें')}</button>
        </div>
      </div>
      <label style="max-width:260px">${T('Box Title', 'बॉक्स का नाम')}
        <input type="text" id="wb-why-title" value="${esc(promoStrip.why_title)}" maxlength="40" placeholder="क्यों रुद्र?">
      </label>
      <div class="wb-list">
        ${promoStrip.why_items.map((item, i) => `
          <article class="wb-row-card ${item.visible === false ? 'is-muted' : ''}">
            <div class="wb-order-col">
              <span class="wb-pos-badge">#${i + 1}</span>
              <button type="button" class="wb-arrow-btn" data-wmove="${i}:-1" ${i === 0 ? 'disabled' : ''}>↑</button>
              <button type="button" class="wb-arrow-btn" data-wmove="${i}:1" ${i === promoStrip.why_items.length - 1 ? 'disabled' : ''}>↓</button>
            </div>
            <div class="wb-row-fields">
              <div class="wb-grid-3">
                <label>${T('Icon', 'आइकन')}
                  <select data-wfield="${i}:icon">
                    ${WHY_ICONS.map(([k, lbl]) => `<option value="${k}" ${item.icon === k ? 'selected' : ''}>${lbl}</option>`).join('')}
                  </select>
                </label>
                <label>${T('Title', 'मुख्य नाम')}
                  <input type="text" data-wfield="${i}:title" value="${esc(item.title)}" maxlength="40">
                </label>
                <label>${T('Subtitle (optional)', 'छोटी लाइन (वैकल्पिक)')}
                  <input type="text" data-wfield="${i}:subtitle" value="${esc(item.subtitle)}" maxlength="50">
                </label>
              </div>
              <label class="wb-vis-toggle" style="margin-left:0">
                <input type="checkbox" data-wvis="${i}" ${item.visible !== false ? 'checked' : ''}>
                <span>${item.visible !== false ? T('Visible', 'दिख रहा है') : T('Hidden', 'छिपा है')}</span>
              </label>
            </div>
            <div class="wb-row-actions">
              ${promoStrip.why_items.length > 1 ? `<button type="button" class="secondary-btn pic-sm-btn del-btn" data-wdel="${i}">🗑 ${T('Delete', 'हटाएँ')}</button>` : ''}
            </div>
          </article>
        `).join('')}
      </div>
    </div>
  `;

  pane.querySelector('#wb-ann-on').addEventListener('change', (e) => { announcement.enabled = e.target.checked; renderCardsPane(); });
  pane.querySelector('#wb-ann-prefix').addEventListener('input', (e) => { announcement.text_prefix = e.target.value; });
  pane.querySelector('#wb-ann-code').addEventListener('input', (e) => { announcement.code = e.target.value; });
  pane.querySelector('#wb-ann-suffix').addEventListener('input', (e) => { announcement.text_suffix = e.target.value; });
  pane.querySelector('#wb-ann-href').addEventListener('input', (e) => { announcement.href = e.target.value; });

  pane.querySelector('#wb-cd-on').addEventListener('change', (e) => { cd.enabled = e.target.checked; renderCardsPane(); });
  pane.querySelector('#wb-cd-badge').addEventListener('input', (e) => { cd.badge = e.target.value; });
  pane.querySelector('#wb-cd-heading').addEventListener('input', (e) => { cd.heading = e.target.value; });
  pane.querySelector('#wb-cd-end').addEventListener('change', (e) => { cd.end_at = e.target.value ? new Date(e.target.value).toISOString() : ''; });
  pane.querySelector('#wb-cd-olabel').addEventListener('input', (e) => { cd.offer_label = e.target.value; });
  pane.querySelector('#wb-cd-otext').addEventListener('input', (e) => { cd.offer_text = e.target.value; });
  pane.querySelector('#wb-cd-href').addEventListener('input', (e) => { cd.href = e.target.value; });

  pane.querySelector('#wb-why-on').addEventListener('change', (e) => { promoStrip.why_enabled = e.target.checked; renderCardsPane(); });
  pane.querySelector('#wb-why-title').addEventListener('input', (e) => { promoStrip.why_title = e.target.value; });
  pane.querySelector('#wb-why-add').addEventListener('click', () => {
    if (promoStrip.why_items.length >= 6) { setMsg('Maximum 6 trust cards fit cleanly in this box.', false); return; }
    promoStrip.why_items.push({ icon: 'check', title: 'नई ख़ासियत', subtitle: '', visible: true });
    renderCardsPane();
  });

  pane.querySelectorAll('[data-wfield]').forEach((inp) => {
    const [idx, key] = inp.dataset.wfield.split(':');
    const evName = inp.tagName === 'SELECT' ? 'change' : 'input';
    inp.addEventListener(evName, () => { promoStrip.why_items[Number(idx)][key] = inp.value; });
  });
  pane.querySelectorAll('[data-wvis]').forEach((cb) => {
    cb.addEventListener('change', () => { promoStrip.why_items[Number(cb.dataset.wvis)].visible = cb.checked; renderCardsPane(); });
  });
  pane.querySelectorAll('[data-wmove]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const [idxS, dirS] = btn.dataset.wmove.split(':');
      const idx = Number(idxS), next = idx + Number(dirS);
      if (next < 0 || next >= promoStrip.why_items.length) return;
      [promoStrip.why_items[idx], promoStrip.why_items[next]] = [promoStrip.why_items[next], promoStrip.why_items[idx]];
      renderCardsPane();
    });
  });
  pane.querySelectorAll('[data-wdel]').forEach((btn) => {
    btn.addEventListener('click', () => {
      promoStrip.why_items.splice(Number(btn.dataset.wdel), 1);
      renderCardsPane();
    });
  });

  pane.querySelector('#wb-cards-save').addEventListener('click', async (e) => {
    const b = e.currentTarget; b.disabled = true;
    await saveCardsAndBars();
    b.disabled = false;
  });
  pane.querySelector('#wb-cards-reset').addEventListener('click', async () => {
    if (!confirm('Restore default announcement bar, countdown card, and Why Rudra trust cards?')) return;
    announcement = { ...DEFAULT_ANNOUNCEMENT };
    promoStrip = normalizePromoStrip(DEFAULT_PROMO_STRIP);
    renderCardsPane();
    await saveCardsAndBars('✔ Default announcement bar and cards restored.');
  });
}

// ============================================================================
// DATA LOADING & LIFECYCLE
// ============================================================================
async function loadAll() {
  if (!root) return;
  const dash = document.getElementById('dashboard');
  if (dash?.hidden) return;
  setMsg('');
  const [settingsRes, prodRes, catRes] = await Promise.allSettled([
    sb.from('site_settings').select('key,value').in('key', ['website_rooms', 'website_sections', 'website_nav_menu', 'website_product_order', 'website_product_thumbnails', 'website_announcement', 'website_promo_strip']),
    sb.from('products').select('id,name,slug,is_active,is_featured,is_bestseller,categories(name),product_images(id,url,sort_order)').order('is_featured', { ascending: false }).order('created_at', { ascending: false }),
    sb.from('categories').select('id,name,slug,sort_order,is_active').order('sort_order'),
  ]);

  if (settingsRes.status === 'fulfilled' && !settingsRes.value.error) {
    const map = Object.fromEntries((settingsRes.value.data || []).map((x) => [x.key, parseSetting(x.value)]));
    rooms = normalizeRooms(map.website_rooms);
    sections = normalizeSections(map.website_sections);
    navMenu = normalizeNav(map.website_nav_menu);
    announcement = normalizeAnnouncement(map.website_announcement);
    promoStrip = normalizePromoStrip(map.website_promo_strip);
    productOrder = Array.isArray(map.website_product_order) ? map.website_product_order : [];
    productThumbnailsMap = (map.website_product_thumbnails && typeof map.website_product_thumbnails === 'object' && !Array.isArray(map.website_product_thumbnails)) ? map.website_product_thumbnails : {};
  }
  if (catRes.status === 'fulfilled' && !catRes.value.error) {
    categories = catRes.value.data || [];
  }
  if (prodRes.status === 'fulfilled' && !prodRes.value.error) {
    products = applyProductSequence(prodRes.value.data || []);
  }

  renderMenusPane();
  renderCardsPane();
  renderSectionsPane();
  renderNavPane();
  renderProductsPane();
}

window.addEventListener('rfm-thumbnails-changed', () => {
  if (document.body.dataset.page === 'layout') loadAll();
});

window.addEventListener('rfm-open-layout-tab', (e) => {
  const tab = e.detail?.tab || 'menus';
  switchTab(tab);
  if (location.hash !== '#sec-layout') location.hash = '#sec-layout';
  loadAll();
});

if (root) {
  buildShell();
  let lastPage = '';
  const checkOpen = () => {
    const p = document.body.dataset.page;
    const dash = document.getElementById('dashboard');
    if (dash?.hidden) return;
    if (p === 'layout' && lastPage !== 'layout') {
      lastPage = 'layout';
      loadAll();
    } else if (p !== 'layout') {
      lastPage = p;
    }
  };
  new MutationObserver(checkOpen).observe(document.body, { attributes: true, attributeFilter: ['data-page'] });
  const dash = document.getElementById('dashboard');
  if (dash) new MutationObserver(checkOpen).observe(dash, { attributes: true, attributeFilter: ['hidden'] });
  checkOpen();
}
