// ============================================================================
// save.js — versioned localStorage persistence.
// The save is the whole state object from state.js, stamped with
// CONFIG.save.schemaVersion. On load, MIGRATIONS run the save forward one
// version at a time, so old saves keep working as the schema evolves.
// ============================================================================

import { CONFIG } from './config.js';
import { S, setState, freshState, newDeviceId } from './state.js';
import { noteClock, awaySecondsSince } from './limits.js';
import { syncIdCounter, speciesName, speciesSignature, pairOfTypes } from './creature.js';
import { remapCreatureShape, remapElement } from './legacy.js';
import { biomeName } from './economy.js';

import { rollTraits } from './traits.js';
import { saveKey } from './devflags.js'; // brief 027: the dev kit's separate save slot (real save otherwise)
import { applyDexRebuild, isDexKey } from './dex.js';

// The discovery milestone steps up to save v9 (brief 046: CONFIG's steps were scaled for the 375-species Dex).
const DISCOVERY_STEPS_V9 = [3, 8, 20, 50, 120];
// Steps that re-file data a keeper can see: the save as stored is copied to a timestamped backup before they run.
// Brief 076: the 11 -> 12 step converts tap charges (paid for with essence), so it backs up first too.
// Economy brief A: the 13 -> 14 step pays the collect pool into the purse and turns a bought Auto-Collector into
// Keepers, so it backs up first too. The 15 -> 16 step pays held tap charges back as essence, so it does too.
const BACKUP_BEFORE_STEPS = [9, 10, 11, 13, 14, 15];

// The v11 -> v12 allowances (brief 076), frozen here like TIER_LEVEL_V11: each starts with one refill's worth,
// counted in its own period from the load time. Never read from CONFIG.limits, so a later change can't change
// what this old step does.
const LIMITS_V12 = {
  buyEssence: { left: 10, periodSeconds: 14400 },
  collectEssence: { left: 2, periodSeconds: 14400 },
  paidWins: { left: 1, periodSeconds: 14400 },
  buyRelic: { left: 1, periodSeconds: 43200 },
};
// The v12 -> v13 rotating shop (brief 087), frozen here like LIMITS_V12: the 4-hour rotation and 2 slots, never read
// from CONFIG, so a later change can't change what this old step does.
const SHOP_V13 = { rotationSeconds: 14400, slots: 2 };
// The v13 -> v14 economy step (economy brief A), frozen here like SHOP_V13: the 4-hour window, and each class's two
// moves as CONFIG.battle.classMoves had them on 17 Dec 2026 (every existing creature keeps all four of its moves).
const ECONOMY_V14 = { windowSeconds: 14400, autoCollectorKeeper: 1 };
const CLASS_MOVES_V14 = {
  brute: ['heavySlam', 'armourBreak'], guardian: ['bulwark', 'taunt'], tender: ['mend', 'cleanse'],
  seer: ['weaken', 'foresight'], trickster: ['energyDrain', 'switcheroo'],
};
// The v11 charge keys; every charge held becomes one ×5 charge (brief 076, report 093 F5).
const CHARGES_V11 = ['tapX3', 'tapX5', 'tapX10'];

// What a tap charge cost in essence when the charges were retired (v16), frozen here like the steps above.
const CHARGE_ESSENCE_V16 = 10;

// The v10 -> v11 starting level by fusion tier (brief 058, Eugene's E1): the level that keeps the picture each
// creature showed under v10 (tiers 1-3 baby, 4-6 kid, 7+ teen). Frozen here, never read from STAGE_TIERS or
// CONFIG.growth, so a later change to either can't change what this old step does.
const TIER_LEVEL_V11 = [{ maxTier: 3, level: 1 }, { maxTier: 6, level: 6 }, { maxTier: Infinity, level: 11 }];
export function levelForTierV11(tier) {
  const t = Number.isInteger(tier) && tier >= 1 ? tier : 1;
  return TIER_LEVEL_V11.find(b => t <= b.maxTier).level;
}

