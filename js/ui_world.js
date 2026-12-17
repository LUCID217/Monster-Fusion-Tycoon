// ============================================================================
// ui_world.js — the Menagerie as one floating island with five element zones (Eugene's playtest, 17 Dec 2026).
//
// The island sits over a starry backdrop in a 3/4 view. Each element zone (Ember, Stone, Frost, Tide, Grove) holds
// the habitats of its biome (Meadow habitats stand in CONFIG.ui.worldMeadowZone), drawn as buildings at the zone's
// anchors, and the zone's residents wander on it as small pictures (at most CONFIG.ui.worldMaxIconsPerZone, the rest
// as "+N"). Tap a creature: its window. Tap a zone or a building: that zone's habitat panel (ui_menagerie.js renders
// it below, with today's habitat blocks). A zone with no habitat is greyed with its unlock condition.
// Drag to pan, pinch or wheel to zoom (clamped to the island), buttons for zoom and reset.
//
// Every picture comes from the one asset map, js/world_art.js (ISLAND_ART.md); a null src draws the placeholder.
// Nothing here is saved: positions come from the creature ids, the camera and the List toggle live outside the save.
// Like ui_islands.js, the stage is kept across income ticks and rebuilt only when what it shows changes (its
// signature); the camera moves by transform only.
// ============================================================================

import { CONFIG, ELEMENTS } from './config.js';
import { S, creaturesInHabitat } from './state.js';
import { mountArt, esc } from './ui.js';
import { storeGet, storeSet } from './save.js';
import { displayName } from './creature.js';
import { WORLD, WORLD_ART } from './world_art.js';

export const ZONES = ['ember', 'stone', 'frost', 'tide', 'grove'];
/** The List / Island choice: a UI preference with its own key, never part of mft_save. */
export const MENAGERIE_VIEW_KEY = 'mft_ui.menagerieView';

const U = () => CONFIG.ui;
const reducedMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

export function worldOn() { return CONFIG.ui.world === true; }

let viewPref = null;
export function menagerieView() {
  if (viewPref) return viewPref;
  viewPref = storeGet(MENAGERIE_VIEW_KEY) === 'list' ? 'list' : 'island';
  return viewPref;
}
export function setMenagerieView(v) {
  viewPref = v === 'list' ? 'list' : 'island';
  storeSet(MENAGERIE_VIEW_KEY, viewPref);
}

// --- Zones (pure) -------------------------------------------------------------------------------------------------

/** The zone a habitat of biome `b` stands in: its own element, or the Meadow zone for anything else. */
export function zoneOfBiome(b) {
  if (ZONES.includes(b)) return b;
  return ZONES.includes(U().worldMeadowZone) ? U().worldMeadowZone : 'grove';
}

/** { zone: [habitat ids in S.habitatOrder order] } for every zone; each habitat appears in exactly one. */
export function habitatsByZone(order = S.habitatOrder, habitats = S.habitats) {
  const out = Object.fromEntries(ZONES.map(z => [z, []]));
  for (const hid of order) if (habitats[hid]) out[zoneOfBiome(habitats[hid].biome)].push(hid);
  return out;
}

export function zoneLocked(zone) { return habitatsByZone()[zone].length === 0; }

/** The zone's residents, in habitat order then residence order. */
export function zoneResidents(zone) {
  return habitatsByZone()[zone].flatMap(hid => creaturesInHabitat(hid));
}

let curZone = null;
/** The zone whose panel is open (the first habitat's zone until the keeper picks one). */
export function currentZone() {
  if (!ZONES.includes(curZone)) {
    const first = S.habitatOrder.find(hid => S.habitats[hid]);
    curZone = first ? zoneOfBiome(S.habitats[first].biome) : ZONES[0];
  }
  return curZone;
}
export function setCurrentZone(z) {
  if (!ZONES.includes(z)) return;
  curZone = z;
  stage?.querySelectorAll('.wld-zone').forEach(n => n.classList.toggle('on', n.dataset.zone === z));
}

// --- Camera (pure clamp) ------------------------------------------------------------------------------------------

/** The scale at zoom 1: the whole world fits the viewport. */
export function fitScale(vw, vh) { return Math.max(0.01, Math.min(vw / WORLD.w, vh / WORLD.h)); }

/**
 * Clamp a camera { x, y, z } (x, y: the world's top-left in viewport px; z: zoom, 1 = fit) for a vw x vh viewport:
 * z within [1, maxZ]; on an axis where the world is smaller than the viewport it is centred, otherwise its edges
 * never come inside the viewport (the island can't be lost off screen).
 */
