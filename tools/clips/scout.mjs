// ============================================================================
// tools/clips/scout.mjs: which parents to film (calm week, 15 Dec).
//
//   node tools/clips/scout.mjs --src <folder with the live game's js/> --keeper main.json --seed 1 [--out picks.json]
//
// A fusion's outcome is sealed by its two parents and how many fusions came before (the game's fusion.js), so the
// game's own code can say what any pair in a keeper save will make. This looks through the pairs for a week of
// different fusions: single ones and chains of two or three with the rarity rising to the last. Nothing is changed
// or forced: the capture fuses the pair in the live game and stops if the game makes anything else.
// chance: how likely a run of rarities at least this good was, from the game's own odds (for the hand-off).
// ============================================================================

import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { args, rngFrom, rarityRank } from './lib.mjs';

const a = args();
const mod = f => import(pathToFileURL(join(resolve(a.src), 'js', f)).href);
const { setState } = await mod('state.js');
const { computeChild, childSeedFor, canFuse, fusionOdds, accentElementFor } = await mod('fusion.js');
const { speciesSignature, pairOfTypes, displayName, speciesName, creatureName } = await mod('creature.js');
void accentElementFor; void speciesName; void displayName;

const save = JSON.parse(readFileSync(a.keeper, 'utf8'));
setState(save);
const rng = rngFrom(`scout:${a.seed ?? 1}`);
const roster = Object.values(save.creatures).sort((x, y) => y.bornAt - x.bornAt);
const nameOf = c => c.name;
const rank = c => rarityRank(c.rarity);

/** The week's shapes, hardest first: rounds and the rarity each reveal must have. */
const WANT = [
  { key: 'chain3-a', rar: [['uncommon', 'rare'], ['rare', 'epic'], ['legendary']] },
  { key: 'chain3-b', rar: [['uncommon', 'rare'], ['rare', 'epic'], ['legendary']] },
  { key: 'chain3-c', rar: [['common', 'uncommon'], ['uncommon', 'rare'], ['epic']] },
  { key: 'chain2-a', rar: [['rare'], ['epic']] },
  { key: 'chain2-b', rar: [['uncommon'], ['rare']] },
  { key: 'chain2-c', rar: [['uncommon', 'rare'], ['epic']] },
  { key: 'single-a', rar: [['rare']] },
  { key: 'single-b', rar: [['uncommon']] },
  { key: 'dexfill', rar: [['uncommon', 'rare']], base: true },
];

const usedIds = new Set(), usedSpecies = new Set(), finalEls = {}, finalPairs = {};
const isNewSig = (sig, seen) => !save.discovered[sig] && !seen.has(sig);
const sigOf = (child, p, q) => speciesSignature(child, pairOfTypes(p.type, q.type));
const atLeast = (p, q, r) => { const o = fusionOdds(p, q).rarityOdds; return Object.entries(o).filter(([k]) => rarityRank(k) >= rarityRank(r)).reduce((n, [, v]) => n + v, 0); };
const base0 = save.counters.fusions;
const roll = (p, q, n) => { save.counters.fusions = base0 + n; const c = computeChild(p, q, childSeedFor(p, q)); c.level = 1; return c; };

function tryRun(want, pool) {
  const pickOne = list => list[Math.floor(rng.next() * list.length)];
  let cur = pickOne(pool), left = pool.filter(c => c !== cur);
  const rounds = [], seen = new Set();
  for (let k = 0; k < want.rar.length; k++) {
    // look through every partner, in a seeded order, for one that gives the wanted step
    const opts = rng.shuffle(left);
    let got = null;
    for (const q of opts) {
      if (nameOf(q) === nameOf(cur) || (want.base ? q.type !== cur.type : q.type === cur.type && rng.next() < 0.7)) continue;
      if (!canFuse(cur, q).ok) continue;
      const child = roll(cur, q, k);
      if (!want.rar[k].includes(child.rarity)) continue;
      if (k && rank(child) <= rank(rounds[k - 1].c)) continue;
      const sig = sigOf(child, cur, q);
      if (!isNewSig(sig, seen) || usedSpecies.has(sig)) continue;
      got = { p: cur, q, c: child, sig, odds: atLeast(cur, q, child.rarity) };
      break;
    }
    if (!got) return null;
    seen.add(got.sig); rounds.push(got);
    left = left.filter(c => c !== got.q);
    cur = got.c;
  }
  return rounds;
}

// --keep <picks.json> --keep-keys a,b: these picks stay as they were (already filmed); their creatures are not used again.
const out = {};
for (const key of a.keep ? String(a['keep-keys']).split(',') : []) {
  const k = out[key] = JSON.parse(readFileSync(a.keep, 'utf8'))[key];
  k.rounds[0].at.forEach(i => usedIds.add(roster[i].id));
  usedSpecies.add(k.final.sig); finalEls[k.final.element] = (finalEls[k.final.element] ?? 0) + 1;
}
for (const want of WANT) {
  if (out[want.key]) continue;
  let best = null;
  for (let i = 0; i < 40_000 && !(i > 4_000 && best); i++) {
    const pool = roster.filter(c => !usedIds.has(c.id));
    const r = tryRun(want, pool);
    if (!r) continue;
    const c = r[r.length - 1].c, pair = [r[0].p.type, r[0].q.type].sort().join('+');
    const els = new Set(r.flatMap(x => [x.p.element, x.q.element, x.c.element])).size, types = new Set(r.flatMap(x => [x.p.type, x.q.type])).size;
    const score = -4 * (finalEls[c.element] ?? 0) - 2 * (finalPairs[pair] ?? 0) + els + types - 2 * (new Set(r.flatMap(x => [x.p, x.q]).map(x => nameOf(x).split(' ')[0])).size < r.length + 1);
    if (!best || score > best.score) best = { score, r };
  }
  if (!best) { console.log(`${want.key}: nothing found`); continue; }
  const r = best.r;
  let list = [...roster];
  out[want.key] = {
    chance: r.reduce((n, x) => n * x.odds, 1),
    final: { element: r[r.length - 1].c.element, sig: r[r.length - 1].sig, type: r[r.length - 1].c.type, cls: r[r.length - 1].c.cls },
    rounds: r.map(x => {
      const at = [list.indexOf(x.p), list.indexOf(x.q)];
      const row = { at, parents: [creatureNameOf(x.p), creatureNameOf(x.q)], elements: [x.p.element, x.q.element], types: [x.p.type, x.q.type], child: { name: creatureNameOf(x.c), rarity: x.c.rarity, element: x.c.element, mutated: !!x.c.mutated }, odds: +x.odds.toFixed(4) };
      list = [x.c, ...list.filter(c => c !== x.p && c !== x.q)];
      return row;
    }),
  };
  for (const x of r) { usedIds.add(x.p.id); usedIds.add(x.q.id); usedSpecies.add(x.sig); }
  const c = r[r.length - 1].c, pair = [r[0].p.type, r[0].q.type].sort().join('+');
  finalEls[c.element] = (finalEls[c.element] ?? 0) + 1; finalPairs[pair] = (finalPairs[pair] ?? 0) + 1;
  console.log(`${want.key} (1 in ${Math.round(1 / out[want.key].chance)}): ${out[want.key].rounds.map(x => `${x.parents.join(' + ')} → ${x.child.name} (${x.child.element} ${x.child.rarity}${x.child.mutated ? ', mutation' : ''})`).join('  |  ')}`);
}
function creatureNameOf(c) { return c.name ?? creatureName(c); }
if (a.out) writeFileSync(a.out, JSON.stringify(out, null, 1));
