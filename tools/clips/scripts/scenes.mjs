// The scripts. Each: seed, prep (prepared state in a throwaway profile), acts [ms, label, fn] = real taps and swipes, ms = length.
const click = (sel, nth = 0) => async T => { const l = T.page.locator(sel).nth(nth); await l.click({ timeout: 5000 }); };
const tab = t => click(`#tabs .tab[data-tab="${t}"]`);
/** A finger swipe from (x0,y0) to (x1,y1) spread over `ms`. Returns acts. */
const swipe = (at, ms, [x0, y0], [x1, y1], label) => {
  const n = Math.max(3, Math.round(ms / 33.4)), out = [[at, label, async T => { await T.page.mouse.move(x0, y0); await T.page.mouse.down(); }]];
  for (let i = 1; i <= n; i++) { const t = i / n, e = t * t * (3 - 2 * t); out.push([at + ms * t, '', T => T.page.mouse.move(x0 + (x1 - x0) * e, y0 + (y1 - y0) * e)]); }
  out.push([at + ms + 1, '', async T => { await T.page.mouse.up(); return 'up'; }]); return out;
};
const wheel = (at, ms, [x, y], total, label) => {
  const n = Math.round(ms / 16.7), out = [[at, label, T => T.page.mouse.move(x, y)]]; let was = 0;
  for (let i = 1; i <= n; i++) { const t = i / n, e = t * t * (3 - 2 * t), d = total * (e - was); was = e; out.push([at + ms * t, '', T => T.ev(({ x, y, d }) => document.querySelector('#wld-viewport').dispatchEvent(new WheelEvent('wheel', { deltaY: d, clientX: x, clientY: y, bubbles: true, cancelable: true })), { x, y, d })]); }
  return out;
};

