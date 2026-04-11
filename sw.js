const CACHE = 'protein-v3';
const SHELL = ['./index.html', './style.css', './app.js', './manifest.json', './sw.js', './icon.svg'];

// Install: cache app shell
self.addEventListener('install', e => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)));
});

// Activate: remove old caches
self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys().then(keys =>
      Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))
    )
  );
  self.clients.claim();
});

// Fetch: API requests always hit network; everything else served from cache
self.addEventListener('fetch', e => {
  if (e.request.url.includes('api.nal.usda.gov')) return; // network only

  e.respondWith(
    caches.match(e.request).then(cached => cached || fetch(e.request))
  );
});
