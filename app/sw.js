// Rudra Management app — keeps the app screens on the phone so it opens fast,
// even on a weak village network. Data (Supabase) is never cached.
const VERSION = 'rudra-management-v89';
const SHELL = ['./', 'index.html', 'app.css', 'app.js', 'rw-approvals.js', 'khata.js', 'receipt.js', 'analytics.js', 'projects.js', 'inventory-plus.js', 'export.js', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'icon-maskable.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith('rudra-management-') && k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || !url.pathname.startsWith('/app/')) return;
  // Network first (always newest version), fall back to the saved copy when offline.
  e.respondWith(
    fetch(e.request)
      .then((res) => { if (res.ok) { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(e.request, copy)); } return res; })
      .catch(() => caches.match(e.request, { ignoreSearch: true }).then((r) => r || caches.match('index.html')))
  );
});

// Tapping a reminder notification opens the app on the reminders screen.
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
    const url = e.notification.data?.url || './#remind';
    for (const c of list) { if (c.url.includes('/app/')) { c.focus(); c.navigate?.(url); return; } }
    return self.clients.openWindow(url);
  }));
});

// Phone notification sent by the server (reminders, new work) — shows even when the app is closed.
self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { title: 'Rudra Management', body: e.data ? e.data.text() : '' }; }
  e.waitUntil(self.registration.showNotification(d.title || '⏰ Rudra Management', {
    body: d.body || '', tag: d.tag || 'rfm', renotify: true, icon: 'icon-192.png', badge: 'icon-192.png',
    vibrate: [300, 150, 300, 150, 300], requireInteraction: true, data: { url: d.url || './#remind' },
  }));
});
