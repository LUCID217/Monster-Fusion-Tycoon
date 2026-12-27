// Film ONE take: replay its script on the stepped clock at 60 pictures a second and keep only the pictures the parts need.
//   node film-take.mjs --take eggs --www <game folder> --out <dir> [--scale 1] [--only part,part] [--png]
// Writes <out>/shots/<shot>/NNNN.(png|jpg) (or NNNNa/NNNNb for the two parents), audio.json, take.json. Exit 0 ok, 1 failed, 42 not on the NVIDIA card.
// CLIP_GPU=headless needs the card; CLIP_GPU=software is the rehearsal. Nothing here changes the game or reads a real save.
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { createHash } from 'node:crypto';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { existsSync, statSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, extname, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SCENES } from '../scripts/scenes.mjs';
import { P, shotsOf, fr } from './plan.mjs';
import { STORIES, BOOK, clean } from './story.mjs';
import { launchOpts, gpuReport, notNvidia } from './gpu.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const HERE = dirname(fileURLToPath(import.meta.url));
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const name = arg('take'), ROOT = resolve(arg('www')), OUT = resolve(arg('out')), SCALE = +arg('scale', 1), only = arg('only')?.split(',');
const T0 = Date.now(), res = { take: name, ok: false, started: new Date().toISOString() };

// ── the scene: an overnight script as it is, or one fusion of an overnight chain on the same chamber ──
const F = P.fusions[name], FT = P.fusion_times;
const den = async T => { const Ui = await import('/js/ui.js'); Ui.switchTab('shop'); Ui.switchTab('den'); window.scrollTo(0, 0); };
const fuseActs = [[FT.fuse * 1000, 'Fuse', async T => { const b = await T.page.locator('#btn-fuse').boundingBox(); await T.page.mouse.click(b.x + b.width / 2, b.y + b.height / 2); }],
  [FT.card * 1000, 'fusion done', T => T.ev(async () => { const { S } = await import('/js/state.js'), F = await import('/js/fusion.js'), Cr = await import('/js/creature.js'), D = await import('/js/ui_den.js');
    S.pendingFusion.resolveAt = Date.now(); const c = F.tryResolveFusion(), isNew = S.discovered[Cr.speciesSignature(c)]?.count === 1; D.onFusionResolved(c, isNew);
    return { name: Cr.displayName(c), rarity: c.rarity, element: c.element, cls: c.cls, isNew }; })]];
