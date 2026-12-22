// Diagnostic only. Synthetic ranks and base bodies, no account progression or save changes.
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
const load = n => import(pathToFileURL(join(process.argv[2], 'review-node', n+'.mjs')));
const {CLASS_KEYS,ELEMENT_CYCLE,CONFIG} = await load('config');
const {makeBaseCreature,grown} = await load('creature');
const {mulberry32} = await load('rng');
const {startBattle,stepBattle,simulateBattle,makeOpponent,movesOf,cantUse,isAnswer} = await load('battle');
console.log('All 25 element/class combinations, 200 draws each. Wins and windows are counts.');
console.log('Level | lesson | rarity | strategy | n | wins | affordable | 2+ affordable | no warning | 80 actions | p50 s | p90 s');
for (const [level,rank,rarity] of [[1,0,'common'],[6,1,'common'],[11,2,'common'],[15,0,'common'],[15,3,'common'],[15,3,'legendary']]) {
  const random = mulberry32(222612);
  const draw = () => Math.floor(random()*2**32);
  const groups = new Map();
  for (const cls of CLASS_KEYS) for (const element of ELEMENT_CYCLE) for (let i=0;i<200;i++) {
    const c = makeBaseCreature({cls,element,rarity,seed:draw()});
    c.level=level;
    if (rank) c.skills=[{id:movesOf(c)[1],rank}];
    const player=grown(c), seed=draw(), rival=makeOpponent(player,seed);
    for (const mode of ['auto','special','both','hold']) {
      const b=startBattle(player,rival,seed);
      const a=b.you.moves.find(isAnswer), e=b.you.moves[1];
      let usable=0, signals=0;
      while (!b.over) {
        let action=null;
        if (b.next==='you') {
          if (b.foe.signal) {
            signals++;
            if (!cantUse(b,'you',a)) {
              usable++;
              if (mode==='both'||mode==='hold') action=a;
            }
          }
          if (!action && (mode==='special'||mode==='both'||(mode==='hold'&&usable>0))
              && !cantUse(b,'you',e)) action=e;
        }
        stepBattle(b,action,0);
      }
      if (i<4) {
        const result=simulateBattle(player,rival,seed,b.taps);
        assert.deepEqual([result.winner,result.you.hp],[b.winner,b.you.hp]);
      }
      if (!groups.has(mode)) groups.set(mode,{n:0,w:0,u:0,m:0,none:0,cap:0,t:[]});
      const x=groups.get(mode);
      x.n++; x.w+=Number(b.winner==='you'); x.u+=Number(usable>0);
      x.m+=Number(usable>1); x.none+=Number(signals===0);
      x.cap+=Number(b.actions===CONFIG.battle.maxActions);
      x.t.push(CONFIG.battle.stepMs*(b.actions+signals)/1000);
    }
  }
  for (const [mode,x] of groups) {
    x.t.sort((a,b)=>a-b);
    console.log([level,rank,rarity,mode,x.n,x.w,x.u,x.m,x.none,x.cap,
      x.t[Math.floor(x.n*.5)].toFixed(2),x.t[Math.floor(x.n*.9)].toFixed(2)].join(' | '));
  }
}
