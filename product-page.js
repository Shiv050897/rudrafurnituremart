// Standalone Product Detail Page bootstrap (/product.html?product=...)
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.119.0';
import { renderProductDetailPage } from './pdp.js?v=7';

const supabase = createClient(
  'https://txueuktoagvcidwdxjxe.supabase.co',
  'sb_publishable_cgK84vg1sY7R1TOxGfsYjw_02uy6ulI'
);

const SHOP_PHONE = '+919451713626';
const SHOP_WA = '919451713626';
const CART_KEY = 'rudra_furniture_cart_v1';

const ROOM_HI = { All: 'सभी', Living: 'बैठक', Bedroom: 'बेडरूम', Dining: 'डाइनिंग', Office: 'ऑफिस', Kids: 'बच्चों का', Doors: 'दरवाज़े' };
const BADGE_HI = { Bestseller: 'सबसे ज़्यादा बिका', Featured: 'ख़ास पसंद', Customisable: 'मनचाहा साइज़', Popular: 'लोकप्रिय', 'Made to order': 'ऑर्डर पर बनता है', 'Family favourite': 'परिवार की पसंद', 'Custom work': 'कस्टम काम' };
const TYPE_HI = [[/bunk/, 'बंक बेड (दो मंज़िला पलंग)'], [/sofa|couch/, 'सोफ़ा'], [/mattress/, 'गद्दा'], [/bed|cot|palang/, 'पलंग / बेड'], [/wardrobe|almirah|almari/, 'अलमारी'], [/dining/, 'डाइनिंग सेट'], [/dressing|dresser/, 'ड्रेसिंग टेबल'], [/study/, 'पढ़ाई की टेबल'], [/desk/, 'ऑफिस मेज़'], [/centre table|center table|coffee table/, 'सेंटर टेबल'], [/tv/, 'टीवी यूनिट'], [/table/, 'मेज़ / टेबल'], [/chair/, 'कुर्सी'], [/door/, 'लकड़ी का दरवाज़ा'], [/swing|jhula/, 'झूला'], [/bench/, 'बेंच'], [/book|shelf|rack/, 'रैक / शेल्फ़'], [/cabinet|storage/, 'कैबिनेट'], [/patio|bistro|garden|outdoor/, 'बगीचे का फ़र्नीचर']];

const STARTER_PRODUCTS = [
  { name: 'L-shape corner sofa', slug: 'l-shape-corner-sofa', room: 'Living', detail: 'Customisable fabric, size and finish', material: 'Wood frame · upholstery options', price: null, image: 'https://images.unsplash.com/photo-1555041469-a586c61ea9bc?w=1000&auto=format&fit=crop&q=85', badge: 'Customisable' },
  { name: 'Classic 3+1+1 sofa set', slug: 'classic-3-1-1-sofa-set', room: 'Living', detail: 'A welcoming set for family living spaces', material: 'Wood frame · fabric options', price: null, image: 'https://images.unsplash.com/photo-1550254478-ead40cc54513?w=1000&auto=format&fit=crop&q=85', badge: 'Popular' },
  { name: 'Wooden centre table', slug: 'wooden-centre-table', room: 'Living', detail: 'A practical centrepiece for your living room', material: 'Wood · finish options', price: null, image: 'https://images.unsplash.com/photo-1499933374294-4584851497cc?w=1000&auto=format&fit=crop&q=85' },
  { name: 'King size wooden bed', slug: 'king-size-wooden-bed', room: 'Bedroom', detail: 'Made to suit your room and preferred finish', material: 'Wood · size options', price: null, image: 'https://images.unsplash.com/photo-1505693416388-ac5ce068fe85?w=1000&auto=format&fit=crop&q=85', badge: 'Made to order' },
  { name: 'Bed with storage', slug: 'bed-with-storage', room: 'Bedroom', detail: 'Storage configuration can be discussed', material: 'Wood · storage options', price: null, image: 'https://images.unsplash.com/photo-1616594039964-ae9021a400a0?w=1000&auto=format&fit=crop&q=85' },
  { name: 'Wooden wardrobe', slug: 'wooden-wardrobe', room: 'Bedroom', detail: 'Choose dimensions and internal layout', material: 'Wood · custom dimensions', price: null, image: 'https://images.unsplash.com/photo-1631679706909-1844bbd07221?w=1000&auto=format&fit=crop&q=85' },
  { name: '6-seater dining set', slug: '6-seater-dining-set', room: 'Dining', detail: 'Dining table with matching chairs', material: 'Wood · finish options', price: null, image: 'https://images.unsplash.com/photo-1617806118233-18e1de247200?w=1000&auto=format&fit=crop&q=85', badge: 'Family favourite' },
  { name: 'Wooden dining table', slug: 'wooden-dining-table', room: 'Dining', detail: 'Ask about 4, 6 and 8-seater sizes', material: 'Wood · made to measure', price: null, image: 'https://images.unsplash.com/photo-1604578762246-41134e37f9cc?w=1000&auto=format&fit=crop&q=85' },
  { name: 'Office desk', slug: 'office-desk', room: 'Office', detail: 'Work desk with practical storage options', material: 'Wood · size options', price: null, image: 'https://images.unsplash.com/photo-1497366754035-f200968a6e72?w=1000&auto=format&fit=crop&q=85' },
  { name: 'Office chair', slug: 'office-chair', room: 'Office', detail: 'Ask us about available styles and finishes', material: 'Multiple styles', price: null, image: 'https://images.unsplash.com/photo-1503602642458-232111445657?w=1000&auto=format&fit=crop&q=85' },
  { name: 'Kids single bed', slug: 'kids-single-bed', room: 'Kids', detail: 'Made to fit your child’s room', material: 'Wood · custom dimensions', price: null, image: 'https://images.unsplash.com/photo-1505693416388-ac5ce068fe85?w=1000&auto=format&fit=crop&q=85' },
  { name: 'Custom wooden door', slug: 'custom-wooden-door', room: 'Doors', detail: 'Discuss design, dimensions and carving', material: 'Wood · design to order', price: null, image: 'https://images.unsplash.com/photo-1600607687920-4e2a09cf159d?w=1000&auto=format&fit=crop&q=85', badge: 'Custom work' }
];

