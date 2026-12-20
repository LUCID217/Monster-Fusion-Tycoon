// Portal screenshots (20 Dec 2026). Marketing only, not part of check.sh.
// Usage (repo root served on :8131):  NODE_PATH=... node _marketing/portal-2026-12/tools/shots.mjs <out> [portrait|landscape|both] [only]
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
const { chromium } = createRequire(import.meta.url)('playwright');
const BASE = process.env.BASE || 'http://localhost:8131/index.html';
const OUT = process.argv[2] || '/tmp/mft-portal-shots';
const MODE = process.argv[3] || 'both';
const ONLY = process.argv[4] || '';
mkdirSync(OUT, { recursive: true });
const VIEWS = { portrait: { viewport: { width: 412, height: 732 }, deviceScaleFactor: 1080 / 412 },
  landscape: { viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1.5 } };
const browser = await chromium.launch();
const errs = [];

async function setup(page) {
  await page.goto(BASE);
  await page.waitForSelector('#tabs .tab');
  await page.waitForTimeout(500);
  const skip = await page.$('#tut-skip'); if (skip) { await skip.click(); await page.waitForTimeout(200); }
  await page.evaluate(async () => {
    const { S } = await import('/js/state.js');
    const E = await import('/js/economy.js'); const TR = await import('/js/trainers.js');
    const D = await import('/js/devkit.js'); const W = await import('/js/wallet.js');
    const { ELEMENT_CYCLE } = await import('/js/config.js');
    if (S.battle?.tour) S.battle.tour.done = true;
    if (S.moneyHints) Object.assign(S.moneyHints, { coins: true, essence: true, relics: true });
    document.querySelectorAll('.money-hint, #tut-bubble').forEach(n => n.remove());
    Object.assign(S.counters, { collects: 40, eggsBought: 30, fusions: 60, habitatsBuilt: 6 });
    S.trainers = { taught: 9, hinted: true };
    W.grant('coins', 2000000, 'shots'); W.grant('essence', 5000, 'shots'); W.grant('relics', 40, 'shots');
    // Five element islands with Keepers (so the trainers stand there), richly decorated.
    const types = ['beast', 'wyrm', 'avian', 'crawler', 'construct'];
    const classes = ['brute', 'guardian', 'tender', 'seer', 'trickster'];
    const rar = ['rare', 'epic', 'legendary', 'mythic', 'epic'];
    window.__shot = {};
    ELEMENT_CYCLE.forEach((el, i) => {
      const h = E.makeHabitat(el); h.level = 5; h.decorations = 5; h.keeper = 2; h.pool = 1800 + i * 333;
      S.habitats[h.id] = h; S.habitatOrder.push(h.id);
      for (let k = 0; k < 5; k++) {
        const partner = k === 1 || k === 3 ? types[(i + k + 2) % 5] : null;
        const o = { type: types[(i + k) % 5], cls: classes[(i * 2 + k) % 5], element: el, tier: k === 0 ? 5 : 8 + (k % 3), rarity: k === 2 ? (i % 2 ? 'mythic' : 'legendary') : rar[(i + k) % 5], seed: 7100 + i * 10 + k };
        if (partner && partner !== o.type) o.partner = partner;
        const c = D.spawnCreature(o);
        c.level = 6 + k * 2; E.placeCreature(c, h.id);
        if (k === 2) { c.level = 15; for (let n = 0; n < 3; n++) TR.learnLesson(c); window.__shot['m_' + el] = c.id; }
        if (k === 4) window.__shot['t_' + el] = c.id;
      }
    });
    D.unlockDex?.();
    // Leave the dex looking well-explored but not complete? unlockDex fills it; fine for a portal shot.
    S.xpPool = 1250;
    // Start the menagerie on the first element island.
    const U = await import('/js/ui.js'); U.renderResources(); U.renderActiveTab();
  });
  await page.waitForTimeout(600);
  await page.evaluate(() => document.querySelectorAll('.toast, .money-hint, #tut-bubble').forEach(n => n.remove()));
}

const tab = async (page, t) => { await page.click(`#tabs .tab[data-tab="${t}"]`); await page.waitForTimeout(700); };

