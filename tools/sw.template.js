// Monster Fusion Tycoon service worker (brief 028, ADR 0011). GENERATED into dist/sw.js by
// tools/build-single.mjs from tools/sw.template.js: edit the template, never dist/sw.js.
//  - The page and the vinyl library (eggs, habitats, FX, icons) are precached on install.
//  - Creature pictures are cached the first time they're shown (cache first).
//  - The page itself is network first, so an update arrives as soon as the phone is online. A server slower
//    than NAV_TIMEOUT_MS, or one answering an error, gets the cached page instead (brief 037). Only the
//    game page (scope root or PAGE, served as text/html) is ever stored as the page.
//  - Versioned by the build id: a new build replaces the old page cache and drops pictures that changed.
//  - A picture that can't be fetched (offline, signal gone) is answered with a network error (brief 039), so the
//    page sees the failure, keeps its loading shape and asks again later. The page draws every placeholder.
//  - A picture download with no end is given up after PICTURE_GIVE_UP_MS (brief 054, report 063 F1), as the page
//    gives it up: the page's cancel does not reach the worker's own request, which would keep its connection.
const BUILD = '__BUILD__';
const PAGE = '__PAGE__';
const PRECACHE = __PRECACHE__;
const ART_VERSIONS = __ART_VERSIONS__;
const SHELL = `mft-shell-${BUILD}`;
const ART = 'mft-art';
const NAV_TIMEOUT_MS = 3000; // wait this long for the page from the network before answering with the cached copy
const PICTURE_GIVE_UP_MS = __PICTURE_GIVE_UP_MS__ + 1000; // a second after the page's give-up (CONFIG.artDelivery.retryMs, its last wait), so the page's own give-up is what the page sees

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

// Offline, a Night painting never shown before: its precached Golden Dusk copy stands in, never an empty sky.
const dayTwin = path => caches.match(path.replace('-hi.webp', '.webp').replace(/\/(assets\/(?:ui|world))\/(?!day-)/, '/$1/day-'), { ignoreSearch: true });

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (req.mode === 'navigate') {
    // Brief 037 F4: only the game page is ever stored as the page. Any other navigation (a picture or sw.js
    // opened in its own tab) goes straight to the network.
    const scopePath = new URL(self.registration.scope).pathname;
    if (url.pathname !== scopePath && !url.pathname.endsWith('/' + PAGE)) return;
    // Brief 037 F3: network first, but a slow (NAV_TIMEOUT_MS) or failing server never hides a cached copy.
    // The network answer is still stored when it arrives, however late.
    const network = fetch(req);
    event.waitUntil(network.then(res => {
      if (!res.ok || !(res.headers.get('content-type') || '').startsWith('text/html')) return;
      const copy = res.clone();
      return caches.open(SHELL).then(c => c.put(PAGE, copy));
    }).catch(() => {}));
    event.respondWith((async () => {
      let timer;
      const late = new Promise(resolve => { timer = setTimeout(resolve, NAV_TIMEOUT_MS, 'late'); });
      const first = await Promise.race([network.catch(() => 'failed'), late]);
      clearTimeout(timer);
      // Report 059 F5: a redirect is followed too (navigations fetch with redirect 'manual', so it is opaque).
      if (first instanceof Response && (first.ok || first.type === 'opaqueredirect')) return first;
      const cached = (await caches.match(PAGE)) || (await caches.match('./'));
      if (cached) return cached;
      if (first === 'late') return network.catch(() => Response.error()); // nothing cached yet: keep waiting
      return first instanceof Response ? first : Response.error();
    })());
    return;
  }
  if (url.pathname.includes('/assets/creatures/')) {
    event.respondWith((async () => {
      const art = await caches.open(ART);
      const hit = await art.match(req);
      if (hit) return hit;
      // Brief 054: a download still going after PICTURE_GIVE_UP_MS is cancelled, which frees its connection (with
      // six hung on HTTP/1.1 no new request could go out). Cancelling one that has ended does nothing.
      const stop = new AbortController(), giveUp = setTimeout(() => stop.abort(), PICTURE_GIVE_UP_MS);
      try {
        const res = await fetch(req, { signal: stop.signal });
        if (res.ok) event.waitUntil(art.put(req, res.clone()).catch(() => {}).finally(() => clearTimeout(giveUp))); // brief 037 F9: the write lands; a full store is not an error
        else clearTimeout(giveUp);
        return res;
      } catch {
        clearTimeout(giveUp);
        return Response.error(); // brief 039 (report 053 F2): never a 200 stand-in, or the page would keep it
      }
    })());
    return;
  }
  if (url.pathname.endsWith('-hi.webp')) {
    // The sharp copy of an island painting: kept the first time it is shown (it goes with this build's page cache).
    // Offline before that, the precached original stands in, so an island is never left without its backdrop.
    event.respondWith((async () => {
      const hit = await caches.match(req);
      if (hit) return hit;
      const original = async () => (await caches.match(url.pathname.replace('-hi.webp', '.webp'), { ignoreSearch: true })) || dayTwin(url.pathname);
      try {
        const res = await fetch(req);
        if (!res.ok) return (await original()) || res;
        const copy = res.clone();
        event.waitUntil(caches.open(SHELL).then(c => c.put(req, copy)).catch(() => {}));
        return res;
      } catch { return (await original()) || Response.error(); }
    })());
    return;
  }
  // Night mode's paintings are not precached: kept the first time they are shown, so Night works offline from then on.
  event.respondWith(caches.match(req).then(hit => hit || fetch(req).then(res => {
    if (res.ok && /\/assets\/(ui|world)\/[^/]+\.webp$/.test(url.pathname)) { const copy = res.clone(); event.waitUntil(caches.open(SHELL).then(c => c.put(req, copy)).catch(() => {})); }
    return res;
  }, async () => (await dayTwin(url.pathname)) || Response.error())));
});
