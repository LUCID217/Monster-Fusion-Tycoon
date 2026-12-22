// ============================================================================
// growth.js — creature levels (brief 058, design docs/design/ring-and-growth.md 2b).
// XP raises a creature's level from 1 to CONFIG.growth.maxLevel; the level sets the
// growth stage (art.js stageOf) and multiplies its stats where they are read
// (creature.js growthMult). XP comes from settled fights (sparring.js) for the keeper's
// first CONFIG.battle.xp.fullFightsPerDay fights a day. A fused child starts at level 1
// and a share of its parents' lifetime XP goes to the keeper's XP pool (S.xpPool), which
// only fills from refunds until build C (spending it comes then).
// ============================================================================

import { CONFIG } from './config.js';
import { S } from './state.js';
import { levelOf, xpToNext, speciesSignature } from './creature.js';
import { stageForLevel, hybridPairOf } from './art.js';

/**
 * Give a creature `amount` XP. It levels up while the XP covers the next level; XP past the top level goes to the
 * XP pool. Counts levelUps, teens raised (crossing into teen by levelling) and the species' Dex bestLevel.
 * Returns { gained, toPool, from, to, stageUp } where stageUp is 'kid' | 'teen' | null.
 */
export function addXp(c, amount) {
  const add = Math.max(0, Math.floor(amount));
  const from = levelOf(c) ?? 1;
  let level = from;
  let xp = Number.isFinite(c.xp) && c.xp > 0 ? Math.floor(c.xp) : 0;
  let left = add, absorbed = 0;
  while (left > 0) {
    const need = xpToNext(level);
    if (need === null) break; // top level: the rest goes to the pool
    const take = Math.min(left, need - xp);
    xp += take; left -= take; absorbed += take;
    if (xp >= need) { level++; xp = 0; }
  }
  c.level = level;
  c.xp = level >= CONFIG.growth.maxLevel ? 0 : xp;
  c.xpTotal = (Number.isFinite(c.xpTotal) ? c.xpTotal : 0) + absorbed;
  S.xpPool += left;
  S.counters.levelUps += level - from;
  const teen = CONFIG.growth.stageMinLevel.teen;
  if (from < teen && level >= teen) S.counters.teensRaised++;
  raiseBestLevel(c);
  const before = stageForLevel(from), after = stageForLevel(level);
  return { gained: add, toPool: left, from, to: level, stageUp: before !== after ? after : null };
}

/** The Dex remembers the best level any creature of a species has reached (the stage cards read it). */
export function raiseBestLevel(c) {
  const e = S.discovered[speciesSignature(c, hybridPairOf(c))];
  const lv = levelOf(c) ?? 1;
  if (e && !(e.bestLevel >= lv)) e.bestLevel = lv;
}

/** Full-XP fights left today (all creatures together). Reads the day the Ring's record counts for. */
export function xpFightsLeft() {
  return Math.max(0, CONFIG.battle.xp.fullFightsPerDay - (S.battle?.xpFights || 0));
}

/**
 * XP for a settled fight, paid once from finishSpar() (which settles once). `mult`: riskMult(). `had`: what this rival has already paid this
 * fighter (ADR 0023): only the rest is paid, so a rematch after a win gives nothing and a win after a loss tops it up.
 * A fight that pays uses one of today's full-XP fights; after those, a fight gives no XP. Returns addXp()'s result
 * plus { capped, spent }: spent = this rival has no more XP for this fighter.
 */
export function payFightXp(c, won, had = 0, mult = 1) {
  const due = fightXpDue(won, had, mult);
  if (due <= 0) return { gained: 0, toPool: 0, capped: false, spent: true };
  if (S.battle.xpFights >= CONFIG.battle.xp.fullFightsPerDay) return { gained: 0, toPool: 0, capped: true, spent: false };
  S.battle.xpFights++;
  const amount = due;
  S.counters.xpEarned += amount;
  return { ...addXp(c, amount), capped: false, spent: false };
}

/** XP a win (or a loss) still gives against a rival that has already paid `had`. `mult`: the win's risk bonus. */
export function fightXpDue(won, had = 0, mult = 1) {
  return Math.max(0, (won ? Math.round(CONFIG.battle.xp.win * mult) : CONFIG.battle.xp.loss) - had);
}

/** A fused child's share of its parents' lifetime XP, paid into the XP pool when the fusion resolves. */
export function fusionXpRefund(a, b) {
  const total = (Number.isFinite(a?.xpTotal) ? a.xpTotal : 0) + (Number.isFinite(b?.xpTotal) ? b.xpTotal : 0);
  return Math.floor(total * CONFIG.growth.fusionXpRefund);
}