export function clampView(cam, vw, vh, maxZ = U().worldMaxZoom) {
  const z = Math.min(Math.max(Number(cam.z) || 1, 1), Math.max(1, maxZ));
  const s = fitScale(vw, vh) * z, cw = WORLD.w * s, ch = WORLD.h * s;
  const ax = (v, c, size) => (c <= size ? (size - c) / 2 : Math.min(0, Math.max(size - c, Number(v) || 0)));
  return { x: ax(cam.x, cw, vw), y: ax(cam.y, ch, vh), z };
}

/** Zoom the camera to `z` keeping the world point under viewport point (px, py) still, then clamp. */
export function zoomAt(cam, z, px, py, vw, vh) {
  const s0 = fitScale(vw, vh) * cam.z;
  const c = clampView({ x: 0, y: 0, z }, vw, vh);
  const s1 = fitScale(vw, vh) * c.z;
  const wx = (px - cam.x) / s0, wy = (py - cam.y) / s0;
  return clampView({ x: px - wx * s1, y: py - wy * s1, z: c.z }, vw, vh);
}

// --- Drawing ------------------------------------------------------------------------------------------------------

function hash(str) { let h = 2166136261; for (const ch of String(str)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
function seq(seed) { let x = seed || 1; return () => { x ^= x << 13; x ^= x >>> 17; x ^= x << 5; return ((x >>> 0) % 1000) / 1000; }; }
function shade(hex, f) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || '');
  if (!m) return hex;
  const n = parseInt(m[1], 16), c = [n >> 16, (n >> 8) & 255, n & 255];
  return '#' + c.map(v => Math.round(f >= 0 ? v + (255 - v) * f : v * (1 + f))).map(v => v.toString(16).padStart(2, '0')).join('');
}
const PLUM = '#2A2238', LOCK = '#9b98a8';
const img = (src, cls, style = '') => `<img class="${cls}" src="${esc(src)}" alt="" draggable="false" style="${style}">`;
const rectStyle = ([x, y, w, h]) => `left:${x}px;top:${y}px;width:${w}px;height:${h}px`;

/** The starry backdrop (placeholder): night gradient from CSS, stars, far mountains and a cloud bank. */
function backdropHtml() {
  if (WORLD_ART.backdrop.src) return img(WORLD_ART.backdrop.src, 'wld-bg-img');
  const r = seq(7);
  const stars = Array.from({ length: 70 }, () => `<circle cx="${(r() * 1000).toFixed(0)}" cy="${(r() * 420).toFixed(0)}" r="${(0.6 + r() * 1.6).toFixed(1)}" fill="#fff" opacity="${(0.35 + r() * 0.6).toFixed(2)}"/>`).join('');
  return `<svg class="wld-bg" viewBox="0 0 1000 600" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">
    ${stars}
    <path d="M0,470 L90,380 L160,430 L260,330 L350,420 L450,360 L560,440 L650,350 L760,430 L860,370 L1000,440 L1000,600 L0,600 Z" fill="#3b2f63" opacity=".75"/>
    <path d="M0,520 Q120,470 240,510 T480,505 T720,500 T1000,500 L1000,600 L0,600 Z" fill="#f3e9ff" opacity=".22"/>
    <path d="M0,560 Q160,520 320,555 T640,548 T1000,545 L1000,600 L0,600 Z" fill="#f3e9ff" opacity=".3"/>
  </svg>`;
}

/** Little code-drawn landmarks per element (placeholder art only). */
function zoneDeco(zone, cx, cy, col) {
  const d = shade(col, -0.35), l = shade(col, 0.45);
  switch (zone) {
    case 'ember': return `<path d="M${cx + 40},${cy + 6} l22,-38 l22,38 Z" fill="${d}" stroke="${PLUM}" stroke-width="2"/><path d="M${cx + 56},${cy - 26} l6,-10 l6,10 Z" fill="#ffc04d"/>`;
    case 'stone': return `<path d="M${cx - 78},${cy + 10} l16,-26 l18,8 l10,18 Z" fill="${d}" stroke="${PLUM}" stroke-width="2"/><path d="M${cx + 54},${cy + 14} l12,-18 l16,6 l6,12 Z" fill="${d}" stroke="${PLUM}" stroke-width="2"/>`;
    case 'frost': return `<path d="M${cx + 46},${cy + 8} l20,-34 l20,34 Z" fill="${l}" stroke="${PLUM}" stroke-width="2"/><path d="M${cx - 86},${cy + 10} l14,-22 l14,22 Z" fill="#fff" stroke="${PLUM}" stroke-width="2"/>`;
    case 'tide': return `<ellipse cx="${cx - 58}" cy="${cy + 14}" rx="30" ry="11" fill="${l}" stroke="${PLUM}" stroke-width="2"/>`;
    default: return `<circle cx="${cx - 76}" cy="${cy - 2}" r="13" fill="${d}" stroke="${PLUM}" stroke-width="2"/><circle cx="${cx + 74}" cy="${cy + 4}" r="11" fill="${d}" stroke="${PLUM}" stroke-width="2"/>`;
  }
}

