// ============================================================================
// traits.js — passive creature traits: the roster-management puzzle.
//
// Boons make a creature (or its habitat-mates) stronger; burdens make it
// expensive or antisocial. Legendary+ creatures ALWAYS carry a burden next to
// their boon, so the strongest monsters are net-NEGATIVE unless placed and
// supported deliberately. Counts per rarity and every effect size live in
// CONFIG.traits (see README CONFIG table).
//
// Effect hooks (consumed by economy.js and fusion.js):
//   ownRevenueMult / ownMaintMult          — self multipliers
//   habitatRevenueMult / habitatHappiness  — aura on OTHERS in same habitat
//   fusionUpgradeBonus / fusionCostMult    — apply when this creature is a parent
// ============================================================================

import { CONFIG } from './config.js';
import { mulberry32 } from './rng.js';
import { S, creaturesInHabitat } from './state.js';

// Identity per trait (name, icon, biome lock). Every NUMBER lives in
// CONFIG.traits.effects; `desc` builds the help text from those numbers so the
// text can never drift from the effect. Key order matters: rollTraits() picks
// from these lists by index, so never reorder (it would re-roll old seeds).
const up = m => `+${Math.round((m - 1) * 100)}%`;   // 1.25 -> "+25%"
const down = m => `−${Math.round((1 - m) * 100)}%`; // 0.6  -> "−40%"
const DEFS = {
  // --- Boons ---
  prodigy:    { boon: true,  icon: '🌟', name: 'Prodigy',     desc: e => `${up(e.ownRevenueMult)} own revenue.` },
  frugal:     { boon: true,  icon: '🍃', name: 'Frugal',      desc: e => `${down(e.ownMaintMult)} own maintenance.` },
  gildedAura: { boon: true,  icon: '✨', name: 'Gilded Aura', desc: e => `${up(e.habitatRevenueMult)} revenue to habitat-mates.` },
  muse:       { boon: true,  icon: '🎶', name: 'Muse',        desc: e => `+${e.habitatHappiness} happiness to habitat-mates.` },
  prismHeart: { boon: true,  icon: '💎', name: 'Prism Heart', desc: e => `+${Math.round(e.fusionUpgradeBonus * 100)}% rarity-upgrade chance as a parent.` },
  fertile:    { boon: true,  icon: '🌱', name: 'Fertile',     desc: e => `${down(e.fusionCostMult)} fusion cost as a parent.` },
  // Biome-conditional boons (`biome` = active only while housed in that biome):
  // (v5: biomes remapped — Shadow→Grove, Light→Ember, Water→Tide; keys unchanged so saves need no edit.)
  nightbloom: { boon: true,  icon: '🌺', name: 'Nightbloom',  desc: e => `×${e.ownRevenueMult} own revenue in a Grove habitat.`, biome: 'grove' },
  sunborn:    { boon: true,  icon: '🌞', name: 'Sunborn',     desc: e => `+${e.ownHappiness} happiness in an Ember habitat.`,   biome: 'ember' },
  tidebound:  { boon: true,  icon: '🌊', name: 'Tidebound',   desc: e => `${down(e.ownMaintMult)} own upkeep in a Tide habitat.`, biome: 'tide' },
  // --- Burdens ---
  ravenous:   { boon: false, icon: '🍖', name: 'Ravenous',    desc: e => `×${e.ownMaintMult} own maintenance.` },
  tyrant:     { boon: false, icon: '👑', name: 'Tyrant',      desc: e => `−${-e.habitatHappiness} happiness to habitat-mates, ${up(e.ownRevenueMult)} own revenue.` },
  fragile:    { boon: false, icon: '🥀', name: 'Fragile',     desc: e => `Own revenue ${down(e.ownRevenueMult)}.` },
  hoarder:    { boon: false, icon: '🪙', name: 'Hoarder',     desc: e => `${down(e.habitatRevenueMult)} revenue from habitat-mates.` },
};

// key -> full definition (identity + CONFIG numbers + built text).
// `boon: true` = positive; burdens are the tax on power.
export const TRAITS = Object.fromEntries(Object.entries(DEFS).map(([k, d]) => {
  const e = CONFIG.traits.effects[k];
  return [k, { ...d, ...e, desc: d.desc(e) }];
}));

const BOON_KEYS = Object.keys(TRAITS).filter(k => TRAITS[k].boon);
const BURDEN_KEYS = Object.keys(TRAITS).filter(k => !TRAITS[k].boon);

/**
 * Roll traits for a creature, deterministically from its seed.
 * Counts come from CONFIG.traits.countsByRarity: [boons, burdens].
 * Called at creation time (base creatures AND fusion children).
 */
export function rollTraits(creature) {
  const [nBoons, nBurdens] = CONFIG.traits.countsByRarity[creature.rarity] || [0, 0];
  const rng = mulberry32(creature.seed ^ 0x7247);
  const take = (pool, n) => {
    const bag = [...pool], out = [];
    while (out.length < n && bag.length) out.push(bag.splice(Math.floor(rng() * bag.length), 1)[0]);
    return out;
  };
  return [...take(BOON_KEYS, nBoons), ...take(BURDEN_KEYS, nBurdens)];
}

/** Safe accessor — old saves may predate traits. */
export function traitsOf(c) {
  return (c.traits || []).map(k => TRAITS[k]).filter(Boolean);
}

/** Traits whose conditions currently hold (biome-locked traits need a match). */
export function activeTraitsOf(c) {
  return traitsOf(c).filter(t => {
    if (!t.biome) return true;
    const h = c.habitatId !== null ? S.habitats[c.habitatId] : null;
    return h?.biome === t.biome;
  });
}

// --- Aggregated effect queries (the only API economy/fusion should use) ------

/** Own multipliers from the creature's own ACTIVE traits: { revenue, maint, happiness }. */
export function ownMults(c) {
  let revenue = 1, maint = 1, happiness = 0;
  for (const t of activeTraitsOf(c)) {
    revenue *= t.ownRevenueMult ?? 1;
    maint *= t.ownMaintMult ?? 1;
    happiness += t.ownHappiness ?? 0;
  }
  return { revenue, maint, happiness };
}

/**
 * Aura effects ON creature c FROM its habitat-mates: { revenueMult, happiness }.
 * A creature's aura affects others, never itself.
 */
export function auraOn(c) {
  let revenueMult = 1, happiness = 0;
  if (c.habitatId === null) return { revenueMult, happiness };
  for (const mate of creaturesInHabitat(c.habitatId)) {
    if (mate.id === c.id) continue;
    for (const t of activeTraitsOf(mate)) {
      revenueMult *= t.habitatRevenueMult ?? 1;
      happiness += t.habitatHappiness ?? 0;
    }
  }
  return { revenueMult, happiness };
}

/** Fusion modifiers from a parent pair: { upgradeBonus, costMult }. */
export function fusionMods(a, b) {
  let upgradeBonus = 0, costMult = 1;
  for (const p of [a, b]) {
    for (const t of traitsOf(p)) {
      upgradeBonus += t.fusionUpgradeBonus ?? 0;
      costMult *= t.fusionCostMult ?? 1;
    }
  }
  return { upgradeBonus, costMult };
}

/** UI chip line for a creature's traits. */
export function traitChips(c) {
  return traitsOf(c).map(t =>
    `<span title="${t.desc}" style="cursor:help">${t.icon}</span>`).join('');
}
