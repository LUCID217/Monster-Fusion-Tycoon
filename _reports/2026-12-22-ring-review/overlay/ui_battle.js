import {resolveCreatureArt} from 'art';
import {mirrorInRing} from 'ring_facing';
import { CONFIG,ELEMENTS } from 'config';
import { S } from 'state';
import { registerTab, mountArt, openModal, closeModal, esc, fmt, toast, renderResources, renderActiveTab, COIN, ESS,showCreatureModal } from 'ui';
import { startBattle,stepBattle,cantUse,moveInfoFor,moveCostOf,matchupMult,makeOpponent,movesOf,isAnswer,answerText,moveDesc } from 'battle';
import { beginSpar,finishSpar,abandonSpar,activeSpar,winReward,paidWinsLeft } from 'sparring';
import { allowanceText } from 'limits';
import { saveGame } from 'save';
import {displayName,grown,xpToNext} from 'creature';
import {xpFightsLeft} from 'growth';
import {freshSeed} from 'rng';
import {muted} from 'sound';
const B=CONFIG.battle, el=c=>ELEMENTS[c.element], nm=c=>esc(displayName(c)), log=(n)=>globalThis.noteMFT?.(n);
let seed=freshSeed(), picked=null, last=null, ctx;
export function setRingVisitHook(){}
export function setFightHold(){}
export function fightRecord(){return last}
export function buttonOrder([b,s,k,l]){return [b,k,l,s]}
function chime(type){
 if(muted())return;
 try{
 ctx??=new AudioContext();
 if(ctx.state==='suspended')ctx.resume();
 const notes={hit:[185,92],warn:[518,395],skill:[330,660,880],counter:[660,880,1320],win:[392,494,587,784],loss:[392,330,262]};
 notes[type].forEach((f,i)=>{
 const o=ctx.createOscillator(),g=ctx.createGain(),t=ctx.currentTime+i*(type==='hit'?.035:.092);
 o.type=type==='hit'?'triangle':'sine';o.frequency.setValueAtTime(f,t);
 g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(.095,t+.011);g.gain.exponentialRampToValueAtTime(.0001,t+.23);
 o.connect(g).connect(ctx.destination);o.start(t);o.stop(t+.25)
 })
 }catch{}
}
function edge(c,r){
 const v=matchupMult(c.element,r.element);
 return v>1?'<span class="plus">Advantage</span>':v<1?'<span class="minus">Risky</span>':'Even match';
}
function lobby(panel){
 const list=Object.values(S.creatures);
 if(!list.length){panel.innerHTML='<div class="section">Hatch an egg to start sparring.</div>';return}
 let c=S.creatures[picked]||list[0], r=makeOpponent(grown(c),seed);
 const m=movesOf(c),a=m.find(isAnswer),threat=moveInfoFor(r,movesOf(r)[1]);
 const key=[seed,c.id,!!S.battle.coached,paidWinsLeft(),xpFightsLeft(),S.battle.wins,S.battle.losses,allowanceText('paidWins'),list.map(k=>[k.id,k.level,k.xp,k.rarity,k.skills?.length,k.favourite])].join('|');
 if(panel.dataset.lobby===key&&panel.querySelector('.arena-lobby'))return;
 panel.dataset.lobby=key;
 panel.innerHTML=`<section class="arena-lobby">
 <div class="ar-head"><h2>Sparring Ring</h2><span>${S.battle.wins} wins · ${S.battle.streak} streak</span></div>
 <div class="scout" style="--scene:var(--zone-${r.element})"><div class="scout-art"></div><div><label>WILD RIVAL · ${el(r).label.toUpperCase()}</label><h3>${nm(r)}</h3><div>${threat.icon} ${threat.name}</div><button id="roll-rival">New rival ↻</button></div></div>
 <h3>Choose your fighter</h3>
 <div id="ring-roster">${list.map((k,i)=>`<button data-i="${i}" aria-pressed="${c===k}"><div class="ar-thumb"></div><b>${nm(k)}</b><small>${el(k).label} · Lv ${k.level}</small><em>${edge(k,r)}</em></button>`).join('')}</div>
 <div id="ring-pick"><div class="ar-head"><b>${nm(c)}</b><button id="r-info">View card</button></div>
 <div class="ar-plan"><b>${moveInfoFor(c,a).name}</b> ${answerText(a)}. ${S.battle.coached?'Save '+moveCostOf(c,a)+' energy for the counter.':'Your first warning pauses for practice.'}</div>
 <button class="primary" id="btn-spar">Start sparring</button>
 <div class="ar-paid">${paidWinsLeft()?`Win ${winReward(c).coins} ${COIN} + 3 ${ESS} · `:''}${xpFightsLeft()?'+30 XP win / +12 XP loss':'Daily XP used'}</div></div>
 <details class="ar-detail"><summary>Rules & rewards</summary><p>Basics charge energy on their own. Choose a special or hold energy to counter a glowing attack. Tap a queued move again to cancel. The rival matches your fighter’s level. Your fighter stops earning while in the Ring.</p><p>Bonus wins · ${allowanceText('paidWins')}<br>XP fights left today · ${xpFightsLeft()}/15</p></details>
 </section>`;
 mountArt(panel.querySelector('.scout-art'),r);
 const rail=panel.querySelector('#ring-roster');
 rail.querySelectorAll('button').forEach((v,i)=>{mountArt(v.querySelector('.ar-thumb'),list[i]);v.onclick=()=>{picked=list[i].id;lobby(panel);log('fighter_pick')}});
 const tile=rail.querySelector('[aria-pressed=true]');rail.scrollLeft=Math.max(0,tile.offsetLeft-rail.offsetLeft-rail.clientWidth/2+tile.clientWidth/2);
 panel.querySelector('#r-info').onclick=()=>showCreatureModal(c);
 panel.querySelector('#roll-rival').onclick=()=>{seed=freshSeed();lobby(panel);log('new_rival')};
 panel.querySelector('#btn-spar').onclick=()=>{picked=c.id;fight(c,r,seed,!S.battle.coached)};
}
registerTab('ring',lobby);
const effect={heavySlam:'Interrupt',bulwark:'Block 80%',foresight:'Dodge',energyDrain:'Drain',cleanse:'Heal & ward',armourBreak:'Expose',taunt:'Silence',mend:'Heal 30%',weaken:'Weaken',switcheroo:'Swap',flareBurst:'Burn',rockslide:'Heavy hit',hailstorm:'Slow',undertow:'Leech',brambleWall:'Reflect'};
function panelSide(f){return `<div class="meter" id="hp-${f.side}"><label>${f.side==='you'?'YOU':'RIVAL'} · ${el(f.c).label}</label><strong>${nm(f.c)}</strong><div class="rail"><i></i></div><small></small><div class="effects"></div></div>`}
function fight(c,r,key,coach=false){
 if(activeSpar())return;
 const res=beginSpar(c.id,key,null,coach,r);if(!res.ok)return toast(res.why,'bad');
 log('spar_start');saveGame();renderResources();
 const b=startBattle(res.fighter,r,key,null,coach),f=b.you,foe=b.foe,a=f.moves.find(isAnswer),other=f.moves.slice(2).find(k=>k!==a),special=f.moves[1],actions=[a,other,special];
 last={b,fighter:res.fighter,rival:r,seed:key};
 let queue=null,paused=false,taught=false,locked=false,warning=false,end=false,remaining=0,due=0,timer,streak=0,hits=0,lastText='Basics charge your energy automatically.',stopped=false;
 const modal=openModal(`<div id="duel" style="--scene:var(--zone-${r.element})">
 <div class="ar-head"><button id="ar-exit">Leave</button><b>Sparring Ring</b><button id="ar-pause">Pause</button></div>
 <div class="field"><div class="ar-meters">${panelSide(f)}${panelSide(foe)}</div>
 <div class="actors"><div class="actor you"><div></div></div><div class="actor foe"><div></div></div></div><div id="exchange"></div></div>
 <div id="signal" role="status"><b></b><small></small><div class="clockline"></div></div>
 <div class="powerbar"><b>Energy</b><div class="rail"><i></i></div><strong></strong></div>
 <div id="ar-controls">${actions.map(id=>{const mv=moveInfoFor(f.c,id);return `<button data-skill="${id}" title="${esc(moveDesc(id,f.c))}"><span>${mv.icon} ${moveCostOf(f.c,id)}</span><b>${mv.name}</b><small>${effect[id]||'Special'}</small></button>`}).join('')}</div>
 <div class="ar-foot"></div></div>`);
 const root=modal.firstElementChild, q=s=>root.querySelector(s), btn=id=>q('[data-skill="'+id+'"]');
 for(const [side,creature] of [['you',c],['foe',r]]){
   const actor=q('.actor.'+side);
   const key=resolveCreatureArt(creature)?.key;
   actor.classList.toggle('inward-flip',mirrorInRing(key,side));
   mountArt(actor.firstElementChild,creature);
 }
 const badge=q('#signal'),clock=q('.clockline'),counter=moveInfoFor(f.c,a).name;
 function refresh(){
  for(const k of [f,foe]){
   const p=q('#hp-'+k.side);p.querySelector('i').style.width=100*k.hp/k.maxHp+'%';
   p.querySelector('small').textContent=`${k.hp} / ${k.maxHp} HP${k.shield?' +'+k.shield+' shield':''}`;
   p.querySelector('.effects').textContent=Object.keys(k.status).map(j=>j==='vulnerable'?'exposed':j).join(' · ')
  }
  q('.powerbar i').style.width=f.energy+'%';q('.powerbar strong').textContent=f.energy+'/100';
  for(const id of actions){
   const button=btn(id),ans=id===a;button.disabled=paused||!!cantUse(b,'you',id)||(ans&&!warning)||(locked&&!ans);
   button.classList.toggle('ready',ans&&warning&&!button.disabled);button.classList.toggle('armed',queue===id);
   button.querySelector('small').textContent=queue===id?'Queued':ans&&!warning?'Counter':effect[id]||'Special';
  }
  q('#ar-pause').textContent=paused?'Resume':'Pause';
  const can=!cantUse(b,'you',a);
  badge.classList.toggle('alarm',warning&&!paused);
  badge.querySelector('b').textContent=paused?'Fight paused':warning?`Incoming · ${moveInfoFor(r,foe.signal).name}`:queue?moveInfoFor(f.c,queue).name+' queued':b.next==='you'?'Your move':'Rival’s move';
  badge.querySelector('small').textContent=paused?'Resume when you’re ready.':warning?(can?(queue===a?'Counter ready · '+counter:(locked?'Practice paused · Tap ':'Tap ')+counter+' to respond'):f.status.taunted?'Silenced · your basic will fire':'Low energy · save '+moveCostOf(f.c,a)+' next time'):queue?(f.energy-moveCostOf(f.c,queue)<moveCostOf(f.c,a)?'Leaves too little to counter · tap again to cancel':'Tap again to cancel'):lastText;
  q('.ar-foot').textContent=foe.shown&&!warning?'Foresight · '+moveInfoFor(r,foe.shown).name+' next':warning?counter+' '+answerText(a)+'.':`Save ${moveCostOf(f.c,a)} energy for ${counter}.`
 }
 function schedule(ms){
   clearTimeout(timer);remaining=ms;due=performance.now()+ms;
   clock.getAnimations().forEach(x=>x.cancel());
   if(!locked&&!paused){clock.animate([{transform:'scaleX(1)'},{transform:'scaleX(0)'}],{duration:ms,fill:'forwards'});timer=setTimeout(tick,ms)}
 }
 function stop(){
   if(stopped)return;stopped=true; clearTimeout(timer);ob.disconnect();document.removeEventListener('visibilitychange',visibility);
   if(!end&&activeSpar()?.id===res.spar.id){abandonSpar();saveGame();log('spar_left');renderActiveTab()}
 }
 const ob=new MutationObserver(()=>{if(!root.isConnected||modal.parentElement.classList.contains('hidden'))stop()});
 ob.observe(modal.parentElement,{attributes:true,attributeFilter:['class']});ob.observe(modal,{childList:true});
 function toggle(){
  if(!paused){paused=true;remaining=Math.max(50,due-performance.now());clearTimeout(timer);clock.getAnimations().forEach(x=>x.pause())}
  else{paused=false;schedule(remaining)} refresh()
 }
 function visibility(){if(document.hidden&&!paused&&!end)toggle()}
 document.addEventListener('visibilitychange',visibility);
 q('#ar-exit').onclick=()=>{stop();closeModal()};
 q('#ar-pause').onclick=toggle;
 for(const id of actions)btn(id).onclick=()=>{
  if(btn(id).disabled||end)return;
  queue=queue===id?null:id;
  if(locked&&queue===a){log('guided_response');locked=false;S.battle.coached=true;saveGame();tick();return}
  refresh();
 };
 function prepare(){
  warning=b.next==='you'&&!!foe.signal;
  if(warning){
    const can=!cantUse(b,'you',a);log('warning');if(can)log('counter_available');
    locked=coach&&!taught&&can;if(locked){taught=true;log('guided_warning')}
    if(queue)queue=null;
    chime('warn')
  }
  refresh();schedule(B.stepMs*(warning?2:1));
 }
 function tick(){
  if(stopped||end||paused||locked)return;
  const side=b.next,own=side==='you',move=own?queue:null;
  const countered=warning&&move===a;if(own)queue=null;
  const events=stepBattle(b,move,0);
  const mv=events.find(x=>x.kind==='move');
  const target=own?'foe':'you', damage=events.find(x=>x.side===target&&x.kind==='damage'),heal=events.find(x=>x.kind==='heal');
  const blocked=events.find(x=>x.how==='block'),dodge=events.find(x=>x.kind==='dodge');
  if(countered&&mv?.move===a){hits++;log('counter_used')}
  const skill=mv?moveInfoFor(own?f.c:r,mv.move):null;
  lastText=(own?'You · ':'Rival · ')+(skill?.name||'')+(damage?'  −'+(damage.hp??damage.amount)+' HP':'')+(heal?'  +'+heal.amount+' HP':'');
  if(blocked)lastText='Blocked '+blocked.prevented+' damage · Rival exposed';
  if(dodge)lastText='Dodged · Rival exposed';
  if(countered&&mv?.move===a&&events.some(e=>e.how==='break'||e.how==='fizzle'))lastText='Attack cancelled · Rival exposed';
  q('#exchange').textContent=countered&&mv?.move===a?'Counter!  '+counter:lastText;
  const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
  if(!reduced){
   const x=own?1:-1;
   q('.actor.'+side).animate([{transform:'translateX(0)'},{transform:'translateX('+x*32+'%) scale(1.08)'},{transform:'translateX(0)'}],{duration:440,easing:'ease-out'});
   if(damage)q('.actor.'+target).animate([{filter:'brightness(2.5)',transform:'translateX('+x*10+'%)'},{filter:'brightness(1)',transform:'translateX(0)'}],{duration:360,delay:145});
   if(skill&&!skill.builder)q('.field').animate([{boxShadow:'inset 0 0 70px '+(countered?'#75ffcb':'#ffcd67')},{boxShadow:'inset 0 0 0px transparent'}],{duration:640});
  }
  chime(countered?'counter':skill?.builder?'hit':'skill');
  if(b.over){end=true;stop();refresh();settle();return}
  prepare()
 }
 function settle(){
  const out=finishSpar(res.spar.id,b.taps);saveGame();renderResources();renderActiveTab();
  const won=out.winner==='you',cost=xpToNext(c.level);
  if(!out.ok||out.winner!==b.winner){closeModal();toast('Fight could not be verified.','bad');return}
  log(won?'win':'loss');chime(won?'win':'loss');
  const unlock=c.level<6?'Kid at level 6':c.level<11?'Teen at level 11':c.level<15?'Signature at level 15':'Master level';
  root.innerHTML=`<div class="finish"><label>${hits} counter${hits===1?'':'s'}</label><h2>${won?'Victory!':'Rival wins'}</h2><div class="result-mon"></div><h3>${nm(c)}</h3>
  <b>${out.reward?`+${out.reward.coins} ${COIN}  +${out.reward.essence} ${ESS} · `:''}${out.xp?.gained?'+'+out.xp.gained+' XP':'Daily XP complete'}</b>
  <div>${cost?`${cost-c.xp} XP to level ${c.level+1} · ${unlock}`:'Level 15 · XP goes to your pool'}</div>
  <div class="rail"><i style="width:${cost?100*c.xp/cost:100}%"></i></div>
  <p>${won?`${f.hp} HP left · ${S.battle.streak} win streak`:`${nm(r)} had ${foe.hp} HP left. ${hits?'Try spending extra energy on '+moveInfoFor(f.c,special).name+'.':'Save '+moveCostOf(f.c,a)+' energy for '+counter+'.'}`}</p>
  <button class="primary" id="fight-again">Rematch · ${nm(r)}</button><button id="fight-leave">Change fighter or rival</button></div>`;
  mountArt(q('.result-mon'),c);
  q('#fight-again').onclick=()=>{log('rematch');fight(c,r,key,false)};
  q('#fight-leave').onclick=()=>{closeModal();renderActiveTab()};
 }
 prepare();
}