/** The island base and zone patches (placeholder), as one SVG over the world rect. */
function islandSvg(locked) {
  const r = seq(hash('world-island'));
  const cx = 320, cy = 215, rx = 300, ry = 165, band = 16;
  const pts = [];
  for (let i = 0; i <= 10; i++) {
    const t = i / 10, x = cx - rx + 2 * rx * t;
    const y = cy + band + Math.sin(Math.PI * t) * (230 + r() * 26) - 30 * Math.sin(Math.PI * t) ** 4;
    pts.push(`${x.toFixed(0)},${Math.min(474, y).toFixed(0)}`);
  }
  const under = `M${cx - rx},${cy} L${pts.join(' L')} L${cx + rx},${cy} Z`;
  const zones = ZONES.map(z => {
    const Z = WORLD_ART.zones[z], [zx, zy] = Z.center;
    const col = locked.has(z) ? LOCK : ELEMENTS[z].color;
    return `<g class="wld-patch${locked.has(z) ? ' locked' : ''}" data-zone="${z}">
      <ellipse cx="${zx}" cy="${zy + 7}" rx="${Z.rx}" ry="${Z.ry}" fill="${shade(col, -0.4)}"/>
      <ellipse cx="${zx}" cy="${zy}" rx="${Z.rx}" ry="${Z.ry}" fill="${shade(col, 0.2)}" stroke="${PLUM}" stroke-width="2.5"/>
      ${locked.has(z) ? '' : zoneDeco(z, zx, zy, col)}
    </g>`;
  }).join('');
  return `<svg class="wld-island" viewBox="0 0 ${WORLD.w} ${WORLD.h}" aria-hidden="true" focusable="false">
    <defs><linearGradient id="wld-rock" x1="0" y1="0" x2="1" y2=".4"><stop offset="0" stop-color="#b9a08a"/><stop offset="1" stop-color="#6f5a4c"/></linearGradient></defs>
    ${WORLD_ART.base.src ? '' : `<path d="${under}" fill="url(#wld-rock)" stroke="${PLUM}" stroke-width="3" stroke-linejoin="round"/>
    <path d="M${cx - rx},${cy} A${rx},${ry} 0 0 0 ${cx + rx},${cy} L${cx + rx},${cy + band} A${rx},${ry} 0 0 1 ${cx - rx},${cy + band} Z" fill="#5d4a3a"/>
    <ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="#a7cf86" stroke="${PLUM}" stroke-width="3"/>
    <path d="M${cx - rx + 10},${cy - 40} A${rx},${ry} 0 0 1 ${cx - 80},${cy - ry + 2}" fill="none" stroke="#fff" stroke-opacity=".5" stroke-width="4" stroke-linecap="round"/>`}
    ${zones}
  </svg>`;
}

/** A habitat building at an anchor (bottom-centre), the art map's picture or a code-drawn hut. */
function buildingHtml(h, [ax, ay]) {
  const [w, ht] = WORLD_ART.buildings.size, src = WORLD_ART.buildings.src[h.biome];
  const col = ELEMENTS[h.biome]?.color || '#8fbf5a';
  const pic = src ? img(src, 'wld-bimg') : `<svg viewBox="0 0 58 50" aria-hidden="true" focusable="false">
      <rect x="9" y="22" width="40" height="25" rx="3" fill="${shade(col, 0.35)}" stroke="${PLUM}" stroke-width="2.5"/>
      <path d="M4,25 L29,5 L54,25 Z" fill="${shade(col, -0.25)}" stroke="${PLUM}" stroke-width="2.5" stroke-linejoin="round"/>
      <rect x="24" y="32" width="10" height="15" rx="2" fill="${PLUM}"/></svg>`;
  return `<div class="wld-bld" data-hid="${esc(h.id)}" data-zone="${zoneOfBiome(h.biome)}" style="left:${ax - w / 2}px;top:${ay - ht}px;width:${w}px;height:${ht}px">
    ${pic}<span class="wld-blv">Lv.${h.level}</span></div>`;
}

