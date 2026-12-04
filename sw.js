const VERSION = 'nexus-v121';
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

  // La app: primero internet (para recibir correcciones). Si no hay conexión, o tarda más de 3 s, se abre la copia guardada
  // y la descarga sigue en segundo plano para dejar lista la versión nueva en la próxima apertura.
  if (req.mode === 'navigate' || new URL(req.url).origin === location.origin) {
    const guardada = () => caches.match(req).then((r) => r || (req.mode === 'navigate' ? caches.match('./index.html') : undefined));
    const red = fetch(req).then((r) => {
      if (r && r.ok) { const copia = r.clone(); caches.open(VERSION).then((c) => c.put(req, copia)); }
      return r;
    });
    e.waitUntil(red.catch(() => {}));
    e.respondWith((async () => {
      if (self.navigator.onLine === false) { const g = await guardada(); if (g) return g; }
      const tarde = new Promise((res) => setTimeout(async () => res(await guardada()), 3000));
      try {
        const r = await Promise.race([red, tarde]);
        if (r) return r;
        return await red;
      } catch (err) {
        return (await guardada()) || Response.error();
      }
    })());
    return;
  }

  // Tipografías y otros recursos externos: copia guardada primero.
  e.respondWith(
    caches.match(req).then((hit) => hit || fetch(req).then((r) => {
      const copia = r.clone(); caches.open(VERSION).then((c) => c.put(req, copia)); return r;
    }))
  );
});

/* Notificaciones push: el mensaje llega de Firebase con título, texto y las direcciones que abre al tocarla.
   url abre la pantalla exacta; hecha (solo en tareas) abre la app y la marca como hecha. */
self.addEventListener('push', (e) => {
  let p = {};
  try { p = e.data ? e.data.json() : {}; } catch (err) {}
  const d = p.data || p, n = p.notification || {};
  const opciones = {
    body: d.cuerpo || n.body || '', icon: new URL('icon-192.png', self.registration.scope).href, badge: new URL('badge-96.png', self.registration.scope).href, data: { url: d.url || '', hecha: d.hecha || '' }
  };
  if (d.tag) { opciones.tag = d.tag; opciones.renotify = true; }
  if (d.hecha) opciones.actions = [{ action: 'abrir', title: 'Abrir tarea' }, { action: 'hecha', title: 'Marcar hecha' }];
  e.waitUntil(self.registration.showNotification(d.titulo || n.title || 'Nexus', opciones));
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const datos = e.notification.data || {};
  const destino = e.action === 'hecha' && datos.hecha ? datos.hecha : datos.url;
  const url = new URL(destino || './', self.registration.scope).href;
  e.waitUntil(clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (l) => {
    const c = l.find((x) => x.url.startsWith(self.registration.scope));
    if (!c) return clients.openWindow(url);
    const ventana = await c.focus().catch(() => c);
    try { await (ventana || c).navigate(url); } catch (err) { /* un cliente sin control no se puede redirigir: queda enfocado */ }
  }));
});