// Each entry migrates FROM that version TO version+1. Add one per schema bump.
const MIGRATIONS = {
  // v1 -> v2: creatures gained passive traits. Traits roll deterministically
  // from each creature's seed, so migrated saves match fresh rolls exactly.
  1: (save) => {
    for (const c of Object.values(save.creatures || {})) {
      if (!c.traits) c.traits = rollTraits(c);
    }
    save.version = 2;
    return save;
  },
  // v2 -> v3: new lifetime counters for the discover/upgrade daily objectives.
  2: (save) => {
    save.counters.discoveries = Object.keys(save.discovered || {}).length;
    save.counters.habitatUpgrades = 0; // history unknown; count from here
    save.version = 3;
    return save;
  },
  // v3 -> v4: ancestry ledger. Pre-v4 fusions were never recorded, so old
  // saves start with an empty ledger — their existing creatures simply read
  // as roots (Gen 1). Non-destructive.
  3: (save) => {
    save.lineage = save.lineage || {};
    save.version = 4;
    return save;
  },
  // v4 -> v5: the 5/5/5 restructure. 8 elements × 12 archetypes collapse to
  // 5 elements × 5 types × 5 classes (maps in config.js, logic in legacy.js).
  // Every creature carries over — same id, seed, stats, rarity, tier, traits —
  // with `elements`/`archetype` replaced by `element`/`type`/`cls` and its
  // name recomputed. The lineage ledger is remapped IN PLACE: every record
  // and snapshot is kept (old names preserved as `legacyName`), so family
  // trees survive intact. The discovery log is re-keyed by the new species
  // signature; old entries that collapse onto one species merge their counts.
  4: (save) => {
    const rename = c => {
      remapCreatureShape(c);
      if (c.name && !c.legacyName) c.legacyName = c.name;
      c.name = speciesName(c);
      return c;
    };
    for (const c of Object.values(save.creatures || {})) rename(c);
    if (save.pendingFusion) {
      rename(save.pendingFusion.parentSnapshotA);
      rename(save.pendingFusion.parentSnapshotB);
    }
    for (const rec of Object.values(save.lineage || {})) {
      if (rec?.a) rename(rec.a);
      if (rec?.b) rename(rec.b);
    }
    const merged = {};
    for (const e of Object.values(save.discovered || {})) {
      remapCreatureShape(e);
      const sig = speciesSignature(e, null); // always a base key: hybrid keys come only from the v9 -> v10 step
      const prev = merged[sig];
      if (!prev) {
        merged[sig] = { ...e, name: speciesName(e) };
      } else {
        prev.count = (prev.count || 0) + (e.count || 0);
        if ((e.firstAt ?? Infinity) < (prev.firstAt ?? Infinity)) prev.firstAt = e.firstAt;
        const ord = CONFIG.rarity.order;
        if (ord.indexOf(e.rarity) > ord.indexOf(prev.rarity)) prev.rarity = e.rarity;
        if ((e.tier || 0) > (prev.tier || 0)) prev.tier = e.tier;
      }
    }
    save.discovered = merged;
    for (const h of Object.values(save.habitats || {})) {
      if (h.biome !== 'meadow') {
        h.biome = remapElement(h.biome) || 'meadow';
        h.name = biomeName(h.biome);
      }
    }
    save.version = 5;
    return save;
  },
  // v5 -> v6: Cinder's first-run tutorial. Existing keepers already know the
  // ropes: mark it done (it can be replayed from ⚙️) and pay no new-player
  // rewards, so nothing about an existing save changes.
  5: (save) => {
    save.tutorial = {
      done: true, step: 0, base: null,
      giftGiven: true, freeEggUsed: true, freeFusionUsed: true,
    };
    save.version = 6;
    return save;
  },
  // v6 -> v7: two-tone legendaries/mythics (brief 005). Creatures may carry an optional
  // `accentElement`, set only at fusion. Existing creatures get no accent (decided with Eugene),
  // so this only clears any stray value and stamps the version; lineage is untouched.
  6: (save) => {
    for (const c of Object.values(save.creatures || {})) delete c.accentElement;
    save.version = 7;
    return save;
  },
  // v7 -> v8: the Sparring Ring (brief 006). Adds an empty `battle` record;
  // creatures, lineage and everything else are untouched.
  7: (save) => {
    save.battle = {
      wins: 0, losses: 0, streak: 0, bestStreak: 0,
      dailyDate: null, dailyWins: 0, active: null,
    };
    save.version = 8;
    return save;
  },
  // v8 -> v9: Cinder's Ring tour. Every keeper, new or old, meets it on their
  // next Ring visit (it's new to everyone). Nothing else changes.
  8: (save) => {
    save.battle = save.battle || {};
    save.battle.tour = { done: false, step: 0, base: null };
    save.version = 9;
    return save;
  },
  // v9 -> v10: hybrid species get their own Dex slots (brief 046, ADR 0013). Up to v9 a creature fused from two
  // different bodies was filed under the body it took after. The v9 discovery log is kept whole as `dexV9`, and
  // `discovered` becomes the rebuilt Dex (dex.js): hybrids under 'element|hybrid:<pair>|cls', the base slots only a
  // hybrid ever filled back to undiscovered, anything that can't be proved left as it was. Creatures, the lineage
  // ledger, counters, essence and relics are untouched: no bounty is paid for a rebuilt hybrid.
  // The discovery milestone steps were scaled for the bigger Dex at the same time; a step the keeper had claimed
  // counts as claimed at its new number (the old marks stay), so no step pays twice.
  // A step the keeper had reached under the old numbers but not claimed stays claimable (brief 048, Eugene's call
  // on report 067 E3): its new number is marked owed in `objectives.milestonesOwed`, which makes it claimable now.
  // Claiming it marks the new number claimed, so it pays once, and never again when the new number is reached.
  9: (save) => {
    applyDexRebuild(save);
    const claimed = save.objectives?.milestonesClaimed;
    if (isPlainObject(claimed)) {
      const oldFound = Object.keys(save.dexV9).length; // the species count the old steps were measured against
      const owed = isPlainObject(save.objectives.milestonesOwed) ? save.objectives.milestonesOwed : {};
      DISCOVERY_STEPS_V9.forEach((old, i) => {
        const now = CONFIG.objectives.discoveryMilestones[i];
        if (now === undefined) return;
        if (claimed[`discovery_${old}`]) claimed[`discovery_${now}`] = true;
        else if (oldFound >= old && !claimed[`discovery_${now}`]) owed[`discovery_${now}`] = true;
      });
      save.objectives.milestonesOwed = owed;
    }
    save.version = 10;
    return save;
  },
  // v10 -> v11: creature levels (brief 058, design ring-and-growth section 3). Every field builds A to C need goes
  // in now, so they need no further save change. Each creature starts at the level that keeps the picture it shows
  // today (TIER_LEVEL_V11) with no XP: nothing is paid for levels given (no XP, no refund, no teen milestone).
  // Pending-fusion parent snapshots and the lineage ledger are not touched (append-only, ADR 0004): something with
  // no level is drawn at its tier's stage (art.js stageOf). `dexV9` is not read or changed (ADR 0013).
  10: (save) => {
    const creatures = isPlainObject(save.creatures) ? save.creatures : {};
    for (const c of Object.values(creatures)) {
      if (!isPlainObject(c)) continue;
      Object.assign(c, { level: levelForTierV11(c.tier), xp: 0, xpTotal: 0, copies: 0, skills: [] });
    }
    for (const h of Object.values(isPlainObject(save.habitats) ? save.habitats : {})) {
      if (isPlainObject(h)) h.fixture = null;
    }
    save.xpPool = 0;
    save.items = { tapX3: 0, tapX5: 0, tapX10: 0 };
    if (isPlainObject(save.battle)) {
      save.battle.xpFights = 0;
      if (isPlainObject(save.battle.active)) save.battle.active.boost = null; // a fight on at migration keeps no boost
    }
    // The Dex: the best level from the best specimen's tier, raised by any owned creature of that species.
    const dex = isPlainObject(save.discovered) ? save.discovered : {};
    for (const e of Object.values(dex)) if (isPlainObject(e)) e.bestLevel = levelForTierV11(e.tier);
    const lineage = isPlainObject(save.lineage) ? save.lineage : {};
    for (const c of Object.values(creatures)) {
      if (!isPlainObject(c)) continue;
      const rec = isPlainObject(lineage[c.id]) ? lineage[c.id] : null; // the save's own ledger, not the live one
      const e = dex[speciesSignature(c, pairOfTypes(rec?.a?.type, rec?.b?.type))];
      if (isPlainObject(e) && !(e.bestLevel >= c.level)) e.bestLevel = c.level;
    }
    if (isPlainObject(save.counters)) Object.assign(save.counters, { levelUps: 0, feeds: 0, skillsLearned: 0, xpEarned: 0, teensRaised: 0 });
    save.clock = { maxSeen: Date.now() };
    save.version = 11;
    return save;
  },
  // v11 -> v12: the economy floor (brief 076, report 093 F2, F3, F5). Adds the 4-hour allowances (`limits`, one
  // refill's worth each, LIMITS_V12), converts tap charges to the one ×5 charge (every ×3, ×5 and ×10 held becomes one
  // ×5: `items` is then { tapX5: n }), and drops battle.dailyWins (paid wins are the paidWins allowance now). A fight
  // on at migration keeps its boost as the ×5 charge (boot walks away from it anyway). Also, unused for now, so the
  // format changes once (report 093 Part 1 b): `rev` 0 (+1 on every save), a random `deviceId` and `grantsApplied`
  // []. `clock.maxSeen` is kept (the moved-clock guard reads it from now on). Creatures, the lineage ledger, the Dex
  // and every balance are untouched: no currency is paid or taken.
  11: (save) => {
    const items = isPlainObject(save.items) ? save.items : {};
    const held = CHARGES_V11.reduce((n, k) => n + (Number.isInteger(items[k]) && items[k] > 0 ? items[k] : 0), 0);
    save.items = { tapX5: held };
    if (isPlainObject(save.battle)) {
      delete save.battle.dailyWins;
      const active = save.battle.active;
      if (isPlainObject(active) && isPlainObject(active.boost)) active.boost = { charge: 'tapX5' };
    }
    const now = Date.now();
    save.limits = {};
    for (const [k, a] of Object.entries(LIMITS_V12)) save.limits[k] = { left: a.left, w: Math.floor(now / 1000 / a.periodSeconds) };
    if (!isPlainObject(save.clock) || !Number.isFinite(save.clock.maxSeen)) save.clock = { maxSeen: now };
    save.rev = 0;
    save.deviceId = newDeviceId();
    save.grantsApplied = [];
    save.version = 12;
    return save;
  },
  // v12 -> v13: the rotating shop (brief 087, ADR 0016). Adds `shop`: the rotation of the load time and no copies
  // bought from either slot. Nothing else changes: no currency is paid or taken, and nothing is re-filed (so no
  // backup first: the step only adds a field, and a backup would take a place in the shared pool, brief 085).
  12: (save) => {
    save.shop = { r: Math.floor(Date.now() / 1000 / SHOP_V13.rotationSeconds), bought: new Array(SHOP_V13.slots).fill(0) };
    save.version = 13;
    return save;
  },
  // v13 -> v14: the economy (economy brief A, one-pager section 8; Eugene 17 Dec). Each habitat gains its chest:
  // { keeper, pool: 0, kW: the window of the load time, kBanked: 0, tendW: null }. The global `collectPool` is paid
  // into the purse (whole coins; never taken) and removed. A bought Auto-Collector becomes Keeper 1 on every island
  // and `upgrades.autoCollector` is removed. `trainers` {} is added. Each creature's `skills` gains its class's two
  // moves at rank 1 (kept if already there), so existing creatures keep all four moves. Balances otherwise untouched.
  13: (save) => {
    const w = Math.floor(Date.now() / 1000 / ECONOMY_V14.windowSeconds);
    const auto = isPlainObject(save.upgrades) && save.upgrades.autoCollector === true;
    if (isPlainObject(save.habitats)) {
      for (const h of Object.values(save.habitats)) {
        if (!isPlainObject(h)) continue;
        if (!Number.isInteger(h.keeper) || h.keeper < 0) h.keeper = auto ? ECONOMY_V14.autoCollectorKeeper : 0;
        if (!(typeof h.pool === 'number' && Number.isFinite(h.pool) && h.pool >= 0)) h.pool = 0;
        if (!Number.isInteger(h.kW)) h.kW = w;
        if (!(typeof h.kBanked === 'number' && Number.isFinite(h.kBanked) && h.kBanked >= 0)) h.kBanked = 0;
        if (!Number.isInteger(h.tendW)) h.tendW = null;
      }
    }
    const pool = typeof save.collectPool === 'number' && Number.isFinite(save.collectPool) ? Math.floor(save.collectPool) : 0;
    if (pool > 0 && isPlainObject(save.resources) && typeof save.resources.coins === 'number' && Number.isFinite(save.resources.coins)) {
      save.resources.coins += pool;
    }
    delete save.collectPool;
    if (isPlainObject(save.upgrades)) delete save.upgrades.autoCollector;
    if (!isPlainObject(save.trainers)) save.trainers = {};
    if (isPlainObject(save.creatures)) {
      for (const c of Object.values(save.creatures)) {
        if (!isPlainObject(c)) continue;
        const skills = Array.isArray(c.skills) ? c.skills : [];
        for (const id of CLASS_MOVES_V14[c.cls] || []) {
          if (!skills.some(k => isPlainObject(k) && k.id === id)) skills.push({ id, rank: 1 });
        }
        c.skills = skills;
      }
    }
    save.version = 14;
    return save;
  },
  // v14 -> v15: the trainers (trainers brief, Eugene 20 Dec 2026, "yes to all"). `trainers` becomes { taught: 0,
  // hinted: false } (lessons taken: the first is free; Cinder's trainer hint not shown yet); the v14 `{}` held nothing.
  // The XP pool is carried as it is: it is now the trainers' pool (a missing or broken value becomes 0, never less).
  // Lessons live in creature.skills, so no creature changes: every monster keeps its four moves exactly as they were.
  // Backed up first (BACKUP_BEFORE_STEPS): the pool's meaning changes for the keeper.
  14: (save) => {
    const old = isPlainObject(save.trainers) ? save.trainers : {};
    save.trainers = {
      taught: Number.isInteger(old.taught) && old.taught >= 0 ? old.taught : 0,
      hinted: old.hinted === true,
    };
    if (!(typeof save.xpPool === 'number' && Number.isFinite(save.xpPool) && save.xpPool >= 0)) save.xpPool = 0;
    save.version = 15;
    return save;
  },
  // v15 -> v16: player protection (Eugene, 22 Dec 2026). Each creature gains `favourite` (false: nothing is locked for
  // the keeper), `target` (the Bestiary goal, a Dex key) starts empty and `battle.coached` starts false. Tap charges are
  // retired: every charge held, and the one an active fight had already used, is paid back at CHARGE_ESSENCE_V16
  // essence, `items` goes, and that fight is closed (boot walks away from it anyway: no win, no loss). Paid once: the
  // step's result has no charges and a later version, and until it is stored the save is still the v15 one it was.
  // Backed up first (BACKUP_BEFORE_STEPS). The lineage ledger and a pending fusion are untouched.
  15: (save) => {
    for (const c of Object.values(isPlainObject(save.creatures) ? save.creatures : {})) {
      if (isPlainObject(c)) c.favourite = false;
    }
    save.target = null;
    const held = isPlainObject(save.items) && Number.isSafeInteger(save.items.tapX5) && save.items.tapX5 > 0 ? save.items.tapX5 : 0;
    let charges = held;
    if (isPlainObject(save.battle)) {
      const active = save.battle.active;
      if (isPlainObject(active) && isPlainObject(active.boost) && active.boost.charge === 'tapX5') charges += 1;
      save.battle.active = null;
      save.battle.coached = false;
    }
    delete save.items;
    if (charges > 0) {
      const purse = isPlainObject(save.resources) ? save.resources : {};
      if (!Number.isFinite(purse.essence)) Object.assign(save, { resources: { ...purse, essence: 0 } });
      save.resources.essence += charges * CHARGE_ESSENCE_V16;
    }
    save.version = 16;
    return save;
  },
};

