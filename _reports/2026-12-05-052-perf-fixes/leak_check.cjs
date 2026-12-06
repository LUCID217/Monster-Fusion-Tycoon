// Brief 034 Part D: leak check over 4 x 50 tab switches (garbage collected after each 50), same phone profile and
// seeded mid-game save as measure_tabs.cjs (report 049).
//   NODE_PATH=<global node_modules> node leak_check.cjs <url of built page> <label>
const { chromium } = require('playwright');
const wait = ms => new Promise(r => setTimeout(r, ms));
const TABS = ['menagerie', 'den', 'ring', 'shop', 'collection', 'objectives'];
(async () => {
  const [url, label = url] = process.argv.slice(2);
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
  const page = await ctx.newPage(); page.setDefaultTimeout(180000);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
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
  await page.reload({ waitUntil: 'commit' }); await page.waitForSelector('#tabs .tab'); await skip();
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Performance.enable');
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  await cdp.send('HeapProfiler.enable');
  await wait(4000);
  const metrics = async () => Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(m => [m.name, m.value]));
  const sample = async () => {
    await cdp.send('HeapProfiler.collectGarbage'); await wait(500);
    const m = await metrics();
    return { heapKB: Math.round(m.JSHeapUsedSize / 1024), nodes: m.Nodes, listeners: m.JSEventListeners };
  };
  const rows = [{ after: 0, ...(await sample()) }];
  for (let round = 1; round <= 4; round++) {
    for (let i = 0; i < 50; i++) { await page.evaluate(n => document.querySelector(`#tabs .tab[data-tab="${n}"]`).click(), TABS[i % 6]); await wait(150); }
    await page.evaluate(() => document.querySelector('#tabs .tab[data-tab="menagerie"]').click()); await wait(1500);
    rows.push({ after: round * 50, ...(await sample()) });
  }
  console.log(label);
  console.table(rows);
  console.log(JSON.stringify({ label, rows, errors }));
  await browser.close();
})();
