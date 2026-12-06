// Review 063 probe (review_harness_063.cjs plus the `holdprobe` scenario: picture requests counted in the page as well as at the server,
// and timed snapshots after the hung connections close). To run it on 127.0.0.1 instead of localhost, change the base address in serve().
// Review 063 harness: report 059's harness, unchanged scenarios, plus `holdforever` (a download that never ends).
// Report only: reads the repo, writes nothing into it.
//   NODE_PATH=$(npm root -g) node review_harness_063.cjs <repo-root> <scenario> [out-dir]
//   holdforever:<worker|noworker>: picture requests are never answered and the sockets stay open (a connection that
//   is dead but that neither end has closed). Then new requests are answered while the old ones stay held; then the
//   held sockets are closed.
//   cutbody:<worker|noworker>: a picture's headers and half its bytes arrive, then the socket is closed (a signal
//   that drops mid-download). Then the server answers normally. Also reads mft-art for cut-short entries.
// Scenarios: stall:<worker|noworker>:<stallfail|stallok>   exhausted:<worker|noworker>   control:noworker
//            notfound:<worker|noworker>   redirect   bodystall
// Serves the source build (repo root) or the shipped build (dist/, like Netlify: `/` rewrite, the rules in
// dist/_headers, ETag/304) from a local server whose creature-picture behaviour can be switched while the page is open:
//   ok | fail (socket closed at once) | stallfail (held stallMs, then socket closed) | stallok (held stallMs, then sent)
//   | notfound (404 carrying the /assets/* Cache-Control, which is how the live preview answers a missing file)
// Run one scenario at a time: two Chromium runs at once on this PC gave page-load timeouts.
const { createServer } = require('node:http');
const { readFileSync, existsSync, statSync, writeFileSync, mkdirSync } = require('node:fs');
const { join, extname, resolve } = require('node:path');
const { createHash } = require('node:crypto');
const { chromium } = require('playwright');

const ROOT = resolve(process.argv[2]), SCEN = process.argv[3], OUT = process.argv[4] || '.';
mkdirSync(OUT, { recursive: true });
const DIST = join(ROOT, 'dist'), PAGE = 'monster-fusion-tycoon.html';
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml' };
const OK = ['200', '304', 'stall+200'];

function headerRules() {
  const rules = [];
  for (const line of readFileSync(join(DIST, '_headers'), 'utf8').split('\n')) {
    if (!line.trim()) continue;
    if (!/^\s/.test(line)) { rules.push({ path: line.trim(), cc: null }); continue; }
    const m = /^\s+Cache-Control:\s*(.*)$/i.exec(line);
    if (m && rules.length) rules.at(-1).cc = m[1].trim();
  }
  return rules;
}