/** Prepared keeper: six islands, five residents each, Keepers, full-ish chests. Hybrids come from the game's own computeChild(). */
async function keeper(T, { dex = 'home' } = {}) {
  await T.ev(async ({ dex }) => {
    const { S } = await import('/js/state.js'), Cr = await import('/js/creature.js'), F = await import('/js/fusion.js'), E = await import('/js/economy.js'), D = await import('/js/dex.js'), L = await import('/js/lineage.js');
    S.tutorial.done = true; S.tutorial.freeEggUsed = S.tutorial.freeFusionUsed = true; S.battle.tour.done = true; S.battle.coached = true; S.trainers.hinted = true;
    Object.assign(S.moneyHints, { coins: true, essence: true, relics: true });
    Object.assign(S.counters, { fusions: 20, collects: 60, eggsBought: 12 });
    S.creatures = {}; S.discovered = {};
    const T0 = Date.UTC(2026, 11, 24, 11, 0, 0);
    // a real fusion child of the wanted species: tries parent seeds until the game's own roll gives it
    const hybrid = (element, pair, cls, rarity = null) => {
      const [ta, tb] = pair.split('_');
      for (let d = 0; d < 400; d++) {
        const p = { rarity: rarity === 'legendary' ? 'epic' : 'rare', element, cls };
        const a = Cr.makeBaseCreature({ ...p, type: ta, seed: 5000 + d * 7919 }), b = Cr.makeBaseCreature({ ...p, type: tb, seed: 6000 + d * 7919 });
        const c = F.computeChild(a, b, F.childSeedFor(a, b));
        if (c.element === element && c.cls === cls && (!rarity || c.rarity === rarity)) { c.bornAt = T0; L.recordFusion(c, a, b); return c; }
      }
      return null;
    };
    const base = (element, type, cls, level = 1, rarity = 'uncommon') => { const c = Cr.makeBaseCreature({ element, type, cls, rarity, seed: 7000 + type.length * 31 + cls.length }); c.level = level; c.bornAt = T0; return c; };
    window.__mk = { hybrid, base };
    const put = (c, h) => { if (!c) throw new Error('no creature'); if (!c.level) c.level = 1; S.creatures[c.id] = c; c.habitatId = h ? h.id : null; return c; };
    window.__put = put;
    const meadow = S.habitats[S.habitatOrder[0]];
    const cast = {
      ember: [['avian_wyrm', 'brute', 'legendary'], ['avian_crawler', 'trickster'], ['wyrm', 'brute', 1], ['crawler', 'tender', 11]],
      stone: [['beast_construct', 'guardian', 'legendary'], ['avian_construct', 'seer'], ['construct', 'tender', 1], ['wyrm', 'guardian', 11]],
      frost: [['avian_crawler', 'seer', 'legendary'], ['beast_wyrm', 'brute'], ['wyrm', 'brute', 1], ['crawler', 'brute', 1]],
      tide: [['crawler_wyrm', 'seer', 'legendary'], ['avian_beast', 'trickster'], ['wyrm', 'trickster', 1], ['beast', 'tender', 1]],
      grove: [['avian_crawler', 'trickster', 'legendary'], ['beast_wyrm', 'tender'], ['crawler', 'seer', 1], ['wyrm', 'tender', 1]],
    };
    const mk = (el, r) => r[0].includes('_') ? hybrid(el, r[0], r[1], r[2]) : base(el, r[0], r[1], r[2]);
    meadow.level = 3; meadow.keeper = 1;
    for (const [el, list] of Object.entries(cast)) {
      const h = E.makeHabitat(el); h.level = 3; h.keeper = 2; h.decorations = 2; S.habitats[h.id] = h; S.habitatOrder.push(h.id);
      for (const r of list) put(mk(el, r), h);
    }
    for (const r of [['grove', 'avian_wyrm', 'tender', 'legendary'], ['ember', 'avian_construct', 'seer'], ['frost', 'crawler', 'seer', 1], ['tide', 'avian_crawler', 'guardian'], ['stone', 'beast', 'seer', 1]]) put(mk(r[0], r.slice(1)), meadow);
    S.counters.habitatsBuilt = 6;
    for (const c of Object.values(S.creatures)) F.registerDiscovery(c, { bounty: false });
    if (dex === 'book') { // a well-filled book: every ember species but one, most of the others (a gap about every fifth cell)
      let i = 0;
      for (const el of ['ember', 'stone', 'frost', 'tide', 'grove']) for (const p of D.DEX_PAGES) for (const row of p.rows) for (const cls of ['brute', 'guardian', 'tender', 'seer', 'trickster']) {
        i++; const key = D.dexKey({ element: el, ...(row.pair ? { pair: row.pair } : { type: row.type }), cls });
        if (S.discovered[key]) continue;
        if (key === 'ember|avian|trickster' || (el !== 'ember' && ((i * 2654435761) >>> 0) % 100 < 22)) continue;
        const c = row.pair ? hybrid(el, row.pair, cls) : base(el, row.type, cls, i % 3 ? 1 : 11, ['common', 'uncommon', 'rare'][i % 3]);
        if (c) F.registerDiscovery(c, { bounty: false });
      }
    }
    S.resources.coins = 48250; S.resources.essence = 640; S.resources.relics = 14;
    (await import('/js/save.js')).saveGame?.();
    const Ui = await import('/js/ui.js'); Ui.renderResources(); Ui.renderActiveTab();
  }, { dex });
  await T.idle(300); await T.wait(2500);
}
const tour = async T => { for (let i = 0; i < 6; i++) { await goHome(i)(T); await T.idle(200); await T.wait(700); } };
const chests = T => T.ev(async () => { const { S } = await import('/js/state.js'), E = await import('/js/economy.js'); for (const id of S.habitatOrder) S.habitats[id].pool = Math.round(E.chestCap(S.habitats[id]) * .92); E.holdChestsForTap(); const Ui = await import('/js/ui.js'); Ui.renderResources(); Ui.renderActiveTab(); });
const goHome = hid => T => T.ev(async i => { const { S } = await import('/js/state.js'); (await import('/js/ui_world.js')).setMenagerieView('home'); (await import('/js/ui_home.js')).setHomeHabitat(S.habitatOrder[i]); (await import('/js/ui.js')).switchTab('menagerie'); window.scrollTo(0, 0); }, hid);

