// Brief 028: phone delivery measurements for a deployed build (a Lighthouse-style check, done with Playwright + CDP).
//   NODE_PATH=<global node_modules> node tools/measure_delivery.cjs <url> [label]
// Prints JSON:
//  - firstLoad: same-origin bytes transferred and times on a throttled mobile profile (Lighthouse "slow 4G":
//    1.6 Mbps down, 750 kbps up, 562.5 ms RTT, CPU 4x slower), fresh browser, no cache.
//  - dex: JS heap after opening every element tab of a Dex with all 125 species discovered, plus the pictures the
//    page decoded (count x width x height x 4 bytes, read from the image files themselves).
//  - offline: after a first play (Menagerie and Dex), the phone goes offline and reloads.
const { chromium } = require('playwright');

const url = process.argv[2];
const label = process.argv[3] || url;
const sameOrigin = u => { try { return new URL(u).origin === new URL(url).origin; } catch { return false; } };
const wait = ms => new Promise(r => setTimeout(r, ms));

async function newPage(browser) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error' && !/netlify/i.test(m.location()?.url || '')) errors.push(m.text()); });
  return { ctx, page, errors };
}

async function skipIntro(page) {
  await page.evaluate(() => { for (const s of ['#tut-skip', '#help-close']) document.querySelector(s)?.click(); });
  await wait(300);
}

async function firstLoad(browser) {
  const { ctx, page, errors } = await newPage(browser);
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
  await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 562.5, downloadThroughput: 1638400 / 8, uploadThroughput: 750000 / 8 });
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  const reqs = new Map(); let bytes = 0, count = 0, biggest = 0;
  cdp.on('Network.requestWillBeSent', e => reqs.set(e.requestId, e.request.url));
  cdp.on('Network.loadingFinished', e => {
    const u = reqs.get(e.requestId);
    if (u && sameOrigin(u)) { bytes += e.encodedDataLength; count++; biggest = Math.max(biggest, e.encodedDataLength); }
  });
  const t0 = Date.now();
  await page.goto(url, { waitUntil: 'commit', timeout: 300000 });
  await page.waitForSelector('#tabs .tab', { timeout: 300000 });
  const shell = Date.now() - t0;
  await page.waitForSelector('#tab-menagerie image[data-key]', { state: 'attached', timeout: 300000 });
  const playable = Date.now() - t0;
  await page.waitForLoadState('load', { timeout: 300000 });
  const loaded = Date.now() - t0;
  await page.waitForLoadState('networkidle', { timeout: 300000 }).catch(() => {});
  await wait(1500);
  const settled = Date.now() - t0;
  await ctx.close();
  return { sameOriginBytes: bytes, requests: count, biggestRequest: biggest, msToShell: shell, msToFirstCreature: playable, msToLoadEvent: loaded, msToNetworkIdle: settled, errors };
}

