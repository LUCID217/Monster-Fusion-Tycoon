// ============================================================================
// ui_fusion_reveal.js — the fusion moment (Eugene's playtests, 17 Dec 2026).
// Tap Fuse: a full-screen glowing double helix opens at once (the parents' element colours, pulsing, light running
// top to bottom). After CONFIG.ui.fusionReveal.tapCloseAfterMs a tap closes it and the fusion keeps running; left
// alone it closes itself after maxOpenMs, or turns into the payoff if the fusion finishes first. Back in the Fusion
// Chamber a small helix brews in the stage while the timer runs. On completion: straight to the payoff (the card pops
// with a ding and a burst of sparkles, "NEW!" for a first-time species); with finishBurst on, a short full-screen
// helix burst plays first.
// Presentation only: the outcome is sealed on Fuse and the child is made, saved and in the Bestiary before the card
// shows (tryResolveFusion), so nothing here can change timers, odds, results, costs or saves. Canvas 2D with
// pre-drawn glow sprites (no blur filters, no shadowBlur) so it holds 60 fps on a mid phone; prewarmReveal() builds
// the sprites and the audio context on the Fuse tap. Respects prefers-reduced-motion (still helix, short, no flash,
// no burst) and CONFIG.ui.fusionReveal.sound.
// ============================================================================

import { CONFIG, ELEMENTS } from './config.js';
import { muted, onMuteChange } from './sound.js';
import { effectDpr, dense, wake, frame as paced } from './etsao.js';
import { clearLowToasts, mountArt, esc, levelText, depthText } from './ui.js';
import { tapShield } from './ui_burst.js';
import { addHiPicture } from './ui_card.js';
import { rarityColor, displayName } from './creature.js';
import { lineageRecord } from './lineage.js';

const R = () => CONFIG.ui.fusionReveal;

/** True when the player asked the system for less motion. */
export function reducedMotion() {
  try { return !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches; } catch { return false; }
}

/** The reveal's timings for a child of this rarity (ms). Pure: the tests read it. */
export function revealTiming(rarity = 'common', reduced = reducedMotion()) {
  const cfg = R();
  const tier = Math.max(0, CONFIG.rarity.order.indexOf(rarity));
  return {
    tapCloseAfterMs: cfg.tapCloseAfterMs,
    maxOpenMs: reduced ? cfg.reducedMs : cfg.maxOpenMs,
    burstMs: reduced ? Math.min(cfg.burstMs, cfg.reducedMs) : cfg.burstMs,
    sparkles: reduced ? 0 : cfg.sparkles[tier] ?? cfg.sparkles[0],
  };
}

/** The reveal plays for real players; under an automated browser only when a test asks (window.__mftFusionReveal),
 *  so the older tests that fuse, resolve fusions and click on are not held behind the overlay. */
export function revealEnabled() {
  if (!R().enabled) return false;
  try { if (navigator.webdriver && !window.__mftFusionReveal) return false; } catch { /* no navigator: play */ }
  return true;
}

// --- glow sprites (pre-drawn once per colour: drawImage is cheap, live gradients and blur are not) -------------
const SPRITE_PX = 256;
const sprites = new Map();
/** The pre-drawn glow sprite for a colour (shared with the egg hatch, ui_hatch.js: one particle look, one cache). */
export function glowSpriteFor(color) { return glowSprite(color); }
function glowSprite(color) {
  let c = sprites.get(color);
  if (c) return c;
  c = document.createElement('canvas');
  const S = SPRITE_PX; // sized for on-screen size x DPR (a ~50px glow at 3x is 150px), so it is never scaled up
  c.width = c.height = S;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  grad.addColorStop(0, '#ffffff');
  grad.addColorStop(0.18, color);
  grad.addColorStop(0.5, color + '55');
  grad.addColorStop(1, color + '00');
  g.fillStyle = grad;
  g.fillRect(0, 0, S, S);
  sprites.set(color, c);
  return c;
}

