// Twin service worker: works offline. App files are network-first (so updates show up
// straight away when online) with the cache as the offline fallback; fonts are cache-first.
const CACHE = 'twin-v1';
const CORE = [
  './', 'index.html', 'manifest.webmanifest', 'css/twin.css',
  'js/main.js', 'js/util.js', 'js/db.js', 'js/store.js', 'js/core.js', 'js/icons.js', 'js/wallpapers.js',
  'js/lock.js', 'js/home.js', 'js/shade.js', 'js/wm.js', 'js/editor.js', 'js/setup.js',
  'js/apps/settings.js', 'js/apps/notes.js', 'js/apps/calculator.js', 'js/apps/clock.js',
  'js/apps/photos.js', 'js/apps/camera.js', 'js/apps/calendar.js',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/maskable-512.png', 'icons/apple-touch-icon.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(CORE)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
    e.respondWith(caches.open(CACHE).then(async (c) => {
      const hit = await c.match(req);
      if (hit) return hit;
      const res = await fetch(req);
      if (res.ok || res.type === 'opaque') c.put(req, res.clone());
      return res;
    }));
    return;
  }
  if (url.origin !== location.origin) return;
  e.respondWith(fetch(req).then((res) => {
    if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
    return res;
  }).catch(async () => {
    const hit = await caches.match(req, { ignoreSearch: true });
    if (hit) return hit;
    if (req.mode === 'navigate') return caches.match('index.html');
    return Response.error();
  }));
});
