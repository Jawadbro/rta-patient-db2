/* RTA patient database — app shell cache.
   Only the static page shell (HTML, manifest, icon) and the web font are
   cached. Patient records are fetched live from NocoDB through /api/records
   and are never stored in the cache. */
const SHELL = 'rta-shell-v6';
const FONTS = 'rta-fonts-v1';
const ASSETS = ['/', '/index.html', '/manifest.webmanifest', '/icon.svg'];

self.addEventListener('install', e => {
  e.waitUntil(
    caches.open(SHELL)
      .then(c => c.addAll(ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(
        keys.filter(k => k !== SHELL && k !== FONTS).map(k => caches.delete(k))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);

  // Never cache patient data or API responses.
  if (url.pathname.startsWith('/api/')) return;

  // Pages: try the network first (with a short timeout) so a new deployment
  // shows up on the first load, but fall back to the cached shell quickly when
  // the connection is slow or unavailable.
  if (req.mode === 'navigate') {
    const refresh = fetch(req)
      .then(async r => {
        if (r.ok) {
          const c = await caches.open(SHELL);
          await c.put('/index.html', r.clone());
        }
        return r;
      })
      .catch(() => null);
    e.waitUntil(refresh);

    e.respondWith((async () => {
      const c = await caches.open(SHELL);
      const hitP = c.match('/index.html').then(h => h || c.match(req)).then(h => h || c.match('/'));
      const timeout = new Promise(res => setTimeout(() => res(null), 2500));
      const fresh = await Promise.race([refresh, timeout]);
      if (fresh && fresh.ok) return fresh;
      const hit = await hitP;
      if (hit) return hit;
      const r = await refresh;
      return r || Response.error();
    })());
    return;
  }

  // The web font is optional, but cache it so the page keeps its look offline.
  if (/^fonts\.(googleapis|gstatic)\.com$/.test(url.hostname)) {
    e.respondWith((async () => {
      const c = await caches.open(FONTS);
      const hit = await c.match(req);
      if (hit) return hit;
      try {
        const r = await fetch(req);
        if (r && (r.ok || r.type === 'opaque')) c.put(req, r.clone());
        return r;
      } catch {
        return hit || Response.error();
      }
    })());
    return;
  }

  if (url.origin !== location.origin) return;

  // Other local assets: cache first, then fill the cache from the network.
  e.respondWith((async () => {
    const hit = await caches.match(req);
    if (hit) return hit;
    try {
      const r = await fetch(req);
      if (r && r.ok) {
        const c = await caches.open(SHELL);
        c.put(req, r.clone());
      }
      return r;
    } catch {
      return Response.error();
    }
  })());
});
