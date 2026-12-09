// "Website Pictures" page: edit all customer-facing pictures on the website —
// 1) Hero banner slides, 2) Room / Category menu cards, 3) Every product's photos (add, replace, set main, delete).
import { sb } from './sb.js?v=1';

const T = (en, hi) => `<span class="L-en">${en}</span><span class="L-hi">${hi}</span>`;
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const slugify = (v) => String(v || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'photo';

const DEFAULT_BANNERS = [
  { image: 'https://images.unsplash.com/photo-1600210492486-724fe5c67fb0?w=1400&auto=format&fit=crop&q=85', tag: 'सोफ़ा कलेक्शन', title: 'बैठक को दें नया रूप', link_text: 'सोफ़ा देखें →', room: 'Living', alt: 'सोफ़ा सेट के साथ सजी बैठक' },
  { image: 'https://images.unsplash.com/photo-1600607687939-ce8a6c25118c?w=1400&auto=format&fit=crop&q=85', tag: 'बेडरूम', title: 'पलंग व अलमारी आपके नाप में', link_text: 'पलंग देखें →', room: 'Bedroom', alt: 'लकड़ी के पलंग वाला बेडरूम' },
  { image: 'https://images.unsplash.com/photo-1617806118233-18e1de247200?w=1400&auto=format&fit=crop&q=85', tag: 'डाइनिंग सेट', title: 'पूरा परिवार एक साथ', link_text: 'डाइनिंग देखें →', room: 'Dining', alt: 'लकड़ी की डाइनिंग टेबल और कुर्सियाँ' },
];

const DEFAULT_ROOMS = [
  { key: 'Living', en: 'Living room', hi: 'बैठक / ड्राइंग रूम', hiItems: 'सोफ़ा, सेंटर टेबल, टीवी यूनिट', image: 'https://images.unsplash.com/photo-1555041469-a586c61ea9bc?w=900&auto=format&fit=crop&q=80' },
  { key: 'Bedroom', en: 'Bedroom', hi: 'बेडरूम', hiItems: 'पलंग, अलमारी, ड्रेसिंग टेबल', image: 'https://images.unsplash.com/photo-1505693416388-ac5ce068fe85?w=900&auto=format&fit=crop&q=80' },
  { key: 'Dining', en: 'Dining', hi: 'डाइनिंग', hiItems: '4, 6 और 8 कुर्सी वाले सेट', image: 'https://images.unsplash.com/photo-1617806118233-18e1de247200?w=900&auto=format&fit=crop&q=80' },
  { key: 'Office', en: 'Office', hi: 'ऑफिस', hiItems: 'मेज़, कुर्सी, रैक', image: 'https://images.unsplash.com/photo-1497366754035-f200968a6e72?w=900&auto=format&fit=crop&q=80' },
  { key: 'Kids', en: 'Kids room', hi: 'बच्चों का कमरा', hiItems: 'सिंगल बेड, पढ़ाई की टेबल, अलमारी', image: 'https://images.unsplash.com/photo-1505693416388-ac5ce068fe85?w=900&auto=format&fit=crop&q=80' },
  { key: 'Doors', en: 'Doors & woodwork', hi: 'दरवाज़े व लकड़ी का काम', hiItems: 'मेन गेट, कमरों के दरवाज़े, नक्काशी', image: 'https://images.unsplash.com/photo-1600607687920-4e2a09cf159d?w=900&auto=format&fit=crop&q=80' },
];

function getRoomOptions() {
  return [...rooms.map((r) => [r.key, `${r.en || r.key} / ${r.tab_hi || r.hi}`]), ['All', 'All furniture / सारा फ़र्नीचर']];
}

const root = document.getElementById('sec-pictures');
let activeTab = 'banners';
let banners = DEFAULT_BANNERS.map((x) => ({ ...x }));
let rooms = DEFAULT_ROOMS.map((x) => ({ ...x }));
let products = [];
let productThumbnailsMap = {};
let prodQuery = '';
let prodCat = '';
let prodPhotoFilter = 'all';

function parseSetting(val) {
  if (val == null) return null;
  if (typeof val === 'string') { try { return JSON.parse(val); } catch { return val; } }
  return val;
}

// Optimize phone photos (auto-resize >1600px or >1.8MB so uploads are fast & never fail 5 MB limit)
async function prepareImage(file) {
  if (!file || !file.type.startsWith('image/')) throw new Error('Please choose a JPG, PNG or WebP image.');
  const allowed = ['image/jpeg', 'image/png', 'image/webp'];
  if (allowed.includes(file.type) && file.size <= 1.8 * 1024 * 1024) {
    return { blob: file, type: file.type, ext: file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg' };
  }
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(new Error('Could not read image file. Please use JPG, PNG or WebP.'));
      i.src = url;
    });
    const maxDim = 1600;
    const scale = Math.min(1, maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
    const w = Math.max(1, Math.round((img.naturalWidth || 1) * scale));
    const h = Math.max(1, Math.round((img.naturalHeight || 1) * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    canvas.getContext('2d').drawImage(img, 0, 0, w, h);
    const outType = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
    const blob = await new Promise((resolve) => canvas.toBlob((b) => resolve(b), outType, 0.86));
    if (!blob) throw new Error('Could not process image.');
    if (blob.size > 5 * 1024 * 1024) throw new Error('Image is still larger than 5 MB. Please choose a smaller photo.');
    return { blob, type: outType, ext: outType === 'image/png' ? 'png' : 'jpg' };
  } finally {
    URL.revokeObjectURL(url);
  }
}

const VIDEO_EXT_RE = /\.(mp4|webm|mov|m4v|ogv)(\?|#|$)/i;
const GIF_EXT_RE = /\.gif(\?|#|$)/i;

function detectMediaType(url, explicitType) {
  if (explicitType === 'video' || explicitType === 'gif' || explicitType === 'image') return explicitType;
  const u = String(url || '').trim();
  if (VIDEO_EXT_RE.test(u)) return 'video';
  if (GIF_EXT_RE.test(u)) return 'gif';
  return 'image';
}

function getHeroFileMeta(file) {
  const mime = String(file?.type || '').toLowerCase();
  const ext = (String(file?.name || '').split('.').pop() || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  if (mime.startsWith('video/') || ['mp4', 'webm', 'mov', 'm4v', 'ogv'].includes(ext)) {
    const safeExt = ['mp4', 'webm', 'mov', 'm4v', 'ogv'].includes(ext) ? ext : (mime === 'video/webm' ? 'webm' : mime === 'video/quicktime' ? 'mov' : 'mp4');
    const safeMime = mime || (safeExt === 'webm' ? 'video/webm' : safeExt === 'mov' ? 'video/quicktime' : 'video/mp4');
    return { mediaType: 'video', ext: safeExt, mime: safeMime };
  }
  if (mime === 'image/gif' || ext === 'gif') {
    return { mediaType: 'gif', ext: 'gif', mime: 'image/gif' };
  }
  if (mime.startsWith('image/') || ['jpg', 'jpeg', 'png', 'webp', 'avif', 'bmp'].includes(ext)) {
    const safeExt = ['jpg', 'jpeg', 'png', 'webp', 'avif', 'bmp'].includes(ext) ? (ext === 'jpeg' ? 'jpg' : ext) : 'jpg';
    const safeMime = mime || (safeExt === 'png' ? 'image/png' : safeExt === 'webp' ? 'image/webp' : safeExt === 'avif' ? 'image/avif' : 'image/jpeg');
    return { mediaType: 'image', ext: safeExt, mime: safeMime };
  }
  return null;
}

async function uploadImage(file, folder, nameHint) {
  const { blob, type, ext } = await prepareImage(file);
  const path = `${folder}/${Date.now()}-${Math.random().toString(36).slice(2, 6)}-${slugify(nameHint || file.name.replace(/\.[^.]+$/, ''))}.${ext}`;
  const { error } = await sb.storage.from('product-images').upload(path, blob, { contentType: type, upsert: false });
  if (error) throw error;
  const { data } = sb.storage.from('product-images').getPublicUrl(path);
  return data.publicUrl;
}

async function uploadHeroMedia(file, nameHint) {
  const meta = getHeroFileMeta(file);
  if (!meta) throw new Error('Unsupported file. Please choose MP4, WebM, MOV, GIF, WebP, AVIF, JPG or PNG.');
  if (file.size > 40 * 1024 * 1024) throw new Error('File is larger than 40 MB. Please choose a smaller video or image.');

  let blob = file;
  let contentType = meta.mime;
  let ext = meta.ext;

  // Keep GIF, WebP (possibly animated), AVIF, and Video files 100% intact.
  // Only compress large static JPG/PNG photos.
  if (meta.mediaType === 'image' && ['image/jpeg', 'image/png'].includes(contentType) && file.size > 1.8 * 1024 * 1024) {
    const prepared = await prepareImage(file);
    blob = prepared.blob;
    contentType = prepared.type;
    ext = prepared.ext;
  }

  const safeStem = slugify(nameHint || file.name.replace(/\.[^.]+$/, ''));
  const storagePath = `website/banners/${Date.now()}-${Math.random().toString(36).slice(2, 6)}-${safeStem}.${ext}`;

  // 1) Try Supabase Storage first
  try {
    const { error } = await sb.storage.from('product-images').upload(storagePath, blob, { contentType, upsert: false });
    if (!error) {
      const { data } = sb.storage.from('product-images').getPublicUrl(storagePath);
      if (data?.publicUrl) return { url: data.publicUrl, media_type: meta.mediaType };
    }
  } catch {
    // Fall through to server media upload when bucket restricts video/GIF MIME types or size
  }

  // 2) Seamless fallback to Express server /api/hero-media (supports MP4, WebM, MOV, GIF, AVIF, etc. up to 40 MB)
  const { data: { session } } = await sb.auth.getSession();
  const token = session?.access_token;
  if (!token) throw new Error('Please sign in again to upload video or GIF files.');
  const res = await fetch('/api/hero-media', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': contentType,
      'X-File-Name': `${safeStem}.${ext}`,
    },
    body: blob,
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || !json?.ok || !json?.url) {
    throw new Error(json?.error || 'Could not upload hero media file.');
  }
  return { url: json.url, media_type: json.media_type || meta.mediaType };
}

function setMsg(text, ok = true) {
  const el = root?.querySelector('#pic-msg');
  if (!el) return;
  el.textContent = text;
  el.style.color = ok ? '#0F7B6C' : '#B42318';
}

function buildShell() {
  root.innerHTML = `
    <div class="panel-head pic-head">
      <div>
        <div class="kicker">${T('WEBSITE MEDIA STUDIO', 'वेबसाइट फ़ोटो स्टूडियो')}</div>
        <h2>🖼️ ${T('Website Pictures', 'वेबसाइट की फ़ोटो')}</h2>
        <p class="subtle pic-sub">${T('Change homepage banner slides, room menu cards, and all product photos shown to customers.', 'ग्राहकों की वेबसाइट का होम बैनर, कमरे के मेनू कार्ड और सभी सामान की फ़ोटो यहाँ से बदलें।')}</p>
      </div>
      <div class="pic-head-actions">
        <a href="#sec-layout" class="secondary-btn">📐 ${T('Menus & Sections Order', 'मेनू, सेक्शन व क्रम')}</a>
        <a href="../" target="_blank" rel="noopener" class="secondary-btn">↗ ${T('View website', 'वेबसाइट देखें')}</a>
        <button type="button" class="secondary-btn" id="pic-refresh">🔄 ${T('Refresh', 'ताज़ा करें')}</button>
      </div>
    </div>
    <div class="pic-tabs" role="tablist">
      <button type="button" role="tab" data-ptab="banners" class="is-on">🖼️ ${T('Hero Banner', 'होम बैनर')}</button>
      <button type="button" role="tab" data-ptab="rooms">🏠 ${T('Room & Menu Cards', 'कमरे व मेनू फ़ोटो')}</button>
      <button type="button" role="tab" data-ptab="products">🛋️ ${T('All Product Photos', 'सभी सामान की फ़ोटो')}</button>
    </div>
    <p id="pic-msg" class="message pic-msg" role="status"></p>
    <div id="pic-pane-banners" class="pic-pane"></div>
    <div id="pic-pane-rooms" class="pic-pane" hidden></div>
    <div id="pic-pane-products" class="pic-pane" hidden></div>
  `;
  root.querySelector('#pic-refresh').addEventListener('click', loadAll);
  root.querySelectorAll('[data-ptab]').forEach((b) => {
    b.addEventListener('click', () => switchTab(b.dataset.ptab));
  });
}

function switchTab(tab) {
  activeTab = tab;
  root.querySelectorAll('[data-ptab]').forEach((b) => {
    const on = b.dataset.ptab === tab;
    b.classList.toggle('is-on', on);
    b.setAttribute('aria-selected', String(on));
  });
  ['banners', 'rooms', 'products'].forEach((k) => {
    const pane = root.querySelector(`#pic-pane-${k}`);
    if (pane) pane.hidden = k !== tab;
  });
}

// ---------------- 1. Hero Banner Editor ----------------
async function saveBanners(quietText) {
  const clean = banners.map((b) => {
    const url = String(b.image || '').trim();
    const media_type = detectMediaType(url, b.media_type);
    return {
      image: url,
      media_type,
      tag: String(b.tag || '').trim(),
      title: String(b.title || '').trim(),
      link_text: String(b.link_text || '').trim(),
      room: b.room || 'All',
      alt: String(b.title || b.tag || 'Rudra Furniture Mart').trim(),
    };
  }).filter((b) => b.image);
  if (!clean.length) { setMsg('At least one banner slide with a photo, video, or GIF is required.', false); return; }
  const { error } = await sb.from('site_settings').upsert({ key: 'website_banners', value: clean }, { onConflict: 'key' });
  if (error) { setMsg('Could not save banners: ' + error.message, false); return; }
  banners = clean;
  setMsg(quietText || '✔ Banner saved! Customers will now see the updated hero media on the website.', true);
}

function renderBannerMediaPreview(b, i) {
  const mType = detectMediaType(b.image, b.media_type);
  if (mType === 'video') {
    return `<video src="${esc(b.image)}" autoplay muted loop playsinline preload="metadata"></video>`;
  }
  return `<img src="${esc(b.image)}" alt="${esc(b.title || 'Banner slide ' + (i + 1))}">`;
}

function mediaBadgeLabel(b) {
  const mType = detectMediaType(b.image, b.media_type);
  if (mType === 'video') return '🎬 VIDEO';
  if (mType === 'gif') return '✨ GIF';
  return '🖼️ PHOTO';
}

function renderBanners() {
  const pane = root.querySelector('#pic-pane-banners');
  if (!pane) return;
  pane.innerHTML = `
    <div class="pic-toolbar">
      <span class="subtle">${T(`${banners.length} hero slide(s) — supports Photos, Videos (MP4/WebM/MOV), GIF & WebP/AVIF (up to 40 MB)`, `होमपेज पर ${banners.length} हीरो स्लाइड — फ़ोटो, वीडियो (MP4/WebM/MOV), GIF व अन्य फ़ाइलें (40 MB तक) अपलोड करें`)}</span>
      <div class="pic-toolbar-btns">
        <button type="button" class="secondary-btn" id="bn-add">➕ ${T('Add Slide', 'नया स्लाइड जोड़ें')}</button>
        <button type="button" class="primary-btn" id="bn-save">✔ ${T('Save Banner', 'बैनर सेव करें')}</button>
      </div>
    </div>
    <div class="pic-banner-list">
      ${banners.map((b, i) => `
        <article class="pic-banner-card" data-bidx="${i}">
          <div class="pic-banner-preview">
            ${renderBannerMediaPreview(b, i)}
            <div class="pic-preview-scrim"></div>
            <div class="pic-preview-copy">
              ${b.tag ? `<span class="pic-preview-tag">${esc(b.tag)}</span>` : ''}
              <strong>${esc(b.title || '')}</strong>
              ${b.link_text ? `<span class="pic-preview-link">${esc(b.link_text)}</span>` : ''}
            </div>
            <span class="pic-slot-num">${String(i + 1).padStart(2, '0')}</span>
            <span class="pic-media-badge">${mediaBadgeLabel(b)}</span>
          </div>
          <div class="pic-banner-fields">
            <div class="pic-photo-actions">
              <label class="primary-btn pic-upload-btn">
                🎬 ${T('Upload Photo / Video / GIF', 'फ़ोटो / वीडियो / GIF अपलोड करें')}
                <input type="file" accept="image/*,video/mp4,video/webm,video/quicktime,video/ogg,.gif,.webp,.avif,.mp4,.webm,.mov,.m4v,.ogv" data-bupload="${i}" hidden>
              </label>
              <button type="button" class="secondary-btn pic-sm-btn" data-bmove="${i}:-1" ${i === 0 ? 'disabled' : ''} title="Move up">↑</button>
              <button type="button" class="secondary-btn pic-sm-btn" data-bmove="${i}:1" ${i === banners.length - 1 ? 'disabled' : ''} title="Move down">↓</button>
              ${DEFAULT_BANNERS[i] ? `<button type="button" class="secondary-btn pic-sm-btn" data-breset="${i}" title="Restore default photo">↩️ ${T('Default', 'डिफ़ॉल्ट')}</button>` : ''}
              ${banners.length > 1 ? `<button type="button" class="secondary-btn pic-sm-btn del-btn" data-bdel="${i}">🗑 ${T('Remove', 'हटाएँ')}</button>` : ''}
            </div>
            <label class="pic-media-url-label">${T('Or paste direct Video / GIF / Image URL', 'या सीधे वीडियो / GIF / फ़ोटो लिंक डालें')}
              <input type="url" data-burl="${i}" value="${esc(b.image || '')}" placeholder="https://... (.mp4, .webm, .gif, .webp, .jpg)">
            </label>
            <div class="two-col">
              <label>${T('Tag / Kicker', 'टैग')}<input type="text" data-bfield="${i}:tag" value="${esc(b.tag || '')}" maxlength="60" placeholder="सोफ़ा कलेक्शन"></label>
              <label>${T('Headline', 'शीर्षक')}<input type="text" data-bfield="${i}:title" value="${esc(b.title || '')}" maxlength="90" placeholder="बैठक को दें नया रूप"></label>
            </div>
            <div class="two-col">
              <label>${T('Button Text', 'बटन टेक्स्ट')}<input type="text" data-bfield="${i}:link_text" value="${esc(b.link_text || '')}" maxlength="50" placeholder="सोफ़ा देखें →"></label>
              <label>${T('Opens Category', 'कौन-सी श्रेणी खुले')}<select data-bfield="${i}:room">${getRoomOptions().map(([k, lbl]) => `<option value="${esc(k)}" ${b.room === k ? 'selected' : ''}>${esc(lbl)}</option>`).join('')}</select></label>
            </div>
          </div>
        </article>
      `).join('')}
    </div>
  `;

  pane.querySelector('#bn-add').addEventListener('click', () => {
    banners.push({ image: DEFAULT_BANNERS[0].image, media_type: 'image', tag: 'नया कलेक्शन', title: 'अपनी पसंद का फ़र्नीचर', link_text: 'फ़र्नीचर देखें →', room: 'All' });
    renderBanners();
    setMsg('New slide added — upload a photo, video, or GIF and click Save Banner.', true);
  });
  pane.querySelector('#bn-save').addEventListener('click', async (e) => {
    const btn = e.currentTarget; btn.disabled = true;
    await saveBanners();
    btn.disabled = false;
  });

  pane.querySelectorAll('[data-bfield]').forEach((el) => {
    const [idx, key] = el.dataset.bfield.split(':');
    const handler = () => {
      banners[Number(idx)][key] = el.value;
      const card = pane.querySelector(`[data-bidx="${idx}"]`);
      if (card && (key === 'tag' || key === 'title' || key === 'link_text')) {
        const copy = card.querySelector('.pic-preview-copy');
        const b = banners[Number(idx)];
        copy.innerHTML = `${b.tag ? `<span class="pic-preview-tag">${esc(b.tag)}</span>` : ''}<strong>${esc(b.title || '')}</strong>${b.link_text ? `<span class="pic-preview-link">${esc(b.link_text)}</span>` : ''}`;
      }
    };
    el.addEventListener('input', handler);
    el.addEventListener('change', handler);
  });

  pane.querySelectorAll('[data-burl]').forEach((el) => {
    el.addEventListener('change', () => {
      const idx = Number(el.dataset.burl);
      const val = el.value.trim();
      if (!val) return;
      banners[idx].image = val;
      banners[idx].media_type = detectMediaType(val);
      renderBanners();
      setMsg('Media link updated — click Save Banner to publish.', true);
    });
  });

  pane.querySelectorAll('[data-bupload]').forEach((inp) => {
    inp.addEventListener('change', async () => {
      const file = inp.files?.[0]; if (!file) return;
      const idx = Number(inp.dataset.bupload);
      const label = inp.closest('label');
      label.classList.add('is-busy');
      setMsg(`Uploading ${file.name}…`, true);
      try {
        const uploaded = await uploadHeroMedia(file, `banner-${idx + 1}`);
        banners[idx].image = uploaded.url;
        banners[idx].media_type = uploaded.media_type;
        renderBanners();
        await saveBanners('✔ Hero media uploaded and published to the website.');
      } catch (err) {
        setMsg('Upload failed: ' + (err.message || err), false);
      } finally {
        inp.value = '';
        label.classList.remove('is-busy');
      }
    });
  });

  pane.querySelectorAll('[data-bmove]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const [idxS, dirS] = btn.dataset.bmove.split(':');
      const idx = Number(idxS), next = idx + Number(dirS);
      if (next < 0 || next >= banners.length) return;
      [banners[idx], banners[next]] = [banners[next], banners[idx]];
      renderBanners();
    });
  });

  pane.querySelectorAll('[data-breset]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const idx = Number(btn.dataset.breset);
      if (!DEFAULT_BANNERS[idx]) return;
      banners[idx].image = DEFAULT_BANNERS[idx].image;
      banners[idx].media_type = 'image';
      renderBanners();
      await saveBanners('✔ Default banner photo restored.');
    });
  });

  pane.querySelectorAll('[data-bdel]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const idx = Number(btn.dataset.bdel);
      if (banners.length <= 1) return;
      if (!confirm('Remove this banner slide?')) return;
      banners.splice(idx, 1);
      renderBanners();
      await saveBanners('✔ Slide removed and banner updated.');
    });
  });
}

