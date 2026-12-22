// ============================================================================
// tests/objectives_sim.mjs: the objectives playthrough (launch ship item 11).
//
// A fresh save played by a plain, sensible keeper bot on a virtual clock: Cinder's first run done by its actions
// (free egg, placing, free fusion, a second island, the farewell gift), then a loop every `step` seconds that
// collects, tends, hatches, places, fuses, upgrades, builds, hires a Keeper and spars, claiming whatever objective
// is ready. It records when every daily kind reaches each of its targets and when each milestone track reaches
// its first steps. The test (tests/run.mjs) and the report table both read playthrough()'s result.
//
// clockInit runs before any page script: Date.now reads a virtual clock that __mftAdvance(sec) moves forward, and
// the game's own loop interval is cleared by stopLoops() so only the bot moves time (no double ticks).
// ============================================================================

export const clockInit = {
  fn: () => {
    const real = Date.now.bind(Date);
    let off = 0;
    Date.now = () => real() + off;
    window.__mftAdvance = sec => { off += sec * 1000; };
    const ids = [];
    const si = window.setInterval.bind(window);
    window.setInterval = (...a) => { const id = si(...a); ids.push(id); return id; };
    window.__mftStopLoops = () => { for (const id of ids) clearInterval(id); ids.length = 0; };
  },
  arg: null,
};

