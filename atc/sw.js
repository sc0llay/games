// Offline support for the hosted copy (GitHub Pages: .../atc/index.html, .../atc/geo/*.js, .../atc/sw.js, scope = this folder).
// index.html registers it only on http(s), never on file://. Strategy:
//   the page (navigations)  cache-first: instant and offline; a new release is picked up when VERSION changes
//   geo/<ID>.js packs       stale-while-revalidate: the cached pack is used at once and refreshed in the background
// BUMP VERSION ON EVERY RELEASE (the old caches are deleted on activate, and the new page is precached on install).
const VERSION = 'atc-v1';
const PAGE = VERSION + '-page', GEO = VERSION + '-geo';

self.addEventListener('install', e => {
  // best effort: the folder URL and the usual page names (whichever exist); no single 404 may fail the install
  e.waitUntil(caches.open(PAGE).then(c => Promise.all(['./', 'index.html', 'atc.html'].map(u =>
    fetch(u, { cache: 'reload' }).then(r => { if (r.ok) return c.put(u, r); }).catch(() => {})))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('atc-') && k !== PAGE && k !== GEO).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

function swr(req, name) {
  return caches.open(name).then(c => c.match(req).then(hit => {
    const net = fetch(req).then(r => { if (r.ok) c.put(req, r.clone()); return r; });
    if (hit) { net.catch(() => {}); return hit; }
    return net;
  }));
}

self.addEventListener('fetch', e => {
  const req = e.request, u = new URL(req.url);
  if (req.method !== 'GET' || u.origin !== self.location.origin) return;       // never touch the Esri tiles or anything cross-origin
  const dir = new URL('./', self.location.href).pathname;
  if (!u.pathname.startsWith(dir)) return;
  if (req.mode === 'navigate') {
    const key = new Request(u.origin + u.pathname);                              // ignore ?query / #hash
    e.respondWith(caches.open(PAGE).then(c => c.match(key).then(hit => hit || fetch(req).then(r => { if (r.ok) c.put(key, r.clone()); return r; })
      .catch(() => c.match(new URL('./', self.location.href).href).then(h => h || c.match(new URL('index.html', self.location.href).href)).then(h => h || c.match(new URL('atc.html', self.location.href).href))))));
  } else if (u.pathname.startsWith(dir + 'geo/') && u.pathname.endsWith('.js')) {
    e.respondWith(swr(req, GEO));
  }
});
