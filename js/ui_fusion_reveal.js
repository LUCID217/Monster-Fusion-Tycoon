// ============================================================================
// ui_fusion_reveal.js — the fusion moment (Eugene's playtest, 17 Dec 2026).
// While a fusion brews the Fusion Chamber shows a small glowing double helix; when it resolves, a big one fills
// most of the screen (4 s for a common up to 10 s for a mythic, in the two parents' element colours), then the
// newborn's card lands with a ding and a burst of sparkles (bigger for rarer; "NEW!" for a first-time species).
// Presentation only: the child is already made, saved and in the Bestiary before this starts (tryResolveFusion),
// so nothing here can change odds, results, costs or saves. Canvas 2D with pre-drawn glow sprites (no blur
// filters, no shadowBlur) so it holds 60 fps on a mid phone; prewarmReveal() builds the sprites and the audio
// context on the Fuse tap, so the first frame never stutters. Respects prefers-reduced-motion (short, no flash,
// no burst) and CONFIG.ui.fusionReveal.sound.
// ============================================================================

import { CONFIG, ELEMENTS } from './config.js';
import { mountArt, esc, levelText, depthText } from './ui.js';
import { rarityColor, displayName } from './creature.js';
import { lineageRecord } from './lineage.js';

const R = () => CONFIG.ui.fusionReveal;

/** True when the player asked the system for less motion. */
export function reducedMotion() {
  try { return !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches; } catch { return false; }
}

/** How long the big helix plays for a child of this rarity (ms). Pure: the tests read it. */
export function revealTiming(rarity, reduced = reducedMotion()) {
  const cfg = R();
  const helixMs = reduced ? cfg.reducedMs : (cfg.helixMs[rarity] ?? cfg.helixMs.common);
  const tier = Math.max(0, CONFIG.rarity.order.indexOf(rarity));
  return { helixMs, skipAfterMs: cfg.skipAfterMs, sparkles: reduced ? 0 : cfg.sparkles[tier] ?? cfg.sparkles[0] };
}

/** The reveal plays for real players; under an automated browser only when a test asks (window.__mftFusionReveal),
 *  so the older tests that resolve fusions and click on are not held behind a 4-10 s overlay. */
export function revealEnabled() {
  if (!R().enabled) return false;
  try { if (navigator.webdriver && !window.__mftFusionReveal) return false; } catch { /* no navigator: play */ }
  return true;
}

// --- glow sprites (pre-drawn once per colour: drawImage is cheap, live gradients and blur are not) -------------
const sprites = new Map();
function glowSprite(color) {
  let c = sprites.get(color);
  if (c) return c;
  c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, '#ffffff');
  grad.addColorStop(0.18, color);
  grad.addColorStop(0.5, color + '55');
  grad.addColorStop(1, color + '00');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  sprites.set(color, c);
  return c;
}

// --- sound (WebAudio, synthesised: no asset, no download) ------------------------------------------------------
let actx = null;
/** The one shared WebAudio context (null when CONFIG.ui.fusionReveal.sound is off or audio is missing). Also used by
 *  the chest burst (ui_burst.js), so the game keeps one context and one sound switch. */
