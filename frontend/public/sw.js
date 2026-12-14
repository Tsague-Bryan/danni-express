// Service Worker Danni Express - Web Push & Notifications
self.addEventListener('install', (event) => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('push', (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch (e) {
    payload = { title: 'Danni Express', message: event.data ? event.data.text() : 'Nouvelle notification Danni Express' };
  }

  const title = payload.title || payload.titre || 'Danni Express';
  const options = {
    body: payload.message || payload.body || 'Mise à jour de commande ou message en attente.',
    icon: '/logo-danni.png',
    badge: '/logo-danni.png',
    vibrate: [200, 100, 200],
    requireInteraction: Boolean(payload.urgent),
    renotify: true,
    tag: payload.tag || (payload.livraison_id ? `livraison-${payload.livraison_id}` : 'danni-express-notification'),
    data: payload,
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ('focus' in client) {
          return client.focus();
        }
      }
      if (clients.openWindow) {
        return clients.openWindow('/');
      }
    })
  );
});