/** True if localStorage is actually usable (private mode / quota can kill it). */
function storageAvailable() {
  try {
    const k = '__mft_test__';
    localStorage.setItem(k, '1');
    localStorage.removeItem(k);
    return true;
  } catch {
    return false;
  }
}
const HAS_STORAGE = storageAvailable();

/** Exposed so the UI can warn when progress cannot persist (sandboxed
 *  viewers / private mode give the game an opaque origin with no storage). */
export function storageOk() { return HAS_STORAGE; }

/** Small guarded key/value access for the dev kit's flags and slots (brief 027). Storage stays in this
 *  module; these never throw and do nothing without storage. `value === null` removes the key. */
export function storeGet(key) {
  if (!HAS_STORAGE) return null;
  try { return localStorage.getItem(key); } catch { return null; }
}
export function storeSet(key, value) {
  if (!HAS_STORAGE) return false;
  if (isLockedKey(key)) return false; // brief 035: the save this page can't use stays untouched
  try {
    if (value === null) localStorage.removeItem(key); else localStorage.setItem(key, value);
    return true;
  } catch { return false; }
}

// --- Saving switched off (brief 035) ------------------------------------------
// When the save under the live key can't be used and isn't safely backed up (a save
// from a newer version, or a backup that couldn't be written), saving switches off
// for this page load: the game plays in memory and nothing writes to that key or its
// backups. Session-only, never saved; decided once by loadGame().
let saveLock = null; // null, or { key, reason: 'newer' | 'backup-failed' }

