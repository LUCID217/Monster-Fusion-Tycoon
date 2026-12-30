// island-fx.js — the painted island's ambient animation (Eugene, 17 Dec 2026): one canvas over the picture, under the
// creatures, buildings and tap shapes (pointer-events none). Mushrooms squash, water shimmers and falls stream, lava
// glows and flows, sparks rise, snow falls on Frost, crystals and stars twinkle, fireflies drift, clouds pass behind.
// Positions live in ISLAND_FX (js/world_art.js), in picture pixels. Presentation only: nothing is saved, no game rng.
// Runs only while the island is on screen and the tab visible; off under prefers-reduced-motion. A frame guard
// thins the effects when frames run long. The canvas covers the viewport (not the world) at the device's pixels.
// It lives in assets/world/ and is loaded by ui_world.js (dynamic import) when the island first shows, never in the
// first download; it imports nothing: fxInit hands it the data from world_art.js.
// It also swaps each zone's code-drawn hut for Eugene's building islet (assets/world/buildings/, cut by
// tools/art/cut_buildings.py): each picture loads here, after the island is on screen; the hut stays until it loads (or
// if it fails). The islet hovers over its anchor with a contact shadow and bobs gently in this loop (none under
// prefers-reduced-motion; a CSS animation). The .wld-bld box keeps its tap: ui_world.js opens the zone's habitats as before.

// Launch fixes M3: the reduced-motion query is made once (matchMedia() every frame showed in the profile).
const MQ = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
const still = () => !!(MQ && MQ.matches);
// Pacing and resolution come from ETSAO (js/etsao.js), handed in by fxInit: the loop runs through its frame() (full
// rate while the keeper is touching the game, CONFIG.etsao.idleFps when idle, lower on a struggling phone) and the
// canvas draws at its effectDpr(), capped at ISLAND_FX.dprMax (soft ambient effects: the browser upscales the backing
// store, the island picture and every UI element stay at device pixels). Lane 2 perf, 20 Dec 2026: before this the
// loop ran every frame at DPR 3 and the canvas upload ("Commit") took ~600 ms a second on a 4x-throttled phone.
let H = { frame: cb => requestAnimationFrame(cb), dpr: () => Math.min(3, globalThis.devicePixelRatio || 1), budget: () => 1000 / 60 };
const dprOf = () => Math.min(FX?.dprMax ?? 3, H.dpr());
let cv = null, vp = null, ctx = null, raf = 0, onScreen = true, io = null, ro = null, vpWide = true, atlas = null, view = null, last = 0, ema = 16.7, slowN = 0, fastN = 0;
/** For the tests: frames drawn, the effect density (1 = full, the guard lowers it), and `slow` ms of busy work a frame. */
export const fxStat = { frames: 0, density: 1, slow: 0, running: false, isles: 0 };

function sprite(w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); return c; }
const glowOf = rgb => sprite(32, 32, (g) => { const r = g.createRadialGradient(16, 16, 0, 16, 16, 16); r.addColorStop(0, `rgba(${rgb},1)`); r.addColorStop(0.35, `rgba(${rgb},.55)`); r.addColorStop(1, `rgba(${rgb},0)`); g.fillStyle = r; g.fillRect(0, 0, 32, 32); });
let SP = null;
function sprites() {
  if (SP) return SP;
  const spark = sprite(32, 32, (g) => {
    g.drawImage(glowOf('255,255,255'), 8, 8, 16, 16); g.fillStyle = '#fff';
    g.beginPath(); g.moveTo(16, 0); g.lineTo(17.4, 14.6); g.lineTo(32, 16); g.lineTo(17.4, 17.4); g.lineTo(16, 32); g.lineTo(14.6, 17.4); g.lineTo(0, 16); g.lineTo(14.6, 14.6); g.fill();
  });
  const cloud = sprite(256, 112, (g) => {
    for (const [x, y, r] of [[60, 70, 44], [110, 52, 54], [165, 60, 46], [205, 76, 34], [130, 82, 40]]) {
      const q = g.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, 'rgba(226,214,250,.9)'); q.addColorStop(0.6, 'rgba(206,192,240,.55)'); q.addColorStop(1, 'rgba(200,186,236,0)');
      g.fillStyle = q; g.fillRect(x - r, y - r, 2 * r, 2 * r);
    }
  });
  return (SP = { white: glowOf('255,255,255'), ember: glowOf('255,150,50'), fly: glowOf('214,255,120'), spark, cloud });
}
// A fixed pseudo-random table (no Math.random: the same island every load).
const R = (() => { let x = 0x9e3779b9; return Array.from({ length: 256 }, () => { x ^= x << 13; x ^= x >>> 17; x ^= x << 5; return (x >>> 0) / 4294967296; }); })();
const r = i => R[((i % 256) + 256) % 256];
let FX, PW, PWd, PHt, FAR, MUSH;
/** The data (js/world_art.js): ISLAND_FX, ISLAND_PICTURE, ISLAND_PICTURE_WORLD. */
export function fxInit(fx, pic, pw, hooks = null) {
  FX = fx; PW = pw; [PWd, PHt] = pic.size;
  if (hooks) H = { ...H, ...hooks };
  FAR = Array.from({ length: 44 }, (_, i) => { // stars past the picture's edges (the CSS sky around it)
    const x = -900 + r(i * 3) * (PWd + 1800), y = -500 + r(i * 3 + 1) * (PHt * 0.75 + 500);
    return x > -20 && x < PWd + 20 && y > -20 ? [x < PWd / 2 ? -40 - r(i) * 860 : PWd + 40 + r(i) * 860, y] : [x, y];
  });
  MUSH = [...FX.mush].sort((a, b) => a.at[1] + a.base[1] - b.at[1] - b.base[1]);
}