/** Tap an egg's buy button with the random stream set so the shop's own roll gives `want` (the odds are the shop's own). */
const buy = (kind, want) => async T => {
  const got = await T.ev(async ({ kind, want }) => {
    const Cr = await import('/js/creature.js'), Sh = await import('/js/shop.js'), R = await import('/js/rng.js'), { CONFIG } = await import('/js/config.js');
    const keep = Math.random; let hit = null, tried = 0; const now = Date.now();
    for (let k = 1; k < 60000 && !hit; k++) {
      tried++; window.__seed(k); const fresh = () => (now ^ (Math.random() * 0xffffffff)) >>> 0; let c;
      if (kind === 'radiant') { const rar = R.weightedPick(R.mulberry32(fresh()), Sh.radiantEggOdds().weights); if (rar !== want.rarity) continue; c = Cr.makeBaseCreature({ rarity: rar, seed: fresh() }); }
      else c = Cr.makeBaseCreature({ element: kind, rarityWeights: Sh.eggWeights().weights, seed: fresh() });
      if (Object.entries(want).every(([a, b]) => c[a] === b)) { hit = { k, name: c.name, rarity: c.rarity, element: c.element, type: c.type, cls: c.cls }; }
    }
    Math.random = keep; if (hit) window.__seed(hit.k);
    return { ...hit, tried, date: now };
  }, { kind, want });
  const b = T.page.locator(kind === 'radiant' ? '#buy-radiant' : `#element-eggs button[data-el="${kind}"]`);
  await T.ev(sel => { const n = document.querySelector(sel); n.click(); }, kind === 'radiant' ? '#buy-radiant' : `#element-eggs button[data-el="${kind}"]`);
  return got;
};
const crack = async T => { await T.page.mouse.click(180, 300); };
const eggTaps = (at, gap = 420) => [0, 1, 2].map(i => [at + i * gap, 'crack ' + (i + 1), async T => { const b = await T.page.locator('#hatch-egg').boundingBox(); await T.page.mouse.click(b.x + b.width / 2, b.y + b.height / 2); }]);
const yay = async T => { await T.page.locator('#hatch-done').click(); };
const shopPrep = async T => { await keeper(T); await T.ev(() => import('/js/ui.js').then(m => m.switchTab('shop'))); await T.idle(400); await T.wait(1500); };
const info = T => T.ev(async () => { const { S } = await import('/js/state.js'); return { species: Object.keys(S.discovered).length, coins: Math.round(S.resources.coins), text: document.querySelector('#hatch-result:not(.hidden), #fight-result, .goal-found')?.innerText?.replace(/\s+/g, ' ') }; });

