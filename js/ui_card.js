// ============================================================================
// ui_card.js — the showcase card (briefs 047, 090): a creature as a collectible card, ETS's own design.
// The existing 2D picture sits in a window inside a frame built from its element colours, with the rarity on
// the edge, name and class at the top, power / charm / vitality bars and a one-line blurb from data
// (CONFIG.cards.blurb). Faux 3D, all 2D: the card tilts towards the finger, pointer or arrow keys and springs
// back; the creature layer slides against the frame (parallax); a glare follows the tilt; a thin edge and the
// shadow move with it. Only `transform` and `opacity` change while it moves (no blur, no backdrop-filter, no layout
// per frame). Under prefers-reduced-motion the card stands still with no glare.
// Brief 104: an element effect sits behind the creature layer, inside the window (5 elements × 5 classes, built from
// parts in CONFIG.cards.effects: the element sets the shapes and colours, the class how they move, the rarity how
// strong). It animates (CSS keyframes, transform and opacity only) on window cards; list cards, locked cards and
// reduced motion get a still frame of the same effect. The old foil sheen is gone.
// Registered into ui.js on import (like ui_lineage.js), so ui.js never imports a ui_* module; callers use
// mountShowcase() in ui.js, which falls back to the plain picture when CONFIG.cards.enabled is off.
// ============================================================================

import { CONFIG, ELEMENTS, CLASSES } from './config.js';
import { displayName, grownStats, hybridFamily } from './creature.js';
import { hybridPairOf } from './art.js';
import { setShowcaseBuilder, esc, elementIcons, levelText } from './ui.js';

const PLUM = '#2A2238'; // the art's outline colour (README art direction), not tuning

/** The card's one-line blurb, from CONFIG.cards.blurb: element word + body (or hybrid family) + class phrase. */
export function cardBlurb(c) {
  const w = CONFIG.cards.blurb;
  const family = hybridFamily(hybridPairOf(c));
  const noun = family ? family.toLowerCase() : w.body[c.type];
  const tail = w.cls[CLASSES[c.cls] ? c.cls : 'none'];
  const adj = w.element[c.element];
  if (!noun || !adj) return '';
  return `${/^[aeiou]/i.test(adj) ? 'An' : 'A'} ${adj} ${noun} ${tail}.`;
}

const reducedMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

const STAT_ROWS = [['power', 'Power'], ['charm', 'Charm'], ['vitality', 'Vitality']];

/**
 * Build a showcase card for a creature (or a creature-shaped Dex record). Returns { card, art }: the caller puts
 * `card` on the page and mounts the picture into `art` (ui.js mountShowcase does both).
 * opts: mini (a small stage card: title, picture, hint only; no tilt), locked (the picture drawn dark), title,
 * hint, meta (HTML for the line under the window; default "🔥 Lv 3 · rare"; '' for none), artClass (the picture box's
 * class), className (extra classes on the card), list (brief 102: a list card for the menagerie and the Dex: a mini
 * card with the name (ellipsis), the meta line and `foot`, never tilting; its element effect is a still frame),
 * foot (HTML under the meta line, list cards only).
 */
