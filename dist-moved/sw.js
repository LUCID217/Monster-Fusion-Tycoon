// Monster Fusion Tycoon service worker KILL SWITCH (brief 038, ADR 0012). Recovery only.
// `node tools/build-single.mjs --kill-sw` writes this file, unchanged, as dist/sw.js and stamps the page so it
// never registers a worker. Deployed at the same /sw.js URL, it reaches every phone that has the worker: the
// browser checks sw.js on each visit without asking the old worker. Once it runs it
//  - takes over at once (skipWaiting),
//  - deletes every cache the game made (names starting with "mft-"),
//  - unregisters itself, so no worker is left on the phone,
//  - reloads every open game tab, which then loads straight from the network.
// It has no fetch handler, so it never answers a request itself. Deploying it costs one production deploy and
// needs Eugene's approval (CLAUDE.md). A later normal build registers the worker again.

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) {
      if (name.startsWith('mft-')) await caches.delete(name);
    }
    await self.registration.unregister();
    for (const client of await self.clients.matchAll({ type: 'window' })) {
      try { await client.navigate(client.url); } catch { /* a tab that can't be reloaded picks up the change on its next visit */ }
    }
  })());
});
