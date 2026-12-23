// ============================================================================
// creature.js — the creature data model.
// A creature is plain JSON (safe for localStorage + share strings). All
// derived values (name, signature) are computed deterministically from its
// data, so two copies of the same creature always agree.
// ============================================================================

import { CONFIG, ELEMENTS, TYPES, activeTypeKeys, CLASS_KEYS, CLASSES, BODY_NAMES, HYBRID_FAMILY_NAMES, RETIRED_BODY_NAMES } from './config.js';
import { hybridPairOf } from './art.js';
import { mulberry32, pick, weightedPick, freshSeed } from './rng.js';
import { rollTraits } from './traits.js';

let idCounter = 0;
/** Unique-enough runtime id (persisted; counter re-synced on load). */
export function nextCreatureId() {
  return `c${Date.now().toString(36)}_${(idCounter++).toString(36)}`;
}
export function syncIdCounter(n) { idCounter = Math.max(idCounter, n); }

// --- Species naming ---------------------------------------------------------
// v5: a base species is element × type × class (125 of them). The body name comes
// from the 5×5 BODY_NAMES table (element × type) and the class is the title,
// e.g. "Cindermira Brute". Every individual of a species shares the name —
// individuality lives in stats, colour/pattern variant, traits and lineage.
// v10 (brief 046): a creature fused from two different bodies is a hybrid species,
// element × hybrid family × class (250 more, e.g. "Cloudhorn Guardian"): 375 in all.

/** Deterministic species name. */
export function speciesName(c) {
  const body = BODY_NAMES[c.element]?.[c.type] || 'Oddling';
  return `${body} ${CLASSES[c.cls]?.label || ''}`.trim();
}

// --- Names that follow the art (brief 029) ------------------------------------
// The art resolver (art.js) draws a fused cross-body creature from its hybrid pair, read from
// the lineage ledger. Names use the same pair, so a Griffkit is always drawn as a winged cat.

/** Sorted 'a_b' pair for two different known bodies, else null (same keys as art.js hybridPairOf). */
export function pairOfTypes(a, b) {
  return a && b && a !== b && TYPES[a] && TYPES[b] ? [a, b].sort().join('_') : null;
}

/** The hybrid family name for a pair ('avian_wyrm' → 'Griffkit'), or null. */
export function hybridFamily(pair) {
  return (pair && HYBRID_FAMILY_NAMES[pair]) || null;
}

/** The name a creature is given: "<family> <class>" for a family pair, else the species name. */
export function creatureName(c, pair = null) {
  const family = hybridFamily(pair);
  return family ? `${family} ${CLASSES[c.cls]?.label || ''}`.trim() : speciesName(c);
}

/** Swap Wyrm-era Pouncer names in a stored string for the current ones (display only). */
export function freshName(s) {
  return String(s ?? '').replace(/\b[A-Z][a-z]+\b/g, w => RETIRED_BODY_NAMES[w] || w);
}

/** The name to SHOW for a creature or a lineage snapshot. Computed at render time from config and
 *  the art's hybrid pair, so creatures saved before a rename show the current name. The stored
 *  name is never changed (no save change; ADR 0010). */
export function displayName(c) {
  if (!c) return '';
  if (BODY_NAMES[c.element]?.[c.type] && CLASSES[c.cls]) return creatureName(c, hybridPairOf(c));
  return freshName(c.name || speciesName(c)); // unknown shape (hand-edited save): the stored name
}

/** Body label to show: "🪶 Avian × 🐈 Pouncer" for a cross-body hybrid (what its art shows), else "🐈 Pouncer". */
export function bodyLabel(c) {
  const lbl = k => TYPES[k] ? `${TYPES[k].icon} ${TYPES[k].label}` : '';
  const pair = hybridPairOf(c);
  return pair ? pair.split('_').map(lbl).join(' × ') : lbl(c?.type);
}

/** What marks the middle part of a hybrid species' Dex key ('ember|hybrid:avian_beast|guardian'). */
export const HYBRID_KEY_PREFIX = 'hybrid:';

/**
 * Species signature: the Dex key (ADR 0013). A base species is "element|type|cls"; a creature fused from
 * two different bodies is a hybrid species, "element|hybrid:<pair>|cls", where the pair is the two body
 * keys sorted (the string the art uses). `pair` defaults to the creature's own, read from the lineage
 * ledger; pass null for the base key whatever the creature is, or a pair for a species that is no creature.
 */
export function speciesSignature(c, pair = hybridPairOf(c)) {
  return `${c.element}|${pair ? HYBRID_KEY_PREFIX + pair : c.type}|${c.cls}`;
}