/** Why saving is switched off this session ('newer' or 'backup-failed'), or null when it is on. */
export function savingOffReason() { return saveLock ? saveLock.reason : null; }

function isLockedKey(key) {
  return !!saveLock && (key === saveLock.key || String(key).startsWith(saveLock.key + '.backup'));
}

/** Brief 082 (reviews 067, 070): a save's schema version as a whole number, or null. A version written as a string
 *  of digits ("9", from a hand-edited or pasted save) counts as that number, so it no longer re-runs every step. */
export function saveVersionOf(v) {
  if (Number.isInteger(v)) return v;
  if (typeof v === 'string' && /^\d{1,6}$/.test(v.trim())) return Number(v.trim());
  return null;
}

/** The whole-number schema version of the save stored under `key`, or null (none, unreadable or no version). */
function storedVersion(key) {
  try {
    return saveVersionOf(JSON.parse(localStorage.getItem(key))?.version);
  } catch { return null; }
}

/** Told when saving switches off after boot (report 067 F6), so the UI can say so. Set by main.js. */
let savingOffListener = null;
export function onSavingSwitchedOff(fn) { savingOffListener = fn; }

/**
 * Report 067 F6 (brief 056): an old page left open must never write over a save a newer version stored since this
 * page loaded. Before writing under `key` (or its backups), read the stored save's version: if it is newer than
 * this page knows, saving switches off for this page ('newer', as on boot) and nothing in storage changes; the
 * game in memory plays on. Returns true when it switched saving off. An unreadable stored save is not newer.
 */
function lockIfNewerStored(key) {
  const v = storedVersion(key);
  if (v === null || v <= CONFIG.save.schemaVersion) return false;
  console.warn(`MFT: a save from a newer version (v${v}, this game is v${CONFIG.save.schemaVersion}) was stored under ${key} after this page loaded; saving is off and it is left untouched`);
  saveLock = { key, reason: 'newer' };
  if (savingOffListener) savingOffListener();
  return true;
}

// Brief 072 (report 093 F4): two tabs of the game. When another tab writes the save, this tab's game in memory is
// older than the stored one, so it never saves again (not even on hide or unload) and main.js reloads it from the
// stored save. Session-only, never saved; no save-format change (a revision counter waits for the economy brief).
let otherTabWrote = false;

/** True once another tab has written this game's save since this page loaded. */
export function otherTabSaved() { return otherTabWrote; }

