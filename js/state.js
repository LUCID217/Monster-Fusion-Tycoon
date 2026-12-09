// ============================================================================
// state.js — single owner of mutable game state.
// Every other module imports `S` (the live state object) and the helpers here,
// rather than scattering globals. save.js serializes exactly this shape.
// ============================================================================

import { CONFIG } from './config.js';

/** Build a brand-new game state (fresh save). Shape == CONFIG.save.schemaVersion. */
export function freshState() {
  return {
    version: CONFIG.save.schemaVersion,
    resources: {
      coins: CONFIG.economy.startingCoins,
      essence: CONFIG.economy.startingEssence,
      relics: CONFIG.economy.startingRelics,
    },
    creatures: {},        // id -> creature (see creature.js); v11 adds level, xp, xpTotal, copies, skills
    habitats: {},         // id -> { id, biome, level, decorations, name, fixture (v11) }
    habitatOrder: [],     // display order of habitat ids
    pendingFusion: null,  // { parentSnapshotA, parentSnapshotB, startedAt, resolveAt, childSeed } | null
    collectPool: 0,       // uncollected coins (manual-collect grind loop)
    discovered: {},       // the Dex: speciesSignature -> { name, element, type, cls, rarity, tier, seed, firstAt, count }.
                          // Base species 'element|type|cls'; hybrid species 'element|hybrid:<pair>|cls', whose entry also
                          // holds `pair` (v10+, ADR 0013). Saves that came through v9 also carry `dexV9` (the v9 discovery
                          // log, never changed) and, only if the rebuild failed, `dexRebuild: 'retry'`.
                          // v11: each entry holds `bestLevel`, the best level a creature of the species reached.
    lineage: {},          // childId -> { at, a: parentSnap, b: parentSnap } — ancestry ledger (v4+)
    upgrades: {           // one-time shop purchases
      autoCollector: false,
      groundskeeper: false,
      fusionRitualist: false,
    },
    counters: {           // lifetime stats driving milestones/objectives
      fusions: 0,
      eggsBought: 0,
      coinsEarned: 0,
      collects: 0,
      habitatsBuilt: 1,
      creatureId: 1,
      discoveries: 0,     // new species logged (v3+)
      habitatUpgrades: 0, // habitat level-ups bought (v3+)
      levelUps: 0,        // v11 (brief 058): levels gained by creatures
      teensRaised: 0,     // v11: creatures that reached teen by levelling (the teen milestone ladder)
      xpEarned: 0,        // v11: XP fights gave
      feeds: 0,           // v11: duplicates fed (build B)
      skillsLearned: 0,   // v11: trainer skills learned (build C)
    },
    objectives: {
      dailyDate: null,    // 'YYYY-MM-DD' the current dailies were rolled for
      daily: [],          // [{ id, kind, target, progress, done, claimed }]
      milestonesClaimed: {}, // e.g. { 'fusion_5': true }
      milestonesOwed: {},    // v10: steps claimable before they are reached, e.g. { 'discovery_60': true } (brief 048)
    },
    tutorial: {           // Cinder's guided first run (v6+)
      done: false,        // finished or skipped
      step: 0,            // index into the step list in ui_tutorial.js
      base: null,         // counter snapshot when the current step began (survives reloads)
      giftGiven: false,   // farewell coins paid (once per save, even if replayed)
      freeEggUsed: false, // first tutorial egg is free (once per save)
      freeFusionUsed: false, // first tutorial fusion is free and quick (once per save)
    },
    battle: {             // Sparring Ring record (v8+, brief 006)
      wins: 0, losses: 0,
      streak: 0,          // current win streak
      bestStreak: 0,
      dailyDate: null,    // 'YYYY-MM-DD' that dailyWins counts for
      dailyWins: 0,       // rewarded wins today (capped by CONFIG.battle.rewards.dailyRewardedWins)
      xpFights: 0,        // v11: fights today that gave XP (capped by CONFIG.battle.xp.fullFightsPerDay)
      active: null,       // { id, creatureId, seed, startedAt, boost } while a fight is on; that creature earns nothing
      tour: { done: false, step: 0, base: null }, // Cinder's Ring tour (v9+): shown on the first Ring visit
    },
    moneyHints: {         // brief 053: Cinder's one-time "what is this currency?" hint, shown once each (ui_money.js).
      coins: false,       // Backfilled on load like any missing field, so no schema bump; an older save that had
      essence: false,     // finished Cinder's tour counts coins as explained (save.js adoptSave).
      relics: false,
    },
    xpPool: 0,            // v11 (brief 058): the keeper's XP pool; fills from fusion refunds (spent from build C)
    items: { tapX3: 0, tapX5: 0, tapX10: 0 }, // v11: tap-multiplier charges (build B)
    clock: { maxSeen: Date.now() },           // v11: latest time seen (build B's moved-clock guard)
    lastSeen: Date.now(), // for offline progress on load
  };
}

/** The live state. Replaced wholesale by load/wipe via setState(). */
export let S = freshState();

export function setState(next) { S = next; }

// --- Small shared helpers ---------------------------------------------------

/** Creatures the keeper owns, counting a pending fusion's child as one (the egg mercy rule, the sell floor and
 *  feeding's floor all count this way; one function since brief 072). */
export function ownedCreatureCount() {
  return Object.keys(S.creatures).length + (S.pendingFusion ? 1 : 0);
}

export function creaturesInHabitat(habitatId) {
  return Object.values(S.creatures).filter(c => c.habitatId === habitatId);
}

/** Creatures not assigned to any habitat (the "reserve pen" — they earn nothing). */
export function reserveCreatures() {
  return Object.values(S.creatures).filter(c => c.habitatId === null);
}

export function habitatCapacity(h) {
  return CONFIG.habitats.baseCapacity + (h.level - 1) * CONFIG.habitats.capacityPerLevel;
}

export function canAfford(cost) {
  return (cost.coins ?? 0) <= S.resources.coins
    && (cost.essence ?? 0) <= S.resources.essence
    && (cost.relics ?? 0) <= S.resources.relics;
}

/** Deduct a {coins?, essence?, relics?} cost. Returns false (no-op) if unaffordable. */
export function spend(cost) {
  if (!canAfford(cost)) return false;
  S.resources.coins -= cost.coins ?? 0;
  S.resources.essence -= cost.essence ?? 0;
  S.resources.relics -= cost.relics ?? 0;
  return true;
}

export function earnCoins(n) {
  S.resources.coins += n;
  S.counters.coinsEarned += n;
}

/** True while the first-run tutorial's free egg is still on offer. */
export function tutorialFreeEgg() {
  return !!S.tutorial && !S.tutorial.done && !S.tutorial.freeEggUsed;
}

/** True while the first-run tutorial's free, quick fusion is still on offer. */
export function tutorialFreeFusion() {
  return !!S.tutorial && !S.tutorial.done && !S.tutorial.freeFusionUsed;
}

/** Cinder's farewell gift: pays CONFIG.tutorial.farewellGiftCoins once per save.
 *  Returns true if it paid just now (false if it was already given). */
export function payFarewellGift() {
  if (S.tutorial.giftGiven) return false;
  S.tutorial.giftGiven = true;
  S.resources.coins += CONFIG.tutorial.farewellGiftCoins;
  return true;
}