const DEMO_PRODUCT_IMAGES = Object.fromEntries(STARTER_PRODUCTS.map((p) => [p.slug, p.image]));

function hindiType(product) {
  const n = (product.name + ' ' + (product.category || '')).toLowerCase();
  for (const [re, hi] of TYPE_HI) if (re.test(n)) return hi;
  return 'फ़र्नीचर';
}
// Catalogue view (opened from the Rudra Management app's website icon): no prices, no cart, no payment.
const VIEW_CATALOGUE = new URLSearchParams(location.search).get('view') === 'catalogue';
function productPageHref(product) {
  return '/product.html?product=' + encodeURIComponent(product.slug || product.id || product.name) + (VIEW_CATALOGUE ? '&view=catalogue' : '');
}
function applyCatalogueChrome() {
  if (!VIEW_CATALOGUE) return;
  document.documentElement.classList.add('is-catalogue');
  // Keep header links inside the no-price catalogue.
  document.querySelectorAll('a[href="/"], a[href^="/#"]').forEach((a) => {
    a.setAttribute('href', '/?view=catalogue' + a.getAttribute('href').slice(1));
  });
}
function productShareUrl(product) {
  return location.origin + productPageHref(product);
}
function waLink(text) {
  return 'https://wa.me/' + SHOP_WA + '?text=' + encodeURIComponent(text);
}
function productWaText(product) {
  return 'नमस्ते Rudra Furniture Mart 🙏\nमुझे इस सामान का दाम और जानकारी चाहिए:\n' + hindiType(product) + ' — ' + product.name + '\n' + productShareUrl(product);
}
const inr = (value) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(Number(value) || 0);
function displayProductPrice() { return 'दाम के लिए कॉल या WhatsApp करें'; }

function el(tag, attrs = {}, children = []) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (key === 'class') node.className = value;
    else if (key === 'text') node.textContent = value;
    else if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
    else node.setAttribute(key, value);
  }
  for (const child of [].concat(children)) if (child) node.append(child);
  return node;
}

let toastTimer = null;
function showToast(message) {
  const box = document.getElementById('pdp-toast');
  if (!box) return;
  box.textContent = message;
  box.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { box.hidden = true; }, 3200);
}

async function sharePublicProduct(product) {
  const url = productShareUrl(product);
  const payload = { title: product.name, text: 'रुद्र फ़र्नीचर मार्ट पर देखें: ' + hindiType(product) + ' — ' + product.name, url };
  try {
    if (navigator.share) { await navigator.share(payload); return; }
    if (navigator.clipboard?.writeText) { await navigator.clipboard.writeText(url); showToast('✓ लिंक कॉपी हो गया · Link copied'); return; }
  } catch (err) {
    if (err.name === 'AbortError') return;
  }
  showToast(url);
}

