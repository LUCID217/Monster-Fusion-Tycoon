// ============================================================================
// netlify/store/catalogues.mjs — the server-side list of games the studio store sells for, and the limits shared by
// all of them. A request naming any other game id is refused. Add a game: one file in games/, one line in GAMES, and
// its origins in config.mjs (docs/store.md).
// ============================================================================

import { ITEMS as MFT } from './games/mft.mjs';

export const CURRENCY = 'aud';

/** game id -> its catalogue (items). */
export const GAMES = Object.freeze({
  mft: Object.freeze({ items: MFT }),
});

/** Design section 7: a monthly cap per ACCOUNT across every studio game (A$100), counted in Australia's month. */
export const LIMITS = Object.freeze({
  monthlyCapCents: 10000,
  capTimeZone: 'Australia/Sydney',
  // A checkout still open counts toward the cap until it expires (Stripe's shortest expiry is 30 minutes).
  checkoutExpiresMinutes: 30,
  // Review 097 F1: the store keeps listing grants already claimed for this long, so a save that lost one applies it
  // again, once (the game's own record decides).
  claimedWindowDays: 90,
});

export function gameById(id) {
  return typeof id === 'string' && Object.prototype.hasOwnProperty.call(GAMES, id) ? GAMES[id] : null;
}

export function itemById(game, id) {
  const g = gameById(game);
  return g && typeof id === 'string' ? g.items.find(i => i.id === id) || null : null;
}
