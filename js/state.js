// ============================================================================
// state.js — single owner of mutable game state.
// Every other module imports `S` (the live state object) and the helpers here,
// rather than scattering globals. save.js serializes exactly this shape.
// ============================================================================

import { CONFIG } from './config.js';
import { freshSeed } from './rng.js';

/** Build a brand-new game state (fresh save). Shape == CONFIG.save.schemaVersion. */
export function freshState() {
  return {
    version: CONFIG.save.schemaVersion,
    resources: {
      coins: CONFIG.economy.startingCoins,
      essence: CONFIG.economy.startingEssence,
      relics: CONFIG.economy.startingRelics,
    },
    creatures: {},        // id -> creature (see creature.js); v11 adds level, xp, xpTotal, copies, skills; v16 favourite
    habitats: {},         // id -> { id, biome, level, decorations, name, fixture (v11),
                          //        keeper, pool, kW, kBanked, tendW (v14: the island's chest, Keeper and Tend) }
    habitatOrder: [],     // display order of habitat ids
    pendingFusion: null,  // { parentSnapshotA, parentSnapshotB, startedAt, resolveAt, childSeed } | null
    discovered: {},       // the Dex: speciesSignature -> { name, element, type, cls, rarity, tier, seed, firstAt, count }.
                          // Base species 'element|type|cls'; hybrid species 'element|hybrid:<pair>|cls', whose entry also
                          // holds `pair` (v10+, ADR 0013). Saves that came through v9 also carry `dexV9` (the v9 discovery
                          // log, never changed) and, only if the rebuild failed, `dexRebuild: 'retry'`.
                          // v11: each entry holds `bestLevel`, the best level a creature of the species reached.
    lineage: {},          // childId -> { at, a: parentSnap, b: parentSnap } — ancestry ledger (v4+)
    upgrades: {           // one-time shop purchases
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
      dailyDate: null,    // 'YYYY-MM-DD' that xpFights counts for (paid wins: limits.paidWins since v12)
      xpFights: 0,        // v11: fights today that gave XP (capped by CONFIG.battle.xp.fullFightsPerDay)
      active: null,       // { id, creatureId, seed, startedAt } while a fight is on; that creature earns nothing
      coached: false,     // v16: the Ring's coached first fight has been had
      rival: null,        // { seed, beaten, xp: { creatureId: XP already paid } }: the rival in the lobby (ADR 0023; tidied on load)
      tour: { done: false, step: 0, base: null }, // Cinder's Ring tour (v9+): shown on the first Ring visit
    },
    moneyHints: {         // brief 053: Cinder's one-time "what is this currency?" hint, shown once each (ui_money.js).
      coins: false,       // Backfilled on load like any missing field, so no schema bump; an older save that had
      essence: false,     // finished Cinder's tour counts coins as explained (save.js adoptSave).
      relics: false,
    },
    xpPool: 0,            // v11 (brief 058): the trainers' XP pool (v15); Tend, fusion and feeding refunds; spent at a trainer
    target: null,         // v16: the Bestiary goal, a Dex key the keeper hasn't found yet (goal.js), or null
    clock: { maxSeen: Date.now() },           // v11: latest time seen (the moved-clock guard, limits.js, since v12)
    // v12 (brief 076): the 4-hour allowances, key -> { left, w } (limits.js); each starts with one refill's worth.
    limits: Object.fromEntries(Object.entries(CONFIG.limits.allowances).map(([k, a]) =>
      [k, { left: a.refill, w: Math.floor(Date.now() / 1000 / a.periodSeconds) }])),
    rev: 0,               // v12: +1 on every save (saveGame); unused until cloud saves
    deviceId: newDeviceId(), // v12: a random id for this save's device; unused until cloud saves
    grantsApplied: [],    // v12: ids of purchase grants already paid; unused until the store
    // v13 (brief 087): the rotating shop. `r` is the latest rotation the shop has seen (rotating_shop.js), `bought`
    // the copies bought from each slot in it (CONFIG.shop.rotating.slots long).
    shop: { r: Math.floor(Date.now() / 1000 / CONFIG.limits.windowSeconds), bought: new Array(CONFIG.shop.rotating.slots).fill(0) },
    trainers: { taught: 0, hinted: false }, // v15: lessons taken (the first is free), Cinder's trainer hint shown (trainers.js)
    lastSeen: Date.now(), // for offline progress on load
  };
}

/** A random 32-hex-digit id (v12 `deviceId`). Not game logic: nothing about play depends on it. */
export function newDeviceId() {
  const bytes = new Uint8Array(16);
  try { crypto.getRandomValues(bytes); } catch { for (let i = 0; i < 16; i++) bytes[i] = freshSeed() & 0xff; }
  return Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
}

/** The live state. Replaced wholesale by load/wipe via setState(). */
export let S = freshState();
/** Session-only state: lives for one page load and is never saved (no save field, report 126 E2).
 *  heldForTap: habitat id -> whole coins that were in the chest at boot (away time included); they wait for the
 *  keeper's tap, and the Keeper banks only what the chest gains while the game is open.
 *  goalFound: the Dex key of a Bestiary goal just reached, until its small celebration has shown (ui_goal.js). */
export const session = { heldForTap: new Map(), goalFound: null };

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

// Currencies change only in wallet.js (grant / spend, brief 076).

/** S.tutorial.step from here up is the fusion-first opening (ADR 0028), which only a new game starts (main.js). Below it: the
 *  tours from before, and the replay (ui_tutorial.js STEP_BASE). */
export const FIRST_RUN_BASE = CONFIG.tutorial.firstRunStep;

/** A new game whose keeper hasn't picked a pair yet. */
export function firstRunWaiting() {
  return !S.tutorial.done && S.tutorial.step === FIRST_RUN_BASE && !S.pendingFusion;
}

/** True while the first-run tutorial's free egg is still on offer. In the fusion-first opening the egg comes after the
 *  fusion, so a keeper who fused and then skipped still has it waiting in the Shop (once, like every gift). */
export function tutorialFreeEgg() {
  const t = S.tutorial;
  return !!t && !t.freeEggUsed && (!t.done || (t.freeFusionUsed === true && t.step >= FIRST_RUN_BASE));
}

/** True while the first-run tutorial's free, quick fusion is still on offer. */
export function tutorialFreeFusion() {
  return !!S.tutorial && !S.tutorial.done && !S.tutorial.freeFusionUsed;
}