function addToCart(product, selectedSize = '', customDimensions = '') {
  if (!product.id || product.price == null || product.price_type !== 'fixed') {
    productEnquiry(product, selectedSize, customDimensions);
    return;
  }
  let cart = [];
  try { cart = JSON.parse(localStorage.getItem(CART_KEY) || '[]').filter((x) => x && x.id && Number.isInteger(x.quantity) && x.quantity > 0); } catch { cart = []; }
  const found = cart.find((x) => x.id === product.id && x.selected_size === selectedSize && x.custom_dimensions === customDimensions);
  if (found) found.quantity = Math.min(100, found.quantity + 1);
  else cart.push({ id: product.id, quantity: 1, selected_size: selectedSize, custom_dimensions: customDimensions });
  try { localStorage.setItem(CART_KEY, JSON.stringify(cart)); } catch {}
  showToast('✓ कार्ट में जुड़ गया · Added to cart');
  setTimeout(() => { location.href = '/?open_cart=1#products'; }, 700);
}

function openQuickPay(productName) {
  location.href = '/?pay_for=' + encodeURIComponent(productName || '') + '#pay';
}

function openCallbackModal({ product = null, chosenSize = '', customDim = '', mode = 'callback' } = {}) {
  const modal = document.getElementById('callback-modal');
  const form = document.getElementById('quote-form');
  const thanks = document.getElementById('thanks');
  const errEl = document.getElementById('quote-form-error');
  const kicker = document.getElementById('callback-modal-kicker');
  const title = document.getElementById('callback-modal-title');
  const sub = document.getElementById('callback-modal-sub');
  const banner = document.getElementById('callback-product-banner');
  const submitBtn = document.getElementById('quote-submit-btn');
  if (!modal || !form) return;
  form.hidden = false;
  if (thanks) thanks.hidden = true;
  if (errEl) { errEl.hidden = true; errEl.textContent = ''; }
  const select = form.querySelector('select[name="interest"]');
  const details = form.querySelector('textarea[name="details"]');
  if (mode === 'book_now') {
    if (kicker) kicker.innerHTML = '⚡ अंतिम 1 पीस बुकिंग · <span lang="en">Instant Booking</span>';
    if (title) title.textContent = 'अभी बुक करें — सिर्फ़ 1 पीस बचा है!';
    if (sub) sub.textContent = 'अपना नाम और मोबाइल नंबर दें — हमारी टीम तुरंत कॉल करके यह आखिरी पीस आपके नाम से बुक कर देगी।';
    if (submitBtn) submitBtn.textContent = '⚡ अभी बुक करें · Book Now';
  } else if (mode === 'notify') {
    if (kicker) kicker.innerHTML = '🔔 स्टॉक सूचना · <span lang="en">Back in Stock Alert</span>';
    if (title) title.textContent = 'स्टॉक आने पर सूचना पाएँ';
    if (sub) sub.textContent = 'नाम और नंबर लिखें — नया स्टॉक आते ही या ऑर्डर पर बनवाने के लिए हम तुरंत कॉल करेंगे।';
    if (submitBtn) submitBtn.textContent = '🔔 आने पर कॉल करें';
  } else {
    if (kicker) kicker.innerHTML = '📞 मुफ़्त कॉल बैक · <span lang="en">Request a callback</span>';
    if (title) title.textContent = 'कॉल बैक मँगवाएँ';
    if (sub) sub.textContent = 'नाम और मोबाइल नंबर लिखें — हम आपको तुरंत कॉल कर लेंगे।';
    if (submitBtn) submitBtn.textContent = 'मुझे कॉल करें';
  }
  if (product) {
    if (select) {
      const t = hindiType(product);
      const v = /सोफ़ा/.test(t) ? 'Sofa' : /पलंग|बेड/.test(t) ? 'Bed' : /अलमारी/.test(t) ? 'Wardrobe' : /डाइनिंग/.test(t) ? 'Dining set' : /दरवाज़ा/.test(t) ? 'Door' : product.room === 'Office' ? 'Office furniture' : 'Something else';
      select.value = v;
    }
    const prefix = mode === 'book_now' ? '⚡ अभी बुक करें (सिर्फ़ 1 पीस बचा): ' : mode === 'notify' ? '🔔 स्टॉक आने पर बताएँ (Out of Stock): ' : 'सामान (Product): ';
    if (details) {
      details.value = prefix + product.name + (chosenSize ? '\nसाइज़ (Size): ' + chosenSize : '') + (customDim ? '\nनाप (Custom): ' + customDim : '') + (mode === 'callback' ? '\nकृपया दाम और उपलब्धता बताएँ।' : '');
    }
    if (banner) {
      banner.hidden = false;
      banner.textContent = (mode === 'book_now' ? '⚡ बुकिंग के लिए चुना गया: ' : mode === 'notify' ? '🔔 स्टॉक अलर्ट के लिए: ' : '🛋️ चुना गया सामान: ') + product.name;
      banner.className = 'callback-product-banner' + (mode === 'book_now' ? ' is-urgent' : mode === 'notify' ? ' is-oos' : '');
    }
  } else if (banner) {
    banner.hidden = true;
    banner.textContent = '';
  }
  modal.hidden = false;
  document.body.classList.add('modal-open');
  setTimeout(() => form.querySelector('input[name="name"]')?.focus(), 60);
}

