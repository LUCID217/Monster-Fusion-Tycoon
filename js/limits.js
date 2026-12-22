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
// Brief 079 (review 099 F2): the guard holds for at most CONFIG.clock.holdMaxSec
// of the device clock. The first time the game sees the clock behind, maxSeen
// comes down to now + holdMaxSec, so a clock set a year ahead and put right
// holds a day, not a year. When the hold ends, a window or day stored later
// than maxSeen is stranded and is brought back to now (the device clock is
// accepted). No saved field is added: the hold is kept in maxSeen itself.
// Brief 079 (review 099 F1): a day only moves forward. A local date that sorts
// before the stored one (a time-zone change) starts no new day.
// ============================================================================

import { CONFIG } from './config.js';
import { S } from './state.js';

const isPlainObject = v => v !== null && typeof v === 'object' && !Array.isArray(v);

/** Record that the game has seen time `now` (ms). Called by the tick, on boot, before each save and by every
 *  allowance read. A clock seen behind caps the hold: maxSeen comes down to at most now + CONFIG.clock.holdMaxSec. */
export function noteClock(now = Date.now()) {
  if (!isPlainObject(S.clock) || !Number.isFinite(S.clock.maxSeen)) S.clock = { maxSeen: now };
  else if (now > S.clock.maxSeen) S.clock.maxSeen = now;
  else if (clockBehind(now)) S.clock.maxSeen = Math.min(S.clock.maxSeen, now + CONFIG.clock.holdMaxSec * 1000);
}

/** True when the device clock reads more than the tolerance behind the latest time seen (it was moved back). */
export function clockBehind(now = Date.now()) {
  const seen = isPlainObject(S.clock) ? S.clock.maxSeen : null;
  return Number.isFinite(seen) && now < seen - CONFIG.clock.backwardsToleranceSec * 1000;
}

/** Seconds away since `last` (ms), for offline progress: 0 while the clock reads behind the latest time seen, and counted
 *  from the later of the two, so moving the clock back and forth pays a stretch of time once. One rule for a reload
 *  (save.js) and a hidden tab (main.js); the audit of 22 Dec 2026 found the hidden tab without it. */
export function awaySecondsSince(last, maxSeen, now = Date.now()) {
  if (clockBehind(now)) return 0;
  return Math.max(0, (now - Math.max(last, Number.isFinite(maxSeen) ? maxSeen : 0)) / 1000);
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
  noteClock(now); // so a window is never stored later than maxSeen, except by a hold that has come down
  const w = windowNo(now, a.periodSeconds);
  if (!isPlainObject(S.limits)) S.limits = {};
  let s = S.limits[key];
  if (!isPlainObject(s) || !Number.isInteger(s.left) || s.left < 0 || !Number.isInteger(s.w)) {
    s = S.limits[key] = { left: a.refill, w };
  }
  // Brief 079: the hold is over and the window was stored by a clock later than any the game now accepts: back to
  // now. The window of now counts as a new one, so it refills once here, and the windows after it as usual.
  if (s.w > w && s.w > windowNo(S.clock.maxSeen, a.periodSeconds) && !clockBehind(now)) s.w = w - 1;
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

// The most a local date runs ahead of UTC (UTC+14, Kiritimati): a true constant of the calendar, not a tuning number.
const MAX_ZONE_AHEAD_MS = 14 * 3600 * 1000;

/** True when 'YYYY-MM-DD' `date` (a local date the game stored) is later than any time zone's date at maxSeen: it
 *  was stored by a clock the game no longer accepts (a hold that has come down), or it can't be read. */
function dayStranded(date) {
  const day = typeof date === 'string' ? Date.parse(date) : NaN; // a date-only ISO string parses as UTC midnight
  if (!Number.isFinite(day)) return true;
  const seen = isPlainObject(S.clock) && Number.isFinite(S.clock.maxSeen) ? S.clock.maxSeen : Date.now();
  return day > seen + MAX_ZONE_AHEAD_MS;
}

/**
 * Whether a daily counter stored for local date `stored` may start a new day at local date `today` (brief 079,
 * review 099 F1). One rule for the daily objectives and the Ring's XP fights: a day only moves forward. A first day
 * always starts. Otherwise no new day while the clock is behind (brief 076), nor at a local date that sorts before
 * the stored one (a time-zone change: dailies still turn at the keeper's local midnight, and a keeper who flies
 * west waits for the date to catch up), unless the stored date is stranded by a hold that has come down.
 */
export function dayMayTurn(stored, today, now = Date.now()) {
  noteClock(now); // so a date is never stored later than maxSeen, except by a hold that has come down
  if (!stored) return true;
  if (stored === today || clockBehind(now)) return false;
  return today > stored || dayStranded(stored);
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

/** What a limit line says instead of a refill time while the guard holds (brief 079). */
export const CLOCK_MOVED_BACK = 'your clock moved back';

/** The on-screen line for allowance `key`: "7 of 20 left · refills in 2h 14m" (or "· full"); while the guard holds
 *  and it isn't full, "7 of 20 left · your clock moved back" (brief 079: it won't refill at the time shown). */
export function allowanceText(key, now = Date.now()) {
  const left = allowanceLeft(key, now), cap = allowanceCap(key);
  const wait = refillsInMs(key, now);
  if (wait && clockBehind(now)) return `${left} of ${cap} left · ${CLOCK_MOVED_BACK}`;
  return `${left} of ${cap} left · ${wait ? `refills in ${spanText(wait)}` : 'full'}`;
}


/** The rule of allowance `key` in words, from CONFIG: "1 every 4 hours, up to 2 saved up" ("1 every 12 hours" when it
 *  holds only one refill). */
export function allowanceRefillText(key) {
  const a = allowanceSpec(key);
  const every = `${a.refill} every ${a.periodSeconds / 3600} hours`;
  return a.maxStoredRefills > 1 ? `${every}, up to ${allowanceCap(key)} saved up` : every;
}

/** Fill allowance `key` back up to its cap (a rewarded ad, ADR 0023). */
export function refillAllowance(key, now = Date.now()) {
  slot(key, now).left = allowanceCap(key);
}