// ---------------- 2. Room / Category Menu Cards ----------------
async function saveRooms(quietText) {
  const payload = rooms.map((r) => ({
    key: r.key,
    en: String(r.en || r.key).trim(),
    hi: String(r.hi || '').trim(),
    tab_hi: String(r.tab_hi || r.hi || '').trim(),
    hiItems: String(r.hiItems || '').trim(),
    image: String(r.image || '').trim(),
    category_id: r.category_id || null,
    visible: r.visible !== false,
  }));
  const { error } = await sb.from('site_settings').upsert({ key: 'website_rooms', value: payload }, { onConflict: 'key' });
  if (error) { setMsg('Could not save room menu photos: ' + error.message, false); return; }
  setMsg(quietText || '✔ Room & menu pictures saved to the website!', true);
}

function renderRoomsEditor() {
  const pane = root.querySelector('#pic-pane-rooms');
  if (!pane) return;
  pane.innerHTML = `
    <div class="pic-toolbar">
      <span class="subtle">${T(`These ${rooms.length} cards appear under "Shop by Room" & filter tabs. Add/delete or reorder menus here or in Menus & Order.`, `ये ${rooms.length} कार्ड वेबसाइट पर "कमरे के अनुसार चुनें" और फ़िल्टर मेनू में दिखते हैं।`)}</span>
      <div class="pic-toolbar-btns">
        <a href="#sec-layout" class="secondary-btn">➕ ${T('Add / Manage Menus', 'नया मेनू जोड़ें / हटाएँ')}</a>
        <button type="button" class="primary-btn" id="rm-save">✔ ${T('Save Menu Text & Photos', 'मेनू बदलाव सेव करें')}</button>
      </div>
    </div>
    <div class="pic-room-grid">
      ${rooms.map((r, i) => `
        <article class="pic-room-card" data-ridx="${i}">
          <div class="pic-room-preview">
            <img src="${esc(r.image)}" alt="${esc(r.hi)}">
            <div class="pic-preview-scrim"></div>
            <span class="pic-slot-num">#${i + 1}</span>
            <div class="pic-preview-copy">
              <span class="pic-preview-tag">${esc(r.en)}</span>
              <strong>${esc(r.hi)}</strong>
              <span class="pic-preview-link">${esc(r.hiItems)}</span>
            </div>
          </div>
          <div class="pic-room-body">
            <div class="pic-photo-actions">
              <label class="primary-btn pic-upload-btn">
                📷 ${T('Change Photo', 'फ़ोटो बदलें')}
                <input type="file" accept="image/*" data-rupload="${i}" hidden>
              </label>
              <button type="button" class="secondary-btn pic-sm-btn" data-rmove="${i}:-1" ${i === 0 ? 'disabled' : ''} title="Move earlier">←</button>
              <button type="button" class="secondary-btn pic-sm-btn" data-rmove="${i}:1" ${i === rooms.length - 1 ? 'disabled' : ''} title="Move later">→</button>
              ${DEFAULT_ROOMS.some((d) => d.key === r.key) ? `<button type="button" class="secondary-btn pic-sm-btn" data-rreset="${i}">↩️</button>` : ''}
            </div>
            <label>${T('Menu Title (Hindi)', 'मेनू नाम')}<input type="text" data-rfield="${i}:hi" value="${esc(r.hi)}" maxlength="60"></label>
            <label>${T('Subtitle / Items', 'सामान की सूची')}<input type="text" data-rfield="${i}:hiItems" value="${esc(r.hiItems)}" maxlength="90"></label>
          </div>
        </article>
      `).join('')}
    </div>
  `;

  pane.querySelector('#rm-save').addEventListener('click', async (e) => {
    const btn = e.currentTarget; btn.disabled = true;
    await saveRooms();
    btn.disabled = false;
  });

  pane.querySelectorAll('[data-rmove]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const [idxS, dirS] = btn.dataset.rmove.split(':');
      const idx = Number(idxS), next = idx + Number(dirS);
      if (next < 0 || next >= rooms.length) return;
      [rooms[idx], rooms[next]] = [rooms[next], rooms[idx]];
      renderRoomsEditor();
      await saveRooms('✔ Room menu sequence updated.');
    });
  });

  pane.querySelectorAll('[data-rfield]').forEach((inp) => {
    const [idx, key] = inp.dataset.rfield.split(':');
    inp.addEventListener('input', () => {
      rooms[Number(idx)][key] = inp.value;
      const card = pane.querySelector(`[data-ridx="${idx}"]`);
      if (card) {
        const r = rooms[Number(idx)];
        card.querySelector('.pic-preview-copy').innerHTML = `<span class="pic-preview-tag">${esc(r.en)}</span><strong>${esc(r.hi)}</strong><span class="pic-preview-link">${esc(r.hiItems)}</span>`;
      }
    });
  });

  pane.querySelectorAll('[data-rupload]').forEach((inp) => {
    inp.addEventListener('change', async () => {
      const file = inp.files?.[0]; if (!file) return;
      const idx = Number(inp.dataset.rupload);
      const r = rooms[idx];
      const label = inp.closest('label');
      label.classList.add('is-busy');
      setMsg(`Uploading ${r.en} photo…`, true);
      try {
        const url = await uploadImage(file, 'website/rooms', `room-${r.key}`);
        rooms[idx].image = url;
        renderRoomsEditor();
        await saveRooms(`✔ ${r.en} menu photo updated on the website.`);
      } catch (err) {
        setMsg('Upload failed: ' + (err.message || err), false);
      } finally {
        inp.value = '';
        label.classList.remove('is-busy');
      }
    });
  });

  pane.querySelectorAll('[data-rreset]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const idx = Number(btn.dataset.rreset);
      const def = DEFAULT_ROOMS.find((d) => d.key === rooms[idx]?.key);
      if (!def) return;
      rooms[idx].image = def.image;
      renderRoomsEditor();
      await saveRooms(`✔ Restored default photo for ${def.en}.`);
    });
  });
}

