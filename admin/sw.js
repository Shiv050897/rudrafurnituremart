// Rudra Admin app: always uses the network (admin data must be fresh); this file only makes the portal installable.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', () => {});