function closeCallbackModal() {
  const modal = document.getElementById('callback-modal');
  if (modal) modal.hidden = true;
  document.body.classList.remove('modal-open');
}

function initCallbackModal() {
  const modal = document.getElementById('callback-modal');
  const form = document.getElementById('quote-form');
  const thanks = document.getElementById('thanks');
  const errEl = document.getElementById('quote-form-error');
  const submit = form?.querySelector('button[type="submit"]');
  if (!modal || !form) return;
  document.getElementById('callback-modal-close')?.addEventListener('click', closeCallbackModal);
  document.getElementById('callback-thanks-close')?.addEventListener('click', closeCallbackModal);
  modal.addEventListener('click', (e) => { if (e.target === modal) closeCallbackModal(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !modal.hidden) closeCallbackModal(); });
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (errEl) { errEl.hidden = true; errEl.textContent = ''; }
    const values = new FormData(form);
    const name = String(values.get('name') || '').trim();
    const phone = String(values.get('phone') || '').trim();
    const phoneDigits = phone.replace(/\D/g, '');
    if (phoneDigits.length < 10 || phoneDigits.length > 15) {
      if (errEl) { errEl.textContent = 'कृपया सही मोबाइल नंबर लिखें (10 अंक)। Please enter a valid 10-digit mobile number.'; errEl.hidden = false; }
      form.querySelector('input[name="phone"]')?.focus();
      return;
    }
    const submitHtml = submit.innerHTML;
    submit.disabled = true;
    submit.textContent = 'भेजा जा रहा है… (Sending)';
    const { error } = await supabase.from('custom_inquiries').insert({
      name,
      phone,
      furniture_type: String(values.get('interest') || 'Other'),
      requirements: String(values.get('details') || '').trim() || null,
      status: 'new'
    });
    submit.disabled = false;
    submit.innerHTML = submitHtml;
    if (error) {
      if (errEl) { errEl.textContent = 'माफ़ कीजिए, अभी जानकारी नहीं भेज पाए। कृपया दोबारा कोशिश करें या 94517 13626 पर कॉल करें।'; errEl.hidden = false; }
      return;
    }
    form.hidden = true;
    if (thanks) thanks.hidden = false;
    form.reset();
  });
  document.getElementById('send-another')?.addEventListener('click', () => {
    if (thanks) thanks.hidden = true;
    form.hidden = false;
    form.querySelector('input[name="name"]')?.focus();
  });
}

function productEnquiry(product, chosenSize = '', customDim = '', opts = {}) {
  openCallbackModal({ product, chosenSize, customDim, mode: opts?.mode || 'callback' });
}

