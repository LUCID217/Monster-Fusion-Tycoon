// ============================================================================
// sparring.js — the Sparring Ring's game-state side (brief 006): starting a
// fight, settling it, paying rewards once (the 4-hour paidWins allowance) and the W/L record.
// The fight itself is simulated by battle.js (pure). Settling re-runs the
// simulation from what beginSpar() sealed (seed, rival, coach) + the keeper's
// choices, so the result the ring pays out is never the page's word (ADR 0009).
// ============================================================================

import { CONFIG } from './config.js';
import { S } from './state.js';
import { earnCoins, grant, spendCost } from './wallet.js';
import { allowanceLeft, allowanceCap, useAllowance, dayMayTurn } from './limits.js';
import { freshSeed } from './rng.js';
import { makeOpponent, simulateBattle, matchupMult } from './battle.js';
import { todayStr } from './objectives.js';
import { grown, levelOf } from './creature.js';
import { payFightXp, fightXpDue } from './growth.js';

const R = CONFIG.battle.rewards;

function record() {
  if (!S.battle) S.battle = { wins: 0, losses: 0, streak: 0, bestStreak: 0, dailyDate: null, xpFights: 0, active: null };
  // A new day resets the XP fights, unless the clock was moved back past maxSeen (brief 076, report 093 F3) or the
  // local date went back with a time-zone change (brief 079, review 099 F1): the same rule as the dailies.
  const today = todayStr();
  if (dayMayTurn(S.battle.dailyDate, today)) { S.battle.dailyDate = today; S.battle.xpFights = 0; }
  return S.battle;
}

/** What a win is multiplied by for `fighter` against `rival`: more when the rival's element beats the fighter's. */
export function riskMult(fighter, rival) {
  return rival && matchupMult(fighter.element, rival.element) < 1 ? CONFIG.battle.riskyWinMult : 1;
}

/** Coins + essence a win pays for this fighter (while a paid win is left): more coins against a risky `rival`. */
export function winReward(c, rival = null) {
  return { coins: Math.round((R.coinsBase + R.coinsPerTier * (c.tier - 1)) * riskMult(c, rival)), essence: R.essence };
}

/** Paid wins left now: the 4-hour paidWins allowance (brief 076; was 5 a day). Also brings the Ring's day up to
 *  date (its XP fights), as the Ring screen reads this first. */
export function paidWinsLeft() {
  record();
  return allowanceLeft('paidWins');
}

/** The most paid wins that can be stored. */
export function paidWinsCap() {
  return allowanceCap('paidWins');
}

// --- The rival in the lobby (ADR 0023) --------------------------------------------
// Saved, so a reload never swaps it for free. It pays each fighter at most one win's XP; beating it brings the next
// one free; skipping it uses the newRivals allowance, then coins or essence.

const meet = seed => { S.battle.rival = { seed: seed >>> 0, beaten: false, xp: {} }; return S.battle.rival; };

/** The rival waiting in the lobby (a new one on a first visit): { seed, beaten, xp }. */
export function currentRival() { return record().rival || meet(freshSeed()); }

/** XP this fighter would get from the waiting rival: { win, loss }, both 0 once the rival has paid its win. */
export function rivalXpFor(fighter, rival) {
  const had = currentRival().xp[fighter.id] || 0;
  return { win: fightXpDue(true, had, riskMult(fighter, rival)), loss: fightXpDue(false, had) };
}

/** How the next rival comes: { free: true } after a win, { left } free skips, or { price: { coins, essence } }. */
export function newRivalOffer() {
  if (currentRival().beaten) return { free: true };
  const left = allowanceLeft('newRivals');
  if (left > 0) return { left };
  const n = 1 + allowanceCap('boughtRivals') - allowanceLeft('boughtRivals'), P = CONFIG.battle.newRival;
  return allowanceLeft('boughtRivals') > 0 ? { price: { coins: P.coins * n, essence: P.essence * n } } : {};
}

/** Bring a new rival. `pay`: 'coins' or 'essence' when no free one is left. Returns { ok } or { ok: false, why }. */
export function nextRival(pay = null) {
  if (record().active) return { ok: false, why: 'A fight is already on.' };
  const offer = newRivalOffer();
  if (offer.free) { /* earned by the win */ }
  else if (offer.left) useAllowance('newRivals');
  else if (!offer.price || !Object.prototype.hasOwnProperty.call(offer.price, pay)) return { ok: false, why: 'No new rivals left for now.' };
  else {
    if (!spendCost({ [pay]: offer.price[pay] }, 'New rival')) return { ok: false, why: `Not enough ${pay}.` };
    useAllowance('boughtRivals');
  }
  meet(freshSeed());
  return { ok: true };
}

/** The fight in progress, or null. */
export function activeSpar() { return S.battle?.active || null; }