/** Call `onWritten` when another tab writes (or clears) this game's save. Set once by main.js at boot. */
export function watchOtherTabs(onWritten) {
  if (!HAS_STORAGE) return;
  window.addEventListener('storage', e => {
    if (e.storageArea !== localStorage || (e.key !== null && e.key !== saveKey())) return;
    otherTabWrote = true;
    onWritten();
  });
}

// A tab that reloads for another tab's save notes it for its next load (sessionStorage: this tab only, never in the
// save), so that load skips its boot save and two open tabs can never reload each other in a loop.
const RELOADED_FOR_OTHER_TAB = 'mft_reloaded_for_other_tab';
export function markReloadForOtherTab() {
  try { sessionStorage.setItem(RELOADED_FOR_OTHER_TAB, '1'); } catch { /* the reload still happens */ }
}
/** True once, on the first load after markReloadForOtherTab(). */
export function takeReloadedForOtherTab() {
  try {
    const was = sessionStorage.getItem(RELOADED_FOR_OTHER_TAB) === '1';
    sessionStorage.removeItem(RELOADED_FOR_OTHER_TAB);
    return was;
  } catch { return false; }
}

// Brief 082: set once an imported or restored save has been written under the live key; this page then reloads to
// load it, and must never save its own (older) game over it meanwhile, not even on hide or unload. Session-only.
let handedOver = false;

export function saveGame() {
  if (!HAS_STORAGE || saveLock || otherTabWrote || handedOver) return false;
  if (lockIfNewerStored(saveKey())) return false;
  try {
    S.lastSeen = Date.now();
    noteClock(S.lastSeen);
    S.rev = (Number.isInteger(S.rev) && S.rev >= 0 ? S.rev : 0) + 1; // v12: one more each save (report 093 Part 1 b)
    localStorage.setItem(saveKey(), JSON.stringify(S));
    return true;
  } catch (e) {
    console.warn('MFT: save failed', e);
    return false;
  }
}

/**
 * Load save if present, migrating as needed. Returns seconds elapsed since
 * last seen (for offline progress), or 0 for a fresh game.
 */
export function loadGame() {
  if (!HAS_STORAGE) return 0;
  let raw;
  try {
    raw = localStorage.getItem(saveKey());
  } catch {
    return 0;
  }
  if (!raw) return 0;
  migrationBackupKey = null;
  try {
    return adoptSave(JSON.parse(raw), raw);
  } catch (e) {
    // A migration that threw after its backup was written: that copy is the backup, not a second one.
    return startFreshKeepingBackup(raw, `unreadable save (${e && e.message})`, migrationBackupKey);
  }
}

const isPlainObject = v => v !== null && typeof v === 'object' && !Array.isArray(v);

/** Set by loadGame when an unreadable save was backed up this session (the key it went to), for the UI. */
let lastBackupKey = null;
export function savedBackupKey() { return lastBackupKey; }

/** The backup written before this load's migration (BACKUP_BEFORE_STEPS), or null. */
let migrationBackupKey = null;

/** The stamped backups of a save key, in write order (oldest first): [{ key, t }]. Only plain
 *  digit stamps count, so the old single `<key>.backup` key and odd suffixes are never touched. */
function listBackups(key) {
  const prefix = key + '.backup.';
  const out = [];
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (k && k.startsWith(prefix) && /^\d{1,15}$/.test(k.slice(prefix.length))) {
      out.push({ key: k, t: Number(k.slice(prefix.length)) });
    }
  }
  return out.sort((a, b) => a.t - b.t);
}

/** True when a kept backup's text is a save this game can load (the import check's dry run). */
function backupReadable(text) {
  if (typeof text !== 'string') return false;
  try { return checkSaveObject(JSON.parse(text)).ok; } catch { return false; }
}

/** Whether bringing a save of `version` up to date goes through a step that backs it up first. */
const stepsBackUp = version => BACKUP_BEFORE_STEPS.some(v => v >= version && v < CONFIG.save.schemaVersion);

/** `text` when loading it will need its backup kept (an old save about to be migrated), else null: a current one is
 *  the live save itself once restored, so its backup may be the one that makes room. */
function neededBackup(text) {
  try { const v = saveVersionOf(JSON.parse(text).version) ?? 1; return stepsBackUp(v) ? text : null; } catch { return null; }
}

/** The key of a kept backup whose text is exactly `raw`, or null. */
function backupHolding(key, raw) {
  try {
    const kept = listBackups(key).find(b => localStorage.getItem(b.key) === raw);
    return kept ? kept.key : null;
  } catch { return null; }
}

/** The backups (from listBackups, oldest first) a new backup prunes so the last CONFIG.save.maxBackups stay. In
 *  write order; with keepUnreadable, only backups that can be read are pruned (brief 085, report 105 E1), and never
 *  the one holding `keepText` (an old backup being restored: the next load reuses it, see adoptSave). */
function backupsToPrune(existing, keepUnreadable, keepText = null) {
  let over = Math.max(0, existing.length - (CONFIG.save.maxBackups - 1));
  if (!keepUnreadable) return existing.slice(0, over);
  const out = [];
  for (const b of existing) {
    if (over <= 0) break;
    if (keepText !== null && localStorage.getItem(b.key) === keepText) continue;
    if (backupReadable(localStorage.getItem(b.key))) { out.push(b); over--; }
  }
  return out;
}

/**
 * Copy raw save text to a NEW `<key>.backup.<stamp>` (never over an existing backup) and
 * read it back; return the backup key, or null on any failure. Old backups are pruned to
 * the last CONFIG.save.maxBackups - 1 written BEFORE the write, so a full store can make
 * room for the new copy (brief 036 E2); if it still doesn't fit, the caller switches saving off.
 * The stamp is the time written, or one past the newest existing stamp if that is later
 * (a phone clock that once ran ahead), so stamps rise in write order and pruning keeps the
 * backups written last, not the ones dated latest (brief 036 E3).
 * keepUnreadable (brief 085, report 105 E1: imports and restores only): a backup that can't be read is never
 * pruned; the oldest readable ones go instead (none left: the pool runs one over). Every other backup keeps brief 036's
 * rule (oldest first, so a full store can make room for an unreadable save).
 */
