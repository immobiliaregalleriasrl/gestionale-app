// Galleria OS - service worker: cache dei soli file statici (mai i dati)
const CACHE = 'gos-static-v42';
const ASSETS = ['./','index.html','style.css','fonts.css','app.js','config.js','vendor/supabase.js','vendor/three-bundle.js','vendor/three-r128.min.js','assets/logo.png','assets/mark.png','assets/icon.png','manifest.webmanifest',
  'assets/fonts/eb-garamond-latin-400-normal.woff2','assets/fonts/eb-garamond-latin-500-normal.woff2','assets/fonts/eb-garamond-latin-400-italic.woff2',
  'assets/fonts/geist-sans-latin-300-normal.woff2','assets/fonts/geist-sans-latin-400-normal.woff2','assets/fonts/geist-sans-latin-500-normal.woff2','assets/fonts/geist-sans-latin-600-normal.woff2',
  'assets/fonts/geist-mono-latin-400-normal.woff2','assets/fonts/geist-mono-latin-500-normal.woff2'];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('push', e => {
  let d = { title: 'Galleria OS', body: '' };
  try { d = e.data.json(); } catch { if (e.data) d.body = e.data.text(); }
  e.waitUntil(self.registration.showNotification(d.title || 'Galleria OS', {
    body: d.body || '', icon: 'assets/icon.png', badge: 'assets/icon.png', tag: d.tag || undefined, data: { url: d.url || './' }
  }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const dest = (e.notification.data && e.notification.data.url) || './';
  e.waitUntil(clients.matchAll({ type: 'window', includeUncontrolled: true }).then(ws => {
    for (const w of ws) {
      if (w.url.startsWith(self.registration.scope)) { w.postMessage({ vai: dest }); return w.focus(); }
    }
    return clients.openWindow(dest);
  }));
});
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (url.origin !== location.origin || e.request.method !== 'GET') return; // i dati Supabase non passano mai dalla cache
  if (url.pathname.startsWith('/riservato') || url.pathname.startsWith('/.netlify/')) return; // i contenuti riservati non si conservano mai sul dispositivo
  e.respondWith(
    fetch(e.request).then(r => {
      const copy = r.clone();
      caches.open(CACHE).then(c => c.put(e.request, copy));
      return r;
    }).catch(() => caches.match(e.request))
  );
});
