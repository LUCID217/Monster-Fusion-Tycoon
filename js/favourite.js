// ============================================================================
// favourite.js: the favourite lock (22 Dec 2026, save v16 `creature.favourite`). Free. A favourite can't be sold,
// used as a fusion parent or fed to another creature; it can still be fed, trained, moved and spar. The rule is
// enforced where those things happen (economy.sellCreature, fusion.canFuse, feeding.cantFeedWith), not on screens.
// ============================================================================

import { S } from './state.js';

/** The message every refusal gives. */
export const FAVOURITE_WHY = 'That\'s a favourite, so it can\'t be sold, fused or fed to another. Tap the star in its window to unlock it.';

/** Whether a creature is locked as a favourite. */
export function isFavourite(c) { return c?.favourite === true; }

let revision = 0;
/** Goes up each time a favourite is locked or unlocked (goal.js keeps its answers while it stays the same). */
export function favouriteRevision() { return revision; }

/** Lock or unlock an owned creature. Returns { ok } or { ok: false, why }. */
export function setFavourite(id, on) {
  const c = S.creatures[id];
  if (!c) return { ok: false, why: 'That creature is gone.' };
  c.favourite = on === true;
  revision++;
  return { ok: true };
}
