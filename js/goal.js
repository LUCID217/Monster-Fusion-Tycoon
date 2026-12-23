// ============================================================================
// goal.js: the Bestiary goal (22 Dec 2026, save v16 `S.target`): one species the keeper hasn't found yet, the best pair
// they own that can make it, or why no pair can yet, and one suggested new species within reach. Pure logic; the
// windows are in ui_goal.js. Every chance comes from fusionOdds() (through childElementOdds()), never a second table.
//
// Speed: which species a pair can make depends only on the parents' element, body and class, so the roster is grouped
// by those three (at most 125 groups) and pairs of groups are read, not pairs of creatures. Answers are kept until
// the roster changes (rosterStamp), and nothing here runs on the tick.
// ============================================================================

import { CONFIG, ELEMENTS, TYPES, CLASSES, CLASS_KEYS, CLASS_RECIPES } from './config.js';
import { S } from './state.js';
import { fusionOdds, childElementOdds, fuseBlock } from './fusion.js';
import { creatureName, pairOfTypes, levelOf } from './creature.js';
import { dexKey, isDexKey, speciesOfKey } from './dex.js';
import { isFavourite, favouriteRevision } from './favourite.js';
import { lessonRank } from './battle.js';

const isFound = key => Object.prototype.hasOwnProperty.call(S.discovered, key);

/** A species' name from its Dex key. */
export function goalName(key) {
  const sp = speciesOfKey(key);
  return sp ? creatureName(sp, sp.pair || null) : '';
}

/** The goal's Dex key while it is still to be found, or null. */
export function currentGoal() { return isDexKey(S.target) && !isFound(S.target) ? S.target : null; }

/** Pin a species as the one goal (replacing any other), or clear it with null. Returns { ok } or { ok: false, why }. */
export function setGoal(key) {
  if (key === null) { S.target = null; return { ok: true }; }
  if (!isDexKey(key)) return { ok: false, why: 'No such species.' };
  if (isFound(key)) return { ok: false, why: 'You have found that one already.' };
  S.target = key;
  return { ok: true };
}

/** Whether fusing this creature away loses anything it earned: XP, a level or trainer lessons. */
export function isTrained(c) { return c.xpTotal > 0 || (levelOf(c) ?? 1) > 1 || lessonRank(c) > 0; }

/** Every species a pair can make, with its chance: { dexKey: p }, adding up to 1. */
export function speciesChances(a, b) {
  const odds = fusionOdds(a, b), pair = pairOfTypes(a.type, b.type), out = {};
  for (const [element, pe] of Object.entries(childElementOdds(a, b, odds))) {
    if (pair) out[dexKey({ element, pair, cls: odds.cls })] = pe;
    else for (const [type, pt] of Object.entries(odds.typeOdds)) out[dexKey({ element, type, cls: odds.cls })] = pe * pt;
  }
  return out;
}

// --- The roster, grouped ----------------------------------------------------------------------------------------

let kept = null; // answers for one roster: { save, stamp, groups, plans: Map, suggestion }
/** Changes whenever a creature arrives or leaves, steps up in rarity, or is locked or unlocked, or a species is found. */
function rosterStamp() {
  const n = S.counters;
  return [Object.keys(S.creatures).length, n.creatureId, n.feeds, n.fusions, n.discoveries, favouriteRevision()].join('|');
}
function answers() {
  const stamp = rosterStamp();
  if (!kept || kept.save !== S || kept.stamp !== stamp) kept = { save: S, stamp, groups: group(c => !fuseBlock(c)), plans: new Map(), suggestion: undefined };
  return kept;
}

/** What a keeper would miss least goes first: untrained, then plainer, then shallower. */
function worth(c) {
  const R = CONFIG.rarity.order;
  return (isTrained(c) ? R.length * 2 : 0) + R.indexOf(c.rarity) + c.tier / (CONFIG.fusion.maxTier + 1);
}
/** The creatures `allowed` lets through, by element, body and class; each group keeps the two that are missed least. */
function group(allowed) {
  const by = new Map();
  for (const c of Object.values(S.creatures)) {
    if (!allowed(c)) continue;
    const k = `${c.element}|${c.type}|${c.cls}`;
    const g = by.get(k) || [];
    g.push({ c, w: worth(c) });
    by.set(k, g);
  }
  return [...by.values()].map(g => g.sort((x, y) => x.w - y.w).slice(0, 2));
}

/** Call fn(a, b, cost) for one pair of every two groups (and of a group with itself), in both parent orders. */
function eachPair(groups, wanted, fn) {
  for (let i = 0; i < groups.length; i++) for (let j = i; j < groups.length; j++) {
    const x = groups[i][0], y = i === j ? groups[i][1] : groups[j][0];
    if (!y || !wanted(x.c, y.c)) continue;
    fn(x.c, y.c, x.w + y.w);
    fn(y.c, x.c, x.w + y.w);
  }
}
const EPS = 1e-9; // two chances this close are the same chance (float noise, not tuning)

