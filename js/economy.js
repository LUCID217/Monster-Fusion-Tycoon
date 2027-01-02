// ============================================================================
// economy.js — the tycoon heart: habitats, happiness, passive revenue,
// maintenance drain, upgrades, expansion, offline progress.
//
// Design intent (see CONFIG.economy):
//  - Creatures only earn while placed in a habitat, and only if happy enough.
//  - Maintenance is charged ALWAYS (even for miserable or reserve creatures),
//    so high-rarity monsters are a genuine liability when mismanaged.
//  - Economy v14 (brief A): each habitat (island) has a CHEST that fills at its
//    net rate (earnings − upkeep) up to a size set by its Keeper level. Upkeep
//    comes out of the chest, never the purse. The keeper taps Collect (never
//    capped), or the island's Keeper banks it all as it comes in while the
//    game is open (ADR 0024). Away time fills chests only.
// ============================================================================

import { CONFIG } from './config.js';
import { S, session, creaturesInHabitat, reserveCreatures, habitatCapacity, ownedCreatureCount } from './state.js';
import { earnCoins, grant, spendCost } from './wallet.js';
import { useAllowance, windowNo, clockBehind, noteClock } from './limits.js';
import { baseRevenuePerSec, maintenancePerSec, grownStats } from './creature.js';
import { ownMults, auraOn } from './traits.js';
import { isFavourite, FAVOURITE_WHY } from './favourite.js';
const CL = CONFIG.classes;

const E = CONFIG.economy;
const H = CONFIG.habitats;

let habitatIdCounter = 1;

// --- Habitats ----------------------------------------------------------------

const BIOME_NAMES = {
  meadow: 'Meadow Pen', ember: 'Ember Ridge', stone: 'Stone Hollow', frost: 'Frost Hollow',
  tide: 'Tidal Cove', grove: 'Verdant Grove',
};

/** Display name for a biome (also used when migrating old habitats). */
export function biomeName(biome) { return BIOME_NAMES[biome] || biome; }

export function makeHabitat(biome) {
  const id = `h${habitatIdCounter++}`;
  // fixture: v11, used from build C. v14 chest: keeper level, pool (coins in the chest), kW/kBanked (the Keeper's
  // window and what it moved in it), tendW (the window last tended, or null).
  return { id, biome, level: 1, decorations: 0, name: BIOME_NAMES[biome] || biome, fixture: null,
    keeper: 0, pool: 0, kW: windowNo(), kBanked: 0, tendW: null };
}

/** Called once on new game: the starter habitat. */
export function ensureStarterHabitat() {
  if (S.habitatOrder.length > 0) {
    // Re-sync the id counter after a load so new ids never collide.
    for (const id of S.habitatOrder) {
      const n = parseInt(id.slice(1), 10);
      if (!Number.isNaN(n)) habitatIdCounter = Math.max(habitatIdCounter, n + 1);
    }
    return;
  }
  const h = makeHabitat('meadow');
  S.habitats[h.id] = h;
  S.habitatOrder.push(h.id);
}

/** Cost of the NEXT new habitat (exponential expansion wall). */
export function nextHabitatCost() {
  const owned = S.habitatOrder.length;
  return Math.round(H.newHabitatBaseCost * Math.pow(H.newHabitatCostGrowth, owned - 1));
}

export function buyHabitat(biome) {
  if (S.habitatOrder.length >= H.maxHabitats) return { ok: false, why: 'Menagerie is at maximum size.' };
  const cost = { coins: nextHabitatCost() };
  if (!spendCost(cost, 'new habitat')) return { ok: false, why: 'Not enough coins.' };
  const h = makeHabitat(biome);
  S.habitats[h.id] = h;
  S.habitatOrder.push(h.id);
  S.counters.habitatsBuilt++;
  return { ok: true, habitat: h };
}

export function upgradeCost(h) {
  return Math.round(H.upgradeBaseCost * Math.pow(H.upgradeCostGrowth, h.level - 1));
}

export function upgradeHabitat(h) {
  if (h.level >= H.maxLevel) return { ok: false, why: 'Already at max level.' };
  if (!spendCost({ coins: upgradeCost(h) }, 'habitat upgrade')) return { ok: false, why: 'Not enough coins.' };
  h.level++;
  S.counters.habitatUpgrades++;
  return { ok: true };
}

