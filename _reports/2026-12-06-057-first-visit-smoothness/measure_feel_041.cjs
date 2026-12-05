// Brief 041 (report 057): report 053's measure_feel.cjs, unchanged in method (same seeded save, same two
// profiles, 40 ms per creature picture, frames where an on-screen art box has no picture), but it measures
// built dist/ folders as they are instead of patching one (053's patches target code that briefs 039 and 041
// changed). Pass one or more labelled dist folders; the "before" folder is a copy of dist/ at 0728fad.
// Run: NODE_PATH=$(npm root -g) node measure_feel_041.cjs <runs> <label>=<distDir> [<label>=<distDir> ...]
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');
const RUNS = Number(process.argv[2] || 2), BUILDS = process.argv.slice(3).map(a => a.split(/=(.*)/s).slice(0, 2));
const PAGE = 'monster-fusion-tycoon.html';
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml' };
const wait = ms => new Promise(r => setTimeout(r, ms));

function serve(dir, pictureDelayMs) {
  const server = http.createServer((req, res) => {
    let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (p === '/') p = '/' + PAGE;
    const file = path.join(dir, p);
    if (!file.startsWith(dir) || !fs.existsSync(file)) { res.writeHead(404); res.end(); return; }
    const h = { 'content-type': MIME[path.extname(file)] || 'application/octet-stream' };
    if (p.startsWith('/assets/')) h['cache-control'] = 'public, max-age=31536000, immutable';
    const send = () => { res.writeHead(200, h); res.end(fs.readFileSync(file)); };
    if (p.startsWith('/assets/creatures/') && pictureDelayMs) setTimeout(send, pictureDelayMs); else send();
  });
  return new Promise(r => server.listen(0, '127.0.0.1', () => r({ server, url: `http://localhost:${server.address().port}/` })));
}

const PROFILES = {
  pc: { ctx: { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1.25, serviceWorkers: 'block' }, cpu: 1 },
  phone: { ctx: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true, serviceWorkers: 'block' }, cpu: 4 },
};

async function run(browser, url, prof, shotPath) {
  const ctx = await browser.newContext(prof.ctx);
  const page = await ctx.newPage(); page.setDefaultTimeout(120000);
  const skip = () => page.evaluate(() => { for (const s of ['#tut-skip', '#help-close']) document.querySelector(s)?.click(); });
  await page.goto(url, { waitUntil: 'commit' }); await page.waitForSelector('#tabs .tab'); await skip(); await wait(400);
  await page.evaluate(async () => {
    const { S } = await import('state'); const { makeBaseCreature } = await import('creature');
    const { placeCreature, buyHabitat } = await import('economy'); const { saveGame } = await import('save');
    const { registerDiscovery } = await import('fusion');
    S.resources.coins = 1e9;
    for (const b of ['volcanic', 'tundra', 'reef']) buyHabitat(b);
    S.resources.coins = 5e5;
    const els = ['ember', 'stone', 'frost', 'tide', 'grove'], rar = ['common', 'uncommon', 'rare', 'common'];
    for (let i = 0; i < 16; i++) {
      const c = makeBaseCreature({ element: els[i % 5], rarity: rar[i % 4], seed: 1000 + i * 7919 });
      S.creatures[c.id] = c; registerDiscovery(c);
      if (i < 12) placeCreature(c, S.habitatOrder[i % S.habitatOrder.length]); else c.habitatId = null;
    }
    S.tutorial.done = true; if (S.battle?.tour) S.battle.tour.done = true;
    saveGame();
  });
  await page.reload({ waitUntil: 'commit' }); await page.waitForSelector('#tabs .tab'); await skip();
  const cdp = await ctx.newCDPSession(page);
  if (prof.cpu > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: prof.cpu });
  await wait(4000);
  await page.evaluate(() => {
    const visibleBoxes = () => {
      const p = document.querySelector('#main .panel.active');
      return p ? [...p.querySelectorAll('.art, .art-big, .dex-cell.found, [data-art-state]')].filter(el => { const r = el.getBoundingClientRect(); return r.width > 0 && r.bottom > 0 && r.top < innerHeight; }) : [];
    };
    const isBlank = el => !el.querySelector('image[href]:not([href=""]), img[src]');
    window.__switch = name => new Promise(done => {
      const btn = document.querySelector(`#tabs .tab[data-tab="${name}"]`);
      const t0 = performance.now();
      btn.click();
      const handler = performance.now() - t0;
      let firstFrame = null, blankFrames = 0, lastBlank = 0, boxes = 0, maxBlank = 0;
      const step = () => {
        const vb = visibleBoxes(); boxes = Math.max(boxes, vb.length);
        const blank = vb.filter(isBlank).length; maxBlank = Math.max(maxBlank, blank);
        const now = performance.now();
        if (firstFrame === null) firstFrame = now - t0;
        if (blank) { blankFrames++; lastBlank = now - t0; }
        if (now - t0 < 1300) requestAnimationFrame(step);
        else done({ handlerMs: +handler.toFixed(1), firstFrameMs: +firstFrame.toFixed(1), greyFrames: blankFrames, greyUntilMs: blankFrames ? Math.round(lastBlank) : 0, boxes, greyBoxesMax: maxBlank });
      };
      requestAnimationFrame(step);
    });
  });
  const route = ['den', 'ring', 'collection', 'menagerie', 'den', 'ring', 'collection', 'menagerie'];
  const seen = new Set(['menagerie']), out = [];
  for (const name of route) {
    let shot = null;
    if (shotPath && name === 'collection' && !seen.has(name)) shot = (async () => { await wait(70); await page.screenshot({ path: shotPath }); })();
    const r = await page.evaluate(n => window.__switch(n), name);
    if (shot) await shot;
    r.tab = name; r.visit = seen.has(name) ? 'repeat' : 'first'; seen.add(name);
    out.push(r); await wait(250);
  }
  await ctx.close();
  return out;
}

(async () => {
  const browser = await chromium.launch();
  const results = {};
  for (const [pname, prof] of Object.entries(PROFILES)) {
    for (const [label, dir] of BUILDS) {
      const { server, url } = await serve(path.resolve(dir), 40);
      const runs = [];
      for (let i = 0; i < RUNS; i++) runs.push(await run(browser, url, prof, null));
      server.close();
      const agg = kind => {
        const rows = runs.flatMap(r => r.filter(s => s.visit === kind && s.boxes > 0));
        const rng = k => `${Math.min(...rows.map(r => r[k]))}–${Math.max(...rows.map(r => r[k]))}`;
        return { switches: rows.length, greyFramesPerRun: runs.map(r => r.filter(s => s.visit === kind).reduce((a, s) => a + s.greyFrames, 0)).join(' / '), greyUntilMs: rng('greyUntilMs'), handlerMs: rng('handlerMs'), firstFrameMs: rng('firstFrameMs') };
      };
      results[`${pname} | ${label}`] = { first: agg('first'), repeat: agg('repeat'),
        perTabFirst: runs.map(r => Object.fromEntries(r.filter(s => s.visit === 'first').map(s => [s.tab, `${s.greyBoxesMax}/${s.boxes} boxes grey, ${s.greyFrames} frames, until ${s.greyUntilMs} ms`]))) };
      console.error('done', pname, label);
    }
  }
  console.log(JSON.stringify(results, null, 1));
  await browser.close();
})();
