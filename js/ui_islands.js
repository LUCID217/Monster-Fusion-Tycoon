// ============================================================================
// ui_islands.js — brief 092: the Habitats tab's habitats as faux 3D floating islands.
//
// One island per habitat on a swipe strip: the habitat's art on the island's top surface, a rocky underside and a
// soft shadow below (placeholder art drawn in code by islandArt(), the one function real island art replaces), a
// gentle idle bob, and the habitat's residents standing on it as their own pictures (the 128px art pool, so the
// detail cards below never borrow a node from the island). Swipe, the arrows or the dots move between islands;
// tapping the island in the middle opens its detail (the habitat block with Manage and the residents' cards,
// rendered by ui_menagerie.js below the strip, the island still above it); tapping a creature opens its window.
// Two views to compare: 3/4 (default) and 5/5 (straight on); the choice is a UI setting kept outside the save.
//
// The stage is built once and only rebuilt when a habitat or its residents change (its signature), never by the
// 1 s income tick, so the bob runs on and the pictures stay put. Moves are transform and opacity only.
// CONFIG.ui.islands off: ui_menagerie.js shows the old list and this module is never called.
// ============================================================================

import { CONFIG, ELEMENTS } from './config.js';
import { S, creaturesInHabitat, habitatCapacity } from './state.js';
import { artImage, stageOf } from './art.js';
import { mountArt, esc } from './ui.js';
import { storageOk } from './save.js';
import { displayName } from './creature.js';

/** The view setting's own key: a UI preference, never part of mft_save (brief 092 "Done when"). */
export const ISLAND_VIEW_KEY = 'mft_ui.islandView';
export const ISLAND_VIEWS = ['34', '55'];

const U = () => CONFIG.ui;
const reducedMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

// UI state only (not saved): which island is in the middle, the view, the stage node and its signature.
let curId = null;
let view = null;
let stage = null;   // the persistent <div id="isl-stage">
let builtSig = '';
let cb = { onOpen: () => {}, onCreature: () => {}, onChange: () => {} };

export function islandsOn() { return CONFIG.ui.islands === true; }

export function islandView() {
  if (view) return view;
  let v = null;
  if (storageOk()) { try { v = localStorage.getItem(ISLAND_VIEW_KEY); } catch { v = null; } }
  view = ISLAND_VIEWS.includes(v) ? v : U().islandViewDefault;
  return view;
}

export function setIslandView(v) {
  if (!ISLAND_VIEWS.includes(v)) return;
  view = v;
  if (storageOk()) { try { localStorage.setItem(ISLAND_VIEW_KEY, v); } catch { /* the view just isn't remembered */ } }
  if (stage) rebuild();
}

/** The habitat whose island is in the middle (the first one if the remembered one is gone). */
export function currentHabitatId() {
  if (!curId || !S.habitats[curId] || !S.habitatOrder.includes(curId)) curId = S.habitatOrder[0] ?? null;
  return curId;
}
export function setCurrentHabitat(hid) { if (S.habitats[hid]) curId = hid; }

// --- Geometry (island box: viewBox 0 0 200 200) ------------------------------------------------------------------
const CX = 100, RX = 94;
const GEO = {
  '34': { cy: 74, ry: 44, band: 12, depth: 96 },  // 3/4: the top surface seen from above at an angle
  '55': { cy: 94, ry: 10, band: 16, depth: 86 },  // 5/5: straight on, the top surface nearly edge-on
};
const FIG = 48; // a figure's width in island units at scale 1 (24% of the island)

/**
 * Where creatures stand on an island with `n` places, in `view`: [{ x, y, s }] with x and y (the feet) in percent
 * of the island box and s the figure's scale (smaller further back). Ordered back to front, so later ones draw on
 * top. Pure: same input, same places.
 */