export function writeBackup(key, raw, { keepUnreadable = false, keepText = null } = {}) {
  if (lockIfNewerStored(key)) return null; // report 067 F6: a newer save was stored meanwhile
  try {
    const existing = listBackups(key);
    let t = Math.max(Date.now(), existing.length ? existing[existing.length - 1].t + 1 : 0);
    for (const old of backupsToPrune(existing, keepUnreadable, keepText)) localStorage.removeItem(old.key);
    for (let i = 0; localStorage.getItem(`${key}.backup.${t}`) !== null; i++) {
      if (i > 10000) return null; // never loop forever on a strange store
      t++;
    }
    const bk = `${key}.backup.${t}`;
    localStorage.setItem(bk, raw);
    if (localStorage.getItem(bk) !== raw) return null;
    return bk;
  } catch {
    return null;
  }
}

/** Saving off for this session: the save under `key` is left exactly as it is. */
function lockSaving(key, reason) {
  saveLock = { key, reason };
  setState(freshState());
  return 0;
}

/**
 * A save from a newer version must never blank the screen or be overwritten: play
 * a fresh game in memory with saving switched off (brief 035), so reloading the newer
 * build gets it back.
 */
function startFreshSavingOff(why) {
  console.warn(`MFT: ${why}; playing in memory, saving is off and ${saveKey()} is left untouched`);
  return lockSaving(saveKey(), 'newer');
}

/**
 * An unreadable or unmigratable save must never blank the screen. Keep it as a
 * timestamped backup first; only once that copy is confirmed may the fresh game
 * save over it. If the backup can't be written (storage full), saving switches off
 * instead, so the only copy is never lost (brief 035).
 */
function startFreshKeepingBackup(raw, why, already = null) {
  const key = saveKey();
  const bk = already || writeBackup(key, raw);
  if (!bk && saveLock && saveLock.reason === 'newer') { setState(freshState()); return 0; } // F6: a newer save arrived
  if (!bk) {
    console.warn(`MFT: ${why}; the backup could not be written, so saving is off and ${key} is left untouched`);
    return lockSaving(key, 'backup-failed');
  }
  console.warn(`MFT: ${why}; starting fresh (old save kept under ${bk})`);
  lastBackupKey = bk;
  setState(freshState());
  return 0;
}

/**
 * Brief 082 (reviews 067, 070): clean the two shapes that broke boot, before any migration step runs. A version
 * written as a string of digits becomes that number (it used to re-run every step from v1), and a creature entry that
 * is not a creature (null, a number, or an object with no stats or rarity: brief 085) is dropped: it holds nothing, and
 * it stopped the game at boot ("reading 'habitatId'", "reading 'vitality'"). Saves from before versioning carried no version stamp: they count as v1, so every step runs.
 */
function tidySave(save) {
  save.version = saveVersionOf(save.version) ?? 1;
  if (isPlainObject(save.creatures)) {
    for (const [id, c] of Object.entries(save.creatures)) {
      if (!isPlainObject(c)) { console.warn(`MFT: creature entry ${id} is not a creature (${c === null ? 'null' : typeof c}); dropped`); delete save.creatures[id]; }
      // Brief 085 (report 105 E3): every creature since v1 carries its stats and a rarity; upkeep reads both at boot.
      else if (!isPlainObject(c.stats) || typeof c.rarity !== 'string') { console.warn(`MFT: creature entry ${id} has no stats or rarity, so it is not a creature; dropped`); delete save.creatures[id]; }
    }
  }
}

/** Run a tidied save, at or below this game's version, through every migration step and the backfill. Returns the
 *  game state, or null when a step is missing; a step may throw on a save it can't read. No storage, no setState. */
function migrateAndFill(save) {
  while (save.version < CONFIG.save.schemaVersion) {
    const step = MIGRATIONS[save.version];
    if (!step) return null;
    save = step(save);
  }
  // Backfill: top-level fields, and one level down for nested objects
  // (resources, counters, objectives…) so a partial save can't leave holes.
  const fresh = freshState();
  const merged = Object.assign(freshState(), save);
  for (const [k, v] of Object.entries(fresh)) {
    if (isPlainObject(v) && !isPlainObject(merged[k])) merged[k] = v;
    else if (isPlainObject(v) && isPlainObject(merged[k]) && !['creatures', 'habitats', 'discovered', 'lineage'].includes(k)) {
      merged[k] = { ...v, ...merged[k] };
    }
  }
  // Brief 053: a save from before the currency hints never had them. Cinder's tour explains coins, so a keeper who
  // has finished it counts coins as explained; essence and relics get their hint once, like a new keeper's.
  if (!isPlainObject(save.moneyHints)) merged.moneyHints.coins = merged.tutorial?.done === true;
  if (!Array.isArray(merged.habitatOrder)) merged.habitatOrder = [];
  merged.habitatOrder = merged.habitatOrder.filter(id => merged.habitats[id]);
  cleanKeeperFields(merged);
  return merged;
}

/** v16 fields, on every load and import: a favourite is exactly true or false, the Bestiary goal is a species of the
 *  Dex the keeper hasn't found yet (anything else is no goal), and retired tap charges are dropped, never paid here. */
function cleanKeeperFields(state) {
  for (const c of Object.values(state.creatures)) c.favourite = c.favourite === true;
  if (!isDexKey(state.target) || Object.prototype.hasOwnProperty.call(state.discovered, state.target)) state.target = null;
  state.battle.coached = state.battle.coached === true;
  // The Ring's rival (ADR 0023): anything but a whole record is no rival, and the next visit meets a new one.
  const r = state.battle.rival;
  const whole = isPlainObject(r) && Number.isInteger(r.seed) && r.seed >= 0 && r.seed <= 0xffffffff && isPlainObject(r.xp);
  state.battle.rival = !whole ? null : { seed: r.seed, beaten: r.beaten === true,
    xp: Object.fromEntries(Object.entries(r.xp).filter(([id, n]) => state.creatures[id] && Number.isInteger(n) && n > 0)) };
  delete state.items;
}

