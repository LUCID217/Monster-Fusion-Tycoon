// ============================================================================
// dex.js — the storybook Dex's species list, and the Dex rebuild that the
// v9 → v10 save step runs once (brief 046, ADR 0013).
//
// Up to save v9 a creature fused from two different bodies (a hybrid: Cloudhorn,
// Griffkit, ...) was filed in the Dex under the body it took after, `element|type|cls`,
// so the 250 hybrid species had no slots of their own. This module lists all 375
// species (per element: 25 base + 50 hybrid) and works out, from what a v9 save
// holds, which hybrids its keeper has made.
//
// rebuildDex() is pure: it reads a save-shaped object and returns a new discovery
// map. applyDexRebuild() is the v9 → v10 step's Dex part (save.js calls it). From
// v10 on, new hybrids are filed under their own key as they are made
// (fusion.js registerDiscovery); nothing here runs again.
// ============================================================================

import {
  CONFIG, ELEMENT_CYCLE, ELEMENTS, TYPE_KEYS, TYPES, CLASS_KEYS, CLASSES, CLASS_RECIPES, HYBRID_FAMILY_NAMES,
} from './config.js';
import { pairOfTypes, creatureName, speciesName, speciesSignature, HYBRID_KEY_PREFIX } from './creature.js';
import { computeChild } from './fusion.js';
import { hashStr } from './rng.js';

// --- Species list -------------------------------------------------------------

/** The hybrid pairs ('avian_beast', ...) in the order CONFIG lists their families. */
export const HYBRID_PAIRS = Object.keys(HYBRID_FAMILY_NAMES);

/** A species' Dex key, for a species that is no creature ({ element, type, cls } or { element, pair, cls }).
 *  Base: 'ember|beast|brute'. Hybrid: 'ember|hybrid:avian_beast|brute'. Built by creature.js speciesSignature(). */
export function dexKey(sp) {
  return speciesSignature(sp, sp.pair || null);
}

/** Whether a Dex key is a hybrid species' key. */
export const isHybridKey = key => String(key).split('|')[1]?.startsWith(HYBRID_KEY_PREFIX) === true;

// Dex key -> its species ({ element, type, cls } or { element, pair, cls }). Made at the first ask.
let speciesByKey = null;
function allSpecies() {
  if (speciesByKey) return speciesByKey;
  speciesByKey = new Map();
  for (const element of ELEMENT_CYCLE) for (const page of DEX_PAGES) for (const row of page.rows) for (const cls of CLASS_KEYS) {
    const sp = { element, ...row, cls };
    speciesByKey.set(dexKey(sp), sp);
  }
  return speciesByKey;
}
/** The species a Dex key names, or null when no species has it (the reverse of dexKey). */
export const speciesOfKey = key => allSpecies().get(key) ?? null;
/** Whether `key` is one of the Dex's species. */
export const isDexKey = key => typeof key === 'string' && allSpecies().has(key);

const PAGE_NUMERALS = ['I', 'II', 'III', 'IV'];

/**
 * One element's Dex pages. Page 1 is the base bodies; the hybrid families follow, as many rows a page
 * as there are body types, so every page is the same grid (rows × classes).
 * Each row is { type } (a base body) or { pair } (a hybrid family).
 */
export const DEX_PAGES = (() => {
  const pages = [{ title: 'Base', rows: TYPE_KEYS.map(type => ({ type })) }];
  for (let i = 0; i < HYBRID_PAIRS.length; i += TYPE_KEYS.length) {
    pages.push({
      title: `Hybrids ${PAGE_NUMERALS[pages.length - 1]}`,
      rows: HYBRID_PAIRS.slice(i, i + TYPE_KEYS.length).map(pair => ({ pair })),
    });
  }
  return pages;
})();

/** Species per element (base + hybrid) and in the whole Dex. */
export const DEX_PER_ELEMENT = DEX_PAGES.reduce((n, p) => n + p.rows.length, 0) * CLASS_KEYS.length;
export const DEX_TOTAL = DEX_PER_ELEMENT * ELEMENT_CYCLE.length;

// --- The Dex rebuild (brief 046; the rule Eugene approved in report 065) ----------

