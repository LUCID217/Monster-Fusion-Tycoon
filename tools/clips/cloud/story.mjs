// One continuous story in one save (Eugene, 27 Dec): a fire egg, a water egg, and the two that hatched are the parents of the child.
// The eggs are the shop's own rolls and the child is the game's own roll for exactly those two: both only had their dice position chosen,
// as in the overnight scripts. Between the beats a keeper would press Yay, buy, and pick the two; the cut leaves that out.
import { SCENES, keeper } from '../scripts/scenes.mjs';
const yay = T => T.ev(() => { const b = document.querySelector('#hatch-done'); if (b.disabled) throw new Error('Yay is not ready'); b.click(); });
const tap = at => [at, 'crack', async T => { const b = await T.page.locator('#hatch-egg').boundingBox(); await T.page.mouse.click(b.x + b.width / 2, b.y + b.height / 2); }];
/** The shop's own egg roll with the random stream set so that it gives `want` (same method as scenes.mjs buy()). */
const buy = (kind, want) => async T => {
  const got = await T.ev(async ({ kind, want }) => {
    const Cr = await import('/js/creature.js'), Sh = await import('/js/shop.js'), keep = Math.random, now = Date.now(); let hit = null;
    for (let k = 1; k < 60000 && !hit; k++) { window.__seed(k); const c = Cr.makeBaseCreature({ element: kind, rarityWeights: Sh.eggWeights().weights, seed: (now ^ (Math.random() * 0xffffffff)) >>> 0 });
      if (Object.entries(want).every(([a, b]) => c[a] === b)) hit = { k, name: c.name, rarity: c.rarity, seed: c.seed }; }
    Math.random = keep; if (hit) window.__seed(hit.k); return hit; }, { kind, want });
  if (!got) throw new Error('no such egg'); await T.ev(sel => document.querySelector(sel).click(), `#element-eggs button[data-el="${kind}"]`);
  const real = await T.ev(async () => { const { S } = await import('/js/state.js'); const c = Object.values(S.creatures).at(-1); (window.__two ||= []).push(c.id); return { name: c.name, rarity: c.rarity, seed: c.seed }; });
  if (real.seed !== got.seed) throw new Error('the shop rolled another egg ' + JSON.stringify([got, real])); return got; };
// Only the picture, the name and the rarity stay on the cards (this also takes away the header where a long name breaks up).
export const CLEAN = `#hatch-title, #hatch .hatch-new, .hatch-prompt, #hatch-dots, #hatch-skip, #hatch .sc-head, #hatch .sc-meta, #hatch .sc-bars, #hatch .sc-blurb, #hatch-done, #hatch-result > .dim:not(:has(.rarity-tag)), #hatch-result .gold,
  #fusion-reveal .fr-card > .dim:not(:has(.rarity-tag)), #fusion-reveal .fr-dex, #fusion-reveal .fr-ok, .fr-hint { display:none !important; }
  #hatch-result > .dim, #fusion-reveal .fr-card > .dim { font-size:0 !important; margin-top:8px !important; } .rarity-tag { font-size:1.05rem !important; padding:5px 16px !important; color:#fff !important; background:color-mix(in srgb, var(--rarity) 72%, #10204a) !important; border-color:#fff8 !important; }
  #hatch-result > h2, #fusion-reveal .fr-card h2 { font-size:1.75rem !important; text-shadow:0 2px 0 #1a1038, 0 0 14px #1a1038, 0 0 5px #1a1038 !important; }
  #hatch { background:none !important; backdrop-filter:none !important; } #hatch .hatch-card, #fusion-reveal .fr-card { background:none !important; border-color:transparent !important; box-shadow:none !important; backdrop-filter:none !important; }
  #hatch .show-card { width:330px !important; max-width:none !important; margin:0 auto !important; } #hatch .hatch-card { padding-left:0 !important; padding-right:0 !important; }
  #hatch .sc-shadow, #hatch .sc-edge, #hatch .sc-glare, #hatch .sc-glint { display:none !important; } #hatch .sc-face, #hatch .sc-window, #hatch .sc-tilt { background:none !important; border-color:transparent !important; box-shadow:none !important; } #hatch .sc-window::before, #hatch .sc-window::after, #hatch .sc-face::before, #hatch .sc-face::after, #hatch .show-card::before, #hatch .show-card::after { display:none !important; }
  #tab-shop, .den-result, .den-title, .den-plate, .den-tray, #topbar, #tabs { opacity:0 !important; }`;      // the pictures stand in the game's own sky, without the panels
