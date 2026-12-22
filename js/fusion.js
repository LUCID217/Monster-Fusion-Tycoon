// ============================================================================
// fusion.js — deterministic fusion/breeding logic.
//
// HARD RULE: fusion resolves instantly and locally. Given the two parents and
// the childSeed, the resulting creature is fully computed synchronously by
// this module — no network, no async. Art loads separately afterwards
// (see art.js); the game is playable even if art never resolves.
//
// Parents are CONSUMED by fusion — that's the core roster tradeoff.
// v5 (5/5/5): a base species is element × type × class — 125 in all. Each axis
// resolves independently (see computeChild); dice, variants, traits and
// lineage depth keep individuals varied inside that finite, knowable set.
// A child of two different bodies is a hybrid species (250 more; brief 046).
//
// FROZEN FOR THE v9 → v10 SAVE STEP (ADR 0013): that step replays old fusions with
// computeChild() to find hybrids that were sold. If the element, body, class or
// rarity dice (or the numbers they read) ever change, that step must stop replaying
// or keep a copy of today's dice.
// ============================================================================

import {
  CONFIG, ELEMENT_CYCLE, CLASS_RECIPES, feedsTarget, overcomesTarget, BODY_ENABLED, activeTypeKeys,
} from './config.js';
import { S, session, tutorialFreeFusion } from './state.js';
import { grant, spendCost } from './wallet.js';
import { mulberry32, hashStr, pick } from './rng.js';
import { nextCreatureId, creatureName, pairOfTypes, speciesSignature, growthFields, levelOf } from './creature.js';
import { rollTraits, fusionMods } from './traits.js';
import { recordFusion } from './lineage.js';
import { hybridPairOf } from './art.js';
import { fusionXpRefund } from './growth.js';
import { isFavourite, FAVOURITE_WHY } from './favourite.js';

const F = CONFIG.fusion;
const R = CONFIG.rarity;

/** Cost of fusing these two parents: scales with combined tier.
 *  Fertile-trait parents discount it (see traits.js fusionMods). */
export function fusionCost(a, b) {
  if (tutorialFreeFusion()) return { coins: 0, essence: 0 }; // Cinder's tutorial fusion
  const t = a.tier + b.tier;
  const { costMult } = fusionMods(a, b);
  return {
    coins: Math.round((F.baseCostCoins + F.costCoinsPerTier * (t - 2)) * costMult),
    essence: Math.round((F.baseCostEssence + F.costEssencePerTier * (t - 2)) * costMult),
  };
}

/** Fusion resolve time in seconds (halved if the Fusion Ritualist is hired). */
export function fusionTimeSec(a, b) {
  if (tutorialFreeFusion()) return CONFIG.tutorial.freeFusionSec;
  const t = Math.min(F.maxTimeSec, F.baseTimeSec + F.timePerTierSec * (a.tier + b.tier - 2));
  return S.upgrades.fusionRitualist ? t / CONFIG.shop.fusionRitualistSpeed : t;
}

/** Why this creature can't be a fusion parent at all (a favourite, or at the deepest tier), or null when it can. */
export function fuseBlock(c) {
  if (isFavourite(c)) return FAVOURITE_WHY;
  return c.tier >= F.maxTier ? `Tier ${F.maxTier} creatures are beyond fusion.` : null;
}

export function canFuse(a, b) {
  if (!a || !b || a.id === b.id) return { ok: false, why: 'Pick two different creatures.' };
  const why = fuseBlock(a) || fuseBlock(b);
  if (why) return { ok: false, why };
  if (S.pendingFusion) return { ok: false, why: 'The Fusion Chamber is already glowing — one fusion at a time.' };
  return { ok: true };
}

// --- Axis rules (pure helpers, shared by computeChild and the den preview) ---

/** How two elements relate on the cycle: 'same' | 'feeds' | 'volatile' | 'other'. */
export function elementBond(ea, eb) {
  if (ea === eb) return 'same';
  if (feedsTarget(ea) === eb || feedsTarget(eb) === ea) return 'feeds';
  if (overcomesTarget(ea) === eb || overcomesTarget(eb) === ea) return 'volatile';
  return 'other'; // unreachable on the 5-cycle; kept as a safe fallback
}

const classCount = (a, b, cls) => (a.cls === cls) + (b.cls === cls);

/** The parent whose type the child favours: higher rarity, then higher tier. */
function rarerParent(a, b) {
  const ra = CONFIG.rarity.order.indexOf(a.rarity), rb = CONFIG.rarity.order.indexOf(b.rarity);
  if (ra !== rb) return ra > rb ? a : b;
  if (a.tier !== b.tier) return a.tier > b.tier ? a : b;
  return null; // dead even → coin flip
}