function showcaseCard(c, opts = {}) {
  const { list = false, locked = false } = opts;
  const mini = opts.mini || list;
  const el = ELEMENTS[c.element] || ELEMENTS.ember;
  const rarity = CONFIG.rarity.colors[c.rarity] ? c.rarity : 'common';
  const elKey = ELEMENTS[c.element] ? c.element : 'ember';
  const card = document.createElement('div');
  card.className = `show-card${mini ? ' mini' : ''}${list ? ' list' : ''}${locked ? ' locked' : ''}${opts.className ? ' ' + opts.className : ''}`;
  card.dataset.rarity = rarity;
  card.style.cssText = `--el:${el.palette[0]};--el-dark:${el.dark};--el-light:${el.palette[3]};--el-accent:${el.palette[2]};--el-mid:${el.palette[1]};--rar:${CONFIG.rarity.colors[rarity]};--plum:${PLUM}`;
  const name = opts.title ?? esc(displayName(c));
  const cls = CLASSES[c.cls];
  const stats = c.stats && Number.isFinite(c.stats.power) ? grownStats(c) : null;
  const meta = opts.meta ?? `${elementIcons(c)} ${levelText(c)} · <span class="sc-rarity">${rarity}</span>`;
  const blurb = mini ? '' : cardBlurb(c);
  card.innerHTML = `
    <div class="sc-shadow"></div>
    <div class="sc-tilt">
      <div class="sc-edge"></div>
      <div class="sc-face">
        <div class="sc-head"><span class="sc-name${list ? ' cname' : ''}">${name}</span>${!mini && cls ? `<span class="sc-cls" title="${esc(cls.role)}">${cls.icon} ${cls.label}</span>` : ''}</div>
        <div class="sc-window">${locked || !CONFIG.cards.effects.enabled ? '' : effectLayer(c, elKey, rarity, { live: !mini && !list && !reducedMotion(), small: mini })}<div class="sc-layer"><div class="sc-art ${opts.artClass ?? 'art-big'}"></div></div></div>
        ${(mini && !list) || !meta ? '' : `<div class="sc-meta${list ? ' cmeta' : ''}">${meta}</div>`}
        ${list && opts.foot ? opts.foot : ''}
        ${!mini && stats ? `<div class="sc-bars">${STAT_ROWS.map(([k, label]) => `<div class="sc-bar" data-stat="${k}"><span>${label}</span>
          <i><b style="transform:scaleX(${(Math.min(100, stats[k] / 2) / 100).toFixed(3)})"></b></i><em class="num">${stats[k]}</em></div>`).join('')}</div>` : ''}
        ${blurb ? `<div class="sc-blurb">${esc(blurb)}</div>` : ''}
        ${opts.hint ? `<div class="dim stage-hint">${opts.hint}</div>` : ''}
        ${mini || locked ? '' : '<div class="sc-glare" aria-hidden="true"></div>'}
      </div>
    </div>`;
  if (!locked && !list && !reducedMotion()) wireTilt(card, displayName(c)); // list cards stay still (brief 102)
  else card.dataset.still = '1';
  return { card, art: card.querySelector('.sc-art') };
}

// --- Tilt: one shared animation loop for the cards that are moving --------------------------------------------

const STEP_MS = 1000 / 60; // the spring steps at a fixed 1/60 s, so it feels the same at any frame rate (not tuning)
const moving = new Set();
let frame = 0, last = 0;

function wireTilt(card, label) {
  const st = { x: 0, y: 0, vx: 0, vy: 0, tx: 0, ty: 0, rect: null, down: false,
    tilt: card.querySelector('.sc-tilt'), layer: card.querySelector('.sc-layer'), edge: card.querySelector('.sc-edge'),
    shadow: card.querySelector('.sc-shadow'), glare: card.querySelector('.sc-glare') };
  card.__tilt = st; // tests and the measurement read the live tilt here
  card.tabIndex = 0;
  card.setAttribute('role', 'img');
  card.setAttribute('aria-label', `${label} card. Arrow keys tilt it.`);
  const max = CONFIG.cards.maxTiltDeg;
  const aim = (nx, ny) => { st.tx = -ny * max; st.ty = nx * max; start(card); };
  const fromPointer = e => {
    if (!st.rect) st.rect = card.getBoundingClientRect(); // one layout read when a press or hover starts, never per move
    const nx = Math.max(-1, Math.min(1, ((e.clientX - st.rect.left) / st.rect.width) * 2 - 1));
    const ny = Math.max(-1, Math.min(1, ((e.clientY - st.rect.top) / st.rect.height) * 2 - 1));
    aim(nx, ny);
  };
  const letGo = () => { st.rect = null; st.down = false; aim(0, 0); };
  card.addEventListener('pointerenter', e => { st.rect = null; if (e.pointerType === 'mouse') fromPointer(e); });
  card.addEventListener('pointerdown', e => { st.rect = null; st.down = true; fromPointer(e); });
  card.addEventListener('pointermove', e => { if (e.pointerType === 'mouse' || st.down) fromPointer(e); });
  card.addEventListener('pointerup', e => { if (e.pointerType === 'mouse') { st.down = false; return; } letGo(); });
  card.addEventListener('pointercancel', letGo); // the page took the gesture (a vertical scroll): spring back
  card.addEventListener('pointerleave', letGo);
  const KEYS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
  card.addEventListener('keydown', e => {
    const k = KEYS[e.key];
    if (!k) return;
    e.preventDefault(); e.stopPropagation(); // the Dex's page-turn keys stay with the card while it has focus
    aim(k[0], k[1]);
  });
  card.addEventListener('keyup', e => { if (KEYS[e.key]) aim(0, 0); });
  card.addEventListener('blur', () => aim(0, 0));
}