export const BEAT = 60 / 108 * 1000;
export function story({ a, b, child, seed = 91 }) {
  const t1 = 700 + 2 * BEAT, t2 = 4500 + 2 * BEAT, fuse = 8700, card = fuse + BEAT;
  return { view: [432, 768], seed, ms: card + 2700, css: CLEAN,
    prep: async T => { await keeper(T); await T.ev(async () => { const { S } = await import('/js/state.js'); window.__mftFusionReveal = true; S.resources.coins = 60000; (await import('/js/ui.js')).switchTab('shop'); }); await T.idle(400); await T.wait(1500); },
    end: T => T.ev(() => window.__tree), want: child, acts: [
      [200, 'buy first egg', buy(a.element, a)], tap(700), tap(700 + BEAT), tap(t1), [t1 + 1900, 'yay', yay],
      [4100, 'buy second egg', buy(b.element, b)], tap(4500), tap(4500 + BEAT), tap(t2), [t2 + 1500, 'yay', yay],
      [7300, 'both to the chamber', T => T.ev(async want => {
        const { S } = await import('/js/state.js'), F = await import('/js/fusion.js'), D = await import('/js/ui_den.js'), Ui = await import('/js/ui.js'), [p, q] = window.__two.map(i => S.creatures[i]); let hit = 0;
        for (let d = 20; d < 600 && !hit; d++) { S.counters.fusions = d; const c = F.computeChild(p, q, F.childSeedFor(p, q)); if (Object.entries(want).every(([k, v]) => c[k] === v)) hit = d; }
        const o = F.fusionOdds(p, q); window.__tree = { a: [p.name, p.rarity], b: [q.name, q.rarity], fusions: hit, rarityOdds: o.rarityOdds, elementOdds: F.childElementOdds(p, q, o) }; if (!hit) throw new Error('no such child ' + JSON.stringify(window.__tree));
        D.planPair(p.id, q.id); Ui.switchTab('den'); window.scrollTo(0, 0); return window.__tree; }, child)],
      [fuse, 'Fuse', T => T.ev(() => document.querySelector('#btn-fuse').click())],
      [card, 'fusion done', T => T.ev(async () => { const { S } = await import('/js/state.js'), F = await import('/js/fusion.js'), Cr = await import('/js/creature.js'), D = await import('/js/ui_den.js');
        S.pendingFusion.resolveAt = Date.now(); const c = F.tryResolveFusion(), isNew = S.discovered[Cr.speciesSignature(c)]?.count === 1; D.onFusionResolved(c, isNew); return { name: Cr.displayName(c), rarity: c.rarity, element: c.element, cls: c.cls, isNew }; })]] };
}
export const STORIES = {
  // red + blue: bird and tiger cub make a rainbow griffin
  'story-griffin': story({ a: { element: 'ember', type: 'avian', cls: 'trickster', rarity: 'uncommon' }, b: { element: 'tide', type: 'wyrm', cls: 'guardian', rarity: 'uncommon' }, child: { element: 'tide', cls: 'brute', rarity: 'rare' } }),
  // green + red: a leafy bird and a brass toy make a clockwork phoenix
  'story-phoenix': story({ a: { element: 'grove', type: 'avian', cls: 'guardian', rarity: 'uncommon' }, b: { element: 'ember', type: 'construct', cls: 'brute', rarity: 'uncommon' }, child: { element: 'ember', cls: 'seer', rarity: 'rare' } }),
  // stone + red: a grumpy crystal lump and a tiny chick make a winged crystal dragon
  'story-dragon': story({ a: { element: 'stone', type: 'beast', cls: 'brute', rarity: 'uncommon' }, b: { element: 'ember', type: 'avian', cls: 'seer', rarity: 'uncommon' }, child: { element: 'stone', cls: 'trickster', rarity: 'rare' } }),
  // blue + green: a blue bird and a mossy foal make a flower pegasus
  'story-pegasus': story({ a: { element: 'tide', type: 'avian', cls: 'seer', rarity: 'uncommon' }, b: { element: 'grove', type: 'crawler', cls: 'brute', rarity: 'uncommon' }, child: { element: 'grove', cls: 'trickster', rarity: 'rare' } }),
};
/** Older takes with an egg in them get the same clean look; their Yay is pressed through the page because the button is hidden. */
export const BOOK = CLEAN.replace('.den-result, .den-title, .den-plate, .den-tray, #topbar, #tabs', '#tab-none');      // the book keeps its own bars
export const clean = (scene, css = CLEAN) => ({ ...scene, toasts: false, css, acts: scene.acts.map(([at, l, fn]) => l === 'yay' ? [at, l, yay] : [at, l, fn]) });
