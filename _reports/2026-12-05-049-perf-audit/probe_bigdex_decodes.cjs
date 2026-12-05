// Big Dex: does visiting a full Dex push the Menagerie's pictures out of the caches (nodePool 80, decodedCache 48)?
const { chromium } = require('playwright');
const wait = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const url = process.argv[2];
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
  const p = await ctx.newPage(); p.setDefaultTimeout(180000);
  const skip = () => p.evaluate(() => { for (const s of ['#tut-skip', '#help-close']) document.querySelector(s)?.click(); });
  await p.goto(url, { waitUntil: 'commit' }); await p.waitForSelector('#tabs .tab'); await skip(); await wait(500);
  const discovered = await p.evaluate(async () => {
    const { S } = await import('state'); const { makeBaseCreature } = await import('creature');
    const { placeCreature, buyHabitat } = await import('economy'); const { saveGame } = await import('save');
    const { registerDiscovery } = await import('fusion');
    S.resources.coins = 1e9; for (const bb of ['volcanic', 'tundra', 'reef']) buyHabitat(bb); S.resources.coins = 5e5;
    const els = ['ember', 'stone', 'frost', 'tide', 'grove'];
    for (let i = 0; i < 12; i++) { const c = makeBaseCreature({ element: els[i % 5], rarity: 'common', seed: 1000 + i * 7919 }); S.creatures[c.id] = c; registerDiscovery(c); placeCreature(c, S.habitatOrder[i % 4]); }
    for (let i = 0; i < 3000 && Object.keys(S.discovered).length < 125; i++) registerDiscovery(makeBaseCreature({ seed: 50000 + i }));
    S.tutorial.done = true; saveGame(); return Object.keys(S.discovered).length;
  });
  await p.addInitScript(() => { window.__dec = new Map(); const t0 = performance.now(); const od = HTMLImageElement.prototype.decode;
    HTMLImageElement.prototype.decode = function () { const u = this.src.split('/').slice(-2).join('/').slice(0, 44); const rec = { u, s: Math.round(performance.now()), st: 'pending', img: this }; const id = window.__dec.size; window.__dec.set(id, rec); const r = od.call(this);
      r.then(() => { rec.st = 'ok'; rec.e = Math.round(performance.now()); }, e => { rec.st = 'FAIL ' + e.name; rec.e = Math.round(performance.now()); }); return r; }; });
  await p.reload({ waitUntil: 'commit' }); await p.waitForSelector('#tabs .tab'); await skip();
  const cdp = await ctx.newCDPSession(p); await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  await wait(4000);
  const go = name => p.evaluate(name => new Promise(done => {
    const t0 = performance.now(); let blankFrames = 0, last = 0, maxBlank = 0;
    document.querySelector(`#tabs .tab[data-tab="${name}"]`).click();
    const f = () => {
      const pnl = document.querySelector('#main .panel.active');
      const vb = [...pnl.querySelectorAll('.creature-card .art, .dex-cell.found, [data-art-state]')].filter(el => { const r = el.getBoundingClientRect(); return r.width > 0 && r.bottom > 0 && r.top < innerHeight; });
      const blank = vb.filter(el => !el.querySelector('image[href],img[src]')).length;
      if (blank) { blankFrames++; last = performance.now() - t0; maxBlank = Math.max(maxBlank, blank); }
      if (performance.now() - t0 < 6000) requestAnimationFrame(f); else done({ name, states: [...pnl.querySelectorAll('[data-art-state]')].map(e=>e.dataset.artState[0]).join(''), boxes: vb.length, blankFrames, maxBlank, lastBlankMs: Math.round(last) });
    };
    requestAnimationFrame(f);
  }), name);
  const out = [];
  out.push(await go('collection'));
  // scroll the Dex like a player looking through it
  for (let i = 0; i < 6; i++) { await p.mouse.wheel(0, 700); await wait(400); }
  await p.evaluate(() => scrollTo(0, 0)); await wait(500);
  out.push(await go('menagerie')); await wait(1200);
  out.push(await go('den')); out.push(await go('den')); await wait(1200);
  out.push(await go('menagerie'));
  console.log('discovered', discovered);
  console.log(await p.evaluate(() => { const v = [...window.__dec.values()]; return JSON.stringify({ total: v.length, failed: v.filter(r => r.st.startsWith('FAIL')).map(r => r.u + ' ' + r.st), pending: v.filter(r => r.st === 'pending').map(r => r.u + ' since ' + r.s + ' complete=' + r.img.complete + ' w=' + r.img.naturalWidth + ' res=' + performance.getEntriesByName(r.img.src).length), slow: v.filter(r => r.e - r.s > 500).map(r => r.u + ' ' + (r.e - r.s)) }); })); console.table(out);
  await b.close();
})();
