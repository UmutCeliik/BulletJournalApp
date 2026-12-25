// Çevrimiçiyken hep yeni sürüm, çevrimdışıyken son görülen sürüm açılır.
const C = 'defter-3', FILES = ['./', 'style.css', 'app.js', 'core.js', 'store.js', 'manifest.webmanifest', 'simge-192.png', 'drive-koprusu.gs',
  ...['patrick-hand', 'caveat-brush'].flatMap(f => ['latin', 'latin-ext'].map(s => `yazi/${f}-${s}-400-normal.woff2`)),
  ...['bricolage-grotesque', 'hanken-grotesk'].flatMap(f => ['latin', 'latin-ext'].map(s => `yazi/${f}-${s}-wght-normal.woff2`))];
addEventListener('install', e => e.waitUntil(caches.open(C).then(c => c.addAll(FILES)).then(() => skipWaiting())));
addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith('defter-') && x !== C).map(x => caches.delete(x)))).then(() => clients.claim())));
addEventListener('notificationclick', e => { e.notification.close(); e.waitUntil(clients.matchAll({ type: 'window' }).then(l => l[0] ? l[0].focus() : clients.openWindow('./'))); });
addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then(r => { if (r.ok) { const k = r.clone(); e.waitUntil(caches.open(C).then(c => c.put(u.pathname, k))); } return r; })
    .catch(() => caches.match(u.pathname).then(r => r || (e.request.mode === 'navigate' ? caches.match('./') : Response.error()))));
});