function openPhotoZoom(photos, startIndex, productName, onIndexChange) {
  if (!photos || !photos.length) return;
  let zoomIndex = Math.max(0, Math.min(photos.length - 1, startIndex || 0)), scale = 1, tx = 0, ty = 0;
  const MIN_Z = 1, MAX_Z = 4;
  let dragging = false, dragMoved = false, dragStartX = 0, dragStartY = 0, startTx = 0, startTy = 0;
  let pinchStartDist = 0, pinchStartScale = 1, lastTap = 0, swipeStartX = 0, swipeStartY = 0, wasPinch = false;
  const prevOverflow = document.body.style.overflow;
  document.body.style.overflow = 'hidden';

  const overlay = el('div', { class: 'product-photo-lightbox', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Product photo full view with zoom' });
  const stage = el('div', { class: 'product-photo-lightbox__stage' });
  const close = el('button', { type: 'button', class: 'product-photo-lightbox__close', text: '×', 'aria-label': 'बंद करें' });
  const hint = el('span', { class: 'product-photo-lightbox__hint', text: '🔍 ज़ूम करें: पिंच / क्लिक / + −' });
  const enlarged = el('img', { src: photos[zoomIndex], alt: productName + ' enlarged photo ' + (zoomIndex + 1) });
  const previous = el('button', { type: 'button', class: 'product-photo-lightbox__nav product-photo-lightbox__prev', text: '‹', 'aria-label': 'Previous photo' });
  const next = el('button', { type: 'button', class: 'product-photo-lightbox__nav product-photo-lightbox__next', text: '›', 'aria-label': 'Next photo' });
  const zOut = el('button', { type: 'button', class: 'product-photo-lightbox__zbtn', text: '−', 'aria-label': 'Zoom out' });
  const zPct = el('button', { type: 'button', class: 'product-photo-lightbox__zbtn product-photo-lightbox__zbtn--pct', text: '100%', 'aria-label': 'Reset zoom' });
  const zIn = el('button', { type: 'button', class: 'product-photo-lightbox__zbtn', text: '+', 'aria-label': 'Zoom in' });
  const counter = el('span', { class: 'product-photo-lightbox__counter', text: (zoomIndex + 1) + ' / ' + photos.length });
  const bar = el('div', { class: 'product-photo-lightbox__bar' }, [zOut, zPct, zIn, counter]);

  const clampPan = () => {
    if (scale <= 1.01) { tx = 0; ty = 0; return; }
    const bw = enlarged.offsetWidth || window.innerWidth * 0.8, bh = enlarged.offsetHeight || window.innerHeight * 0.7;
    const maxX = Math.max(0, (bw * scale - Math.min(window.innerWidth, bw * scale)) / 2 + (bw * (scale - 1)) / 2);
    const maxY = Math.max(0, (bh * scale - Math.min(window.innerHeight, bh * scale)) / 2 + (bh * (scale - 1)) / 2);
    const limX = Math.max(0, (bw * scale - window.innerWidth + 40) / 2) + bw * 0.18 * (scale - 1);
    const limY = Math.max(0, (bh * scale - window.innerHeight + 100) / 2) + bh * 0.18 * (scale - 1);
    const capX = Math.min(maxX, limX), capY = Math.min(maxY, limY);
    tx = Math.max(-capX, Math.min(capX, tx));
    ty = Math.max(-capY, Math.min(capY, ty));
  };
  const applyTransform = (instant) => {
    enlarged.classList.toggle('is-dragging', Boolean(instant));
    clampPan();
    enlarged.style.transform = `translate3d(${tx.toFixed(1)}px, ${ty.toFixed(1)}px, 0) scale(${scale.toFixed(3)})`;
    enlarged.classList.toggle('is-zoomed', scale > 1.02);
    zPct.textContent = Math.round(scale * 100) + '%';
    zOut.disabled = scale <= MIN_Z + 0.01;
    zIn.disabled = scale >= MAX_Z - 0.01;
  };
  const setZoom = (nextScale, cx, cy, instant) => {
    const prev = scale;
    scale = Math.max(MIN_Z, Math.min(MAX_Z, nextScale));
    if (scale <= 1.02) { scale = 1; tx = 0; ty = 0; }
    else if (cx != null && cy != null && prev !== scale) {
      const rect = stage.getBoundingClientRect();
      const ox = cx - (rect.left + rect.width / 2) - tx;
      const oy = cy - (rect.top + rect.height / 2) - ty;
      const ratio = scale / prev;
      tx -= ox * (ratio - 1);
      ty -= oy * (ratio - 1);
    }
    applyTransform(instant);
  };
  const resetZoom = () => setZoom(1);

  const updateZoom = (index) => {
    zoomIndex = (index + photos.length) % photos.length;
    resetZoom();
    enlarged.src = photos[zoomIndex];
    enlarged.alt = productName + ' enlarged photo ' + (zoomIndex + 1);
    counter.textContent = (zoomIndex + 1) + ' / ' + photos.length;
    if (typeof onIndexChange === 'function') onIndexChange(zoomIndex);
  };
  const closeZoom = () => {
    document.body.style.overflow = prevOverflow;
    overlay.remove();
    document.removeEventListener('keydown', onKey);
    window.removeEventListener('mousemove', onMouseMove);
    window.removeEventListener('mouseup', onMouseUp);
  };
  const onKey = (event) => {
    if (event.key === 'Escape') closeZoom();
    else if (event.key === 'ArrowLeft') updateZoom(zoomIndex - 1);
    else if (event.key === 'ArrowRight') updateZoom(zoomIndex + 1);
    else if (event.key === '+' || event.key === '=') { event.preventDefault(); setZoom(scale + 0.6); }
    else if (event.key === '-') { event.preventDefault(); setZoom(scale - 0.6); }
    else if (event.key === '0') { event.preventDefault(); resetZoom(); }
  };

  zIn.addEventListener('click', () => setZoom(scale + 0.6));
  zOut.addEventListener('click', () => setZoom(scale - 0.6));
  zPct.addEventListener('click', () => (scale > 1.02 ? resetZoom() : setZoom(2.2)));
  previous.addEventListener('click', () => updateZoom(zoomIndex - 1));
  next.addEventListener('click', () => updateZoom(zoomIndex + 1));

  stage.addEventListener('wheel', (event) => {
    event.preventDefault();
    setZoom(scale * (event.deltaY < 0 ? 1.18 : 1 / 1.18), event.clientX, event.clientY, true);
  }, { passive: false });

  enlarged.addEventListener('mousedown', (event) => {
    if (event.button !== 0) return;
    event.preventDefault();
    dragging = true; dragMoved = false;
    dragStartX = event.clientX; dragStartY = event.clientY;
    startTx = tx; startTy = ty;
  });
  const onMouseMove = (event) => {
    if (!dragging) return;
    const dx = event.clientX - dragStartX, dy = event.clientY - dragStartY;
    if (Math.abs(dx) > 4 || Math.abs(dy) > 4) dragMoved = true;
    if (scale > 1.02) { tx = startTx + dx; ty = startTy + dy; applyTransform(true); }
  };
  const onMouseUp = (event) => {
    if (!dragging) return;
    dragging = false;
    enlarged.classList.remove('is-dragging');
    if (!dragMoved) {
      if (scale > 1.02) resetZoom();
      else setZoom(2.2, event.clientX, event.clientY, false);
    }
  };
  window.addEventListener('mousemove', onMouseMove);
  window.addEventListener('mouseup', onMouseUp);

  const touchDist = (t) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
  stage.addEventListener('touchstart', (event) => {
    if (event.touches.length === 2) {
      wasPinch = true;
      pinchStartDist = touchDist(event.touches) || 1;
      pinchStartScale = scale;
    } else if (event.touches.length === 1) {
      wasPinch = false;
      const t = event.touches[0];
      swipeStartX = t.clientX; swipeStartY = t.clientY;
      dragStartX = t.clientX; dragStartY = t.clientY;
      startTx = tx; startTy = ty; dragMoved = false;
    }
  }, { passive: true });
  stage.addEventListener('touchmove', (event) => {
    if (event.touches.length === 2) {
      event.preventDefault();
      const d = touchDist(event.touches);
      const cx = (event.touches[0].clientX + event.touches[1].clientX) / 2;
      const cy = (event.touches[0].clientY + event.touches[1].clientY) / 2;
      setZoom(pinchStartScale * (d / pinchStartDist), cx, cy, true);
    } else if (event.touches.length === 1 && scale > 1.02) {
      event.preventDefault();
      const t = event.touches[0];
      const dx = t.clientX - dragStartX, dy = t.clientY - dragStartY;
      if (Math.abs(dx) > 4 || Math.abs(dy) > 4) dragMoved = true;
      tx = startTx + dx; ty = startTy + dy;
      applyTransform(true);
    }
  }, { passive: false });
  stage.addEventListener('touchend', (event) => {
    enlarged.classList.remove('is-dragging');
    if (wasPinch) { if (event.touches.length === 0) wasPinch = false; return; }
    const t = event.changedTouches[0];
    if (!t) return;
    const dx = t.clientX - swipeStartX, dy = t.clientY - swipeStartY;
    if (scale <= 1.02 && photos.length > 1 && Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy)) {
      updateZoom(zoomIndex + (dx < 0 ? 1 : -1));
      return;
    }
    if (Math.abs(dx) < 12 && Math.abs(dy) < 12 && event.target === enlarged) {
      const now = Date.now();
      if (now - lastTap < 300) {
        lastTap = 0;
        if (scale > 1.02) resetZoom();
        else setZoom(2.2, t.clientX, t.clientY, false);
      } else lastTap = now;
    }
  }, { passive: true });

  close.addEventListener('click', closeZoom);
  stage.addEventListener('click', (event) => { if (event.target === stage) closeZoom(); });
  stage.append(enlarged);
  overlay.append(stage, hint, close, previous, next, bar);
  document.body.append(overlay);
  document.addEventListener('keydown', onKey);
  if (photos.length < 2) { previous.hidden = true; next.hidden = true; counter.hidden = true; }
  applyTransform(true);
}

const categoryRoom = (name) => {
  const n = (name || '').toLowerCase();
  if (/kid|child/.test(n)) return 'Kids';
  if (/sofa|chair|living/.test(n)) return 'Living';
  if (/bed|wardrobe/.test(n)) return 'Bedroom';
  if (/dining|table/.test(n)) return 'Dining';
  if (/office/.test(n)) return 'Office';
  if (/door/.test(n)) return 'Doors';
  if (/outdoor|garden|patio|balcony/.test(n)) return 'Living';
  return 'All';
};

async function initProductPage() {
  const yearEl = document.getElementById('year');
  if (yearEl) yearEl.textContent = new Date().getFullYear();

  const root = document.getElementById('product-page-root');
  const queryKey = (new URLSearchParams(window.location.search).get('product') || '').trim();

  let allProducts = [...STARTER_PRODUCTS];
  let reviews = [];
  let productReviewsMap = {};
  let productThumbnailsMap = {};
  let productMerchMap = {};
  initCallbackModal();
  applyCatalogueChrome();

  try {
    const SB_URL = 'https://txueuktoagvcidwdxjxe.supabase.co';
    const SB_KEY = 'sb_publishable_cgK84vg1sY7R1TOxGfsYjw_02uy6ulI';
    const prodSelect = 'id,name,slug,short_description,description,material,dimensions,colors,customization,delivery_estimate,price,price_type,price_tier,sales_mode,size_options,space_type,is_featured,is_bestseller,stock_qty,categories(name),product_images(url,alt,sort_order)';
    const headers = { apikey: SB_KEY, Authorization: 'Bearer ' + SB_KEY };
    let prodRows = null;
    let setRows = null;

    try {
      const [pRes, sRes] = await Promise.all([
        fetch(`${SB_URL}/rest/v1/products?select=${encodeURIComponent(prodSelect)}&is_active=eq.true&order=is_featured.desc,created_at.desc`, { headers, cache: 'no-store' }),
        fetch(`${SB_URL}/rest/v1/site_settings?select=key,value&key=in.(%22website_product_reviews%22,%22website_product_thumbnails%22,%22website_product_merch%22)`, { headers, cache: 'no-store' })
      ]);
      if (pRes.ok) prodRows = await pRes.json();
      if (sRes.ok) setRows = await sRes.json();
    } catch {}

    if (!Array.isArray(prodRows)) {
      try {
        const apiRes = await fetch('/api/catalogue', { cache: 'no-store' });
        if (apiRes.ok) {
          const j = await apiRes.json();
          if (j && Array.isArray(j.products)) prodRows = j.products;
          if (!Array.isArray(setRows) && j && Array.isArray(j.settings)) setRows = j.settings;
        }
      } catch {}
    }

    const [prodRes, revRes, setRes] = await Promise.all([
      Array.isArray(prodRows)
        ? Promise.resolve({ data: prodRows, error: null })
        : supabase
            .from('products')
            .select(prodSelect)
            .eq('is_active', true)
            .order('is_featured', { ascending: false })
            .order('created_at', { ascending: false }),
      supabase
        .from('customer_reviews')
        .select('customer_name,overall_rating,product_quality,design_variety,value_for_money,communication,delivery_experience,comment,created_at')
        .eq('is_approved', true)
        .eq('consent_to_publish', true)
        .order('created_at', { ascending: false })
        .limit(60),
      Array.isArray(setRows)
        ? Promise.resolve({ data: setRows, error: null })
        : supabase
            .from('site_settings')
            .select('key,value')
            .in('key', ['website_product_reviews', 'website_product_thumbnails', 'website_product_merch'])
    ]);

    if (!setRes.error && Array.isArray(setRes.data)) {
      const sMap = Object.fromEntries(setRes.data.map((r) => [r.key, r.value]));
      if (sMap.website_product_reviews != null) {
        let raw = sMap.website_product_reviews;
        if (typeof raw === 'string') { try { raw = JSON.parse(raw); } catch { raw = {}; } }
        if (raw && typeof raw === 'object' && !Array.isArray(raw)) productReviewsMap = raw;
      }
      if (sMap.website_product_thumbnails != null) {
        let rawTh = sMap.website_product_thumbnails;
        if (typeof rawTh === 'string') { try { rawTh = JSON.parse(rawTh); } catch { rawTh = {}; } }
        if (rawTh && typeof rawTh === 'object' && !Array.isArray(rawTh)) productThumbnailsMap = rawTh;
      }
      if (sMap.website_product_merch != null) {
        let rawM = sMap.website_product_merch;
        if (typeof rawM === 'string') { try { rawM = JSON.parse(rawM); } catch { rawM = {}; } }
        if (rawM && typeof rawM === 'object' && !Array.isArray(rawM)) productMerchMap = rawM;
      }
    }

    if (!prodRes.error && Array.isArray(prodRes.data)) {
      allProducts = prodRes.data.map((p) => {
        const imgs = Array.isArray(p.product_images) ? p.product_images.slice().sort((a, b) => (Number(a.sort_order) || 0) - (Number(b.sort_order) || 0)) : [];
        const thEntry = productThumbnailsMap[p.id] || (p.slug && productThumbnailsMap[p.slug]) || null;
        const chosenThumbUrl = (thEntry && typeof thEntry.url === 'string' && thEntry.url.trim()) ? thEntry.url.trim() : '';
        const parsedPrice = (p.price !== null && p.price !== undefined && p.price !== '' && Number.isFinite(Number(p.price)) && Number(p.price) > 0) ? Number(p.price) : null;
        const isQuote = p.price_type === 'quote';
        const finalPrice = isQuote ? null : parsedPrice;
        const finalType = isQuote ? 'quote' : (finalPrice != null ? 'fixed' : (p.price_type || 'quote'));
        return {
          id: p.id,
          name: p.name,
          slug: p.slug,
          room: categoryRoom(p.categories?.name),
          category: p.categories?.name || 'Furniture',
          space_type: p.space_type || 'indoor',
          detail: p.short_description || p.description || 'Contact us for product details',
          description: p.description || p.short_description || 'Contact our showroom for complete product details.',
          material: p.material || 'Please enquire',
          dimensions: p.dimensions || 'Made to suit your space',
          colors: Array.isArray(p.colors) ? p.colors : [],
          customization: p.customization || 'Please enquire about customisation.',
          delivery_estimate: p.delivery_estimate || 'To be confirmed by showroom',
          price_type: finalType,
          price: finalPrice,
          sales_mode: p.sales_mode || 'enquiry',
          size_options: Array.isArray(p.size_options) ? p.size_options : [],
          stock_qty: p.stock_qty == null ? null : Number(p.stock_qty),
          image: chosenThumbUrl || imgs[0]?.url || DEMO_PRODUCT_IMAGES[p.slug] || null,
          images: imgs,
          badge: p.is_bestseller ? 'Bestseller' : p.is_featured ? 'Featured' : ''
        };
      });
    }
    if (!revRes.error && revRes.data) {
      reviews = revRes.data;
    }
  } catch (err) {
    console.warn('Could not load live product page data; using fallback.', err);
  }

  const lowerKey = queryKey.toLowerCase();
  const matched = lowerKey
    ? allProducts.find((p) =>
        (p.slug && p.slug.toLowerCase() === lowerKey) ||
        (p.id && String(p.id).toLowerCase() === lowerKey) ||
        (p.name && p.name.toLowerCase() === lowerKey)
      )
    : allProducts[0];
  const product = matched || null;

  if (!product) {
    root.replaceChildren(el('div', { class: 'pdp-not-found' }, [
      el('h1', { text: 'यह उत्पाद अभी उपलब्ध नहीं है · Product currently unavailable' }),
      el('p', { text: 'यह फ़र्नीचर अभी वेबसाइट पर सक्रिय नहीं है। हमारे पूरे उपलब्ध कलेक्शन को देखने के लिए नीचे क्लिक करें।' }),
      el('a', { class: 'pdp-cta-primary', href: '/#products', text: '← सभी फ़र्नीचर देखें · Browse all furniture' })
    ]));
    return;
  }

  const productReviewData = (product.id && productReviewsMap[product.id])
    || (product.slug && productReviewsMap[product.slug])
    || Object.values(productReviewsMap).find((entry) => entry && product.slug && entry.slug === product.slug)
    || null;

  const merchRaw = (product.id && productMerchMap[product.id])
    || (product.slug && productMerchMap[product.slug])
    || Object.values(productMerchMap).find((entry) => entry && product.slug && entry.slug === product.slug)
    || null;
  // Showroom stock (manager app → Inventory → Showroom) decides Out of stock / Last one automatically.
  const autoStock = product.stock_qty == null ? null : (product.stock_qty <= 0 ? 'out_of_stock' : product.stock_qty === 1 ? 'last_one' : 'in_stock');
  const productMerchData = autoStock ? { ...(merchRaw || {}), stock_status: autoStock } : merchRaw;

  document.title = `${product.name} | रुद्र फ़र्नीचर मार्ट · Rudra Furniture Mart`;

  renderProductDetailPage({
    root,
    panel: null,
    product,
    allProducts,
    reviews,
    productReviewData,
    productMerchData,
    pageMode: true,
    catalogue: VIEW_CATALOGUE,
    deps: {
      el,
      hindiType,
      ROOM_HI,
      BADGE_HI,
      SHOP_PHONE,
      waLink,
      productWaText,
      sharePublicProduct,
      openProductDetail: (item) => { location.href = productPageHref(item); },
      productPageHref,
      openPhotoZoom,
      addToCart,
      openQuickPay,
      productEnquiry,
      closeLayer: () => { location.href = (VIEW_CATALOGUE ? '/?view=catalogue' : '/') + '#products'; },
      inr,
      displayProductPrice
    }
  });
}

initProductPage();