async function serve(shipped) {
  const rules = shipped ? headerRules() : [];
  const st = { pic: 'ok', stallMs: 6000, pending: 0, log: [], redirectTo: null, pageBodyStallMs: 0, pageMarker: null, noSw: false, heldSockets: [] };
  const srv = createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    let p = decodeURIComponent(u.pathname);
    const rule = rules.find(r => r.path.endsWith('*') ? p.startsWith(r.path.slice(0, -1)) : p === r.path);
    const cc = shipped ? (rule?.cc || 'public, max-age=0, must-revalidate') : null;
    if (p === '/') p = shipped ? '/' + PAGE : '/index.html';
    const isPage = p === '/' + PAGE || p === '/index.html';
    const isPic = p.startsWith('/assets/creatures/');
    const entry = { t: Date.now(), url: req.url, how: '' };
    st.log.push(entry);
    const file = join(shipped ? DIST : ROOT, p);
    const picMode = isPic ? st.pic : 'ok';
    if (p === '/sw.js' && st.noSw) { entry.how = '404'; res.writeHead(404); res.end(); return; }
    if (isPage && st.redirectTo) { entry.how = '302'; res.writeHead(302, { location: st.redirectTo }); res.end(); return; }
    if (p === '/moved.html') { entry.how = '200'; res.writeHead(200, { 'content-type': 'text/html' }); res.end('<!doctype html><title>moved</title><h1 id="moved">MOVED</h1>'); return; }
    if (picMode === 'hold') { entry.how = 'held'; st.heldSockets.push(req.socket); return; }
    if (picMode === 'fail') { entry.how = 'closed'; req.socket.destroy(); return; }
    if (picMode === 'stallfail') { entry.how = 'stall+closed'; st.pending++; setTimeout(() => { st.pending--; req.socket.destroy(); }, st.stallMs); return; }
    if (picMode === 'notfound') { entry.how = '404'; res.writeHead(404, { 'content-type': 'text/html; charset=utf-8', ...(cc ? { 'cache-control': cc } : {}) }); res.end('<h1>Page not found</h1>'); return; }
    if (!file.startsWith(shipped ? DIST : ROOT) || !existsSync(file) || !statSync(file).isFile()) { entry.how = '404'; res.writeHead(404); res.end(); return; }
    let body = readFileSync(file);
    if (isPage && st.pageMarker) body = Buffer.from(body.toString('utf8').replace('<body', `<!--build ${st.pageMarker}--><body`));
    const etag = `"${createHash('sha1').update(body).digest('hex').slice(0, 16)}"`;
    const h = { 'content-type': MIME[extname(file)] || 'application/octet-stream', etag, ...(cc ? { 'cache-control': cc } : {}) };
    const send = () => {
      if (req.headers['if-none-match'] === etag) { entry.how = '304'; res.writeHead(304, h); res.end(); return; }
      entry.how = entry.how === 'stall' ? 'stall+200' : '200';
      if (isPage && st.pageBodyStallMs) { // headers and the first 2 KB at once, the rest late
        res.writeHead(200, { ...h, 'content-length': body.length });
        res.write(body.subarray(0, 2000));
        setTimeout(() => res.end(body.subarray(2000)), st.pageBodyStallMs);
        return;
      }
      res.writeHead(200, h); res.end(body);
    };
    if (picMode === 'cutbody') { // headers and half the bytes, then the connection drops
      entry.how = 'cut';
      res.writeHead(200, { ...h, 'content-length': body.length });
      res.write(body.subarray(0, Math.floor(body.length / 2)));
      setTimeout(() => req.socket.destroy(), 300);
      return;
    }
    if (picMode === 'stallok') { entry.how = 'stall'; st.pending++; setTimeout(() => { st.pending--; send(); }, st.stallMs); return; }
    send();
  });
  await new Promise(r => srv.listen(0, r));
  return { st, base: `http://localhost:${srv.address().port}/`, stop: () => { srv.closeAllConnections?.(); srv.close(); } };
}