function fusionScene() {
  const base = { css: BOOK, view: [360, 640], ms: FT.end * 1000, seed: 81, acts: fuseActs, begin: T => T.ev(den), end: T => T.ev(() => window.__tree) };
  if (F.scene) return { ...base, prep: SCENES[F.scene].prep, want: { rarity: 'mythic' } };
  const pair = JSON.parse(readFileSync(join(HERE, '..', 'scripts', F.chain + '.json')))[F.step];
  return { ...base, want: pair.want, prep: async T => { await T.ev(async pair => {
    const { S } = await import('/js/state.js'), Cr = await import('/js/creature.js'), Fu = await import('/js/fusion.js'), Ui = await import('/js/ui.js'), D = await import('/js/ui_den.js');
    window.__mftFusionReveal = true;
    S.tutorial.done = true; S.tutorial.freeEggUsed = S.tutorial.freeFusionUsed = true; if (S.battle?.tour) S.battle.tour.done = true;
    Object.assign(S.moneyHints, { coins: true, essence: true, relics: true });
    S.creatures = {}; S.discovered = {}; S.counters.fusions = 20; S.resources.coins = 1e6; S.resources.essence = 5000;
    const mk = p => { const c = Cr.makeBaseCreature({ ...p, rarity: pair.rarity }); S.creatures[c.id] = c; return c; }, a = mk(pair.a), b = mk(pair.b);
    window.__tree = { a: a.name, b: b.name, parents: pair.rarity, odds: Fu.fusionOdds(a, b).rarityOdds };
    D.planPair(a.id, b.id); Ui.renderResources(); Ui.switchTab('den'); window.scrollTo(0, 0); }, pair); await T.idle(600); await T.wait(1500); } };
}
const ALL = { ...SCENES, ...STORIES, eggs: clean(SCENES.eggs), bookgap: clean(SCENES.bookgap, BOOK) }, scene = F ? fusionScene() : { ...ALL[name] };
if (!F && !ALL[name]) { console.error('no take ' + name); process.exit(1); }
const [VW, VH] = scene.view || [432, 768], probe = arg('probe')?.split(',').map(Number);
// --probe 1.2,3.4: whole-page stills at those seconds and where the pictures stand, to plan a camera
const shots = probe ? probe.map(t => ({ key: 'probe-' + t.toFixed(2), a: fr(t), b: fr(t) + 1, rect: [0, 0, VW, VH], px: VW })) : shotsOf(name, [VW, VH], only);
if (!shots.length) { console.log('nothing to film'); process.exit(0); }
const N = Math.max(...shots.map(s => s.b));

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.json': 'application/json', '.woff2': 'font/woff2', '.jpg': 'image/jpeg', '.mp3': 'audio/mpeg' };
const server = createServer(async (req, rs) => {
  const p = join(ROOT, decodeURIComponent(req.url.split('?')[0]).replace(/^\/$/, '/index.html'));
  if (!p.startsWith(ROOT) || !existsSync(p) || !statSync(p).isFile()) { rs.writeHead(404); return rs.end(); }
  rs.writeHead(200, { 'content-type': MIME[extname(p)] || 'application/octet-stream' }); rs.end(await readFile(p));
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const ORIGIN = `http://127.0.0.1:${server.address().port}`, DSF = (VW > VH ? 1920 : 1080) / VW * SCALE;
let code = 1, browser;
try {
  browser = await chromium.launch(launchOpts([`--force-device-scale-factor=${DSF}`, '--autoplay-policy=no-user-gesture-required']));
  const g = await gpuReport(browser); res.renderer = g.renderer; const bad = notNvidia(g); if (bad) throw Object.assign(new Error(bad), { code: 'NO_NVIDIA' });
  const ctx = await browser.newContext({ viewport: { width: VW, height: VH }, deviceScaleFactor: DSF });
  await ctx.route('**/*', r => r.request().url().startsWith(ORIGIN) || /^(data|blob):/.test(r.request().url()) ? r.continue() : r.abort());   // nothing leaves the machine
  const page = await ctx.newPage(), errors = []; page.on('pageerror', e => errors.push(e.message)); page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  await ctx.addInitScript(() => { window.__mftNoStart = true;
    window.__seed = s => { let a = s >>> 0; Math.random = () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }; window.__seed(2612); });
  await ctx.addInitScript({ path: join(HERE, 'clock-fixed.js') });
  await ctx.addInitScript({ path: join(HERE, 'sound-log.js') });
  const ev = (fn, a) => page.evaluate(fn, a), sleep = ms => new Promise(r => setTimeout(r, ms));
  await page.goto(ORIGIN + '/'); await page.waitForSelector('#tabs .tab', { timeout: 60000 }); await sleep(1500);
  for (const s of ['#help-close', '#tut-skip']) { const b = await page.$(s); if (b) { await b.click().catch(() => {}); await sleep(200); } }
  await page.addStyleTag({ content: `*::-webkit-scrollbar { display:none !important; width:0 !important; } html, body { scrollbar-width:none !important; } #btn-mute, .money-hint${scene.toasts ? '' : ', #toasts'} { visibility:hidden !important; } ${scene.css || ''}` });
  await ev(() => window.__clock.freeze());
  const step = () => ev(() => window.__clock.step()), idle = async ms => { for (let i = 0; i < Math.round(ms * 60 / 1000); i++) await step(); };
  let unsettled = 0;
  const settle = async () => { unsettled += await ev(async () => { const C = window.__clock, busy = () => { let n = 0; for (const e of document.querySelectorAll('.art-loading')) { const r = e.getBoundingClientRect(); if (r.width && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth) n++; } for (const m of document.images) if (!m.complete) n++; return n; };
    let calm = 0; for (let i = 0; i < 400 && calm < 4; i++) { await C.realFrame(); C.hold(); await C.realWait(25); calm = busy() ? 0 : calm + 1; } return calm < 4 ? busy() : 0; }); };
  const T = { page, ev, step, idle, wait: sleep, MARK: 120000 }, tier = () => ev(() => import('/js/etsao.js').then(m => m.setTier(0)));
  await tier(); await ev(() => { window.__clock.mark(60000); window.__seed(7); });
  await scene.prep(T); await sleep(1200); await tier();
  await ev(({ at, seed }) => { window.__clock.mark(at); window.__seed(seed); }, { at: T.MARK, seed: scene.seed ?? 2612 });
  if (scene.begin) { await scene.begin(T); await ev(() => window.__clock.hold()); await settle(); }
  for (let i = 0; i < 6; i++) await step();
  await settle();
  const mon = F ? await ev(() => ['#den-a .den-mon', '#den-b .den-mon'].map(q => { const b = document.querySelector(q).getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2]; })) : null;
  const t0 = await ev(() => performance.now()), cdp = await ctx.newCDPSession(page), acts = [...scene.acts].sort((p, q) => p[0] - q[0]), log = [], hashes = {};
  for (const s of shots) { mkdirSync(join(OUT, 'shots', s.key), { recursive: true }); hashes[s.key] = []; }
  const ext = process.argv.includes('--jpg') ? 'jpg' : 'png'; let taken = 0, tf = Date.now();
  const grab = async (file, [x, y, w, h], outW) => { const r = await cdp.send('Page.captureScreenshot', { format: ext === 'jpg' ? 'jpeg' : 'png', ...(ext === 'jpg' ? { quality: 92 } : {}), optimizeForSpeed: true, clip: { x, y: y + top, width: w, height: h, scale: outW / w / DSF } }); const b = Buffer.from(r.data, 'base64'); await writeFile(file, b); taken++; return createHash('sha1').update(b).digest('hex').slice(0, 12); };
  let top = 0;
  for (let i = 0; i < N; i++) {
    while (acts.length && acts[0][0] <= i * 1000 / 60 + 0.5) { const [, label, fn] = acts.shift(), r = await fn(T); if (label) log.push([+(i / 60).toFixed(3), label, r ?? null]); if (label || r === 'up') { await ev(() => window.__clock.hold()); await settle(); } }
    await step(); if (shots.some(s => i === s.a)) top = await ev(() => scrollY);      // the picture is taken from the top of the page, not of the window
    if (probe?.some(t => fr(t) === i)) (res.boxes ||= {})[(i / 60).toFixed(2)] = await ev(() => Object.fromEntries(['#hatch-egg', '#hatch .sc-window', '#den-a .den-mon', '#den-b .den-mon', '.fr-card', '.fr-pic', '.fr-card h2'].map(q => { const b = document.querySelector(q)?.getBoundingClientRect(); return [q, b && b.width ? [b.x, b.y, b.width, b.height].map(Math.round) : null]; }).filter(x => x[1])));
    for (const s of shots) if (i >= s.a && i < s.b) {
      const f = join(OUT, 'shots', s.key, String(i - s.a).padStart(4, '0'));
      // drawn 1.15x finer than the finished picture at the closest point of the move, so the move never has to enlarge it
      if (s.rect === 'split') hashes[s.key].push(await grab(f + 'a.' + ext, [Math.max(0, mon[0][0] - 95), mon[0][1] - 84, 190, 169], 1440 * SCALE) + await grab(f + 'b.' + ext, [Math.min(VW - 190, mon[1][0] - 95), mon[1][1] - 84, 190, 169], 1440 * SCALE));
      else hashes[s.key].push(await grab(f + '.' + ext, s.rect, Math.round(s.rect[2] / s.px * (s.base || 1080) * 1.15 * SCALE)));
    }
  }
  res.ms_per_picture = Math.round((Date.now() - tf) / taken); res.pictures = taken; res.end = scene.end ? await scene.end(T) : null; res.log = log; res.errors = errors; res.unsettled = unsettled;
  const c = log.find(l => l[1] === 'fusion done')?.[2];
  if (scene.want && c) for (const [k, v] of Object.entries(scene.want)) if (c[k] !== v) throw new Error(`the game made ${JSON.stringify(c)}, planned ${JSON.stringify(scene.want)}`);
  if (scene.want && !c) throw new Error('no child');
  if (errors.length) throw new Error('page errors: ' + errors.slice(0, 3).join(' | '));
  if (unsettled) throw new Error(`${unsettled} pictures had not loaded`);
  // every shot's repeats, and the script's own record if one was kept overnight
  res.repeats = Object.fromEntries(Object.entries(hashes).map(([k, h]) => [k, h.filter((x, i) => i && x === h[i - 1]).length]));
  const kept = join(HERE, '..', 'scripts', 'runs', name + '-a', 'meta.json');
  if (!F && existsSync(kept)) { const old = JSON.parse(readFileSync(kept)), eggs = l => l.filter(x => x[2] && x[2].k).map(x => `${x[2].name}/${x[2].rarity}`).join(); const now = eggs(log), was = eggs(old.log).split(',').slice(0, now ? now.split(',').length : 0).join(); if (now !== was) throw new Error(`differs from the overnight replay: ${now} / ${was}`); res.same_as_overnight = now || 'taps only'; }
  await writeFile(join(OUT, 'audio.json'), JSON.stringify({ t0: t0 / 1000, nodes: await ev(() => window.__audioDump()) }));
  res.mon = mon; res.view = [VW, VH]; res.shots = shots; res.ext = ext; res.scale = SCALE; res.ok = true; code = 0;
} catch (e) { res.reason = String(e.stack || e).slice(0, 600); if (e.code === 'NO_NVIDIA') code = 42; console.error('FAILED ' + res.reason); }
res.seconds = +((Date.now() - T0) / 1000).toFixed(1); mkdirSync(OUT, { recursive: true }); writeFileSync(join(OUT, 'take.json'), JSON.stringify(res, null, 1));
console.log(`${name} ${res.ok ? 'OK' : 'FAILED'} ${res.pictures || 0} pictures, ${res.ms_per_picture || '-'} ms each, ${res.seconds} s`);
await browser?.close().catch(() => {}); server.close(); process.exit(code);