/** Where the zone's visible creatures stand (feet), as offsets from the zone centre: back row, then front row. */
const SLOTS = [[-60, 12], [0, 6], [60, 12], [-40, 48], [40, 48], [0, 52]];
const ICON = 50; // a creature's picture, world units (its tap box is larger: see .wld-mon in style.css)

function zoneHtml(zone, hids, locked) {
  const Z = WORLD_ART.zones[zone], [cx, cy] = Z.center, el = ELEMENTS[zone];
  const ov = Z.overlay?.src ? img(Z.overlay.src, 'wld-ov', rectStyle(Z.overlay.rect)) : '';
  const label = locked
    ? `🔒 ${el.label} · build a habitat`
    : `${el.icon} ${el.label}`;
  const zoneBox = `<div class="wld-zone${locked ? ' locked' : ''}${zone === currentZone() ? ' on' : ''}" data-zone="${zone}" role="button" tabindex="0"
      aria-label="${esc(locked ? `${el.label} zone, locked: build ${/^[aeiou]/i.test(el.label) ? 'an' : 'a'} ${el.label} habitat to open it` : `${el.label} zone, ${hids.length} habitat${hids.length === 1 ? '' : 's'}`)}"
      style="left:${cx - Z.rx}px;top:${cy - Z.ry}px;width:${Z.rx * 2}px;height:${Z.ry * 2}px"></div>`;
  if (locked) return { under: ov + zoneBox, over: `<div class="wld-label locked" style="left:${cx}px;top:${cy - 12}px">${label}</div>` };
  const anchors = Z.anchors;
  const blds = hids.map((hid, i) => buildingHtml(S.habitats[hid], anchors[Math.min(i, anchors.length - 1)].map((v, k) => v + (i >= anchors.length ? (k ? 4 : 10) * (i - anchors.length + 1) : 0)))).join('');
  const residents = hids.flatMap(hid => creaturesInHabitat(hid));
  const cap = Math.max(0, Math.min(U().worldMaxIconsPerZone, SLOTS.length));
  const shown = residents.slice(0, cap);
  const wander = U().worldWanderMs;
  const mons = shown.map((c, i) => {
    const r = seq(hash(c.id)), [ox, oy] = SLOTS[i];
    const style = `left:${cx + ox - ICON / 2}px;top:${cy + oy - ICON}px;width:${ICON}px;height:${ICON}px;` +
      `--wx:${(6 + r() * 10).toFixed(1)}px;--wy:${(2 + r() * 5).toFixed(1)}px;--wd:${Math.round(wander * (0.8 + r() * 0.5))}ms;animation-delay:-${Math.round(r() * wander)}ms`;
    return `<div class="wld-mon" data-cid="${esc(c.id)}" role="button" tabindex="0" aria-label="${esc(displayName(c))}" style="${style}"><span class="wld-foot"></span><div class="art"></div></div>`;
  }).join('');
  const more = residents.length - shown.length;
  return {
    under: ov + zoneBox + blds,
    over: mons + `<div class="wld-label" style="left:${cx}px;top:${cy + Z.ry + 4}px">${label}<span class="num"> ${residents.length}</span>${more > 0 ? `<b class="wld-more num">+${more}</b>` : ''}</div>`,
  };
}

// --- The stage ----------------------------------------------------------------------------------------------------

let stage = null, builtSig = '';
let cam = { x: 0, y: 0, z: 1 };
let cb = { onZone: () => {}, onCreature: () => {}, onList: () => {} };

function signature() {
  return [S.habitatOrder.map(hid => { const h = S.habitats[hid]; return h ? `${hid}:${h.biome}:${h.level}:${creaturesInHabitat(hid).map(c => `${c.id}.${c.speciesId || ''}.${c.level || ''}`).join(',')}` : ''; }).join('|'),
    U().worldMaxIconsPerZone, U().worldMeadowZone].join('#');
}

function viewportSize() {
  const vp = stage?.querySelector('#wld-viewport');
  return vp ? [vp.clientWidth || 1, vp.clientHeight || 1] : [1, 1];
}

