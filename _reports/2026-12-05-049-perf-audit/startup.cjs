// Brief 034 A4: what blocks first paint. Fresh browser, phone profile, CPU 4x, local server (no network throttle),
// seeded mid-game save, service worker blocked (a first visit). Prints paint marks and the biggest main-thread
// work before first contentful paint and before the first creature picture.
const { chromium } = require('playwright');
const wait = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const [url, label] = process.argv.slice(2);
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
  const p = await ctx.newPage(); p.setDefaultTimeout(180000);
  const skip = () => p.evaluate(() => { for (const s of ['#tut-skip', '#help-close']) document.querySelector(s)?.click(); });
  await p.goto(url, { waitUntil: 'commit' }); await p.waitForSelector('#tabs .tab'); await skip(); await wait(500);
  await p.evaluate(async () => {
    const { S } = await import('state'); const { makeBaseCreature } = await import('creature');
    const { placeCreature, buyHabitat } = await import('economy'); const { saveGame } = await import('save');
    S.resources.coins = 1e9; for (const bb of ['volcanic', 'tundra', 'reef']) buyHabitat(bb); S.resources.coins = 5e5;
    const els = ['ember', 'stone', 'frost', 'tide', 'grove'];
    for (let i = 0; i < 12; i++) { const c = makeBaseCreature({ element: els[i % 5], rarity: 'common', seed: 1000 + i * 7919 }); S.creatures[c.id] = c; placeCreature(c, S.habitatOrder[i % 4]); }
    S.tutorial.done = true; saveGame();
  });
  const results = [];
  for (let run = 0; run < 3; run++) {
    const p2 = await ctx.newPage(); p2.setDefaultTimeout(180000);
    const cdp = await ctx.newCDPSession(p2);
    await cdp.send('Network.enable'); await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    await p2.addInitScript(() => {
      window.__firstPic = null;
      const chk = () => {
        const pic = document.querySelector('#tab-menagerie .creature-card image[data-key]');
        if (pic && window.__firstPic === null) window.__firstPic = performance.now(); else requestAnimationFrame(chk);
      };
      requestAnimationFrame(chk);
      window.__lt = []; new PerformanceObserver(l => { for (const e of l.getEntries()) window.__lt.push([Math.round(e.startTime), Math.round(e.duration)]); }).observe({ type: 'longtask', buffered: true });
    });
    if (run === 0) await b.startTracing(p2, { categories: ['devtools.timeline', 'v8', 'disabled-by-default-devtools.timeline'] });
    await p2.goto(url, { waitUntil: 'commit' });
    await p2.waitForFunction(() => window.__firstPic !== null);
    await wait(1500);
    const r = await p2.evaluate(() => {
      const nav = performance.getEntriesByType('navigation')[0];
      const fcp = performance.getEntriesByName('first-contentful-paint')[0]?.startTime;
      return { fcp: Math.round(fcp), domContentLoaded: Math.round(nav.domContentLoadedEventEnd), firstCreaturePicture: Math.round(window.__firstPic), longTasks: window.__lt };
    });
    if (run === 0) {
      const ev = JSON.parse((await b.stopTracing()).toString()).traceEvents;
      const nav = ev.find(e => e.name === 'navigationStart' || e.name === 'NavigationStart' || e.name === 'markAsMainFrame');
      const t0 = Math.min(...ev.filter(e => e.name === 'ResourceSendRequest').map(e => e.ts));
      const main = ev.filter(e => e.ph === 'X' && e.dur > 3000 && ['ParseHTML', 'EvaluateScript', 'v8.compile', 'v8.compileModule', 'v8.evaluateModule', 'Layout', 'UpdateLayoutTree', 'Paint', 'FunctionCall', 'TimerFire', 'RunTask', 'Decode Image', 'ImageDecodeTask', 'ParseAuthorStyleSheet', 'v8.parseOnBackground', 'ModuleEvaluate'].includes(e.name));
      r.biggest = main.filter(e => e.name !== 'RunTask').sort((a, b) => b.dur - a.dur).slice(0, 12).map(e => `${e.name} @${Math.round((e.ts - t0) / 1000)}ms ${Math.round(e.dur / 1000)}ms ${e.args?.data?.url ? e.args.data.url.slice(-30) : ''}`);
    }
    results.push(r);
    await p2.close();
  }
  console.log(label, JSON.stringify(results, null, 1));
  await b.close();
})();