/**
 * Brief 025: a disabled body (BODY_ENABLED) is never a fusion result. Its share goes to the other
 * parent's body; two parents of disabled bodies give an even spread over the enabled bodies.
 * Lives inside fusionOdds, so the den preview and the roll still read one source.
 */
function withoutDisabledBodies(typeOdds) {
  const live = Object.keys(typeOdds).filter(t => BODY_ENABLED[t] !== false);
  if (live.length === Object.keys(typeOdds).length) return typeOdds;
  const out = {};
  if (live.length) {
    const total = live.reduce((n, t) => n + typeOdds[t], 0);
    for (const t of live) out[t] = typeOdds[t] / total;
  } else {
    const keys = activeTypeKeys();
    for (const t of keys) out[t] = 1 / keys.length;
  }
  return out;
}

/**
 * Everything knowable about a pairing BEFORE the seed is rolled. computeChild
 * reads its numbers from here, so the den preview can never drift from the
 * real odds. Returns:
 *   { bond, elementOdds: {el: p}, primaryElement?, mutationChance,
 *     typeOdds: {type: p}, cls, upgradeBonus, statMult }
 * elementOdds are BEFORE mutation; mutation then replaces the element with a
 * uniformly chosen element neither parent has.
 */
export function fusionOdds(a, b) {
  const bond = elementBond(a.element, b.element);
  const elementOdds = {};
  let mutationChance = F.baseMutationChance
    + classCount(a, b, 'trickster') * CONFIG.classes.trickster.fusionMutationBonus;
  if (bond === 'same') elementOdds[a.element] = 1;
  else if (bond === 'feeds') elementOdds[feedsTarget(a.element) === b.element ? b.element : a.element] = 1;
  else if (bond === 'volatile') {
    const overcomer = overcomesTarget(a.element) === b.element ? a : b;
    const overcome = overcomer === a ? b : a;
    elementOdds[overcomer.element] = F.volatileOvercomerWeight;
    elementOdds[overcome.element] = 1 - F.volatileOvercomerWeight;
    mutationChance += F.volatileMutationChance;
  } else {
    elementOdds[a.element] = F.otherPairWeights[0];
    elementOdds[b.element] = (elementOdds[b.element] || 0) + F.otherPairWeights[1];
  }
  mutationChance = Math.min(1, mutationChance);

  let typeOdds = {};
  if (a.type === b.type) typeOdds[a.type] = 1;
  else {
    const rarer = rarerParent(a, b);
    const w = rarer ? F.typeRarerParentWeight : F.typeTieWeight;
    const first = rarer || a, second = first === a ? b : a;
    typeOdds[first.type] = w;
    typeOdds[second.type] = 1 - w;
  }
  typeOdds = withoutDisabledBodies(typeOdds);

  const cls = CLASS_RECIPES[a.cls]?.[b.cls] || a.cls;
  const upgradeBonus = fusionMods(a, b).upgradeBonus
    + classCount(a, b, 'seer') * CONFIG.classes.seer.fusionUpgradeBonus
    + (bond === 'volatile' ? F.volatileUpgradeBonus : 0);
  const statMult = bond === 'feeds' ? 1 + F.feedStatBonus
    : bond === 'volatile' ? 1 + F.volatileStatBonus : 1;
  // Rarity: one die, carved into regions in a fixed order (+2, +1, same, -1).
  // computeChild rolls exactly these regions, so preview and roll can't drift.
  const up2 = Math.min(1, R.doubleUpgradeChance + upgradeBonus / 2);
  const upAny = Math.min(1, R.doubleUpgradeChance + R.upgradeChance + upgradeBonus);
  const down = Math.max(0, 1 - Math.max(1 - R.downgradeChance, upAny));
  const rarityStepOdds = { 2: up2, 1: Math.max(0, upAny - up2), 0: Math.max(0, 1 - upAny - down), [-1]: down };
  const startIdx = Math.max(R.order.indexOf(a.rarity), R.order.indexOf(b.rarity));
  const rarityOdds = {};
  for (const [step, p] of Object.entries(rarityStepOdds)) {
    const r = rarityAfterStep(startIdx, +step);
    rarityOdds[r] = (rarityOdds[r] || 0) + p;
  }
  return { bond, elementOdds, mutationChance, typeOdds, cls, upgradeBonus, statMult, rarityStepOdds, rarityOdds };
}

