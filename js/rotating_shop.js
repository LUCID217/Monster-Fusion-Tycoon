// ============================================================================
// rotating_shop.js — the rotating monster shop (brief 087, design store-and-ads section 4, ADR 0016).
// Rotation r = the 4-hour window number (windowNo(), from UTC), so every keeper sees the same stock at the same
// moment. The 125 base species are dealt out in a seeded shuffle per cycle (mulberry32(hashStr('shop-cycle-' + k)),
// rng.js), CONFIG.shop.rotating.slots a rotation: position p = r × slots + slot is entry p mod 125 of cycle
// floor(p / 125). Every species once per cycle; never a hybrid (a hybrid's key comes from a true lineage record,
// ADR 0013). The swap rule: a new cycle's first entries are never any of the old cycle's last entries, so nothing
// shows twice in one rotation or in two rotations in a row (the head is fixed with a swap from the middle of the
// cycle, so a cycle's tail is always its raw shuffle and no cycle depends on more than the one before it).
// A copy is common, tier 1, level 1, seeded from (r, slot, copy index): shopCopy() makes the copy the shop shows
// and the one a buy hands over, so what the keeper sees is what they get. Paid through spend() only; logged in the
// Dex like a hatch, with no discovery essence. The clock guard (limits.js) holds: while the clock is behind, the
// shop shows the last rotation it saw and sells nothing; a rotation's bought counts are kept, never reset by going
// back and forward.
// ============================================================================

import { CONFIG, ELEMENT_CYCLE, TYPE_KEYS, CLASS_KEYS, BODY_ENABLED } from './config.js';
import { S } from './state.js';
import { spend } from './wallet.js';
import { windowNo, noteClock, clockBehind } from './limits.js';
import { makeBaseCreature, speciesName } from './creature.js';
import { registerDiscovery } from './fusion.js';
import { mulberry32, hashStr } from './rng.js';

/** The 125 base species as { key, element, type, cls }, in a fixed order (element, body type, class). */
export const BASE_SPECIES = ELEMENT_CYCLE.flatMap(element => TYPE_KEYS.flatMap(type => CLASS_KEYS.map(cls =>
  ({ key: `${element}|${type}|${cls}`, element, type, cls }))));

const N = BASE_SPECIES.length;
// How many entries at each end of a cycle the swap rule keeps apart: two positions share a rotation or sit in
// rotations next to each other when they are less than 2 × slots apart.
const edge = () => 2 * CONFIG.shop.rotating.slots - 1;

/** Cycle k's raw seeded shuffle: indexes into BASE_SPECIES (Fisher-Yates with the game's RNG). */
function rawCycle(k) {
  const rng = mulberry32(hashStr('shop-cycle-' + k));
  const order = BASE_SPECIES.map((_, i) => i);
  for (let i = N - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const t = order[i]; order[i] = order[j]; order[j] = t;
  }
  return order;
}

const cycleCache = new Map();
/** Cycle k's order after the swap rule (cached: a few cycles cover any screen). */
export function cycleOrder(k) {
  if (cycleCache.has(k)) return cycleCache.get(k);
  const order = rawCycle(k);
  const e = edge();
  const prevTail = new Set(rawCycle(k - 1).slice(N - e)); // the tail is never swapped, so the raw one is the real one
  for (let i = 0; i < e; i++) {
    if (!prevTail.has(order[i])) continue;
    for (let j = e; j < N - e; j++) { // from the middle: never the head already fixed, never the tail
      if (!prevTail.has(order[j])) { const t = order[i]; order[i] = order[j]; order[j] = t; break; }
    }
  }
  if (cycleCache.size > 16) cycleCache.clear();
  cycleCache.set(k, order);
  return order;
}

/** The base species in `slot` of rotation `r` (depends on r only: the same for every keeper). */
export function slotSpecies(r, slot) {
  const p = r * CONFIG.shop.rotating.slots + slot;
  const k = Math.floor(p / N);
  return BASE_SPECIES[cycleOrder(k)[p - k * N]];
}

/** The species of every slot in rotation `r`. */
export function rotationStock(r) {
  return Array.from({ length: CONFIG.shop.rotating.slots }, (_, slot) => slotSpecies(r, slot));
}

/** The seed of copy `copyIndex` of `slot` in rotation `r`. */
export function copySeed(r, slot, copyIndex) {
  return hashStr(`shop|${r}|${slot}|${copyIndex}`);
}

/** The copy the shop shows and sells as copy `copyIndex` of `slot` in rotation `r`: one function for both. */
export function shopCopy(r, slot, copyIndex) {
  const sp = slotSpecies(r, slot);
  return makeBaseCreature({ element: sp.element, type: sp.type, cls: sp.cls, rarity: CONFIG.shop.rotating.rarity, seed: copySeed(r, slot, copyIndex) });
}

const isPlainObject = v => v !== null && typeof v === 'object' && !Array.isArray(v);

