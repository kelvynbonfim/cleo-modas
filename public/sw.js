// Service worker do painel admin: somente Web Push (sem cache offline).
// Payload enviado pelo servidor: { title, body, url }.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { body: event.data ? event.data.text() : '' };
  }
  const title = data.title || 'Cléo Modas';
  event.waitUntil(
    self.registration.showNotification(title, {
      body: data.body || '',
      icon: './assets/icons/icon-192.png',
      badge: './assets/icons/icon-192.png',
      tag: 'pedido-cleo',
      renotify: true,
      data: { url: data.url || './admin.html#pedidos' }
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = new URL('./admin.html#pedidos', self.registration.scope).href;
  event.waitUntil(
    (async () => {
      const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      const open = all.find((c) => c.url.includes('admin.html'));
      if (open) {
        await open.focus();
        open.postMessage({ type: 'open-orders' });
        return;
      }
      await self.clients.openWindow(target);
    })()
  );
});