/** The child's element chances with mutation counted in: { element: p }, adding up to 1. `odds` is fusionOdds(a, b). */
export function childElementOdds(a, b, odds = fusionOdds(a, b)) {
  const outside = ELEMENT_CYCLE.filter(e => e !== a.element && e !== b.element);
  const m = outside.length ? odds.mutationChance : 0;
  const out = {};
  for (const [e, p] of Object.entries(odds.elementOdds)) out[e] = p * (1 - m);
  if (m > 0) for (const e of outside) out[e] = m / outside.length;
  return out;
}

/** Rarity after moving `step` tiers from index `startIdx`, clamped to the ladder. */
function rarityAfterStep(startIdx, step) {
  return R.order[Math.max(0, Math.min(R.order.length - 1, startIdx + step))];
}

/** Roll a {step: p} table whose keys must be tried in a fixed order. */
function rollSteps(rng, stepOdds) {
  const r = rng();
  let acc = 0;
  for (const k of ['2', '1', '0', '-1']) { acc += stepOdds[k]; if (r < acc) return +k; }
  return 0;
}

/** Pick a key from {key: p} with one rng draw (keys in insertion order). */
function rollOdds(rng, odds) {
  const r = rng();
  let acc = 0;
  const keys = Object.keys(odds);
  for (const k of keys) { acc += odds[k]; if (r < acc) return k; }
  return keys[keys.length - 1];
}

/**
 * The deterministic core: compute the child from parents + seed, one axis at
 * a time (element → type → class → rarity → stats). Pure function of its
 * inputs — every die is drawn from mulberry32(childSeed), in a fixed order.
 */
export function computeChild(a, b, childSeed) {
  const rng = mulberry32(childSeed);
  const tier = Math.min(F.maxTier, Math.max(a.tier, b.tier) + 1);
  const odds = fusionOdds(a, b);

  // --- Element ---
  let element = rollOdds(rng, odds.elementOdds);
  let mutated = false;
  if (rng() < odds.mutationChance) {
    const outside = ELEMENT_CYCLE.filter(e => e !== a.element && e !== b.element);
    if (outside.length) { element = pick(rng, outside); mutated = true; }
  }

  // --- Type ---
  const type = rollOdds(rng, odds.typeOdds);

  // --- Class: the learnable recipe table (no dice) ---
  const cls = odds.cls;

  // --- Rarity: floor at higher parent, chance to spike (or slip) ---
  // Rolled against fusionOdds().rarityStepOdds (same single die as before).
  const startIdx = Math.max(R.order.indexOf(a.rarity), R.order.indexOf(b.rarity));
  const rarity = rarityAfterStep(startIdx, rollSteps(rng, odds.rarityStepOdds));

  // --- Stats: parent average ± variance, tier growth, bond bonus ---
  const inherit = (sa, sb) => {
    const avg = (sa + sb) / 2;
    const varied = avg * (1 + (rng() * 2 - 1) * F.statVariance);
    return Math.min(F.statCap, Math.max(1, Math.round(varied * (1 + F.statTierBonus * tier) * odds.statMult)));
  };
  const stats = {
    power: inherit(a.stats.power, b.stats.power),
    charm: inherit(a.stats.charm, b.stats.charm),
    vitality: inherit(a.stats.vitality, b.stats.vitality),
  };

  const child = {
    id: nextCreatureId(),
    seed: childSeed,
    element, type, cls, tier, rarity, stats,
    parents: [a.name, b.name],
    habitatId: null,
    bornAt: Date.now(),
    fusedCount: 0,
    mutated,          // flavor flag for the reveal UI
    bond: odds.bond,  // 'same' | 'feeds' | 'volatile' — reveal flavour
  };
  const accent = accentElementFor(a, b, element, rarity);
  if (accent) child.accentElement = accent;
  child.traits = rollTraits(child);
  child.name = creatureName(child, pairOfTypes(a.type, b.type)); // brief 029: hybrid family names follow the art
  return child;
}

/**
 * Two-tone accent (brief 005): the result's element leads, the other parent's element is the
 * accent. Only for CONFIG.fusion.twoToneRarities and only when the parents' elements differ.
 * Pure (no dice), so it is sealed with the rest of the fusion. If the element mutated away from
 * both parents, the den's first parent (A) supplies the accent.
 */
export function accentElementFor(a, b, element, rarity) {
  if (!F.twoToneRarities.includes(rarity) || a.element === b.element) return null;
  const accent = element === a.element ? b.element : element === b.element ? a.element : a.element;
  return accent !== element ? accent : null;
}

