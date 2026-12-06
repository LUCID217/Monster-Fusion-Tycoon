// Review 053 harness: serve dist/ the way Netlify does (rewrite / -> page, cache headers) and drive the
// service worker through install, update, failed precache, slow network, offline. Report only; changes nothing in the repo.
// Run: NODE_PATH=$(npm root -g) node sw_harness.cjs <repo> <scratch> [scenario,...]
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { chromium } = require('playwright');

const REPO = process.argv[2], SCRATCH = process.argv[3];
const ONLY = (process.argv[4] || '').split(',').filter(Boolean);
const PAGE = 'monster-fusion-tycoon.html';
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml' };

function makeServer() {
  const st = { dir: path.join(REPO, 'dist'), pageDelayMs: 0, notFound: new Set(), notFoundRaw: new Set(), dropPictures: false, pageStatus: 200, log: [] };
  const server = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    let p = decodeURIComponent(u.pathname);
    if (p === '/') p = '/' + PAGE; // netlify.toml: status 200 rewrite
    st.log.push({ t: Date.now(), url: req.url, dest: req.headers['sec-fetch-dest'] || '', sw: req.headers['service-worker'] || '' });
    const file = path.join(st.dir, p);
    const isPage = p === '/' + PAGE;
    if (st.dropPictures && p.startsWith('/assets/creatures/')) { req.socket.destroy(); return; }
    if (st.notFoundRaw.has(u.pathname) || st.notFound.has(p) || !file.startsWith(st.dir) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end('nf'); return; }
    const body = fs.readFileSync(file);
    const etag = '"' + crypto.createHash('sha1').update(body).digest('hex').slice(0, 16) + '"';
    const h = { 'content-type': MIME[path.extname(file)] || 'application/octet-stream', etag };
    if (p.startsWith('/assets/')) h['cache-control'] = 'public, max-age=31536000, immutable';
    else if (p === '/sw.js') h['cache-control'] = 'no-cache';
    else h['cache-control'] = 'public, max-age=0, must-revalidate'; // Netlify's default
    const send = () => {
      if (isPage && st.pageStatus !== 200) { res.writeHead(st.pageStatus, { 'content-type': 'text/html' }); res.end('<h1>server error</h1>'); return; }
      if (req.headers['if-none-match'] === etag) { res.writeHead(304, h); res.end(); return; }
      res.writeHead(200, h); res.end(body);
    };
    if (isPage && st.pageDelayMs) setTimeout(send, st.pageDelayMs); else send();
  });
  return new Promise(r => server.listen(0, '127.0.0.1', () => r({ server, st, base: `http://localhost:${server.address().port}/` })));
}

/** A second build: same files, new build id, a visible marker, and (optionally) one creature picture with a new hash. */
function makeBuild(name, { changeKey = null } = {}) {
  const out = path.join(SCRATCH, name);
  fs.rmSync(out, { recursive: true, force: true });
  fs.cpSync(path.join(REPO, 'dist'), out, { recursive: true });
  let html = fs.readFileSync(path.join(out, PAGE), 'utf8');
  let sw = fs.readFileSync(path.join(out, 'sw.js'), 'utf8');
  const oldId = /name="mft-build" content="(.*?)"/.exec(html)[1];
  const newId = (name + '0000000000').slice(0, 10);
  html = html.replace(`content="${oldId}"`, `content="${newId}"`).replace('<body', `<!--build ${name}--><body`);
  sw = sw.replace(`const BUILD = '${oldId}'`, `const BUILD = '${newId}'`);
  if (changeKey) {
    const m = /<script type="importmap">\n([\s\S]*?)\n<\/script>/.exec(html);
    const map = JSON.parse(m[1]);
    let src = Buffer.from(map.imports.art_creatures.split(',')[1], 'base64').toString('utf8');
    const re = new RegExp(`"${changeKey}":\\["a","[0-9a-f]{8}"\\]`);
    if (!re.test(src)) throw new Error('key not in manifest: ' + changeKey);
    src = src.replace(re, `"${changeKey}":["a","deadbeef"]`);
    map.imports.art_creatures = 'data:text/javascript;base64,' + Buffer.from(src, 'utf8').toString('base64');
    html = html.replace(m[1], JSON.stringify(map, null, 1));
    sw = sw.replace(new RegExp(`"${changeKey}":"[0-9a-f]{8}"`), `"${changeKey}":"deadbeef"`);
  }
  fs.writeFileSync(path.join(out, PAGE), html);
  fs.writeFileSync(path.join(out, 'sw.js'), sw);
  return { dir: out, id: newId, oldId };
}