export function gameAudio() { return audio(); }
function audio() {
  if (!R().sound) return null;
  try {
    if (!actx) { const A = window.AudioContext || window.webkitAudioContext; if (!A) return null; actx = new A(); }
    if (actx.state === 'suspended') actx.resume().catch(() => {});
    return actx;
  } catch { return null; }
}
function tone(ctx, freq, at, len, peak, type = 'sine') {
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.value = freq;
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(peak, at + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, at + len);
  o.connect(g).connect(ctx.destination);
  o.start(at); o.stop(at + len + 0.05);
}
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
  const cx = w / 2, top = h * 0.04, bot = h * 0.96, span = bot - top;
  const breathe = still ? 1 : 1 + 0.035 * pulse * Math.sin(t / 140);
  const amp = Math.min(w * 0.3, span * 0.2) * breathe;
  const turns = 2.2, spin = still ? 0 : t * (0.0016 + 0.004 * power);
  const scale = Math.min(1, Math.max(0.35, h / 650)); // dot size follows the helix height (small brewing helix)
  const N = 54, sA = glowSprite(colA), sB = glowSprite(colB), sW = glowSprite('#ffffff');
  const flowMs = 1500 - 700 * power;
  const flows = [];
  if (!still) for (let k = 0; k < bands; k++) flows.push(top + (((t / flowMs) + k / bands) % 1) * span);
  const pts = [];
  for (let i = 0; i <= N; i++) {
    const y = top + (span * i) / N, th = (i / N) * turns * Math.PI * 2 + spin;
    let glow = 0;
    for (const fy of flows) glow = Math.max(glow, 1 - Math.min(1, Math.abs(y - fy) / (span * 0.09)));
    pts.push({ y, xa: cx + amp * Math.sin(th), xb: cx - amp * Math.sin(th), za: Math.cos(th), glow });
  }
  // Rungs first (behind the strand lights).
  g.lineWidth = 2;
  for (let i = 0; i <= N; i += 3) {
    const p = pts[i];
    g.strokeStyle = `rgba(255,255,255,${(0.12 + 0.5 * p.glow).toFixed(3)})`;
    g.beginPath(); g.moveTo(p.xa, p.y); g.lineTo(p.xb, p.y); g.stroke();
  }
  // Strand lights: the back strand first, nearer and lit points bigger.
  const dot = (spr, x, y, z, glow) => {
    const s = (14 + 10 * (z + 1) / 2) * (1 + 0.9 * glow) * breathe * scale;
    g.globalAlpha = 0.45 + 0.35 * (z + 1) / 2 + 0.2 * glow;
    g.drawImage(spr, x - s, y - s, s * 2, s * 2);
    if (glow > 0.55) { g.globalAlpha = glow * 0.8; g.drawImage(sW, x - s * 0.6, y - s * 0.6, s * 1.2, s * 1.2); }
  };
  for (const p of pts) { if (p.za < 0) dot(sA, p.xa, p.y, p.za, p.glow); if (-p.za < 0) dot(sB, p.xb, p.y, -p.za, p.glow); }
  for (const p of pts) { if (p.za >= 0) dot(sA, p.xa, p.y, p.za, p.glow); if (-p.za >= 0) dot(sB, p.xb, p.y, -p.za, p.glow); }
  g.globalAlpha = 1;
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

function sizeCanvas(cv) {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = cv.clientWidth, h = cv.clientHeight;
  if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
  const g = cv.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { g, w, h };
}

// --- the small helix on the brewing screen --------------------------------------------------------------------
/** Start the brewing helix on a canvas already in the den; it stops itself once the canvas leaves the page. */
export function runMiniHelix(cv, elements) {
  if (cv.dataset.running) return;
  cv.dataset.running = '1';
  const [colA, colB] = elements.map(k => ELEMENTS[k]?.color || '#ffd36b');
  const colB2 = colB === colA ? (ELEMENTS[elements[1]]?.palette?.[2] || '#ffffff') : colB;
  const still = reducedMotion(), t0 = performance.now();
  const frame = now => {
    if (!cv.isConnected) return;
    const { g, w, h } = sizeCanvas(cv);
    g.clearRect(0, 0, w, h);
    drawHelix(g, w, h, now - t0, { colA, colB: colB2, power: 0.2, pulse: 0.6, still });
    if (!still) requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

// --- the big reveal -------------------------------------------------------------------------------------------
let open = null; // the overlay while it is up

/** Rarity-scaled burst of sparkles and glitter from (x, y). A small seeded generator (the source scan allows no unseeded random). */
function makeBurst(n, x, y, colors) {
  let s = 0x9e3779b9 ^ n;
  const rnd = () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return ((s >>> 0) % 10000) / 10000; };
  const out = [];
  for (let i = 0; i < n; i++) {
    const a = rnd() * Math.PI * 2, sp = 90 + rnd() * 300;
    out.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 140, life: 1400 + rnd() * 1300, age: 0,
      size: 3 + rnd() * 6, col: colors[i % colors.length], spin: rnd() * 6, glitter: i % 3 === 0 });
  }
  return out;
}

/**
 * Play the fusion reveal for a child that already exists. Resolves when the keeper closes the card.
 * Tap anywhere after skipAfterMs jumps to the card; the card itself always shows.
 */
