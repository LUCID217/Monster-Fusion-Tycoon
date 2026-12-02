// ============================================================================
// shop.js — exchange shop logic: eggs, resource conversion, staff upgrades.
// All prices live in CONFIG.shop. UI is in ui_shop.js.
// ============================================================================

import { CONFIG } from './config.js';
import { S, spend, tutorialFreeEgg } from './state.js';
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

/** Creatures the keeper owns, counting a pending fusion's child as one. */
export function ownedCreatureCount() {
  return Object.keys(S.creatures).length + (S.pendingFusion ? 1 : 0);
}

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
  if (!spend({ coins: eggPrice(element) })) return { ok: false, why: 'Not enough coins.' };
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

/** Radiant egg: pay relics, guaranteed rare+ hatch (weights in CONFIG.shop). */
export function buyRadiantEgg() {
  if (!radiantEggUnlocked()) {
    return { ok: false, why: `Locked — perform ${SH.radiantEggUnlockFusions} fusions first.` };
  }
  if (!spend({ relics: SH.radiantEggRelics })) return { ok: false, why: 'Not enough relics.' };
  const rng = mulberry32(freshSeed());
  const rarity = weightedPick(rng, SH.radiantEggWeights);
  const c = makeBaseCreature({ rarity });
  S.creatures[c.id] = c;
  const isNew = registerDiscovery(c);
  return { ok: true, creature: c, isNew };
}

// --- Resource exchange (all rates deliberately lossy round-trip) -------------

export function sellEssence(n = 1) {
  if (S.resources.essence < n) return { ok: false, why: 'Not enough essence.' };
  S.resources.essence -= n;
  S.resources.coins += SH.coinsPerEssence * n;
  return { ok: true };
}

export function buyEssence(n = 1) {
  if (!spend({ coins: SH.essenceCostCoins * n })) return { ok: false, why: 'Not enough coins.' };
  S.resources.essence += n;
  return { ok: true };
}

export function breakRelic() {
  if (S.resources.relics < 1) return { ok: false, why: 'No relics to break.' };
  S.resources.relics -= 1;
  S.resources.essence += SH.essencePerRelic;
  return { ok: true };
}

export function forgeRelic() {
  if (!spend({ essence: SH.relicCostEssence })) return { ok: false, why: 'Not enough essence.' };
  S.resources.relics += 1;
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
    desc: `A robed specialist of the den. Fusion rituals complete ${SH.fusionRitualistSpeed}× faster.`,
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
  if (!spend(item.cost)) return { ok: false, why: 'Not enough resources.' };
  S.upgrades[key] = true;
  return { ok: true, item };
}