function adoptSave(save, raw) {
  if (!isPlainObject(save)) return startFreshKeepingBackup(raw, 'save is not an object');
  tidySave(save);
  if (save.version > CONFIG.save.schemaVersion) {
    return startFreshSavingOff(`save from a newer version (v${save.version}, this game is v${CONFIG.save.schemaVersion})`);
  }
  // Brief 046: before a step that re-files what the keeper sees, keep the save exactly as stored in a timestamped
  // backup (brief 036 rules). If that copy can't be written the migration still runs (report 065 E4): the step
  // keeps the old form inside the save.
  const key = saveKey();
  const backsUp = stepsBackUp(save.version);
  if (backsUp) {
    // A restored old backup is kept already: copying it again would push a second backup out of a full pool.
    migrationBackupKey = backupHolding(key, raw) || writeBackup(key, raw);
    if (!migrationBackupKey) console.warn(`MFT: the backup before migrating ${key} could not be written; migrating anyway`);
  }
  // The moved-clock guard reads the latest time this save had seen as stored, not one a migration step stamps now.
  const seenAtLoad = isPlainObject(save.clock) && Number.isFinite(save.clock.maxSeen) ? save.clock.maxSeen : null;
  // Run migrations forward one version at a time, then backfill.
  const fromVersion = save.version;
  const merged = migrateAndFill(save);
  if (!merged) return startFreshKeepingBackup(raw, `no migration from v${fromVersion}`, migrationBackupKey); // one copy, not two
  setState(merged);
  syncIdCounter(merged.counters.creatureId ?? 1);
  if (backsUp) persistMigrated(key, migrationBackupKey);
  return offlineSeconds(merged.lastSeen, seenAtLoad);
}

/**
 * Seconds away since the save was last seen, for offline progress (brief 076, report 093 F3). A clock moved back past
 * clock.maxSeen pays nothing, and time is counted from the later of lastSeen and maxSeen, so a save written while the
 * clock was back can't pay the gap again once the clock is put right. A forward jump can't be told from real time
 * offline: it is paid up to CONFIG.economy.offlineCapSeconds, as before.
 */
function offlineSeconds(lastSeen, seenAtLoad) {
  const now = Date.now();
  return awaySecondsSince(Number.isFinite(lastSeen) ? lastSeen : now, seenAtLoad, now);
}

/**
 * Brief 046: write a save that has just come through a backed-up migration step, at once, so the next load
 * doesn't migrate (and back up) again. `lastSeen` is left as loaded, so this load still counts the offline time.
 * If the migrated save doesn't fit, the backup just written is given up to make room and the write is tried
 * again: until it succeeds the save as it was is still under the live key, and the migrated save keeps the old
 * form inside it (report 065 E4: migrate anyway). Returns whether the migrated save is stored.
 */
function persistMigrated(key, backupKey) {
  if (saveLock || lockIfNewerStored(key)) return false; // report 067 F6: a newer save was stored meanwhile
  const text = JSON.stringify(S);
  const write = () => {
    try { localStorage.setItem(key, text); return localStorage.getItem(key) === text; } catch { return false; }
  };
  if (write()) return true;
  if (backupKey) {
    try { localStorage.removeItem(backupKey); } catch { /* ignore */ }
    if (write()) {
      console.warn(`MFT: the migrated save only fits without its backup, so ${backupKey} was removed`);
      return true;
    }
  }
  console.warn(`MFT: the migrated save could not be written to ${key}; the stored save is unchanged`);
  return false;
}

/** While saving is off: the protected save's text exactly as stored, or null (brief 036 E2). */
export function lockedSaveText() {
  if (!saveLock) return null;
  try { return localStorage.getItem(saveLock.key); } catch { return null; }
}

/**
 * While saving is off because a save couldn't be read or backed up, the keeper may delete it, but only after the UI has
 * offered it (download / copy) and they have confirmed (brief 036 E2). `expected` is the text that was offered: if the
 * stored save is no longer exactly that (another tab wrote meanwhile), nothing is deleted (report 051 E2).
 * Removes it, switches saving back on and starts a fresh game in memory. Returns false (and changes nothing) if refused
 * or if it can't be removed.
 */
export function discardLockedSave(expected) {
  // A newer-version save is never deleted: the newer game can still use it (Eugene, after brief 036).
  if (!HAS_STORAGE || !saveLock || saveLock.reason !== 'backup-failed') return false;
  if (typeof expected !== 'string' || lockedSaveText() !== expected) return false;
  try { localStorage.removeItem(saveLock.key); } catch { return false; }
  if (localStorage.getItem(saveLock.key) !== null) return false;
  console.warn(`MFT: the keeper deleted the save under ${saveLock.key} after it was offered as a download and copy; saving is on again`);
  saveLock = null;
  setState(freshState());
  return true;
}

/** Start over. Returns false, changing nothing (not even the game in memory), only when a save from a newer version
 *  was stored since this page loaded: saving switches off instead (report 067 F6). */
export function wipeSave() {
  if (otherTabWrote) return false; // brief 072: another tab owns the save now; this page reloads
  if (HAS_STORAGE && !saveLock && lockIfNewerStored(saveKey())) return false;
  if (HAS_STORAGE && !saveLock) { // brief 035: a save this page can't use is never removed
    try { localStorage.removeItem(saveKey()); } catch { /* ignore */ }
  }
  setState(freshState());
  return true;
}

// --- Save transfer (brief 082, ADR 0014) ----------------------------------------
// Export, import and restore from backup. Unlike a share string (ADR 0007, view-only), an import or a restore
// REPLACES the save: the keeper is always asked first, the save it replaces is always backed up first (the brief 035
// backup path), and the new save is then loaded by the normal boot loader (a reload), migrations included.

/**
 * Dry-run a save object through the same tidy and migration path the boot loader uses, on a deep copy, touching no
 * storage and no game state. Returns { ok: true, version, state } (`version` as found, `state` the game it loads as),
 * or { ok: false, why: 'not-save' | 'newer' | 'corrupt', version? }.
 */
