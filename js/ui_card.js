// ============================================================================
// ui_card.js — the showcase card (briefs 047, 090): a creature as a collectible card, ETS's own design.
// The existing 2D picture sits in a window inside a frame built from its element colours, with the rarity on
// the edge, name and class at the top, power / charm / vitality bars and a one-line blurb from data
// (CONFIG.cards.blurb). Faux 3D, all 2D: the card tilts towards the finger, pointer or arrow keys and springs
// back; the creature layer slides against the frame (parallax); a glare follows the tilt, rare and above get a
// foil sheen in their element colour; a thin edge and the shadow move with it. Only `transform` and `opacity`
// change while it moves (no blur, no backdrop-filter, no layout per frame). Under prefers-reduced-motion the card
// stands still with no glare or sheen.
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

/** Whether rarity `r` gets the foil sheen (CONFIG.cards.foilFrom and above). */
const isFoil = r => CONFIG.rarity.order.indexOf(r) >= CONFIG.rarity.order.indexOf(CONFIG.cards.foilFrom);

const reducedMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

const STAT_ROWS = [['power', 'Power'], ['charm', 'Charm'], ['vitality', 'Vitality']];

/**
 * Build a showcase card for a creature (or a creature-shaped Dex record). Returns { card, art }: the caller puts
 * `card` on the page and mounts the picture into `art` (ui.js mountShowcase does both).
 * opts: mini (a small stage card: title, picture, hint only; no tilt), locked (the picture drawn dark), title,
 * hint, meta (HTML for the line under the window; default "🔥 Lv 3 · rare"; '' for none), artClass (the picture box's
 * class), className (extra classes on the card), list (brief 102: a list card for the menagerie and the Dex: a mini
 * card with the name (ellipsis), the meta line and `foot`, never tilting; rare and above show the foil at rest, still),
 * foot (HTML under the meta line, list cards only).
 */
function showcaseCard(c, opts = {}) {
  const { list = false, locked = false } = opts;
  const mini = opts.mini || list;
  const el = ELEMENTS[c.element] || ELEMENTS.ember;
  const rarity = CONFIG.rarity.colors[c.rarity] ? c.rarity : 'common';
  const foil = (!mini || list) && !locked && isFoil(rarity);
  const card = document.createElement('div');
  card.className = `show-card${mini ? ' mini' : ''}${list ? ' list' : ''}${foil ? ' foil' : ''}${locked ? ' locked' : ''}${opts.className ? ' ' + opts.className : ''}`;
  card.dataset.rarity = rarity;
  card.style.cssText = `--el:${el.palette[0]};--el-dark:${el.dark};--el-light:${el.palette[3]};--el-accent:${el.palette[2]};--rar:${CONFIG.rarity.colors[rarity]};--plum:${PLUM}`;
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
        <div class="sc-window"><div class="sc-layer"><div class="sc-art ${opts.artClass ?? 'art-big'}"></div></div></div>
        ${(mini && !list) || !meta ? '' : `<div class="sc-meta${list ? ' cmeta' : ''}">${meta}</div>`}
        ${list && opts.foot ? opts.foot : ''}
        ${!mini && stats ? `<div class="sc-bars">${STAT_ROWS.map(([k, label]) => `<div class="sc-bar" data-stat="${k}"><span>${label}</span>
          <i><b style="transform:scaleX(${(Math.min(100, stats[k] / 2) / 100).toFixed(3)})"></b></i><em class="num">${stats[k]}</em></div>`).join('')}</div>` : ''}
        ${blurb ? `<div class="sc-blurb">${esc(blurb)}</div>` : ''}
        ${opts.hint ? `<div class="dim stage-hint">${opts.hint}</div>` : ''}
        ${foil ? `<div class="sc-foil" aria-hidden="true" style="opacity:${CONFIG.cards.foilRest}"></div>` : ''}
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
    shadow: card.querySelector('.sc-shadow'), glare: card.querySelector('.sc-glare'), foil: card.querySelector('.sc-foil') };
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
  if (st.foil) {
    st.foil.style.transform = move([nx, ny], k.foilTravelPct, k.foilTravelPct / 2, '%');
    st.foil.style.opacity = (k.foilRest + mag * (k.foilMax - k.foilRest)).toFixed(3);
  }
}

setShowcaseBuilder(showcaseCard);
