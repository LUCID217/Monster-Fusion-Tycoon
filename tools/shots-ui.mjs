// Phone-size UI screenshots for a look pass (twilight, 20 Dec 2026). Not part of check.sh.
// Usage: python3 -m http.server 8123 &  then  NODE_PATH=... node tools/shots-ui.mjs [base] [outDir] [prefix]
// Writes <outDir>/<prefix>-<w>x<h>-<screen>.png for 412x915, 360x740 and 390x844 (DPR 2), plus overflow and small-tap notes.
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

const BASE = process.argv[2] || 'http://localhost:8123/index.html';
const OUT = process.argv[3] || '/tmp/mft-shots';
const PRE = process.argv[4] || 'ui';
mkdirSync(OUT, { recursive: true });
const { chromium } = createRequire(import.meta.url)('playwright'); // resolved through NODE_PATH, like tests/run.mjs
const SIZES = [[412, 915], [360, 740], [390, 844]];
const browser = await chromium.launch();
const notes = [];

for (const [w, h] of SIZES) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  page.on('pageerror', e => notes.push(`${w}: pageerror ${e.message}`));
  page.on('console', m => { if (m.type() === 'error') notes.push(`${w}: console ${m.text()}`); });
  await page.goto(BASE);
  await page.waitForSelector('#tabs .tab');
  await page.waitForTimeout(600);
  const shot = async name => {
    await page.waitForTimeout(450);
    const o = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    if (o > 1) notes.push(`${w}x${h} ${name}: overflows ${o}px`);
    const small = await page.evaluate(() => [...document.querySelectorAll('button, [role=button], .tab')].filter(b => {
      const r = b.getBoundingClientRect(); if (!r.width || !b.offsetParent) return false;
      if (b.closest('.creature-card, .dex-dots, .isl-dots, .show-card, #devkit')) return false;
      return r.height < 44 || r.width < 44;
    }).map(b => (b.id || b.className || b.tagName).toString().slice(0, 30) + ':' + Math.round(b.getBoundingClientRect().width) + 'x' + Math.round(b.getBoundingClientRect().height)));
    if (small.length) notes.push(`${w}x${h} ${name}: small taps ${[...new Set(small)].slice(0, 8).join(', ')}`);
    await page.screenshot({ path: join(OUT, `${PRE}-${w}x${h}-${name}.png`) });
  };
  // The tutorial bubble on a fresh game first.
  if (await page.$('#tut-bubble')) await shot('tutorial');
  const skip = await page.$('#tut-skip'); if (skip) { await skip.click(); await page.waitForTimeout(200); }
  await page.evaluate(async () => {
    const { S } = await import('/js/state.js'); const Cr = await import('/js/creature.js');
    if (S.battle?.tour) S.battle.tour.done = true;
    if (S.moneyHints) Object.assign(S.moneyHints, { coins: true, essence: true, relics: true });
    document.querySelectorAll('.money-hint').forEach(n => n.remove());
    const hid = S.habitatOrder[0];
    ['ember', 'tide', 'grove', 'volt'].forEach((element, i) => {
      const c = { ...Cr.makeBaseCreature({ element, rarity: ['common', 'rare', 'epic', 'legendary'][i], seed: 8800 + i }), habitatId: hid };
      S.creatures[c.id] = c;
    });
    Object.assign(S.resources, { coins: 12500, essence: 84, relics: 3 });
    const U = await import('/js/ui.js'); U.renderResources(); U.renderActiveTab();
  });
  const tab = async t => { await page.click(`#tabs .tab[data-tab="${t}"]`); await page.waitForTimeout(300); };
  await tab('menagerie'); await shot('menagerie');
  await page.evaluate(() => scrollTo(0, 99999)); await shot('menagerie-low'); await page.evaluate(() => scrollTo(0, 0));
  await tab('den');
  const cards = page.locator('#den-roster .creature-card');
  if (await cards.count() >= 2) { await cards.nth(0).click(); await page.waitForTimeout(200); await cards.nth(1).click(); }
  await shot('den');
  await tab('shop'); await shot('shop');
  await tab('ring'); await shot('ring');
  await tab('collection'); await shot('bestiary');
  const cell = await page.$('.dex-cell.found'); if (cell) { await cell.click(); await shot('dex-window'); await page.evaluate(async () => (await import('/js/ui.js')).closeModal()); }
  await tab('objectives'); await shot('objectives');
  await page.evaluate(async () => { const U = await import('/js/ui.js'); const { S } = await import('/js/state.js');
    const c = Object.values(S.creatures).find(x => x.rarity === 'legendary') || Object.values(S.creatures)[0]; U.showCreatureModal(c); });
  await shot('creature-window');
  await page.evaluate(async () => { const U = await import('/js/ui.js'); U.closeModal(); U.confirmModal('Release <b>this creature</b> back to the wild? This cannot be undone.', () => {}, 'Release'); });
  await shot('dialog');
  await page.evaluate(async () => { const U = await import('/js/ui.js'); U.closeModal(); U.toast(`Collected <b class="gold">340</b> ${U.COIN}`, 'gold'); });
  await shot('toast');
  await ctx.close();
}
await browser.close();
console.log(notes.length ? notes.join('\n') : 'no notes');