// --- The building islets -------------------------------------------------------------------------------------------
// Paths are relative to this file (tools/build-single.mjs adds each one's ?v= hash). H: the islet's height in world
// units (the hub's Meadow a touch larger); LIFT: how far it hovers over its anchor; BOB: the bob's amplitude; TOP: the
// highest an islet's top may sit (world units).
const ISLE = { meadow: 'buildings/meadow.webp?v=68c63a4e', ember: 'buildings/ember.webp?v=55978440', stone: 'buildings/stone.webp?v=03ce10c1',
  frost: 'buildings/frost.webp?v=addce130', tide: 'buildings/tide.webp?v=3396d944', grove: 'buildings/grove.webp?v=1c516d7f' };
const ISLE_H = { meadow: 64 }, H0 = 52, LIFT = 4, BOB = 3, TOP = 2;
const islePic = {}; // zone -> its loaded <img>, null while loading, false if it failed
let isleStage = null, isles = [];
function islesLoad() {
  for (const z of Object.keys(ISLE)) {
    if (z in islePic) continue;
    islePic[z] = null;
    const im = new Image(); im.decoding = 'async';
    im.onload = () => (im.decode ? im.decode() : Promise.resolve()).catch(() => {}).then(() => { islePic[z] = im; islesSwap(); });
    im.onerror = () => { islePic[z] = false; };
    im.src = new URL(ISLE[z], import.meta.url).href;
  }
}
/** Each building whose picture has loaded: the islet in place of the hut, same anchor (bottom centre), taller box. */
function islesSwap() {
  if (!isleStage) return;
  let i = 0;
  for (const el of isleStage.querySelectorAll('.wld-bld')) {
    const z = el.dataset.zone, pic = islePic[z];
    if (!pic || el.querySelector('.wld-isle')) continue;
    const H = ISLE_H[z] || H0, W = H * pic.naturalWidth / pic.naturalHeight, st = el.style;
    const ax = parseFloat(st.left) + parseFloat(st.width) / 2, ay = parseFloat(st.top) + parseFloat(st.height);
    // A back-row anchor (Ember, Stone) would push the islet off the picture's top: it comes forward just enough.
    const top = Math.max(TOP, ay - H - LIFT);
    Object.assign(st, { left: `${(ax - W / 2).toFixed(1)}px`, top: `${top.toFixed(1)}px`, width: `${W.toFixed(1)}px`, height: `${(H + LIFT).toFixed(1)}px` });
    if (st.zIndex) st.zIndex = String(Math.round(top + H + LIFT) + 1); // nearer the viewer is drawn in front
    const sh = document.createElement('i');
    sh.style.cssText = `position:absolute;left:16%;right:16%;bottom:-3px;height:${(H * 0.16).toFixed(1)}px;border-radius:50%;pointer-events:none;`
      + 'background:radial-gradient(closest-side,rgba(18,10,44,.55),rgba(18,10,44,.25) 60%,rgba(18,10,44,0))';
    // A CSS background, not an <img>: the tab's image keeper (ui.js keepImages) never moves it on a tick.
    const im = document.createElement('div'); im.className = 'wld-isle';
    im.style.cssText = `position:absolute;left:0;top:0;width:100%;height:${H}px;background:url("${pic.src}") center/100% 100% no-repeat`;
    const hut = el.querySelector('svg'); if (hut) hut.style.display = 'none';
    el.prepend(sh, im);
    // The bob (lane 2 perf, 20 Dec 2026: Eugene, "the keeper huts are laggy"): a CSS transform animation run by the
    // compositor at the screen's own rate, its own phase and a 4.2-5.8 s period. It replaced a main-thread loop that
    // moved the islets 20 times a second in whole device pixels (visibly steppy, and each step repainted the island).
    // Off under prefers-reduced-motion (style.css).
    const per = 4.2 + r(i * 17 + 9) * 1.6;
    im.style.setProperty('--bob', `${BOB}px`);
    im.style.animation = `wld-isle-bob ${(per / 2).toFixed(2)}s ease-in-out ${(-r(i * 17 + 5) * per).toFixed(2)}s infinite alternate`;
    i++;
  }
  islesFind();
}
function islesFind() { isles = isleStage ? [...isleStage.querySelectorAll('.wld-isle')] : []; fxStat.isles = isles.length; }

