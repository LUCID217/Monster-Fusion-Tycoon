// tools/audit_sharpness.mjs — is every picture at least as sharp as the screen showing it? (Eugene, 23 Dec 2026)
//   NODE_PATH=<global node_modules> node tools/audit_sharpness.mjs [shots-dir]
// Opens each screen on a phone (3x), a laptop (1.25x) and a 2x desktop with a seeded menagerie, and lists every picture
// drawn larger than its file (device pixels per picture pixel over 1.1), plus console errors and sideways overflow.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { existsSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
const { chromium } = createRequire(import.meta.url)('playwright');
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..'), OUT = process.argv[2];
if (OUT) mkdirSync(OUT, { recursive: true });
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.mp3': 'audio/mpeg', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };
const server = createServer(async (req, res) => {
  const p = join(ROOT, decodeURIComponent(req.url.split('?')[0]).replace(/^\/$/, '/index.html'));
  if (!existsSync(p)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'content-type': MIME[extname(p)] || 'application/octet-stream' }); res.end(await readFile(p));
}).listen(0);
await new Promise(r => server.once('listening', r));
const BASE = `http://localhost:${server.address().port}/`;
const browser = await chromium.launch();
const SCREENS = [['phone', 412, 915, 3], ['laptop', 1280, 800, 1.25], ['desktop2x', 1440, 900, 2]];
let soft = 0, bad = 0;
for (const [dev, width, height, deviceScaleFactor] of SCREENS) {
  const page = await (await browser.newContext({ viewport: { width, height }, deviceScaleFactor })).newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message)); page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(BASE); await page.waitForSelector('#tabs .tab'); await page.waitForTimeout(400);
  for (const s of ['#help-close', '#tut-skip']) { const b = await page.$(s); if (b) { await b.click(); await page.waitForTimeout(150); } }
  await page.evaluate(async () => {
    const { S } = await import('/js/state.js'), Cr = await import('/js/creature.js'), U = await import('/js/ui.js');
    if (S.battle?.tour) S.battle.tour.done = true;
    if (S.moneyHints) Object.assign(S.moneyHints, { coins: true, essence: true, relics: true });
    ['ember', 'tide', 'grove', 'frost', 'stone', 'ember', 'tide', 'grove'].forEach((element, i) => {
      const c = { ...Cr.makeBaseCreature({ element, rarity: ['rare', 'common', 'epic'][i % 3], seed: 7700 + i }), habitatId: i < 3 ? S.habitatOrder[0] : null };
      S.creatures[c.id] = c;
    });
    Object.assign(S.resources, { coins: 125000, essence: 840, relics: 30 });
    S.habitats[S.habitatOrder[0]].pool = 340;
    U.renderResources(); U.renderActiveTab();
  });
  const look = async name => {
    await page.waitForTimeout(1100);
    if (OUT) await page.screenshot({ path: join(OUT, `${dev}-${name}.png`) });
    const r = await page.evaluate(async () => {
      const d = devicePixelRatio, out = [], seen = new Set();
      const add = (what, need) => { if (need > 1.1 && !seen.has(what)) { seen.add(what); out.push(`${need.toFixed(2)}x ${what}`); } };
      const vis = r => r.width > 2 && r.height > 2 && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth;
      for (const i of document.querySelectorAll('img')) {
        const r = i.getBoundingClientRect(), cs = getComputedStyle(i);
        if (!vis(r) || !i.naturalWidth || cs.opacity === '0' || i.closest('.hi .hm-art')) continue;
        if (i.closest('.sc-layer, .fr-pic')?.querySelector('.sc-hi.ready') && !i.matches('.sc-hi')) continue;
        const kx = i.offsetWidth / i.naturalWidth, ky = i.offsetHeight / i.naturalHeight;
        add(`${i.currentSrc.split('/assets/')[1]?.split('?')[0]} (${i.naturalWidth}px shown at ${Math.round(i.offsetWidth * d)}) in ${i.parentElement.className || i.parentElement.id}`, (cs.objectFit === 'cover' ? Math.max(kx, ky) : cs.objectFit === 'contain' ? Math.min(kx, ky) : Math.max(kx, ky)) * d);
      }
      const size = new Map();
      for (const e of document.querySelectorAll('body *')) for (const ps of [null, '::before', '::after']) {
        const cs = getComputedStyle(e, ps); if (!cs.backgroundImage.includes('url(')) continue;
        if (ps && cs.content === 'none') continue;
        const r = e.getBoundingClientRect(); if (!vis(r)) continue;
        for (const m of cs.backgroundImage.matchAll(/url\("([^"]+)"\)/g)) {
          if (m[1].startsWith('data:')) continue;
          if (!size.has(m[1])) { const im = new Image(); im.src = m[1]; try { await im.decode(); size.set(m[1], [im.naturalWidth, im.naturalHeight]); } catch { size.set(m[1], null); } }
          const n = size.get(m[1]); if (!n) continue;
          const bs = cs.backgroundSize.split(',').pop().trim(), kx = r.width / n[0], ky = r.height / n[1];
          const k = bs === 'cover' ? Math.max(kx, ky) : bs === 'contain' ? Math.min(kx, ky) : /px/.test(bs) ? parseFloat(bs) / n[0] : 0;
          add(`bg ${m[1].split('/assets/')[1]?.split('?')[0]} (${n[0]}x${n[1]}) on ${e.id || e.className}${ps || ''}`, k * d);
        }
      }
      return { out, over: document.documentElement.scrollWidth - innerWidth };
    });
    if (r.over > 1) { bad++; console.log(`${dev} ${name}: OVERFLOW ${r.over}px`); }
    for (const l of r.out) { soft++; console.log(`${dev} ${name}: ${l}`); }
  };
  const tab = t => page.click(`#tabs .tab[data-tab="${t}"]`);
  await look('home');
  const world = await page.$('#hm-world'); if (world) { await world.click(); await look('world'); await page.evaluate(() => scrollTo(0, innerHeight)); await look('world-list'); }
  await tab('den'); await look('den-empty');
  await page.locator('#den-roster .creature-card').nth(1).click(); await look('den-one');
  await page.locator('#den-roster .creature-card').nth(2).click(); await look('den-two');
  await tab('shop'); await look('shop'); await page.evaluate(() => scrollTo(0, 700)); await look('shop-low');
  await tab('ring'); await look('ring');
  await tab('collection'); await look('book');
  await tab('objectives'); await look('goals');
  await page.evaluate(async () => { const { S } = await import('/js/state.js'); (await import('/js/ui.js')).showCreatureModal(Object.values(S.creatures).at(-1)); }); await look('card');
  await page.evaluate(async () => { const { S } = await import('/js/state.js'); (await import('/js/ui.js')).closeModal(); (await import('/js/ui_fusion_reveal.js')).playFusionReveal(Object.values(S.creatures).at(-1), { isNew: true }); }); await look('reveal');
  await page.evaluate(async () => { document.querySelector('#fusion-reveal')?.remove(); const { S } = await import('/js/state.js'); (await import('/js/ui_hatch.js')).showHatch(Object.values(S.creatures).at(-1), { eggKey: 'ember' }); }); await look('hatch');
  console.log(`${dev}: errors ${errors.length} ${[...new Set(errors)].slice(0, 4).join(' | ')}`, await page.evaluate(async () => JSON.stringify((await import('/js/music.js')).musicState())));
  bad += errors.length;
}
await browser.close(); server.close();
console.log(`SHARPNESS: ${soft} soft pictures, ${bad} other faults`);
process.exit(0);