// --- sound (WebAudio, synthesised: no asset, no download) ------------------------------------------------------
let actx = null;
/** The one shared WebAudio context (null when CONFIG.ui.fusionReveal.sound is off or audio is missing). Also used by
 *  the chest burst (ui_burst.js), so the game keeps one context and one sound switch. */
export function gameAudio() { return audio(); }
function audio() {
  if (!R().sound || muted() || document.visibilityState === 'hidden') return null;
  try {
    if (!actx) { const A = window.AudioContext || window.webkitAudioContext; if (!A) return null; actx = new A(); }
    if (actx.state === 'suspended') actx.resume().catch(() => {});
    return actx;
  } catch { return null; }
}
// Mute and a hidden tab both suspend the context, so nothing already playing keeps sounding.
const quiet = () => { if (actx && (muted() || document.visibilityState === 'hidden')) actx.suspend().catch(() => {}); };
onMuteChange(quiet);
document.addEventListener('visibilitychange', quiet);
function tone(ctx, freq, at, len, peak, type = 'sine') {
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.value = freq;
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(peak, at + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, at + len);
  o.connect(g).connect(ctx.destination);
  o.start(at); o.stop(at + len + 0.05);
}
/** A short run of notes on the shared context (the Ring's sounds): { notes, gapS, lenS, peak, type }. */
export function playNotes({ notes, gapS, lenS, peak, type }) {
  const ctx = audio();
  if (!ctx) return;
  notes.forEach((freq, i) => tone(ctx, freq, ctx.currentTime + 0.02 + i * gapS, lenS, peak, type));
}
/** The reveal's ding (shared with the egg hatch, ui_hatch.js). */
export function playRevealDing(tier = 0) { playDing(tier); }
/** A gentle two-note ding, then a short glitter of high blips (more for rarer). */
function playDing(tier) {
  const ctx = audio();
  if (!ctx) return;
  const v = R().volume, t = ctx.currentTime + 0.02;
  tone(ctx, 1318.5, t, 1.2, v);          // E6
  tone(ctx, 1975.5, t + 0.07, 1.4, v * 0.8); // B6
  const notes = [2637, 3136, 3520, 3951, 4699, 5274];
  for (let i = 0; i < 3 + tier; i++) tone(ctx, notes[(i * 3) % notes.length], t + 0.18 + i * 0.07, 0.18, v * 0.25, 'triangle');
}

/** Build the sprites and wake the audio context on the Fuse tap (a user gesture), so the reveal's first frame
 *  and first sound never stall. Safe to call more than once. */
export function prewarmReveal(elements = []) {
  for (const k of [...elements, 'ember', 'stone', 'frost', 'tide', 'grove']) glowSprite(ELEMENTS[k]?.color || '#ffd36b');
  glowSprite('#ffffff'); glowSprite('#ffd36b');
  audio();
}

// --- the helix -----------------------------------------------------------------------------------------------
/**
 * Draw one frame of the double helix into a 2D context (CSS pixels). `t` is ms since it started; `power` (0-1)
 * speeds the spin and the light; `pulse` scales the breathing. Two strands in the parents' colours, rungs between,
 * and bright bands of light running down from the top.
 */