// ---------------- 3. All Product Photos Manager ----------------
function notifyProductsChanged() {
  window.dispatchEvent(new CustomEvent('rfm-products-changed'));
}

async function setMainProductPhoto(product, imageId) {
  const sorted = [...(product.product_images || [])].sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0));
  const picked = sorted.find((x) => x.id === imageId);
  if (!picked) return;
  const ordered = [picked, ...sorted.filter((x) => x.id !== imageId)];
  setMsg(`Updating thumbnail for ${product.name}…`, true);
  for (let i = 0; i < ordered.length; i++) {
    const { error } = await sb.from('product_images').update({ sort_order: i }).eq('id', ordered[i].id);
    if (error) { setMsg('Could not reorder photo: ' + error.message, false); return; }
  }
  const prevFit = productThumbnailsMap[product.id]?.fit || 'contain';
  productThumbnailsMap[product.id] = { url: picked.url, mode: 'gallery', image_id: picked.id, fit: prevFit, slug: product.slug || '' };
  await sb.from('site_settings').upsert({ key: 'website_product_thumbnails', value: productThumbnailsMap }, { onConflict: 'key' });
  setMsg(`✔ Thumbnail updated for ${product.name}.`, true);
  await loadProducts();
  notifyProductsChanged();
}

async function uploadProductThumbnail(product, file) {
  if (!file) return;
  setMsg(`Uploading thumbnail for ${product.name}…`, true);
  try {
    const sorted = [...(product.product_images || [])].sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0));
    const url = await uploadImage(file, product.id, `${product.name}-thumb`);
    for (let i = 0; i < sorted.length; i++) {
      const { error } = await sb.from('product_images').update({ sort_order: i + 1 }).eq('id', sorted[i].id);
      if (error) throw error;
    }
    const { data: ins, error: insErr } = await sb.from('product_images').insert({ product_id: product.id, url, alt: product.name, sort_order: 0 }).select('id').single();
    if (insErr) throw insErr;
    const prevFit = productThumbnailsMap[product.id]?.fit || 'contain';
    productThumbnailsMap[product.id] = { url, mode: 'gallery', image_id: ins?.id || null, fit: prevFit, slug: product.slug || '' };
    await sb.from('site_settings').upsert({ key: 'website_product_thumbnails', value: productThumbnailsMap }, { onConflict: 'key' });
    setMsg(`✔ New thumbnail set for ${product.name}.`, true);
    await loadProducts();
    notifyProductsChanged();
  } catch (err) {
    setMsg('Could not upload thumbnail: ' + (err.message || err), false);
  }
}

