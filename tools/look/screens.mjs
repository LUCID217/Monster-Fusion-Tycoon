// Every screen in one mode, with the contrast of every piece of text on it (Golden Dusk and Night mode, 28 Dec 2026).
//   node tools/look/screens.mjs <out-dir> <day|night> [390x844@2 | 432x768@2.5] [repo root, to shoot an older build] [names,...]
// A throwaway browser with a made-up save and fixed dice, so two runs show the same game; it never touches a real save.
// Contrast is measured on the real pixels behind the words: the screen is shot again with its text made see-through.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, extname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
const { chromium } = createRequire(import.meta.url)('playwright');
const [OUT, MODE, SIZE = '390x844@2', ROOTARG, ONLY] = process.argv.slice(2);
const ROOT = resolve(ROOTARG || join(dirname(fileURLToPath(import.meta.url)), '..', '..')), only = ONLY?.split(',');
const [, W, H, K] = /(\d+)x(\d+)@([\d.]+)/.exec(SIZE).map(Number);
mkdirSync(OUT, { recursive: true });
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.json': 'application/json', '.webmanifest': 'application/manifest+json' };
const server = createServer(async (req, res) => {
  const path = join(ROOT, decodeURIComponent(req.url.split('?')[0]).replace(/^\/$/, '/index.html'));
  if (!path.startsWith(ROOT) || !existsSync(path)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'content-type': MIME[extname(path)] || 'application/octet-stream' }); res.end(await readFile(path));
});
await new Promise(r => server.listen(0, r));
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: K, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
const page = await ctx.newPage(), errs = [], missed = [], notes = {};
page.on('pageerror', e => errs.push(e.message)); page.on('console', m => m.type() === 'error' && !/403|ERR_/.test(m.text()) && errs.push(m.text()));
await page.clock.setFixedTime(new Date('2026-12-28T10:00:00Z'));
await page.addInitScript(mode => {
  window.__mftFusionReveal = true;
  let s = 12345; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  Math.random = r; crypto.getRandomValues = a => { for (let i = 0; i < a.length; i++) a[i] = Math.floor(r() * 4294967296); return a; };
  if (mode === 'night') try { localStorage.setItem('mft_mode', 'night'); } catch {}
}, MODE);
const texts = () => page.evaluate(() => {
  const out = [], w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n; (n = w.nextNode());) {
    const t = n.textContent.trim(), e = n.parentElement;
    if (!/[\p{L}\p{N}]/u.test(t) || !e.checkVisibility({ opacityProperty: true, visibilityProperty: true }) || e.closest('svg,style,script,:disabled')) continue;
    const r = document.createRange(); r.selectNodeContents(n); const b = r.getBoundingClientRect(), s = getComputedStyle(e);
    if (b.width < 4 || b.height < 4 || b.top < 0 || b.bottom > innerHeight || b.left < 0 || b.right > innerWidth) continue;
    let cut = false;
    for (let q = e; q && q !== document.body; q = q.parentElement) if (getComputedStyle(q).overflow !== 'visible') { const c = q.getBoundingClientRect(); if (b.top < c.top - 1 || b.bottom > c.bottom + 1 || b.left < c.left - 1 || b.right > c.right + 1) cut = true; }
    if (cut) continue;
    const hid = [1, b.height / 2, b.height - 1].some(y => { const at = document.elementsFromPoint(b.x + b.width / 2, b.y + y).find(x => getComputedStyle(x).pointerEvents !== 'none');
      return at && !e.contains(at) && !at.contains(e) && s.pointerEvents !== 'none'; });
    if (hid) continue; // under something else, or scrolled out of its window
    out.push({ t: t.slice(0, 44), x: b.x, y: b.y, w: b.width, h: b.height, c: s.color, px: parseFloat(s.fontSize), wt: +s.fontWeight, k: e.className || e.id || e.tagName });
  }
  return out;
});
const hide = await (async () => 'html.look-bare *, html.look-bare *::before { color:transparent !important; text-shadow:none !important; -webkit-text-fill-color:transparent !important; transition:none !important; }')();
async function snap(name, fn, wait = 900) {
  if (only && !only.includes(name)) return;
  try {
    await fn(); await page.waitForTimeout(wait);
    if (name !== '04-island-ember') await page.evaluate(() => document.querySelectorAll('.money-hint').forEach(n => n.remove())); // Cinder's hint has one picture of its own
    if (!/fight/.test(name)) await page.evaluate(() => { for (const a of document.getAnimations()) { try { a.pause(); a.currentTime = Math.min(4000, a.effect.getComputedTiming().endTime); } catch {} } });
    await page.screenshot({ path: join(OUT, `${name}.png`) });
    notes[name] = await texts();
    await page.addStyleTag({ content: hide });
    await page.evaluate(() => document.documentElement.classList.add('look-bare'));
    await page.screenshot({ path: join(OUT, `${name}.bare.png`) });
    await page.evaluate(() => { document.documentElement.classList.remove('look-bare'); for (const a of document.getAnimations()) a.play(); });
  } catch (e) { missed.push(`${name}: ${e.message.split('\n')[0]}`); }
}
const ev = (f, a) => page.evaluate(f, a);
const clear = () => ev(async () => { (await import('/js/ui.js')).closeModal(); document.getElementById('menu')?.classList.add('hidden'); document.getElementById('hatch')?.classList.add('hidden'); document.querySelectorAll('.toast,.money-hint,#fusion-reveal,#tut-bubble,#tut-dim,#tut-spot').forEach(n => n.remove()); });
const tab = async (t, y = 0) => { await clear(); await ev(async t => { (await import('/js/ui.js')).switchTab(t); }, t); await page.waitForTimeout(500); await ev(y => { document.querySelectorAll('.toast').forEach(n => n.remove()); scrollTo(0, y); }, y); };
const click = s => ev(s => { const e = document.querySelector(s); if (!e) throw new Error('no ' + s); e.click(); }, s);

