// COVENKIN Command Center service worker: makes the admin installable as an app.
// Always goes to the network first (so you never see stale data) and keeps a
// copy of the app shell for when you're briefly offline.
const CACHE = 'ck-admin-v3';
const SHELL = ['admin.html', 'config.js', 'site-content.js', 'legal-defaults.js', 'assets/logo-mark.png', 'assets/favicon-192.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).catch(() => {})); self.skipWaiting(); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k))))); self.clients.claim(); });
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  e.respondWith(fetch(req).then(res => {
    if (res.ok && SHELL.some(p => req.url.endsWith(p))) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
    return res;
  }).catch(() => caches.match(req, { ignoreSearch: true })));
});
