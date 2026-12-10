// ============================================================================
// limits.js — the 4-hour clock and the moved-clock guard (brief 076).
// Window number w = floor(UTC seconds / period). Each allowance in
// CONFIG.limits.allowances refills by `refill` at each new period and holds at
// most `refill` × `maxStoredRefills`. Its state is saved in S.limits[key] as
// { left, w }: what is left and the period it was last refilled for.
// The guard (report 093 F3): S.clock.maxSeen is the latest time the game has
// seen; a clock more than CONFIG.clock.backwardsToleranceSec behind it starts
// no new window or day and pays no offline time. A refill only ever moves w
// forward, so stepping the clock back and forth can't refill twice.
// ============================================================================

import { CONFIG } from './config.js';
import { S } from './state.js';

const isPlainObject = v => v !== null && typeof v === 'object' && !Array.isArray(v);

/** Record that the game has seen time `now` (ms). Called by the tick, on boot and before each save. */
export function noteClock(now = Date.now()) {
  if (!isPlainObject(S.clock) || !Number.isFinite(S.clock.maxSeen)) S.clock = { maxSeen: now };
  else if (now > S.clock.maxSeen) S.clock.maxSeen = now;
}

/** True when the device clock reads more than the tolerance behind the latest time seen (it was moved back). */
export function clockBehind(now = Date.now()) {
  const seen = isPlainObject(S.clock) ? S.clock.maxSeen : null;
  return Number.isFinite(seen) && now < seen - CONFIG.clock.backwardsToleranceSec * 1000;
}

/** The window number of `now` for a period of `periodSec` seconds (the 4-hour window by default), from UTC. */
export function windowNo(now = Date.now(), periodSec = CONFIG.limits.windowSeconds) {
  return Math.floor(now / 1000 / periodSec);
}

function allowanceSpec(key) {
  const a = CONFIG.limits.allowances[key];
  if (!a) throw new Error(`unknown allowance ${key}`);
  return a;
}

/** The most allowance `key` can hold. */
export function allowanceCap(key) {
  const a = allowanceSpec(key);
  return a.refill * a.maxStoredRefills;
}

/** The saved { left, w } of `key`, brought up to `now`: refilled for every period passed since w (up to the cap),
 *  unless the clock is behind. A missing or broken entry starts with one refill's worth. */
function slot(key, now) {
  const a = allowanceSpec(key);
  const w = windowNo(now, a.periodSeconds);
  if (!isPlainObject(S.limits)) S.limits = {};
  let s = S.limits[key];
  if (!isPlainObject(s) || !Number.isInteger(s.left) || s.left < 0 || !Number.isInteger(s.w)) {
    s = S.limits[key] = { left: a.refill, w };
  }
  const cap = allowanceCap(key);
  if (w > s.w && !clockBehind(now)) {
    s.left = Math.min(cap, s.left + a.refill * Math.min(w - s.w, a.maxStoredRefills));
    s.w = w;
  }
  if (s.left > cap) s.left = cap; // a lowered cap in CONFIG
  return s;
}

/** How much of allowance `key` is left now. */
export function allowanceLeft(key, now = Date.now()) {
  return slot(key, now).left;
}

/** Use `n` (a whole number above zero) of allowance `key`. Returns false, using nothing, if not that much is left. */
export function useAllowance(key, n = 1, now = Date.now()) {
  if (!Number.isInteger(n) || n <= 0) return false;
  const s = slot(key, now);
  if (s.left < n) return false;
  s.left -= n;
  return true;
}

/** Milliseconds until allowance `key` next refills (the start of the next period), or 0 when it is full. */
export function refillsInMs(key, now = Date.now()) {
  const a = allowanceSpec(key);
  if (allowanceLeft(key, now) >= allowanceCap(key)) return 0;
  const next = (windowNo(now, a.periodSeconds) + 1) * a.periodSeconds * 1000;
  return Math.max(0, next - now);
}

/** "2h 14m" (or "14m", "under 1m") for a span of milliseconds. */
export function spanText(ms) {
  const min = Math.floor(ms / 60000);
  if (min < 1) return 'under 1m';
  const h = Math.floor(min / 60), m = min % 60;
  return h ? `${h}h ${m}m` : `${m}m`;
}

/** The on-screen line for allowance `key`: "7 of 20 left · refills in 2h 14m" (or "· full"). */
export function allowanceText(key, now = Date.now()) {
  const left = allowanceLeft(key, now), cap = allowanceCap(key);
  const wait = refillsInMs(key, now);
  return `${left} of ${cap} left · ${wait ? `refills in ${spanText(wait)}` : 'full'}`;
}

/** The rule of allowance `key` in words, from CONFIG: "1 every 4 hours, up to 2 saved up" ("1 every 12 hours" when it
 *  holds only one refill). */
export function allowanceRefillText(key) {
  const a = allowanceSpec(key);
  const every = `${a.refill} every ${a.periodSeconds / 3600} hours`;
  return a.maxStoredRefills > 1 ? `${every}, up to ${allowanceCap(key)} saved up` : every;
}