/**
 * The rotation the shop is on at `now`, brought up to date: { r, behind }. A later window starts a new rotation
 * (no copies bought yet). While the clock is behind (the guard), the shop stays on the last rotation it saw and
 * `behind` is true: it sells nothing. A rotation stored by a clock the guard no longer accepts (its hold has come
 * down, brief 079) comes back to now. A broken `S.shop` starts again at now.
 */
export function shopRotation(now = Date.now()) {
  noteClock(now);
  const w = windowNo(now);
  const slots = CONFIG.shop.rotating.slots;
  const sh = S.shop;
  if (!isPlainObject(sh) || !Number.isInteger(sh.r) || !Array.isArray(sh.bought) || sh.bought.length !== slots
    || !sh.bought.every(n => Number.isInteger(n) && n >= 0)) {
    S.shop = { r: w, bought: new Array(slots).fill(0) };
  }
  const behind = clockBehind(now);
  if (!behind && (w > S.shop.r || (S.shop.r > w && S.shop.r > windowNo(S.clock.maxSeen)))) {
    S.shop = { r: w, bought: new Array(slots).fill(0) };
  }
  return { r: S.shop.r, behind };
}

/** What a slot offers now: { species, name, copy (the next copy, or null when sold out), bought, left }. */
export function slotOffer(slot, now = Date.now()) {
  const { r } = shopRotation(now);
  const bought = S.shop.bought[slot];
  const left = Math.max(0, CONFIG.shop.rotating.copiesPerRotation - bought);
  const species = slotSpecies(r, slot);
  return { species, name: speciesName(species), copy: left > 0 ? shopCopy(r, slot, bought) : null, bought, left, r };
}

/** The price of one copy in `currency` ('coins' or 'essence'). */
export function copyPrice(currency) {
  return currency === 'coins' ? CONFIG.shop.rotating.copyCoins : CONFIG.shop.rotating.copyEssence;
}

/** Why copy of `slot` can't be bought with `currency` right now (null = it can). */
export function cantBuy(slot, currency, now = Date.now()) {
  if (!Number.isInteger(slot) || slot < 0 || slot >= CONFIG.shop.rotating.slots) return 'No such shelf.';
  if (currency !== 'coins' && currency !== 'essence') return 'Coins or essence only.';
  const { behind } = shopRotation(now);
  if (behind) return 'Your clock moved back: the shop sells again when it catches up.';
  const offer = slotOffer(slot, now);
  if (offer.left <= 0) return `Sold out: ${CONFIG.shop.rotating.copiesPerRotation} a rotation. New stock soon.`;
  if (BODY_ENABLED[offer.species.type] === false) return 'Not for sale.';
  if (S.resources[currency] < copyPrice(currency)) return currency === 'coins' ? 'Not enough coins.' : 'Not enough essence.';
  return null;
}

/**
 * Buy the next copy of `slot` with `currency` ('coins' or 'essence'). It joins the reserve pen and is logged in
 * the Dex like a hatch, with no discovery essence. Returns { ok, creature, isNew } or { ok:false, why }.
 */
export function buyShopCopy(slot, currency, now = Date.now()) {
  const why = cantBuy(slot, currency, now);
  if (why) return { ok: false, why };
  const { r } = shopRotation(now);
  const c = shopCopy(r, slot, S.shop.bought[slot]);
  if (!spend(currency, copyPrice(currency), 'shop copy')) return { ok: false, why: 'Not enough to pay.' };
  S.shop.bought[slot]++;
  S.creatures[c.id] = c;
  const isNew = registerDiscovery(c, { bounty: false });
  return { ok: true, creature: c, isNew };
}

/** Milliseconds from `now` to the start of rotation `r`. */
export function msUntilRotation(r, now = Date.now()) {
  return r * CONFIG.limits.windowSeconds * 1000 - now;
}

/** The next CONFIG.shop.rotating.scheduleRotations rotations after the current one: [{ r, startsAt, stock }]. */
export function shopSchedule(now = Date.now()) {
  const { r } = shopRotation(now);
  return Array.from({ length: CONFIG.shop.rotating.scheduleRotations }, (_, i) => ({
    r: r + 1 + i, startsAt: (r + 1 + i) * CONFIG.limits.windowSeconds * 1000, stock: rotationStock(r + 1 + i),
  }));
}

/** When base species `key` ('element|type|cls') is next in the shop, from the current rotation on: { r, slot,
 *  now: true when it is on sale this rotation, startsAt }, or null for a key that is no base species. */
export function whenNext(key, now = Date.now()) {
  const idx = BASE_SPECIES.findIndex(s => s.key === key);
  if (idx < 0) return null;
  const { r } = shopRotation(now);
  const slots = CONFIG.shop.rotating.slots;
  const from = r * slots;
  // Every species is in every cycle, so the next one is at most two cycles of positions away.
  for (let p = from; p < from + 2 * N + slots; p++) {
    const k = Math.floor(p / N);
    if (cycleOrder(k)[p - k * N] === idx) {
      const at = Math.floor(p / slots);
      return { r: at, slot: p - at * slots, now: at === r, startsAt: at * CONFIG.limits.windowSeconds * 1000 };
    }
  }
  return null;
}
