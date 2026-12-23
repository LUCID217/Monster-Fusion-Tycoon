// ============================================================================
// feeding.js — feeding duplicates (brief 067, design docs/design/ring-and-growth.md 2a, Eugene's E2 A).
// A creature of the same species (speciesSignature(), base or hybrid) that is not rarer than the target is fed in
// and used up. After CONFIG.rarityUp.copiesPerStep[rarity] of them the target moves one rarity step up: each stored
// stat + CONFIG.creatures.baseStatPerRarity, traits re-rolled from its own seed at the new rarity, `copies` back
// to 0, the Dex best specimen updated (never a discovery bounty). Feeding stops at CONFIG.rarityUp.maxRarity
// (mythic stays a fusion-only prize), is refused at or below CONFIG.shop.mercyMinCreatures owned (exactly like
// selling: it can't reopen the free-egg loop) and pays no coins. A share of the fed creature's lifetime XP goes to
// the XP pool. Neither creature may be fighting; a pending fusion's parents have already left the roster.
// ============================================================================

import { CONFIG } from './config.js';
import { S, ownedCreatureCount } from './state.js';
import { speciesSignature } from './creature.js';
import { hybridPairOf } from './art.js';
import { rollTraits } from './traits.js';
import { inSparringRing } from './economy.js';
import { isFavourite, FAVOURITE_WHY } from './favourite.js';

const rarityIdx = r => CONFIG.rarity.order.indexOf(r);

/** Duplicates fed so far toward the next step, and how many the step takes (null at the top). */
export function feedProgress(c) {
  const need = CONFIG.rarityUp.copiesPerStep[c.rarity];
  const copies = Number.isInteger(c.copies) && c.copies > 0 ? c.copies : 0;
  return { copies, need: need === undefined || !canStillClimb(c) ? null : need };
}

/** True while the creature is below CONFIG.rarityUp.maxRarity (a known rarity under the cap). */
export function canStillClimb(c) {
  const i = rarityIdx(c.rarity);
  return i >= 0 && i < rarityIdx(CONFIG.rarityUp.maxRarity);
}

/** The rarity one step up from `c`'s. */
export function nextRarity(c) {
  return CONFIG.rarity.order[rarityIdx(c.rarity) + 1];
}

/** Why `target` can't be fed anything right now (null = it can, given a duplicate). */
export function cantFeed(target) {
  if (!target || !S.creatures[target.id]) return 'That creature is gone.';
  if (!canStillClimb(target)) return rarityIdx(target.rarity) >= rarityIdx(CONFIG.rarityUp.maxRarity)
    ? `Feeding stops at ${CONFIG.rarityUp.maxRarity}: only fusion goes higher.` : 'This creature can\'t be fed.';
  if (inSparringRing(target)) return 'It\'s fighting in the Ring right now.';
  if (ownedCreatureCount() <= CONFIG.shop.mercyMinCreatures) {
    return `You need at least ${CONFIG.shop.mercyMinCreatures + 1} creatures to feed one.`;
  }
  return null;
}

/** Why `food` can't be fed into `target` (null = it can). */
export function cantFeedWith(target, food) {
  const why = cantFeed(target);
  if (why) return why;
  if (!food || !S.creatures[food.id]) return 'That duplicate is gone.';
  if (food.id === target.id) return 'A creature can\'t eat itself.';
  if (isFavourite(S.creatures[food.id])) return FAVOURITE_WHY;
  if (!sameSpecies(food, target)) return 'Only the same species can be fed.';
  if (rarityIdx(food.rarity) < 0 || rarityIdx(food.rarity) > rarityIdx(target.rarity)) return 'A rarer duplicate can\'t be fed into this one.';
  if (inSparringRing(food)) return 'That duplicate is fighting in the Ring.';
  return null;
}

/** How many duplicates of `target` are left out of its feeding list only because they are favourites. */
export function safeDuplicates(target) {
  return Object.values(S.creatures).filter(c => c.id !== target.id && isFavourite(c) && sameSpecies(c, target)).length;
}
const sameSpecies = (a, b) => speciesSignature(a, hybridPairOf(a)) === speciesSignature(b, hybridPairOf(b));

/** The owned creatures `target` could be fed right now (same species, not rarer, not fighting), least rare first. */
export function feedCandidates(target) {
  if (cantFeed(target)) return [];
  return Object.values(S.creatures)
    .filter(c => !cantFeedWith(target, c))
    .sort((a, b) => rarityIdx(a.rarity) - rarityIdx(b.rarity) || (a.level ?? 1) - (b.level ?? 1));
}

/**
 * Feed `food` into `target`: `food` leaves the roster (its lineage record stays: the ledger is append-only), a
 * share of its lifetime XP goes to the XP pool, `target.copies` + 1, and the rarity steps up when the copies reach
 * the step's count. Returns { ok, stepped, rarity, copies, need, toPool } or { ok:false, why }.
 */
export function feedDuplicate(targetId, foodId) {
  const target = S.creatures[targetId], food = S.creatures[foodId];
  const why = cantFeedWith(target, food);
  if (why) return { ok: false, why };
  const toPool = Math.floor((Number.isFinite(food.xpTotal) && food.xpTotal > 0 ? food.xpTotal : 0) * CONFIG.growth.feedXpRefund);
  delete S.creatures[food.id];
  S.xpPool = (Number.isFinite(S.xpPool) ? S.xpPool : 0) + toPool;
  S.counters.feeds = (Number.isFinite(S.counters.feeds) ? S.counters.feeds : 0) + 1;
  const need = CONFIG.rarityUp.copiesPerStep[target.rarity];
  const copies = feedProgress(target).copies + 1;
  if (copies < need) {
    target.copies = copies;
    return { ok: true, stepped: false, rarity: target.rarity, copies, need, toPool };
  }
  stepUp(target);
  return { ok: true, stepped: true, rarity: target.rarity, copies: 0, need: feedProgress(target).need, toPool };
}

/** One rarity step: rarity + 1, stored stats + the egg step, traits re-rolled from the same seed, copies to 0. */
function stepUp(c) {
  c.rarity = nextRarity(c);
  for (const k of Object.keys(c.stats)) {
    c.stats[k] = Math.min(CONFIG.fusion.statCap, c.stats[k] + CONFIG.creatures.baseStatPerRarity);
  }
  c.traits = rollTraits(c); // same seed, new rarity: deterministic, and legendary still gets its burden
  c.copies = 0;
  // The Dex shows the best specimen seen. A step can make this one the best; it is never a new discovery,
  // so no bounty and no discovery count (fusion.js registerDiscovery pays those, and isn't called here).
  const e = S.discovered[speciesSignature(c, hybridPairOf(c))];
  if (e && (rarityIdx(c.rarity) > rarityIdx(e.rarity) || (c.rarity === e.rarity && c.tier > e.tier))) {
    e.rarity = c.rarity; e.tier = c.tier; e.seed = c.seed; e.type = c.type;
  }
}
