// ============================================================================
// tools/ui_shots.mjs — a contact sheet of every tab and major window (UI look pass, 17 Dec 2026).
//
//   node tools/ui_shots.mjs <out-dir> [label]
//
// Serves the repo root, opens the game at 390x844 DPR 3 with a small seeded menagerie, screenshots each screen
// into <out-dir>/<label>-<screen>.png and writes <out-dir>/<label>.png (all screens on one sheet).
// Prints any screen it could not reach. Presentation only: it never touches a real save (fresh browser context).
// ============================================================================
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, extname } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = process.argv[2] || join(ROOT, '_shots');
const LABEL = process.argv[3] || 'sheet';
mkdirSync(OUT, { recursive: true });

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.json': 'application/json', '.webmanifest': 'application/manifest+json' };
const server = createServer(async (req, res) => {
  const path = join(ROOT, decodeURIComponent(req.url.split('?')[0]).replace(/^\/$/, '/index.html'));
  if (!path.startsWith(ROOT) || !existsSync(path)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'content-type': MIME[extname(path)] || 'application/octet-stream' });
  res.end(await readFile(path));
});
await new Promise(r => server.listen(0, r));
const BASE = `http://localhost:${server.address().port}/`;

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3 });
const page = await ctx.newPage();
await page.goto(BASE);
await page.waitForSelector('#tabs .tab');
await page.waitForTimeout(400);
for (const sel of ['#help-close', '#tut-skip']) { const b = await page.$(sel); if (b) { await b.click(); await page.waitForTimeout(150); } }
// A small seeded menagerie: four monsters on the first island, money in every purse, a chest to collect, away report.
await page.evaluate(async () => {
  const { S } = await import('/js/state.js');
  const Cr = await import('/js/creature.js');
  if (S.battle?.tour) S.battle.tour.done = true;
  if (S.moneyHints) Object.assign(S.moneyHints, { coins: true, essence: true, relics: true });
  document.querySelectorAll('.money-hint').forEach(n => n.remove());
  const hid = S.habitatOrder[0];
  const els = ['ember', 'tide', 'grove', 'frost'];
  els.forEach((element, i) => {
    const c = { ...Cr.makeBaseCreature({ element, rarity: i ? 'common' : 'rare', seed: 7700 + i }), habitatId: hid };
    S.creatures[c.id] = c;
    S.discovered[c.species || `${c.element}-${c.type}-${c.cls}`] = S.discovered[c.species] || 1;
  });
  Object.assign(S.resources, { coins: 12500, essence: 84, relics: 3 });
  if (S.habitats[hid]) S.habitats[hid].pool = 340;
  const M = await import('/js/ui_menagerie.js');
  M.setAwayReport?.({ away: 5400, seconds: 5400, earned: 340, full: [] });
  const U = await import('/js/ui.js'); U.renderResources(); U.renderActiveTab();
});
await page.waitForTimeout(400);

const shots = [], missed = [];
const snap = async (name, fn) => {
  try {
    await fn();
    await page.waitForTimeout(450);
    const file = join(OUT, `${LABEL}-${name}.png`);
    await page.screenshot({ path: file });
    shots.push([name, file]);
  } catch (e) { missed.push(`${name}: ${e.message.split('\n')[0]}`); }
};
const tab = t => page.click(`#tabs .tab[data-tab="${t}"]`);
const closeAll = () => page.evaluate(async () => {
  const U = await import('/js/ui.js'); U.closeModal();
  document.getElementById('menu')?.classList.add('hidden');
  document.querySelectorAll('.toast').forEach(n => n.remove());
});

await snap('menagerie', async () => { await tab('menagerie'); await page.evaluate(() => scrollTo(0, 0)); });
await snap('menagerie-island', async () => { await page.evaluate(() => { const n = document.querySelector('.hb-chest, .hb-actions, .isl-detail, .habitat'); n?.scrollIntoView({ block: 'center' }); }); });
await snap('menagerie-bottom', async () => { await page.evaluate(() => scrollTo(0, document.body.scrollHeight)); });
await snap('fusion', async () => { await tab('den'); await page.evaluate(() => scrollTo(0, 0)); });
await snap('shop', async () => { await tab('shop'); await page.evaluate(() => scrollTo(0, 0)); });
await snap('shop-bottom', async () => { await page.evaluate(() => scrollTo(0, document.body.scrollHeight)); });
await snap('ring', async () => { await tab('ring'); await page.evaluate(() => scrollTo(0, 0)); });
await snap('bestiary', async () => { await tab('collection'); await page.evaluate(() => scrollTo(0, 0)); });
await snap('objectives', async () => { await tab('objectives'); await page.evaluate(() => scrollTo(0, 0)); });
await snap('settings-menu', async () => { await page.click('#btn-menu'); });
await snap('help', async () => { await closeAll(); await page.click('#btn-menu'); await page.click('#btn-help'); });
await snap('creature-window', async () => {
  await closeAll(); await tab('menagerie');
  await page.evaluate(async () => { const { S } = await import('/js/state.js'); const U = await import('/js/ui.js'); U.showCreatureModal(Object.values(S.creatures)[0]); });
});
await snap('confirm-dialog', async () => {
  await closeAll();
  await page.evaluate(async () => { const U = await import('/js/ui.js'); U.confirmModal('Sell <b>Ember pup</b> for <b class="gold">120</b> coins? This is permanent.', () => {}); });
});
await snap('toast', async () => {
  await closeAll();
  await page.evaluate(async () => { const U = await import('/js/ui.js'); U.toast('Collected <b class="gold">340</b> coins', 'gold'); U.toast('Not enough essence', 'bad'); });
});
await snap('tutorial-cinder', async () => { await closeAll(); await page.click('#btn-menu'); await page.click('#btn-tutorial'); await page.waitForSelector('#tut-bubble', { timeout: 3000 }); });
await snap('hatch', async () => {
  await page.evaluate(() => document.getElementById('tut-skip')?.click());
  await page.evaluate(async () => { const { makeBaseCreature } = await import('/js/creature.js'); const { showHatch } = await import('/js/ui_hatch.js'); showHatch(makeBaseCreature({ element: 'tide', rarity: 'uncommon', seed: 4242 }), { eggKey: 'tide', isNew: true }); });
});
await snap('money-hint', async () => {
  await page.evaluate(() => { const h = document.getElementById('hatch'); if (h) h.classList.add('hidden'); });
  await page.evaluate(async () => { const { S } = await import('/js/state.js'); if (S.moneyHints) S.moneyHints.essence = false; const M = await import('/js/ui_money.js'); M.resetMoneyHints(); M.checkMoneyHints(); });
});

const sheetHtml = `<!doctype html><body style="margin:0;background:#222;font:14px sans-serif;color:#eee">
<div style="display:grid;grid-template-columns:repeat(6,260px);gap:10px;padding:10px">${shots.map(([n, f]) =>
  `<figure style="margin:0"><img src="data:image/png;base64,${readFileSync(f).toString('base64')}" style="width:260px;display:block"><figcaption>${n}</figcaption></figure>`).join('')}</div></body>`;
const sp = await browser.newPage({ viewport: { width: 6 * 270 + 10, height: 600 } });
await sp.setContent(sheetHtml);
await sp.waitForTimeout(300);
await sp.screenshot({ path: join(OUT, `${LABEL}.png`), fullPage: true });
console.log(`wrote ${join(OUT, LABEL + '.png')} (${shots.length} screens)`);
if (missed.length) console.log('could not reach:\n  ' + missed.join('\n  '));
await browser.close();
server.close();
