// ============================================================================
// save.js — versioned localStorage persistence.
// The save is the whole state object from state.js, stamped with
// CONFIG.save.schemaVersion. On load, MIGRATIONS run the save forward one
// version at a time, so old saves keep working as the schema evolves.
// ============================================================================

import { CONFIG } from './config.js';
import { S, setState, freshState } from './state.js';
import { syncIdCounter, speciesName, speciesSignature } from './creature.js';
import { remapCreatureShape, remapElement } from './legacy.js';
import { biomeName } from './economy.js';

import { rollTraits } from './traits.js';
import { saveKey } from './devflags.js'; // brief 027: the dev kit's separate save slot (real save otherwise)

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
      const sig = speciesSignature(e);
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
  try {
    if (value === null) localStorage.removeItem(key); else localStorage.setItem(key, value);
    return true;
  } catch { return false; }
}

export function saveGame() {
  if (!HAS_STORAGE) return false;
  try {
    S.lastSeen = Date.now();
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
  try {
    return adoptSave(JSON.parse(raw), raw);
  } catch (e) {
    return startFreshKeepingBackup(raw, `unreadable save (${e && e.message})`);
  }
}

const isPlainObject = v => v !== null && typeof v === 'object' && !Array.isArray(v);

/**
 * A save we can't use must never blank the screen. Keep a copy under a
 * backup key (so nothing is destroyed) and start a fresh game instead.
 */
function startFreshKeepingBackup(raw, why) {
  console.warn(`MFT: ${why}; starting fresh (old save kept under ${saveKey()}.backup)`);
  try { localStorage.setItem(saveKey() + '.backup', raw); } catch { /* ignore */ }
  setState(freshState());
  return 0;
}

function adoptSave(save, raw) {
  if (!isPlainObject(save)) return startFreshKeepingBackup(raw, 'save is not an object');
  // Saves from before versioning carried no version stamp: treat them as v1
  // so every migration runs, instead of adopting them unmigrated.
  if (!Number.isInteger(save.version)) save.version = 1;
  if (save.version > CONFIG.save.schemaVersion) {
    return startFreshKeepingBackup(raw, 'save from a newer version');
  }
  // Run migrations forward one version at a time.
  while (save.version < CONFIG.save.schemaVersion) {
    const step = MIGRATIONS[save.version];
    if (!step) return startFreshKeepingBackup(raw, `no migration from v${save.version}`);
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
  if (!Array.isArray(merged.habitatOrder)) merged.habitatOrder = [];
  merged.habitatOrder = merged.habitatOrder.filter(id => merged.habitats[id]);
  setState(merged);
  syncIdCounter(merged.counters.creatureId ?? 1);
  return Math.max(0, (Date.now() - (merged.lastSeen || Date.now())) / 1000);
}

export function wipeSave() {
  if (HAS_STORAGE) {
    try { localStorage.removeItem(saveKey()); } catch { /* ignore */ }
  }
  setState(freshState());
}
