// ============================================================================
// ui_home.js — ship item 17 (Eugene, 20 Dec 2026: "bring the monsters to the foreground"; the concept is "Twilight
// seed 2" in the UI directions sheet): the Island tab opens on ONE habitat, full screen. Its residents (up to
// CONFIG.ui.home.maxCreatures) stand big on their zone's piece of the painted island and wander; ambient sparkles and
// drifting clouds around it; one floating Collect. Tap a creature: its window. Tap the ground: manage the habitat.
// Swipe (or the side arrows, or the arrow keys) between owned habitats. The World button opens the multi-zone island
// (ui_world.js), now the World map.
//
// Existing art and systems only: the ground is a window into the painted island (world_art.js ISLAND_PICTURE, the
// zone's own polygon box), the creatures are their own pictures. Nothing here is saved: the open habitat and the
// home/World choice live outside the save (the choice in the same UI key as the List / Island toggle).
// Motion: wander, bob, sparkles and clouds are CSS animations of transform and opacity only (compositor); the stage
// is built once per signature and the 1 s tick only patches two numbers. ETSAO's density sets how many sparkles;
// reduced motion and an off-screen stage stop every animation.
// ============================================================================

import { CONFIG, ELEMENTS } from './config.js';
import { S, creaturesInHabitat } from './state.js';
import { mountArt, esc, fmt, COIN } from './ui.js';
import { chestsTotal, habitatPerSec, perMin } from './economy.js';
import { creatureHiSrc } from './art.js';
import { displayName } from './creature.js';
import { ISLAND_PICTURE } from './world_art.js';
import { zoneOfBiome, menagerieView, worldOn } from './ui_world.js';
import { dense } from './etsao.js';

const H = () => CONFIG.ui.home;
const reducedMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/** The habitat home screen is switched on (CONFIG.ui.home.enabled) with the World map it opens (CONFIG.ui.world). */
export function homeOn() { return H().enabled === true && worldOn(); }
export function homeShown() { return homeOn() && menagerieView() === 'home' && S.habitatOrder.length > 0; }

let openHid = null; // the habitat on screen (not saved)
export function homeHabitatId() {
  if (!openHid || !S.habitats[openHid]) openHid = S.habitatOrder[0] || null;
  return openHid;
}
export function setHomeHabitat(hid) { if (S.habitats[hid]) openHid = hid; }

// --- The ground: the habitat's zone cut from the painted island -------------------------------------------------

