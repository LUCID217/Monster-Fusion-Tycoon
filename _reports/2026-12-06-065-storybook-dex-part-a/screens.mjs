// Report 065 (brief 046 Part A step 4): screenshots of the storybook Dex prototype at 390x844.
// Opens a dev build (DEV_KIT_BUILD on, ?dev=1) on the dev save slot, loads the seeded Dex test save, adds a mix
// of Ember creatures with the dev kit's own spawn tool, and photographs pages 1 to 3 and a hybrid's window.
// The dev kit's floating buttons are hidden for the pictures (they are not part of the Dex).
// Run from the repo root:  NODE_PATH=$(npm root -g) node _reports/2026-12-06-065-storybook-dex-part-a/screens.mjs
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDexTestSave } from '../../tests/dex_seed.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', '..');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webp': 'image/webp' };
const server = createServer(async (req, res) => {
  const path = join(ROOT, decodeURIComponent(req.url.split('?')[0]).replace(/^\/$/, '/index.html'));
  if (!path.startsWith(ROOT) || !existsSync(path)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'content-type': MIME[extname(path)] || 'application/octet-stream' });
  res.end(await readFile(path));
});
await new Promise(r => server.listen(0, r));
const BASE = `http://localhost:${server.address().port}/?dev=1`;
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
await ctx.route(/\/js\/config\.js(\?.*)?$/, async route => route.fulfill({ contentType: 'text/javascript',
  body: (await readFile(join(ROOT, 'js', 'config.js'), 'utf8')).replace(/^export const DEV_KIT_BUILD = (true|false);/m, 'export const DEV_KIT_BUILD = true;') }));
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', e => errors.push(e.message));
page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
const boot = async () => {
  await page.waitForSelector('#tabs .tab'); await page.waitForTimeout(400);
  await page.evaluate(() => { for (const s of ['#help-close', '#tut-skip']) document.querySelector(s)?.click(); });
};
await page.goto(BASE); await boot();

await page.evaluate(buildDexTestSave);
await page.evaluate(async () => {
  const dk = await import('/js/devkit.js');
  const { saveGame } = await import('/js/save.js');
  const { S } = await import('/js/state.js');
  S.tutorial.done = true; S.battle.tour.done = true;
  S.pendingFusion.resolveAt = Date.now() + 1e9; // the test save's pending fusion stays pending for the pictures
  S.resources.coins = 5230; S.resources.essence = 64; // everyday numbers in the top bar
  // Base Ember creatures (page 1) and Ember hybrids (pages 2 and 3), a mix of rarities and tiers.
  const base = [['beast', 'brute', 'common', 1], ['beast', 'seer', 'rare', 5], ['wyrm', 'tender', 'uncommon', 4], ['avian', 'trickster', 'epic', 7],
    ['crawler', 'guardian', 'common', 2], ['crawler', 'trickster', 'uncommon', 1], ['construct', 'brute', 'legendary', 8], ['construct', 'seer', 'rare', 3],
    ['beast', 'tender', 'common', 1]];
  for (const [type, cls, rarity, tier] of base) dk.spawnCreature({ element: 'ember', type, cls, rarity, tier });
  const hybrids = [['avian', 'wyrm', 'brute', 'uncommon', 2], ['avian', 'wyrm', 'trickster', 'epic', 6], ['beast', 'wyrm', 'guardian', 'rare', 4],
    ['beast', 'wyrm', 'tender', 'common', 2], ['crawler', 'wyrm', 'seer', 'uncommon', 3], ['construct', 'wyrm', 'brute', 'legendary', 9],
    ['construct', 'wyrm', 'trickster', 'common', 2], ['avian', 'beast', 'brute', 'rare', 5], ['avian', 'beast', 'seer', 'common', 2],
    ['avian', 'construct', 'guardian', 'epic', 7], ['avian', 'construct', 'tender', 'common', 2], ['avian', 'crawler', 'brute', 'uncommon', 3],
    ['avian', 'crawler', 'seer', 'mythic', 10], ['beast', 'construct', 'trickster', 'rare', 4], ['beast', 'construct', 'brute', 'common', 2],
    ['beast', 'crawler', 'tender', 'uncommon', 2], ['beast', 'crawler', 'guardian', 'legendary', 8], ['construct', 'crawler', 'seer', 'common', 2],
    ['construct', 'crawler', 'trickster', 'epic', 5]];
  for (const [type, partner, cls, rarity, tier] of hybrids) dk.spawnCreature({ element: 'ember', type, partner, cls, rarity, tier });
  saveGame();
});
await page.reload(); await boot();
await page.addStyleTag({ content: '#devkit-btns, #dev-badge, .dev-badge { display: none !important; }' });
await page.click('#tabs .tab[data-tab="collection"]');
await page.click('.dex-tab[data-el="ember"]');
await page.waitForFunction(() => !document.querySelector('#toasts .toast'), null, { timeout: 15000 }); // the "dev kit on" toast has gone
const settle = async () => {
  await page.waitForTimeout(500);
  await page.waitForFunction(() => {
    const strip = document.getElementById('dex-strip'), on = strip.children[[...strip.children].findIndex(p => !p.inert)];
    return [...on.querySelectorAll('.dex-cell.found')].every(c => c.querySelector('image, img') && !c.classList.contains('art-loading'));
  }, null, { timeout: 15000 });
  await page.evaluate(() => document.activeElement?.blur());
  await page.waitForTimeout(250);
};
const shots = [];
const shot = async name => { await page.screenshot({ path: join(HERE, name) }); shots.push(name); };
await settle(); await shot('dex-page-1-base.png');
await page.click('#dex-next'); await settle(); await shot('dex-page-2-hybrids-1.png');
await page.click('#dex-next'); await settle(); await shot('dex-page-3-hybrids-2.png');
// Page 2 again, and open a hybrid's window (the first found cell: a Griffkit).
await page.click('#dex-prev'); await settle();
await page.click('#dex-strip .dex-page:nth-child(2) .dex-cell.found');
await page.waitForFunction(() => document.querySelector('#modal .art-big image, #modal .art-big img'), null, { timeout: 15000 });
await page.waitForTimeout(300);
const win = await page.evaluate(() => ({ name: document.querySelector('#modal h2').textContent, art: document.querySelector('#modal .art-big [data-key]')?.dataset.key }));
await shot('dex-hybrid-window.png');
const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
console.log(JSON.stringify({ shots, window: win, overflow, header: await page.textContent('#tab-collection .section'), errors }, null, 1));
await browser.close(); server.close();