async function replaceProductPhoto(product, imageRow, file) {
  setMsg(`Replacing photo for ${product.name}…`, true);
  try {
    const url = await uploadImage(file, product.id, product.name);
    const { error } = await sb.from('product_images').update({ url, alt: product.name }).eq('id', imageRow.id);
    if (error) throw error;
    setMsg(`✔ Photo replaced for ${product.name}.`, true);
    await loadProducts();
    notifyProductsChanged();
  } catch (err) {
    setMsg('Could not replace photo: ' + (err.message || err), false);
  }
}

async function addProductPhotos(product, files) {
  if (!files.length) return;
  if (files.length > 10) { setMsg('Please select at most 10 photos at a time.', false); return; }
  setMsg(`Uploading ${files.length} photo(s) for ${product.name}…`, true);
  try {
    let nextOrder = Math.max(-1, ...(product.product_images || []).map((x) => Number(x.sort_order) || 0)) + 1;
    for (let i = 0; i < files.length; i++) {
      const url = await uploadImage(files[i], product.id, `${product.name}-${nextOrder + i}`);
      const { error } = await sb.from('product_images').insert({ product_id: product.id, url, alt: product.name, sort_order: nextOrder + i });
      if (error) throw error;
    }
    setMsg(`✔ Added ${files.length} photo(s) to ${product.name}.`, true);
    await loadProducts();
    notifyProductsChanged();
  } catch (err) {
    setMsg('Could not add photos: ' + (err.message || err), false);
  }
}

