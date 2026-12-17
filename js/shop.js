// ============================================================================
// shop.js — exchange shop logic: eggs, resource conversion, staff upgrades.
// All prices live in CONFIG.shop. UI is in ui_shop.js.
// ============================================================================

import { CONFIG } from './config.js';
import { S, tutorialFreeEgg, ownedCreatureCount } from './state.js';
import { grant, spend, spendCost, validAmount } from './wallet.js';
import { allowanceLeft, useAllowance } from './limits.js';
import { makeBaseCreature } from './creature.js';
import { registerDiscovery } from './fusion.js';
import { mulberry32, weightedPick, freshSeed } from './rng.js';

const SH = CONFIG.shop;

/** Current egg price — creeps up with every egg ever bought (soft cap).
 *  MERCY RULE: with fewer than 2 creatures the menagerie can't fuse or grow,
 *  so eggs are free — a hard-softlock (no creatures, no coins) is impossible. */
export function eggPrice(element = null) {
  if (ownedCreatureCount() < SH.mercyMinCreatures) return 0;
  if (tutorialFreeEgg()) return 0; // Cinder's treat: the first tutorial egg
  const base = Math.round(SH.eggCostCoins * Math.pow(SH.eggCostGrowth, S.counters.eggsBought));
  return element ? Math.round(base * (1 + SH.elementEggSurcharge)) : base;
}

export { ownedCreatureCount }; // lives in state.js (brief 072); tests read it from here

/**
 * Seer egg luck: each Seer ON EXHIBIT (placed in any habitat) shifts base-egg
 * odds toward uncommon, capped. Eggs still never hatch rare+ — the shop must
 * never hand a new player an upkeep bomb, and radiant eggs are untouched.
 */
export function eggWeights() {
  const cfg = CONFIG.classes.seer;
  const seers = Object.values(S.creatures).filter(c => c.cls === 'seer' && c.habitatId !== null).length;
  const bump = Math.min(cfg.eggUncommonWeightCap, seers * cfg.eggUncommonWeightPer);
  const w = { ...CONFIG.rarity.eggWeights };
  w.uncommon += bump;
  w.common = Math.max(0, w.common - bump);
  return { weights: w, seers, bump };
}

/** Buy a base egg → hatches instantly into a random tier-1 creature (reserve). */
export function buyEgg(element = null) {
  const wasFree = tutorialFreeEgg();
  if (!spendCost({ coins: eggPrice(element) }, 'egg')) return { ok: false, why: 'Not enough coins.' };
  if (wasFree) S.tutorial.freeEggUsed = true;
  S.counters.eggsBought++;
  const c = makeBaseCreature({ element, rarityWeights: eggWeights().weights });
  S.creatures[c.id] = c;
  const isNew = registerDiscovery(c);
  return { ok: true, creature: c, isNew };
}

/** Radiant eggs unlock once the player has fused enough to grasp upkeep. */
export function radiantEggUnlocked() {
  return S.counters.fusions >= SH.radiantEggUnlockFusions;
}

/**
 * The radiant egg's odds, as the Shop shows them and as buyRadiantEgg() rolls them (brief 076: one source):
 * { weights, odds: [{ rarity, pct }] } for every rarity it can hatch, rarest last.
 */
export function radiantEggOdds() {
  const weights = SH.radiantEggWeights;
  const total = Object.values(weights).reduce((a, b) => a + b, 0);
  const odds = CONFIG.rarity.order.filter(r => weights[r] > 0).map(r => ({ rarity: r, pct: Math.round(100 * weights[r] / total) }));
  return { weights, odds };
}

/** Radiant egg: pay relics, guaranteed rare+ hatch (weights in CONFIG.shop, read through radiantEggOdds()). */
export function buyRadiantEgg() {
  if (!radiantEggUnlocked()) {
    return { ok: false, why: `Locked — perform ${SH.radiantEggUnlockFusions} fusions first.` };
  }
  if (!spend('relics', SH.radiantEggRelics, 'radiant egg')) return { ok: false, why: 'Not enough relics.' };
  const rng = mulberry32(freshSeed());
  const rarity = weightedPick(rng, radiantEggOdds().weights);
  const c = makeBaseCreature({ rarity });
  S.creatures[c.id] = c;
  const isNew = registerDiscovery(c);
  return { ok: true, creature: c, isNew };
}

// --- Resource exchange (brief 076: every round trip loses value; buying is limited per window) ----------------
// Each takes a whole number above zero (`n`, default 1); anything else is refused and changes nothing.

