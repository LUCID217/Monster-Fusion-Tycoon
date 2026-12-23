// ============================================================================
// ui_card.js: the showcase card (briefs 047, 090, 102; ship item 5): the creature as a collectible card. Element
// frame, rarity edge, name and class, stat bars, blurb from data. Faux 3D tilt, parallax and glare, all 2D
// (transform and opacity only); still under prefers-reduced-motion. Registered into ui.js on import; callers use
// mountShowcase() / mountListCard() / openCardView() in ui.js.
// ============================================================================

import { isMastered } from './battle.js';
import { CONFIG, ELEMENTS, CLASSES } from './config.js';
import { displayName, grownStats, hybridFamily } from './creature.js';
import { hybridPairOf, creatureHiUrl, creatureHiSrc, PORTAL_ART } from './art.js';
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

/** Whether rarity `r` gets the slow warm glint on its open card (CONFIG.cards.glintFrom and above; UI finishing pass:
 *  rarity shows in the rim's metal, no rainbow foil). */
const hasGlint = r => CONFIG.rarity.order.indexOf(r) >= CONFIG.rarity.order.indexOf(CONFIG.cards.glintFrom);

/** Rarity as gem pips on the name plaque: 1 for common up to 6 for mythic, so a tier reads by count as well as colour
 *  (colour-blind keepers, list-size tiles). The rarity word stays in the meta line for screen readers. */
export function rarityPips(r) {
  const n = Math.max(1, CONFIG.rarity.order.indexOf(r) + 1);
  return `<span class="sc-pips" data-n="${n}" aria-hidden="true">${'<i></i>'.repeat(n)}</span>`;
}

const reducedMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

const STAT_ROWS = [['power', 'Power'], ['charm', 'Charm'], ['vitality', 'Vitality']];

/** A showcase card for a creature or Dex record: { card, art } (the caller mounts the picture into art).
 *  opts: mini, locked (drawn dark), title, hint, meta ('' none), artClass, className, list (brief 102: still list
 *  card), foot (list only), full (ship item 5: the one full card, 1024 px picture). */
function showcaseCard(c, opts = {}) {
  const { list = false, locked = false } = opts;
  const mini = opts.mini || list;
  const full = !!opts.full && !mini && !locked;
  const el = ELEMENTS[c.element] || ELEMENTS.ember;
  const rarity = CONFIG.rarity.colors[c.rarity] ? c.rarity : 'common';
  const glint = !mini && !locked && hasGlint(rarity);
  const card = document.createElement('div');
  card.className = `show-card${mini ? ' mini' : ''}${list ? ' list' : ''}${locked ? ' locked' : ''}${full ? ' full' : ''}${opts.className ? ' ' + opts.className : ''}`;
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
        <div class="sc-head"><span class="sc-name${list ? ' cname' : ''}">${name}</span>${locked ? '' : rarityPips(rarity)}${!mini && cls ? `<span class="sc-cls" title="${esc(cls.role)}">${cls.icon} ${cls.label}</span>` : ''}</div>
        <div class="sc-window"><div class="sc-layer"><div class="sc-art ${opts.artClass ?? 'art-big'}"></div></div>${!locked && isMastered(c) ? `<span class="sc-mastered" title="Every trainer lesson taken">⭐ ${CONFIG.trainers.masteredLabel}</span>` : ''}</div>
        ${(mini && !list) || !meta ? '' : `<div class="sc-meta${list ? ' cmeta' : ''}">${meta}</div>`}
        ${list && opts.foot ? opts.foot : ''}
        ${!mini && stats ? `<div class="sc-bars">${STAT_ROWS.map(([k, label]) => `<div class="sc-bar" data-stat="${k}"><span>${label}</span>
          <i><b style="transform:scaleX(${(Math.min(100, stats[k] / 2) / 100).toFixed(3)})"></b></i><em class="num">${stats[k]}</em></div>`).join('')}</div>` : ''}
        ${blurb ? `<div class="sc-blurb">${esc(blurb)}</div>` : ''}
        ${opts.hint ? `<div class="dim stage-hint">${opts.hint}</div>` : ''}
        ${glint ? '<div class="sc-glint" aria-hidden="true"></div>' : ''}
        ${mini || locked ? '' : '<div class="sc-glare" aria-hidden="true"></div>'}
      </div>
    </div>`;
  if (full) addHiPicture(card, c);
  if (!locked && !list && !reducedMotion()) wireTilt(card, displayName(c)); // list cards stay still (brief 102)
  else card.dataset.still = '1';
  return { card, art: card.querySelector('.sc-art') };
}

// Ship item 5: the 1024 px picture over the 512 one (outside the art pool), shown once decoded; on failure removed.
export function addHiPicture(card, c) {
  if (PORTAL_ART?.hi) { // portal copy: the picture comes out of a pack (art.js creatureHiSrc), then shows the same way
    creatureHiSrc(c).then(url => { if (url) showHi(card, url, () => URL.revokeObjectURL(url)); });
    return;
  }
  const url = creatureHiUrl(c);
  if (!url) return;
  showHi(card, url, null);
}

function showHi(card, url, done) {
  const layer = card.querySelector('.sc-layer, .fr-pic'); // .fr-pic: the fusion reveal
  if (!layer) { done?.(); return; }
  const img = new Image();
  img.className = 'sc-hi';
  img.alt = '';
  layer.appendChild(img);
  img.src = url;
  img.decode().then(() => { img.classList.add('ready'); layer.classList.add('has-hi'); done?.(); }, () => { img.remove(); done?.(); });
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

setShowcaseBuilder(showcaseCard);