export function checkSaveObject(obj) {
  if (!isPlainObject(obj) || !isPlainObject(obj.creatures) || !isPlainObject(obj.resources)) return { ok: false, why: 'not-save' };
  if (obj.version !== undefined && saveVersionOf(obj.version) === null) return { ok: false, why: 'not-save' };
  let copy;
  try { copy = JSON.parse(JSON.stringify(obj)); } catch { return { ok: false, why: 'corrupt' }; }
  try {
    tidySave(copy);
    const version = copy.version;
    if (version > CONFIG.save.schemaVersion) return { ok: false, why: 'newer', version };
    const state = migrateAndFill(copy);
    return state ? { ok: true, version, state } : { ok: false, why: 'corrupt', version };
  } catch { return { ok: false, why: 'corrupt' }; }
}

/** Why an import or restore can't replace the save on this page right now, or null when it can. */
export function transferBlocked() {
  if (!HAS_STORAGE) return 'no-storage';
  if (saveLock) return 'saving-off';
  if (otherTabWrote) return 'other-tab';
  if (handedOver) return 'handed-over';
  if (lockIfNewerStored(saveKey())) return 'saving-off';
  return null;
}

/** The kept backups of this game's save, newest first: [{ key, t, text }] (`t` the time it was written). */
export function saveBackups() {
  if (!HAS_STORAGE) return [];
  try {
    return listBackups(saveKey()).reverse().map(b => ({ ...b, text: localStorage.getItem(b.key) }))
      .filter(b => typeof b.text === 'string');
  } catch { return []; }
}

/** Brief 085 (report 105 E1): the kept backup an import or restore would remove to make room for its own backup of
 *  the current save ({ key, t, text, creatures }), or null when the pool has room. Never an unreadable backup, nor an
 *  old one being restored (`restoring`, its text). */
export function transferWouldRemove(restoring = null) {
  if (!HAS_STORAGE) return null;
  try {
    const gone = backupsToPrune(listBackups(saveKey()), true, neededBackup(restoring))[0];
    if (!gone) return null;
    const text = localStorage.getItem(gone.key);
    const check = checkSaveObject(JSON.parse(text));
    return { ...gone, text, creatures: check.ok ? Object.keys(check.state.creatures).length : null };
  } catch { return null; }
}

/** Brief 085 (report 105 E2): why Export can't hand out the game in memory as the keeper's save, or null when it can.
 *  'newer' or 'backup-failed' (saving is off: the game in memory is a fresh one, not their save) or 'other-tab'. */
export function exportBlocked() {
  if (saveLock) return saveLock.reason;
  if (otherTabWrote) return 'other-tab';
  if (HAS_STORAGE && lockIfNewerStored(saveKey())) return 'newer';
  return null;
}

/** Brief 085: the save as stored under the live key, exactly (for the hand-over page at the old address), or null. */
export function storedSaveText() {
  if (!HAS_STORAGE) return null;
  try { return localStorage.getItem(saveKey()); } catch { return null; }
}

/**
 * Replace the live save with `text` (a whole save as JSON, already checked by checkSaveObject and confirmed by the
 * keeper). First the game in memory is saved and that stored save copied to a new timestamped backup (brief 035
 * path); only once that copy is confirmed is `text` written under the live key, and from then on this page never
 * saves again (the caller reloads, and the boot loader adopts the new save). Returns { ok, backupKey } or
 * { ok: false, why }; on any refusal the stored save is as it was.
 */
export function replaceSave(text) {
  const blocked = transferBlocked();
  if (blocked) return { ok: false, why: blocked };
  const key = saveKey();
  if (!saveGame()) return { ok: false, why: otherTabWrote ? 'other-tab' : saveLock ? 'saving-off' : 'write-failed' };
  let current;
  try { current = localStorage.getItem(key); } catch { return { ok: false, why: 'write-failed' }; }
  const backupKey = current === null ? null : writeBackup(key, current, { keepUnreadable: true, keepText: neededBackup(text) }); // report 105 E1
  if (current !== null && !backupKey) return { ok: false, why: saveLock ? 'saving-off' : 'backup-failed' };
  try {
    localStorage.setItem(key, text);
    if (localStorage.getItem(key) !== text) throw new Error('read back differs');
  } catch {
    try { if (current !== null) localStorage.setItem(key, current); } catch { /* the backup holds it */ }
    return { ok: false, why: 'write-failed' };
  }
  handedOver = true;
  return { ok: true, backupKey };
}

// ADR 0027: the save this browser brought (or was offered) from the game's old address, so the same one never asks twice.
const CARRIED = 'mft_carried';
/** { sum, taken } of the last save offered from an old address (sum 'none': the old address had none), or null. */
export function carriedSave() {
  if (!HAS_STORAGE) return null;
  try { const c = JSON.parse(localStorage.getItem(CARRIED)); return c && typeof c === 'object' ? c : null; } catch { return null; }
}
export function noteCarried(sum, taken) {
  try { localStorage.setItem(CARRIED, JSON.stringify({ sum, taken })); } catch { /* it asks again next time */ }
}
/** Device settings that sit beside the save, brought along where this address has none of its own. */
export function adoptSettings(from) {
  for (const k of ['mft_mode', 'mft_muted', 'mft_music']) {
    try { if (from && typeof from[k] === 'string' && localStorage.getItem(k) === null) localStorage.setItem(k, from[k].slice(0, 16)); } catch { /* the default */ }
  }
}

// After an import or restore this page reloads; the next load says what happened (sessionStorage: this tab only).
const TRANSFER_DONE = 'mft_transfer_done';
export function noteTransferDone(kind) {
  try { sessionStorage.setItem(TRANSFER_DONE, kind); } catch { /* the reload still happens */ }
}
/** 'import', 'restore' or 'cloud' once, on the first load after noteTransferDone(); else null. */
export function takeTransferDone() {
  try {
    const kind = sessionStorage.getItem(TRANSFER_DONE);
    sessionStorage.removeItem(TRANSFER_DONE);
    return kind === 'import' || kind === 'restore' || kind === 'cloud' || kind === 'moved' ? kind : null;
  } catch { return null; }
}

