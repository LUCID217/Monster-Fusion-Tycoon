// ============================================================================
// creature.js — the creature data model.
// A creature is plain JSON (safe for localStorage + share strings). All
// derived values (name, signature) are computed deterministically from its
// data, so two copies of the same creature always agree.
// ============================================================================

import { CONFIG, ELEMENTS, activeTypeKeys, CLASS_KEYS, CLASSES, BODY_NAMES } from './config.js';
import { mulberry32, pick, weightedPick, freshSeed } from './rng.js';
import { rollTraits } from './traits.js';

let idCounter = 0;
/** Unique-enough runtime id (persisted; counter re-synced on load). */
export function nextCreatureId() {
  return `c${Date.now().toString(36)}_${(idCounter++).toString(36)}`;
}
export function syncIdCounter(n) { idCounter = Math.max(idCounter, n); }

// --- Species naming ---------------------------------------------------------
// v5: a species is element × type × class (125 of them). The body name comes
// from the 5×5 BODY_NAMES table (element × type) and the class is the title,
// e.g. "Cinderhound Brute". Every individual of a species shares the name —
// individuality lives in stats, colour/pattern variant, traits and lineage.

/** Deterministic species name. */
export function speciesName(c) {
  const body = BODY_NAMES[c.element]?.[c.type] || 'Oddling';
  return `${body} ${CLASSES[c.cls]?.label || ''}`.trim();
}

/** Species signature — the collection/dex key: "element|type|cls". */
export function speciesSignature(c) {
  return `${c.element}|${c.type}|${c.cls}`;
}

/** Colour/pattern variant (0..2) — part of the cheap variation layer.
 *  Derived from seed, never stored, so it can't drift. */
export function variantOf(c) {
  const r = mulberry32((c.seed >>> 0) ^ 0x7a71)();
  const [standard, dusk] = CONFIG.creatures.variantThresholds;
  return r < standard ? 0 : r < dusk ? 1 : 2; // standard, dusk, bright
}
export const VARIANT_LABELS = ['', 'Dusk variant', 'Bright variant'];

// --- Construction -----------------------------------------------------------

/**
 * Create a brand-new base creature (starter or shop egg).
 * Tier 1, single element, stats rolled from seed.
 */
export function makeBaseCreature({ element = null, rarity = null, seed = null, rarityWeights = null } = {}) {
  const s = seed ?? freshSeed();
  const rng = mulberry32(s);
  const el = element ?? pick(rng, Object.keys(ELEMENTS));
  const rar = rarity ?? weightedPick(rng, rarityWeights || CONFIG.rarity.eggWeights);
  const rarityIdx = CONFIG.rarity.order.indexOf(rar);
  // Base stats min..min+range, nudged up per rarity step (CONFIG.creatures).
  const CR = CONFIG.creatures;
  const stat = () => Math.round(CR.baseStatMin + rng() * CR.baseStatRange + rarityIdx * CR.baseStatPerRarity);
  const stats = { power: stat(), charm: stat(), vitality: stat() };
  const c = {
    id: nextCreatureId(),
    seed: s,
    element: el,
    type: pick(rng, activeTypeKeys()),  // brief 025: disabled bodies are never made new
    cls: pick(rng, CLASS_KEYS),
    tier: 1,
    rarity: rar,
    stats,
    parents: null,           // [nameA, nameB] for hybrids; null for base
    habitatId: null,         // which habitat it lives in (null = reserve/pen)
    bornAt: Date.now(),
    fusedCount: 0,           // times used as a fusion parent (flavor stat)
  };
  c.traits = rollTraits(c);  // passive traits, deterministic from seed+rarity
  c.name = speciesName(c);
  return c;
}

// --- Derived economy values (see economy.js for the tick that uses these) ----

/** Coins/sec this creature generates BEFORE happiness/habitat multipliers. */
export function baseRevenuePerSec(c) {
  const classMult = CONFIG.classes[c.cls]?.revenueMult ?? 1; // Brutes earn big
  return CONFIG.economy.rarityRevenuePerSec[c.rarity] * (c.stats.power / 100) * classMult;
}

/** Coins/sec upkeep. High vitality discounts maintenance (up to 50%). */
export function maintenancePerSec(c) {
  const base = CONFIG.economy.rarityMaintenancePerSec[c.rarity];
  const discount = 1 - CONFIG.economy.vitalityMaintDiscount * Math.min(c.stats.vitality, 100) / 100;
  const classMult = CONFIG.classes[c.cls]?.maintMult ?? 1; // ...and eat big
  return base * discount * classMult;
}

export function rarityColor(c) {
  return CONFIG.rarity.colors[c.rarity];
}
