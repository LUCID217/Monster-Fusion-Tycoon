// Optional local Chromium exercise. Run with the same Playwright as tests/run.mjs.
const {chromium} = require('playwright');
const {pathToFileURL} = require('node:url');
const {join} = require('node:path');
const assert = require('node:assert/strict');

async function run(browser) {
  const page = await browser.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true});
  const issues = [];
  page.on('pageerror', error => issues.push(error.message.slice(0,160)));
  await page.route(/^https?:/, route => {
    issues.push('Unexpected remote request');
    return route.abort();
  });
  const tap = selector => page.locator(selector).first().click({timeout:10000});
  const tab = name => tap('#tabs [data-tab="'+name+'"]');
  const balance = () => page.evaluate(async()=> {
    const {S}=await import('state');
    return [S.resources.essence,S.resources.relics];
  });
  await page.goto(pathToFileURL(join(process.argv[2],'MFT_Sandbox.html')).href);
  await tap('#jump-ring');
  // Select the same two illustrations as the owner's example in a throwaway context.
  await page.evaluate(async()=>{
    const {S}=await import('state');
    const {speciesName}=await import('creature');
    const fighter=Object.values(S.creatures)[0];
    Object.assign(fighter,{type:'crawler',cls:'tender',element:'ember',level:1,traits:[]});
    fighter.name=speciesName(fighter);
    const previous=Date.now,random=Math.random,now=Date.now();
    try {
      Date.now=()=>now;
      Math.random=()=>((182^now)>>>0)/0xffffffff;
      document.querySelector('#roll-rival').click();
    } finally {
      Date.now=previous;
      Math.random=random;
    }
  });
  await tap('#btn-spar');
  const ready=page.locator('#ar-controls .ready');
  await ready.waitFor({timeout:40000});
  const facing=()=>page.evaluate(()=>Array.from(document.querySelectorAll('#duel .actor image[data-art]'),
    x=>[x.dataset.key,getComputedStyle(x).transform.startsWith('matrix(-1')]));
  const expected=[['crawler_tender_baby_ember',true],['crawler_guardian_baby_grove',false]];
  assert.deepEqual(await facing(),expected);
  assert.equal(await page.locator('.money-hint').count(),0);
  const rival=()=>page.evaluate(async()=>{
    const {fightRecord}=await import('ui_battle');
    return JSON.stringify([fightRecord().seed,fightRecord().rival]);
  });
  const before=await rival();
  await ready.click();
  assert.deepEqual(await facing(),expected);
  await page.locator('#fight-again').waitFor({timeout:90000});
  await tap('#fight-again');
  assert.equal(await rival(),before);
  await tap('#ar-exit');
  await tap('#r-info');
  await tap('#favourite');
  await page.reload();
  await page.waitForSelector('#tabs .tab');
  const guards=await page.evaluate(async()=>{
    const {S}=await import('state');
    const all=Object.values(S.creatures), a=all.find(x=>x.favourite), b=all.find(x=>!x.favourite);
    if(!a||!b) return [];
    const {startFusion}=await import('fusion');
    const {sellCreature}=await import('economy');
    const {cantFeedWith}=await import('feeding');
    return [startFusion(a.id,b.id).why,sellCreature(a).why,cantFeedWith(b,a),
      !!S.creatures[a.id],localStorage.getItem('mft_save')];
  });
  assert.equal(guards.length,5);
  for (const reason of guards.slice(0,3)) assert.match(reason,/favourite/i);
  assert.deepEqual(guards.slice(3),[true,null]);
  await tab('collection');
  await tap('#suggest');
  await tap('#pin-me');
  await tab('menagerie');
  await tap('#trace');
  await tap('#find-pair');
  await page.waitForSelector('#btn-fuse');
  await tab('shop');
  const [e,r]=await balance();
  await tap('#market');
  await tap('[data-pack="0"]');
  await tap('#cancel-p');
  assert.deepEqual(await balance(),[e,r]);
  await tap('[data-pack="0"]');
  await tap('#test-p');
  assert.deepEqual(await balance(),[e+200,r+2]);
  await tap('.rv button');
  await tap('#market');
  assert.equal(await page.locator('[data-pack="0"]').isDisabled(),true);
  await tap('#market-close');
  await tap('#reward-me');
  await tap('#play-a');
  await tap('#skip-a');
  assert.deepEqual(await balance(),[e+200,r+2]);
  await tap('#reward-me');
  await tap('#play-a');
  await page.waitForSelector('#play-a',{state:'hidden',timeout:10000});
  assert.deepEqual(await balance(),[e+210,r+2]);
  assert.deepEqual(issues,[]);
  console.log('Passed: facing, first counter, rematch, favourite, pin, pair, test purchase and reward, offline.');
}

(async()=>{
  const browser=await chromium.launch();
  try {await run(browser);} finally {await browser.close();}
})().catch(e=>{console.error(e.message.slice(0,600)); process.exitCode=1;});