export function drawHelix(g, w, h, t, { colA, colB, power = 0.5, pulse = 1, bands = 1, still = false }) {
  // Sample two opposing spirals in depth. Draw the far glass, then the
  // connectors, then the near glass so each crossing has a legible overpass.
  const cx = w / 2, span = h * .89, top = (h - span) / 2;
  const breathe = still ? 1 : 1 + .032 * pulse * Math.sin(t / 235);
  const radius = Math.min(w * .31, span * .19) * breathe;
  const spin = still ? .45 : t * (.001 + .0024 * power);
  const unit = Math.min(w * .024, span * .016);
  const n = h < 250 ? 48 : 128;
  const strands = [colA, colB].map((colour, side) => {
    const points = [];
    for (let i = 0; i <= n; i++) {
      const u = i / n, a = 4.25 * Math.PI * u + spin + side * Math.PI;
      const phase = (u + (still ? 0 : t / (2350 - 800 * power))) * bands;
      const light = Math.pow(Math.cos(phase * Math.PI), 12);
      points.push({ x: cx + radius * Math.sin(a), y: top + u * span, z: Math.cos(a), light });
    }
    return { colour, points, glow: glowSprite(colour) };
  });
  g.save();
  g.lineCap = 'round';
  const line = (a, b, width, ink, shift = 0) => {
    g.beginPath(); g.moveTo(a.x + shift, a.y - shift); g.lineTo(b.x + shift, b.y - shift);
    g.lineWidth = width; g.strokeStyle = ink; g.stroke();
  };
  for (const front of [false, true]) {
    if (front) {
      for (let i = 0; i <= n; i += n / 16) {
        const a = strands[0].points[i], b = strands[1].points[i];
        g.globalAlpha = .84;
        line(a, b, unit * .63, '#88471c');
        line(a, b, unit * .44, '#ffc361');
        line(a, b, unit * .16, '#fffbdc', unit * .12);
      }
    }
    for (const { points, colour, glow } of strands) {
      // Paint each layer along the full arc before the next bevel.
      for (let layer = 0; layer < 5; layer++) {
        for (let i = 1; i <= n; i++) {
          const a = points[i - 1], b = points[i];
          if ((a.z + b.z >= 0) !== front) continue;
          const r = unit * (1 + .22 * b.z);
          g.globalAlpha = front ? 1 : .78;
          if (!layer) {
            const size = r * (4 + 2.8 * b.light);
            g.globalAlpha *= .33;
            g.drawImage(glow, b.x - size, b.y - size, size * 2, size * 2);
          } else if (layer === 1) line(a, b, r * 2.2, '#472d42');
          else if (layer === 2) line(a, b, r * 1.97, '#ffe2a1');
          else if (layer === 3) line(a, b, r * 1.62, colour);
          else {
            g.globalAlpha *= .58 + .4 * b.light;
            line(a, b, r * (.28 + .46 * b.light), '#fffffc', r * .26);
          }
        }
      }
      for (let i = 0; i <= n; i += n / 16) {
        const p = points[i];
        if ((p.z >= 0) !== front) continue;
        const r = unit * (1.28 + .2 * p.z + .26 * p.light);
        g.globalAlpha = front ? 1 : .8;
        const gem = g.createRadialGradient(p.x - .33*r, p.y - .36*r, 0, p.x, p.y, r);
        ['#ffffff', '#fffae5', colour, '#6f421c', '#ffecac', '#d68335'].forEach((c, j) =>
          gem.addColorStop([0, .17, .56, .72, .84, 1][j], c));
        g.fillStyle = gem; g.beginPath(); g.arc(p.x, p.y, r, 0, 2 * Math.PI); g.fill();
      }
    }
  }
  g.restore();
}

/** The two parents' element colours for a fused child (from the lineage ledger), or the child's own. */
export function parentColors(child) {
  const rec = lineageRecord(child.id);
  const a = rec?.a?.element || child.element, b = rec?.b?.element || child.element;
  const ca = ELEMENTS[a]?.color || '#ffd36b';
  let cb = ELEMENTS[b]?.color || ca;
  if (cb === ca) cb = ELEMENTS[b]?.palette?.[2] || '#ffffff'; // same element: its light accent, so two strands show
  return [ca, cb];
}

// Real pixel ratio (cap 3). Frame-time guard: if frames average >20 ms over 1 s, step the cap down to 2 for good.
let dprCap = 3, ftSum = 0, ftN = 0, ftT0 = 0, ftLast = 0;
function frameGuard() {
  const now = performance.now();
  if (ftLast && now - ftLast < 250) { ftSum += now - ftLast; ftN++; } else { ftSum = 0; ftN = 0; ftT0 = now; }
  ftLast = now;
  if (now - ftT0 >= 1000) {
    if (dprCap > 2 && ftN > 10 && ftSum / ftN > 20) dprCap = 2;
    ftSum = 0; ftN = 0; ftT0 = now;
  }
}
function sizeCanvas(cv) {
  frameGuard();
  const dpr = Math.min(dprCap, effectDpr()); // ETSAO: a lower render scale is upscaled by the browser (UI stays native)
  const w = cv.clientWidth, h = cv.clientHeight;
  if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
  const g = cv.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { g, w, h };
}

