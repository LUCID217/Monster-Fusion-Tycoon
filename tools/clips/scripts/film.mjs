// mft-fusion-02 (job 261225-1200). Serves the worktree output/wt-film-live (18f4e07) locally, fresh Chromium profile,
// headed, 360x640 CSS x3 = 1080x1920. Prepared state only in this throwaway profile.
// usage: node film.mjs stills            -> stills/<pair>-chamber.jpg, stills/<pair>-card.jpg, stills.json (real time)
//        node film.mjs film P1,P4,P6 [helixMs,helixMs,helixMs]  -> takes/<pair>/f/*.png + take.json + audio.json (stepped, 60 fps)
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { existsSync, statSync } from 'node:fs';
import { join, extname, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', '..', 'wt-film-live');
const [mode, pickArg = "P1,P4,P6", helixArg = "2300,1000,1200", warmArg = "P1,P4,P6"] = process.argv.slice(2);
const SEED = 2612, FUSIONS = 20;

// Six pairs: different elements and different bodies (wyrm = Pouncer, crawler = Galloper).
const PAIRS = {
  P1: { rarity: 'rare', a: { element: 'ember', type: 'beast', cls: 'brute', seed: 8101 }, b: { element: 'frost', type: 'avian', cls: 'tender', seed: 8102 } },
  P2: { rarity: 'rare', a: { element: 'stone', type: 'construct', cls: 'guardian', seed: 8201 }, b: { element: 'tide', type: 'wyrm', cls: 'trickster', seed: 8202 } },
  P3: { rarity: 'rare', a: { element: 'grove', type: 'crawler', cls: 'seer', seed: 8301 }, b: { element: 'ember', type: 'avian', cls: 'guardian', seed: 8302 } },
  P4: { rarity: 'epic', a: { element: 'tide', type: 'beast', cls: 'trickster', seed: 8401 }, b: { element: 'grove', type: 'construct', cls: 'brute', seed: 8402 } },
  P5: { rarity: 'epic', a: { element: 'frost', type: 'wyrm', cls: 'guardian', seed: 9101 }, b: { element: 'stone', type: 'crawler', cls: 'tender', seed: 9102 } },
  P6: { rarity: 'epic', a: { element: 'ember', type: 'construct', cls: 'seer', seed: 8601 }, b: { element: 'tide', type: 'avian', cls: 'trickster', seed: 8602 } },
};

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.json': 'application/json', '.woff2': 'font/woff2', '.jpg': 'image/jpeg', '.mp3': 'audio/mpeg' };
const server = createServer(async (req, res) => {
  const p = join(ROOT, decodeURIComponent(req.url.split('?')[0].split('#')[0]).replace(/^\/$/, '/index.html'));
  if (!p.startsWith(ROOT) || !existsSync(p) || !statSync(p).isFile()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'content-type': MIME[extname(p)] || 'application/octet-stream' }); res.end(await readFile(p));
});
await new Promise(r => server.listen(0, r));
const BASE = `http://localhost:${server.address().port}/`;
const STEPPED = mode === 'film';
const profile = join(HERE, 'profile', `${mode}-${pickArg}-${process.pid}-${Date.now()}`);
const ctx = await chromium.launchPersistentContext(profile, {
  headless: false, viewport: { width: 360, height: 640 }, deviceScaleFactor: 3,
  args: ['--enable-gpu-rasterization', '--ignore-gpu-blocklist', '--use-angle=d3d11', '--window-size=420,760', '--autoplay-policy=no-user-gesture-required'],
});
const errors = [];
const page = ctx.pages()[0] || await ctx.newPage();
page.on('pageerror', e => errors.push(e.message));
page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
await ctx.addInitScript(seed => {
  let a = seed >>> 0;
  Math.random = () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}, SEED);