const wait = ms => new Promise(r => setTimeout(r, ms));
async function skipIntro(page) {
  for (const sel of ['#help-close', '#tut-skip']) { const el = await page.$(sel); if (el) { await el.click().catch(() => {}); await wait(120); } }
}
async function open(browser, base, opts = {}) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: opts.dpr || 3, ...(opts.ctx || {}) });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(base); await page.waitForSelector('#tabs .tab'); await wait(300); await skipIntro(page);
  return { ctx, page, errors };
}
const swReady = page => page.evaluate(async () => {
  const reg = await Promise.race([navigator.serviceWorker.ready, new Promise(r => setTimeout(() => r(null), 15000))]);
  if (!reg) return 'none';
  for (let i = 0; i < 100 && !navigator.serviceWorker.controller; i++) await new Promise(r => setTimeout(r, 100));
  return navigator.serviceWorker.controller ? 'controlled' : 'ready-not-controlled';
});
const state = page => page.evaluate(async () => {
  const names = await caches.keys();
  const out = { caches: {}, build: document.querySelector('meta[name="mft-build"]')?.content, marker: (document.documentElement.outerHTML.match(/<!--build (\w+)-->/) || [])[1] || 'orig',
    controller: !!navigator.serviceWorker.controller };
  for (const n of names) { const keys = await (await caches.open(n)).keys(); out.caches[n] = n === 'mft-art' ? keys.map(k => k.url.replace(location.origin, '')) : keys.length; }
  const reg = await navigator.serviceWorker.getRegistration();
  out.reg = reg ? { active: !!reg.active, waiting: !!reg.waiting, installing: !!reg.installing } : null;
  const page = await caches.match('monster-fusion-tycoon.html');
  out.cachedPageMarker = page ? ((await page.clone().text()).match(/<!--build (\w+)-->/) || [])[1] || 'orig' : null;
  out.cachedPageType = page ? page.headers.get('content-type') : null;
  return out;
});
const shownKeys = page => page.$$eval('image[data-key]', is => is.map(i => ({ key: i.dataset.key, href: i.getAttribute('href') })));