export function islandSpots(n, v = '34') {
  const g = GEO[v] || GEO['34'];
  const out = [];
  if (!(n > 0)) return out;
  const rowYs = v === '55'
    ? (n <= 6 ? [g.cy + 2] : [g.cy - 7, g.cy + 3])
    : (n <= 2 ? [g.cy + g.ry * 0.15] : n <= 6 ? [g.cy - g.ry * 0.28, g.cy + g.ry * 0.42] : [g.cy - g.ry * 0.42, g.cy + g.ry * 0.06, g.cy + g.ry * 0.56]);
  const R = rowYs.length;
  const per = rowYs.map((_, r) => Math.floor(n / R) + (r >= R - (n % R) ? 1 : 0)); // the extra ones go to the front
  rowYs.forEach((y, r) => {
    const k = per[r];
    if (!k) return;
    const t = R === 1 ? 1 : r / (R - 1);
    const s = v === '55' ? (R === 1 ? (n <= 4 ? 1 : 0.86) : 0.8 + 0.08 * t) : 0.8 + 0.2 * t;
    const reach = v === '55' ? RX - 18 : RX * Math.sqrt(Math.max(0, 1 - ((y - g.cy) / g.ry) ** 2)) - 20;
    const hw = k === 1 ? 0 : Math.min(Math.max(0, reach), (FIG * s * 0.9) * (k - 1) / 2);
    for (let i = 0; i < k; i++) {
      // Straight on, the back row stands in the gaps of the front row so nobody hides behind anyone.
      const stagger = v === '55' && R > 1 && r === 0 ? (k > 1 ? hw / (k - 1) : 12) : 0;
      const x = (k === 1 ? CX + (R > 1 && v !== '55' ? (r % 2 ? 9 : -9) : 0) : CX - hw + (2 * hw * i) / (k - 1)) + stagger;
      out.push({ x: +(x / 2).toFixed(2), y: +(y / 2).toFixed(2), s: +s.toFixed(3) });
    }
  });
  return out;
}

// --- The island drawing (placeholder until the ComfyUI island art exists, brief 089) -----------------------------

/** A small stable hash of a string (the island's rocks differ per habitat and never change between renders). */
function hash(str) { let h = 2166136261; for (const ch of String(str)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
function seq(seed) { let x = seed || 1; return () => { x ^= x << 13; x ^= x >>> 17; x ^= x << 5; return ((x >>> 0) % 1000) / 1000; }; }

/** #rrggbb lightened (f > 0) or darkened (f < 0); plain colours (no color-mix: the Chrome 89 floor). */
function shade(hex, f) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || '');
  if (!m) return hex;
  const n = parseInt(m[1], 16), c = [n >> 16, (n >> 8) & 255, n & 255];
  const out = c.map(v => Math.round(f >= 0 ? v + (255 - v) * f : v * (1 + f)));
  return '#' + out.map(v => v.toString(16).padStart(2, '0')).join('');
}
const MEADOW = '#8fbf5a';
const ROCK_LIT = '#b9a08a', ROCK_SHADE = '#7d6656', PLUM = '#2A2238';

/**
 * The island for habitat `h` in view `v`, as SVG markup filling the island box: rocky underside, soil band, top
 * surface carrying the habitat's art, a plum outline and a lit lip on the upper left (the 091 light). Brief 092
 * item 3: the one function real island art replaces; nothing else draws the island.
 */