function start(card) {
  if (!moving.has(card)) card.classList.add('moving');
  moving.add(card);
  if (!frame) { last = performance.now(); frame = requestAnimationFrame(loop); }
}

function loop(now) {
  const steps = Math.min(8, Math.max(1, Math.round((now - last) / STEP_MS))); // a long stall never springs wildly
  last = now;
  const max = CONFIG.cards.maxTiltDeg;
  for (const card of moving) {
    const st = card.__tilt;
    if (!card.isConnected) { moving.delete(card); continue; }
    for (let i = 0; i < steps; i++) {
      st.vx = (st.vx + (st.tx - st.x) * CONFIG.cards.spring) * CONFIG.cards.damping; st.x += st.vx;
      st.vy = (st.vy + (st.ty - st.y) * CONFIG.cards.spring) * CONFIG.cards.damping; st.y += st.vy;
    }
    const settled = Math.abs(st.tx - st.x) < 0.01 && Math.abs(st.ty - st.y) < 0.01 && Math.abs(st.vx) < 0.01 && Math.abs(st.vy) < 0.01;
    if (settled) { st.x = st.tx; st.y = st.ty; st.vx = st.vy = 0; moving.delete(card); if (!st.x && !st.y) card.classList.remove('moving'); }
    paint(st, max);
  }
  frame = moving.size ? requestAnimationFrame(loop) : 0;
}

/** Write one frame: transforms and opacity only. */
function paint(st, max) {
  const k = CONFIG.cards;
  const nx = st.y / max, ny = -st.x / max; // -1..1, where the card leans
  const mag = Math.min(1, Math.hypot(nx, ny));
  const still = st.x === 0 && st.y === 0;
  const move = (n, px, py, unit = 'px', dy = 0) => still ? '' : `translate3d(${(n[0] * px).toFixed(1)}${unit},${(n[1] * py + dy).toFixed(1)}${unit},0)`;
  st.tilt.style.transform = still ? '' : `perspective(${k.perspectivePx}px) rotateX(${st.x.toFixed(2)}deg) rotateY(${st.y.toFixed(2)}deg)`;
  st.layer.style.transform = move([nx, ny], k.parallaxPx, k.parallaxPx);
  st.edge.style.transform = move([-nx, -ny], k.edgePx, k.edgePx);
  st.shadow.style.transform = move([-nx, -ny], k.shadowPx, k.shadowPx, 'px', k.shadowPx / 2);
  if (st.glare) {
    st.glare.style.transform = move([-nx, -ny], k.glareTravelPct, k.glareTravelPct, '%');
    st.glare.style.opacity = (mag * k.glareMax).toFixed(3);
  }
}

// --- Element effects (brief 104): built from parts, never 25 hand-made looks -----------------------------------
// The element names two shapes (main and accent, CONFIG.cards.effects.element) drawn in its palette by CSS; the class
// places the particles and moves them (FX_MOTION below, keyframes fx-<class> in style.css); the rarity's intensity
// (CONFIG.cards.effects.intensity) sets count, opacity, size, speed and glow. Every particle carries its still pose
// inline, so a still card (list, locked, reduced motion) shows a frame of the same effect; a live card's keyframes
// take over from that same phase. Inline styles are only custom properties, transform and opacity.