const mod = (shipped, name) => shipped ? name : `/js/${name}.js`;
async function boot(page) {
  await page.waitForSelector('#tabs .tab', { timeout: 30000 });
  await page.waitForTimeout(300);
  for (const sel of ['#help-close', '#tut-skip']) { const el = await page.$(sel); if (el) { await el.click().catch(() => {}); await page.waitForTimeout(100); } }
}
async function open(browser, base) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3 });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(base, { waitUntil: 'commit' });
  await boot(page);
  return { ctx, page, errors };
}
const reload = async page => { await page.reload({ waitUntil: 'commit' }); await boot(page); };
/** Report 049's seeded save: 4 habitats, 16 creatures (12 placed). */
async function seed(page, shipped, seedBase) {
  await page.evaluate(async ({ m, seedBase }) => {
    const { S } = await import(m.state); const { makeBaseCreature } = await import(m.creature);
    const { placeCreature, buyHabitat } = await import(m.economy); const { saveGame } = await import(m.save);
    const { registerDiscovery } = await import(m.fusion);
    S.resources.coins = 1e9;
    for (const b of ['volcanic', 'tundra', 'reef']) buyHabitat(b);
    S.resources.coins = 5e5;
    const els = ['ember', 'stone', 'frost', 'tide', 'grove'], rar = ['common', 'uncommon', 'rare', 'common'];
    for (let i = 0; i < 16; i++) {
      const c = makeBaseCreature({ element: els[i % 5], rarity: rar[i % 4], seed: seedBase + i * 7919 });
      S.creatures[c.id] = c; registerDiscovery(c);
      if (i < 12) placeCreature(c, S.habitatOrder[i % S.habitatOrder.length]); else c.habitatId = null;
    }
    S.tutorial.done = true; if (S.battle?.tour) S.battle.tour.done = true;
    saveGame();
  }, { m: Object.fromEntries(['state', 'creature', 'economy', 'save', 'fusion'].map(n => [n, mod(shipped, n)])), seedBase });
}
/** Every creature art box on the active screen, with the page's own clock (ms since this page load started). */
const boxes = page => page.evaluate(() => ({ pageMs: Math.round(performance.now()), list: [...document.querySelectorAll('#main .panel.active .creature-card .art')].map(el => {
  const r = el.getBoundingClientRect(), im = el.querySelector('image[data-key]');
  return { onScreen: r.width > 0 && r.bottom > 0 && r.top < innerHeight, state: el.dataset.artState, loading: el.classList.contains('art-loading'),
    nosignal: el.classList.contains('art-nosignal'), image: !!im, href: im ? im.getAttribute('href') : null };
}) }));
/** What the screen holds, and how many of its <image> nodes point at a picture the server has never sent. */
function look(st, b) {
  const sent = new Set(st.log.filter(e => OK.includes(e.how)).map(e => e.url.slice(1)));
  const l = b.list, dead = l.filter(x => x.image && !sent.has(x.href));
  return { pageMs: b.pageMs, boxes: l.length, onScreen: l.filter(x => x.onScreen).length, loadingShape: l.filter(x => x.loading).length, noSignal: l.filter(x => x.nosignal).length,
    imageNodes: l.filter(x => x.image).length, drawnOnScreen: l.filter(x => x.onScreen && x.image && !x.loading && sent.has(x.href)).length, imageNodesNeverSent: dead.length, onScreenNeverSent: dead.filter(x => x.onScreen).length,
    ...(dead.length ? { neverSentExample: dead.slice(0, 2).map(x => x.href.split('/').pop().split('?')[0] + ' <- server answered: ' + (st.log.filter(e => e.url.slice(1) === x.href).map(e => e.how).join(',') || 'never asked')) } : {}) };
}
const picReqs = (st, since) => st.log.filter(e => e.t >= since && e.url.startsWith('/assets/creatures/')).length;
const settle = async st => { for (let quiet = 0; quiet < 3;) { await new Promise(r => setTimeout(r, 500)); quiet = st.pending ? 0 : quiet + 1; } };
async function swControlled(page) {
  return page.evaluate(async () => {
    const reg = await Promise.race([navigator.serviceWorker.ready, new Promise(r => setTimeout(() => r(null), 15000))]);
    for (let i = 0; reg && i < 100 && !navigator.serviceWorker.controller; i++) await new Promise(r => setTimeout(r, 100));
    return !!navigator.serviceWorker.controller;
  });
}
async function tabs(page, list) {
  for (const t of list) { await page.click(`#tabs .tab[data-tab="${t}"]`); await page.waitForTimeout(400); }
}
/** Live <div class="art"> elements no longer in the page, after a forced GC. */
async function detachedArt(cdp) {
  await cdp.send('HeapProfiler.collectGarbage');
  const proto = await cdp.send('Runtime.evaluate', { expression: 'HTMLDivElement.prototype' });
  const objs = await cdp.send('Runtime.queryObjects', { prototypeObjectId: proto.result.objectId });
  const r = await cdp.send('Runtime.callFunctionOn', { objectId: objs.objects.objectId, returnByValue: true,
    functionDeclaration: 'function(){ return this.filter(e => !e.isConnected && e.classList.contains("art")).length; }' });
  await cdp.send('Runtime.releaseObject', { objectId: objs.objects.objectId }).catch(() => {});
  return r.result.value;
}