// --- the small helix on the brewing screen --------------------------------------------------------------------
/** Start the brewing helix on a canvas already in the den; it stops itself once the canvas leaves the page or its
 *  tab is hidden (the den starts it again), and runs at ETSAO's pace. */
export function runMiniHelix(cv, elements) {
  if (cv.dataset.running) return;
  cv.dataset.running = '1';
  const [colA, colB] = elements.map(k => ELEMENTS[k]?.color || '#ffd36b');
  const colB2 = colB === colA ? (ELEMENTS[elements[1]]?.palette?.[2] || '#ffffff') : colB;
  const still = reducedMotion(), t0 = performance.now();
  const draw = now => {
    if (!cv.isConnected || !cv.clientWidth) { delete cv.dataset.running; return; } // gone, or on a tab nobody is looking at
    const { g, w, h } = sizeCanvas(cv);
    g.clearRect(0, 0, w, h);
    drawHelix(g, w, h, now - t0, { colA, colB: colB2, power: 0.2, pulse: 0.6, still });
    if (!still) paced(draw);
  };
  paced(draw);
}

// --- the full-screen overlay: helix on Fuse, optional burst, then the card -------------------------------------
// One overlay at a time: open = { ov, cv, phase: 'helix' | 'burst' | 'card', ... }.
let open = null;

/** Rarity-scaled sparkle burst framing the card r: out from its centre and edges, then raining down over it. Small
 *  particles, gone within ~1.8 s so the card reads after. A small seeded generator (the source scan allows no unseeded random). */
function makeBurst(n, r, colors) {
  let s = 0x9e3779b9 ^ n;
  const rnd = () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return ((s >>> 0) % 10000) / 10000; };
  const out = [];
  const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
  for (let i = 0; i < n; i++) {
    let x, y, a, sp;
    if (i % 4 === 0) { a = rnd() * Math.PI * 2; x = cx; y = cy; sp = 120 + rnd() * 220; } // out from the centre
    else { // along the card's edge, thrown outward
      const t = rnd() * 2 * (r.width + r.height) , side = t < r.width ? 0 : t < r.width + r.height ? 1 : t < 2 * r.width + r.height ? 2 : 3;
      if (side === 0) { x = r.left + t; y = r.top; a = -Math.PI / 2; }
      else if (side === 1) { x = r.right; y = r.top + (t - r.width); a = 0; }
      else if (side === 2) { x = r.right - (t - r.width - r.height); y = r.bottom; a = Math.PI / 2; }
      else { x = r.left; y = r.bottom - (t - 2 * r.width - r.height); a = Math.PI; }
      a += (rnd() - 0.5) * 1.6; sp = 50 + rnd() * 200;
    }
    out.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 60, life: 1100 + rnd() * 700, age: 0,
      size: 1.8 + rnd() * 3, col: colors[i % colors.length], spin: rnd() * 6, glitter: i % 3 === 0 });
  }
  return out;
}

function elementColors(elements) {
  const [a, b] = [elements[0], elements[1] ?? elements[0]];
  const ca = ELEMENTS[a]?.color || '#ffd36b';
  let cb = ELEMENTS[b]?.color || ca;
  if (cb === ca) cb = ELEMENTS[b]?.palette?.[2] || '#ffffff';
  return [ca, cb];
}

function setPhase(o, phase) {
  o.phase = phase; o.ov.dataset.phase = phase; o.phaseAt = performance.now();
  if (!o.raf) { o.last = performance.now(); o.raf = requestAnimationFrame(o.frame); }
}

function teardown(o) {
  o.phase = 'closed'; cancelAnimationFrame(o.raf); o.raf = 0; o.ov.remove();
  if (open === o) open = null;
}

