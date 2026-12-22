// ============================================================================
// trainers.js — the five element trainers (trainers brief, Eugene 20 Dec 2026; CONFIG.trainers, save v15).
// A trainer stands on its element's island once any habitat of that element has a Keeper. It teaches a monster of
// its element three lessons on the element special (the Ring's third action), at monster levels 5, 10 and 15; the third makes
// it the element's signature move and the monster Mastered. Lessons are kept in creature.skills (battle.js
// lessonRank). The player's first lesson ever is free (S.trainers.taught). The trainers' XP pool (S.xpPool) is
// spent at any trainer on any monster, up to its next level at a time.
// Logic only: no DOM. Every coin and essence goes through wallet.js.
// ============================================================================

import { CONFIG } from './config.js';
import { S } from './state.js';
import { lessonRank } from './battle.js';
import { levelOf, xpToNext, displayName } from './creature.js';
import { addXp } from './growth.js';
import { canAfford, spendCost } from './wallet.js';

const T = CONFIG.trainers;

/** S.trainers as v15 has it (fills a missing or odd field; never takes anything away). */
export function trainerRecord() {
  if (!S.trainers || typeof S.trainers !== 'object' || Array.isArray(S.trainers)) S.trainers = {};
  if (!Number.isInteger(S.trainers.taught) || S.trainers.taught < 0) S.trainers.taught = 0;
  if (typeof S.trainers.hinted !== 'boolean') S.trainers.hinted = false;
  return S.trainers;
}

/** True when element `el` has a trainer on its island: a habitat of that element with a Keeper. */
export function trainerPresent(el) {
  if (!T.elements.includes(el)) return false;
  return S.habitatOrder.some(hid => { const h = S.habitats[hid]; return h && h.biome === el && (h.keeper | 0) >= 1; });
}

/** The elements whose trainer is on the island now, in CONFIG order. */
export function presentTrainers() { return T.elements.filter(trainerPresent); }

/** The trainers' XP pool (whole XP). */
export function poolXp() { return Number.isFinite(S.xpPool) && S.xpPool > 0 ? Math.floor(S.xpPool) : 0; }

/** True when the next lesson is the player's first ever (and so free). */
export function firstLessonFree() { return T.firstLessonFree && trainerRecord().taught === 0; }

/** The next lesson for `c`: { rank, level, cost: { coins, essence }, free, signature } or null once Mastered. */
export function nextLesson(c) {
  const rank = lessonRank(c);
  if (rank >= T.lessons.length) return null;
  const L = T.lessons[rank];
  const free = firstLessonFree();
  return { rank: rank + 1, level: L.level, cost: free ? { coins: 0, essence: 0 } : { coins: L.coins, essence: L.essence }, free, signature: !!L.signature };
}

/** The monster is in a fight now (its moves and level are sealed into the fight's replay). */
const inFight = c => S.battle?.active?.creatureId === c.id;

/** Why `c` can't take its next lesson now, or null when it can. */
export function lessonBlock(c) {
  if (!c || !S.creatures[c.id]) return 'No such monster.';
  if (!T.elements.includes(c.element)) return 'No trainer teaches this element.';
  if (!trainerPresent(c.element)) return `Hire a Keeper on a ${c.element} island to bring its trainer.`;
  const next = nextLesson(c);
  if (!next) return `${T.masteredLabel}: every lesson taken.`;
  if (inFight(c)) return 'Finish its fight first.';
  if ((levelOf(c) ?? 1) < next.level) return `Needs level ${next.level}.`;
  if (!canAfford(next.cost)) return 'Not enough coins or essence.';
  return null;
}

/** Take `c`'s next lesson: pays (the first ever is free), raises its rank. { ok, rank, mastered, free } or { ok:false, why }. */
export function learnLesson(c) {
  const why = lessonBlock(c);
  if (why) return { ok: false, why };
  const next = nextLesson(c);
  if ((next.cost.coins || next.cost.essence) && !spendCost(next.cost, `trainer lesson ${next.rank} for ${displayName(c)}`)) return { ok: false, why: 'Not enough coins or essence.' };
  const special = CONFIG.battle.elementMoves[c.element][1];
  if (!Array.isArray(c.skills)) c.skills = [];
  const k = c.skills.find(x => x && x.id === special);
  if (k) k.rank = next.rank; else c.skills.push({ id: special, rank: next.rank });
  trainerRecord().taught++;
  S.counters.skillsLearned = (S.counters.skillsLearned || 0) + 1;
  return { ok: true, rank: next.rank, mastered: next.rank >= T.lessons.length, free: next.free };
}

/** XP the pool would give `c` now: what it needs to its next level, at most the pool (0 at the top level). */
export function xpOffer(c) {
  const lv = levelOf(c) ?? 1;
  const need = xpToNext(lv);
  if (need === null) return 0;
  const have = Number.isFinite(c.xp) && c.xp > 0 ? Math.floor(c.xp) : 0;
  return Math.max(0, Math.min(poolXp(), need - have));
}

/** Why the pool can't train `c` now, or null. Any present trainer trains any monster. */
export function xpBlock(c) {
  if (!c || !S.creatures[c.id]) return 'No such monster.';
  if (!presentTrainers().length) return 'No trainer on your island yet.';
  if (xpToNext(levelOf(c) ?? 1) === null) return 'Already at the top level.';
  if (inFight(c)) return 'Finish its fight first.';
  if (!poolXp()) return 'The XP pool is empty: Tend your islands to fill it.';
  return null;
}

/** Spend pool XP on `c`, up to its next level. { ok, gained, from, to, stageUp } or { ok:false, why }. */
export function giveTrainerXp(c) {
  const why = xpBlock(c);
  if (why) return { ok: false, why };
  const amount = xpOffer(c);
  S.xpPool = poolXp() - amount;
  const r = addXp(c, amount); // anything past the top level goes back into the pool (growth.js)
  return { ok: true, ...r };
}

/** A lesson any of the player's monsters could take right now (for the objective and hints), or null. */
export function lessonReady() {
  for (const c of Object.values(S.creatures)) if (!lessonBlock(c)) return c;
  return null;
}