const isSpecies = c => !!c && !!ELEMENTS[c.element] && !!TYPES[c.type] && !!CLASSES[c.cls];
const rarityIdx = c => CONFIG.rarity.order.indexOf(c.rarity);
/** Rarer wins, then the deeper tier: the same rule registerDiscovery() uses for the best specimen. */
const better = (c, best) => rarityIdx(c) > rarityIdx(best) || (c.rarity === best.rarity && (c.tier || 1) > (best.tier || 1));

/** A lineage snapshot as a fusion parent: the dice for element, body, class and rarity never read the
 *  parents' stats, which snapshots don't keep, so any stats do. */
const asParent = s => ({ ...s, stats: s.stats || { power: 1, charm: 1, vitality: 1 }, traits: s.traits || [] });

/** The seed a fusion was sealed with when the lifetime fusion counter stood at n (fusion.js childSeedFor). */
const sealedSeed = (rec, n) => hashStr(`${rec.a.seed}|${rec.b.seed}|${n}`) >>> 0;

/** A fusion made under today's rules. Records from before the 5/5/5 model were remapped by the v4 → v5
 *  migration, which left `legacyName` on their snapshots: their dice were different, so they are never replayed. */
const replayable = rec => !rec.a.legacyName && !rec.b.legacyName;

/** What the two parents and a sealed seed give: the child's element, body, class, rarity and tier. */
function replayChild(rec, seed) {
  try {
    const c = computeChild(asParent(rec.a), asParent(rec.b), seed);
    return isSpecies(c) ? { element: c.element, type: c.type, cls: c.cls, rarity: c.rarity, tier: c.tier, seed } : null;
  } catch { return null; }
}

/**
 * Work out the children the save no longer holds (fused, then SOLD: the ledger keeps a fusion's parents,
 * not its child). The child's seed came from its parents' seeds and the fusion counter, so when the counter
 * can be pinned the fusion can be replayed exactly. It is pinned from the children the save still knows:
 * each one's seed says which count it was sealed at, and a sold child sits between its neighbours.
 * A replay is used only if (a) replaying every known child gives that child back (the fusion rules have not
 * changed since), and (b) every count the sold child could have had gives the same answer.
 * Fills f.child for the ones it can prove; the rest stay null.
 * The search is bounded by CONFIG.save.dexReplayBudget seeds tried: a save whose fusion counter is far from
 * its ledger (a hand-edited counter) must not hold the game up at boot. Out of budget counts as "can't prove".
 */
function replaySoldChildren(fusions, save, old) {
  const total = Math.max(Math.floor(Number(save.counters?.fusions)) || 0, 0);
  // Counts that could have sealed a ledger fusion: the pending fusion took the last one.
  const lastFree = total - 1 - (save.pendingFusion ? 1 : 0);
  let budget = CONFIG.save.dexReplayBudget;
  let guess = 0;
  for (const f of fusions) {
    f.n = null;
    if (!f.child || !Number.isInteger(f.child.seed) || !replayable(f.rec)) continue;
    for (let k = 0; k < total; k++) { // try the expected count first, then the rest
      if (--budget < 0) return false;
      const n = (guess + k) % total;
      if (sealedSeed(f.rec, n) === f.child.seed) { f.n = n; guess = n + 1; break; }
    }
    if (f.n === null) continue; // not sealed by a counted fusion (a dev-kit spawn): says nothing either way
    const again = replayChild(f.rec, f.child.seed);
    if (!again || again.element !== f.child.element || again.type !== f.child.type
      || again.cls !== f.child.cls || again.rarity !== f.child.rarity) return false; // rules changed: trust no replay
  }
  for (let i = 0; i < fusions.length; i++) {
    if (fusions[i].child || !replayable(fusions[i].rec)) continue;
    // The run of sold children this one sits in, between two pinned neighbours.
    let from = i, to = i;
    while (from > 0 && fusions[from - 1].n === null) from--;
    while (to < fusions.length - 1 && fusions[to + 1].n === null) to++;
    const lo = from > 0 ? fusions[from - 1].n + 1 : 0;
    const hi = to < fusions.length - 1 ? fusions[to + 1].n - 1 : lastFree;
    const sold = fusions.slice(from, to + 1).filter(f => !f.child);
    const slack = (hi - lo + 1) - sold.length; // counts in the gap that no sold child used
    if (slack < 0 || slack >= budget) continue;
    budget -= slack + 1;
    const first = lo + sold.indexOf(fusions[i]);
    // Compared as they come (report 067 F3): the first candidate that disagrees ends the search.
    let answer = null, same = true;
    for (let n = first; n <= first + slack && same; n++) {
      const c = replayChild(fusions[i].rec, sealedSeed(fusions[i].rec, n));
      if (!c || !old[dexKey(c)]) continue; // every creature made was logged under its base key
      if (!answer) answer = c;
      else if (dexKey(c) !== dexKey(answer) || c.rarity !== answer.rarity) same = false;
    }
    if (answer && same) { fusions[i].child = answer; fusions[i].replayed = true; }
  }
  return true;
}