function mount(colA, colB, label) {
  const reduced = reducedMotion();
  const ov = document.createElement('div');
  ov.id = 'fusion-reveal';
  ov.className = reduced ? 'fr reduced' : 'fr';
  ov.setAttribute('role', 'dialog');
  ov.setAttribute('aria-label', label);
  ov.innerHTML = '<canvas class="fr-canvas"></canvas><div class="fr-hint">Tap to return to the Fusion Chamber</div>';
  document.body.appendChild(ov);
  const o = { ov, cv: ov.querySelector('.fr-canvas'), colA, colB, reduced, phase: '', phaseAt: 0, raf: 0, last: 0,
    timing: revealTiming('common', reduced), tier: 0, burst: [], child: null, isNew: false, done: null };
  ov.addEventListener('pointerdown', e => {
    const el = performance.now() - o.phaseAt;
    if (o.phase === 'helix' && el >= o.timing.tapCloseAfterMs) teardown(o); // the fusion keeps running
    else if (o.phase === 'card' && el >= R().cardMinMs) { tapShield(e); teardown(o); o.done?.(true); } // the lift of this tap must not press what is underneath
  });
  o.frame = now => frame(o, now);
  open = o;
  clearLowToasts({ hints: true });
  return o;
}

function showCard(o) {
  const child = o.child;
  setPhase(o, 'card');
  o.ov.querySelector('.fr-hint')?.remove();
  const color = rarityColor(child);
  const card = document.createElement('div');
  card.className = 'fr-card section';
  card.style.borderColor = color;
  card.innerHTML = `${o.isNew ? '<div class="fr-new">NEW!</div>' : ''}
    <div class="dim">A new creature emerges!</div>
    <div class="fr-pic"><div class="fr-art"></div></div>
    <h2>${esc(displayName(child))}</h2>
    <div class="dim">${levelText(child)} · <span class="rarity-tag" style="--rarity:${color}">${esc(child.rarity)}</span> · ${depthText(child)}</div>
    ${o.isNew ? '<div class="gold fr-dex">✦ New species! Added to your Bestiary.</div>' : ''}
    <button class="primary fr-ok">Wonderful!</button>`;
  o.ov.appendChild(card);
  mountArt(card.querySelector('.fr-art'), child);
  addHiPicture(card, child); // the sharp picture on top, as on the creature card
  card.querySelector('.fr-ok').addEventListener('click', e => {
    e.stopPropagation();
    if (o.phase === 'card' && performance.now() - o.phaseAt >= R().cardMinMs) { teardown(o); o.done?.(true); }
  });
  const r = card.getBoundingClientRect();
  wake(); // ETSAO: full frame rate while the burst plays
  o.burst = makeBurst(dense(o.timing.sparkles), r, ['#ffd36b', '#ffffff', o.colA, o.colB, color]);
  if (o.timing.sparkles > 0 && !o.fx) { // a pointer-events:none layer above the card, so the sparkles are in front of it
    o.fx = document.createElement('canvas'); o.fx.className = 'fr-fx'; o.ov.appendChild(o.fx);
  }
  playDing(o.tier);
}