/** A cosmetic, seeded stream in 0..1 (stable per creature, so a list card and its window card match). Not game logic. */
function fxRand(key) {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) { h ^= key.charCodeAt(i); h = Math.imul(h, 16777619); }
  let a = h >>> 0;
  return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

const lerp = (lo, hi, t) => lo + (hi - lo) * t;
const f2 = n => +n.toFixed(2);

// A snowflake: three bars and a small V near each tip (drawn once).
const FLAKE = (() => {
  let d = 'M0-9V9M-7.79-4.5L7.79 4.5M-7.79 4.5L7.79-4.5';
  for (let k = 0; k < 6; k++) {
    const a = k * Math.PI / 3, p = [Math.sin(a) * 5.5, -Math.cos(a) * 5.5];
    for (const s of [-1, 1]) { const b = a + s * Math.PI / 5; d += `M${f2(p[0])} ${f2(p[1])}L${f2(p[0] + Math.sin(b) * 3)} ${f2(p[1] - Math.cos(b) * 3)}`; }
  }
  return `<svg viewBox="-10 -10 20 20" aria-hidden="true"><path d="${d}"/></svg>`;
})();

/**
 * How each class places and moves its particles. place(i, n, r) gives the shape's spot (x, y in % of the window),
 * the transform origin and the motion's own numbers; still(v, p) gives the pose at phase p (0..1), matching the
 * fx-<class> keyframes in style.css, and the phase range a still frame picks from.
 */
const FX_MOTION = {
  brute: { // big and roaring, rising from the bottom of the card
    place: (i, n, r) => { const x = 6 + 88 * r(), y = 86 + 10 * r();
      return { x, y, org: `${f2(x)}% ${f2(y)}%`, dx: (r() - 0.5) * CONFIG.cards.effects.cls.brute.driftPct, dy: -CONFIG.cards.effects.cls.brute.risePct * (0.7 + 0.3 * r()) }; },
    still: (v, p) => ({ t: `translate(${f2(v.dx * p)}%,${f2(v.dy * p)}%) scale(${f2(0.5 + 0.75 * p)})`, o: p < 0.15 ? p / 0.15 : p < 0.6 ? 1 : (1 - p) / 0.4 }),
    range: [0.15, 0.6],
  },
  guardian: { // a steady ring around the monster
    place: (i, n, r) => ({ x: 50, y: 50 - CONFIG.cards.effects.cls.guardian.radiusPct, org: '50% 50%', a: (i / n) * 360 + r() * 8 }),
    still: (v, p) => ({ t: `rotate(${f2(v.a + p * 360)}deg)`, o: 1 }),
    range: [0, 0],
  },
  tender: { // soft, slow wisps
    place: (i, n, r) => { const x = 10 + 80 * r(), y = 30 + 58 * r();
      return { x, y, org: `${f2(x)}% ${f2(y)}%`, dx: (r() - 0.5) * CONFIG.cards.effects.cls.tender.driftPct }; },
    still: (v, p) => p < 0.5
      ? { t: `translate(${f2(v.dx * p * 2)}%,${f2(8 - 24 * p)}%)`, o: p * 2 }
      : { t: `translate(${f2(v.dx * (2 - p * 2))}%,${f2(-4 - 24 * (p - 0.5))}%)`, o: 2 - p * 2 },
    range: [0.3, 0.7],
  },
  seer: { // sparks orbiting the head
    place: (i, n, r) => ({ x: 50, y: CONFIG.cards.effects.cls.seer.headPct - CONFIG.cards.effects.cls.seer.radiusPct,
      org: `50% ${CONFIG.cards.effects.cls.seer.headPct}%`, a: (i / n) * 360 + r() * 12 }),
    still: (v, p) => ({ t: `rotate(${f2(v.a + p * 360)}deg)`, o: 1 }),
    range: [0, 0],
  },
  trickster: { // flickering, jumping around at random
    place: (i, n, r) => { const x = 8 + 84 * r(), y = 8 + 84 * r();
      return { x, y, org: `${f2(x)}% ${f2(y)}%`, dx: (r() - 0.5) * 2 * CONFIG.cards.effects.cls.trickster.jumpPct, dy: (r() - 0.5) * 2 * CONFIG.cards.effects.cls.trickster.jumpPct }; },
    still: (v, p) => ({ t: p < 0.5 ? 'scale(1)' : `translate(${f2(v.dx)}%,${f2(v.dy)}%) scale(1)`, o: 1 }),
    range: [0.1, 0.65],
  },
};