// --- The counter lesson (ADR 0021) ----------------------------------------------
// The first warning of a fight pauses as a lesson until the keeper has answered one: S.battle.coached.

/** Has this keeper answered the lesson's warning? (Undefined on a save from before the field: not yet.) */
export function isCoached() { return S.battle?.coached === true; }

/** Remember the lesson as learnt (true), or teach it again in the next fight (false: Cinder's Ring tour). */
export function setCoached(on) { if (S.battle) S.battle.coached = !!on; }

/**
 * Is `rival` one this fighter can really meet on `seed`? It must be exactly what makeOpponent() builds from the seed
 * and the fighter, now or at a level the fighter has already passed (a rematch keeps the same rival across a level-up).
 */
export function isRivalFor(fighter, seed, rival) {
  if (!rival || typeof rival !== 'object') return false;
  const level = levelOf(rival);
  if (level === null || level !== rival.level || level > (levelOf(fighter) ?? 1)) return false;
  return JSON.stringify(makeOpponent(grown({ ...fighter, level }), seed)) === JSON.stringify(rival);
}

/**
 * Start a fight. The fighter stops earning in its habitat until it's settled.
 * `rival`: the same rival again, for a rematch (checked by isRivalFor()); left out, the seed's own rival steps up.
 * `coach`: the first warning is a lesson (battle.js).
 * Returns { ok, spar, fighter, rival } or { ok:false, why }. `spar` is S.battle.active: everything the replay needs.
 * `fighter` is a copy with its grown stats (brief 058: a level counts in the Ring); the rival copies those stats
 * and the level, so the fight stays fair.
 */
export function beginSpar(creatureId, seed = freshSeed(), { rival = null, coach = false } = {}) {
  const rec = record();
  if (rec.active) return { ok: false, why: 'A fight is already on.' };
  const fighter = S.creatures[creatureId];
  if (!fighter) return { ok: false, why: 'No such creature.' };
  const sealed = seed >>> 0;
  if (rival !== null && !isRivalFor(fighter, sealed, rival)) return { ok: false, why: 'That rival has wandered off.' };
  if (rec.rival?.seed !== sealed) meet(sealed);
  const you = grown(fighter);
  const now = Date.now();
  rec.active = {
    id: `b${sealed.toString(36)}_${now.toString(36)}`, creatureId, seed: sealed, startedAt: now, coach: !!coach,
    rival: JSON.parse(JSON.stringify(rival ?? makeOpponent(you, sealed))), // its own copy: the page can't change it
  };
  return { ok: true, spar: rec.active, fighter: you, rival: rec.active.rival };
}

/**
 * Settle the active fight `sparId` with the keeper's choices (`taps`, battle.js). Pays a win once
 * (and only while a paid win is left, limits.js). Losing costs nothing.
 * Win or lose, the fighter gets fight XP for one of today's full-XP fights (brief 058), once per rival (ADR 0023).
 * Returns { ok, winner, counters, reward: {coins, essence} | null, capped, xp }.
 */
export function finishSpar(sparId, taps = {}) {
  const rec = record();
  const spar = rec.active;
  if (!spar || spar.id !== sparId) return { ok: false, why: 'That fight is already settled.' };
  rec.active = null; // settle first: a second call can never pay again
  const fighter = S.creatures[spar.creatureId];
  if (!fighter) return { ok: false, why: 'The fighter is gone.' };
  const you = grown(fighter); // the level can't change during a fight: XP is paid only here, after the replay
  const { winner, counters } = simulateBattle(you, spar.rival, spar.seed, taps, { coach: spar.coach });
  let reward = null, capped = false;
  if (winner === 'you') {
    rec.wins++;
    rec.streak++;
    rec.bestStreak = Math.max(rec.bestStreak, rec.streak);
    if (useAllowance('paidWins')) {
      reward = winReward(fighter, spar.rival);
      earnCoins(reward.coins, 'Ring win');
      grant('essence', reward.essence, 'Ring win');
    } else capped = true;
  } else {
    rec.losses++;
    rec.streak = 0;
  }
  const rival = rec.rival?.seed === spar.seed ? rec.rival : meet(spar.seed), had = rival.xp[fighter.id] || 0;
  const mult = riskMult(fighter, spar.rival), due = fightXpDue(winner === 'you', had, mult);
  const xp = payFightXp(fighter, winner === 'you', had, mult);
  if (!xp.capped && !xp.spent) rival.xp[fighter.id] = had + due;
  if (winner === 'you') rival.beaten = true;
  return { ok: true, winner, counters, reward, capped, xp };
}

/** Walk away from the active fight: no reward, no penalty, not counted. */
export function abandonSpar() {
  if (S.battle) S.battle.active = null;
}
