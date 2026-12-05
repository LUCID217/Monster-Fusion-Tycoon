// Brief 041 (report 057): does warming at idle slow the first screen on a slow network?
// A returning keeper (report 049's seeded save: 4 habitats, 16 creatures) reloads with no HTTP cache and no service
// worker on Lighthouse "slow 4G" (1.6 Mbps, 562.5 ms RTT, CPU 4x slower, 390x844 at 3x). Measures how long until every
// on-screen art box on the opening screen (Menagerie) shows its picture, and how many creature pictures were asked for
// in the first 10 s. Emulation only.
// Run: NODE_PATH=$(npm root -g) node measure_first_screen.cjs <runs> <label>=<distDir> [...]
const http = require('node:http'), fs = require('node:fs'), path = require('node:path');
const { chromium } = require('playwright');
const RUNS = Number(process.argv[2] || 2), BUILDS = process.argv.slice(3).map(a => a.split(/=(.*)/s).slice(0, 2));
const PAGE = 'monster-fusion-tycoon.html';
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml' };
const wait = ms => new Promise(r => setTimeout(r, ms));
function serve(dir) {
  const server = http.createServer((req, res) => {
    let p = decodeURIComponent(new URL(req.url, 'http://x').pathname); if (p === '/') p = '/' + PAGE;
    const file = path.join(dir, p);
    if (!file.startsWith(dir) || !fs.existsSync(file)) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream' }); res.end(fs.readFileSync(file));
  });
  return new Promise(r => server.listen(0, '127.0.0.1', () => r({ server, url: `http://localhost:${server.address().port}/` })));
}
async function run(browser, url) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
  const page = await ctx.newPage(); page.setDefaultTimeout(120000);
  const skip = () => page.evaluate(() => { for (const s of ['#tut-skip', '#help-close']) document.querySelector(s)?.click(); });
  await page.goto(url); await page.waitForSelector('#tabs .tab'); await skip(); await wait(400);
  await page.evaluate(async () => {
    const { S } = await import('state'); const { makeBaseCreature } = await import('creature');
    const { placeCreature, buyHabitat } = await import('economy'); const { saveGame } = await import('save');
    const { registerDiscovery } = await import('fusion');
    S.resources.coins = 1e9; for (const b of ['volcanic', 'tundra', 'reef']) buyHabitat(b); S.resources.coins = 5e5;
    const els = ['ember', 'stone', 'frost', 'tide', 'grove'], rar = ['common', 'uncommon', 'rare', 'common'];
    for (let i = 0; i < 16; i++) {
      const c = makeBaseCreature({ element: els[i % 5], rarity: rar[i % 4], seed: 1000 + i * 7919 });
      S.creatures[c.id] = c; registerDiscovery(c);
      if (i < 12) placeCreature(c, S.habitatOrder[i % S.habitatOrder.length]); else c.habitatId = null;
    }
    S.tutorial.done = true; if (S.battle?.tour) S.battle.tour.done = true; saveGame();
  });
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Network.enable'); await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
  await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 562.5, downloadThroughput: 1.6e6 / 8, uploadThroughput: 750e3 / 8 });
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  let pics = 0; page.on('request', r => { if (/\/assets\/creatures\//.test(r.url())) pics++; });
  const t0 = Date.now();
  await page.reload({ waitUntil: 'commit' }); await page.waitForSelector('#tabs .tab');
  const ms = await page.waitForFunction(() => {
    const p = document.querySelector('#main .panel.active');
    const vb = p ? [...p.querySelectorAll('.creature-card .art')].filter(el => { const r = el.getBoundingClientRect(); return r.width > 0 && r.bottom > 0 && r.top < innerHeight; }) : [];
    return vb.length > 0 && vb.every(el => el.querySelector('image[data-key]'));
  }, null, { timeout: 60000, polling: 50 }).then(() => Date.now() - t0, () => -1);
  const onScreen = await page.evaluate(() => [...document.querySelectorAll('#main .panel.active .creature-card .art')].filter(el => { const r = el.getBoundingClientRect(); return r.width > 0 && r.bottom > 0 && r.top < innerHeight; }).length);
  await wait(Math.max(0, 10000 - (Date.now() - t0)));
  await ctx.close();
  return { firstScreenAllPicturesMs: ms, onScreenCards: onScreen, creaturePictureRequestsIn10s: pics };
}
(async () => {
  const browser = await chromium.launch(); const out = {};
  for (const [label, dir] of BUILDS) {
    const { server, url } = await serve(path.resolve(dir)); out[label] = [];
    for (let i = 0; i < RUNS; i++) out[label].push(await run(browser, url));
    server.close(); console.error('done', label);
  }
  console.log(JSON.stringify(out, null, 1)); await browser.close();
})();