for (const [vname, opts] of Object.entries(VIEWS)) {
  if (MODE !== 'both' && MODE !== vname) continue;
  const ctx = await browser.newContext({ ...opts });
  await ctx.addInitScript(() => { window.__mftFusionReveal = true; });
  const page = await ctx.newPage();
  page.on('pageerror', e => errs.push(`${vname}: ${e.message}`));
  page.on('console', m => { if (m.type() === 'error') errs.push(`${vname}: ${m.text()}`); });
  await setup(page);
  const shot = async name => { await page.evaluate(() => document.querySelectorAll('.toast').forEach(n => n.remove())); await page.screenshot({ path: join(OUT, `${vname}-${name}.png`) }); console.log('shot', vname, name); };
  const want = n => !ONLY || ONLY.split(',').includes(n);

  if (want('islands')) {
    await tab(page, 'menagerie');
    await page.evaluate(async () => { const I = await import('/js/ui_islands.js'); const { S } = await import('/js/state.js'); I.setCurrentHabitat(S.habitatOrder[1]); (await import('/js/ui.js')).renderActiveTab(); });
    await page.waitForTimeout(1500);
    if (await page.$('#guide-go')) { await page.click('#guide-go'); await page.waitForTimeout(700); }
    await page.evaluate(() => document.querySelectorAll('.toast').forEach(n => n.remove()));
    console.log('trainers on map', await page.locator('.wld-trainer').count(), 'keepers', await page.locator('[class*="wld-keeper"]').count());
    await shot('1-islands');
    for (let z = 0; z < Number(process.env.ZOOM || 2); z++) { await page.click('#wld-zoom-in').catch(() => {}); await page.waitForTimeout(300); }
    await page.evaluate(() => { const v = document.querySelector('#wld-zoom-in'); const top = v.getBoundingClientRect().top + scrollY - (innerWidth > innerHeight ? 60 : 70); scrollTo(0, top); });
    await page.waitForTimeout(900); await shot('1-islands-b');
    await page.locator('#wld-viewport').screenshot({ path: join(OUT, `${vname}-1-islands-view.png`) }).catch(() => {});
    await page.evaluate(() => window.scrollTo(0, 0));
  }
  if (want('fusion')) {
    await tab(page, 'den');
    await page.evaluate(async () => {
      const D = await import('/js/devkit.js'); const R = await import('/js/ui_fusion_reveal.js');
      const c = D.spawnCreature({ type: 'avian', cls: 'seer', element: 'frost', tier: 9, rarity: 'legendary', seed: 4242, partner: 'beast' });
      R.openFusionHelix(['ember', 'frost']);
      setTimeout(() => R.playFusionReveal(c, { isNew: true }), 1400);
    });
    for (const [i, ms] of [700, 600, 150, 150, 150, 300, 900].entries()) { await page.waitForTimeout(ms); await shot('2-fusion-' + i); }
    await page.keyboard.press('Escape'); await page.mouse.click(5, 5); await page.waitForTimeout(800);
    await page.evaluate(() => document.querySelectorAll('.fr-overlay, [class*="fr-"]').forEach(n => n.closest('body > *')?.classList?.contains('fr-ov') && n.remove()));
  }
  if (want('bestiary')) {
    await tab(page, 'collection');
    await shot('3-bestiary');
    await page.evaluate(() => window.scrollTo(0, 400)); await page.waitForTimeout(400); await shot('3-bestiary-b'); await page.evaluate(() => window.scrollTo(0, 0));
  }
  if (want('card')) {
    await page.evaluate(async () => { const U = await import('/js/ui.js'); const { S } = await import('/js/state.js'); U.closeModal(); U.showCreatureModal(S.creatures[window.__shot['m_' + (window.__cardEl || 'stone')]]); });
    await page.waitForTimeout(1200);
    await shot('4-card');
    await page.evaluate(async () => (await import('/js/ui.js')).closeModal());
  }
  if (want('trainer')) {
    await page.evaluate(async () => { const T = await import('/js/ui_trainers.js'); T.openTrainer('ember'); });
    await page.waitForTimeout(1200);
    await shot('5-trainer');
    await page.evaluate(async () => (await import('/js/ui.js')).closeModal());
  }
  if (want('hatch')) {
    await page.evaluate(async () => {
      const { makeBaseCreature } = await import('/js/creature.js'); const { showHatch } = await import('/js/ui_hatch.js');
      showHatch({ ...makeBaseCreature({ element: 'grove', rarity: 'uncommon', seed: 9021 }), type: 'wyrm', cls: 'trickster' }, { isNew: true });
    });
    await page.waitForTimeout(900);
    await shot('6-hatch-egg');
    for (let k = 0; k < 2; k++) { await page.click('#hatch-egg', { force: true }).catch(() => {}); await page.waitForTimeout(350); }
    await shot('6-hatch-cracked');
    await page.click('#hatch-egg', { force: true }).catch(() => {});
    for (const [i, ms] of [60, 120, 200, 300, 1500].entries()) { await page.waitForTimeout(ms); await shot('6-hatch-' + i); }
  }
  await ctx.close();
}
await browser.close();
console.log('errors:', errs.length ? errs.join('\n') : 'none');