function frame(o, now) {
  if (o.phase === 'closed') return;
  const dt = Math.min(50, now - o.last); o.last = now;
  const el = now - o.phaseAt;
  const { g, w, h } = sizeCanvas(o.cv);
  g.clearRect(0, 0, w, h);
  const helix = (power, bands) => {
    g.save(); g.translate(0, h * 0.08);
    drawHelix(g, w, h * 0.8, now, { colA: o.colA, colB: o.colB, power: o.reduced ? 0 : power, pulse: 1, bands, still: o.reduced });
    g.restore();
  };
  if (o.phase === 'helix') {
    if (el >= o.timing.maxOpenMs) { teardown(o); return; } // closes itself; the fusion keeps running
    o.ov.classList.toggle('fr-can-close', el >= o.timing.tapCloseAfterMs);
    helix(0.45, 2);
  } else if (o.phase === 'burst') {
    if (el >= o.timing.burstMs) { showCard(o); o.raf = requestAnimationFrame(o.frame); return; }
    const p = el / o.timing.burstMs;
    helix(0.5 + 0.5 * p, 3);
    if (!o.reduced && p > 0.7) { g.fillStyle = `rgba(255,255,255,${((p - 0.7) * 2).toFixed(3)})`; g.fillRect(0, 0, w, h); } // a soft swell, no strobe
  } else if (o.phase === 'card') {
    const fade = 1 - Math.min(1, el / 350);
    if (!o.reduced && fade > 0) { g.fillStyle = `rgba(255,255,255,${(0.4 * fade).toFixed(3)})`; g.fillRect(0, 0, w, h); }
    const fx = o.fx ? sizeCanvas(o.fx) : null;
    if (fx) fx.g.clearRect(0, 0, fx.w, fx.h);
    const fg = fx ? fx.g : null;
    for (const q of o.burst) {
      q.age += dt; if (q.age > q.life) continue;
      q.vy += 320 * dt / 1000; q.vx *= 0.97; q.vy *= 0.985; q.x += q.vx * dt / 1000; q.y += q.vy * dt / 1000;
      const a = 1 - q.age / q.life;
      fg.globalAlpha = q.glitter ? a * (0.5 + 0.5 * Math.sin(q.age / 40 + q.spin)) : a;
      if (q.glitter) { fg.fillStyle = q.col; fg.save(); fg.translate(q.x, q.y); fg.rotate(q.spin + q.age / 200); fg.fillRect(-q.size / 2, -q.size / 2, q.size, q.size); fg.restore(); }
      else { const s = q.size * 1.8; fg.drawImage(glowSprite(q.col), q.x - s, q.y - s, s * 2, s * 2); }
    }
    if (fg) fg.globalAlpha = 1;
    o.burst = o.burst.filter(q => q.age <= q.life);
    if (!o.burst.length && el > 400) { o.raf = 0; return; } // the card sits still: no frames burned
  }
  o.raf = requestAnimationFrame(o.frame);
}

/**
 * Tap Fuse: open the full-screen helix in the two parents' colours. A tap closes it after tapCloseAfterMs; it closes
 * itself after maxOpenMs; if the fusion finishes while it is up, playFusionReveal turns it into the payoff.
 */
export function openFusionHelix(elements) {
  if (open || !revealEnabled()) return false;
  const [colA, colB] = elementColors(elements);
  prewarmReveal(elements);
  setPhase(mount(colA, colB, 'Your creatures are fusing'), 'helix');
  return true;
}

/**
 * The payoff for a child that already exists. Resolves when the keeper closes the card. Straight to the card, or with
 * CONFIG.ui.fusionReveal.finishBurst a short full-screen helix burst first. Reuses the Fuse helix if it is still up.
 */
export function playFusionReveal(child, { isNew = false } = {}) {
  if (!child || (open && open.phase !== 'helix')) return Promise.resolve(false);
  const [colA, colB] = parentColors(child);
  prewarmReveal([]);
  const o = open || mount(colA, colB, 'A new creature is born');
  o.ov.setAttribute('aria-label', 'A new creature is born');
  o.ov.classList.remove('fr-can-close');
  Object.assign(o, { colA, colB, child, isNew, tier: Math.max(0, CONFIG.rarity.order.indexOf(child.rarity)), timing: revealTiming(child.rarity, o.reduced) });
  const finished = new Promise(r => { o.done = r; });
  if (R().finishBurst) { o.ov.querySelector('.fr-hint')?.remove(); setPhase(o, 'burst'); }
  else showCard(o);
  return finished;
}

/** Is a payoff (burst or card) up right now. The Fuse helix alone does not count: the payoff takes it over. */
export function revealOpen() { return !!open && open.phase !== 'helix'; }

/** The overlay's phase ('helix', 'burst', 'card') or null. */
export function revealPhase() { return open?.phase || null; }
