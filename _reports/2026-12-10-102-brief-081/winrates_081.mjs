// Brief 081 win-rate table: report 095's winrates_073.mjs plus a spam line per class (press the class answer move
// whenever it's affordable, signal or not, with the same taps). 4,000 simulated fights a line, commons at level 1.
// Usage: node winrates_081.mjs <repo root> [fights] ['{"moves.cleanse.healPct":0.22}'  (CONFIG.battle overrides, for tuning)]
import { pathToFileURL } from 'node:url';
const root = process.argv[2];
const N = Number(process.argv[3]) || 4000;
const C = await import(pathToFileURL(root + '/js/config.js'));
const { makeBaseCreature } = await import(pathToFileURL(root + '/js/creature.js'));
const Bt = await import(pathToFileURL(root + '/js/battle.js'));
const CB = C.CONFIG.battle;
for (const [path, v] of Object.entries(JSON.parse(process.argv[4] || '{}'))) {
  const keys = path.split('.'); let o = CB; for (const k of keys.slice(0, -1)) o = o[k]; o[keys.at(-1)] = v;
}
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
  // Brief 081: the class answer whenever it's affordable, signal or not.
  spam: b => { const a = answerOf(b); return [can(b, a) ? a : null, T]; },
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
for (const k of ['nothing', 'tapsOnly', 'only4', 'oldTip', 'answer', 'spam', 'answerPlus4']) out[k] = rate(lines[k]);
for (const cls of C.CLASS_KEYS) { out['answer_' + cls] = rate(lines.answer, cls); out['spam_' + cls] = rate(lines.spam, cls); }
for (const [k, v] of Object.entries(out)) console.log(`${k.padEnd(18)} ${v.pct.toFixed(1)}%  signals/fight ${v.signals.toFixed(2)} answered ${v.answered.toFixed(2)}`);
const p = k => out[k].pct, fails = [];
if (p('nothing') < 38 || p('nothing') > 46) fails.push('nothing');
if (Math.abs(p('tapsOnly') - p('nothing')) > 5) fails.push('tapsOnly');
if (p('only4') > 65) fails.push('only4');
if (p('answer') < 75 || p('answer') < p('only4') + 10) fails.push('answer');
for (const cls of C.CLASS_KEYS) {
  if (p('answer_' + cls) < p('nothing') + 10) fails.push('answer_' + cls);
  if (p('answer_' + cls) < p('spam_' + cls) + 5) fails.push(`spam_${cls} (gap ${(p('answer_' + cls) - p('spam_' + cls)).toFixed(1)})`);
}
console.log('MISSES:', fails.length ? fails.join(', ') : 'none');
process.exit(0);