// --- Construction -----------------------------------------------------------

/**
 * Create a brand-new base creature (starter, shop egg or rotating-shop copy).
 * Tier 1, single element, stats rolled from seed. `type` and `cls` pick the body and class (the rotating shop sells
 * one base species, brief 087); left out, they are rolled from the seed as before.
 */
export function makeBaseCreature({ element = null, rarity = null, seed = null, rarityWeights = null, type = null, cls = null } = {}) {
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
    type: type ?? pick(rng, activeTypeKeys()),  // brief 025: disabled bodies are never made new
    cls: cls ?? pick(rng, CLASS_KEYS),
    tier: 1,
    rarity: rar,
    stats,
    parents: null,           // [nameA, nameB] for hybrids; null for base
    habitatId: null,         // which habitat it lives in (null = reserve/pen)
    bornAt: Date.now(),
    fusedCount: 0,           // times used as a fusion parent (flavor stat)
    ...growthFields(),       // v11 (brief 058): level 1, a baby
  };
  c.traits = rollTraits(c);  // passive traits, deterministic from seed+rarity
  c.name = speciesName(c);
  return c;
}

// --- Growth: level, XP and the stats a level adds (brief 058) -----------------
// A creature's level (1..CONFIG.growth.maxLevel) sets its growth stage (art.js stageOf) and multiplies its stats
// where they are READ: revenue (power), happiness (charm) and the Ring. The stored stats never change with level,
// and fusion reads the stored stats (fusion.js), so growth never compounds through generations.

/** What every new creature (a hatched egg, a starter, a fused child) starts with: level 1, no XP (v11), not a
 *  favourite (v16). */
export function growthFields() {
  return { level: 1, xp: 0, xpTotal: 0, copies: 0, skills: [], favourite: false };
}

/** The creature's level, or null for something with no level (a pre-v11 lineage snapshot, an import). */
export function levelOf(c) {
  const lv = c?.level;
  return Number.isInteger(lv) ? Math.max(1, Math.min(CONFIG.growth.maxLevel, lv)) : null;
}

/** XP from `level` to the next one, or null at the top level. */
export function xpToNext(level) {
  if (level >= CONFIG.growth.maxLevel) return null;
  return Math.round(CONFIG.growth.xpBase * Math.pow(CONFIG.growth.xpGrowth, level - 1));
}

/** The stat multiplier a creature's level gives (1 at level 1, or with no level). */
export function growthMult(c) {
  return 1 + CONFIG.growth.statPerLevel * ((levelOf(c) ?? 1) - 1);
}

/** The stats as read for revenue, happiness and the Ring: stored stats × the growth multiplier, rounded. */
export function grownStats(c) {
  const m = growthMult(c);
  const s = c.stats || {};
  return { power: Math.round(s.power * m), charm: Math.round(s.charm * m), vitality: Math.round(s.vitality * m) };
}

/** A copy of the creature with its grown stats, for the Ring (battle.js reads `stats`). Never stored. */
export function grown(c) {
  return { ...c, stats: grownStats(c) };
}

// --- Derived economy values (see economy.js for the tick that uses these) ----

/** Coins/sec this creature generates BEFORE happiness and placement multipliers (economy v14): its rarity's
 *  per-minute rate × (1 + earnPerLevel per level above 1) × class. Power no longer counts. */
export function baseRevenuePerSec(c) {
  const E = CONFIG.economy;
  const classMult = CONFIG.classes[c.cls]?.revenueMult ?? 1; // Brutes earn big
  const lv = Number.isInteger(c.level) && c.level > 1 ? c.level : 1;
  return (E.earnPerMinByRarity[c.rarity] ?? 0) / 60 * (1 + E.earnPerLevel * (lv - 1)) * classMult;
}

/** Coins/sec upkeep. High vitality discounts maintenance (up to 50%). Reads the stored vitality: a level never
 *  lowers upkeep (brief 058, no double effect). Rates are per minute in CONFIG (economy v14). */
export function maintenancePerSec(c) {
  const base = (CONFIG.economy.upkeepPerMinByRarity[c.rarity] ?? 0) / 60;
  const discount = 1 - CONFIG.economy.vitalityMaintDiscount * Math.min(c.stats.vitality || 0, 100) / 100;
  const classMult = CONFIG.classes[c.cls]?.maintMult ?? 1; // ...and eat big
  return base * discount * classMult;
}

export function rarityColor(c) {
  return CONFIG.rarity.colors[c.rarity];
}