function applyCam() {
  const camEl = stage?.querySelector('#wld-cam'), vp = stage?.querySelector('#wld-viewport');
  if (!camEl) return;
  const [vw, vh] = viewportSize();
  cam = clampView(cam, vw, vh);
  const s = fitScale(vw, vh) * cam.z;
  camEl.style.transform = `translate(${cam.x.toFixed(1)}px,${cam.y.toFixed(1)}px) scale(${s.toFixed(4)})`;
  camEl.dataset.z = cam.z.toFixed(3);
  vp.style.touchAction = cam.z <= 1.001 ? 'pan-y' : 'none'; // at fit, a vertical swipe still scrolls the page
}

/** The camera as the tests and the reset button see it: { x, y, z, s, vw, vh }. */
export function worldCamera() { const [vw, vh] = viewportSize(); return { ...cam, s: fitScale(vw, vh) * cam.z, vw, vh }; }
export function setWorldCamera(next) { cam = { ...cam, ...next }; applyCam(); return worldCamera(); }
export function resetWorldView() { cam = { x: 0, y: 0, z: 1 }; applyCam(); }

function rebuild() {
  const byZone = habitatsByZone();
  const locked = new Set(ZONES.filter(z => !byZone[z].length));
  const parts = ZONES.map(z => zoneHtml(z, byZone[z], locked.has(z)));
  stage.className = 'section wld-stage';
  stage.style.setProperty('--wld-wander-ms', `${U().worldWanderMs}ms`);
  stage.innerHTML = `
    <div class="wld-bar">
      <span class="wld-title">🏝️ Your island</span>
      <span class="wld-tools">
        <button id="wld-zoom-out" class="ghost" aria-label="Zoom out">−</button>
        <button id="wld-zoom-in" class="ghost" aria-label="Zoom in">+</button>
        <button id="wld-reset" class="ghost" aria-label="Reset the view">⟲</button>
        <button id="wld-list" class="ghost" aria-label="Show habitats as a list">☰ List</button>
      </span>
    </div>
    <div class="wld-viewport" id="wld-viewport">
      <div class="wld-backdrop">${backdropHtml()}</div>
      <div class="wld-cam" id="wld-cam" style="width:${WORLD.w}px;height:${WORLD.h}px">
        ${WORLD_ART.base.src ? img(WORLD_ART.base.src, 'wld-base', rectStyle(WORLD_ART.base.rect)) : ''}
        ${islandSvg(locked)}
        ${parts.map(p => p.under).join('')}
        ${parts.map(p => p.over).join('')}
      </div>
    </div>
    <div class="wld-hint dim">Tap a zone for its habitats, a creature for its card. Drag to look around; pinch, scroll or +/− to zoom.</div>`;
  for (const el of stage.querySelectorAll('.wld-mon')) {
    const c = S.creatures[el.dataset.cid];
    if (c) mountArt(el.querySelector('.art'), c, { thumb: true });
  }
  builtSig = signature();
  applyCam();
}

/** Act on a tap (or Enter / Space) on `t`: a creature opens its window, a building or zone opens the zone panel. */
function activate(t) {
  if (!t || !t.closest) return false;
  const mon = t.closest('.wld-mon');
  if (mon && S.creatures[mon.dataset.cid]) { cb.onCreature(S.creatures[mon.dataset.cid]); return true; }
  const bld = t.closest('.wld-bld');
  if (bld) { setCurrentZone(bld.dataset.zone); cb.onZone(bld.dataset.zone, bld.dataset.hid); return true; }
  const zone = t.closest('.wld-zone');
  if (zone) { setCurrentZone(zone.dataset.zone); cb.onZone(zone.dataset.zone, null); return true; }
  return false;
}

function zoomBy(f) {
  const [vw, vh] = viewportSize();
  cam = zoomAt(cam, cam.z * f, vw / 2, vh / 2, vw, vh);
  applyCam();
}