/** Convert a habitat's biome (keeps level/decorations). Cost scales with level. */
export function rebiomeCost(h) {
  return H.rebiomeCostPerLevel * h.level;
}

export function rebiomeHabitat(h, biome) {
  if (!H.biomes.includes(biome)) return { ok: false, why: 'Unknown biome.' };
  if (biome === h.biome) return { ok: false, why: 'Already that biome.' };
  if (!spendCost({ coins: rebiomeCost(h) }, 'habitat biome')) return { ok: false, why: 'Not enough coins.' };
  h.biome = biome;
  h.name = BIOME_NAMES[biome] || biome;
  return { ok: true };
}

export function addDecoration(h) {
  if (h.decorations >= H.maxDecorations) return { ok: false, why: 'No decoration slots left.' };
  if (!spendCost({ coins: H.decorationCost }, 'decoration')) return { ok: false, why: 'Not enough coins.' };
  h.decorations++;
  return { ok: true };
}

/** Habitat revenue multiplier from its upgrade level. */
export function habitatQualityMult(h) {
  return H.baseQualityMult + (h.level - 1) * H.qualityPerLevel;
}

/** Sanctuary biomes (meadow): residents bill no upkeep; exotics earn less. */
export function isSanctuary(h) {
  return H.sanctuaryBiomes.includes(h?.biome);
}

/** True when this creature currently lives in a sanctuary habitat. */
export function inSanctuary(c) {
  return c.habitatId !== null && isSanctuary(S.habitats[c.habitatId]);
}

/** True while this creature is fighting in the Sparring Ring (brief 006). */
export function inSparringRing(c) {
  return !!S.battle?.active && S.battle.active.creatureId === c.id;
}

/** Is this rarity "exotic" (rare and above — the ones with real upkeep)? */
export function isExotic(c) {
  return CONFIG.rarity.order.indexOf(c.rarity) >= CONFIG.rarity.order.indexOf(H.exoticMinRarity);
}

/**
 * Themed exhibit: 2+ residents who ALL share the same element earn a
 * habitat-wide revenue bonus. Rewards curated placement over dumping.
 * Returns the shared element key, or null.
 */
export function themedExhibitElement(habitatId) {
  const residents = creaturesInHabitat(habitatId);
  if (residents.length < 2) return null;
  const el = residents[0].element;
  return residents.every(c => c.element === el) ? el : null;
}

// --- Class effects that depend on placement ----------------------------------

/** Guardian happiness: +N to every resident (itself included) per Guardian
 *  living in the habitat. Returns { amount, count }. */
export function guardianHappiness(c) {
  if (c.habitatId === null) return { amount: 0, count: 0 };
  const count = creaturesInHabitat(c.habitatId).filter(m => m.cls === 'guardian').length;
  return { amount: count * CL.guardian.habitatHappiness, count };
}

/** Tender upkeep multiplier on c: own Tender discount, plus each OTHER
 *  Tender in the same habitat trims c's upkeep a little. */
export function tenderMaintMult(c) {
  let m = c.cls === 'tender' ? CL.tender.ownMaintMult : 1;
  if (c.habitatId !== null) {
    for (const mate of creaturesInHabitat(c.habitatId)) {
      if (mate.id !== c.id && mate.cls === 'tender') m *= CL.tender.habitatMaintMult;
    }
  }
  return m;
}

/** Coins received for selling/retiring a creature (rarity + tier scaled). */
export function sellValue(c) {
  return E.sellValueByRarity[c.rarity] + E.sellValuePerTier * (c.tier - 1);
}

export function sellCreature(c) {
  if (!S.creatures[c.id]) return { ok: false, why: 'Already gone.' };
  if (isFavourite(S.creatures[c.id])) return { ok: false, why: FAVOURITE_WHY };
  // Mercy-rule guard: selling down to the free-egg threshold would let a
  // keeper farm free eggs for coins, so the last creatures can't be sold.
  if (ownedCreatureCount() <= CONFIG.shop.mercyMinCreatures) {
    return { ok: false, why: `You need at least ${CONFIG.shop.mercyMinCreatures + 1} creatures to sell one.` };
  }
  const value = sellValue(c);
  delete S.creatures[c.id];
  earnCoins(value, 'sold a creature');
  return { ok: true, value };
}

