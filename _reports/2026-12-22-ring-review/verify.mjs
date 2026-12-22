// Run through reproduce.py --test. No packages or network required.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';

const root = process.argv[2];
const load = (version, name) => import(pathToFileURL(join(root, version + '-node', name + '.mjs')));
const {mirrorInRing} = await load('review', 'ring_facing');
const {sprites} = JSON.parse(readFileSync(new URL('order.json', import.meta.url)));
const counts = [0, 0, 0, 0];
for (const id of sprites) counts[Number(mirrorInRing(id,'you')) + 2 * Number(mirrorInRing(id,'foe'))]++;
assert.equal(new Set(sprites).size,625);
assert.deepEqual(counts,[3,484,138,0]);
assert.equal(mirrorInRing('crawler_tender_baby_ember','you'),true);
assert.equal(mirrorInRing('crawler_guardian_baby_grove','foe'),false);
assert.equal(mirrorInRing('wyrm_brute_baby_ember','you'),false);
assert.equal(mirrorInRing('crawler_brute_baby_grove','foe'),true);
for (const side of ['you','foe']) assert.equal(mirrorInRing('unknown',side),false);
console.log('Facing checks passed for 625 keys and an unknown key');

const expected = {
  release: {idle:3580, special:7095, counter:8160, both:8744, two:7980, boost:8999},
  review: {idle:1034, special:3092, half:5710, often:7271, both:9017, coached:9017},
  repeat: {idle:986, special:3112, half:5733, often:7247, both:9017, coached:9017}
};
const tests = [
  ['release',9292,expected.release], ['review',9292,expected.review], ['review',721991,expected.repeat]
];
for (const [version, seed, reference] of tests) {
  const rc = version === 'release';
  const {makeBaseCreature} = await load(version,'creature');
  const {mulberry32} = await load(version,'rng');
  const {CONFIG} = await load(version,'config');
  const {makeOpponent, startBattle, stepBattle, simulateBattle, isAnswer, cantUse, matchupMult} =
    await load(version,'battle');
  const random = mulberry32(seed);
  const draw = () => Math.floor(random()*4294967296);
  const results = new Map();
  const modes = ['idle','special','counter','half','often','both',
    ...(rc ? ['two','three','boost'] : ['coached','firstOnly'])];
  for (let i=0; i<10000; i++) {
    const c = makeBaseCreature({element:['ember','grove','tide'][i%3], rarity:'common',seed:draw()});
    const s = draw();
    const foe = makeOpponent(c,s);
    for (const mode of modes) {
      const coach = mode==='coached' || mode==='firstOnly';
      const boost = mode==='boost' ? {charge:'tapX5'} : null;
      const taps = !rc || mode==='idle' ? 0 : mode==='two' ? 2 : mode==='three' ? 3 : 4;
      const b = startBattle(c,foe,s,boost,coach);
      const decision = mulberry32(s^4938292);
      const answer = b.you.moves.find(isAnswer);
      const special = b.you.moves[1];
      let warnings=0, available=0;
      while (!b.over) {
        let move=null;
        if (b.next==='you') {
          if (b.foe.signal) {
            warnings++;
            if (!cantUse(b,'you',answer)) {
              available++;
              const chance = mode==='half' ? 0.5 : mode==='often' ? 0.75 : 1;
              if (mode!=='idle' && mode!=='special' && (mode!=='firstOnly'||available===1)
                && decision()<chance) move=answer;
            }
          }
          if (!move && !['idle','counter','firstOnly'].includes(mode) && !cantUse(b,'you',special))
            move=special;
        }
        stepBattle(b,move,taps);
      }
      if (i<200 && mode==='both') {
        const replay = simulateBattle(c,foe,s,b.taps);
        assert.deepEqual([replay.winner,replay.you.hp],[b.winner,b.you.hp]);
      }
      const groups = mode==='both' ? [mode,c.cls,'element x'+matchupMult(c.element,foe.element)] : [mode];
      for (const name of groups) {
        if (!results.has(name)) results.set(name,{n:0,w:0,warning:0,usable:0,multi:0,d:[]});
        const x = results.get(name);
        x.n++;
        x.w+=Number(b.winner==='you');
        x.warning+=Number(warnings>0);
        x.usable+=Number(available>0);
        x.multi+=Number(available>1);
        if (!rc) x.d.push(CONFIG.battle.stepMs*(b.actions+warnings)/1000);
      }
    }
  }
  console.log(version,seed,'group | n | wins | signalled | affordable | two or more affordable | seconds p10 p50 p90');
  for (const [key,x] of results) {
    x.d.sort((a,b)=>a-b);
    const times = rc ? [] : [0.1,0.5,0.9].map(p=>x.d[Math.floor(p*x.n)].toFixed(2));
    console.log([key,x.n,x.w,x.warning,x.usable,x.multi,...times].join(' | '));
    if (key in reference) assert.equal(x.w,reference[key],key);
  }
  assert.equal(results.get('both').usable,rc?5392:10000);
}
console.log('Seeded checks passed');
