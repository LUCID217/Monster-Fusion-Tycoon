// Brief 090 (brief 047 part A 5): showcase card cost on the phone profile.
//   NODE_PATH=<global node_modules> node tools/measure_cards.cjs <url of the built game> [runs]
// 390x844 at 3x, touch, CPU 4x slower. Measures:
//   1. opening the creature window, cards off vs on (CONFIG.cards.enabled), alternating, the picture already decoded:
//      the time to build it (synchronous) and to its first painted frame;
//   2. frame times while a finger drags the card back and forth for 4 s, against 4 s of the same window left still.
const { chromium } = require('playwright');
const url = process.argv[2], runs = Number(process.argv[3] || 12);
const wait = ms => new Promise(r => setTimeout(r, ms));
const pct = (a, p) => { const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(p * s.length))]; };
const mean = a => a.reduce((x, y) => x + y, 0) / a.length;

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
  const m = { ui: mod('ui'), state: mod('state'), config: mod('config') };
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  // Warm: open once each way so the picture is decoded and pooled.
  const open = on => page.evaluate(async ({ m, on }) => {
    const { showCreatureModal, closeModal } = await import(m.ui); const { S } = await import(m.state); const { CONFIG } = await import(m.config);
    closeModal(); CONFIG.cards.enabled = on;
    const c = Object.values(S.creatures)[0];
    await new Promise(r => requestAnimationFrame(() => r()));
    const t0 = performance.now();
    showCreatureModal(c);
    const built = performance.now() - t0;
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => r())));
    return { built, painted: performance.now() - t0 };
  }, { m, on });
  for (const on of [false, true, false, true]) { await open(on); await wait(800); }
  const res = { off: [], on: [] };
  for (let i = 0; i < runs; i++) for (const on of (i % 2 ? [true, false] : [false, true])) { res[on ? 'on' : 'off'].push(await open(on)); await wait(300); }
  const sum = k => ({ buildMs: +mean(res[k].map(r => r.built)).toFixed(1), paintMs: +mean(res[k].map(r => r.painted)).toFixed(1), paintP95: +pct(res[k].map(r => r.painted), 0.95).toFixed(1) });
  const openTimes = { cardsOff: sum('off'), cardsOn: sum('on') };
  // Frame times: still, then dragging.
  await open(true); await wait(1500);
  const box = await page.$eval('#modal .show-card', n => { const r = n.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; });
  const frames = ms => page.evaluate(ms => new Promise(done => {
    const d = []; let last = performance.now(); const end = last + ms;
    const f = now => { d.push(now - last); last = now; if (now < end) requestAnimationFrame(f); else done(d); };
    requestAnimationFrame(f);
  }), ms);
  const still = await frames(4000);
  const cx = box.x + box.w / 2, cy = Math.round(box.y + box.h * 0.4);
  const dragging = frames(4000);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: Math.round(cx), y: cy }] });
  const t0 = Date.now();
  let maxTilt = 0;
  while (Date.now() - t0 < 4000) {
    const t = (Date.now() - t0) / 1000;
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: Math.round(cx + Math.sin(t * 5) * box.w * 0.42), y: cy + Math.round(Math.min(1, t) * Math.cos(t * 3) * 20) }] }); // starts sideways: an upward start is the page's scroll
    maxTilt = Math.max(maxTilt, Math.abs(await page.$eval('#modal .show-card', n => n.__tilt ? n.__tilt.y : 0)));
    await wait(16);
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  const drag = await dragging;
  const stats = d => ({ frames: d.length, meanMs: +mean(d).toFixed(1), p95Ms: +pct(d, 0.95).toFixed(1), maxMs: +Math.max(...d).toFixed(1), over20ms: d.filter(x => x > 20).length });
  console.log(JSON.stringify({ url, profile: '390x844 @3x, touch, CPU 4x', runs, openTimes, framesStill: stats(still), framesDragging: stats(drag), maxTiltDeg: +maxTilt.toFixed(1), errors }, null, 2));
  await browser.close();
})();
