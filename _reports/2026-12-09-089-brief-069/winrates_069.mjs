// 300 scripted rare fights (report 087's set-up): specials fired when ready, bar taps per action, optional charge.
import { pathToFileURL } from 'node:url';
const root = process.argv[2];
const C = await import(pathToFileURL(root + '/js/config.js'));
const { makeBaseCreature } = await import(pathToFileURL(root + '/js/creature.js'));
const Bt = await import(pathToFileURL(root + '/js/battle.js'));
const CB = C.CONFIG.battle;
const smart = b => b.you.moves.slice(1).filter(id => !Bt.cantUse(b, 'you', id)).sort((x, y) => CB.moves[y].cost - CB.moves[x].cost)[0] ?? null;
const play = (f, rival, s, bar, boost) => {
  const b = Bt.startBattle(f, rival, s, boost);
  while (!b.over) Bt.stepBattle(b, b.next === 'you' ? smart(b) : null, b.next === 'you' ? bar : 0);
  return b.winner === 'you' ? 1 : 0;
};
const rows = [['no taps', 0, null], ['2 taps', 2, null], ['4 taps', 4, null], ['4 taps + x3', 4, { charge: 'tapX3' }], ['4 taps + x5', 4, { charge: 'tapX5' }], ['4 taps + x10', 4, { charge: 'tapX10' }]];
for (const [name, bar, boost] of rows) {
  let w = 0;
  for (let s = 1; s <= 300; s++) { const f = makeBaseCreature({ rarity: 'rare', seed: s * 31 }); w += play(f, Bt.makeOpponent(f, s), s, bar, boost); }
  console.log(`${name}\t${w}\t${Math.round(w / 3)}%`);
}
process.exit(0);
