// Brief 091: faux 3D menus cost on the phone profile.
//   NODE_PATH=<global node_modules> node tools/measure_menus.cjs <url of the built game> [runs]
// 390x844 at 3x, touch, CPU 4x slower. Faux 3D off and on (CONFIG.ui.faux3d), alternating in one page, measures:
//   1. a tab switch: the time to build the tab (synchronous) and to its first painted frame, over every main tab;
//   2. frame times while a finger taps through all six tabs, one tap every 300 ms.
const { chromium } = require('playwright');
const url = process.argv[2], runs = Number(process.argv[3] || 6);
const wait = ms => new Promise(r => setTimeout(r, ms));
const pct = (a, p) => { const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(p * s.length))]; };
const mean = a => a.reduce((x, y) => x + y, 0) / a.length;
const TABS = ['menagerie', 'den', 'shop', 'ring', 'collection', 'objectives'];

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
  const m = { ui: mod('ui'), config: mod('config') };
  const look = on => page.evaluate(async ({ m, on }) => {
    const { CONFIG } = await import(m.config); const { applyLook } = await import(m.ui);
    CONFIG.ui.faux3d = on; applyLook();
  }, { m, on });
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  // 1. One tab switch, timed in the page.
  const switchTo = name => page.evaluate(async name => {
    await new Promise(r => requestAnimationFrame(() => r()));
    const t0 = performance.now();
    document.querySelector(`#tabs .tab[data-tab="${name}"]`).click();
    const built = performance.now() - t0;
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => r())));
    return { built, painted: performance.now() - t0 };
  }, name);
  for (const on of [false, true]) { await look(on); for (const t of TABS) { await switchTo(t); await wait(150); } } // warm
  const res = { off: [], on: [] };
  for (let i = 0; i < runs; i++) for (const on of (i % 2 ? [true, false] : [false, true])) {
    await look(on); await wait(200);
    for (const t of TABS) { res[on ? 'on' : 'off'].push(await switchTo(t)); await wait(200); }
  }
  const sum = k => ({ switches: res[k].length, buildMs: +mean(res[k].map(r => r.built)).toFixed(1), paintMs: +mean(res[k].map(r => r.painted)).toFixed(1),
    paintP95: +pct(res[k].map(r => r.painted), 0.95).toFixed(1) });
  // 2. Frame times while a finger taps through the tabs.
  const frames = ms => page.evaluate(ms => new Promise(done => {
    const d = []; let last = performance.now(); const end = last + ms;
    const f = now => { d.push(now - last); last = now; if (now < end) requestAnimationFrame(f); else done(d); };
    requestAnimationFrame(f);
  }), ms);
  const centres = await page.$$eval('#tabs .tab', ns => ns.map(n => { const r = n.getBoundingClientRect(); return { tab: n.dataset.tab, x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) }; }));
  const tapRun = async on => {
    await look(on); await wait(400);
    const rec = frames(TABS.length * 2 * 300 + 300);
    for (let k = 0; k < 2; k++) for (const c of centres) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: c.x, y: c.y }] });
      await wait(60);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await wait(240);
    }
    return rec;
  };
  const tapFrames = { off: [], on: [] };
  for (let i = 0; i < Math.max(2, Math.ceil(runs / 2)); i++) for (const on of (i % 2 ? [true, false] : [false, true])) tapFrames[on ? 'on' : 'off'].push(...await tapRun(on));
  const stats = d => ({ frames: d.length, meanMs: +mean(d).toFixed(1), p95Ms: +pct(d, 0.95).toFixed(1), maxMs: +Math.max(...d).toFixed(1), over20ms: d.filter(x => x > 20).length });
  console.log(JSON.stringify({ url, profile: '390x844 @3x, touch, CPU 4x', runs,
    tabSwitch: { faux3dOff: sum('off'), faux3dOn: sum('on') },
    tappingThroughTabs: { faux3dOff: stats(tapFrames.off), faux3dOn: stats(tapFrames.on) }, errors }, null, 2));
  await browser.close();
})();