export function islandArt(h, v = '34') {
  const g = GEO[v] || GEO['34'];
  const id = `isl-${String(h.id).replace(/[^\w-]/g, '_')}-${v}`;
  const col = ELEMENTS[h.biome]?.color || MEADOW;
  const soil = shade(col, -0.45), top = shade(col, 0.15);
  const art = artImage('habitat', h.biome);
  const rnd = seq(hash(h.id + h.biome));
  // Underside: down from the rim at both sides to a point, jagged; lit on the left, shaded on the right.
  const y0 = g.cy + g.band, tipY = y0 + g.depth, tipX = CX + (rnd() - 0.5) * 22;
  const left = [], right = [];
  for (let i = 1; i <= 6; i++) {
    const t = i / 7, y = y0 + (tipY - y0) * t;
    const w = (RX - 4) * (1 - t) ** 0.85;
    left.push(`${(tipX - w - (rnd() * 10 - 3)).toFixed(1)},${(y + rnd() * 6 - 3).toFixed(1)}`);
    right.push(`${(tipX + w + (rnd() * 10 - 3)).toFixed(1)},${(y + rnd() * 6 - 3).toFixed(1)}`);
  }
  const under = `M${CX - RX},${g.cy} L${CX - RX + 2},${y0} L${left.join(' L')} L${tipX.toFixed(1)},${tipY.toFixed(1)} L${right.reverse().join(' L')} L${CX + RX - 2},${y0} L${CX + RX},${g.cy} Z`;
  const strata = [0.3, 0.55].map(t => {
    const y = y0 + (tipY - y0) * t, w = (RX - 4) * (1 - t) ** 0.85 * 0.8;
    return `<path d="M${(tipX - w).toFixed(1)},${y.toFixed(1)} q${(w * 0.6).toFixed(1)},${(4 + rnd() * 4).toFixed(1)} ${(w * 1.2).toFixed(1)},${(1 + rnd() * 3).toFixed(1)}" fill="none" stroke="${PLUM}" stroke-opacity=".28" stroke-width="2" stroke-linecap="round"/>`;
  }).join('');
  // Soil band: the front half of the rim, dropped by the band's thickness.
  const band = `M${CX - RX},${g.cy} A${RX},${g.ry} 0 0 0 ${CX + RX},${g.cy} L${CX + RX},${g.cy + g.band} A${RX},${g.ry} 0 0 1 ${CX - RX},${g.cy + g.band} Z`;
  const lip = `M${CX - RX + 6},${g.cy - g.ry * 0.25} A${RX},${g.ry} 0 0 1 ${CX - RX * 0.2},${g.cy - g.ry + 1}`;
  return `<svg class="isl-art" viewBox="0 0 200 200" aria-hidden="true" focusable="false">
    <defs>
      <clipPath id="${id}-c"><ellipse cx="${CX}" cy="${g.cy}" rx="${RX}" ry="${g.ry}"/></clipPath>
      <linearGradient id="${id}-r" x1="0" y1="0" x2="1" y2="0.35"><stop offset="0" stop-color="${ROCK_LIT}"/><stop offset="1" stop-color="${ROCK_SHADE}"/></linearGradient>
    </defs>
    <path d="${under}" fill="url(#${id}-r)" stroke="${PLUM}" stroke-width="3" stroke-linejoin="round"/>
    ${strata}
    <path d="${band}" fill="${soil}" stroke="${PLUM}" stroke-width="3" stroke-linejoin="round"/>
    <ellipse cx="${CX}" cy="${g.cy}" rx="${RX}" ry="${g.ry}" fill="${top}"/>
    ${art ? `<image href="${art}" x="${CX - RX}" y="${g.cy - (RX * 2 * 270 / 480) / 2}" width="${RX * 2}" height="${(RX * 2 * 270 / 480).toFixed(1)}" preserveAspectRatio="xMidYMid slice" clip-path="url(#${id}-c)"/>` : ''}
    <ellipse cx="${CX}" cy="${g.cy}" rx="${RX}" ry="${g.ry}" fill="none" stroke="${PLUM}" stroke-width="3"/>
    <path d="${lip}" fill="none" style="stroke:var(--light-hi)" stroke-width="2.5" stroke-linecap="round"/>
  </svg>`;
}

// --- The stage ---------------------------------------------------------------------------------------------------

/** What the stage shows: when this changes (a habitat, a resident, a picture or the view), it is rebuilt. */
function signature() {
  return JSON.stringify([islandView(), S.habitatOrder.map(hid => {
    const h = S.habitats[hid];
    return [hid, h.biome, h.level, h.decorations, h.name, creaturesInHabitat(hid).map(c => [c.id, c.rarity, c.element, c.type, c.cls, c.name, stageOf(c)])];
  })]);
}

