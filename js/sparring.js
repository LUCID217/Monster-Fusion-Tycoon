// ============================================================================
// sparring.js — the Sparring Ring's game-state side (brief 006): starting a
// fight, settling it, paying rewards once, the daily cap and the W/L record.
// The fight itself is simulated by battle.js (pure). Settling re-runs the
// simulation from the stored seed + the keeper's taps, so the result the
// ring pays out is always the one the seed and taps produce.
// ============================================================================

import { CONFIG } from './config.js';
import { S, earnCoins } from './state.js';
import { freshSeed } from './rng.js';
import { makeOpponent, simulateBattle } from './battle.js';
import { todayStr } from './objectives.js';
import { grown } from './creature.js';
import { payFightXp } from './growth.js';

const R = CONFIG.battle.rewards;

function record() {
  if (!S.battle) S.battle = { wins: 0, losses: 0, streak: 0, bestStreak: 0, dailyDate: null, dailyWins: 0, xpFights: 0, active: null };
  if (S.battle.dailyDate !== todayStr()) { S.battle.dailyDate = todayStr(); S.battle.dailyWins = 0; S.battle.xpFights = 0; }
  return S.battle;
}

/** Coins + essence a win pays for this fighter (before the daily cap). */
export function winReward(c) {
  return { coins: R.coinsBase + R.coinsPerTier * (c.tier - 1), essence: R.essence };
}

/** Rewarded wins left today. */
export function paidWinsLeft() {
  return Math.max(0, R.dailyRewardedWins - record().dailyWins);
}

/** The fight in progress, or null. */
export function activeSpar() { return S.battle?.active || null; }

/**
 * Start a fight. The fighter stops earning in its habitat until it's settled.
 * Returns { ok, spar: { id, creatureId, seed }, fighter, rival } or { ok:false, why }.
 * `fighter` is a copy with its grown stats (brief 058: a level counts in the Ring); the rival copies those stats
 * and the level, so the fight stays fair. Settling builds both again the same way, so the replay matches.
 */
export function beginSpar(creatureId, seed = freshSeed()) {
  const rec = record();
  if (rec.active) return { ok: false, why: 'A fight is already on.' };
  const fighter = S.creatures[creatureId];
  if (!fighter) return { ok: false, why: 'No such creature.' };
  // boost (v11): the tap multiplier and fixture effects sealed at the start of a fight; none until build B.
  rec.active = { id: `b${seed.toString(36)}_${Date.now().toString(36)}`, creatureId, seed: seed >>> 0, startedAt: Date.now(), boost: null };
  const you = grown(fighter);
  return { ok: true, spar: rec.active, fighter: you, rival: makeOpponent(you, rec.active.seed) };
}

/**
 * Settle the active fight `sparId` with the keeper's taps. Pays a win once
 * (and only while today's paid wins last). Losing costs nothing.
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
  const { winner } = simulateBattle(you, makeOpponent(you, spar.seed), spar.seed, taps);
  let reward = null, capped = false;
  if (winner === 'you') {
    rec.wins++;
    rec.streak++;
    rec.bestStreak = Math.max(rec.bestStreak, rec.streak);
    if (rec.dailyWins < R.dailyRewardedWins) {
      reward = winReward(fighter);
      rec.dailyWins++;
      earnCoins(reward.coins);
      S.resources.essence += reward.essence;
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