/** Put the canvas in the stage (called after each rebuild of a painted island). */
export function fxMount(stageEl) {
  isleStage = stageEl; islesLoad(); islesSwap();
  cv = stageEl.querySelector('.wld-fx'); vp = stageEl.querySelector('#wld-viewport');
  ctx = cv?.getContext('2d') || null;
  if (!cv) return;
  if (!io && typeof IntersectionObserver === 'function') io = new IntersectionObserver(es => { onScreen = es.some(e => e.isIntersecting); fxWake(); });
  if (io) { io.disconnect(); io.observe(vp); }
  // Launch fixes M3: the viewport's width comes from a ResizeObserver, not offsetWidth every frame (a forced layout
  // each frame was the island's biggest script cost at CPU x4).
  if (!ro && typeof ResizeObserver === 'function') ro = new ResizeObserver(es => { vpWide = es.some(e => e.contentRect.width > 0); fxWake(); });
  if (ro) { ro.disconnect(); vpWide = true; if (vp) ro.observe(vp); }
  if (!atlas && FX.src) { const im = new Image(); im.onload = () => { atlas = im; }; im.src = new URL(FX.src, location.href).href; }
  fxWake();
}
/** The camera moved: x, y = the world's top left in viewport px, s = px per world unit. The canvas stays on the viewport. */
export function fxLayout(x, y, s, vw, vh) {
  view = { x, y, s, vw, vh };
  if (!cv) return;
  Object.assign(cv.style, { left: `${(-x / s).toFixed(2)}px`, top: `${(-y / s).toFixed(2)}px`, width: `${(vw / s).toFixed(2)}px`, height: `${(vh / s).toFixed(2)}px` });
  fit();
}
/** The canvas's backing store at the current effect DPR (ETSAO may step it while the island runs). */
function fit() {
  if (!cv || !view) return;
  const d = dprOf(), w = Math.round(view.vw * d), h = Math.round(view.vh * d);
  if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
}
const live = () => !!(cv && cv.isConnected && vp && (ro ? vpWide : vp.offsetWidth > 0) && onScreen && !document.hidden && !still());
/** Start the loop if the island can be seen; it stops itself when it can't. */
export function fxWake() {
  if (raf || !live()) { if (cv && still()) ctx?.clearRect(0, 0, cv.width, cv.height); return; }
  last = 0; fxStat.running = true; raf = 1; H.frame(frame);
}
if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', fxWake);
  MQ?.addEventListener?.('change', fxWake);
}

function guard(now) { // the frame guard: frames long for the pace they run at thin the effects, a long smooth run brings them back
  const b = H.budget(); // the frame time this loop is paced to (ETSAO: 1000 / the fps it runs at now)
  if (last) {
    const dt = now - last;
    if (dt < 250) ema += (dt - ema) * 0.1;
    if (ema > b * 1.32) { fastN = 0; if (++slowN > 20) { fxStat.density = Math.max(0.25, fxStat.density * 0.75); slowN = 0; ema = b * 1.08; } }
    else if (ema < b * 1.11) { slowN = 0; if (++fastN > 240 && fxStat.density < 1) { fxStat.density = Math.min(1, fxStat.density + 0.125); fastN = 0; } }
  } else ema = b;
  last = now;
}

