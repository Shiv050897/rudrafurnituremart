// RUDRA WORKS PWA service worker — v21
// Install each asset independently so one missing optional file cannot block the app shell.
const CACHE = 'rudra-works-v21';
const ASSETS = [
  './', 'index.html', 'download.html', 'works.css', 'i18n.js',
  'sb-adapter.js', 'orders-analytics.js', 'mgmt-analytics.js', 'works.js', 'manager.js', 'reports.js',
  'manifest.webmanifest', 'icon-192.png', 'icon-512.png',
  'icon-maskable.png', 'apple-touch-icon.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await Promise.allSettled(ASSETS.map(async (asset) => {
      const url = new URL(asset, self.registration.scope);
      const response = await fetch(url, { cache: 'reload' });
      if (response.ok && response.type !== 'opaque') await cache.put(url, response);
    }));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys
      .filter((key) => key.startsWith('rudra-works-') && key !== CACHE)
      .map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || !url.pathname.startsWith('/works/')) return;

  // Prefer current files online; use the saved copy when offline.
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      const response = await fetch(request);
      if (response && response.ok && response.type !== 'opaque') {
        await cache.put(request, response.clone());
      }
      return response;
    } catch (error) {
      const cached = await cache.match(request, { ignoreSearch: true });
      if (cached) return cached;
      if (request.mode === 'navigate') {
        const shell = await cache.match(new URL('index.html', self.registration.scope));
        if (shell) return shell;
      }
      return new Response('RUDRA WORKS is temporarily unavailable. Please reconnect and reload.', {
        status: 503,
        headers: { 'Content-Type': 'text/plain; charset=utf-8' },
      });
    }
  })());
});