export function playFusionReveal(child, { isNew = false } = {}) {
  if (open || !child) return Promise.resolve(false);
  const reduced = reducedMotion();
  const timing = revealTiming(child.rarity, reduced);
  const tier = Math.max(0, CONFIG.rarity.order.indexOf(child.rarity));
  const [colA, colB] = parentColors(child);
  prewarmReveal([]);
  const ov = document.createElement('div');
  ov.id = 'fusion-reveal';
  ov.className = reduced ? 'fr reduced' : 'fr';
  ov.dataset.phase = 'helix';
  ov.dataset.helixMs = String(timing.helixMs);
  ov.setAttribute('role', 'dialog');
  ov.setAttribute('aria-label', 'A new creature is being born');
  ov.innerHTML = `<canvas class="fr-canvas"></canvas><div class="fr-hint dim">Tap to skip</div>`;
  document.body.appendChild(ov);
  const cv = ov.querySelector('.fr-canvas');
  const t0 = performance.now();
  let phase = 'helix', cardAt = 0, burst = [], last = t0, raf = 0, done;
  const finished = new Promise(r => { done = r; });

  const showCard = () => {
    if (phase !== 'helix') return;
    phase = 'card'; ov.dataset.phase = 'card'; cardAt = performance.now();
    ov.querySelector('.fr-hint')?.remove();
    const color = rarityColor(child);
    const card = document.createElement('div');
    card.className = 'fr-card section';
    card.style.borderColor = color;
    card.innerHTML = `${isNew ? '<div class="fr-new">NEW!</div>' : ''}
      <div class="dim">A new creature emerges!</div>
      <div class="art-big fr-art" style="width:150px;height:150px;margin:6px auto"></div>
      <h2 style="color:${color}">${esc(displayName(child))}</h2>
      <div class="dim">${levelText(child)} · <span style="color:${color}">${esc(child.rarity)}</span> · ${depthText(child)}</div>
      ${isNew ? '<div class="gold fr-dex">✦ New species! Added to your Bestiary.</div>' : ''}
      <button class="primary fr-ok">Wonderful!</button>`;
    ov.appendChild(card);
    mountArt(card.querySelector('.fr-art'), child);
    card.querySelector('.fr-ok').addEventListener('click', e => { e.stopPropagation(); close(); });
    const r = card.getBoundingClientRect();
    burst = makeBurst(timing.sparkles, r.left + r.width / 2, r.top + r.height * 0.35, ['#ffd36b', '#ffffff', colA, colB, color]);
    playDing(tier);
  };
  const close = () => {
    if (phase !== 'card' || performance.now() - cardAt < R().cardMinMs) return;
    phase = 'closed'; cancelAnimationFrame(raf); ov.remove(); open = null; done(true);
  };
  ov.addEventListener('pointerdown', () => {
    const el = performance.now() - t0;
    if (phase === 'helix' && el >= timing.skipAfterMs) showCard();
    else if (phase === 'card') close();
  });

  const frame = now => {
    if (phase === 'closed') return;
    const dt = Math.min(50, now - last); last = now;
    const el = now - t0;
    const { g, w, h } = sizeCanvas(cv);
    g.clearRect(0, 0, w, h);
    if (phase === 'helix') {
      if (el >= timing.helixMs) showCard();
      const p = Math.min(1, el / timing.helixMs);
      g.save(); g.translate(0, h * 0.1);
      drawHelix(g, w, h * 0.78, el, { colA, colB, power: reduced ? 0 : p, pulse: 1, bands: 1 + Math.min(2, tier >> 1), still: reduced });
      g.restore();
      if (!reduced && p > 0.9) { // a soft white swell into the card (no hard strobe)
        g.fillStyle = `rgba(255,255,255,${((p - 0.9) * 4).toFixed(3)})`; g.fillRect(0, 0, w, h);
      }
    }
    if (phase === 'card') {
      const fade = 1 - Math.min(1, (now - cardAt) / 350);
      if (!reduced && fade > 0) { g.fillStyle = `rgba(255,255,255,${(0.4 * fade).toFixed(3)})`; g.fillRect(0, 0, w, h); }
      for (const q of burst) {
        q.age += dt; if (q.age > q.life) continue;
        q.vy += 320 * dt / 1000; q.vx *= 0.97; q.vy *= 0.985; q.x += q.vx * dt / 1000; q.y += q.vy * dt / 1000;
        const a = 1 - q.age / q.life;
        g.globalAlpha = q.glitter ? a * (0.5 + 0.5 * Math.sin(q.age / 40 + q.spin)) : a;
        if (q.glitter) { g.fillStyle = q.col; g.save(); g.translate(q.x, q.y); g.rotate(q.spin + q.age / 200); g.fillRect(-q.size / 2, -q.size / 2, q.size, q.size); g.restore(); }
        else { const s = q.size * 2.2; g.drawImage(glowSprite(q.col), q.x - s, q.y - s, s * 2, s * 2); }
      }
      g.globalAlpha = 1;
      burst = burst.filter(q => q.age <= q.life);
      if (!burst.length && now - cardAt > 400) { raf = 0; return; } // card sits still: no frames burned
    }
    raf = requestAnimationFrame(frame);
  };
  raf = requestAnimationFrame(frame);
  open = { ov, child };
  return finished;
}

/** Is the reveal up right now (the den holds its own reveal card back until it closes). */
export function revealOpen() { return !!open; }
