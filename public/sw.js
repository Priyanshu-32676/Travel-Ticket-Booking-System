// Shows offline.html when a page cannot load. Everything else goes to the network as usual.
const CACHE = 'offline-1';
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.add('/offline.html')).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(self.clients.claim()); });
self.addEventListener('fetch', (e) => {
  if (e.request.mode === 'navigate') e.respondWith(fetch(e.request).catch(() => caches.match('/offline.html')));
});

// RideMate notices, sent only to devices whose owner has switched them on.
self.addEventListener('push', (e) => {
  let note = {};
  try { note = e.data.json(); } catch { /* the browser wants a notice for every message */ }
  e.waitUntil(self.registration.showNotification(note.title || '%BRAND_NAME% RideMate', { body: note.body || 'Open RideMate to read your notice.', icon: '/icon-192.png', badge: '/icon-192.png', tag: note.tag, data: { link: note.link } }));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = new URL(e.notification.data?.link || '/customer/ridemate/notifications', self.location.origin);
  if (url.origin !== self.location.origin) return;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (open) => {
    for (const page of open) try { await page.focus(); await page.navigate(url.href); return; } catch { /* another window may work */ }
    await self.clients.openWindow(url.href);
  }));
});
