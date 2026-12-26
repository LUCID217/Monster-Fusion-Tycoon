// mft-showcase scout (job 261226-0110). Local copy output/wt-film-live, headless, fresh profile each run, no real save.
// node scout.mjs <scene> <run a|b> [stillFrames f1,f2,f3]   -> runs/<scene>-<run>/f/####.jpg (30 fps, 432 px wide, for timing), stills are 1080x1920, meta.json, stills PNG
// NODE_PATH must hold playwright. Clock: clock.js (stepped, fixed start instant); 2 game steps per captured frame.
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { existsSync, statSync } from 'node:fs';
import { join, extname, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SCENES } from './scenes.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const HERE = dirname(fileURLToPath(import.meta.url)), ROOT = join(HERE, '..', '..', 'wt-film-live');
const [name, run = 'a', stillArg = ''] = process.argv.slice(2);
const stills = stillArg ? stillArg.split(',').map(Number) : [];
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.json': 'application/json', '.woff2': 'font/woff2', '.jpg': 'image/jpeg', '.mp3': 'audio/mpeg' };
const server = createServer(async (req, res) => {
  const p = join(ROOT, decodeURIComponent(req.url.split('?')[0]).replace(/^\/$/, '/index.html'));
  if (!p.startsWith(ROOT) || !existsSync(p) || !statSync(p).isFile()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'content-type': MIME[extname(p)] || 'application/octet-stream' }); res.end(await readFile(p));
});
await new Promise(r => server.listen(0, r));
const VW0 = (SCENES[name]?.view || [432])[0];
// the scale factor is the browser's own, not only emulated: emulated alone draws moving layers (the cards) at 1x and soft
const browser = await chromium.launch({ headless: true, args: [`--force-device-scale-factor=${1080 / VW0}`, '--enable-gpu-rasterization', '--ignore-gpu-blocklist', '--use-angle=d3d11'] });
const [VW, VH] = SCENES[name]?.view || [432, 768];
const ctx = await browser.newContext({ viewport: { width: VW, height: VH }, deviceScaleFactor: 1080 / VW, hasTouch: false });
// Only the local server answers: nothing leaves this machine.
await ctx.route('**/*', r => r.request().url().startsWith('http://localhost:') || /^(data|blob):/.test(r.request().url()) ? r.continue() : r.abort());
const page = await ctx.newPage(); const errors = [];
page.on('pageerror', e => errors.push(e.message));
page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
await ctx.addInitScript(() => {
  window.__mftNoStart = true;
  window.__seed = s => { let a = s >>> 0; Math.random = () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
  window.__seed(2612);
});
await ctx.addInitScript({ content: await readFile(join(HERE, 'clock.js'), 'utf8') });
const ev = (fn, arg) => page.evaluate(fn, arg), sleep = ms => new Promise(r => setTimeout(r, ms));
await page.goto(`http://localhost:${server.address().port}/`);
await page.waitForSelector('#tabs .tab'); await sleep(1500);
for (const s of ['#help-close', '#tut-skip']) { const b = await page.$(s); if (b) { await b.click().catch(() => {}); await sleep(200); } }
await page.addStyleTag({ content: `*::-webkit-scrollbar { display:none !important; width:0 !important; } html, body { scrollbar-width:none !important; } #btn-mute, .money-hint${SCENES[name]?.toasts ? '' : ', #toasts'} { visibility:hidden !important; }` });
await ev(() => window.__clock.freeze());
const step = () => ev(() => window.__clock.step());
const idle = async ms => { for (let i = 0; i < Math.round(ms * 60 / 1000); i++) await step(); };
const wait = ms => sleep(ms);
// pictures load and decode while the game clock stands still
let out = {};
const settle = async () => { const left = await ev(async () => {
  const C = window.__clock, busy = () => { let n = 0; for (const e of document.querySelectorAll('.art-loading')) { const r = e.getBoundingClientRect(); if (r.width && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth) n++; } for (const m of document.images) if (!m.complete) n++; return n; };
  let calm = 0, i = 0; for (; i < 400 && calm < 4; i++) { await C.realFrame(); C.hold(); await C.realWait(25); calm = busy() ? 0 : calm + 1; }
  return calm < 4 ? busy() : 0; }); if (left) out.unsettled = (out.unsettled || 0) + left; };
const scene = SCENES[name]; if (!scene) throw new Error('no scene ' + name);
const T = { page, ev, step, idle, wait, MARK: 120000 };
try {
  await ev(() => import('/js/etsao.js').then(m => m.setTier(0)));
  await ev(() => { window.__clock.mark(60000); window.__seed(7); }); // creature ids hold the time: fix it before anything is made
  await scene.prep(T);
  await wait(1200);
  await ev(() => import('/js/etsao.js').then(m => m.setTier(0)));
  await ev(({ at, seed }) => { window.__clock.mark(at); window.__seed(seed); }, { at: T.MARK, seed: scene.seed ?? 2612 });
  if (scene.begin) { await scene.begin(T); await ev(() => window.__clock.hold()); await settle(); }
  for (let i = 0; i < 6; i++) await step();
  if (scene.probe) out.probe = await scene.probe(T);
  const D = join(HERE, 'runs', `${name}-${run}`, 'f'); await mkdir(D, { recursive: true });
  const cdp = await ctx.newCDPSession(page);
  const acts = [...(scene.acts || [])].sort((p, q) => p[0] - q[0]), log = [];
  const N = Math.round(scene.ms * 30 / 1000);
  for (let f = 0; f < N; f++) {
    for (let k = 0; k < 2; k++) {
      while (acts.length && acts[0][0] <= (f + k / 2) * 1000 / 30 + 0.01) {
        const [at, label, fn] = acts.shift(); const r = await fn(T); if (label) log.push([+(f / 30).toFixed(2), label, r ?? null]);
        if (label || r === 'up') { await ev(() => window.__clock.hold()); await settle(); }
      }
      await step();
    }
    const n = String(f).padStart(4, '0');
    const box = scene.cam?.(f / 30, out.probe); // camera: a crop of the real page, drawn sharp by the browser
    const b0 = box || [0, 0, VW], shot = px => ({ clip: { x: b0[0], y: b0[1], width: b0[2], height: b0[2] * 16 / 9, scale: px / b0[2] / (1080 / VW) } });
    const j = await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 88, optimizeForSpeed: true, ...shot(432) }); await writeFile(join(D, n + '.jpg'), Buffer.from(j.data, 'base64'));
    if (stills.includes(f)) { const p = await cdp.send('Page.captureScreenshot', { format: 'png', ...shot(1080) }); await writeFile(join(HERE, 'runs', `${name}-${run}`, `still-${n}.png`), Buffer.from(p.data, 'base64')); }
  }
  if (scene.end) out.end = await scene.end(T);
  out = { name, run, frames: N, fps: 30, log, ...out, errors };
  await writeFile(join(HERE, 'runs', `${name}-${run}`, 'meta.json'), JSON.stringify(out, null, 1));
  console.log(JSON.stringify(out));
} catch (e) { console.log('ERROR', e.stack || e, errors.slice(0, 5)); }
await browser.close(); server.close();
