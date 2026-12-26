import { SCENES } from './scenes.mjs';
const h = SCENES.home; SCENES.d1 = { ...h, ms: 7400, acts: h.acts.concat([[7000, '', async T => console.log('IMGS', JSON.stringify(await T.ev(() => [devicePixelRatio, [...document.images].filter(m => !m.complete).map(m => [m.src.split('/').slice(-2).join('/'), m.loading, m.className, Math.round(m.getBoundingClientRect().width)])])))]]) };
const e = SCENES.eggs; SCENES.d2 = { ...e, ms: 2700, acts: e.acts.filter(a => a[0] < 2600).concat([[2500, '', async T => { await T.page.screenshot({ path: 'runs/_pw.png' }); }]]) };
process.argv[3] = 'a'; await import('./scout.mjs');
