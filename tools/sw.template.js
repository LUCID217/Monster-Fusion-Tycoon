// Monster Fusion Tycoon service worker (brief 028, ADR 0011). GENERATED into dist/sw.js by
// tools/build-single.mjs from tools/sw.template.js: edit the template, never dist/sw.js.
//  - The page and the vinyl library (eggs, habitats, FX, icons) are precached on install.
//  - Creature pictures are cached the first time they're shown (cache first).
//  - The page itself is network first, so an update arrives as soon as the phone is online.
//  - Versioned by the build id: a new build replaces the old page cache and drops pictures that changed.
//  - Offline, a picture that was never shown gets a plain silhouette, never an error.
const BUILD = '__BUILD__';
const PAGE = '__PAGE__';
const PRECACHE = __PRECACHE__;
const ART_VERSIONS = __ART_VERSIONS__;
const SHELL = `mft-shell-${BUILD}`;
const ART = 'mft-art';
const SILHOUETTE = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><ellipse cx="50" cy="58" rx="30" ry="28" fill="#2A2238" opacity="0.18"/></svg>';

self.addEventListener('install', event => {
  event.waitUntil(caches.open(SHELL).then(c => c.addAll(PRECACHE)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) {
      if (name.startsWith('mft-shell-') && name !== SHELL) await caches.delete(name);
    }
    const art = await caches.open(ART);
    for (const req of await art.keys()) {
      const u = new URL(req.url);
      const key = u.pathname.split('/').pop().replace(/\.webp$/, '');
      if (ART_VERSIONS[key] !== u.searchParams.get('v')) await art.delete(req);
    }
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (req.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        const res = await fetch(req);
        if (res.ok) (await caches.open(SHELL)).put(PAGE, res.clone());
        return res;
      } catch {
        return (await caches.match(PAGE)) || (await caches.match('./')) || Response.error();
      }
    })());
    return;
  }
  if (url.pathname.includes('/assets/creatures/')) {
    event.respondWith((async () => {
      const art = await caches.open(ART);
      const hit = await art.match(req);
      if (hit) return hit;
      try {
        const res = await fetch(req);
        if (res.ok) art.put(req, res.clone());
        return res;
      } catch {
        return new Response(SILHOUETTE, { headers: { 'Content-Type': 'image/svg+xml' } });
      }
    })());
    return;
  }
  event.respondWith(caches.match(req).then(hit => hit || fetch(req)));
});