/** Runs in the page. Returns { log, dailies, milestones, end }. */
export async function playthrough(page, { minutes = 30, step = 15, trainers = false } = {}) {
  return page.evaluate(async ({ minutes, step, trainers }) => {
    const { S, reserveCreatures, creaturesInHabitat, habitatCapacity } = await import('/js/state.js');
    const { CONFIG } = await import('/js/config.js');
    const E = await import('/js/economy.js');
    const F = await import('/js/fusion.js');
    const SH = await import('/js/shop.js');
    const SP = await import('/js/sparring.js');
    const BT = await import('/js/battle.js');
    // An average keeper in the Ring (ADR 0021): counters every other warning, fires the element special when it can.
    const ringTaps = spar => {
      const b = BT.startBattle(spar.fighter, spar.rival, spar.spar.seed, { coach: spar.spar.coach });
      let warnings = 0;
      while (!b.over) {
        let move = null;
        if (b.next === 'you') {
          const can = id => !BT.cantUse(b, 'you', id), counter = BT.counterOf(b.you.c);
          if (b.foe.signal && can(counter) && warnings++ % 2 === 0) move = counter;
          else if (can(b.you.moves[1])) move = b.you.moves[1];
        }
        BT.stepBattle(b, move);
      }
      return b.taps;
    };
    const O = await import('/js/objectives.js');
    const W = await import('/js/wallet.js');
    const TR = await import('/js/trainers.js');
    window.__mftStopLoops();
    const t0 = Date.now();
    const min = () => +((Date.now() - t0) / 60000).toFixed(1);
    const log = [];
    const note = s => log.push(`${min()}m ${s}`);
    const coins = () => S.resources.coins;
    const freeSlot = () => S.habitatOrder.find(hid => creaturesInHabitat(hid).length < habitatCapacity(S.habitats[hid]));
    const placeAll = () => {
      for (const c of reserveCreatures()) {
        const match = S.habitatOrder.find(hid => S.habitats[hid].biome === c.element
          && creaturesInHabitat(hid).length < habitatCapacity(S.habitats[hid]));
        const hid = match || freeSlot();
        if (!hid) break;
        E.placeCreature(c, hid);
      }
    };
    const advance = sec => {
      for (let left = sec; left > 0; left -= CONFIG.economy.maxTickGapSeconds) {
        const dt = Math.min(CONFIG.economy.maxTickGapSeconds, left);
        window.__mftAdvance(dt);
        E.economyTick(dt);
        const child = F.tryResolveFusion();
        if (child) { note(`fusion resolved: ${child.rarity} ${child.element} t${child.tier}`); placeAll(); }
      }
    };
    // Counter baselines and the first times each daily target / milestone step was reached.
    const base = { ...S.counters };
    const dailyKinds = Object.entries(CONFIG.objectives.dailyTargets);
    const counterOf = { fuse: 'fusions', collect: 'collects', egg: 'eggsBought', earn: 'coinsEarned', discover: 'discoveries', upgrade: 'habitatUpgrades' };
    const dailies = {};
    const milestones = {};
    const claimed = { daily: 0, dailyCoins: 0, dailyEssence: 0, milestone: 0 };
    const watch = () => {
      for (const [kind, targets] of dailyKinds) for (const t of targets) {
        const k = `${kind}:${t}`;
        if (dailies[k] === undefined && S.counters[counterOf[kind]] - base[counterOf[kind]] >= t) dailies[k] = min();
      }
      for (const m of O.milestoneList()) if (m.done && milestones[m.id] === undefined) milestones[m.id] = min();
      O.ensureDailies();
      for (const d of S.objectives.daily) {
        const r = O.claimDaily(d);
        if (r.ok) { claimed.daily++; claimed.dailyCoins += r.coins; claimed.dailyEssence += r.essence; note(`claimed daily "${d.label}"`); }
      }
      for (const m of O.milestoneList()) if (m.done && !m.claimed && O.claimMilestone(m.id).ok) { claimed.milestone++; note(`claimed milestone ${m.id}`); }
    };

    // --- Cinder's first run, by its actions (ui_tutorial.js STEPS) ---
    advance(10);
    E.collectRevenue(); note('tutorial: collect');
    const egg = SH.buyEgg(); note(`tutorial: free egg ${egg.ok} ${egg.creature?.rarity}`);
    placeAll();
    const two = Object.values(S.creatures).sort((a, b) => a.tier - b.tier).slice(0, 2);
    const fu = F.startFusion(two[0].id, two[1].id); note(`tutorial: free fusion ${fu.ok}`);
    advance(CONFIG.tutorial.freeFusionSec + 1);
    const built = E.buyHabitat('meadow'); note(`tutorial: second island ${built.ok}`);
    placeAll();
    S.tutorial.done = true;
    W.payFarewellGift(); note(`tutorial: farewell gift, coins ${Math.floor(coins())}`);
    watch();

    // --- The loop: a keeper glancing at the game every `step` seconds ---
    let sinceCollect = 0, sinceSpar = 0;
    let firstKeeper = null, firstTrainer = null, firstLesson = null, fav = null, favId = null;
    const end = t0 + minutes * 60000;
    while (Date.now() < end) {
      advance(step);
      sinceCollect += step; sinceSpar += step;
      if (sinceCollect >= 30 && E.chestsTotal() >= 1) { E.collectRevenue(); sinceCollect = 0; }
      for (const hid of S.habitatOrder) {
        const h = S.habitats[hid];
        if (E.canTend(h) && creaturesInHabitat(hid).length && E.tendHabitat(h).ok) note(`tend ${h.name}`);
      }
      if (E.keeperUnlocked()) {
        // Trainers mode (trainers brief): a keeper who wants a trainer hires on an element island first.
        const open = S.habitatOrder.filter(hid => !S.habitats[hid].keeper);
        const elementKeeper = S.habitatOrder.some(id => S.habitats[id].biome !== 'meadow' && S.habitats[id].keeper);
        const hid = trainers ? (open.find(id => S.habitats[id].biome !== 'meadow') || (elementKeeper ? open[0] : null)) : open[0];
        const h = S.habitats[hid] || null;
        const cost = h && E.keeperNextCost(h);
        if (cost && W.canAfford(cost) && E.buyKeeper(h).ok) { note(`hired a Keeper on ${h.name} (${h.biome})`); if (firstKeeper === null) firstKeeper = min(); }
      }
      if (trainers) {
        // The favourite: the highest-level monster of an element with a trainer, else of any element. Lessons first,
        // then the pool's XP on it.
        const here = TR.presentTrainers();
        if (here.length && firstTrainer === null) { firstTrainer = min(); note(`trainer arrived: ${here.join()}`); }
        const byLv = Object.values(S.creatures).sort((a, b) => (b.level || 1) - (a.level || 1) || a.id.localeCompare(b.id));
        fav = byLv.find(c => here.includes(c.element)) || byLv[0] || null;
        if (fav) favId = fav.id;
        for (const c of byLv) {
          const r = TR.learnLesson(c);
          if (r.ok) { note(`lesson ${r.rank}${r.free ? ' (free)' : ''} for ${c.element} Lv ${c.level}`); if (firstLesson === null) firstLesson = min(); }
        }
        if (fav && !TR.xpBlock(fav)) { const g = TR.giveTrainerXp(fav); if (g.ok && g.to > g.from) note(`pool XP: ${fav.element} Lv ${g.to}`); }
      }
      // Trainers mode: the favourite's element island, as soon as it can be paid for.
      if (trainers && fav && fav.element && !S.habitatOrder.some(hid => S.habitats[hid].biome === fav.element) && coins() >= E.nextHabitatCost()) {
        const b = E.buyHabitat(fav.element); if (b.ok) { note(`built island ${S.habitatOrder.length} (${fav.element})`); E.placeCreature(fav, b.habitat.id); }
      }
      placeAll();
      // Trainers brief: a sensible keeper saves for the first Keeper once it is for hire (no eggs, upgrades or
      // builds until it is paid for; fusions and the Ring go on).
      const saving = E.keeperUnlocked() && !S.habitatOrder.some(hid => S.habitats[hid].keeper);
      // Hatch an egg when there is room for it and it leaves something for a fusion.
      if (!saving && freeSlot() && !reserveCreatures().length && coins() >= SH.eggPrice() + CONFIG.fusion.baseCostCoins) {
        const r = SH.buyEgg(); if (r.ok) { note(`egg ${r.creature.rarity} ${r.creature.element}${r.isNew ? ' (new)' : ''}`); placeAll(); }
      }
      // Fuse the two shallowest creatures once there are enough to keep two earning.
      if (!S.pendingFusion && Object.keys(S.creatures).length >= 4) {
        const pair = Object.values(S.creatures).filter(c => !trainers || c.id !== favId).sort((a, b) => a.tier - b.tier || a.id.localeCompare(b.id)).slice(0, 2);
        const cost = F.fusionCost(pair[0], pair[1]);
        if (W.canAfford(cost) && F.startFusion(pair[0].id, pair[1].id).ok) note(`fusion started (${cost.coins}c ${cost.essence}e)`);
      }
      // Room to grow: upgrade the smallest island once a fusion's worth is spare, or build one when every island is full.
      const low = S.habitatOrder.map(hid => S.habitats[hid]).sort((a, b) => a.level - b.level)[0];
      if (saving) { /* saving for the Keeper */ } else if (low.level < CONFIG.habitats.maxLevel && coins() >= E.upgradeCost(low) + 2 * CONFIG.fusion.baseCostCoins + SH.eggPrice()) {
        if (E.upgradeHabitat(low).ok) note(`upgrade ${low.name} -> ${low.level}`);
      } else if (!freeSlot()) {
        const h = S.habitatOrder.map(hid => S.habitats[hid]).sort((a, b) => a.level - b.level)[0];
        const up = E.upgradeCost(h);
        if (h.level < CONFIG.habitats.maxLevel && coins() >= up && up <= E.nextHabitatCost()) { if (E.upgradeHabitat(h).ok) note(`upgrade ${h.name} -> ${h.level}`); }
        else if (coins() >= E.nextHabitatCost()) {
          // Trainers mode: an element island for the favourite's element (its trainer comes with a Keeper there).
          const want = trainers && fav && !S.habitatOrder.some(hid => S.habitats[hid].biome === fav.element) ? fav.element : 'meadow';
          const b = E.buyHabitat(want); if (b.ok) note(`built island ${S.habitatOrder.length} (${want})`);
        }
      }
      // The Ring: a fight with the strongest creature every couple of minutes.
      if (sinceSpar >= 120) {
        sinceSpar = 0;
        const best = (trainers && S.creatures[favId]) || Object.values(S.creatures).sort((a, b) => b.tier - a.tier)[0];
        const b = best && SP.beginSpar(best.id);
        if (b?.ok) { const r = SP.finishSpar(b.spar.id, ringTaps(b)); note(`spar ${r.winner}`); }
      }
      watch();
    }
    return {
      log, dailies, milestones, claimed, firstKeeper, firstTrainer, firstLesson,
      end: {
        minutes: min(), coins: Math.floor(coins()), essence: S.resources.essence, relics: S.resources.relics,
        counters: { ...S.counters }, creatures: Object.keys(S.creatures).length, islands: S.habitatOrder.length,
        keepers: S.habitatOrder.filter(hid => S.habitats[hid].keeper).length, dex: Object.keys(S.discovered).length,
        today: S.objectives.daily.map(d => `${d.label} ${O.dailyProgress(d)}/${d.target}${d.claimed ? ' claimed' : ''}`),
      },
    };
  }, { minutes, step, trainers });
}

/** clockInit made exact (ship item 11 test): the clock starts at `start` (ms) and moves only by __mftAdvance, and
 *  Math.random is a seeded stream (mulberry32 of `seed`), so egg rolls and fusion seeds are the same every run. */
export const clockInitSeeded = (seed, start = Date.UTC(2026, 11, 21, 0, 0, 0)) => ({
  fn: ({ seed, start }) => {
    let off = 0;
    Date.now = () => start + off;
    window.__mftAdvance = sec => { off += sec * 1000; };
    let a = seed >>> 0;
    Math.random = () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    const ids = [];
    const si = window.setInterval.bind(window);
    window.setInterval = (...x) => { const id = si(...x); ids.push(id); return id; };
    window.__mftStopLoops = () => { for (const id of ids) clearInterval(id); ids.length = 0; };
  },
  arg: { seed, start },
});