function frame(now) {
  raf = 0;
  if (!live()) { fxStat.running = false; ctx?.clearRect(0, 0, cv?.width || 0, cv?.height || 0); return; }
  if (fxStat.slow) { const end = performance.now() + fxStat.slow; while (performance.now() < end); }
  guard(now);
  if (view && ctx) { fit(); draw(now / 1000); }
  fxStat.frames++;
  raf = 1; H.frame(frame);
}

const n = k => Math.max(1, Math.round(k * fxStat.density));
function poly(g, pts) { g.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]); g.closePath(); }
function dot(g, img, x, y, size, a) { if (a <= 0.01) return; g.globalAlpha = Math.min(1, a); g.drawImage(img, x - size / 2, y - size / 2, size, size); }

function draw(t) {
  const g = ctx, S = sprites(), d = dprOf(), m = d * view.s * PW.w / PWd;
  g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
  g.clearRect(0, 0, cv.width, cv.height);
  g.setTransform(m, 0, 0, m, d * view.x, d * view.y); // picture pixels from here on
  // Clouds drift behind the island: drawn only outside its outline.
  g.save(); g.beginPath(); g.rect(-1600, -1200, PWd + 3200, PHt + 2400); poly(g, FX.island); g.clip('evenodd');
  const span = PWd + 1800;
  for (let i = 0, k = n(6); i < k; i++) {
    const sc = 1.3 + r(i + 40) * 1.4, w = 256 * sc, y = [700, 860, 600, 930, -150, 790][i];
    const x = ((r(i + 50) * span + t * (5 + r(i + 60) * 9)) % span) - 900;
    g.globalAlpha = 0.2 + r(i + 70) * 0.2; g.drawImage(S.cloud, x - w / 2, y - 56 * sc, w, 112 * sc);
  }
  g.restore();
  g.globalCompositeOperation = 'lighter';
  // Stars twinkle: a subset of the painted ones and those past the edges.
  for (let i = 0, k = n(FX.stars.length); i < k; i++) {
    const [x, y] = FX.stars[i], a = Math.sin(t * (0.7 + r(i) * 1.6) + r(i + 9) * 6.3);
    if (a > 0.35) dot(g, S.spark, x, y, 9 + r(i + 3) * 9, (a - 0.35) * 1.3);
  }
  for (let i = 0, k = n(FAR.length); i < k; i++) {
    const [x, y] = FAR[i], a = 0.45 + 0.55 * Math.sin(t * (0.6 + r(i + 20) * 1.5) + i);
    dot(g, a > 0.85 ? S.spark : S.white, x, y, 5 + r(i + 30) * 7, a * 0.8);
  }
  g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1;
  if (atlas) {
    // Grove mushrooms squash and sway about their stem's foot, each out of phase.
    for (let i = 0; i < MUSH.length; i++) {
      const u = MUSH[i], [sx, sy, w, h] = u.src, bx = u.at[0] + u.base[0], by = u.at[1] + u.base[1];
      const q = Math.sin(t * (1.5 + i * 0.13) + i * 1.9), sw = Math.sin(t * (0.9 + i * 0.07) + i * 2.6) * 0.035;
      g.save(); g.translate(bx, by); g.transform(1 + 0.022 * q, 0, sw, 1 - 0.03 * q, 0, 0);
      g.drawImage(atlas, sx, sy, w, h, -u.base[0], -u.base[1], w, h); g.restore();
    }
    g.globalCompositeOperation = 'lighter';
    // Lava: the cracks pulse, and two bands of brighter lava run down them.
    const L = FX.lava, [lx, ly, lw, lh] = L.src;
    g.globalAlpha = 0.3 + 0.22 * Math.sin(t * 1.3);
    g.drawImage(atlas, lx, ly, lw, lh, L.at[0], L.at[1], lw * L.scale, lh * L.scale);
    for (let b = 0; b < 2; b++) {
      const yy = (t * 14 + b * lh / 2) % lh;
      for (let j = 0; j < 3; j++) {
        const s0 = yy + j * 7, hh = Math.min(7, lh - s0);
        if (hh <= 0) continue;
        g.globalAlpha = [0.4, 0.85, 0.4][j];
        g.drawImage(atlas, lx, ly + s0, lw, hh, L.at[0], L.at[1] + s0 * L.scale, lw * L.scale, hh * L.scale);
      }
    }
    // Tide: two caustic frames cross-fade and drift a little.
    const W = FX.water, a = 0.5 + 0.5 * Math.sin(t * 0.9);
    W.src.forEach(([wx, wy, ww, wh], j) => {
      const f = j ? 1 - a : a, ox = Math.sin(t * 0.5 + j * 2) * 3, oy = Math.cos(t * 0.4 + j) * 2;
      g.globalAlpha = 0.25 + 0.6 * f; g.drawImage(atlas, wx, wy, ww, wh, W.at[0] + ox, W.at[1] + oy, ww * W.scale, wh * W.scale);
    });
  }
  g.globalCompositeOperation = 'lighter';
  // Sparks rise from the crater.
  const [cx, cy] = FX.crater;
  for (let i = 0, k = n(8); i < k; i++) {
    const life = 2.6 + r(i + 80) * 1.6, age = (t + r(i + 90) * life) % life, p = age / life;
    dot(g, S.ember, cx + (r(i + 100) - 0.5) * 50 + Math.sin(t * 2 + i) * 6 * p, cy - 8 - p * (90 + r(i + 110) * 60), 9 + r(i) * 5, Math.sin(Math.PI * p) * 0.9);
  }
  // The falls stream down: streaks clipped to each fall.
  g.save(); g.beginPath(); for (const f of FX.falls) poly(g, f); g.clip();
  g.globalAlpha = 0.5; g.strokeStyle = '#e8ffff'; g.lineWidth = 2.2; g.lineCap = 'round'; g.beginPath();
  for (const f of FX.falls) {
    const x0 = Math.min(...f.map(p => p[0])), x1 = Math.max(...f.map(p => p[0])), y0 = Math.min(...f.map(p => p[1])), hh = PHt - y0 + 60;
    for (let i = 0, k = n(14); i < k; i++) {
      const x = x0 + r(i + x0) * (x1 - x0), len = 18 + r(i + 7) * 30, y = y0 - 50 + ((t * (90 + r(i + 3) * 60) + r(i + 11) * hh) % hh);
      g.moveTo(x, y); g.lineTo(x + 1, y + len);
    }
  }
  g.stroke(); g.restore();
  // Snow over Frost.
  const [sx0, sy0, sx1, sy1] = FX.snow, sh = sy1 - sy0;
  for (let i = 0, k = n(36); i < k; i++) {
    const p = ((t * (18 + r(i + 120) * 16)) / sh + r(i + 130)) % 1, x = sx0 + r(i + 140) * (sx1 - sx0) + Math.sin(t * 0.8 + i) * 12;
    dot(g, S.white, x, sy0 + p * sh, 4 + r(i + 150) * 4, Math.min(1, p * 6, (1 - p) * 3) * 0.85);
  }
  // Crystals: random twinkles, a few at a time.
  const C = FX.crystals;
  for (let i = 0, k = n(7); i < k; i++) {
    const life = 0.9 + r(i + 160) * 0.7, cyc = Math.floor((t + r(i + 170) * 9) / life), p = ((t + r(i + 170) * 9) / life) % 1;
    const [x, y] = C[Math.floor(r(cyc * 7 + i * 31) * C.length)];
    dot(g, S.spark, x + (r(cyc + i) - 0.5) * 16, y + (r(cyc + i + 5) - 0.5) * 16, 12 + r(i) * 12, Math.sin(Math.PI * p));
  }
  // Fireflies drift and blink over the Meadow.
  const [fx, fy, rx, ry] = FX.flies;
  for (let i = 0, k = n(10); i < k; i++) {
    const x = fx + rx * Math.sin(t * (0.13 + r(i + 180) * 0.15) + i * 2.1) * (0.4 + r(i + 190) * 0.6), y = fy + ry * Math.sin(t * (0.17 + r(i + 200) * 0.13) + i * 1.3) * (0.4 + r(i + 210) * 0.6);
    dot(g, S.fly, x, y, 10 + r(i) * 4, Math.max(0, Math.sin(t * (1 + r(i + 220)) + i)) ** 2);
  }
  g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
}