await ctx.addInitScript(() => { window.__mftNoStart = true; });
if (STEPPED) {
  await ctx.addInitScript({ content: await readFile(join(HERE, 'clock.js'), 'utf8') });
  // Sound recorder: the game's WebAudio calls are logged on the virtual clock (no real playback) and rendered
  // offline afterwards by render_audio.mjs with the same oscillators and gain envelopes.
  await ctx.addInitScript(() => {
    const nodes = []; let nid = 0;
    const param = v => ({ value: v, ev: [], setValueAtTime(x, t) { this.ev.push(['set', x, t]); return this; },
      exponentialRampToValueAtTime(x, t) { this.ev.push(['exp', x, t]); return this; }, linearRampToValueAtTime(x, t) { this.ev.push(['lin', x, t]); return this; },
      setTargetAtTime(x, t, c) { this.ev.push(['target', x, t, c]); return this; }, cancelScheduledValues() { return this; } });
    function node(kind, extra = {}) { const n = { id: ++nid, kind, get context() { return window.__audioCtx; }, out: [], connect(o) { n.out.push(o?.id ?? o); return o; }, disconnect() {}, ...extra }; nodes.push(n); return n; }
    class FakeCtx {
      constructor() { this.sampleRate = 48000; this.state = 'running'; this.destination = node('dest'); window.__audioCtx = this; }
      get currentTime() { return performance.now() / 1000; }
      resume() { return Promise.resolve(); } suspend() { return Promise.resolve(); } close() { return Promise.resolve(); }
      createOscillator() { return node('osc', { type: 'sine', frequency: param(440), detune: param(0), start(t) { this.t0 = t ?? performance.now() / 1000; }, stop(t) { this.t1 = t; } }); }
      createGain() { return node('gain', { gain: param(1) }); }
      createBiquadFilter() { return node('filter', { type: 'lowpass', frequency: param(350), Q: param(1), gain: param(0) }); }
      createBuffer(ch, len, sr) { const d = Array.from({ length: ch }, () => new Float32Array(len)); return { numberOfChannels: ch, length: len, sampleRate: sr, getChannelData: i => d[i] }; }
      createBufferSource() { return node('buffer', { buffer: null, playbackRate: param(1), start(t) { this.t0 = t ?? performance.now() / 1000; }, stop(t) { this.t1 = t; } }); }
      createDynamicsCompressor() { return node('comp', { threshold: param(-24), ratio: param(12), attack: param(.003), release: param(.25), knee: param(30) }); }
      decodeAudioData(ab) { return Promise.resolve({ bytes: ab.byteLength, duration: ab.byteLength < 200000 ? 3.6 : 60 }); }
      createStereoPanner() { return node('pan', { pan: param(0) }); }
    }
    window.AudioContext = window.webkitAudioContext = FakeCtx;
    window.__audioDump = () => nodes.map(n => ({ id: n.id, kind: n.kind, out: n.out, type: n.type, t0: n.t0, t1: n.t1,
      freq: n.frequency && { value: n.frequency.value, ev: n.frequency.ev }, gain: n.gain && { value: n.gain.value, ev: n.gain.ev },
      hasBuffer: !!n.buffer, bytes: n.buffer?.bytes, comp: n.threshold && { threshold: n.threshold.value, ratio: n.ratio.value, attack: n.attack.value, release: n.release.value } }));
  });
}
const ev = (fn, arg) => page.evaluate(fn, arg);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const FILM_CSS = `html::-webkit-scrollbar, body::-webkit-scrollbar, *::-webkit-scrollbar { display:none !important; width:0 !important; }
  html, body { scrollbar-width:none !important; } #toasts, #btn-mute { visibility:hidden !important; }`;

await page.goto(BASE);
await page.waitForSelector('#tabs .tab');
await sleep(1000);
for (const s of ['#help-close', '#tut-skip']) { const b = await page.$(s); if (b) { await b.click().catch(() => {}); await sleep(200); } }
await page.addStyleTag({ content: FILM_CSS });
await ev(async ({ FUSIONS }) => {
  window.__mftFusionReveal = true;
  const { S } = await import('/js/state.js');
  if (S.battle?.tour) S.battle.tour.done = true;
  if (S.moneyHints) Object.assign(S.moneyHints, { coins: true, essence: true, relics: true });
  document.querySelectorAll('.money-hint').forEach(n => n.remove());
  S.resources.coins = 1e7; S.resources.essence = 1e5;
  S.counters.fusions = FUSIONS;
}, { FUSIONS });
await page.click('#tabs .tab[data-tab="den"]'); await sleep(800);