/** Move a creature into a habitat (or null → reserve). Enforces capacity. */
export function placeCreature(creature, habitatId) {
  if (habitatId !== null) {
    const h = S.habitats[habitatId];
    if (!h) return { ok: false, why: 'No such habitat.' };
    if (creaturesInHabitat(habitatId).length >= habitatCapacity(h)) {
      return { ok: false, why: `${h.name} is full.` };
    }
  }
  creature.habitatId = habitatId;
  return { ok: true };
}

/** Auto-place: rarest first (they cost upkeep even in reserve), each into an
 *  element-matching habitat if one has room, otherwise any open slot. Returns how many moved. */
export function placeReserve() {
  let moved = 0;
  const ord = CONFIG.rarity.order;
  const queue = reserveCreatures().sort((a, b) => ord.indexOf(b.rarity) - ord.indexOf(a.rarity));
  for (const c of queue) {
    const open = S.habitatOrder
      .map(hid => S.habitats[hid])
      .filter(h => creaturesInHabitat(h.id).length < habitatCapacity(h));
    const match = open.find(h => c.element === h.biome);
    const target = match || open[0];
    if (target && placeCreature(c, target.id).ok) moved++;
  }
  return moved;
}

// --- Happiness ---------------------------------------------------------------

/**
 * Happiness breakdown — the explainable version. Returns
 * { total, parts: [[label, amount], …] } where parts list every contributor.
 * This is the single source of truth; happinessOf() just takes the total.
 * Reserve creatures pin to 0 (they're in a holding pen, not an exhibit).
 */
export function happinessBreakdown(c) {
  if (c.habitatId === null || !S.habitats[c.habitatId]) {
    return { total: 0, parts: [['In reserve pen — not on exhibit', 0]] };
  }
  const h = S.habitats[c.habitatId];
  const parts = [['Base contentment', E.happinessBase]];
  parts.push(c.element === h.biome
    ? [`Biome match (${h.biome})`, E.happinessElementMatch]
    : [`No biome match (wants ${c.element})`, 0]);
  parts.push(['Charm', Math.round(grownStats(c).charm * E.happinessCharmFactor)]); // a level adds charm (brief 058)
  if (h.decorations) parts.push([`Decorations ×${h.decorations}`, h.decorations * E.happinessDecorPer]);
  if (S.upgrades.groundskeeper) parts.push(['Groundskeeper', CONFIG.shop.groundskeeperHappiness]);
  const fill = creaturesInHabitat(c.habitatId).length / habitatCapacity(h);
  const start = E.happinessCrowdStartsAt;
  const crowd = Math.round(E.happinessCrowdPenalty * Math.max(0, (fill - start) / (1 - start)));
  if (crowd) parts.push(['Crowded habitat', -crowd]);
  const guard = guardianHappiness(c);
  if (guard.amount) parts.push([`Guardian${guard.count > 1 ? 's' : ''} on watch ×${guard.count}`, guard.amount]);
  const aura = auraOn(c).happiness;
  if (aura) parts.push(['Habitat-mates’ auras', aura]);
  const own = ownMults(c).happiness;
  if (own) parts.push(['Own trait (biome bonus)', own]);
  if (tendedNow(h)) parts.push(['Tended this window', E.tend.happiness]);
  const total = Math.max(0, Math.min(100, Math.round(parts.reduce((s, [, v]) => s + v, 0))));
  return { total, parts };
}

/** Happiness 0..100 (see happinessBreakdown for the why). */
export function happinessOf(c) {
  return happinessBreakdown(c).total;
}

// --- Happiness bands (economy v14) -----------------------------------------------

/** 'grumpy' | 'content' | 'joyful' for a happiness value. */
export function bandOf(hp) {
  const B = E.bands;
  return hp < B.grumpyBelow ? 'grumpy' : hp >= B.joyfulAt ? 'joyful' : 'content';
}

/** The earnings multiplier of a band. */
export function bandMult(band) {
  const B = E.bands;
  return band === 'grumpy' ? B.grumpyMult : band === 'joyful' ? B.joyfulMult : B.contentMult;
}

export const BAND_LABEL = { grumpy: '😠 Grumpy', content: '🙂 Content', joyful: '😄 Joyful' };

// --- Per-creature net income (also used by UI to show the balance sheet) -----

/** Coins/sec this creature earns: rate × band × level × class × traits (own and habitat-mates' auras), × themed
 *  exhibit, × the Meadow's cut for exotics. 0 in reserve or while sparring. Shown per minute on screen. */
