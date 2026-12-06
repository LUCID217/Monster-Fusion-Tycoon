// Review 053, root causes A and B: what is felt on a tab switch, and what each candidate fix would buy.
// Builds patched copies of dist/ in a scratch folder (never in the repo), serves them locally with a fixed
// delay per creature picture (to stand in for a real network), and counts frames where an on-screen art box
// shows the loading shape. Method follows report 049's measure_tabs.cjs (same seeded save).
// Run: NODE_PATH=$(npm root -g) node measure_feel.cjs <repo> <scratch> [runs]
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');
const REPO = process.argv[2], SCRATCH = process.argv[3], RUNS = Number(process.argv[4] || 2);
const PAGE = 'monster-fusion-tycoon.html';
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml' };
const wait = ms => new Promise(r => setTimeout(r, ms));

function variant(name, patches) {
  const out = path.join(SCRATCH, 'v_' + name);
  fs.rmSync(out, { recursive: true, force: true });
  fs.cpSync(path.join(REPO, 'dist'), out, { recursive: true });
  let html = fs.readFileSync(path.join(out, PAGE), 'utf8');
  const m = /<script type="importmap">\n([\s\S]*?)\n<\/script>/.exec(html);
  const map = JSON.parse(m[1]);
  const get = n => Buffer.from(map.imports[n].split(',')[1], 'base64').toString('utf8');
  const set = (n, s) => { map.imports[n] = 'data:text/javascript;base64,' + Buffer.from(s, 'utf8').toString('base64'); };
  const rep = (src, a, b) => { if (!src.includes(a)) throw new Error(`patch target not found in ${name}: ${a.slice(0, 50)}`); return src.replace(a, b); };
  if (patches.noDelay) set('art', rep(get('art'), '    }, 60);', '    }, 0);'));
  if (patches.warm) {
    set('ui', get('ui') + `
export function warmArt(creatures) {
  const size = 84 * (window.devicePixelRatio || 1) <= CONFIG.artDelivery.thumbMaxDevicePx ? 128 : 256;
  for (const c of creatures) generateCreatureArt(c, { size }).then(r => { for (const u of markupUrls(artMarkup(r))) decodeImage(u); lruTouch(lastSize, artKey(c, 0), size, CONFIG.artDelivery.nodePool); });
}
`);
    let main = get('main');
    main = rep(main, 'wireTabs, wireModal,', 'warmArt, wireTabs, wireModal,');
    main = rep(main, '  startLoop();', '  startLoop();\n  setTimeout(() => warmArt(Object.values(S.creatures)), 800);');
    set('main', main);
  }
  html = html.replace(m[1], JSON.stringify(map, null, 1));
  if (patches.noFade) html = rep(html, '.panel.active { display: block; animation: fadein .18s ease; }', '.panel.active { display: block; }');
  if (patches.softShape) { // B: the loading shape as a pale shimmer block instead of a dark body with "?"
    const ui = get('art');
    const a = ui.indexOf('export function silhouetteSVG()'), b = ui.indexOf('// -----', a);
    set('art', ui.slice(0, a) + 'export function silhouetteSVG() {\n  return `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg" data-loading="1"><rect x="10" y="10" width="80" height="80" rx="18" fill="#2A2238" opacity="0.07"/></svg>`;\n}\n\n' + ui.slice(b));
    html = html.replace(m[1], JSON.stringify(map, null, 1));
  }
  fs.writeFileSync(path.join(out, PAGE), html);
  return out;
}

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
  fs.mkdirSync(SCRATCH, { recursive: true });
  const variants = {
    'as shipped (71dc393)': {},
    '5a: no 60 ms art delay': { noDelay: true },
    '5a + 5b: also pre-decode own creatures at idle': { noDelay: true, warm: true },
    '7: no 180 ms fade (alone)': { noFade: true },
    '5a + 5b + 7': { noDelay: true, warm: true, noFade: true },
  };
  const browser = await chromium.launch();
  const results = {};
  for (const [pname, prof] of Object.entries(PROFILES)) {
    for (const [vname, patches] of Object.entries(variants)) {
      const dir = variant(vname.replace(/[^a-z0-9]+/gi, '_'), patches);
      const { server, url } = await serve(dir, 40);
      const runs = [];
      for (let i = 0; i < RUNS; i++) runs.push(await run(browser, url, prof, i === 0 && vname.startsWith('as shipped') ? path.join(SCRATCH, `loading_${pname}.png`) : null));
      server.close();
      const agg = kind => {
        const rows = runs.flatMap(r => r.filter(s => s.visit === kind && s.boxes > 0));
        const rng = k => `${Math.min(...rows.map(r => r[k]))}–${Math.max(...rows.map(r => r[k]))}`;
        return { switches: rows.length, greyFramesPerRun: runs.map(r => r.filter(s => s.visit === kind).reduce((a, s) => a + s.greyFrames, 0)).join(' / '), greyUntilMs: rng('greyUntilMs'), handlerMs: rng('handlerMs'), firstFrameMs: rng('firstFrameMs') };
      };
      results[`${pname} | ${vname}`] = { first: agg('first'), repeat: agg('repeat'), perTabFirst: Object.fromEntries(runs[0].filter(s => s.visit === 'first').map(s => [s.tab, `${s.greyBoxesMax}/${s.boxes} boxes grey, ${s.greyFrames} frames, until ${s.greyUntilMs} ms`])) };
      console.error('done', pname, vname);
    }
  }
  // B: the proposed loading shape, for an eye check next to the shipped one.
  {
    const dir = variant('soft', { softShape: true });
    const { server, url } = await serve(dir, 40);
    await run(browser, url, PROFILES.pc, path.join(SCRATCH, 'loading_pc_soft.png'));
    server.close();
  }
  console.log(JSON.stringify(results, null, 1));
  await browser.close();
})();