async function deleteProductPhoto(product, imageId) {
  if (!confirm(`Delete this photo from “${product.name}”?`)) return;
  const { error } = await sb.from('product_images').delete().eq('id', imageId);
  if (error) { setMsg('Could not delete photo: ' + error.message, false); return; }
  setMsg(`✔ Photo removed from ${product.name}.`, true);
  await loadProducts();
  notifyProductsChanged();
}

function renderProductsGallery() {
  const pane = root.querySelector('#pic-pane-products');
  if (!pane) return;
  const cats = [...new Set(products.map((p) => p.categories?.name).filter(Boolean))].sort();
  const q = prodQuery.trim().toLowerCase();
  const filtered = products.filter((p) => {
    const imgs = p.product_images || [];
    if (prodPhotoFilter === 'missing' && imgs.length > 0) return false;
    if (prodPhotoFilter === 'has' && imgs.length === 0) return false;
    if (prodCat && (p.categories?.name || '') !== prodCat) return false;
    if (q && !(p.name + ' ' + (p.categories?.name || '')).toLowerCase().includes(q)) return false;
    return true;
  });

  const missingCount = products.filter((p) => !(p.product_images || []).length).length;

  pane.innerHTML = `
    <div class="pic-prod-controls">
      <input type="search" id="pic-psearch" value="${esc(prodQuery)}" placeholder="Search products… / सामान खोजें…">
      <select id="pic-pcat">
        <option value="">All categories / सभी श्रेणी</option>
        ${cats.map((c) => `<option value="${esc(c)}" ${c === prodCat ? 'selected' : ''}>${esc(c)}</option>`).join('')}
      </select>
      <div class="pic-filter-seg" role="group">
        <button type="button" data-pfilt="all" class="${prodPhotoFilter === 'all' ? 'is-on' : ''}">${T('All', 'सभी')} (${products.length})</button>
        <button type="button" data-pfilt="missing" class="${prodPhotoFilter === 'missing' ? 'is-on' : ''}">${T('No Photo', 'बिना फ़ोटो')} (${missingCount})</button>
        <button type="button" data-pfilt="has" class="${prodPhotoFilter === 'has' ? 'is-on' : ''}">${T('Has Photos', 'फ़ोटो वाले')}</button>
      </div>
    </div>
    <div class="pic-prod-list">
      ${filtered.length ? filtered.map((p) => {
        const imgs = [...(p.product_images || [])].sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0));
        const thEntry = productThumbnailsMap[p.id] || (p.slug && productThumbnailsMap[p.slug]) || null;
        const customThumbUrl = thEntry?.mode === 'custom' && thEntry?.url ? thEntry.url : '';
        return `
          <article class="pic-prod-card" data-pid="${esc(p.id)}">
            <div class="pic-prod-head">
              <div>
                <h3>${esc(p.name)}</h3>
                <p class="pic-prod-meta">${esc(p.categories?.name || 'Uncategorised')} · ${p.is_active ? 'Visible' : 'Hidden'} · ${imgs.length} photo${imgs.length === 1 ? '' : 's'}${customThumbUrl ? ' · ★ Custom Thumbnail' : ''}</p>
              </div>
              <div class="pic-toolbar-btns">
                <button type="button" class="secondary-btn pic-sm-upload" data-pthumb-modal="${esc(p.id)}">🖼️ ${T('Choose Thumbnail', 'थंबनेल चुनें')}</button>
                <label class="secondary-btn pic-upload-btn pic-sm-upload">
                  ★ ${T('Upload Thumbnail', 'थंबनेल अपलोड')}
                  <input type="file" accept="image/*" data-pthumb-up="${esc(p.id)}" hidden>
                </label>
                <label class="primary-btn pic-upload-btn pic-sm-upload">
                  ➕ ${T('Add Photos', 'फ़ोटो जोड़ें')}
                  <input type="file" accept="image/*" multiple data-padd="${esc(p.id)}" hidden>
                </label>
              </div>
            </div>
            ${imgs.length ? `
              <div class="pic-thumb-grid">
                ${imgs.map((img, idx) => {
                  const isThumb = !customThumbUrl && ((thEntry?.image_id && thEntry.image_id === img.id) || (!thEntry?.image_id && idx === 0));
                  return `
                  <div class="pic-thumb-card${isThumb ? ' is-active-thumb' : ''}">
                    <div class="pic-thumb-frame">
                      <img src="${esc(img.url)}" alt="${esc(p.name)} photo ${idx + 1}" loading="lazy">
                      ${isThumb ? `<span class="pic-main-tag">★ ${T('Thumbnail', 'थंबनेल')}</span>` : ''}
                    </div>
                    <div class="pic-thumb-acts">
                      ${!isThumb ? `<button type="button" data-pmain="${esc(p.id)}:${esc(img.id)}" title="Set as product thumbnail">★ ${T('Thumbnail', 'थंबनेल')}</button>` : ''}
                      <label class="pic-thumb-rep" title="Replace this photo">📷 ${T('Replace', 'बदलें')}<input type="file" accept="image/*" data-prep="${esc(p.id)}:${esc(img.id)}" hidden></label>
                      <button type="button" class="del-btn" data-pdel="${esc(p.id)}:${esc(img.id)}" title="Delete photo">🗑</button>
                    </div>
                  </div>
                `;
                }).join('')}
              </div>
            ` : `
              <div class="pic-empty-slot">
                <span>${T('No custom photo uploaded yet — website shows a placeholder.', 'अभी कोई फ़ोटो अपलोड नहीं है।')}</span>
                <label class="secondary-btn pic-upload-btn">
                  📷 ${T('Upload First Photo', 'पहली फ़ोटो डालें')}
                  <input type="file" accept="image/*" multiple data-padd="${esc(p.id)}" hidden>
                </label>
              </div>
            `}
          </article>
        `;
      }).join('') : `<p class="subtle">${T('No products match your filter.', 'कोई सामान नहीं मिला।')}</p>`}
    </div>
  `;

  const searchInp = pane.querySelector('#pic-psearch');
  searchInp.addEventListener('input', () => {
    const pos = searchInp.selectionStart;
    prodQuery = searchInp.value;
    renderProductsGallery();
    const again = pane.querySelector('#pic-psearch');
    again?.focus();
    try { again?.setSelectionRange(pos, pos); } catch {}
  });
  pane.querySelector('#pic-pcat').addEventListener('change', (e) => { prodCat = e.target.value; renderProductsGallery(); });
  pane.querySelectorAll('[data-pfilt]').forEach((b) => b.addEventListener('click', () => { prodPhotoFilter = b.dataset.pfilt; renderProductsGallery(); }));

  const findProd = (id) => products.find((x) => x.id === id);

  pane.querySelectorAll('[data-pthumb-modal]').forEach((btn) => {
    btn.addEventListener('click', () => {
      window.dispatchEvent(new CustomEvent('rfm-choose-product-thumbnail', { detail: { id: btn.dataset.pthumbModal } }));
    });
  });
  pane.querySelectorAll('[data-pthumb-up]').forEach((inp) => {
    inp.addEventListener('change', async () => {
      const p = findProd(inp.dataset.pthumbUp);
      const file = inp.files?.[0];
      inp.value = '';
      if (p && file) await uploadProductThumbnail(p, file);
    });
  });
  pane.querySelectorAll('[data-padd]').forEach((inp) => {
    inp.addEventListener('change', async () => {
      const p = findProd(inp.dataset.padd);
      const files = Array.from(inp.files || []);
      inp.value = '';
      if (p && files.length) await addProductPhotos(p, files);
    });
  });
  pane.querySelectorAll('[data-prep]').forEach((inp) => {
    inp.addEventListener('change', async () => {
      const [pid, imgId] = inp.dataset.prep.split(':');
      const p = findProd(pid);
      const row = p?.product_images?.find((x) => x.id === imgId);
      const file = inp.files?.[0];
      inp.value = '';
      if (p && row && file) await replaceProductPhoto(p, row, file);
    });
  });
  pane.querySelectorAll('[data-pmain]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const [pid, imgId] = btn.dataset.pmain.split(':');
      const p = findProd(pid);
      if (p) await setMainProductPhoto(p, imgId);
    });
  });
  pane.querySelectorAll('[data-pdel]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const [pid, imgId] = btn.dataset.pdel.split(':');
      const p = findProd(pid);
      if (p) await deleteProductPhoto(p, imgId);
    });
  });
}

