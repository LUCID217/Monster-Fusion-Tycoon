// iPhone walk (23 Dec 2026): the built game in Safari's engine (Playwright WebKit) as a Pro Max, a picture per screen. Serve dist/ on :8150 first.
// Needs webkit: npx playwright install webkit (cdn.playwright.dev is an allowed website since 23 Dec). Not a real iPhone: no memory limit, no silent switch.
import { createRequire } from 'module'; import { execSync } from 'child_process';
const P=createRequire(execSync('npm root -g').toString().trim()+'/')('playwright'); const b=await P.webkit.launch(); const {defaultBrowserType,...d}=P.devices['iPhone 15 Pro Max'];
const c=await b.newContext({...d}); const p=await c.newPage(); await p.addInitScript(()=>{window.__mftFusionReveal=true; const A=window.AudioContext||window.webkitAudioContext; window.__ac=[]; if(A){ const W=class extends A{constructor(...a){super(...a);__ac.push(this);}}; window.AudioContext=W; } });
p.on('pageerror',e=>console.log('ERR',e.message.slice(0,300))); p.on('console',m=>m.type()==='error'&&console.log('CON',m.text().slice(0,300)));
let i=0; const shot=async n=>p.screenshot({path:`/tmp/wk/b${String(i++).padStart(2,'0')}-${n}.png`,scale:'css'});
await p.goto('http://localhost:8150/'); await p.waitForTimeout(4000); console.log('audio before',await p.evaluate(()=>__ac.map(a=>a.state))); await p.touchscreen.tap(200,600); await p.waitForTimeout(1500); console.log('audio after tap',await p.evaluate(()=>__ac.map(a=>a.state+' '+a.currentTime.toFixed(2))));
const s=await p.$('#tut-skip'); if(s) await s.tap(); await p.waitForTimeout(500); await p.addStyleTag({content:'#toasts{display:none!important}'});
await p.tap('#tabs .tab[data-tab="den"]'); await p.waitForTimeout(700); for(const k of [0,1]){ await (await p.$$('#den-roster .creature-card'))[k].tap(); await p.waitForTimeout(500);} await (await p.$('#btn-fuse')).tap(); await p.waitForTimeout(1500); await shot('helix'); 
await p.waitForSelector('#fusion-reveal .fr-card',{timeout:15000}); await p.waitForTimeout(1300); await shot('reveal'); await (await p.$('.fr-ok')).tap(); await p.waitForTimeout(700);
await p.tap('#tabs .tab[data-tab="collection"]'); await p.waitForTimeout(700); await (await p.$('.dex-cell.found')).tap(); await p.waitForTimeout(1500); await shot('card'); await p.evaluate(()=>[...document.querySelectorAll('#modal button')].find(b=>/close|back|done/i.test(b.id+b.textContent))?.click()); await p.waitForTimeout(400);
await p.tap('#tabs .tab[data-tab="menagerie"]'); await p.waitForTimeout(500); const w=await p.$('text=World'); if(w){ await w.tap(); await p.waitForTimeout(1500); await shot('world'); } 
await p.setViewportSize({width:932,height:360}); await p.waitForTimeout(900); await shot('side-world'); await p.tap('#tabs .tab[data-tab="den"]'); await p.waitForTimeout(900); await shot('side-den');
await p.setViewportSize({width:430,height:739}); await p.tap('#tabs .tab[data-tab="shop"]'); await p.waitForTimeout(500); await p.evaluate(()=>document.querySelector('#btn-mystery,.shop-item button,.egg-main,[data-egg]')?.click()); await p.waitForTimeout(2500); await shot('egg');
await b.close();
