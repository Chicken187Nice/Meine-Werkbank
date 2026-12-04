// Dienst der installierten App: Benachrichtigungen und eine Seite für „keine Verbindung“.
// Er speichert bewusst keine angemeldeten Seiten und keine Daten zwischen.
'use strict';
const OFFLINE = '/assets/offline.html';
self.addEventListener('install', e => { e.waitUntil(caches.open('wb-app-2').then(c => c.add(OFFLINE))); self.skipWaiting(); });
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => { if (e.request.mode === 'navigate') e.respondWith(fetch(e.request).catch(() => caches.match(OFFLINE))); });
self.addEventListener('push', e => {
  let m = {}; try { m = e.data.json(); } catch {}
  e.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    // Wer den Messenger gerade vor sich hat, braucht keine Meldung
    if (m.tag !== 'test' && windows.some(w => w.focused && new URL(w.url).pathname.startsWith('/apps/messenger'))) return;
    await self.registration.showNotification(m.title || 'Neue Nachricht', { body: [m.from, m.hint].filter(Boolean).join(' · '), tag: m.tag || 'msg', renotify: true,
      icon: '/assets/app/icon-192.png', badge: '/assets/app/badge-96.png', data: { url: /^\/(?!\/)/.test(m.url || '/apps/messenger') ? m.url || '/apps/messenger' : '/' } });
    await self.navigator.setAppBadge?.().catch(() => {});
  })());
});
self.addEventListener('notificationclick', e => {
  e.notification.close(); const url = e.notification.data?.url || '/apps/messenger';
  e.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const open = windows.find(w => new URL(w.url).pathname.startsWith(url.split('#')[0])) || windows[0];
    if (!open) return self.clients.openWindow(url);
    await open.focus(); if (!new URL(open.url).pathname.startsWith(url)) await open.navigate(url).catch(() => self.clients.openWindow(url));
  })());
});
