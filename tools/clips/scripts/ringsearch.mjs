// finds a rival seed + plan: a win that turns. Uses the game's own rules (startBattle/stepBattle) in the page.
import { SCENES, keeper } from './scenes.mjs';
SCENES.__s = { ms: 100, prep: async T => { await keeper(T); console.log(JSON.stringify(await T.ev(async () => {
  const { S } = await import('/js/state.js'), B = await import('/js/battle.js'), Cr = await import('/js/creature.js'), { CONFIG } = await import('/js/config.js'), U = await import('/js/ui_battle.js');
  const out = [];
  for (const [el, cls] of [['ember', 'brute'], ['frost', 'seer'], ['grove', 'trickster'], ['tide', 'seer'], ['stone', 'guardian']]) {
    const c = Object.values(S.creatures).find(x => x.element === el && x.cls === cls && x.tier > 1); if (!c) { out.push(el + ' none'); continue; } c.level = 12;
    const you = Cr.grown(c), [counter, other, special] = U.actionsOf(you);
    for (let seed = 1; seed < 2500; seed++) for (const mode of ['cs', 'c', 'late']) {
      const rival = B.makeOpponent(you, seed), b = B.startBattle(you, rival, seed), plan = {}; let ms = 0, low = 1, maxHit = 0, last = 0, crit = 0, lastMove = '', lead = 0;
      while (!b.over) {
        let tap = null; const warn = b.next === 'you' && !!b.foe.signal; ms += warn ? CONFIG.battle.warningMs : CONFIG.battle.stepMs;
        if (b.next === 'you') {
          if (warn && !B.cantUse(b, 'you', counter)) tap = counter;
          else if (!warn && !B.cantUse(b, 'you', special) && (mode === 'cs' || b.foe.status.vulnerable || (mode === 'late' && b.you.hp / b.you.maxHp < .4))) tap = special;
          if (tap) plan[b.you.actions] = tap;
        }
        const side = b.next, evs = B.stepBattle(b, tap); last = 0;
        for (const e of evs) { if (e.kind === 'move') lastMove = e.side + ':' + e.move; if (e.kind === 'damage' && e.side === 'foe') { const h = e.hp ?? e.amount; last = Math.max(last, h); if (e.crit && b.over) crit = 1; } }
        low = Math.min(low, b.you.hp / b.you.maxHp); lead = Math.max(lead, b.foe.hp / b.foe.maxHp - b.you.hp / b.you.maxHp);
      }
      if (b.winner !== 'you' || !b.counters || ms > 24000 || low > .4 || !lastMove.endsWith(special)) continue;
      out.push({ score: +(last / rival.stats.vitality + lead * 3 + crit - ms / 12000 + (1 - low)).toFixed(2), el, cls, seed, mode, plan, ms, low: +low.toFixed(2), lead: +lead.toFixed(2), last, crit, counters: b.counters, foe: [rival.name, rival.element, rival.type, rival.cls], n: b.actions });
    }
  }
  return out.filter(x => typeof x === 'string' || x.score).sort((a, b) => (b.score || 99) - (a.score || 99)).slice(0, 14);
}), null, 0).replace(/\},\{/g, '},\n{')); } };
process.argv[2] = '__s'; await import('./scout.mjs');