const scenarios = {
  // S1+S2+S3: install, then a second build (one picture changed), then offline.
  async update(browser) {
    const { server, st, base } = await makeServer();
    const r = {};
    const { ctx, page, errors } = await open(browser, base);
    r.sw = await swReady(page);
    await page.reload(); await page.waitForSelector('#tabs .tab'); await skipIntro(page); await wait(1500); // controlled: pictures go through the worker
    r.afterInstall = await state(page);
    const keys = await shownKeys(page);
    r.shown = keys.map(k => k.key);
    const B = makeBuild('buildB', { changeKey: keys[0].key });
    st.dir = B.dir; st.log.length = 0;
    await page.reload(); await page.waitForSelector('#tabs .tab'); await skipIntro(page);
    r.firstReloadAfterDeploy = { marker: (await state(page)).marker, build: (await state(page)).build };
    await wait(3000); // the new worker installs, skips waiting, activates, claims
    r.afterUpdate = await state(page);
    r.changedKeyStillCachedOldV = r.afterUpdate.caches['mft-art']?.filter(u => u.includes(keys[0].key));
    r.precacheRequestsOnUpdate = st.log.filter(l => l.dest === 'empty' || l.dest === '').length;
    await ctx.setOffline(true);
    let ok = true; try { await page.reload({ timeout: 15000 }); await page.waitForSelector('#tabs .tab', { timeout: 15000 }); } catch (e) { ok = e.message.split('\n')[0]; }
    r.offlineReloadAfterUpdate = ok === true ? await state(page) : ok;
    r.errors = errors.filter(e => !/ERR_INTERNET_DISCONNECTED|Failed to load resource/.test(e));
    await ctx.close(); server.close();
    return r;
  },
  // S4: the new build's precache has one missing file: does the phone still update? what does offline serve?
  async precacheFail(browser) {
    const { server, st, base } = await makeServer();
    const r = {};
    const { ctx, page } = await open(browser, base);
    r.sw = await swReady(page);
    await page.reload(); await page.waitForSelector('#tabs .tab'); await skipIntro(page); await wait(800);
    const B = makeBuild('buildC');
    st.dir = B.dir; st.notFoundRaw.add('/' + PAGE); // one precache entry fails (the page by its file name); "/" still works
    await page.reload(); await page.waitForSelector('#tabs .tab'); await skipIntro(page); await wait(3000);
    r.onlineWithBrokenPrecache = await state(page);
    await ctx.setOffline(true);
    let ok = true; try { await page.reload({ timeout: 15000 }); await page.waitForSelector('#tabs .tab', { timeout: 15000 }); } catch (e) { ok = e.message.split('\n')[0]; }
    r.offline = ok === true ? await state(page) : ok;
    await ctx.setOffline(false); st.notFoundRaw.clear();
    await page.reload(); await page.waitForSelector('#tabs .tab'); await skipIntro(page); await wait(3000);
    r.afterServerFixed = await state(page);
    await ctx.close(); server.close();
    return r;
  },
  // S5: worker installed; the network accepts the page request but answers slowly (weak signal), or answers 503.
  async slowPage(browser) {
    const { server, st, base } = await makeServer();
    const r = {};
    const { ctx, page } = await open(browser, base);
    r.sw = await swReady(page);
    await page.reload(); await page.waitForSelector('#tabs .tab'); await skipIntro(page); await wait(500);
    for (const delay of [3000, 10000, 25000]) {
      st.pageDelayMs = delay;
      const t0 = Date.now();
      let res; try { await page.reload({ timeout: delay + 8000, waitUntil: 'commit' }); res = 'page arrived'; } catch (e) { res = e.message.split('\n')[0]; }
      r[`delay${delay}`] = { result: res, ms: Date.now() - t0 };
    }
    st.pageDelayMs = 0; st.pageStatus = 503;
    const resp = await page.reload({ waitUntil: 'commit' });
    r.serverError503 = { status: resp.status(), gameShown: !!(await page.$('#tabs .tab')) };
    st.pageStatus = 200;
    await ctx.close(); server.close();
    return r;
  },
  // S6: a navigation to anything that isn't the page (open a picture in a new tab) is stored as "the page".
  async pagePoison(browser) {
    const { server, st, base } = await makeServer();
    const r = {};
    const { ctx, page } = await open(browser, base);
    r.sw = await swReady(page);
    await page.reload(); await page.waitForSelector('#tabs .tab'); await skipIntro(page); await wait(500);
    const img = await page.$eval('img.res-ico', i => i.getAttribute('src'));
    const tab2 = await ctx.newPage();
    await tab2.goto(base + img); await wait(500); await tab2.close(); // "Open image in new tab"
    r.openedInNewTab = img;
    r.afterPictureTab = await state(page);
    await ctx.setOffline(true);
    let ok = true; try { await page.reload({ timeout: 10000 }); await page.waitForSelector('#tabs .tab', { timeout: 5000 }); } catch (e) { ok = e.message.split('\n')[0]; }
    r.offlineLaunch = ok === true ? 'game loaded' : ok;
    r.offlineContentType = await page.evaluate(() => document.contentType);
    await ctx.close(); server.close();
    return r;
  },
  // S7: a picture that fails once (signal drops for a moment): is it ever asked for again?
  async pictureRetry(browser) {
    const r = {};
    const look = page => page.evaluate(async () => {
      const out = [];
      for (const a of document.querySelectorAll('.creature-card .art')) {
        const im = a.querySelector('image[data-key]');
        let drawnAs = 'no image node';
        if (im) { const probe = new Image(); probe.src = im.getAttribute('href'); drawnAs = await probe.decode().then(() => `${probe.naturalWidth}x${probe.naturalHeight}`, () => 'broken'); }
        const box = im ? im.getBBox() : null;
        out.push({ state: a.dataset.artState, loadingShape: !!a.querySelector('text'), key: im?.dataset.key, probe: drawnAs });
      }
      return out;
    });
    for (const mode of ['no worker', 'with worker']) {
      const { server, st, base } = await makeServer();
      st.dropPictures = true;
      const { ctx, page } = await open(browser, base, { ctx: mode === 'no worker' ? { serviceWorkers: 'block' } : {} });
      if (mode === 'with worker') { r.sw = await swReady(page); st.log.length = 0; await page.reload(); await page.waitForSelector('#tabs .tab'); await skipIntro(page); }
      await wait(5000);
      const during = await look(page);
      const asked = st.log.filter(l => l.url.includes('/assets/creatures/')).length;
      const shot1 = path.join(SCRATCH, `retry_${mode.replace(' ', '_')}_failing.png`);
      await page.screenshot({ path: shot1, clip: { x: 0, y: 60, width: 390, height: 420 } });
      st.dropPictures = false; st.log.length = 0;
      await wait(6000); // six income ticks with the network back
      const reaskedByTicks = st.log.filter(l => l.url.includes('/assets/creatures/')).length;
      for (const t of ['den', 'menagerie', 'den', 'menagerie']) { await page.click(`#tabs .tab[data-tab="${t}"]`); await wait(800); }
      const reaskedByTabs = st.log.filter(l => l.url.includes('/assets/creatures/')).length - reaskedByTicks;
      const shot2 = path.join(SCRATCH, `retry_${mode.replace(' ', '_')}_after.png`);
      await page.screenshot({ path: shot2, clip: { x: 0, y: 60, width: 390, height: 420 } });
      const pixels = await page.evaluate(async () => { // is anything actually painted where the creature goes? rasterise the art box
        const out = [];
        for (const a of document.querySelectorAll('.creature-card .art')) { const r = a.getBoundingClientRect(); out.push({ x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width) }); }
        return out;
      });
      const artCache = mode === 'with worker' ? await page.evaluate(async () => (await (await caches.open('mft-art')).keys()).length) : 'n/a';
      r[mode] = { whileFailing: during, requestsWhileFailing5s: asked, requestsAfterNetworkBack_6ticks: reaskedByTicks, requestsAfter_4tabSwitches: reaskedByTabs, after: await look(page), artCacheEntries: artCache, boxes: pixels, shots: [shot1, shot2] };
      await ctx.close(); server.close();
    }
    return r;
  },
  // S8: PC at 125% and 150% scaling: the creature window reuses the card's 128px picture.
  async modalSize(browser) {
    const r = {};
    for (const dpr of [1, 1.25, 1.5, 2, 3]) {
      const { server, base } = await makeServer();
      const { ctx, page } = await open(browser, base, { dpr, ctx: { serviceWorkers: 'block' } });
      await wait(1200);
      const card = await page.$eval('.creature-card .art', a => ({ size: a.dataset.artSize, href: a.querySelector('image[data-key]')?.getAttribute('href') }));
      await page.click('.creature-card'); await wait(900);
      const modal = await page.$eval('#modal .art-big', a => ({ size: a.dataset.artSize, href: a.querySelector('image[data-key]')?.getAttribute('href'), cssPx: a.clientWidth }));
      r[`dpr${dpr}`] = { card: card.size, modal: modal.size, modalDevicePx: Math.round(modal.cssPx * dpr), modalFile: (modal.href || '').split('/').slice(-2, -1)[0] };
      await ctx.close(); server.close();
    }
    return r;
  },
};

(async () => {
  fs.mkdirSync(SCRATCH, { recursive: true });
  const browser = await chromium.launch();
  const out = {};
  for (const [name, fn] of Object.entries(scenarios)) {
    if (ONLY.length && !ONLY.includes(name)) continue;
    try { out[name] = await fn(browser); } catch (e) { out[name] = { harnessError: e.message.split('\n').slice(0, 3).join(' | ') }; }
  }
  console.log(JSON.stringify(out, null, 1));
  await browser.close();
})();