export const SCENES = {
  eggs: { seed: 11, ms: 10600, prep: shopPrep, end: info, acts: [
    [200, 'buy ember egg', buy('ember', { type: 'wyrm', cls: 'brute', rarity: 'uncommon' })], ...eggTaps(700), [3000, 'yay', yay],
    [3200, 'buy frost egg', buy('frost', { type: 'wyrm', cls: 'trickster' })], ...eggTaps(3600), [5900, 'yay', yay],
    [6100, 'buy radiant egg', buy('radiant', { rarity: 'legendary', element: 'tide', type: 'crawler' })], ...eggTaps(6700, 520)] },

  home: { seed: 21, ms: 9600, prep: async T => { await keeper(T); await chests(T); await tour(T); await goHome(0)(T); await T.idle(400); await T.wait(2000); }, end: info, acts: [
    [900, 'collect all', click('#btn-collect')],
    ...swipe(2900, 200, [340, 230], [90, 230], 'swipe to Ember'), ...swipe(4100, 200, [340, 230], [90, 230], 'swipe to Stone'),
    ...swipe(5300, 200, [340, 230], [90, 230], 'swipe to Frost'), ...swipe(6500, 200, [340, 230], [90, 230], 'swipe to Tide'), ...swipe(7700, 200, [340, 230], [90, 230], 'swipe to Grove')] },

  bookturn: { view: [540, 960], seed: 31, ms: 8600, prep: async T => { await keeper(T, { dex: 'book' }); await T.ev(() => import('/js/ui.js').then(m => m.switchTab('collection'))); for (const i of [1, 2, 3, 4, 0]) { await click('.dex-tab', i)(T); await T.idle(100); await T.wait(1100); } await T.idle(400); await T.wait(1500); }, end: info, acts: [
    ...swipe(700, 230, [430, 600], [110, 600], 'turn to Hybrids I'), ...swipe(1700, 230, [430, 600], [110, 600], 'turn to Hybrids II'),
    [2700, 'Stone', click('.dex-tab', 1)], [3500, 'Frost', click('.dex-tab', 2)], [4300, 'Tide', click('.dex-tab', 3)], [5100, 'Grove', click('.dex-tab', 4)],
    ...swipe(6000, 230, [110, 600], [430, 600], 'turn back'), ...swipe(6900, 230, [110, 600], [430, 600], 'turn back')] },

  bookgap: { toasts: true, view: [540, 960], seed: 41, ms: 8600, prep: async T => { await keeper(T, { dex: 'book' }); await T.ev(async () => { (await import('/js/goal.js')).setGoal('ember|avian|trickster'); (await import('/js/ui.js')).switchTab('shop'); }); await T.idle(300); await T.wait(800); await T.ev(() => import('/js/ui.js').then(m => m.switchTab('collection'))); await T.idle(400); await T.wait(4000); }, end: info, acts: [
    [1300, 'Shop', tab('shop')], [1700, 'buy ember egg', buy('ember', { type: 'avian', cls: 'trickster' })], ...eggTaps(2200, 380), [4500, 'yay', yay], [4800, 'Bestiary', tab('collection')]] },

  // Home, one tap on World, the whole island group; the camera then flies along it (a crop of the real page).
  world: { view: [540, 960], seed: 51, ms: 8400, prep: async T => { await keeper(T); await chests(T); await T.ev(async () => { (await import('/js/ui_world.js')).setMenagerieView('island'); (await import('/js/ui.js')).switchTab('menagerie'); }); await T.idle(300); await T.wait(2500); await goHome(3)(T); await T.idle(400); await T.wait(2000); }, end: info,
    acts: [[900, 'tap World', click('#hm-world')]],
    cam: t => {
      const M = [11, 288, 518, 272], W = 153, key = [[0, 0, 0, 540], [1.3, 0, 0, 540], [2.1, M[0] + 14, M[1], W], [3.2, M[0] + 105, M[1], W], [4.4, M[0] + 350, M[1], W], [5.6, M[0] + 190, M[1], W], [6.6, 0, 0, 540], [99, 0, 0, 540]];
      let k = 0; while (key[k + 1][0] <= t) k++; const [a, b] = [key[k], key[k + 1]], u = (t - a[0]) / (b[0] - a[0]), e = u * u * (3 - 2 * u);
      return [1, 2, 3].map(n => a[n] + (b[n] - a[n]) * e);
    } },

  // Extra 1: one species growing up (the book's species window: baby, kid, teen).
  grow: { view: [432, 768], seed: 71, ms: 5800, prep: async T => { await keeper(T); await T.ev(async () => { const { S } = await import('/js/state.js'); S.discovered['ember|wyrm|brute'].bestLevel = 12; (await import('/js/ui.js')).switchTab('collection'); }); await T.idle(400); await T.wait(2500); await click('.dex-cell[data-key="ember|wyrm|brute"]')(T); await T.idle(300); await T.wait(1500); await click('#sp-close')(T); await T.idle(300); }, end: info, acts: [
    [500, 'open Emberpurr Brute', click('.dex-cell[data-key="ember|wyrm|brute"]')], [1900, 'baby card', click('.stage-card', 0)], [2900, 'back', click('#card-view-close')], [3100, 'kid card', click('.stage-card', 1)], [4100, 'back', click('#card-view-close')], [4300, 'teen card', click('.stage-card', 2)]] },

  // Extra 2: two legendary hybrids fused (the pair's own odds are logged).
  mythic: { view: [432, 768], seed: 81, ms: 5400, prep: async T => { await keeper(T); await T.ev(async () => {
      const { S } = await import('/js/state.js'), F = await import('/js/fusion.js'), Ui = await import('/js/ui.js'), D = await import('/js/ui_den.js'); window.__mftFusionReveal = true; let hit = 0;
      const a = window.__mk.hybrid('ember', 'avian_wyrm', 'brute', 'legendary'), b = window.__mk.hybrid('frost', 'crawler_wyrm', 'seer', 'legendary');
      for (let d = 20; d < 400 && !hit; d++) { S.counters.fusions = d; const c = F.computeChild(a, b, F.childSeedFor(a, b)); if (c.rarity === 'mythic' && a.type !== b.type) hit = d; }
      window.__tree = { a: [a.name, a.type, a.rarity], b: [b.name, b.type, b.rarity], fusions: hit, odds: F.fusionOdds(a, b).rarityOdds }; if (!hit) throw new Error('no mythic ' + JSON.stringify(window.__tree));
      window.__put(a, null); window.__put(b, null); S.resources.coins = 1e6; S.resources.essence = 5000; D.planPair(a.id, b.id); Ui.renderResources(); Ui.switchTab('den'); window.scrollTo(0, 0); }); await T.idle(600); await T.wait(2500); },
    begin: T => T.ev(async () => { const Ui = await import('/js/ui.js'); Ui.switchTab('shop'); Ui.switchTab('den'); }),
    end: T => T.ev(() => window.__tree), acts: [
    [700, 'Fuse', click('#btn-fuse')],
    [2900, 'fusion done', T => T.ev(async () => { const { S } = await import('/js/state.js'), F = await import('/js/fusion.js'), Cr = await import('/js/creature.js'), D = await import('/js/ui_den.js');
      S.pendingFusion.resolveAt = Date.now(); const c = F.tryResolveFusion(); window.__best = c.id; D.onFusionResolved(c, S.discovered[Cr.speciesSignature(c)]?.count === 1); return [c.name, c.rarity, c.element]; })]] },

  // The fight: the rival seed and the taps were searched with the game's own simulateBattle (ringSearch below); the taps here are real clicks.
  ring: { seed: 61, ms: 24500, prep: async T => { await keeper(T); await T.ev(ringSetup, RING); await T.idle(300); await T.wait(2500); }, end: info, acts: [[700, 'Start sparring', click('#btn-spar')],
    ...Array.from({ length: 230 }, (_, i) => [1000 + i * 100, '', T => autoTap(T)])] },
};
export const RING = { fighter: ['ember', 'avian_wyrm', 'brute'], seed: 1383, plan: { 4: 'heavySlam', 6: 'flareBurst' } };
const ringSetup = async R => {
  const { S } = await import('/js/state.js'), Ui = await import('/js/ui.js');
  const c = Object.values(S.creatures).find(x => x.element === R.fighter[0] && x.cls === R.fighter[2] && x.tier > 1); c.level = 12;
  S.creatures = { [c.id]: c, ...S.creatures }; S.battle.rival = { seed: R.seed, beaten: false, xp: {} }; window.__plan = R.plan;
  Ui.switchTab('ring'); document.querySelector(`#ring-roster button[data-id="${c.id}"]`)?.click(); window.scrollTo(0, 0);
};
/** Follows the plan { my turn number: move } by clicking the real button as soon as it can be used. */
const autoTap = async T => T.ev(async () => {
  const b = (await import('/js/ui_battle.js')).fightRecord()?.b; if (!b || b.over || b.next !== 'you') return;
  const id = window.__plan[b.you.actions]; if (!id) return;
  const n = document.querySelector(`#fight-actions button[data-move="${id}"]`); if (n && !n.disabled && n.getAttribute('aria-pressed') !== 'true') n.click();
});
export { keeper, ringSetup };