export function revenuePerSec(c) {
  if (c.habitatId === null || !S.habitats[c.habitatId]) return 0;
  if (inSparringRing(c)) return 0; // fighting in the Sparring Ring: earns nothing until it's back
  const themed = themedExhibitElement(c.habitatId) ? 1 + H.themedExhibitBonus : 1;
  // Sanctuaries can't showcase exotics — rare+ earn only a fraction there.
  const sanctuaryMult = inSanctuary(c) && isExotic(c) ? H.sanctuaryExoticRevenueMult : 1;
  return baseRevenuePerSec(c)
    * bandMult(bandOf(happinessOf(c)))
    * themed
    * sanctuaryMult
    * ownMults(c).revenue
    * auraOn(c).revenueMult;
}

/** Coins/sec upkeep after trait multipliers (Ravenous, Frugal…), billed to the creature's island chest.
 *  Nothing in a sanctuary (the meadow feeds its own) or in the reserve pen (no island to bill). */
export function upkeepPerSec(c) {
  if (c.habitatId === null || !S.habitats[c.habitatId]) return 0;
  if (inSanctuary(c)) return 0;
  return maintenancePerSec(c) * ownMults(c).maint * tenderMaintMult(c);
}

/** Full breakdown for the UI: { revenue, maintenance, net } per second. */
export function incomeBreakdown(c) {
  const revenue = revenuePerSec(c);
  const maintenance = upkeepPerSec(c);
  return { revenue, maintenance, net: revenue - maintenance };
}

/**
 * Money doctor: if this creature is costing the player, return a short
 * human-readable diagnosis (string) — else null. Drives the menagerie advisor.
 */
export function moneyIssueOf(c) {
  const { revenue, maintenance, net } = incomeBreakdown(c);
  if (c.habitatId === null) return null; // the reserve pen earns nothing and eats nothing
  const hb = happinessBreakdown(c);
  if (net < 0) {
    return `eats more than it earns (${perMin(revenue)}/min earned vs ${perMin(maintenance)}/min upkeep from its island's chest): try a matching biome, decorations, Tend, a ${H.sanctuaryBiomes[0]} (upkeep-free), or sell it`;
  }
  if (bandOf(hb.total) === 'grumpy') {
    const worst = hb.parts.filter(([, v]) => v < 0).sort((a, b) => a[1] - b[1])[0];
    const missing = hb.parts.find(([label]) => label.startsWith('No biome match'));
    const cause = worst ? worst[0].toLowerCase() : (missing ? missing[0].toLowerCase() : 'low happiness');
    return `is Grumpy (happiness ${hb.total}, under ${E.bands.grumpyBelow}): earns ×${E.bands.grumpyMult} — main cause: ${cause}`;
  }
  return null;
}

/** Coins per minute, whole, for display. */
export function perMin(perSec) { return Math.round(perSec * 60); }

/** Menagerie-wide totals per second. */
export function totalPerSec() {
  let revenue = 0, maintenance = 0;
  for (const c of Object.values(S.creatures)) {
    revenue += revenuePerSec(c);
    maintenance += upkeepPerSec(c);
  }
  return { revenue, maintenance, net: revenue - maintenance };
}

// --- Island chests, Keepers and Tend (economy v14) -------------------------------

const isNum = v => typeof v === 'number' && Number.isFinite(v);

/** Make sure a habitat carries every chest field (a hand-edited or partial save can't break the tick). */
export function chestFields(h) {
  if (!Number.isInteger(h.keeper) || h.keeper < 0) h.keeper = 0;
  if (h.keeper > E.chestByKeeper.length - 1) h.keeper = E.chestByKeeper.length - 1;
  if (!isNum(h.pool) || h.pool < 0) h.pool = 0;
  if (!Number.isInteger(h.kW)) h.kW = windowNo();
  if (!isNum(h.kBanked) || h.kBanked < 0) h.kBanked = 0;
  if (h.tendW !== null && !Number.isInteger(h.tendW)) h.tendW = null;
  return h;
}

/** An island's { revenue, maintenance, net } per second (its residents summed). */
export function habitatPerSec(h) {
  let revenue = 0, maintenance = 0;
  for (const c of creaturesInHabitat(h.id)) {
    revenue += revenuePerSec(c);
    maintenance += upkeepPerSec(c);
  }
  return { revenue, maintenance, net: revenue - maintenance };
}

