// Brief 092: habitat islands cost on the phone profile.
//   NODE_PATH=<global node_modules> node tools/measure_islands.cjs <url of the built game's index.html> [runs]
// 390x844 at 3x, touch, CPU 4x slower, a keeper with 5 habitats and 15 placed creatures. Measures:
//   1. frame times while a finger swipes across the islands and back (3/4 and 5/5 views);
//   2. frame times sitting on the Habitats tab for 4 s (the bob running, income ticks) with islands on and off;
//   3. a switch to the Habitats tab (time to build it and to its first painted frame), islands on and off.
const { chromium } = require('playwright');
const url = process.argv[2], runs = Number(process.argv[3] || 3);
const wait = ms => new Promise(r => setTimeout(r, ms));
const pct = (a, p) => { const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(p * s.length))]; };
const mean = a => a.reduce((x, y) => x + y, 0) / a.length;
const stats = d => ({ frames: d.length, meanMs: +mean(d).toFixed(1), p95Ms: +pct(d, 0.95).toFixed(1), maxMs: +Math.max(...d).toFixed(1), over20ms: d.filter(x => x > 20).length });

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(url); await page.waitForSelector('#tabs .tab'); await wait(400);
  await page.evaluate(() => { for (const s of ['#tut-skip', '#help-close']) document.querySelector(s)?.click(); });
  const mod = n => new URL(url).pathname.endsWith('.html') ? n : `/js/${n}.js`; // the built page maps bare names
  const m = { ui: mod('ui'), config: mod('config'), state: mod('state'), creature: mod('creature'), economy: mod('economy'), wallet: mod('wallet'), islands: mod('ui_islands') };
  await page.evaluate(async m => {
    const { S } = await import(m.state); const { makeBaseCreature } = await import(m.creature);
    const E = await import(m.economy); const W = await import(m.wallet); const { switchTab } = await import(m.ui);
    W.grant('coins', 1e7, 'measure');
    for (const b of ['ember', 'stone', 'frost', 'tide']) E.buyHabitat(b);
    S.habitatOrder.forEach(hid => { S.habitats[hid].level = 2; });
    const els = ['ember', 'stone', 'frost', 'tide', 'grove'];
    for (let i = 0; i < 15; i++) { const c = makeBaseCreature({ element: els[i % 5], rarity: 'common', seed: 7700 + i }); S.creatures[c.id] = c; E.placeCreature(c, S.habitatOrder[i % 5]); }
    switchTab('menagerie');
  }, m);
  const set = (key, val) => page.evaluate(async ({ m, key, val }) => {
    const { CONFIG } = await import(m.config); const { renderActiveTab } = await import(m.ui); const I = await import(m.islands);
    if (key === 'islands') CONFIG.ui.islands = val; else I.setIslandView(val);
    renderActiveTab();
  }, { m, key, val });
  // Walk every island once so its pictures are in (a keeper who has looked around), then back to the first.
  await set('islands', true); await wait(800);
  for (let i = 0; i < 5; i++) { await page.evaluate(() => document.querySelector('#isl-next')?.click()); await wait(500); }
  for (let i = 0; i < 5; i++) { await page.evaluate(() => document.querySelector('#isl-prev')?.click()); await wait(150); }
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  const frames = ms => page.evaluate(ms => new Promise(done => {
    const d = []; let last = performance.now(); const end = last + ms;
    const f = now => { d.push(now - last); last = now; if (now < end) requestAnimationFrame(f); else done(d); };
    requestAnimationFrame(f);
  }), ms);
  const vp = await page.$eval('#isl-viewport', n => { n.scrollIntoView({ block: 'center' }); const r = n.getBoundingClientRect(); return { x: r.left, y: Math.round(r.top + r.height / 2), w: r.width }; });
  const swipe = async dir => { // a finger swipe of 55% of the width over about 160 ms
    const x0 = vp.x + vp.w * (dir > 0 ? 0.78 : 0.22), x1 = x0 - dir * vp.w * 0.55;
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x0, y: vp.y }] });
    for (let i = 1; i <= 10; i++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x0 + (x1 - x0) * i / 10, y: vp.y }] }); await wait(16); }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await wait(420);
    seen.push(await page.evaluate(() => document.querySelector('#isl-n')?.textContent));
  };
  const swipeRun = async view => {
    await set('view', view); await wait(600);
    const rec = frames(8 * 600 + 400);
    for (let k = 0; k < 4; k++) await swipe(1);
    for (let k = 0; k < 4; k++) await swipe(-1);
    return rec;
  };
  // Where the long frames fall: time since the finger last lifted (pointerup on the island strip).
  await page.evaluate(() => {
    window.__up = 0; window.__late = [];
    document.querySelector('#isl-stage').addEventListener('pointerup', () => { window.__up = performance.now(); });
    let last = performance.now();
    const f = now => { if (now - last > 20 && window.__up) window.__late.push(Math.round(now - window.__up)); last = now; requestAnimationFrame(f); };
    requestAnimationFrame(f);
  });
  const seen = [];
  const sw = { '34': [], '55': [] };
  for (let i = 0; i < runs; i++) for (const v of (i % 2 ? ['55', '34'] : ['34', '55'])) sw[v].push(...await swipeRun(v));
  const islands = seen.join(''); // the island in the middle after each swipe: 2345 then 4321, per run and view
  const lateMs = await page.evaluate(() => window.__late.slice().sort((a, b) => a - b));
  // Sitting on the tab: islands on (bob + ticks) and off (the old list + ticks).
  const idle = { on: [], off: [] };
  for (let i = 0; i < runs; i++) for (const on of (i % 2 ? [false, true] : [true, false])) {
    await set('islands', on); await wait(500); idle[on ? 'on' : 'off'].push(...await frames(4000));
  }
  await set('islands', true); await set('view', '34');
  // A switch to the Habitats tab.
  const switchTo = name => page.evaluate(async name => {
    await new Promise(r => requestAnimationFrame(() => r()));
    const t0 = performance.now();
    document.querySelector(`#tabs .tab[data-tab="${name}"]`).click();
    const built = performance.now() - t0;
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => r())));
    return { built, painted: performance.now() - t0 };
  }, name);
  const tab = { on: [], off: [] };
  for (let i = 0; i < runs * 3; i++) for (const on of (i % 2 ? [true, false] : [false, true])) {
    await set('islands', on); await switchTo('den'); await wait(250);
    tab[on ? 'on' : 'off'].push(await switchTo('menagerie')); await wait(250);
  }
  const tsum = k => ({ switches: tab[k].length, buildMs: +mean(tab[k].map(r => r.built)).toFixed(1), paintMs: +mean(tab[k].map(r => r.painted)).toFixed(1), paintP95: +pct(tab[k].map(r => r.painted), 0.95).toFixed(1) });
  console.log(JSON.stringify({ url, profile: '390x844 @3x, touch, CPU 4x; 5 habitats, 15 creatures', runs, islandAfterEachSwipe: islands, longFramesMsAfterLift: lateMs,
    swiping: { view34: stats(sw['34']), view55: stats(sw['55']) },
    sittingOnTab: { islandsOn: stats(idle.on), islandsOff: stats(idle.off) },
    switchToHabitats: { islandsOn: tsum('on'), islandsOff: tsum('off') }, errors }, null, 2));
  await browser.close();
})();