/** Sell `n` essence for CONFIG.shop.coinsPerEssence coins each. No limit. */
export function sellEssence(n = 1) {
  if (!validAmount(n)) return { ok: false, why: 'Not a valid amount.' };
  if (!spend('essence', n, 'sold essence')) return { ok: false, why: 'Not enough essence.' };
  grant('coins', SH.coinsPerEssence * n, 'sold essence');
  return { ok: true };
}

/** Buy `n` essence for CONFIG.shop.essenceCostCoins coins each, from the 4-hour buyEssence allowance. */
export function buyEssence(n = 1) {
  if (!validAmount(n)) return { ok: false, why: 'Not a valid amount.' };
  if (allowanceLeft('buyEssence') < n) return { ok: false, why: 'No essence buys left until the next refill.' };
  if (!spend('coins', SH.essenceCostCoins * n, 'bought essence')) return { ok: false, why: 'Not enough coins.' };
  useAllowance('buyEssence', n);
  grant('essence', n, 'bought essence');
  return { ok: true };
}

/** Break 1 relic into CONFIG.shop.essencePerRelic essence. No limit. */
export function breakRelic() {
  if (!spend('relics', 1, 'broke a relic')) return { ok: false, why: 'No relics to break.' };
  grant('essence', SH.essencePerRelic, 'broke a relic');
  return { ok: true };
}

/** Forge 1 relic from CONFIG.shop.relicCostEssence essence. No limit. */
export function forgeRelic() {
  if (!spend('essence', SH.relicCostEssence, 'forged a relic')) return { ok: false, why: 'Not enough essence.' };
  grant('relics', 1, 'forged a relic');
  return { ok: true };
}

/** Buy 1 relic for CONFIG.shop.relicCostCoins coins, from the buyRelic allowance (1 per 12 hours). */
export function buyRelic() {
  if (allowanceLeft('buyRelic') < 1) return { ok: false, why: 'The next relic is for sale after the refill.' };
  if (!spend('coins', SH.relicCostCoins, 'bought a relic')) return { ok: false, why: 'Not enough coins.' };
  useAllowance('buyRelic', 1);
  grant('relics', 1, 'bought a relic');
  return { ok: true };
}

// --- Staff / automation (one-time purchases) ---------------------------------

// Staff hires gate behind progression milestones — they appear in the shop
// once earned, giving the mid-game something to reach for. Gates live in
// CONFIG.shop.staffUnlocks.
function staffUnlock(key, label) {
  const { counter, at } = SH.staffUnlocks[key];
  return { counter, at, label: label(at) };
}
export const STAFF = [
  {
    key: 'autoCollector',
    name: '🤖 Auto-Collector',
    cost: { coins: SH.autoCollectorCost },
    desc: 'A tireless clockwork attendant. Revenue is collected automatically every second (no essence trickle — hands-on keepers still profit).',
    unlock: staffUnlock('autoCollector', n => `Collect revenue ${n} times`),
  },
  {
    key: 'groundskeeper',
    name: '🧑‍🌾 Groundskeeper',
    cost: { relics: SH.groundskeeperCost },
    desc: `A legendary caretaker. +${SH.groundskeeperHappiness} happiness to every creature, forever.`,
    unlock: staffUnlock('groundskeeper', n => `Discover ${n} species`),
  },
  {
    key: 'fusionRitualist',
    name: '🧙 Fusion Ritualist',
    cost: { relics: SH.fusionRitualistCost },
    desc: `A robed specialist of the Fusion Chamber. Fusion rituals complete ${SH.fusionRitualistSpeed}× faster.`,
    unlock: staffUnlock('fusionRitualist', n => `Perform ${n} fusions`),
  },
];

/** Is this staff member available to hire yet? */
export function staffUnlocked(item) {
  if (!item.unlock) return true;
  return (S.counters[item.unlock.counter] || 0) >= item.unlock.at;
}

export function hireStaff(key) {
  const item = STAFF.find(s => s.key === key);
  if (!item) return { ok: false, why: 'Unknown staff.' };
  if (S.upgrades[key]) return { ok: false, why: 'Already hired.' };
  if (!staffUnlocked(item)) return { ok: false, why: `Locked — ${item.unlock.label} first.` };
  if (!spendCost(item.cost, `hired ${key}`)) return { ok: false, why: 'Not enough resources.' };
  S.upgrades[key] = true;
  return { ok: true, item };
}
