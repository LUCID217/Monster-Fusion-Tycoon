// ============================================================================
// wallet.js — the one place currencies change (brief 076, report 093 Part 1 e).
// Every coin, essence and relic a keeper gains or pays goes through grant() or
// spend() here, with a reason. A test fails if any other game module writes
// S.resources. Amounts must be whole and above zero: a negative, zero,
// fractional or NaN amount is refused and changes nothing.
// The one exception is upkeep, which bills fractions of a coin every second:
// drainUpkeep() takes what it can and floors the purse at 0 (no debt).
// ============================================================================

import { CONFIG } from './config.js';
import { S } from './state.js';

export const CURRENCIES = ['coins', 'essence', 'relics'];

/** True for an amount grant() and spend() accept: a whole number above zero. */
export function validAmount(n) {
  return Number.isInteger(n) && n > 0;
}

// The last few changes with their reasons, this page load only (never saved): what a "where did my relics go?"
// question, a purchase grant or a test reads.
const LOG_SIZE = 50;
const log = [];
function note(currency, amount, reason) {
  log.push({ currency, amount, reason: String(reason), at: Date.now() });
  if (log.length > LOG_SIZE) log.shift();
}
/** The recent currency changes, oldest first: [{ currency, amount (+ gained, − paid), reason, at }]. */
export function walletLog() { return log.slice(); }

/** Add `amount` of `currency`. Returns false (changing nothing) for an unknown currency or a bad amount. */
export function grant(currency, amount, reason) {
  if (!CURRENCIES.includes(currency) || !validAmount(amount)) return false;
  S.resources[currency] += amount;
  note(currency, amount, reason);
  return true;
}

/** Pay `amount` of `currency`. Returns false (changing nothing) if it can't be covered or the amount is bad. */
export function spend(currency, amount, reason) {
  if (!CURRENCIES.includes(currency) || !validAmount(amount)) return false;
  if (S.resources[currency] < amount) return false;
  S.resources[currency] -= amount;
  note(currency, -amount, reason);
  return true;
}

/** Coins the menagerie earned (selling, collecting, Ring wins): a grant that also counts toward coinsEarned. */
export function earnCoins(amount, reason) {
  if (!grant('coins', amount, reason)) return false;
  S.counters.coinsEarned += amount;
  return true;
}

/** True if a { coins?, essence?, relics? } cost is valid and covered. A part of 0 (or left out) costs nothing. */
export function canAfford(cost) {
  return CURRENCIES.every(k => {
    const n = cost[k] === undefined ? 0 : cost[k];
    return n === 0 || (validAmount(n) && n <= S.resources[k]);
  });
}

/** Pay a { coins?, essence?, relics? } cost, all or nothing, through spend(). A cost of all zeros (a free egg or the
 *  tutorial's free fusion) is paid by paying nothing. Returns false (changing nothing) if any part can't be paid. */
export function spendCost(cost, reason) {
  if (!canAfford(cost)) return false;
  for (const k of CURRENCIES) if (cost[k]) spend(k, cost[k], reason);
  return true;
}

/** Upkeep: take up to `amount` coins (fractions allowed), never below 0. Returns what was taken. */
export function drainUpkeep(amount) {
  if (!Number.isFinite(amount) || amount <= 0) return 0;
  const taken = Math.min(S.resources.coins, amount);
  S.resources.coins -= taken;
  return taken;
}

/** Cinder's farewell gift: pays CONFIG.tutorial.farewellGiftCoins once per save.
 *  Returns true if it paid just now (false if it was already given). */
export function payFarewellGift() {
  if (S.tutorial.giftGiven) return false;
  S.tutorial.giftGiven = true;
  grant('coins', CONFIG.tutorial.farewellGiftCoins, 'farewell gift');
  return true;
}