// Put pair k in the roster as the two newest creatures and pick them (A first, as in every run).
async function setPair(key, warm = false) {
  const P = PAIRS[key];
  await ev(async ({ P, FUSIONS, warm }) => {
    const { S } = await import('/js/state.js'); const Cr = await import('/js/creature.js');
    const now = Date.now() + 1e9;
    const a = { ...Cr.makeBaseCreature({ ...P.a, rarity: P.rarity, seed: P.a.seed + (warm ? 50 : 0) }), bornAt: now + 2 };
    const b = { ...Cr.makeBaseCreature({ ...P.b, rarity: P.rarity, seed: P.b.seed + (warm ? 50 : 0) }), bornAt: now + 1 };
    S.creatures[a.id] = a; S.creatures[b.id] = b;
    S.resources.coins = 1e7; S.resources.essence = 1e5; S.counters.fusions = FUSIONS;
    window.scrollTo(0, 0);
    (await import('/js/ui.js')).renderActiveTab();
  }, { P, FUSIONS, warm });
}
async function pickTwo(tick) {
  for (const i of [0, 1]) { await page.locator('#den-roster .creature-card').nth(i).click(); await tick(250); }
  await ev(() => window.scrollTo(0, 0)); await tick(200);
}
async function fuseBox() { return ev(() => { const r = document.querySelector('#btn-fuse')?.getBoundingClientRect(); return r && { x: r.x + r.width / 2, y: r.y + r.height / 2, bottom: r.bottom }; }); }
// The same code the main loop's tick runs on a finished fusion (main.js), at a chosen frame instead of the next 1 s tick.
async function resolveNow() {
  return ev(async () => {
    const { S } = await import('/js/state.js'); const F = await import('/js/fusion.js'); const Cr = await import('/js/creature.js');
    const D = await import('/js/ui_den.js'); const Sv = await import('/js/save.js');
    if (!S.pendingFusion) return null;
    S.pendingFusion.resolveAt = Date.now();
    const child = F.tryResolveFusion();
    if (!child) return null;
    const isNew = S.discovered?.[Cr.speciesSignature(child)]?.count === 1;
    D.onFusionResolved(child, isNew); Sv.saveGame?.();
    return { name: child.name, rarity: child.rarity, element: child.element, type: child.type, cls: child.cls, isNew };
  });
}
const cardText = () => ev(() => document.querySelector('#fusion-reveal .fr-card')?.innerText?.replace(/\s+/g, ' ').trim() || null);
async function closeCard(tick) { await tick(900); const ok = await page.$('#fusion-reveal .fr-ok'); if (ok) await ok.click().catch(() => {}); await tick(600); }

