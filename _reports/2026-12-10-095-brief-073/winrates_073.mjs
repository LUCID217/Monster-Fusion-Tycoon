// Brief 073 win-rate table: 4,000 simulated fights per line, commons at level 1 (report 093's set-up, extended
// from report 089's winrates_069.mjs). Usage: node winrates_073.mjs <repo root> [fights]
import { pathToFileURL } from 'node:url';
const root = process.argv[2];
const N = Number(process.argv[3]) || 4000;
const C = await import(pathToFileURL(root + '/js/config.js'));
const { makeBaseCreature } = await import(pathToFileURL(root + '/js/creature.js'));
const Bt = await import(pathToFileURL(root + '/js/battle.js'));
const CB = C.CONFIG.battle;
const T = CB.tap.perActionCap;
const can = (b, id) => !Bt.cantUse(b, 'you', id);
const answerOf = b => b.you.moves.slice(2).find(id => Bt.isAnswer(id));
// Each line: (battle) → [special or null, bar taps].
const lines = {
  nothing: () => [null, 0],
  tapsOnly: () => [null, T],
  only4: b => [can(b, b.you.moves[1]) ? b.you.moves[1] : null, T],
  oldTip: b => [b.you.moves.slice(1).find(id => can(b, id)) ?? null, T],
  answer: b => { const a = answerOf(b); return [b.foe.signal && can(b, a) ? a : null, T]; },
  // Answer signals; with no signal, fire button 4 only if the answer stays affordable afterwards.
  answerPlus4: b => {
    const a = answerOf(b), sp = b.you.moves[1];
    if (b.foe.signal) return [can(b, a) ? a : null, T];
    return [can(b, sp) && b.you.energy - Bt.moveCostOf(b.you.c, sp) >= Bt.moveCostOf(b.you.c, a) ? sp : null, T];
  },
};
export function rate(line, cls = null, n = N) {
  let w = 0, signals = 0, answered = 0;
  for (let s = 1; s <= n; s++) {
    let f = makeBaseCreature({ rarity: 'common', seed: s * 31 });
    if (cls) f = { ...f, cls };
    const b = Bt.startBattle(f, Bt.makeOpponent(f, s), s);
    while (!b.over) {
      if (b.next === 'you') { const [sp, bar] = line(b); if (b.foe.signal) { signals++; if (sp && Bt.isAnswer(sp)) answered++; } Bt.stepBattle(b, sp, bar); }
      else Bt.stepBattle(b);
    }
    if (b.winner === 'you') w++;
  }
  return { pct: 100 * w / n, signals: signals / n, answered: answered / n };
}
const out = {};
for (const k of Object.keys(lines)) out[k] = rate(lines[k]);
for (const cls of C.CLASS_KEYS) out['answer_' + cls] = rate(lines.answer, cls);
for (const cls of C.CLASS_KEYS) out['nothing_' + cls] = rate(lines.nothing, cls);
for (const [k, v] of Object.entries(out)) console.log(`${k.padEnd(18)} ${v.pct.toFixed(1)}%  signals/fight ${v.signals.toFixed(2)} answered ${v.answered.toFixed(2)}`);
process.exit(0);