await page.goto(`http://localhost:${server.address().port}/`);
await page.waitForSelector('#tabs .tab');
await snap('01-title', async () => { await page.waitForTimeout(1500); }, 300);
await ev(() => document.getElementById('start')?.click());
await snap('02-first-run', async () => { await page.waitForTimeout(1800); });
await ev(async () => { document.getElementById('start')?.remove(); document.querySelector('#tut-skip')?.click(); document.querySelector('#help-close')?.click(); });
await page.waitForTimeout(400);
await ev(async () => {
  const { S } = await import('/js/state.js'); const Cr = await import('/js/creature.js'); const Ec = await import('/js/economy.js'); const F = await import('/js/fusion.js'); const U = await import('/js/ui.js');
  S.creatures = {}; const h1 = S.habitatOrder[0];
  if (S.battle?.tour) S.battle.tour.done = true;
  if (S.moneyHints) Object.assign(S.moneyHints, { coins: true, essence: true, relics: true });
  const zones = ['ember', 'stone', 'frost', 'tide', 'grove'].map(b => { const h = Ec.makeHabitat(b); S.habitats[h.id] = h; S.habitatOrder.push(h.id); return h; });
  zones[0].keeper = 1; S.habitats[h1].keeper = 0;
  const add = (o, hid, lv = 1) => { const c = { ...Cr.makeBaseCreature(o), habitatId: hid, level: lv }; S.creatures[c.id] = c; F.registerDiscovery(c, { bounty: false }); return c; };
  add({ element: 'ember', type: 'beast', rarity: 'common', seed: 11 }, h1); add({ element: 'tide', type: 'wyrm', rarity: 'rare', seed: 12 }, h1, 6); add({ element: 'grove', type: 'avian', rarity: 'common', seed: 13 }, h1);
  zones.forEach((h, i) => { add({ element: h.biome, type: 'crawler', rarity: 'uncommon', seed: 20 + i }, h.id, 12); add({ element: h.biome, type: 'construct', rarity: 'epic', seed: 30 + i }, h.id, 5); });
  add({ element: 'frost', type: 'beast', rarity: 'legendary', seed: 41 }, null); add({ element: 'ember', type: 'avian', rarity: 'mythic', seed: 42 }, null); add({ element: 'grove', type: 'wyrm', rarity: 'common', seed: 43 }, null);
  Object.assign(S.resources, { coins: 12500, essence: 84, relics: 3 }); for (const id of S.habitatOrder) S.habitats[id].pool = 140;
  S.counters.fusions = 16;
  document.querySelectorAll('.money-hint,.toast,#tut').forEach(n => n.remove());
  U.renderResources(); U.renderActiveTab(); window.__h = S.habitatOrder;
});
const home = i => ev(async i => { const { S } = await import('/js/state.js'); S.homeHabitat = window.__h[i]; }, i);
await snap('03-island', () => tab('menagerie'), 2500);
await snap('04-island-ember', async () => { await click('#hm-next'); }, 2500);
await snap('05-zones', async () => { await click('#hm-zones'); }, 1500);
await snap('06-display', async () => { await clear(); await click('#hm-display'); }, 1200);
await snap('07-keeper', async () => { await clear(); await click('#hm-keeper'); });
await snap('08-trainer', async () => { await clear(); await click('#hm-trainer'); });
await snap('09-world-map', async () => { await clear(); await click('#hm-world'); }, 2500);
await snap('10-habitats', async () => { await clear(); await click('#wld-list'); await page.waitForTimeout(500); await ev(() => scrollTo(0, 420)); }, 1200);
await snap('11-habitats-end', async () => { await ev(() => scrollTo(0, document.body.scrollHeight)); }, 900);
await ev(() => { document.querySelector('#wld-island')?.click(); document.querySelector('#home-back')?.click(); });
await snap('12-chamber', () => tab('den'), 1500);
await snap('13-chamber-ready', async () => { await ev(async () => { const c = [...document.querySelectorAll('#den-roster .creature-card')]; c[0].click(); }); await page.waitForTimeout(500); await ev(() => { const c = [...document.querySelectorAll('#den-roster .creature-card:not(.selected)')]; c[2].click(); }); }, 1500);
await snap('14-chamber-end', async () => { await ev(() => { document.querySelectorAll('#tab-den details').forEach(d => { d.open = true; }); scrollTo(0, document.body.scrollHeight); }); });
await snap('15-fusing', async () => { await ev(async () => { (await import('/js/ui_fusion_reveal.js')).openFusionHelix(['ember', 'grove']); }); }, 700);
await page.waitForTimeout(1200); await ev(() => document.querySelector('#fusion-reveal')?.dispatchEvent(new PointerEvent('pointerdown'))); // closed the game's way
await snap('16-fusing-wait', async () => { await clear(); await ev(async () => { const F = await import('/js/fusion.js'); const { S } = await import('/js/state.js'); const U = await import('/js/ui.js'); const c = Object.values(S.creatures).filter(c => c.rarity === 'common'); F.startFusion(c[0].id, c[1].id, () => true); S.pendingFusion.resolveAt = Date.now() + 90000; U.renderActiveTab(); scrollTo(0, 0); }); }, 1200);
await snap('17-fusion-reveal', async () => { await ev(async () => { const F = await import('/js/fusion.js'); const { S } = await import('/js/state.js'); S.pendingFusion.resolveAt = Date.now() - 1; const c = F.tryResolveFusion(); (await import('/js/ui_fusion_reveal.js')).playFusionReveal(c, { isNew: true }); }); }, 3200);
await snap('18-shop', () => tab('shop'), 1200);
await snap('19-shop-monsters', async () => { await ev(() => document.querySelector('#rot-shop')?.scrollIntoView()); }, 1200);
await snap('20-shop-end', async () => { await ev(() => scrollTo(0, document.body.scrollHeight)); });
await snap('21-egg', async () => { await tab('shop'); await ev(async () => { const { makeBaseCreature } = await import('/js/creature.js'); (await import('/js/ui_hatch.js')).showHatch(makeBaseCreature({ element: 'tide', type: 'beast', rarity: 'uncommon', seed: 4242 }), { eggKey: 'tide', isNew: true }); }); await page.waitForTimeout(600); await click('#hatch-egg'); }, 900);
await snap('22-hatched', async () => { for (let i = 0; i < 4; i++) { await click('#hatch-egg'); await page.waitForTimeout(300); } }, 2800);
await snap('23-ring', () => tab('ring'), 1500);
await snap('24-ring-end', async () => { await ev(() => { document.querySelectorAll('#tab-ring details').forEach(d => { d.open = true; }); scrollTo(0, document.body.scrollHeight); }); });
await snap('25-fight', async () => { await click('#btn-spar'); }, 3500);
await snap('26-fight-result', async () => { for (let i = 0; i < 90 && !await page.$('#fight-result'); i++) { await ev(() => document.querySelector('#fight-actions button:not(:disabled)')?.click()); await page.waitForTimeout(700); } if (!await page.$('#fight-result')) throw new Error('the fight never ended'); }, 1500);
await snap('27-bestiary', () => tab('collection'), 1500);
await snap('28-bestiary-found', async () => { await click('.dex-cell.found'); }, 1500);
await snap('29-goal', async () => { await clear(); await click('.dex-cell.unfound'); }, 1200);
await snap('30-bestiary-end', async () => { await clear(); await ev(() => scrollTo(0, document.body.scrollHeight)); });
await snap('31-goals', () => tab('objectives'), 900);
await snap('32-goals-end', async () => { await ev(() => scrollTo(0, document.body.scrollHeight)); });
await snap('33-settings', async () => { await tab('menagerie'); await click('#btn-menu'); }, 1200);
await snap('34-help', async () => { await clear(); await click('#btn-help'); });
await snap('35-help-more', async () => { await ev(() => { document.querySelectorAll('#modal details').forEach(d => { d.open = true; }); const m = document.querySelector('#modal'); m.scrollTop = m.scrollHeight * .5; document.querySelector('#modal-backdrop').scrollTop = 900; }); });
await snap('36-creature', async () => { await clear(); await ev(async () => { const { S } = await import('/js/state.js'); (await import('/js/ui.js')).showCreatureModal(Object.values(S.creatures).find(c => c.rarity === 'rare')); }); }, 1800);
await snap('37-creature-more', async () => { await ev(() => { const m = document.querySelector('#modal'); m.scrollTop = 9999; document.querySelector('#modal-backdrop').scrollTop = 9999; }); });
await snap('38-confirm', async () => { await clear(); await click('#btn-wipe'); });
await snap('39-export', async () => { await clear(); await click('#btn-export'); }, 1200);
await snap('40-import', async () => { await clear(); await click('#btn-import'); });
await snap('41-family', async () => { await clear(); await ev(async () => { const { S } = await import('/js/state.js'); const c = Object.values(S.creatures).find(c => c.parents); (await import('/js/ui_lineage.js')).showLineageModal(c); }); });
await snap('42-away', async () => { await clear(); await click('#hm-world'); await ev(async () => { (await import('/js/ui_menagerie.js')).setAwayReport({ away: 5400, seconds: 5400, earned: 340, full: [] }); (await import('/js/ui.js')).renderActiveTab(); scrollTo(0, 0); }); });
await ev(() => document.querySelector('#home-back')?.click());
await snap('43-toasts', async () => { await clear(); await ev(async () => { const U = await import('/js/ui.js'); U.toast('Collected <b class="gold">340</b> coins', 'gold'); U.toast('Not enough essence', 'bad'); }); }, 400);
await snap('44-tour', async () => { await clear(); await click('#btn-ring-tour'); }, 1800);
writeFileSync(join(OUT, 'text.json'), JSON.stringify({ K, notes }));
console.log(MODE, SIZE, Object.keys(notes).length, 'screens; missed:', missed.join(' | ') || 'none', '; errors:', [...new Set(errs)].slice(0, 4).join(' | ') || 'none');
await browser.close(); server.close();