/** An island's happiness: its residents' average (0 when empty), and its band. */
export function habitatHappiness(h) {
  const res = creaturesInHabitat(h.id);
  const avg = res.length ? Math.round(res.reduce((s, c) => s + happinessOf(c), 0) / res.length) : 0;
  return { avg, band: res.length ? bandOf(avg) : 'content' };
}

/** Coins a full chest holds: by Keeper level, +25% on a Joyful island. */
export function chestCap(h) {
  const base = E.chestByKeeper[Math.min(h.keeper | 0, E.chestByKeeper.length - 1)];
  return Math.round(base * (habitatHappiness(h).band === 'joyful' ? 1 + E.bands.joyfulChestBonus : 1));
}

/** The current 4-hour window for a stored window number `stored`, with the moved-clock rules of limits.js: a clock
 *  behind starts no new window; a window stored later than maxSeen after the hold came down is stranded (brought
 *  back to now). Returns { w, fresh }: `fresh` when a new window has started since `stored`. */
function windowFor(stored, now) {
  noteClock(now);
  const w = windowNo(now);
  if (!Number.isInteger(stored)) return { w, fresh: true };
  if (clockBehind(now)) return { w: stored, fresh: false };
  if (stored > w && stored > windowNo(S.clock.maxSeen)) return { w, fresh: true }; // stranded
  return { w, fresh: w > stored };
}

/** Count what this Keeper banked, by 4-hour window (kBanked is a record now, not a limit). */
function noteBanked(h, coins, now) {
  const { w, fresh } = windowFor(h.kW, now);
  if (fresh) { h.kW = w; h.kBanked = 0; }
  h.kBanked += coins;
}

/** True while the island is tended (it was tended in the current window). */
export function tendedNow(h, now = Date.now()) {
  if (!h || !Number.isInteger(h.tendW)) return false;
  return h.tendW === windowNo(now) && !clockBehind(now);
}

/** Can the island be tended now? A Tend in a window the clock has since moved back from still counts. */
export function canTend(h, now = Date.now()) {
  if (!h) return false;
  if (!Number.isInteger(h.tendW)) return true;
  const { fresh } = windowFor(h.tendW, now);
  return fresh;
}

/** Tend an island: +happiness to its residents for the rest of the window, + pool XP. Once per island per window. */
export function tendHabitat(h, now = Date.now()) {
  if (!h || !S.habitats[h.id]) return { ok: false, why: 'No such island.' };
  if (!canTend(h, now)) return { ok: false, why: 'Already tended: come back next window.' };
  if (!creaturesInHabitat(h.id).length) return { ok: false, why: 'Nobody lives here to tend yet.' };
  h.tendW = windowNo(now);
  S.xpPool = (Number.isFinite(S.xpPool) ? S.xpPool : 0) + E.tend.poolXp;
  return { ok: true, happiness: E.tend.happiness, xp: E.tend.poolXp };
}

/** The cost of the next Keeper level on this island, or null at the top. */
export function keeperNextCost(h) {
  const next = (h.keeper | 0) + 1;
  return next < E.keeperCost.length ? E.keeperCost[next] : null;
}

/** True once the first Keeper is for hire (lifetime manual collects). */
export function keeperUnlocked() {
  return (S.counters[E.keeperUnlock.counter] || 0) >= E.keeperUnlock.at;
}

/** Hire or raise this island's Keeper one level. */
export function buyKeeper(h) {
  if (!h || !S.habitats[h.id]) return { ok: false, why: 'No such island.' };
  chestFields(h);
  const cost = keeperNextCost(h);
  if (!cost) return { ok: false, why: 'This Keeper is at the top level.' };
  if (!keeperUnlocked()) return { ok: false, why: `Locked: collect ${E.keeperUnlock.at} times first.` };
  if (!spendCost(cost, `keeper level ${h.keeper + 1}`)) return { ok: false, why: 'Not enough resources.' };
  h.keeper++;
  return { ok: true, level: h.keeper };
}

