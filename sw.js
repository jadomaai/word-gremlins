const CACHE = 'wordgremlins-v10';
const ASSETS = ['./', './index.html', './glowup.html', './style.css', './words.js', './app.js', './manifest.webmanifest',
  './icons/icon.svg', './icons/icon-192.png', './icons/icon-512.png', './icons/maskable-512.png', './icons/apple-touch-icon.png'];
// cache: 'reload' makes every file come fresh from the server, never from the browser's own short-term cache.
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS.map(u => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
// The app's own files: network first (so an update shows straight away), saved copy when offline.
// Files from other sites (fonts): saved copy first.
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  if (url.origin === location.origin) {
    e.respondWith(caches.open(CACHE).then(c => fetch(e.request.url, { cache: 'no-cache' })
      .then(r => { if (r && r.ok) c.put(e.request, r.clone()); return r; })
      .catch(() => c.match(e.request, { ignoreSearch: true }).then(hit => hit || c.match('./index.html')))));
  } else {
    e.respondWith(caches.open(CACHE).then(async c => (await c.match(e.request)) || fetch(e.request).then(r => { if (r && r.ok) c.put(e.request, r.clone()); return r; })));
  }
});