function islandHtml(h, i) {
  const residents = creaturesInHabitat(h.id), cap = habitatCapacity(h), v = islandView();
  const spots = islandSpots(cap, v);
  // Residents stand nearest the front middle; the other places show an empty pad.
  const order = spots.map((p, k) => [k, Math.hypot(p.x - 50, (p.y - 60) * 2)]).sort((a, b) => a[1] - b[1]).map(a => a[0]);
  const who = new Map(order.slice(0, residents.length).map((k, j) => [k, residents[j]]));
  const figs = spots.map((p, k) => {
    const c = who.get(k);
    const pos = `--x:${p.x}%;--y:${p.y}%;--s:${p.s};z-index:${k + 1}`;
    return c
      ? `<div class="isl-spot" style="${pos}"><div class="isl-mon" data-cid="${esc(c.id)}" title="${esc(displayName(c))}"><span class="isl-foot"></span><div class="art"></div></div></div>`
      : `<div class="isl-spot" style="${pos}"><span class="isl-pad"></span></div>`;
  }).join('');
  const bob = U().islandBobMs;
  const delay = `animation-delay:-${(i * 0.37 * bob) % bob | 0}ms`;
  return `<div class="isl-slide" data-h="${esc(h.id)}" data-i="${i}">
      <div class="isl-body">
        <div class="isl-shadow" style="${delay}"></div>
        <div class="isl-float" style="${delay}">${islandArt(h, v)}<div class="isl-figs">${figs}</div></div>
      </div>
      <div class="isl-chip"><span>${ELEMENTS[h.biome]?.icon || '🌾'} ${esc(h.name)}</span><span class="num">${residents.length}/${cap}</span><span>Lv.${h.level}</span></div>
    </div>`;
}

function rebuild() {
  const v = islandView(), hs = S.habitatOrder.map(hid => S.habitats[hid]);
  const idx = Math.max(0, S.habitatOrder.indexOf(currentHabitatId()));
  stage.className = `section isl-stage view-${v}`;
  stage.style.setProperty('--isl-bob-ms', `${U().islandBobMs}ms`);
  stage.style.setProperty('--isl-bob-px', `${U().islandBobPx}px`);
  stage.style.setProperty('--isl-turn-ms', `${U().islandTurnMs}ms`);
  stage.innerHTML = `
    <div class="isl-bar">
      <span class="dim isl-count">🏝️ Habitat <b class="num" id="isl-n">${idx + 1}</b> of ${hs.length}</span>
      <span class="isl-views" role="group" aria-label="Island view">
        ${ISLAND_VIEWS.map(x => `<button id="isl-view-${x}" class="ghost${x === v ? ' on' : ''}" aria-pressed="${x === v}">${x === '34' ? '3/4' : '5/5'}</button>`).join('')}
      </span>
    </div>
    <div class="isl-viewport" id="isl-viewport">
      <div class="isl-track" id="isl-track">${hs.map(islandHtml).join('')}</div>
    </div>
    ${hs.length > 1 ? `<div class="isl-nav">
      <button id="isl-prev" class="ghost" aria-label="Previous habitat">◀</button>
      <span class="isl-dots">${hs.map((h, i) => `<button class="isl-dot" data-i="${i}" aria-label="${esc(h.name)}"></button>`).join('')}</span>
      <button id="isl-next" class="ghost" aria-label="Next habitat">▶</button>
    </div>` : ''}`;
  for (const el of stage.querySelectorAll('.isl-mon')) {
    const c = S.creatures[el.dataset.cid];
    if (c) mountArt(el.querySelector('.art'), c, { thumb: true });
  }
  builtSig = signature();
  place(idx, false);
}

/** Put island `idx` in the middle (and say which one), sliding unless `animate` is false. */
function place(idx, animate = true) {
  const track = stage?.querySelector('#isl-track');
  if (!track) return;
  track.classList.toggle('still', !animate || reducedMotion());
  track.style.transform = `translateX(${-idx * 100}%)`;
  track.querySelectorAll('.isl-slide').forEach((s, i) => s.classList.toggle('cur', i === idx));
  stage.querySelectorAll('.isl-dot').forEach((d, i) => { d.classList.toggle('on', i === idx); d.setAttribute('aria-current', i === idx ? 'true' : 'false'); });
  const n = stage.querySelector('#isl-n'); if (n) n.textContent = String(idx + 1);
}

function go(idx) {
  const n = S.habitatOrder.length;
  const to = Math.max(0, Math.min(n - 1, idx));
  const changed = S.habitatOrder[to] !== currentHabitatId();
  curId = S.habitatOrder[to];
  place(to, true);
  // The detail below is rebuilt once the slide has finished, so building its cards never lands on the slide's frames.
  if (changed) setTimeout(() => cb.onChange(), reducedMotion() ? 0 : U().islandTurnMs);
}