// --- Coins that wait for the keeper's tap (Eugene, report 126 E2: no) -------------
// Whatever a chest holds when the page loads (away time included) waits for the keeper's own tap: the Keeper banks
// only what the chest gains while the game is open. Kept in state.js `session` for this page load only (no save
// field): after a reload, what is in the chest waits again.
const held = session.heldForTap; // habitat id -> whole coins waiting for a tap
/** Call once on boot, after offline progress: every chest's current coins wait for a tap. */
export function holdChestsForTap() {
  held.clear();
  for (const hid of S.habitatOrder) if (S.habitats[hid]) held.set(hid, Math.floor(S.habitats[hid].pool || 0));
}
/** Coins in this chest waiting for the keeper's tap (the Keeper leaves them). */
export function heldForTap(h) { return h ? Math.min(held.get(h.id) || 0, Math.floor(h.pool || 0)) : 0; }

// --- The tick ----------------------------------------------------------------

/**
 * Advance the economy by dt seconds. Each island's chest fills at its net rate (upkeep comes out of the chest,
 * floored at 0, never the purse) and stops when full. With `keepers` (the game is open), each island's Keeper moves
 * whole coins from its chest to the purse, with no limit (Eugene, 23 Dec 2026). Away time passes keepers false.
 * Returns the coins the chests gained in total (after upkeep).
 */
export function economyTick(dt, { keepers = true, now = Date.now() } = {}) {
  let gained = 0;
  if (!(dt > 0)) return 0;
  for (const hid of S.habitatOrder) {
    const h = S.habitats[hid];
    if (!h) continue;
    chestFields(h);
    const before = h.pool;
    const cap = chestCap(h);
    const perSec = habitatPerSec(h).net, net = isNum(perSec) ? perSec : 0; // a damaged monster never empties a chest
    // A chest already over its cap (a Joyful island turned Content) keeps what it holds but gains no more.
    h.pool = Math.max(0, net >= 0 ? Math.max(before, Math.min(cap, before + net * dt)) : before + net * dt);
    gained += h.pool - before;
    if (held.has(hid)) held.set(hid, heldForTap(h)); // upkeep may have eaten into what waits
    if (keepers && h.keeper >= 1 && h.pool - heldForTap(h) >= 1) {
      const move = Math.floor(h.pool - heldForTap(h));
      if (move >= 1) {
        h.pool -= move;
        noteBanked(h, move, now);
        earnCoins(move, 'keeper');
      }
    }
  }
  return gained;
}

/** Coins waiting in all chests. */
export function chestsTotal() {
  return S.habitatOrder.reduce((s, hid) => s + (S.habitats[hid] && isNum(S.habitats[hid].pool) ? S.habitats[hid].pool : 0), 0);
}

/** Collect one island's chest by hand (never capped): its whole coins → the purse. */
export function collectHabitat(h, { essence = true } = {}) {
  if (!h || !S.habitats[h.id]) return 0;
  chestFields(h);
  const amount = Math.floor(h.pool);
  if (amount <= 0) return 0;
  h.pool -= amount;
  held.delete(h.id);
  earnCoins(amount, 'collect');
  if (essence) countCollect();
  return amount;
}

function countCollect() {
  if (useAllowance('collectEssence', E.essenceTricklePerCollect)) grant('essence', E.essenceTricklePerCollect, 'collect');
  S.counters.collects++;
}

/**
 * Collect every chest by hand (the Menagerie's main Collect button). One press counts as one collect: it pays the
 * essence trickle once while the 4-hour collectEssence allowance lasts (report 093 F2). Returns the coins collected.
 */
export function collectRevenue() {
  let total = 0;
  for (const hid of S.habitatOrder) total += collectHabitat(S.habitats[hid], { essence: false });
  if (total > 0) countCollect();
  return total;
}

/** Offline progress: away time (capped at offlineCapSeconds) fills chests only: no Keeper, nothing to the purse.
 *  Returns { seconds, earned, capSeconds, full: [island names whose chest is full], chests: [{ name, pool, cap }] }. */
export function applyOfflineProgress(elapsedSec) {
  const dt = Math.min(elapsedSec, E.offlineCapSeconds);
  if (!(dt > 1)) return null;
  const earned = economyTick(dt, { keepers: false });
  const chests = S.habitatOrder.map(hid => S.habitats[hid]).filter(Boolean)
    .map(h => ({ id: h.id, name: h.name, pool: Math.floor(h.pool), cap: chestCap(h) }));
  return {
    seconds: dt,
    away: elapsedSec,
    earned: Math.max(0, earned),
    drained: 0,
    full: chests.filter(c => c.pool >= c.cap).map(c => c.name),
    chests,
  };
}
