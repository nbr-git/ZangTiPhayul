// Push notifications for new messages and booking updates (sent by the server with VAPID keys).
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));

self.addEventListener('push', e => {
  let n = { title: 'ZangTi Fayul', body: 'Something new for you', url: '/', tag: 'zangti' };
  try { n = { ...n, ...e.data.json() }; } catch { /* plain text or empty */ }
  e.waitUntil((async () => {
    await self.registration.showNotification(n.title, { body: n.body, tag: n.tag, data: { url: n.url }, icon: '/favicon.svg', badge: '/favicon.svg' });
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    wins.forEach(w => w.postMessage({ type: 'push', ...n }));
  })());
});

self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = e.notification.data?.url ?? '/';
  e.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const w = wins.find(x => 'focus' in x);
    if (w) { await w.focus(); w.postMessage({ type: 'open', url }); }
    else await self.clients.openWindow(url);
  })());
});
