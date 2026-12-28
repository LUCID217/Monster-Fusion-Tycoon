// Look test (28 Dec 2026): real game screens at 1080x1920 for each ?look=.  node tools/look/shots.mjs <out-dir> [today,a,b]
// A throwaway browser with a made-up save: it never touches a real one. Also prints the contrast of every text on screen.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
const { chromium } = createRequire(import.meta.url)('playwright');
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const OUT = process.argv[2], LOOKS = (process.argv[3] || 'today,a,b').split(',');
mkdirSync(OUT, { recursive: true });
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.json': 'application/json', '.webmanifest': 'application/manifest+json' };
const server = createServer(async (req, res) => {
  const path = join(ROOT, decodeURIComponent(req.url.split('?')[0]).replace(/^\/$/, '/index.html'));
  if (!path.startsWith(ROOT) || !existsSync(path)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'content-type': MIME[extname(path)] || 'application/octet-stream' });
  res.end(await readFile(path));
});
await new Promise(r => server.listen(0, r));
const browser = await chromium.launch();
// Every visible piece of text: its box and colour, so the picture behind it can be measured (tools/look/contrast.py).
const texts = page => page.evaluate(() => {
  const out = [], top = document.querySelector('#fusion-reveal, #hatch:not(.hidden)');
  const w = document.createTreeWalker(top || document.body, NodeFilter.SHOW_TEXT);
  for (let n; (n = w.nextNode());) {
    const t = n.textContent.trim(), e = n.parentElement;
    if (!t || !e.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
    const r = document.createRange(); r.selectNodeContents(n); const b = r.getBoundingClientRect(), s = getComputedStyle(e);
    if (b.width < 4 || b.top < 0 || b.bottom > innerHeight || b.left < 0 || b.right > innerWidth) continue;
    if (!top && !e.contains(document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2)) && !document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2)?.contains(e)) continue;
    out.push({ t: t.slice(0, 40), x: b.x, y: b.y, w: b.width, h: b.height, c: s.color, px: parseFloat(s.fontSize), wt: +s.fontWeight });
  }
  return out;
});
for (const look of LOOKS) {
  const ctx = await browser.newContext({ viewport: { width: 432, height: 768 }, deviceScaleFactor: 2.5, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  const errs = []; page.on('pageerror', e => errs.push(e.message)); page.on('console', m => m.type() === 'error' && errs.push(m.text()));
  await page.addInitScript(() => { window.__mftFusionReveal = true; });
  await page.goto(`http://localhost:${server.address().port}/?look=${look}`);
  await page.waitForSelector('#tabs .tab'); await page.waitForTimeout(1500);
  await page.evaluate(() => { document.getElementById('start')?.remove(); for (const s of ['#help-close', '#tut-skip']) document.querySelector(s)?.click(); });
  await page.waitForTimeout(400);
  await page.evaluate(async () => {
    const { S } = await import('/js/state.js'); const Cr = await import('/js/creature.js'); const U = await import('/js/ui.js');
    S.creatures = {}; const hid = S.habitatOrder[0];
    if (S.battle?.tour) S.battle.tour.done = true;
    if (S.moneyHints) Object.assign(S.moneyHints, { coins: true, essence: true, relics: true });
    for (const [element, type, seed] of [['ember', 'beast', 11], ['tide', 'wyrm', 12], ['grove', 'avian', 13]]) {
      const c = { ...Cr.makeBaseCreature({ element, type, rarity: 'common', seed }), habitatId: hid }; S.creatures[c.id] = c;
    }
    Object.assign(S.resources, { coins: 12500, essence: 84, relics: 3 }); S.habitats[hid].pool = 340;
    document.querySelectorAll('.money-hint,.toast,#tut').forEach(n => n.remove());
    U.renderResources(); U.renderActiveTab();
  });
  await page.waitForTimeout(3500);
  await page.evaluate(() => { document.querySelectorAll('.toast,.money-hint').forEach(n => n.remove());
    for (const a of document.getAnimations()) { try { a.pause(); a.currentTime = 4000; } catch {} } });
  const notes = {};
  const shot = async name => { await page.screenshot({ path: join(OUT, `${name}-${look}.png`) }); notes[name] = await texts(page); };
  await shot('1-home');
  await page.evaluate(async () => {
    const { makeBaseCreature } = await import('/js/creature.js'); const { showHatch } = await import('/js/ui_hatch.js');
    showHatch(makeBaseCreature({ element: 'tide', type: 'beast', rarity: 'uncommon', seed: 4242 }), { eggKey: 'tide', isNew: true });
  });
  await page.waitForTimeout(700);
  await page.click('#hatch-egg', { force: true }); await page.waitForTimeout(700);
  await shot('0-egg'); // spare: the big egg, one crack in
  for (let i = 0; i < 4; i++) { await page.evaluate(() => document.querySelector('#hatch-egg').click()); await page.waitForTimeout(350); }
  await page.waitForTimeout(2600);
  await shot('2-hatch');
  await page.evaluate(async () => {
    document.getElementById('hatch').classList.add('hidden');
    const { S } = await import('/js/state.js'); const Cr = await import('/js/creature.js'); const F = await import('/js/fusion.js'); const R = await import('/js/ui_fusion_reveal.js');
    const a = Cr.makeBaseCreature({ element: 'ember', type: 'beast', rarity: 'common', seed: 11 }), b = Cr.makeBaseCreature({ element: 'grove', type: 'avian', rarity: 'common', seed: 13 });
    const c = F.computeChild(a, b, 77); c.id ||= 'look-child'; S.creatures[c.id] = c;
    window.__child = `${c.element}-${c.type}-${c.rarity}`; R.playFusionReveal(c, { isNew: true });
  });
  await page.waitForTimeout(3200);
  await shot('3-fusion');
  writeFileSync(join(OUT, `text-${look}.json`), JSON.stringify(notes));
  console.log(look, await page.evaluate(() => window.__child), 'errors:', errs.length, errs.slice(0, 3));
  await ctx.close();
}
await browser.close(); server.close();