async function dex(browser) {
  const { ctx, page, errors } = await newPage(browser);
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Performance.enable');
  await page.goto(url); await page.waitForSelector('#tabs .tab'); await skipIntro(page);
  // Discover all 125 species (teens, so the biggest pictures), the game's own way, then reload with that save.
  await page.evaluate(async () => {
    const C = await import('config'); const { makeBaseCreature } = await import('creature');
    const { registerDiscovery } = await import('fusion'); const { saveGame } = await import('save');
    let seed = 1;
    for (const element of C.ELEMENT_CYCLE) for (const type of C.TYPE_KEYS) for (const cls of C.CLASS_KEYS)
      registerDiscovery({ ...makeBaseCreature({ element, seed: seed++ }), type, cls, tier: 7 });
    saveGame();
  });
  await page.reload(); await page.waitForSelector('#tabs .tab'); await skipIntro(page);
  const heap = async () => { await cdp.send('HeapProfiler.collectGarbage').catch(() => {}); const m = (await cdp.send('Performance.getMetrics')).metrics; return Object.fromEntries(m.filter(x => /JSHeapUsedSize|Nodes/.test(x.name)).map(x => [x.name, x.value])); };
  const before = await heap();
  await page.evaluate(() => [...document.querySelectorAll('#tabs .tab')].find(t => t.dataset.tab === 'collection')?.click());
  await wait(1500);
  const tabs = await page.$$eval('#tab-collection [data-el], #tab-collection .dex-el, #tab-collection button', bs => bs.length);
  // Visit every element tab of the Dex (the buttons that name an element), scrolling each to the bottom.
  const elButtons = await page.evaluate(() => [...document.querySelectorAll('#tab-collection button')]
    .filter(b => /Ember|Stone|Frost|Tide|Grove/.test(b.textContent)).map((b, i) => i));
  for (const i of elButtons) {
    await page.evaluate(i => [...document.querySelectorAll('#tab-collection button')].filter(b => /Ember|Stone|Frost|Tide|Grove/.test(b.textContent))[i]?.click(), i);
    await wait(800);
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight)); await wait(800);
    await page.evaluate(() => window.scrollTo(0, 0)); await wait(300);
  }
  const after = await heap();
  // Pictures on screen right now, and how many bytes they take decoded.
  const pics = await page.evaluate(async () => {
    const hrefs = [...document.querySelectorAll('#tab-collection image[data-key]')].map(i => i.getAttribute('href'));
    let px = 0;
    for (const h of hrefs) {
      const im = new Image(); im.src = h; await im.decode().catch(() => {}); px += im.naturalWidth * im.naturalHeight;
    }
    return { onScreen: hrefs.length, decodedBytes: px * 4, sample: (hrefs[0] || '').slice(0, 60) };
  });
  await ctx.close();
  return { heapBeforeDex: before, heapAfterAllDexTabs: after, elementTabsVisited: elButtons.length, buttons: tabs, pictures: pics, errors };
}

async function offline(browser) {
  const { ctx, page, errors } = await newPage(browser);
  await page.goto(url); await page.waitForSelector('#tabs .tab'); await skipIntro(page);
  const sw = await page.evaluate(async () => {
    if (!('serviceWorker' in navigator)) return 'unsupported';
    const reg = await Promise.race([navigator.serviceWorker.ready, new Promise(r => setTimeout(() => r(null), 15000))]);
    return reg ? 'ready' : 'none';
  });
  await page.reload(); await page.waitForSelector('#tabs .tab'); await skipIntro(page); // now controlled by the worker
  for (const tab of ['collection', 'den', 'menagerie']) {
    await page.evaluate(t => [...document.querySelectorAll('#tabs .tab')].find(x => x.dataset.tab === t)?.click(), tab);
    await wait(1200);
  }
  const shownOnline = await page.$$eval('image[data-key]', is => is.length);
  await ctx.setOffline(true);
  let ok = false, note = '';
  try { await page.reload({ timeout: 20000 }); await page.waitForSelector('#tabs .tab', { timeout: 20000 }); ok = true; }
  catch (e) { note = e.message.split('\n')[0]; }
  let res = {};
  if (ok) {
    await skipIntro(page); await wait(1500);
    res = await page.evaluate(async () => {
      const hrefs = [...document.querySelectorAll('image[data-key]')].map(i => i.getAttribute('href'));
      let cached = 0;
      for (const h of hrefs) if (await caches.match(new URL(h, location.href).href)) cached++;
      // A picture never shown before: the worker answers offline with a network error (brief 039); the page draws the no-signal shape.
      const r = await fetch(new URL('assets/creatures/256/hybrid_avian_wyrm_trickster_grove.webp?v=test', location.href)).catch(e => null);
      return { picturesOnScreen: hrefs.length, fromCache: cached, controlled: !!navigator.serviceWorker?.controller,
        neverShownOffline: r ? `${r.status} ${r.headers.get('content-type')}` : 'network error' };
    });
  }
  await ctx.close();
  return { serviceWorker: sw, picturesShownOnline: shownOnline, reloadOffline: ok, note, ...res, errors };
}

(async () => {
  const browser = await chromium.launch();
  const out = { label, url, firstLoad: await firstLoad(browser), dex: await dex(browser), offline: await offline(browser) };
  console.log(JSON.stringify(out, null, 1));
  await browser.close();
})();