// ---------------- Data loaders ----------------
async function loadMediaSettings() {
  const { data, error } = await sb.from('site_settings').select('key,value').in('key', ['website_banners', 'website_rooms']);
  if (error) { setMsg('Could not load website media settings: ' + error.message, false); return; }
  const map = Object.fromEntries((data || []).map((x) => [x.key, parseSetting(x.value)]));
  if (Array.isArray(map.website_banners) && map.website_banners.length) {
    banners = map.website_banners.map((b, i) => {
      const img = b.image || DEFAULT_BANNERS[i % DEFAULT_BANNERS.length].image;
      return {
        image: img,
        media_type: detectMediaType(img, b.media_type),
        tag: b.tag ?? '',
        title: b.title ?? '',
        link_text: b.link_text ?? '',
        room: b.room || 'All',
      };
    });
  } else {
    banners = DEFAULT_BANNERS.map((x) => ({ ...x, media_type: 'image' }));
  }
  if (Array.isArray(map.website_rooms) && map.website_rooms.length) {
    rooms = map.website_rooms.map((ov) => {
      const def = DEFAULT_ROOMS.find((d) => d.key === ov.key);
      return {
        key: ov.key,
        en: ov.en || def?.en || ov.key,
        hi: (typeof ov.hi === 'string' && ov.hi.trim()) ? ov.hi.trim() : (def?.hi || ov.key),
        tab_hi: (typeof ov.tab_hi === 'string' && ov.tab_hi.trim()) ? ov.tab_hi.trim() : (ov.hi || def?.hi || ov.key),
        hiItems: (typeof ov.hiItems === 'string') ? ov.hiItems : (def?.hiItems || ''),
        image: (typeof ov.image === 'string' && ov.image.trim()) ? ov.image.trim() : (def?.image || DEFAULT_ROOMS[0].image),
        category_id: ov.category_id || null,
        visible: ov.visible !== false,
      };
    });
  } else {
    const ovRooms = (map.website_rooms && typeof map.website_rooms === 'object' && !Array.isArray(map.website_rooms)) ? map.website_rooms : {};
    rooms = DEFAULT_ROOMS.map((r) => {
      const ov = ovRooms[r.key] || {};
      return {
        ...r,
        image: (typeof ov.image === 'string' && ov.image.trim()) ? ov.image.trim() : r.image,
        hi: (typeof ov.hi === 'string' && ov.hi.trim()) ? ov.hi.trim() : r.hi,
        tab_hi: (typeof ov.tab_hi === 'string' && ov.tab_hi.trim()) ? ov.tab_hi.trim() : r.hi,
        hiItems: (typeof ov.hiItems === 'string' && ov.hiItems.trim()) ? ov.hiItems.trim() : r.hiItems,
        visible: ov.visible !== false,
      };
    });
  }
  renderBanners();
  renderRoomsEditor();
}

