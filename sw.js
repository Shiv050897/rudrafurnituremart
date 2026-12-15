// Rudra Furniture Mart customer app — keeps the shop pages and photos on the
// phone so the app opens fast on a slow village network and still shows the
// shop (address, phone, photos) when the internet is off.
// The Rudra Management app (/app/) and admin (/admin/) are left alone.
const VERSION = 'rudra-shop-v24';
const SHELL = ['/', '/index.html', '/pay.html', '/product.html', '/styles.css?v=hindi22', '/script.js?v=pay5', '/product-page.js?v=6', '/pdp.js?v=6', '/order-bill.html', '/get-app.html', '/manifest.webmanifest', '/icons/rudra-192.png', '/favicon.svg', '/images/upi-qr-phonepe.png'];
const IMG_CACHE = 'rudra-shop-img-v1';
const MAX_IMAGES = 120;

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => Promise.allSettled(SHELL.map((u) => c.add(u)))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith('rudra-shop') && k !== VERSION && k !== IMG_CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

async function trimImages() {
  const c = await caches.open(IMG_CACHE); const keys = await c.keys();
  for (let i = 0; i < keys.length - MAX_IMAGES; i++) await c.delete(keys[i]);
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin === location.origin && (url.pathname.startsWith('/app/') || url.pathname.startsWith('/admin/') || url.pathname.startsWith('/works/') || url.pathname.startsWith('/api/') || url.pathname.startsWith('/shared/') || url.pathname === '/sw.js')) return;

  // Our own photos: show the saved copy at once, refresh in the background.
  // (Product photos from Supabase storage are left to the browser's normal cache.)
  const isImage = req.destination === 'image' && url.origin === location.origin;
  if (isImage) {
    e.respondWith(caches.open(IMG_CACHE).then(async (c) => {
      const hit = await c.match(req);
      const net = fetch(req).then((res) => { if (res.ok) { c.put(req, res.clone()); trimImages(); } return res; }).catch(() => hit);
      return hit || net;
    }));
    return;
  }
  if (url.origin !== location.origin) return; // data (Supabase API), fonts, WhatsApp etc. go straight to the network

  // Pages, styles and scripts: newest from the network, saved copy when offline.
  e.respondWith(
    fetch(req).then((res) => { if (res.ok) { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(req, copy)); } return res; })
      .catch(() => caches.match(req, { ignoreSearch: req.mode === 'navigate' }).then((r) => r || (req.mode === 'navigate' ? caches.match('/') : undefined)))
  );
});
