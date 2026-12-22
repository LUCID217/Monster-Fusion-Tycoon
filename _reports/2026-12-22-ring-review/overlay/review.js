import {generationOf,lineageRecord} from 'lineage';
import { S } from 'state';
import { CONFIG,ELEMENTS,TYPES,CLASSES,CLASS_RECIPES,ELEMENT_CYCLE } from 'config';
import { saveGame,storeGet,storeSet } from 'save';
import { openModal,closeModal,toast,esc,renderResources,renderActiveTab,switchTab,downloadText,COIN,ESS,REL,mountArt } from 'ui';
import { creatureName,displayName,pairOfTypes } from 'creature';
import { grant } from 'wallet';
import { resolveCreatureArt } from 'art';
import { canFuse,fusionOdds } from 'fusion';
import { dexKey } from 'dex';
import { planPair } from 'ui_den';
const key='mft_local_review_03',date=()=>new Date().toISOString().slice(0,10);
let data;
try{data=JSON.parse(storeGet(key))}catch{}
data??={first:date(),days:{},events:[]};
function record(name,amount=0){
 let d=data.days[date()]??={};
 d[name]=(d[name]||0)+1;
 if(amount)d.test_cents=(d.test_cents||0)+amount;
 data.events.push({event:name,at:new Date().toISOString(),test_cents:amount});
 if(data.events.length>500)data.events.shift();
 storeSet(key,JSON.stringify(data))
}
function stats(){
 const all=Object.values(data.days),sum=n=>all.reduce((s,d)=>s+(d[n]||0),0);
 const day=n=>{const dated=new Date(Date.parse(data.first)+n*86400000).toISOString().slice(0,10);return date()<dated?'Pending':data.days[dated]?'Returned':'Absent'};
 const m=openModal(`<div class="rv"><label>OFFLINE SANDBOX</label><h2>Playtest log</h2>
 <p>Only this browser’s test activity. No live revenue or player data is sent anywhere.</p>
 <div class="rstats">${[['Visits',sum('start')],['Days played',all.length],['Test spend',money(sum('test_cents'))],['Real spend','A$0']].map(([x,y])=>`<div>${x}<b>${y}</b></div>`).join('')}</div>
 <h3>Return days · UTC</h3><p>${[1,7,30].map(n=>'D'+n+' '+day(n)).join(' · ')}</p>
 ${[['Egg reveals','hatch'],['Guided fusions','fusion_guided'],['Voluntary fusions','fusion_chosen'],['Auto-placements','auto_place'],['Keeper hires / upgrades','hire_keeper'],['Suggestions opened','suggestion'],['Goals pinned','pin'],['Targets found','target_found'],['Favourites locked','lock'],['Card exports','card_export'],['Fights started','spar_start'],['Unassisted counters / chances',null],['Wins / losses',null],['Rematches','rematch'],['Store opens','market'],['Checkouts started','preview'],['Test purchases','test_buy'],['Reward demos completed','reward_finish']].map(([x,k])=>`<div class="ar-head">${x}<b>${k?sum(k):x.startsWith('Wins')?sum('win')+' / '+sum('loss'):(sum('counter_used')-sum('guided_response'))+' / '+(sum('counter_available')-sum('guided_warning'))}</b></div>`).join('')}
 <p>No save contents or account identifiers are included. The export includes daily totals and the latest 500 events.</p>
 <div class="ar-head"><button id="log-back">Close</button><button class="primary" id="log-file">Export log</button></div></div>`);
 m.querySelector('#log-back').onclick=closeModal;
 m.querySelector('#log-file').onclick=()=>downloadText('MFT_sandbox_events.json',JSON.stringify({sandbox:true,build:'ring-03',...data},null,2))
}
const money=n=>'A$'+(n/100).toFixed(2);
function wallet(){
 const t=new Date().toLocaleDateString('en-CA',{timeZone:'Australia/Sydney',year:'numeric',month:'2-digit',day:'2-digit'});
 const k=new Date().toLocaleDateString('en-AU',{timeZone:'Australia/Sydney',year:'numeric',month:'long'});
 const w=S.reviewShop??={};
 if(w.month!==k){w.month=k;w.spend=0}
 if(w.day!==t){w.day=t;w.ads=0}
 return w
}
const packs=[
 ['Keeper’s welcome',499,200,2,true],
 ['Pouch of essence',299,100,0],
 ['Relic trio',799,0,3],
 ['Satchel of essence',999,400,0],
 ['Chest of essence',1999,1000,0],
 ['Relic hoard',1999,0,8]
];
const contents=p=>[p[2]?p[2]+' essence':'',p[3]?p[3]+' relics':''].filter(Boolean).join(' + ');
const art=p=>p[3]?REL:ESS;
function market(){
 record('market');const w=wallet();
 const m=openModal(`<div class="rv"><label>SIMULATION · NO REAL MONEY</label><h2>Keeper’s shop</h2>
 <p>Test a purchase or earn essence in play. All rewards stay in this sandbox.</p>
 ${packs.map((p,i)=>`<button class="bundle ${!i?'welcome':''}" data-pack="${i}" ${w.spend+p[1]>10000||(p[4]&&w.bought)?'disabled':''}><span>${art(p)}</span><div><b>${p[0]}</b><small>${contents(p)}${p[4]?' · Once':''}</small></div><b>${p[4]&&w.bought?'Owned':money(p[1])}</b></button>`).join('')}
 <p>Test spend this month · ${money(w.spend)} of A$100.00</p>
 <p>Discover a new species for 5 essence. Claim milestones for relics. After 15 fusions, one relic can buy a random Radiant egg. Its odds are 70% rare, 25% epic and 5% legendary.</p>
 <button id="market-close">Back to eggs</button></div>`);
 m.querySelector('#market-close').onclick=closeModal;
 m.querySelectorAll('[data-pack]').forEach(b=>b.onclick=()=>checkout(packs[+b.dataset.pack]))
}
function checkout(p){
 record('preview');const w=wallet();
 const m=openModal(`<div class="rv"><label>TEST CHECKOUT · AUD</label><h2>${p[0]}</h2><div class="pack-art">${art(p)}</div><h3>${contents(p)}</h3>
 <p>Simulated price · ${money(p[1])}<br>Monthly total after this · ${money(w.spend+p[1])} of A$100</p>
 <p>These are fixed amounts. Eggs and fusion outcomes are random. No payment will be taken.</p>
 <div class="ar-head"><button id="cancel-p">Cancel</button><button class="primary" id="test-p">Simulate purchase</button></div></div>`);
 m.querySelector('#cancel-p').onclick=()=>{record('cancel');market()};
 const ok=m.querySelector('#test-p');ok.onclick=()=>{
 if(ok.disabled||!ok.isConnected||w.spend+p[1]>10000||(p[4]&&w.bought))return;
 ok.disabled=true;if(p[2])grant('essence',p[2],'Test pack');if(p[3])grant('relics',p[3],'Test pack');
 w.spend+=p[1];if(p[4])w.bought=true;record('test_buy',p[1]);saveGame();renderResources();renderActiveTab();
 m.innerHTML=`<div class="rv"><label>NO CHARGE</label><h2>Pack added</h2><p>${contents(p)} added to your test balance.</p><button class="primary">Continue</button></div>`;m.querySelector('button').onclick=closeModal
 }
}
function reward(){
 if(wallet().ads>=3)return;
 record('reward_offer');
 const m=openModal(`<div class="rv"><label>OFFLINE AD DEMO</label><h2>10 essence</h2><p>Try a three-second placeholder. Close early to skip it. No ad network is connected.</p><div class="ar-head"><button id="skip-a">Cancel</button><button id="play-a" class="primary">Play demo</button></div></div>`);
 let active=false,id;const play=m.querySelector('#play-a'),cancel=m.querySelector('#skip-a');
 cancel.onclick=()=>{active=false;clearInterval(id);record('reward_skip');closeModal()};
 play.onclick=()=>{
 if(active||play.disabled)return;record('reward_start');active=true;play.disabled=true;cancel.textContent='Skip';let n=3;
 play.textContent='Demo · 3s';
 id=setInterval(()=>{
  if(!play.isConnected||m.parentElement.classList.contains('hidden')||!active){clearInterval(id);return}
  if(document.hidden)return;
  if(--n){play.textContent='Demo · '+n+'s';return}
  clearInterval(id);active=false;if(wallet().ads>=3)return closeModal();
  wallet().ads++;grant('essence',10,'Offline reward demo');record('reward_finish');saveGame();renderResources();renderActiveTab();closeModal();toast('+10 essence · Demo complete','gold')
 },1000)
 }
}
export function favourite(m,c){
 const b=m.querySelector('#favourite');if(!b)return;
 const paint=()=>{b.textContent=c.favourite?'★ Protected':'☆ Protect favourite';b.setAttribute('aria-pressed',!!c.favourite);
 m.querySelector('.favnote').textContent=c.favourite?'Safe from sale, fusion and feeding. Tap to unlock.':'Lock to keep this creature safe.';
 const sell=m.querySelector('#btn-release');if(sell)sell.disabled=!!c.favourite};
 paint();b.onclick=()=>{c.favourite=!c.favourite;record(c.favourite?'lock':'unlock');saveGame();paint();renderActiveTab()};
 m.querySelector('#postcard').onclick=()=>card(c)
}
async function card(c){
 try{
 const cv=document.createElement('canvas');cv.width=720;cv.height=900;
 const g=cv.getContext('2d'),im=new Image(),bg=new Image();
 im.src=resolveCreatureArt(c).uri;bg.src=getComputedStyle(document.documentElement).getPropertyValue('--zone-'+c.element).trim().replace(/^url\(\s*["']?|["']?\s*\)$/g,'');
 await Promise.all([bg.decode(),im.decode(),document.fonts.ready]);const scale=Math.max(720/bg.width,900/bg.height);
 g.drawImage(bg,(720-bg.width*scale)/2,(900-bg.height*scale)/2,bg.width*scale,bg.height*scale);
 const fade=g.createLinearGradient(0,0,0,900);fade.addColorStop(0,'#081546ef');fade.addColorStop(.5,'#07112a22');fade.addColorStop(.82,'#08173afc');fade.addColorStop(1,'#06112e');
 g.fillStyle=fade;g.fillRect(0,0,720,900);g.strokeStyle='#efca86';g.lineWidth=4;g.beginPath();g.roundRect(24,24,672,852,28);g.stroke();
 g.textAlign='center';g.shadowBlur=28;g.shadowColor='#0b0d28';
 function line(y,t,sz,d=false){g.fillStyle=d?'#ffdc8c':'#fff7df';g.font='800 '+sz+'px '+(d?'Fraunces':'Nunito');g.fillText(t,360,y,636)}
 line(96,'MONSTER FUSION TYCOON',27);line(157,ELEMENTS[c.element].label+'  ·  '+c.rarity.toUpperCase(),34,true);
 g.drawImage(im,113,181,494,494);line(724,displayName(c),51,true);const family=lineageRecord(c.id);line(769,'Level '+c.level+'   /   Generation '+generationOf(c.id),28);if(family)line(810,displayName(family.a)+' × '+displayName(family.b),24);line(852,'EBON TIDE STUDIOS',20);
 const a=document.createElement('a');a.href=cv.toDataURL('image/png');a.download=displayName(c).replaceAll(' ','_')+'.png';a.click();record('card_export')
 }catch{toast('Could not prepare this card.','bad')}
}
function title(sp){return creatureName(sp,sp.pair||null)}
function suggest(){
 const all=Object.values(S.creatures).filter(c=>!c.favourite&&c.tier<CONFIG.fusion.maxTier).slice(-48);
 let best=null,score=0;
 if(!S.pendingFusion)for(const [i,a] of all.entries())for(const b of all.slice(i+1)){
  if(!canFuse(a,b).ok)continue;
  const o=fusionOdds(a,b);
  for(const [element,weight] of Object.entries(o.elementOdds)){
   const sp={type:a.type,cls:o.cls,pair:pairOfTypes(a.type,b.type),element};
   const p=weight*(1-o.mutationChance);
   if(p>score&&!S.discovered[dexKey(sp)]){score=p;best=sp}
  }
 }
 return best
}
function goodPair(sp){
 const all=Object.values(S.creatures).filter(c=>!c.favourite&&c.tier<CONFIG.fusion.maxTier);
 let best=null;
 for(const [i,a] of all.entries())for(const b of all.slice(i+1)){
   if(pairOfTypes(a.type,b.type)!==(sp.pair||null)||(!sp.pair&&a.type!==sp.type)||CLASS_RECIPES[a.cls]?.[b.cls]!==sp.cls||!canFuse(a,b).ok)continue;
   const o=fusionOdds(a,b),els=ELEMENT_CYCLE.filter(e=>e!==a.element&&e!==b.element);
   const chance=(o.elementOdds[sp.element]||0)*(1-o.mutationChance)+(els.includes(sp.element)?o.mutationChance/els.length:0);
   if(chance>0&&(!best||chance>best.p))best={a,b,p:chance}
 }
 return best
}
export function wish(sp){
 if(!sp)return;
 const done=S.discovered[dexKey(sp)], match=done?null:goodPair(sp),isPin=S.target&&dexKey(S.target)===dexKey(sp);
 const pair=sp.pair?sp.pair.split('_'):[sp.type,sp.type];
 const recipe=Object.entries(CLASS_RECIPES).flatMap(([x,row])=>Object.entries(row).filter(([y,r])=>r===sp.cls).map(([y])=>[x,y]))[0];
 const hint=recipe?pair.map((k,i)=>TYPES[k].label+' '+CLASSES[recipe[i]].label).join(' × '):'';
 const m=openModal(`<div class="rv"><label>${done?'DISCOVERED':'BESTIARY TARGET'}</label><h2>${esc(title(sp))}</h2>
 <p>${ELEMENTS[sp.element].label} · ${sp.pair?'Hybrid':'Base species'}</p>
 ${done?'Your discovery is in the Book.':match?`<div class="parents"><div></div><b>+</b><div></div></div><h3>${esc(displayName(match.a))} × ${esc(displayName(match.b))}</h3><p>Your best available pair has a ${+(match.p*100).toFixed(2)}% chance. Both parents will be consumed if you fuse.</p>`:`<p>Try two ${ELEMENTS[sp.element].label} parents with this combination.</p><h3>${hint}</h3><p>${sp.pair?'Find the parents through eggs or the rotating monster shop.':'An elemental egg can also hatch this species.'} Protected creatures are excluded.</p>`}
 <button id="pin-me" class="primary">${isPin?'Clear target':'Pin to island'}</button> ${done?'':`<button id="find-pair">${match?'Review pair':'Go to Shop'}</button>`} <button id="close-wish">Close</button></div>`);
 if(match){mountArt(m.querySelector('.parents div'),match.a);mountArt(m.querySelector('.parents div:last-child'),match.b)}
 m.querySelector('#pin-me').onclick=()=>{S.target=isPin?null:sp;record(isPin?'unpin':'pin');saveGame();closeModal();renderActiveTab();toast(isPin?'Target cleared':'Target pinned to your island','gold')};
 m.querySelector('#close-wish').onclick=closeModal;
 if(!done)m.querySelector('#find-pair').onclick=()=>{closeModal();if(match)planPair(match.a.id,match.b.id);switchTab(match?'den':'shop');window.scrollTo(0,0)}
}
export function setupReview(){
 globalThis.suggestMFT=()=>{let sp=suggest();return sp?{label:title(sp),open:()=>{record('suggestion');wish(sp)}}:null};
 globalThis.noteMFT=record;record('start');
 globalThis.traceTarget=b=>{
 if(!b)return;b.hidden=!S.target;if(!S.target)return;
 b.textContent=(S.discovered[dexKey(S.target)]?'Found · ':'Find · ')+title(S.target);b.onclick=()=>wish(S.target)
 };
 globalThis.shopLine=()=>`<button id="reward-me" class="mktline" ${wallet().ads>=3?'disabled':''}>+10 essence <small>Reward demo · ${3-wallet().ads} left today</small><b>▶</b></button>`;
 globalThis.bindShop=p=>{p.querySelector('#market').onclick=market;p.querySelector('#reward-me').onclick=reward};
 document.getElementById('btn-log').onclick=stats
}
