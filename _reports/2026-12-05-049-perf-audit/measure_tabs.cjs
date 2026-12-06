// Brief 034 Part A: tab switching, first vs repeat visit, steady state, leak check.
//   NODE_PATH=<global node_modules> node measure_tabs.cjs <url of built page> <label> [out.json] [--steady]
// Phone viewport 390x844 @3x, mobile + touch, CPU 4x slower. Seeds a mid-game save (4 habitats, 16 creatures,
// 16 Dex entries, tutorial and Ring tour done) through the page's own modules (import map names).
const { chromium } = require('playwright');
const fs = require('fs');
const [url, label = url, outPath] = process.argv.slice(2).filter(a => !a.startsWith('--'));
const STEADY = process.argv.includes('--steady');
const wait = ms => new Promise(r => setTimeout(r, ms));
const TABS = ['menagerie', 'den', 'ring', 'shop', 'collection', 'objectives'];

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
  const page = await ctx.newPage(); page.setDefaultTimeout(180000);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  const skip = () => page.evaluate(() => { for (const s of ['#tut-skip', '#help-close']) document.querySelector(s)?.click(); });
  await page.goto(url, { waitUntil: 'commit' }); await page.waitForSelector('#tabs .tab'); await skip(); await wait(500);
  await page.evaluate(async () => {
    const { S } = await import('state'); const { makeBaseCreature } = await import('creature');
    const { placeCreature, buyHabitat } = await import('economy'); const { saveGame } = await import('save');
    const { registerDiscovery } = await import('fusion');
    S.resources.coins = 1e9;
    for (const b of ['volcanic', 'tundra', 'reef']) buyHabitat(b);
    S.resources.coins = 5e5;
    const els = ['ember', 'stone', 'frost', 'tide', 'grove'];
    const rar = ['common', 'uncommon', 'rare', 'common'];
    for (let i = 0; i < 16; i++) {
      const c = makeBaseCreature({ element: els[i % 5], rarity: rar[i % 4], seed: 1000 + i * 7919 });
      S.creatures[c.id] = c;
      registerDiscovery(c);
      if (i < 12) placeCreature(c, S.habitatOrder[i % S.habitatOrder.length]); else c.habitatId = null;
    }
    S.tutorial.done = true;
    if (S.battle?.tour) S.battle.tour.done = true;
    saveGame();
  });

  // Fresh page load on the seeded save: everything below is measured with the CPU throttled.
  await page.reload({ waitUntil: 'commit' }); await page.waitForSelector('#tabs .tab'); await skip();
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Performance.enable');
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  await wait(5000);
  const habitats = await page.$$eval('#tab-menagerie .habitat', h => h.length);
  const cards = await page.$$eval('#tab-menagerie .creature-card', h => h.length);

  await page.evaluate(() => {
    window.__lt = [];
    new PerformanceObserver(l => { for (const e of l.getEntries()) window.__lt.push({ t: e.startTime, d: e.duration }); }).observe({ type: 'longtask', buffered: false });
    window.__res = [];
    new PerformanceObserver(l => { for (const e of l.getEntries()) if (/assets\//.test(e.name)) window.__res.push(e.startTime); }).observe({ type: 'resource' });
    window.__added = 0;
    new MutationObserver(list => { for (const r of list) for (const n of r.addedNodes) if (n.nodeType === 1) window.__added += 1 + n.getElementsByTagName('*').length; })
      .observe(document.getElementById('main'), { childList: true, subtree: true });
    // Art boxes in the active panel that are on screen.
    const visibleBoxes = () => {
      const p = document.querySelector('#main .panel.active');
      if (!p) return [];
      return [...p.querySelectorAll('.art, .art-big, .dex-cell.found, [data-art-state]')].filter(el => {
        const r = el.getBoundingClientRect();
        return r.width > 0 && r.bottom > 0 && r.top < innerHeight;
      });
    };
    const isBlank = el => !el.querySelector('image[href]:not([href=""]), img[src]');
    // Tap a tab: time the click handler, the first frame after it, and the frame where the last on-screen
    // art box stopped showing its silhouette.
    window.__switch = name => new Promise(done => {
      const btn = document.querySelector(`#tabs .tab[data-tab="${name}"]`);
      const lt0 = window.__lt.length, rs0 = window.__res.length, ad0 = window.__added;
      console.timeStamp(`sw-start-${name}`);
      const t0 = performance.now();
      btn.click();
      const handler = performance.now() - t0;
      let firstFrame = null, blankFrames = 0, frames = 0, lastBlank = 0, boxes = 0;
      const step = ts => {
        frames++;
        const vb = visibleBoxes(); boxes = Math.max(boxes, vb.length);
        const blank = vb.filter(isBlank).length;
        const now = performance.now();
        if (firstFrame === null) firstFrame = now - t0;
        if (blank) { blankFrames++; lastBlank = now - t0; }
        if (now - t0 < 1500) requestAnimationFrame(step);
        else {
          console.timeStamp(`sw-end-${name}`);
          const lt = window.__lt.slice(lt0);
          done({ handlerMs: +handler.toFixed(1), firstFrameMs: +firstFrame.toFixed(1),
            allArtShownMs: blankFrames ? +lastBlank.toFixed(1) : +firstFrame.toFixed(1),
            framesWithSilhouette: blankFrames, artBoxesOnScreen: boxes,
            longTasks: lt.length, longTaskMs: Math.round(lt.reduce((a, e) => a + e.d, 0)), longestTaskMs: Math.round(Math.max(0, ...lt.map(e => e.d))),
            assetRequests: window.__res.length - rs0, nodesAdded: window.__added - ad0 });
        }
      };
      requestAnimationFrame(step);
    });
  });

  const metrics = async () => Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(m => [m.name, m.value]));
  await browser.startTracing(page, { categories: ['devtools.timeline', 'disabled-by-default-devtools.timeline'] });

  const route = [...TABS.slice(1), ...TABS.slice(0, -1).reverse(), ...TABS.slice(1), 'menagerie'];
  const seen = new Set(['menagerie']);
  const switches = [];
  for (const name of route) {
    const m0 = await metrics();
    const r = await page.evaluate(n => window.__switch(n), name);
    const m1 = await metrics();
    r.tab = name; r.visit = seen.has(name) ? 'repeat' : 'first'; seen.add(name);
    r.layoutMs = +((m1.LayoutDuration - m0.LayoutDuration) * 1000).toFixed(1);
    r.styleMs = +((m1.RecalcStyleDuration - m0.RecalcStyleDuration) * 1000).toFixed(1);
    r.scriptMs = +((m1.ScriptDuration - m0.ScriptDuration) * 1000).toFixed(1);
    switches.push(r);
    await wait(300);
  }
  const trace = JSON.parse((await browser.stopTracing()).toString()).traceEvents || [];
  // Attribute image decode events to each switch window (TimeStamp marks are in trace time).
  const marks = trace.filter(e => e.name === 'TimeStamp' && /sw-(start|end)-/.test(e.args?.data?.message || ''))
    .map(e => ({ msg: e.args.data.message, ts: e.ts }));
  const decodes = trace.filter(e => /Decode Image|ImageDecodeTask|Decode LazyPixelRef/.test(e.name) && e.ph !== 'E');
  let mi = 0;
  for (const s of switches) {
    const st = marks[mi++], en = marks[mi++];
    if (!st || !en) continue;
    const ds = decodes.filter(e => e.ts >= st.ts && e.ts <= en.ts);
    s.imageDecodes = ds.length;
    s.decodeMs = +(ds.reduce((a, e) => a + (e.dur || 0), 0) / 1000).toFixed(1);
  }

  let steady = null, leak = null;
  if (STEADY) {
    steady = {};
    for (const name of TABS) {
      await page.evaluate(n => window.__switch(n), name);
      await wait(1000);
      const h0 = (await metrics()).JSHeapUsedSize;
      const r = await page.evaluate(() => new Promise(done => {
        const d = []; let last = performance.now(); const end = last + 30000;
        const lt0 = window.__lt.length;
        const f = ts => { const now = performance.now(); d.push(now - last); last = now; if (now < end) requestAnimationFrame(f); else done({ d, lt: window.__lt.slice(lt0) }); };
        requestAnimationFrame(f);
      }));
      const h1 = (await metrics()).JSHeapUsedSize;
      const d = r.d.slice(1).sort((a, b) => a - b);
      const pct = p => +d[Math.min(d.length - 1, Math.floor(d.length * p))].toFixed(1);
      steady[name] = { frames: d.length, p50: pct(0.5), p95: pct(0.95), p99: pct(0.99), worstMs: +d[d.length - 1].toFixed(1),
        droppedFrames: d.filter(x => x > 25).length, longTasks: r.lt.length, longestTaskMs: Math.round(Math.max(0, ...r.lt.map(e => e.d))),
        heapGrowthKB: Math.round((h1 - h0) / 1024) };
    }
    // Leak check: 50 tab switches, garbage collected before and after.
    await cdp.send('HeapProfiler.enable');
    await cdp.send('HeapProfiler.collectGarbage'); await wait(500);
    const a = await metrics();
    for (let i = 0; i < 50; i++) { await page.evaluate(n => document.querySelector(`#tabs .tab[data-tab="${n}"]`).click(), TABS[i % 6]); await wait(150); }
    await page.evaluate(n => document.querySelector(`#tabs .tab[data-tab="${n}"]`).click(), 'menagerie'); await wait(1500);
    await cdp.send('HeapProfiler.collectGarbage'); await wait(500);
    const b = await metrics();
    leak = { heapBeforeKB: Math.round(a.JSHeapUsedSize / 1024), heapAfterKB: Math.round(b.JSHeapUsedSize / 1024),
      domNodesBefore: a.Nodes, domNodesAfter: b.Nodes, listenersBefore: a.JSEventListeners, listenersAfter: b.JSEventListeners };
  }

  const out = { label, habitats, cards, switches, steady, leak, errors };
  if (outPath) fs.writeFileSync(outPath, JSON.stringify(out, null, 1));
  const cols = ['tab', 'visit', 'handlerMs', 'firstFrameMs', 'allArtShownMs', 'framesWithSilhouette', 'artBoxesOnScreen', 'longTasks', 'longestTaskMs', 'assetRequests', 'imageDecodes', 'decodeMs', 'nodesAdded', 'layoutMs', 'styleMs', 'scriptMs'];
  console.log(label, `habitats=${habitats} cards=${cards}`);
  console.table(switches.map(s => Object.fromEntries(cols.map(c => [c, s[c]]))));
  if (steady) { console.table(steady); console.log(leak); }
  if (errors.length) console.log('errors', errors);
  await browser.close();
})();
