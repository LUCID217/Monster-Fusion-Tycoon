// Brief 028 follow-up: does the habitat screen redo creature art on every income tick?
//   NODE_PATH=<global node_modules> node tools/measure_rerender.cjs <url of the built game> [label] [trace.json]
// Phone viewport (390x844, 3x), CPU 4x slower. Six creatures on the Menagerie (3 in the starter habitat, 3 in
// the reserve pen). Over 10 s of ticks it counts: new creature art nodes (<image data-key>), creature picture
// requests, image decode events in a Chrome performance trace, and 50 ms samples where a card showed its
// silhouette instead of its picture (a visible flicker).
const { chromium } = require('playwright');
const url = process.argv[2], label = process.argv[3] || url, tracePath = process.argv[4];
const wait = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const skip = () => page.evaluate(() => { for (const s of ['#tut-skip', '#help-close']) document.querySelector(s)?.click(); });
  await page.goto(url); await page.waitForSelector('#tabs .tab'); await skip(); await wait(300);
  const mod = n => (new URL(url).pathname.endsWith('.html') || url.includes('netlify')) ? n : `/js/${n}.js`;
  await page.evaluate(async m => {
    const { S } = await import(m.state); const { makeBaseCreature } = await import(m.creature);
    const { placeCreature } = await import(m.economy); const { saveGame } = await import(m.save);
    const els = ['stone', 'frost', 'tide'];
    const made = els.map(element => makeBaseCreature({ element, rarity: 'common' }));
    for (const c of made) S.creatures[c.id] = c;
    placeCreature(made[0], S.habitatOrder[0]);
    saveGame();
  }, { state: mod('state'), creature: mod('creature'), economy: mod('economy'), save: mod('save') });
  await page.reload(); await page.waitForSelector('#tabs .tab'); await skip();
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  await wait(4000); // settle: everything on screen drawn once
  const cards = await page.$$eval('#tab-menagerie .creature-card', cs => cs.length);
  let requests = 0;
  page.on('request', r => { if (/\/assets\/(creatures|game)\//.test(r.url())) requests++; });
  await page.evaluate(() => {
    window.__m = { artNodes: 0, imgNodes: 0, blank: 0, samples: 0 };
    // "New" = an element never seen before (a node the fix moves into a rebuilt card is not new).
    const seen = new WeakSet(document.querySelectorAll('#main image[data-key], #main img'));
    new MutationObserver(list => {
      for (const rec of list) for (const n of rec.addedNodes) {
        if (n.nodeType !== 1) continue;
        for (const a of [n, ...n.querySelectorAll('image[data-key], img')]) {
          if (!a.matches('image[data-key], img') || seen.has(a)) continue;
          seen.add(a);
          if (a.matches('img')) window.__m.imgNodes++; else window.__m.artNodes++;
        }
      }
    }).observe(document.getElementById('main'), { childList: true, subtree: true });
    setInterval(() => {
      const arts = [...document.querySelectorAll('#tab-menagerie .creature-card .art, #tab-menagerie .creature-card [data-art-state]')];
      window.__m.samples++;
      window.__m.blank += arts.filter(a => !a.querySelector('image[data-key]')).length;
    }, 50);
  });
  if (tracePath) await browser.startTracing(page, { path: tracePath, categories: ['devtools.timeline', 'disabled-by-default-devtools.timeline'] });
  const t0 = Date.now();
  await wait(10000);
  const secs = (Date.now() - t0) / 1000;
  let decodes = null, paints = null;
  if (tracePath) {
    const buf = await browser.stopTracing();
    const ev = JSON.parse(buf.toString()).traceEvents || [];
    decodes = ev.filter(e => /Decode Image|ImageDecodeTask|Decode LazyPixelRef/.test(e.name) && e.ph !== 'E').length;
    paints = ev.filter(e => e.name === 'Paint').length;
  }
  const m = await page.evaluate(() => window.__m);
  const ticks = Math.round(secs);
  console.log(JSON.stringify({ label, cards, seconds: +secs.toFixed(1), ticks,
    newArtNodes: m.artNodes, newArtNodesPerSec: +(m.artNodes / secs).toFixed(1), newImgNodes: m.imgNodes,
    pictureRequests: requests, imageDecodeEvents: decodes, decodesPerSec: decodes == null ? null : +(decodes / secs).toFixed(1),
    paints, blankCardSamples: m.blank, samples: m.samples, errors }, null, 1));
  await browser.close();
})();
