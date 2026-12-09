// Brief 070: the charge test's pattern, counted at caps 40, 30 and 25 (CONFIG changed in memory only).
// node charge_070.mjs <repo or a js/ copy>. Boost-ignored mutation: copy js/, in battle.js startBattle set 'tapMult: 1', run on the copy (0/120 at every cap).
import { pathToFileURL } from 'node:url';
const root = process.argv[2];
const C = await import(pathToFileURL(root + '/js/config.js'));
const { makeBaseCreature } = await import(pathToFileURL(root + '/js/creature.js'));
const Bt = await import(pathToFileURL(root + '/js/battle.js'));
const CB = C.CONFIG.battle;
const boosts = [null, { charge: 'tapX3' }, { charge: 'tapX5' }, { charge: 'tapX10' }];
const smart = b => b.you.moves.slice(1).filter(id => !Bt.cantUse(b, 'you', id)).sort((x, y) => CB.moves[y].cost - CB.moves[x].cost)[0] ?? null;
const run = (f, rv, s, boost) => { const b = Bt.startBattle(f, rv, s, boost); while (!b.over) { const me = b.next === 'you'; Bt.stepBattle(b, me ? smart(b) : null, me ? 1 + ((b.you.actions * 3 + s) % 3) : 0); } return JSON.stringify({ w: b.winner, a: b.actions, log: b.log }); };
for (const cap of [40, 30, 25]) { CB.tap.energyCapPerAction = cap; let n = 0;
  for (let s = 1; s <= 120; s++) { const f = makeBaseCreature({ rarity: C.CONFIG.rarity.order[s % 6], seed: s * 977 }); const rv = Bt.makeOpponent(f, s);
    if (run(f, rv, s, boosts[s % 4]) !== run(f, rv, s, boosts[(s + 1) % 4])) n++; }
  console.log(`cap ${cap}: ${n}/120`); }
process.exit(0);
