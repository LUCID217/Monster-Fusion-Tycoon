// ============================================================================
// sparring.js — the Sparring Ring's game-state side (brief 006): starting a
// fight, settling it, paying rewards once (the 4-hour paidWins allowance) and the W/L record.
// The fight itself is simulated by battle.js (pure). Settling re-runs the
// simulation from the stored seed + the keeper's taps, so the result the
// ring pays out is always the one the seed and taps produce.
// ============================================================================

import { CONFIG } from './config.js';
import { S } from './state.js';
import { earnCoins, grant, spend } from './wallet.js';
import { allowanceLeft, allowanceCap, useAllowance, dayMayTurn } from './limits.js';
import { freshSeed } from './rng.js';
import { makeOpponent, simulateBattle } from './battle.js';
import { todayStr } from './objectives.js';
import { grown } from './creature.js';
import { payFightXp } from './growth.js';

const R = CONFIG.battle.rewards;

function record() {
  if (!S.battle) S.battle = { wins: 0, losses: 0, streak: 0, bestStreak: 0, dailyDate: null, xpFights: 0, active: null };
  // A new day resets the XP fights, unless the clock was moved back past maxSeen (brief 076, report 093 F3) or the
  // local date went back with a time-zone change (brief 079, review 099 F1): the same rule as the dailies.
  const today = todayStr();
  if (dayMayTurn(S.battle.dailyDate, today)) { S.battle.dailyDate = today; S.battle.xpFights = 0; }
  return S.battle;
}

/** Coins + essence a win pays for this fighter (while a paid win is left). */
export function winReward(c) {
  return { coins: R.coinsBase + R.coinsPerTier * (c.tier - 1), essence: R.essence };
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

/** The fight in progress, or null. */
export function activeSpar() { return S.battle?.active || null; }

// --- Tap charges (brief 067, design ring-and-growth 4, Eugene's E6 A) ------------
// A charge multiplies what tapping the energy bar adds, for one fight. Bought with essence before a fight, one
// chosen per fight, sealed into S.battle.active.boost at beginSpar() and used up then, win, lose or walk away.

/** The charge keys, in price order (one since brief 076: 'tapX5'). */
export function tapChargeKeys() { return Object.keys(CONFIG.shop.tapCharges); }

/** Charges of `key` the keeper holds. */
export function tapChargesOwned(key) {
  const n = S.items?.[key];
  return Number.isInteger(n) && n > 0 ? n : 0;
}

/** Buy one charge of `key` with essence. Returns { ok } or { ok:false, why }. Never spends what it can't cover. */
export function buyTapCharge(key) {
  if (!Object.prototype.hasOwnProperty.call(CONFIG.shop.tapCharges, key)) return { ok: false, why: 'No such charge.' };
  if (!spend('essence', CONFIG.shop.tapCharges[key].essence, 'tap charge')) return { ok: false, why: 'Not enough essence.' };
  if (!S.items || typeof S.items !== 'object') S.items = {};
  S.items[key] = tapChargesOwned(key) + 1;
  return { ok: true };
}

/** One free charge of `key` (a finished rewarded ad, ADR 0019). Returns { ok } or { ok:false, why }. */
export function giftTapCharge(key) {
  if (!Object.prototype.hasOwnProperty.call(CONFIG.shop.tapCharges, key)) return { ok: false, why: 'No such charge.' };
  if (!S.items || typeof S.items !== 'object') S.items = {};
  S.items[key] = tapChargesOwned(key) + 1;
  return { ok: true };
}

/**
 * Start a fight. The fighter stops earning in its habitat until it's settled.
 * Returns { ok, spar: { id, creatureId, seed }, fighter, rival } or { ok:false, why }.
 * `fighter` is a copy with its grown stats (brief 058: a level counts in the Ring); the rival copies those stats
 * and the level, so the fight stays fair. Settling builds both again the same way, so the replay matches.
 */
export function beginSpar(creatureId, seed = freshSeed(), charge = null) {
  const rec = record();
  if (rec.active) return { ok: false, why: 'A fight is already on.' };
  const fighter = S.creatures[creatureId];
  if (!fighter) return { ok: false, why: 'No such creature.' };
  if (charge !== null && !Object.prototype.hasOwnProperty.call(CONFIG.battle.tap.multipliers, charge)) return { ok: false, why: 'No such charge.' };
  if (charge !== null && tapChargesOwned(charge) < 1) return { ok: false, why: 'No charge of that kind left.' };
  // boost (v11): what is sealed for the whole fight when it starts. Brief 067: the tap charge, used up here.
  if (charge !== null) S.items[charge] = tapChargesOwned(charge) - 1;
  const boost = charge !== null ? { charge } : null;
  rec.active = { id: `b${seed.toString(36)}_${Date.now().toString(36)}`, creatureId, seed: seed >>> 0, startedAt: Date.now(), boost };
  const you = grown(fighter);
  return { ok: true, spar: rec.active, fighter: you, rival: makeOpponent(you, rec.active.seed) };
}

/**
 * Settle the active fight `sparId` with the keeper's taps (specials and energy-bar taps, battle.js). Pays a win once
 * (and only while a paid win is left, limits.js). Losing costs nothing.
 * Win or lose, the fighter gets fight XP for one of today's full-XP fights (brief 058).
 * Returns { ok, winner, reward: {coins, essence} | null, capped, xp }.
 */
export function finishSpar(sparId, taps = {}) {
  const rec = record();
  const spar = rec.active;
  if (!spar || spar.id !== sparId) return { ok: false, why: 'That fight is already settled.' };
  rec.active = null; // settle first: a second call can never pay again
  const fighter = S.creatures[spar.creatureId];
  if (!fighter) return { ok: false, why: 'The fighter is gone.' };
  const you = grown(fighter); // the level can't change during a fight: XP is paid only here, after the replay
  // The tap multiplier comes only from the boost sealed at beginSpar(), never from what the page showed (ADR 0009).
  const { winner } = simulateBattle(you, makeOpponent(you, spar.seed), spar.seed, taps, spar.boost ?? null);
  let reward = null, capped = false;
  if (winner === 'you') {
    rec.wins++;
    rec.streak++;
    rec.bestStreak = Math.max(rec.bestStreak, rec.streak);
    if (useAllowance('paidWins')) {
      reward = winReward(fighter);
      earnCoins(reward.coins, 'Ring win');
      grant('essence', reward.essence, 'Ring win');
    } else capped = true;
  } else {
    rec.losses++;
    rec.streak = 0;
  }
  const xp = payFightXp(fighter, winner === 'you');
  return { ok: true, winner, reward, capped, xp };
}

/** Walk away from the active fight: no reward, no penalty, not counted. */
export function abandonSpar() {
  if (S.battle) S.battle.active = null;
}