function wire() {
  // Buttons on the bar: plain clicks.
  stage.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.id === 'wld-zoom-in') zoomBy(1.5);
    else if (b.id === 'wld-zoom-out') zoomBy(1 / 1.5);
    else if (b.id === 'wld-reset') resetWorldView();
    else if (b.id === 'wld-list') cb.onList();
  });
  stage.addEventListener('keydown', e => {
    if ((e.key === 'Enter' || e.key === ' ') && e.target.closest('#wld-viewport') && activate(e.target)) e.preventDefault();
  });
  // The viewport: one pointer pans (or taps), two pinch.
  const pts = new Map();
  let g = null; // the gesture: { downTarget, x0, y0, cam0, moved, pinch }
  const vpOf = () => stage.querySelector('#wld-viewport');
  const local = e => { const r = vpOf().getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  stage.addEventListener('pointerdown', e => {
    const vp = vpOf();
    if (!vp || !vp.contains(e.target) || (e.pointerType === 'mouse' && e.button !== 0)) return;
    pts.set(e.pointerId, local(e));
    if (pts.size === 1) g = { downTarget: e.target, x0: pts.get(e.pointerId)[0], y0: pts.get(e.pointerId)[1], cam0: { ...cam }, moved: false, pinch: null };
    else if (pts.size === 2 && g) {
      const [a, b] = [...pts.values()];
      g.moved = true;
      g.pinch = { d0: Math.hypot(a[0] - b[0], a[1] - b[1]) || 1, cam0: { ...cam }, mid0: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] };
      try { vp.setPointerCapture(e.pointerId); } catch { /* a pointer already gone */ }
    }
  });
  stage.addEventListener('pointermove', e => {
    if (!g || !pts.has(e.pointerId)) return;
    pts.set(e.pointerId, local(e));
    const [vw, vh] = viewportSize();
    if (g.pinch && pts.size >= 2) {
      const [a, b] = [...pts.values()];
      const d = Math.hypot(a[0] - b[0], a[1] - b[1]), mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      const p = g.pinch, z = zoomAt(p.cam0, p.cam0.z * d / p.d0, p.mid0[0], p.mid0[1], vw, vh);
      cam = clampView({ x: z.x + mid[0] - p.mid0[0], y: z.y + mid[1] - p.mid0[1], z: z.z }, vw, vh);
      applyCam();
      return;
    }
    if (pts.size !== 1) return;
    const [x, y] = pts.get(e.pointerId);
    if (!g.moved && Math.hypot(x - g.x0, y - g.y0) < U().worldTapSlopPx) return;
    if (!g.moved) { g.moved = true; try { vpOf().setPointerCapture(e.pointerId); } catch { /* gone */ } }
    cam = clampView({ x: g.cam0.x + x - g.x0, y: g.cam0.y + y - g.y0, z: g.cam0.z }, vw, vh);
    applyCam();
  });
  const end = (e, cancelled) => {
    if (!pts.has(e.pointerId)) return;
    pts.delete(e.pointerId);
    if (!g) return;
    if (pts.size === 1 && g.pinch) { // one finger lifted from a pinch: carry on panning from here
      const [x, y] = [...pts.values()][0];
      g = { ...g, x0: x, y0: y, cam0: { ...cam }, pinch: null };
      return;
    }
    if (pts.size === 0) {
      if (!cancelled && !g.moved) activate(g.downTarget);
      g = null;
    }
  };
  stage.addEventListener('pointerup', e => end(e, false));
  stage.addEventListener('pointercancel', e => end(e, true));
  stage.addEventListener('wheel', e => {
    const vp = vpOf();
    if (!vp || !vp.contains(e.target)) return;
    e.preventDefault();
    const [vw, vh] = viewportSize(), [px, py] = local(e);
    cam = zoomAt(cam, cam.z * Math.exp(-e.deltaY * 0.0015), px, py, vw, vh);
    applyCam();
  }, { passive: false });
  if (typeof ResizeObserver === 'function') new ResizeObserver(() => applyCam()).observe(stage);
}

/**
 * Put the island stage in `host` (kept across renders, rebuilt only when what it shows has changed).
 * callbacks: onZone(zone, habitatId|null), onCreature(c), onList().
 */
export function mountWorld(host, callbacks) {
  cb = { ...cb, ...callbacks };
  if (!stage) { stage = document.createElement('div'); stage.id = 'wld-stage'; wire(); builtSig = ''; }
  if (stage.parentNode !== host) host.replaceChildren(stage);
  currentZone();
  if (signature() !== builtSig) rebuild(); // the tick and tab switches never measure (ResizeObserver re-fits)
  return stage;
}

/** Scroll so the open zone's panel is in view (the tap that "opens" a zone). */
export function showZonePanel(panel) {
  panel?.scrollIntoView({ block: 'start', behavior: reducedMotion() ? 'auto' : 'smooth' });
}