async function loadProducts() {
  const [prodRes, thRes] = await Promise.all([
    sb.from('products').select('id,name,slug,is_active,categories(name),product_images(id,url,alt,sort_order)').order('created_at', { ascending: false }),
    sb.from('site_settings').select('value').eq('key', 'website_product_thumbnails').maybeSingle(),
  ]);
  if (prodRes.error) { setMsg('Could not load products: ' + prodRes.error.message, false); return; }
  products = prodRes.data || [];
  const rawTh = parseSetting(thRes.data?.value);
  productThumbnailsMap = (rawTh && typeof rawTh === 'object' && !Array.isArray(rawTh)) ? rawTh : {};
  renderProductsGallery();
}

async function loadAll() {
  if (!root) return;
  const dash = document.getElementById('dashboard');
  if (dash?.hidden) return;
  setMsg('');
  await Promise.allSettled([loadMediaSettings(), loadProducts()]);
}

window.addEventListener('rfm-thumbnails-changed', () => {
  if (document.body.dataset.page === 'pictures') loadProducts();
});

// Allow jumping directly from "All products" row to a specific product's photos
window.addEventListener('rfm-open-product-photos', (e) => {
  const name = e.detail?.name || '';
  prodQuery = name;
  prodCat = '';
  prodPhotoFilter = 'all';
  switchTab('products');
  if (location.hash !== '#sec-pictures') location.hash = '#sec-pictures';
  loadAll();
});

if (root) {
  buildShell();
  let lastPage = '';
  const checkOpen = () => {
    const p = document.body.dataset.page;
    const dash = document.getElementById('dashboard');
    if (dash?.hidden) return;
    if (p === 'pictures' && lastPage !== 'pictures') {
      lastPage = 'pictures';
      loadAll();
    } else if (p !== 'pictures') {
      lastPage = p;
    }
  };
  new MutationObserver(checkOpen).observe(document.body, { attributes: true, attributeFilter: ['data-page'] });
  const dash = document.getElementById('dashboard');
  if (dash) new MutationObserver(checkOpen).observe(dash, { attributes: true, attributeFilter: ['hidden'] });
  checkOpen();
}