const SCENARIOS = {
  // A picture download that hangs past decodeTimeoutMs (3 s) and then fails (stallfail) or arrives (stallok).
  async stall(browser, shipped, mode) {
    const { st, base, stop } = await serve(shipped);
    const o = await open(browser, base);
    const tag = `stall-${mode}-${shipped ? 'worker' : 'noworker'}`;
    const out = { scenario: tag };
    try {
      if (shipped) out.workerControls = await swControlled(o.page);
      await seed(o.page, shipped, 424200); // 16 creatures this browser has never shown
      st.pic = mode; st.stallMs = 6000;
      await reload(o.page);
      const ms = await o.page.evaluate(() => performance.now());
      await o.page.waitForTimeout(Math.max(0, 4500 - ms)); // past the 3 s decode timeout, before the first held request ends
      out.duringStall = look(st, await boxes(o.page));
      await o.page.screenshot({ path: join(OUT, `${tag}-1-during-stall.png`) });
      await settle(st); // every held request has ended (closed or sent); none is waiting
      await o.page.waitForTimeout(1000);
      out.afterStallEnded = look(st, await boxes(o.page));
      st.pic = 'ok'; // the signal is back
      const tBack = Date.now();
      out.navigatorOnLine = await o.page.evaluate(() => navigator.onLine);
      await o.page.waitForTimeout(12000); // 12 income ticks, nothing else
      out.signalBack12sTicksOnly = { ...look(st, await boxes(o.page)), pictureRequestsSinceBack: picReqs(st, tBack) };
      await o.page.screenshot({ path: join(OUT, `${tag}-2-signal-back-12s.png`) });
      await tabs(o.page, ['den', 'menagerie', 'ring', 'menagerie']);
      await o.page.waitForTimeout(16000); // past every retry wait (2 + 5 + 15 s)
      out.signalBack30sAnd4TabSwitches = { ...look(st, await boxes(o.page)), pictureRequestsSinceBack: picReqs(st, tBack) };
      await o.page.screenshot({ path: join(OUT, `${tag}-3-signal-back-30s.png`) });
      await reload(o.page); await o.page.waitForTimeout(2500);
      out.afterReload = look(st, await boxes(o.page));
      out.consoleErrors = [...new Set(o.errors.map(e => e.slice(0, 70)))].slice(0, 3);
    } finally { await o.ctx.close(); stop(); }
    return out;
  },
  // A picture download that never ends: no bytes, no close. Then the signal is back for new requests only.
  async holdforever(browser, shipped) {
    const { st, base, stop } = await serve(shipped);
    const o = await open(browser, base);
    const out = { scenario: `holdforever-${shipped ? 'worker' : 'noworker'}` };
    try {
      if (shipped) out.workerControls = await swControlled(o.page);
      await seed(o.page, shipped, 868600);
      st.pic = 'hold';
      await reload(o.page);
      const cdp = await o.ctx.newCDPSession(o.page);
      const ms = await o.page.evaluate(() => performance.now());
      await o.page.waitForTimeout(Math.max(0, 4500 - ms));
      out.at4s = { ...look(st, await boxes(o.page)), held: st.heldSockets.length };
      out.detachedArtBoxes = {};
      let waited = 5;
      for (const s of [10, 30, 60, 120]) { await o.page.waitForTimeout((s - waited) * 1000); waited = s; out.detachedArtBoxes[`at${s}s`] = await detachedArt(cdp); }
      out.at120s = { ...look(st, await boxes(o.page)), held: st.heldSockets.length };
      st.pic = 'ok'; // the signal is back for NEW requests; the held ones are still open and silent
      const tBack = Date.now();
      await o.page.waitForTimeout(20000);
      out.signalBack20sTicksOnly = { ...look(st, await boxes(o.page)), pictureRequestsSinceBack: picReqs(st, tBack) };
      await tabs(o.page, ['den', 'menagerie', 'ring', 'menagerie']);
      await o.page.evaluate(() => { document.dispatchEvent(new Event('visibilitychange')); window.dispatchEvent(new Event('online')); });
      await o.page.waitForTimeout(18000);
      out.signalBack40sTabSwitchesShownAgainOnline = { ...look(st, await boxes(o.page)), pictureRequestsSinceBack: picReqs(st, tBack) };
      await o.page.screenshot({ path: join(OUT, `holdforever-${shipped ? 'worker' : 'noworker'}-signal-back-40s.png`) });
      out.detachedArtBoxes.signalBack40s = await detachedArt(cdp);
      for (const s of st.heldSockets) s.destroy(); // the dead connections are finally closed
      await o.page.waitForTimeout(5000);
      out.heldClosed5s = { ...look(st, await boxes(o.page)), pictureRequestsSinceBack: picReqs(st, tBack) };
      out.detachedArtBoxes.heldClosed5s = await detachedArt(cdp);
      out.consoleErrors = [...new Set(o.errors.map(e => e.slice(0, 70)))].slice(0, 3);
    } finally { await o.ctx.close(); stop(); }
    return out;
  },
  async holdprobe(browser, shipped) {
    const { st, base, stop } = await serve(shipped);
    const o = await open(browser, base);
    const out = { scenario: "holdprobe-" + (shipped ? "worker" : "noworker") };
    try {
      await seed(o.page, shipped, 868600);
      st.pic = "hold";
      let pageSide = [];
      o.page.on("request", r => { if (r.url().includes("/assets/creatures/")) pageSide.push(Date.now()); });
      const ev = []; const T0 = Date.now();
      o.page.on("requestfailed", r => { if (r.url().includes("/assets/creatures/")) ev.push([Date.now()-T0, "failed", r.failure()?.errorText]); });
      o.page.on("requestfinished", r => { if (r.url().includes("/assets/creatures/")) ev.push([Date.now()-T0, "finished"]); });
      await reload(o.page);
      await o.page.waitForTimeout(10000);
      out.pageSideRequestsWhileHeld = pageSide.length; out.heldAtServer = st.heldSockets.length;
      st.pic = "ok"; const tBack = Date.now();
      await o.page.waitForTimeout(8000);
      await tabs(o.page, ["den", "menagerie", "ring", "menagerie"]);
      await o.page.evaluate(() => { document.dispatchEvent(new Event("visibilitychange")); window.dispatchEvent(new Event("online")); });
      await o.page.waitForTimeout(18000);
      out.afterBack = { pageSideRequestsSinceBack: pageSide.filter(t => t >= tBack).length, reachedServerSinceBack: picReqs(st, tBack), ...look(st, await boxes(o.page)) };
      for (const s of st.heldSockets) s.destroy();
      const tClose = Date.now(); out.closedAtMs = tClose - T0;
      for (const [k, w] of [["2s",2000],["5s",3000],["10s",5000],["20s",10000],["30s",10000],["45s",15000],["60s",15000],["90s",30000]]) { await o.page.waitForTimeout(w); const l = look(st, await boxes(o.page)); out["heldClosed"+k] = { pageSide: pageSide.filter(t => t >= tClose).length, reachedServer: picReqs(st, tClose), loading: l.loadingShape, noSignal: l.noSignal, drawnOnScreen: l.drawnOnScreen }; }
      out.events = ev.reduce((m, e) => { const k = Math.round(e[0]/1000)+"s "+e[1]+(e[2]?" "+e[2]:""); m[k]=(m[k]||0)+1; return m; }, {});
      out.serverLog = st.log.filter(e => e.url.startsWith("/assets/creatures/")).reduce((m, e) => { const k = Math.round((e.t-T0)/1000)+"s "+e.how; m[k]=(m[k]||0)+1; return m; }, {});
    } finally { await o.ctx.close(); stop(); }
    return out;
  },
  // A picture whose download is cut half way (headers and half the bytes, then the socket closes).
  async cutbody(browser, shipped) {
    const { st, base, stop } = await serve(shipped);
    const o = await open(browser, base);
    const out = { scenario: `cutbody-${shipped ? 'worker' : 'noworker'}` };
    try {
      if (shipped) out.workerControls = await swControlled(o.page);
      await seed(o.page, shipped, 979700);
      st.pic = 'cutbody';
      await reload(o.page);
      await o.page.waitForTimeout(5000); // the first ask and the 2 s retry are both cut
      out.whileCut = look(st, await boxes(o.page));
      st.pic = 'ok';
      const tBack = Date.now();
      await o.page.waitForTimeout(8000); // the 5 s retry falls in here
      out.signalBack8s = { ...look(st, await boxes(o.page)), pictureRequestsSinceBack: picReqs(st, tBack) };
      if (shipped) out.mftArt = await o.page.evaluate(async () => {
        const c = await caches.open('mft-art'), bad = [];
        const keys = await c.keys();
        for (const req of keys) {
          const cached = (await (await c.match(req)).arrayBuffer()).byteLength;
          const real = (await (await fetch(req.url, { cache: 'reload' })).arrayBuffer()).byteLength;
          if (cached !== real) bad.push({ url: req.url.split('/').pop(), cached, real });
        }
        return { entries: keys.length, cutShort: bad };
      });
      await o.page.screenshot({ path: join(OUT, `cutbody-${shipped ? 'worker' : 'noworker'}-signal-back-8s.png`) });
      out.consoleErrors = [...new Set(o.errors.map(e => e.slice(0, 70)))].slice(0, 3);
    } finally { await o.ctx.close(); stop(); }
    return out;
  },
  // Fast failures while navigator.onLine stays true (router up, internet down; host down): after the last retry.
  async exhausted(browser, shipped) {
    const { st, base, stop } = await serve(shipped);
    const o = await open(browser, base);
    const out = { scenario: `exhausted-${shipped ? 'worker' : 'noworker'}` };
    try {
      if (shipped) out.workerControls = await swControlled(o.page);
      await seed(o.page, shipped, 535300);
      st.pic = 'fail';
      await reload(o.page);
      const cdp = await o.ctx.newCDPSession(o.page);
      await o.page.waitForTimeout(25000); // 2 + 5 + 15 s of retries, all failing
      out.afterLastRetry = { ...look(st, await boxes(o.page)), navigatorOnLine: await o.page.evaluate(() => navigator.onLine) };
      out.detachedArtBoxes = { at0s: await detachedArt(cdp) };
      for (const s of [30, 60, 120]) { await o.page.waitForTimeout((s === 120 ? 60 : 30) * 1000); out.detachedArtBoxes[`at${s}s`] = await detachedArt(cdp); }
      st.pic = 'ok'; // the internet is back; the phone never reported offline, so there is no `online` event
      const tBack = Date.now();
      await o.page.waitForTimeout(10000);
      await tabs(o.page, ['den', 'menagerie', 'ring', 'menagerie']);
      await o.page.waitForTimeout(18000);
      out.signalBack30sAnd4TabSwitches = { ...look(st, await boxes(o.page)), pictureRequestsSinceBack: picReqs(st, tBack) };
      await o.page.screenshot({ path: join(OUT, `exhausted-${shipped ? 'worker' : 'noworker'}-signal-back-30s.png`) });
      await o.ctx.setOffline(true); await o.page.waitForTimeout(500); await o.ctx.setOffline(false); // a real online event
      await o.page.waitForTimeout(3000);
      out.afterOnlineEvent = look(st, await boxes(o.page));
      out.detachedArtBoxes.afterOnlineEvent = await detachedArt(cdp);
    } finally { await o.ctx.close(); stop(); }
    return out;
  },
  // Control for the detached-box count: the same wait with every picture loading normally.
  async control(browser, shipped) {
    const { base, stop } = await serve(shipped);
    const o = await open(browser, base);
    const out = { scenario: 'control' };
    try {
      await seed(o.page, shipped, 535300);
      await reload(o.page);
      const cdp = await o.ctx.newCDPSession(o.page);
      await o.page.waitForTimeout(25000);
      out.detachedArtBoxes = { at0s: await detachedArt(cdp) };
      for (const s of [30, 60, 120]) { await o.page.waitForTimeout((s === 120 ? 60 : 30) * 1000); out.detachedArtBoxes[`at${s}s`] = await detachedArt(cdp); }
    } finally { await o.ctx.close(); stop(); }
    return out;
  },
  // A picture URL that answers 404 once, carrying the /assets/* cache rule (as the live preview does), then exists.
  async notfound(browser, withWorker) {
    const { st, base, stop } = await serve(true); // the shipped build both times: only it has the header rules
    st.noSw = !withWorker;
    const o = await open(browser, base);
    const out = { scenario: `notfound-${withWorker ? 'worker' : 'noworker'}` };
    try {
      out.workerControls = withWorker ? await swControlled(o.page) : await o.page.evaluate(async () => !!(await navigator.serviceWorker.getRegistration()));
      await seed(o.page, true, 646400);
      st.pic = 'notfound';
      await reload(o.page);
      await o.page.waitForTimeout(3000);
      out.whileMissing = look(st, await boxes(o.page));
      st.pic = 'ok'; // the files exist again (the next deploy)
      const tBack = Date.now();
      await o.page.waitForTimeout(26000); // every retry
      out.filesBack26s = { ...look(st, await boxes(o.page)), pictureRequestsReachingServer: picReqs(st, tBack) };
      await reload(o.page); await o.page.waitForTimeout(5000);
      out.afterReload = { ...look(st, await boxes(o.page)), pictureRequestsReachingServer: picReqs(st, tBack) };
      await o.page.screenshot({ path: join(OUT, `notfound-${withWorker ? 'worker' : 'noworker'}-after-reload.png`) });
      // A brand-new page in the same browser profile (same HTTP cache).
      const p2 = await o.ctx.newPage(); await p2.goto(base, { waitUntil: 'commit' }); await boot(p2); await p2.waitForTimeout(5000);
      out.newTabSameProfile = { ...look(st, await boxes(p2)), pictureRequestsReachingServer: picReqs(st, tBack) };
    } finally { await o.ctx.close(); stop(); }
    return out;
  },
  // The game page answers with a redirect while the worker holds a cached copy.
  async redirect(browser) {
    const { st, base, stop } = await serve(true);
    const o = await open(browser, base);
    const out = { scenario: 'redirect' };
    try {
      out.workerControls = await swControlled(o.page);
      await reload(o.page);
      st.redirectTo = '/moved.html';
      await o.page.reload({ waitUntil: 'load' }); await o.page.waitForTimeout(1500);
      out.withCachedCopy = { url: o.page.url().replace(base, '/'), followedRedirect: !!(await o.page.$('#moved')), gameShown: !!(await o.page.$('#tabs .tab')) };
      const ctx2 = await browser.newContext(); const p2 = await ctx2.newPage(); // a new visitor: no worker, no cache
      await p2.goto(base); await p2.waitForTimeout(800);
      out.newVisitor = { url: p2.url().replace(base, '/'), followedRedirect: !!(await p2.$('#moved')) };
      await ctx2.close();
    } finally { await o.ctx.close(); stop(); }
    return out;
  },
  // A changed page whose headers arrive at once and whose body arrives 12 s late (weak signal on the day of a deploy).
  async bodystall(browser) {
    const { st, base, stop } = await serve(true);
    const o = await open(browser, base);
    const out = { scenario: 'bodystall' };
    try {
      out.workerControls = await swControlled(o.page);
      await reload(o.page);
      st.pageMarker = 'lateB'; st.pageBodyStallMs = 12000;
      const t0 = Date.now();
      await o.page.reload({ waitUntil: 'commit', timeout: 40000 });
      await o.page.waitForSelector('#tabs .tab', { timeout: 40000 });
      out.msUntilGameOnScreen = Date.now() - t0;
      out.pageShown = await o.page.evaluate(() => (document.documentElement.outerHTML.match(/<!--build (\w+)-->/) || [])[1] || 'cached copy');
    } finally { await o.ctx.close(); stop(); }
    return out;
  },
};

(async () => {
  const browser = await chromium.launch();
  const [name, arg, arg2] = SCEN.split(':');
  const res = await SCENARIOS[name](browser, arg === 'worker', arg2);
  await browser.close();
  writeFileSync(join(OUT, `out_${SCEN.replace(/:/g, '-')}.json`), JSON.stringify(res, null, 1));
  console.log(JSON.stringify(res, null, 1));
})().catch(e => { console.error('HARNESS ERROR', e); process.exit(1); });