/**
 * The Dex rebuild: the Dex a v9 save would have had if hybrids had always had their own slots.
 * Reads only: owned creatures, the pending fusion's parents, the lineage ledger, the discovery log and the
 * fusion counter. Returns a NEW map (the save is not changed) and what it could and could not prove:
 *   discovered  the new map: base keys as today, plus 'element|hybrid:<pair>|cls' keys
 *   moved       base keys only hybrids ever filled and no base creature in the save proves: gone from the new map
 *               (back to undiscovered)
 *   shared      base keys both a base creature and a hybrid filled: kept, with the hybrids' sightings taken off
 *               (at least 1 while a base creature of that species is still in the save)
 *   unsure      base keys kept because a sold hybrid that could not be replayed may be all that filled them
 *   lost        fusion ids of sold hybrids whose element could not be proved (no hybrid slot credited)
 *   replayed    fusion ids of sold children recovered by replaying their sealed seed
 *   already     true when the map had hybrid keys already and was left alone
 */
export function rebuildDex(save) {
  const old = save.discovered || {};
  const lineage = save.lineage || {};
  // A map that already holds hybrid keys has been rebuilt: taking the hybrids off its base slots again would
  // un-discover them, so it is returned as it is.
  if (Object.keys(old).some(isHybridKey)) {
    return { discovered: old, moved: [], shared: [], unsure: [], lost: [], replayed: [], replayTrusted: true, already: true,
      hybridCount: Object.keys(old).filter(isHybridKey).length };
  }

  // Every creature the save still describes, by id: owned first, then the den's waiting parents, then the
  // parent snapshots in the ledger (a hybrid that was fused away is its own child's parent).
  const known = new Map();
  const see = c => { if (isSpecies(c) && c.id != null && !known.has(c.id)) known.set(c.id, c); };
  Object.values(save.creatures || {}).forEach(see);
  see(save.pendingFusion?.parentSnapshotA);
  see(save.pendingFusion?.parentSnapshotB);
  for (const rec of Object.values(lineage)) { see(rec?.a); see(rec?.b); }

  // Every fusion, in the order it happened (the ledger is append-only, so its own order).
  const fusions = Object.entries(lineage).filter(([, rec]) => rec && isSpecies(rec.a) && isSpecies(rec.b))
    .map(([id, rec]) => ({ id, rec, pair: pairOfTypes(rec.a.type, rec.b.type), child: known.get(id) || null, replayed: false }));
  const replayTrusted = replaySoldChildren(fusions, save, old);

  const hybrids = {};       // new hybrid key -> entry
  const hits = {};          // base key -> hybrids filed there today
  const maybe = {};         // base key -> sold hybrids that MAY have been filed there
  const hybridIds = new Set();
  const hybridSeeds = {};   // base key -> seeds of the hybrids filed there
  const lost = [];
  for (const f of fusions) {
    if (!f.pair) continue;
    hybridIds.add(f.id);
    const c = f.child;
    if (!c) {
      // Sold, and no proof of its element or body: only its class is certain (the class recipe has no dice).
      lost.push(f.id);
      const cls = CLASS_RECIPES[f.rec.a.cls]?.[f.rec.b.cls] || f.rec.a.cls;
      for (const element of ELEMENT_CYCLE) for (const type of [f.rec.a.type, f.rec.b.type]) {
        const key = dexKey({ element, type, cls });
        maybe[key] = (maybe[key] || 0) + 1;
      }
      continue;
    }
    const baseKey = dexKey(c), key = dexKey({ ...c, pair: f.pair });
    hits[baseKey] = (hits[baseKey] || 0) + 1;
    (hybridSeeds[baseKey] = hybridSeeds[baseKey] || new Set()).add(c.seed);
    const at = Number.isFinite(f.rec.at) ? f.rec.at : null;
    const e = hybrids[key];
    if (!e) {
      hybrids[key] = {
        name: creatureName(c, f.pair), element: c.element, type: c.type, cls: c.cls, pair: f.pair,
        rarity: c.rarity, seed: c.seed, tier: c.tier || 1, firstAt: at, count: 1,
      };
    } else {
      e.count++;
      if (at !== null && (e.firstAt === null || at < e.firstAt)) e.firstAt = at;
      if (better(c, e)) { e.rarity = c.rarity; e.tier = c.tier || 1; e.seed = c.seed; e.type = c.type; }
    }
  }

  // Base creatures the save still describes, by base key (for a slot whose best specimen was a hybrid).
  const baseKnown = {};
  for (const c of known.values()) {
    if (hybridIds.has(c.id)) continue;
    const key = dexKey(c);
    if (!baseKnown[key] || better(c, baseKnown[key])) baseKnown[key] = c;
  }

  const discovered = {}, moved = [], shared = [], unsure = [];
  for (const [key, e] of Object.entries(old)) {
    const h = hits[key] || 0;
    const count = Number.isFinite(e?.count) ? e.count : null;
    if (count === null || !h) { // nothing to take off (or a count that can't be read: never guess)
      discovered[key] = e;
      if (count !== null && maybe[key] && count - maybe[key] <= 0) unsure.push(key);
      continue;
    }
    // A base creature the save still holds is proof whatever the counts say (report 067 F2: in a save from
    // before the 5/5/5 model a hybrid's sighting can sit in another slot than the hybrid). Only a slot with no
    // such creature, that only hybrids ever filled, goes back to undiscovered.
    const proof = baseKnown[key];
    if (count - h <= 0 && !proof) { moved.push(key); continue; }
    const next = { ...e, name: speciesName(e), count: Math.max(count - h, 1) };
    if (hybridSeeds[key].has(e.seed)) {
      // The best specimen on record was a hybrid: show the best base one the save still describes, or,
      // if every base one was sold, the plainest (its real rarity is not recorded anywhere).
      const b = proof;
      next.rarity = b ? b.rarity : CONFIG.rarity.order[0];
      next.tier = b ? (b.tier || 1) : 1;
      if (b) next.seed = b.seed;
    }
    discovered[key] = next;
    shared.push(key);
    if (maybe[key] && count - h - maybe[key] <= 0) unsure.push(key);
  }
  Object.assign(discovered, hybrids);
  return {
    discovered, moved, shared, unsure, lost,
    replayed: fusions.filter(f => f.replayed).map(f => f.id),
    replayTrusted, already: false,
    hybridCount: Object.keys(hybrids).length,
  };
}

/**
 * The Dex part of the v9 → v10 save step (brief 046, ADR 0013). Changes `save` in place:
 *   dexV9       the v9 discovery log, kept whole as its own copy (so a later version can run a corrected rule)
 *   discovered  the rebuilt Dex (rebuildDex)
 * If the rebuild throws on a strange save, the Dex stays as it was (hybrids start empty) and the save is
 * marked `dexRebuild: 'retry'` for a later version: a rebuild fault must never make a save unreadable.
 * `rebuild` is passed in only by the test of that path. Returns what the rebuild found, or null.
 */
export function applyDexRebuild(save, rebuild = rebuildDex) {
  const v9 = save.discovered !== null && typeof save.discovered === 'object' && !Array.isArray(save.discovered) ? save.discovered : {};
  save.dexV9 = JSON.parse(JSON.stringify(v9)); // its own copy: the live Dex entries keep counting, this never changes
  try {
    const found = rebuild({ ...save, discovered: v9 });
    save.discovered = found.discovered;
    return found;
  } catch (e) {
    save.discovered = v9;
    save.dexRebuild = 'retry';
    console.warn(`MFT: the Dex rebuild failed (${e && e.message}); hybrids start empty, the v9 Dex is kept in dexV9`);
    return null;
  }
}
