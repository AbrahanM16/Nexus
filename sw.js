const VERSION = 'jwcore-v64';
const BASE = ['./', './index.html', './manifest.json', './icon-192.png', './icon-512.png', './badge-96.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(BASE)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((ks) => Promise.all(ks.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || req.url.includes('script.google') || req.url.includes('googleusercontent')) return;
  if (/tile\.openstreetmap\.org|arcgisonline\.com|nominatim\.openstreetmap\.org/.test(req.url)) return;

  // La app: primero internet (para recibir correcciones al momento), y si no hay, la copia guardada.
  if (req.mode === 'navigate' || new URL(req.url).origin === location.origin) {
    e.respondWith(
      fetch(req)
        .then((r) => { const copia = r.clone(); caches.open(VERSION).then((c) => c.put(req, copia)); return r; })
        .catch(() => caches.match(req).then((r) => r || caches.match('./index.html')))
    );
    return;
  }

  // Tipografías y otros recursos externos: copia guardada primero.
  e.respondWith(
    caches.match(req).then((hit) => hit || fetch(req).then((r) => {
      const copia = r.clone(); caches.open(VERSION).then((c) => c.put(req, copia)); return r;
    }))
  );
});

/* Notificaciones push: el mensaje llega de Firebase con título, texto y la dirección que abre al tocarla */
self.addEventListener('push', (e) => {
  let p = {};
  try { p = e.data ? e.data.json() : {}; } catch (err) {}
  const d = p.data || p, n = p.notification || {};
  e.waitUntil(self.registration.showNotification(d.titulo || n.title || 'Nexus', Object.assign({
    body: d.cuerpo || n.body || '', icon: 'icon-192.png', badge: 'badge-96.png', data: { url: d.url || '' }
  }, d.tag ? { tag: d.tag, renotify: true } : {})));
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = new URL((e.notification.data && e.notification.data.url) || './', self.registration.scope).href;
  e.waitUntil(clients.matchAll({ type: 'window', includeUncontrolled: true }).then((l) => {
    const c = l.find((x) => x.url.startsWith(self.registration.scope));
    return c ? c.focus() : clients.openWindow(url);
  }));
});
