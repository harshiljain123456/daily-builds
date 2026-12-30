// Applylog web version: offline cache for the landing page and the tracker.
const CACHE = 'applylog-v1';
const ASSETS = ['./', 'index.html', 'landing.css', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png',
  'extension/board.html', 'extension/board.css', 'extension/board.js', 'extension/ui.css', 'extension/logic.js', 'extension/store.js',
  'extension/popup.html', 'extension/popup.css', 'extension/popup.js',
  'extension/icons/icon.svg', 'extension/icons/icon-32.png', 'extension/icons/icon-48.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith('applylog-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
// Network first (so updates arrive), falling back to the cache when offline.
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  e.respondWith(fetch(req).then(r => {
    if (r.ok && r.type === 'basic') { const copy = r.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
    return r;
  }).catch(() => caches.match(req, { ignoreSearch: true }).then(hit => hit || (req.mode === 'navigate' ? caches.match('extension/board.html') : Response.error()))));
});