function bestPair(sp, key, groups) {
  let best = null;
  const bodies = sp.pair ? (a, b) => pairOfTypes(a.type, b.type) === sp.pair : (a, b) => !pairOfTypes(a.type, b.type);
  eachPair(groups, (a, b) => bodies(a, b) && CLASS_RECIPES[a.cls]?.[b.cls] === sp.cls, (a, b, w) => {
    const p = speciesChances(a, b)[key] || 0;
    if (p > 0 && (!best || p > best.p + EPS || (p > best.p - EPS && w < best.w))) best = { a, b, p, w };
  });
  return best && { aId: best.a.id, bId: best.b.id, p: best.p };
}

/**
 * How to reach a species: { key, sp, found, pair: { aId, bId, p } | null, why }. `pair` is the owned pair with the best
 * real chance (never a favourite or a creature past fusing); with none, `why` says what is missing, in plain words.
 */
export function goalPlan(key) {
  const sp = speciesOfKey(key);
  if (!sp) return null;
  if (isFound(key)) return { key, sp, found: true, pair: null, why: '' };
  const a = answers();
  if (!a.plans.has(key)) {
    const pair = bestPair(sp, key, a.groups);
    a.plans.set(key, { key, sp, found: false, pair, why: pair ? '' : whyNot(sp, key) });
  }
  return a.plans.get(key);
}

const list = words => words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} or ${words[words.length - 1]}`;
/** The class pairs that make `cls`, each once: "Brute with Brute, Guardian with Trickster or Tender with Seer". */
function classPairs(cls) {
  const out = [];
  CLASS_KEYS.forEach((x, i) => CLASS_KEYS.slice(i).forEach(y => {
    if (CLASS_RECIPES[x][y] === cls) out.push(`${CLASSES[x].label} with ${CLASSES[y].label}`);
  }));
  return list(out);
}

function whyNot(sp, key) {
  const all = Object.values(S.creatures);
  const free = all.filter(c => !isFavourite(c));
  if (free.length < all.length && bestPair(sp, key, group(c => !fuseBlock({ ...c, favourite: false })))) {
    return 'You own a pair that can make it, but a favourite is in it. Unlock that favourite first, or raise another parent.';
  }
  if (free.length < 2) return 'You need two creatures that aren\'t favourites to fuse.';
  if (free.some(fuseBlock) && bestPair(sp, key, group(c => !isFavourite(c)))) {
    return `Your only pair for it includes a creature at fusion depth ${CONFIG.fusion.maxTier}, which can't fuse again.`;
  }
  const bodies = sp.pair ? sp.pair.split('_') : [sp.type, sp.type];
  const usable = free.filter(c => !fuseBlock(c));
  const missing = sp.pair ? bodies.filter(t => !usable.some(c => c.type === t))
    : usable.filter(c => c.type === sp.type).length < 2 ? [sp.type] : [];
  const need = sp.pair ? `one ${TYPES[bodies[0]].label} and one ${TYPES[bodies[1]].label}` : `two ${TYPES[sp.type].label} parents`;
  if (missing.length) return `It takes ${need}. You still need: ${missing.map(t => TYPES[t].label).join(' and ')}.`;
  let right = false;
  eachPair(group(c => !fuseBlock(c)), (a, b) => pairOfTypes(a.type, b.type) === (sp.pair || null) && (sp.pair || a.type === sp.type)
    && CLASS_RECIPES[a.cls]?.[b.cls] === sp.cls, () => { right = true; });
  return right ? `Your pairs with the right bodies and classes can't turn out ${ELEMENTS[sp.element].label}. Use at least one ${ELEMENTS[sp.element].label} parent.`
    : `It takes ${need}. Classes that make a ${CLASSES[sp.cls].label}: ${classPairs(sp.cls)}. None of yours match yet.`;
}

/** One new species the keeper can make now: the likeliest from any owned pair, or null. { key, p }. */
export function suggestedGoal() {
  const a = answers();
  if (a.suggestion === undefined) {
    let best = null;
    eachPair(a.groups, () => true, (x, y, w) => {
      for (const [key, p] of Object.entries(speciesChances(x, y))) {
        if (p <= 0 || isFound(key)) continue;
        if (!best || p > best.p + EPS || (p > best.p - EPS && w < best.w)) best = { key, p, w };
      }
    });
    a.suggestion = best && { key: best.key, p: best.p };
  }
  return a.suggestion;
}