/** The class whose motion a creature's effect uses (a creature with no class: CONFIG.cards.effects.noClass). */
const fxClass = c => (FX_MOTION[c.cls] ? c.cls : CONFIG.cards.effects.noClass);

/**
 * The effect layer's markup for a card: behind the creature layer, in front of the window's background.
 * live: animate (window cards); small: the lower particle cap (list cards and the Dex window's stage cards).
 */
function effectLayer(c, elKey, rarity, { live, small }) {
  const fx = CONFIG.cards.effects;
  const cls = fxClass(c);
  const motion = FX_MOTION[cls];
  const shape = fx.element[elKey];
  const t = fx.intensity[rarity];
  const cap = small ? fx.smallMaxParticles : fx.maxParticles;
  const n = Math.min(cap, Math.round(lerp(fx.countMin, fx.countMax, t)));
  const opacity = lerp(fx.opacityMin, fx.opacityMax, t);
  const size = lerp(fx.sizeMin, fx.sizeMax, t) * fx.cls[cls].sizeMul;
  const dur = fx.cls[cls].durMs / lerp(fx.speedMin, fx.speedMax, t);
  const r = fxRand(`${c.id ?? ''}|${c.seed ?? ''}|${elKey}|${cls}|${c.type ?? ''}`);
  let parts = '';
  for (let i = 0; i < n; i++) {
    const accent = r() < shape.accentShare;
    const v = motion.place(i, n, r);
    const p = lerp(motion.range[0], motion.range[1], ((i + r()) / n) % 1);
    const pose = motion.still(v, p);
    const d = dur * (1 + (r() - 0.5) * fx.durJitter);
    const s = (accent ? shape.accentPct : shape.mainPct) * size * (0.75 + 0.5 * r());
    const vars = `--x:${f2(v.x)}%;--y:${f2(v.y)}%;--s:${f2(s)}%;--r:${Math.round(r() * 360)}deg;--org:${v.org};--o:${f2(opacity)};`
      + `--dx:${f2(v.dx || 0)}%;--dy:${f2(v.dy || 0)}%;--a:${f2(v.a || 0)}deg;--dur:${Math.round(d)}ms;--del:${-Math.round(p * d)}ms;`
      + `transform:${pose.t};opacity:${f2(pose.o * opacity)}`;
    parts += `<i class="fx-p" style="${vars}"><b class="fx-${accent ? shape.accent : shape.main}">${(accent ? shape.accent : shape.main) === 'flake' ? FLAKE : ''}</b></i>`;
  }
  const glow = f2(lerp(fx.glowMin, fx.glowMax, t));
  return `<div class="sc-fx${live ? ' live' : ''}" data-el="${elKey}" data-cls="${cls}" data-n="${n}" aria-hidden="true" `
    + `style="--head:${fx.cls.seer.headPct}%"><i class="fx-glow" style="--go:${glow};opacity:${glow}"></i>${parts}</div>`;
}

// A hidden tab pauses the live effects (a closed window or hatch is display:none, which stops them already).
// One listener for the module, never one per card.
if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => document.documentElement.classList.toggle('fx-paused', document.visibilityState === 'hidden'));
}

setShowcaseBuilder(showcaseCard);