/** Swipe, tap and buttons. Wired once per stage element; the handlers read the stage as it is now. */
function wire() {
  let d = null;          // the press: { id, x0, y0, w, dx, moving }
  let swallowClick = false;
  const vp = () => stage.querySelector('#isl-viewport');
  const idxNow = () => Math.max(0, S.habitatOrder.indexOf(currentHabitatId()));
  stage.addEventListener('pointerdown', e => {
    if (!e.isPrimary || !e.target.closest('#isl-viewport')) return;
    const track = stage.querySelector('#isl-track');
    d = { id: e.pointerId, x0: e.clientX, y0: e.clientY, w: track.offsetWidth || 1, dx: 0, moving: false };
    swallowClick = false;
  });
  stage.addEventListener('pointermove', e => {
    if (!d || e.pointerId !== d.id) return;
    const dx = e.clientX - d.x0, dy = e.clientY - d.y0;
    if (!d.moving) {
      if (Math.abs(dx) < U().islandTapSlopPx || Math.abs(dx) < Math.abs(dy)) return;
      d.moving = true;
      try { vp().setPointerCapture(d.id); } catch { /* the press already ended */ }
      stage.querySelector('#isl-track').classList.add('still');
    }
    const i = idxNow(), last = S.habitatOrder.length - 1;
    d.dx = (i === 0 && dx > 0) || (i === last && dx < 0) ? dx * U().islandEdgeDrag : dx;
    stage.querySelector('#isl-track').style.transform = `translateX(calc(${-i * 100}% + ${d.dx.toFixed(1)}px))`;
  });
  const end = e => {
    if (!d || e.pointerId !== d.id) return;
    const was = d; d = null;
    if (!was.moving) return;
    swallowClick = true; // the click that follows a swipe is not a tap
    const i = idxNow(), step = Math.abs(was.dx) > was.w * U().islandSwipeFraction ? (was.dx < 0 ? 1 : -1) : 0;
    go(i + step);
    if (!step) place(i, true);
  };
  stage.addEventListener('pointerup', end);
  stage.addEventListener('pointercancel', e => { if (d && e.pointerId === d.id) { const was = d; d = null; if (was.moving) place(idxNow(), true); } });
  stage.addEventListener('click', e => {
    if (swallowClick) { swallowClick = false; e.stopPropagation(); return; }
    const t = e.target;
    const view = t.closest('[id^="isl-view-"]');
    if (view) { setIslandView(view.id.slice('isl-view-'.length)); return; }
    if (t.closest('#isl-prev')) return go(idxNow() - 1);
    if (t.closest('#isl-next')) return go(idxNow() + 1);
    const dot = t.closest('.isl-dot');
    if (dot) return go(Number(dot.dataset.i));
    const slide = t.closest('.isl-slide');
    if (!slide) return;
    const i = Number(slide.dataset.i);
    if (i !== idxNow()) return go(i); // a neighbour peeking in: bring it to the middle
    const mon = t.closest('.isl-mon');
    if (mon && S.creatures[mon.dataset.cid]) return cb.onCreature(S.creatures[mon.dataset.cid]);
    cb.onOpen(slide.dataset.h);
  });
}

/**
 * Put the island stage at `slot` (an element in the tab's fresh markup) or keep it where it is, rebuilding it only
 * when what it shows has changed. callbacks: onOpen(habitatId) after a tap on the middle island, onCreature(c) after
 * a tap on a creature, onChange() when another island comes to the middle.
 */
export function mountIslands(host, callbacks) {
  cb = { ...cb, ...callbacks };
  if (!stage) {
    stage = document.createElement('div');
    stage.id = 'isl-stage';
    wire();
    builtSig = '';
  }
  if (stage.parentNode !== host) host.replaceChildren(stage);
  currentHabitatId();
  if (signature() !== builtSig) rebuild();
  return stage;
}

/** Scroll so the middle island sits at the top with its detail right below it (the tap that "opens" it). */
export function showIslandDetail() {
  stage?.scrollIntoView({ block: 'start', behavior: reducedMotion() ? 'auto' : 'smooth' });
}