/** Deterministic child seed from the parents + how many fusions have happened. */
export function childSeedFor(a, b) {
  return hashStr(`${a.seed}|${b.seed}|${S.counters.fusions}`) >>> 0;
}

/**
 * Kick off a fusion: validates, pays, consumes parents, sets the pending
 * timer. Returns { ok, why? }. Child is computed at resolve time (but its
 * seed is fixed NOW, so the outcome is already sealed — no save-scumming).
 */
export function startFusion(aId, bId, spendFn = cost => spendCost(cost, 'fusion')) {
  const a = S.creatures[aId], b = S.creatures[bId];
  const check = canFuse(a, b);
  if (!check.ok) return check;
  const cost = fusionCost(a, b);
  const timeSec = fusionTimeSec(a, b);
  if (!spendFn(cost)) return { ok: false, why: 'Not enough resources.' };
  if (tutorialFreeFusion()) S.tutorial.freeFusionUsed = true;
  const seed = childSeedFor(a, b);
  S.counters.fusions++;
  S.pendingFusion = {
    parentSnapshotA: a, parentSnapshotB: b, // full snapshots: parents leave the roster now
    startedAt: Date.now(),                  // persisted: progress bar survives reloads
    resolveAt: Date.now() + timeSec * 1000,
    childSeed: seed,
  };
  delete S.creatures[aId];
  delete S.creatures[bId];
  return { ok: true };
}

/**
 * If the pending fusion's timer has elapsed, resolve it: compute the child,
 * add to roster + discovery log. Returns the child, or null if not ready.
 */
export function tryResolveFusion() {
  const p = S.pendingFusion;
  if (!p || Date.now() < p.resolveAt) return null;
  const child = computeChild(p.parentSnapshotA, p.parentSnapshotB, p.childSeed);
  // Brief 058 (E3): the child starts at level 1, a baby. Set here, never in computeChild(), which stays frozen
  // for the v9 -> v10 replay (ADR 0013). A share of the parents' lifetime XP goes to the XP pool.
  Object.assign(child, growthFields());
  S.xpPool += fusionXpRefund(p.parentSnapshotA, p.parentSnapshotB);
  S.creatures[child.id] = child;
  // Ancestry ledger: the only moment both consumed parents still exist in
  // full — snapshot them before the pendingFusion record is discarded.
  recordFusion(child, p.parentSnapshotA, p.parentSnapshotB);
  S.pendingFusion = null;
  registerDiscovery(child);
  return child;
}

/**
 * Record a species in the Dex (eggs, starters and fusions). A creature fused from two different bodies
 * fills its hybrid species' slot, never a base slot (brief 046): its pair comes from the lineage ledger,
 * so a fusion must be recorded there first (tryResolveFusion does). A hybrid entry also holds its `pair`;
 * its `type` is the body the best specimen took after. `bounty: false` logs a new species without the discovery
 * essence (a rotating-shop copy, brief 087: the bounty is for hatching and breeding).
 */
export function registerDiscovery(c, { bounty = true } = {}) {
  const pair = hybridPairOf(c);
  const sig = speciesSignature(c, pair);
  const entry = S.discovered[sig];
  if (entry) {
    entry.count++;
    // The dex shows the best specimen seen: rarer (or deeper) wins.
    const ord = R.order;
    if (ord.indexOf(c.rarity) > ord.indexOf(entry.rarity)
      || (c.rarity === entry.rarity && c.tier > entry.tier)) {
      entry.rarity = c.rarity; entry.tier = c.tier; entry.seed = c.seed; entry.type = c.type;
    }
    const lv = levelOf(c) ?? 1; // v11: the best level any creature of the species reached (Dex stage cards)
    if (!(entry.bestLevel >= lv)) entry.bestLevel = lv;
    return false; // already known
  }
  S.discovered[sig] = {
    name: c.name, element: c.element, type: c.type, cls: c.cls,
    rarity: c.rarity, seed: c.seed, tier: c.tier,
    firstAt: Date.now(), count: 1, bestLevel: levelOf(c) ?? 1,
  };
  if (pair) S.discovered[sig].pair = pair;
  // New species pay an essence bounty — exploration feeds the breeding loop.
  if (bounty) grant('essence', CONFIG.economy.discoveryEssenceBonus, 'new species');
  S.counters.discoveries++;
  if (S.target === sig) { S.target = null; session.goalFound = sig; } // the Bestiary goal is reached (ui_goal.js celebrates)
  return true; // new discovery!
}