/** The crop of the painted island that shows zone `zone`: its polygon's box, widened and taken down past the cliff. */
export function groundCrop(zone) {
  const poly = ISLAND_PICTURE.zones[zone].poly, [PW, PH] = ISLAND_PICTURE.size, G = H().ground;
  const xs = poly.map(p => p[0]), ys = poly.map(p => p[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const w = x1 - x0, h = y1 - y0;
  const cx0 = Math.max(0, x0 - w * G.padX), cx1 = Math.min(PW, x1 + w * G.padX);
  const cy0 = Math.max(0, y0 - h * G.padTop), cy1 = Math.min(PH, y1 + h * G.padBottom);
  return { x: cx0, y: cy0, w: cx1 - cx0, h: cy1 - cy0, surface: [(y0 - cy0) / (cy1 - cy0), (y1 - cy0) / (cy1 - cy0)] };
}

function groundStyle(crop, wPx) {
  const [PW, PH] = ISLAND_PICTURE.size, k = wPx / crop.w;
  return `width:${wPx}px;height:${Math.round(crop.h * k)}px;background-image:url('${ISLAND_PICTURE.src}');`
    + `background-size:${Math.round(PW * k)}px ${Math.round(PH * k)}px;background-position:${-Math.round(crop.x * k)}px ${-Math.round(crop.y * k)}px`;
}

// --- Where the creatures stand -----------------------------------------------------------------------------------

/** Spots for n creatures as fractions of the ground box: [x centre, feet y, size scale]; back row higher and smaller. */
export function standSpots(n, surface) {
  const [t, b] = surface, out = [];
  for (let i = 0; i < n; i++) {
    const back = n > 2 && i % 2 === 1;
    const x = n === 1 ? 0.5 : 0.2 + 0.6 * (i / (n - 1));
    const y = back ? t + (b - t) * 0.45 : t + (b - t) * 0.92;
    out.push([x, y, back ? 0.82 : 1]);
  }
  return out;
}

// --- Stage ---------------------------------------------------------------------------------------------------------

let host = null, cb = {}, sig = '', io = null;

function residentsOf(hid) {
  const R = CONFIG.rarity.order;
  return creaturesInHabitat(hid).slice().sort((a, b) => R.indexOf(b.rarity) - R.indexOf(a.rarity)).slice(0, H().maxCreatures);
}

function signature(hid, w, h) {
  return [hid, w, h, S.habitatOrder.join(','), S.habitats[hid]?.biome, residentsOf(hid).map(c => `${c.id}:${c.rarity}:${c.level}:${c.type}`).join(',')].join('|');
}

function seeded(seed) { let x = (seed * 2654435761) >>> 0 || 1; return () => { x ^= x << 13; x ^= x >>> 17; x ^= x << 5; return ((x >>> 0) % 10000) / 10000; }; }

function build(hid) {
  const h = S.habitats[hid];
  const W = host.clientWidth, Hh = host.clientHeight;
  const zone = zoneOfBiome(h.biome);
  const crop = groundCrop(zone);
  const gw = Math.round(W * H().ground.width);
  const gh = Math.round(crop.h * gw / crop.w);
  const gTop = Math.round(Math.min(Hh - gh - Hh * H().ground.bottom, Hh * H().ground.centre - gh / 2));
  const mons = residentsOf(hid);
  const size = Math.round(W * (H().creatureWidth[mons.length] || H().creatureWidth[1]));
  const spots = standSpots(mons.length, crop.surface);
  const rnd = seeded(hid.length * 97 + mons.length);
  const tint = ELEMENTS[h.biome]?.color || '#ffd477';
  const nSpark = reducedMotion() ? 0 : dense(H().sparkles);
  const sparks = Array.from({ length: nSpark }, (_, i) => {
    const big = i % 4 === 0;
    return `<i class="hm-spark${big ? ' big' : ''}" style="left:${(rnd() * 100).toFixed(1)}%;top:${(8 + rnd() * 70).toFixed(1)}%;--d:${(2.4 + rnd() * 3).toFixed(2)}s;--delay:-${(rnd() * 5).toFixed(2)}s;--c:${i % 3 ? '#fff4db' : tint}"></i>`;
  }).join('');
  const many = S.habitatOrder.length > 1;
  const at = S.habitatOrder.indexOf(hid);
  host.innerHTML = `
    <div class="hm-sky" aria-hidden="true"><i class="hm-moon"></i>${sparks}</div>
    <div class="hm-cloud c" aria-hidden="true"></div><div class="hm-cloud d" aria-hidden="true"></div><div class="hm-cloud a" aria-hidden="true"></div><div class="hm-cloud b" aria-hidden="true"></div>
    <button class="hm-ground" id="hm-ground" aria-label="Manage ${esc(h.name)}" style="left:${Math.round((W - gw) / 2)}px;top:${gTop}px;${groundStyle(crop, gw)}"></button>
    ${mons.map((c, i) => {
      const [fx, fy, sc] = spots[i];
      const s = Math.round(size * sc);
      const left = Math.round(W * (0.5 + (fx - 0.5) * H().spread) - s / 2), top = Math.round(gTop + fy * gh - s * 0.9);
      const roam = Math.round(W * H().wander * (0.6 + rnd() * 0.4)) * (i % 2 ? -1 : 1);
      return `<button class="hm-mon" data-id="${esc(c.id)}" aria-label="${esc(displayName(c))}" style="left:${left}px;top:${top}px;width:${s}px;height:${s}px;z-index:${Math.round(fy * 100)};--roam:${roam}px;--wd:${(H().wanderSec[0] + rnd() * (H().wanderSec[1] - H().wanderSec[0])).toFixed(1)}s;--wdelay:-${(rnd() * 8).toFixed(1)}s">
        <span class="hm-mon-in"><span class="hm-shadow"></span><span class="art hm-art"></span><span class="hm-hi-box"></span></span></button>`;
    }).join('')}
    ${mons.length ? '' : `<div class="hm-empty">No monsters here yet</div>`}
    <div class="hm-top">
      <button id="hm-world" class="hm-chip" aria-label="World map">🏝️ World</button>
      <div class="hm-name"><b>${ELEMENTS[h.biome]?.icon || '🌼'} ${esc(h.name)}</b><span class="hm-rate num" id="hm-rate"></span></div>
    </div>
    <button id="btn-collect" class="primary hm-collect"></button>
    ${many ? `<button class="hm-nav prev" id="hm-prev" aria-label="Previous habitat">‹</button><button class="hm-nav next" id="hm-next" aria-label="Next habitat">›</button>
      <div class="hm-dots" aria-hidden="true">${S.habitatOrder.map((_, i) => `<i class="${i === at ? 'on' : ''}"></i>`).join('')}</div>` : ''}`;
  host.querySelectorAll('.hm-mon').forEach(b => {
    const c = S.creatures[b.dataset.id];
    const box = b.querySelector('.hm-art');
    mountArt(box, c);
    upgradePicture(b.querySelector('.hm-hi-box'), c);
  });
  patch(hid);
}

// The stage's creatures are big: after the card picture, the full card's 1024 px picture takes over once decoded
// (in a box of its own beside the card picture's, which the art module may redraw at any time).
function upgradePicture(box, c) {
  Promise.resolve(creatureHiSrc(c)).then(src => {
    if (!src || !box.isConnected) return;
    const img = new Image();
    img.decoding = 'async'; img.alt = ''; img.src = src;
    img.decode().then(() => {
      if (!box.isConnected) return;
      box.replaceChildren(img);
      box.parentElement.classList.add('hi');
    }).catch(() => {});
  }).catch(() => {});
}

/** The two numbers that change on a tick: the chest total on Collect and the habitat's rate. */
function patch(hid) {
  const btn = host.querySelector('#btn-collect');
  const inChests = Math.floor(chestsTotal());
  const label = `${COIN} Collect ${fmt(inChests)}`;
  if (btn && btn.dataset.label !== label) { btn.dataset.label = label; btn.innerHTML = label; }
  if (btn) btn.disabled = inChests < 1;
  const { net } = habitatPerSec(S.habitats[hid]);
  const rate = host.querySelector('#hm-rate');
  const r = `${net >= 0 ? '+' : '−'}${Math.abs(perMin(net))} ${COIN}/min`;
  if (rate && rate.dataset.r !== r) { rate.dataset.r = r; rate.innerHTML = r; rate.classList.toggle('bad', net < 0); }
}

function step(d) {
  const order = S.habitatOrder, i = order.indexOf(homeHabitatId());
  openHid = order[(i + d + order.length) % order.length];
  sig = '';
  cb.onChange?.();
}

function wire() {
  host.querySelector('#hm-world').addEventListener('click', () => cb.onWorld?.());
  host.querySelector('#btn-collect').addEventListener('click', e => cb.onCollect?.(e));
  host.querySelector('#hm-ground').addEventListener('click', () => { if (!swiped) cb.onManage?.(S.habitats[homeHabitatId()]); });
  host.querySelector('#hm-prev')?.addEventListener('click', () => step(-1));
  host.querySelector('#hm-next')?.addEventListener('click', () => step(1));
  host.querySelectorAll('.hm-mon').forEach(b => b.addEventListener('click', () => { if (!swiped) cb.onCreature?.(S.creatures[b.dataset.id]); }));
}

// Swipe: a mostly-horizontal drag of CONFIG.ui.home.swipePx moves to the next or previous habitat; the click that
// ends it is ignored (no creature window or manage from a swipe).
let down = null, swiped = false;
function wireSwipe(el) {
  el.addEventListener('pointerdown', e => { down = { x: e.clientX, y: e.clientY }; swiped = false; });
  el.addEventListener('pointerup', e => {
    if (!down) return;
    const dx = e.clientX - down.x, dy = e.clientY - down.y; down = null;
    if (Math.abs(dx) >= H().swipePx && Math.abs(dx) > Math.abs(dy) * 1.5 && S.habitatOrder.length > 1) {
      swiped = true; setTimeout(() => { swiped = false; }, 0);
      step(dx < 0 ? 1 : -1);
    }
  });
  el.addEventListener('pointercancel', () => { down = null; });
  el.addEventListener('keydown', e => {
    if (e.key === 'ArrowRight') { e.preventDefault(); step(1); } else if (e.key === 'ArrowLeft') { e.preventDefault(); step(-1); }
  });
}

/** Mount (or keep) the stage in `el`. Rebuilt only when what it shows changes; otherwise two numbers are patched. */
export function mountHome(el, callbacks) {
  cb = callbacks;
  const hid = homeHabitatId();
  if (el !== host) {
    host = el; sig = '';
    host.className = 'hm-stage' + (reducedMotion() ? ' still' : '');
    host.tabIndex = 0;
    wireSwipe(host);
    if (typeof IntersectionObserver === 'function') {
      io?.disconnect();
      io = new IntersectionObserver(es => { for (const en of es) host?.classList.toggle('off', !en.isIntersecting); });
      io.observe(host);
    }
  }
  const s = signature(hid, host.clientWidth, host.clientHeight);
  if (s !== sig) { sig = s; build(hid); wire(); }
  else patch(hid);
}