try {
  if (mode === 'probe') {
    const key = pickArg; const cdp = await ctx.newCDPSession(page);
    const shot = async (name, clip) => { const t = Date.now(); const r = await cdp.send('Page.captureScreenshot', { format: 'png', optimizeForSpeed: true, ...(clip ? { clip } : {}) });
      await writeFile(join(HERE, 'stills', name + '.png'), Buffer.from(r.data, 'base64')); console.log(name, Date.now() - t, 'ms'); };
    await setPair(key); await sleep(600); await pickTwo(sleep); await sleep(1500);
    console.log(JSON.stringify(await ev(() => ({ dpr: devicePixelRatio, y: scrollY, r: Object.fromEntries(['.den-stage', '#den-a', '#den-b', '#den-a .den-mon', '#den-b .den-mon', '.den-core', '.den-result', '#btn-fuse', '#tabs'].map(q => { const b = document.querySelector(q)?.getBoundingClientRect(); return [q, b && [b.x, b.y, b.width, b.height].map(Math.round)]; })) }))));
    await shot(key + '-chamber'); await shot(key + '-chamber2');
    await shot(key + '-A', { x: 0, y: 60, width: 180, height: 160, scale: 2 });
    await shot(key + '-chamber3');
    const f = await fuseBox(); await page.mouse.click(f.x, f.y); await sleep(1000); await shot(key + '-helix');
    const child = await resolveNow(); await sleep(150); await shot(key + '-card0'); await sleep(1500); await shot(key + '-card'); console.log(JSON.stringify(child), await cardText());
    console.log(JSON.stringify(await ev(() => ['.fr-card', '.fr-pic', '.fr-card h2', '.fr-ok'].map(q => { const b = document.querySelector('#fusion-reveal ' + q).getBoundingClientRect(); return [q, b.x, b.y, b.width, b.height].join(' '); }))));
  } else if (mode === 'scan') {
    // What the live game gives for each pair: the replayed pair first, then other individuals of the same two species.
    const r = await ev(async ({ PAIRS, FUSIONS }) => {
      const { S } = await import('/js/state.js'); const Cr = await import('/js/creature.js'); const F = await import('/js/fusion.js');
      S.counters.fusions = FUSIONS; const out = {};
      const one = (P, rar, ds) => { const a = Cr.makeBaseCreature({ ...P.a, rarity: rar, seed: P.a.seed + ds }), b = Cr.makeBaseCreature({ ...P.b, rarity: rar, seed: P.b.seed + ds });
        const c = F.computeChild(a, b, F.childSeedFor(a, b)); return { ds, name: c.name, rarity: c.rarity, element: c.element, odds: F.fusionOdds(a, b).rarityOdds }; };
      for (const [k, P] of Object.entries(PAIRS)) { out[k] = { replay: one(P, P.rarity, 0) };
        for (const rar of ['uncommon', 'rare', 'epic']) { const seen = {}; for (let d = 1; d <= 40; d++) { const c = one(P, rar, d * 100); const id = c.rarity + ' ' + c.name; (seen[id] ||= []).push(d * 100); }
          out[k][rar] = Object.fromEntries(Object.entries(seen).map(([a, b]) => [a, b.length + ': ' + b.slice(0, 3).join(',')])); } }
      return out;
    }, { PAIRS, FUSIONS });
    console.log(JSON.stringify(r, null, 1));
  } else if (mode === 'stills') {
    await mkdir(join(HERE, 'stills'), { recursive: true });
    const out = {};
    for (const key of Object.keys(PAIRS)) {
      await setPair(key); await sleep(600); await pickTwo(sleep); await sleep(1500);
      await page.screenshot({ path: join(HERE, 'stills', `${key}-chamber.jpg`), type: 'jpeg', quality: 85 });
      const outcome = await ev(() => document.querySelector('.den-outcome')?.innerText?.replace(/\s+/g, ' ') || null);
      const f = await fuseBox(); await page.mouse.click(f.x, f.y); await sleep(2000);
      const child = await resolveNow(); await sleep(1800);
      await page.screenshot({ path: join(HERE, 'stills', `${key}-card.jpg`), type: 'jpeg', quality: 85 });
      out[key] = { pair: PAIRS[key], outcome, child, card: await cardText(), fuse: f };
      await closeCard(sleep);
    }
    await writeFile(join(HERE, 'stills.json'), JSON.stringify({ out, errors }, null, 1));
    console.log(JSON.stringify(out, null, 1));
  } else if (mode === 'film') {
    const keys = pickArg.split(','), helix = helixArg.split(',').map(Number);
    const step = () => ev(() => window.__clock.step());
    const idle = async ms => { for (let i = 0; i < Math.round(ms / (1000 / 60)); i++) await step(); await ev(() => window.__clock.realWait(30)); };
    // Warm-up (not filmed): one fusion of each chosen pair's bodies with other seeds, so the helix, card, art and sound are first-use free.
    await ev(() => window.__clock.freeze());
    for (const key of warmArg.split(",")) {
      await setPair(key, true); await idle(600); await pickTwo(idle); await idle(800);
      const f = await fuseBox(); await page.mouse.click(f.x, f.y); await idle(1500);
      await resolveNow(); await idle(1500); await ev(() => window.__clock.realWait(800)); await closeCard(idle);
    }
    const summary = [];
    // Camera: every shot is a crop of the real page, rendered sharp by the browser (clip + scale). preArg = frames of parents per pair.
    const cdp = await ctx.newCDPSession(page);
    const pre = (process.argv[6] || '48,36,36').split(',').map(Number), hold = (process.argv[7] || '102,96,114').split(',').map(Number);
    const cap = async (file, x, y, w, h, scale) => { const r = await cdp.send('Page.captureScreenshot', { format: 'png', optimizeForSpeed: true, clip: { x, y, width: w, height: h, scale } }); await writeFile(file, Buffer.from(r.data, 'base64')); };
    const out3 = t => 1 - Math.pow(1 - Math.min(1, Math.max(0, t)), 3);
    for (let k = 0; k < keys.length; k++) {
      const key = keys[k], T = join(HERE, 'takes', key); for (const d of ['a', 'b', 'f']) await mkdir(join(T, d), { recursive: true });
      await setPair(key); await idle(600); await pickTwo(idle); await idle(1200);
      await ev(() => window.__clock.realWait(1500));
      const M = await ev(() => ['#den-a .den-mon', '#den-b .den-mon'].map(q => { const b = document.querySelector(q).getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2]; }));
      const vt = [], n3 = i => String(i).padStart(4, '0');
      const cam = {}; const full = async (i, z, cy = 320) => { cam[i] = [z, cy]; await cap(join(T, 'f', n3(i) + '.png'), 0, 0, 360, 640, 4); }; // zoomed in cam.py (sub-pixel)
      let fi = 0;
      for (let i = 0; i < pre[k]; i++) {
        vt.push(await step());
        // both parents rush in, keep creeping, then lunge at each other just before Fuse
        const t = i / 60, left = (pre[k] - i) / 60, inn = 1 - out3(t / 0.4), go = Math.pow(Math.max(0, 1 - left / 0.2), 2);
        const z = 1 + 0.28 * inn + 0.10 * t + 0.25 * go;
        for (const [j, d] of [[0, 'a'], [1, 'b']]) {
          const w = 152 / z, h = w * 8 / 9, dir = j ? -1 : 1, dy = j ? -1 : 1;
          await cap(join(T, d, n3(i) + '.png'), Math.max(0, Math.min(360 - w, M[j][0] + dir * (22 * inn - 6 * go) - w / 2)), M[j][1] - h / 2 + dy * 8 * (z - 1), w, h, 1080 / w);
        }
        fi++;
      }
      const f = await fuseBox(); const tapF = fi; await page.mouse.click(f.x, f.y);
      const helixFrames = Math.round(helix[k] * 60 / 1000);
      for (let i = 0; i < helixFrames; i++) { vt.push(await step()); await full(fi++, 1.02 + 0.16 * i / helixFrames, 330); }
      const child = await resolveNow(), cardF = fi;
      for (let i = 0; i < hold[k]; i++) { vt.push(await step()); await full(fi++, 1 + 0.08 * i / hold[k], 320); }
      const pic = await ev(() => [...document.querySelectorAll('#fusion-reveal .fr-pic image, #fusion-reveal .fr-pic img')].map(n => n.getAttribute('href') || n.getAttribute('src')));
      const card = await cardText(), audio = await ev(() => window.__audioDump());
      await writeFile(join(T, 'take.json'), JSON.stringify({ key, pair: PAIRS[key], frames: fi, tapF, cardF, vt, cam, child, card, pic, audio }, null, 1));
      summary.push({ key, frames: fi, tapF, cardF, child, card, pic });
      await closeCard(idle);
    }
    console.log(JSON.stringify({ summary, errors }, null, 1));
  }
} catch (e) { console.log('ERROR', e.stack || e); }
console.log('errors:', JSON.stringify(errors.slice(0, 5)));
await ctx.close(); server.close();
