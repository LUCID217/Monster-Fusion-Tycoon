// ============================================================================
// ui_world.js — the Menagerie as one floating island with five element zones (Eugene's playtest, 17 Dec 2026).
//
// The island sits over a starry backdrop in a 3/4 view and is shaped like a cog (Eugene, 17 Dec 2026): the Meadow
// zone is the round hub in the centre, and the five element zones (Ember, Stone, Frost, Tide, Grove) are ring
// segments around it. Each zone holds the habitats of its biome, drawn as buildings at the zone's anchors, and the zone's residents wander on it as small pictures (at most CONFIG.ui.worldMaxIconsPerZone, the rest
// as "+N"). Tap a creature: its window. Tap a zone or a building: that zone's habitat panel (ui_menagerie.js renders
// it below, with today's habitat blocks). A zone with no habitat is greyed with its unlock condition.
// Drag to pan, pinch or wheel to zoom (clamped to the island), buttons for zoom and reset.
//
// Every picture comes from the one asset map, js/world_art.js (ISLAND_ART.md); a null src draws the placeholder.
// The painted island (Eugene's art, 17 Dec 2026): when ISLAND_PICTURE loads, the island IS that one picture and the zones,
// anchors, wander spots and labels come from the shapes traced on it; if it fails to load, the code-drawn cog is drawn.
// Nothing here is saved: positions come from the creature ids, the camera and the List toggle live outside the save.
// Like ui_islands.js, the stage is kept across income ticks and rebuilt only when what it shows changes (its
// signature); the camera moves by transform only.
// ============================================================================

import { CONFIG, ELEMENTS } from './config.js';
import { S, creaturesInHabitat } from './state.js';
import { mountArt, esc } from './ui.js';
import { storeGet, storeSet } from './save.js';
import { displayName } from './creature.js';
import { onModeChange } from './mode.js';
import { WORLD, WORLD_ART, ISLAND, ISLAND_PICTURE, islandSrc, ISLAND_PICTURE_WORLD, ISLAND_FX, TRAINER_ART, KEEPER_ART } from './world_art.js';
import { trainerPresent, presentTrainers } from './trainers.js';
import { frame as etsaoFrame, effectDpr, frameBudgetMs } from './etsao.js';

/** The five element zones, the ring segments clockwise from the back. */
export const RING = ['ember', 'stone', 'frost', 'tide', 'grove'];
/** Every zone: the Meadow hub in the centre of the cog, then the ring. */
export const ZONES = ['meadow', ...RING];
/** The List / Island choice: a UI preference with its own key, never part of mft_save. */
export const MENAGERIE_VIEW_KEY = 'mft_ui.menagerieView';

const U = () => CONFIG.ui;
const reducedMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

export function worldOn() { return CONFIG.ui.world === true; }

let viewPref = null;
// Ship item 17: 'home' (one habitat full screen, ui_home.js) is the first screen while CONFIG.ui.home is on; the
// keeper's World or List choice is kept like the List toggle always was.
export function menagerieView() {
  if (viewPref) return viewPref;
  const v = storeGet(MENAGERIE_VIEW_KEY);
  viewPref = v === 'list' ? 'list' : v === 'island' ? 'island' : CONFIG.ui.home.enabled === true ? 'home' : 'island';
  return viewPref;
}
export function setMenagerieView(v) {
  viewPref = v === 'list' ? 'list' : v === 'home' && CONFIG.ui.home.enabled === true ? 'home' : 'island';
  storeSet(MENAGERIE_VIEW_KEY, viewPref);
}

// --- Zones (pure) -------------------------------------------------------------------------------------------------

/** Display name, icon and colour of a zone: the five elements, plus the Meadow hub (no element). */
export const ZONE_INFO = { meadow: { icon: '🌼', label: 'Meadow', color: '#8fbf5a' }, ...Object.fromEntries(RING.map(z => [z, ELEMENTS[z]])) };

/** The zone a habitat of biome `b` stands in: its own element's segment, or the Meadow hub for anything else. */
export function zoneOfBiome(b) {
  return RING.includes(b) ? b : 'meadow';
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

// --- The painted island or the cog -------------------------------------------------------------------------------

let picMissing = false;
/** True while the painted island is in use (src set and not failed to load); false: the code-drawn cog (fallback). */
export function pictureOn() { return !!ISLAND_PICTURE.src && !picMissing; }
/** The world's size in units: the painted island's (640 x 336) or the cog's (640 x 480). */
export function worldSize() { return pictureOn() ? ISLAND_PICTURE_WORLD : WORLD; }
const picK = () => ISLAND_PICTURE_WORLD.w / ISLAND_PICTURE.size[0];
/** A picture point (pixels of the traced picture) in world units. */
export function picToWorld([x, y]) { const k = picK(); return [x * k, y * k]; }
/** A zone's traced ground on the painted island, in world units. */
export function zonePolygon(zone) { return ISLAND_PICTURE.zones[zone].poly.map(picToWorld); }
let picProbe = null;
/** Loads the painted island once; resolves to its natural width, or 0 if it failed to load (a missing file, the one-file
 *  offline build): then the code-drawn cog is drawn instead. A CSS background, not an <img>, so the tab's image keeper
 *  (ui.js keepImages) never moves it on a tick. */
export function islandPictureReady() {
  if (!picProbe) picProbe = new Promise(ok => {
    const im = new Image();
    im.onload = () => ok(im.naturalWidth);
    im.onerror = () => { picMissing = true; ok(0); if (stage) { cam = { x: 0, y: 0, z: 1 }; rebuild(); } };
    im.src = islandSrc();
  });
  return picProbe;
}
onModeChange(() => { picProbe = null; if (stage?.isConnected) rebuild(); }); // Golden Dusk and Night each have a picture
/** Even-odd ray test: is (x, y) inside the polygon? */
export function inPolygon(x, y, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
/** Where a zone's habitat buildings stand (bottom-centre), world units: the picture's anchors or the cog's. */
export function zoneAnchors(zone) {
  if (pictureOn()) return ISLAND_PICTURE.zones[zone].anchors.map(picToWorld);
  return (zone === 'meadow' ? WORLD_ART.hub : WORLD_ART.zones[zone]).anchors;
}

// --- Cog geometry (pure) ------------------------------------------------------------------------------------------

const RAD = Math.PI / 180;
/** The world point at angle `a` (degrees) and radius `r` on the squashed island (see world_art.js). */
export function islandPoint(a, r) {
  const [cx, cy] = ISLAND.center;
  return [cx + r * Math.cos(a * RAD), cy + r * Math.sin(a * RAD) * ISLAND.squash];
}
/** A segment's angular span [from, to] in degrees, the path gap taken off both sides. */
export function segmentSpan(zone) {
  const a = WORLD_ART.zones[zone].angle, half = 36 - ISLAND.ring.gapDeg / 2;
  return [a - half, a + half];
}
/** The SVG path of a zone's ground: the hub's ellipse, or a ring segment whose inner edge curves around the hub. */
export function zonePath(zone) {
  if (pictureOn()) return 'M' + zonePolygon(zone).map(p => p.map(v => v.toFixed(1)).join(',')).join(' L') + ' Z';
  const [cx, cy] = ISLAND.center;
  if (zone === 'meadow') {
    const rx = ISLAND.hub, ry = rx * ISLAND.squash;
    return `M${cx - rx},${cy} A${rx},${ry} 0 1 0 ${cx + rx},${cy} A${rx},${ry} 0 1 0 ${cx - rx},${cy} Z`;
  }
  const [a0, a1] = segmentSpan(zone), { inner, outer } = ISLAND.ring, k = ISLAND.squash;
  const f = p => p.map(v => v.toFixed(1)).join(',');
  const large = a1 - a0 > 180 ? 1 : 0;
  return `M${f(islandPoint(a0, outer))} A${outer},${outer * k} 0 ${large} 1 ${f(islandPoint(a1, outer))}` +
    ` L${f(islandPoint(a1, inner))} A${inner},${inner * k} 0 ${large} 0 ${f(islandPoint(a0, inner))} Z`;
}
/** Which zone's ground the world point (x, y) is on, or null (the paths between zones, the rim, the sky). */
export function zoneAtPoint(x, y) {
  if (pictureOn()) return ZONES.find(z => inPolygon(x, y, zonePolygon(z))) || null;
  const [cx, cy] = ISLAND.center;
  const dx = x - cx, dy = (y - cy) / ISLAND.squash, r = Math.hypot(dx, dy);
  if (r <= ISLAND.hub) return 'meadow';
  if (r < ISLAND.ring.inner || r > ISLAND.ring.outer) return null;
  const a = Math.atan2(dy, dx) / RAD;
  for (const z of RING) {
    const [a0, a1] = segmentSpan(z);
    const d = ((a - (a0 + a1) / 2) % 360 + 540) % 360 - 180;
    if (Math.abs(d) <= (a1 - a0) / 2) return z;
  }
  return null;
}
const facesViewer = zone => zone !== 'meadow' && Math.sin(WORLD_ART.zones[zone].angle * RAD) > 0.2;
/** Where a zone's visible creatures stand (feet), back to front: up to six world points. */
export function zoneSlots(zone) {
  let pts;
  if (pictureOn()) pts = ISLAND_PICTURE.zones[zone].wander.map(picToWorld);
  else if (zone === 'meadow') {
    const [cx, cy] = ISLAND.center;
    pts = [[-62, 18], [0, 12], [62, 18], [-36, 50], [36, 50], [0, 56]].map(([x, y]) => [cx + x, cy + y]);
  } else {
    const a = WORLD_ART.zones[zone].angle, rows = [168, 218];
    pts = [-20, 0, 20].map(d => islandPoint(a + d, rows[0])).concat([-15, 0, 15].map(d => islandPoint(a + d, rows[1])));
  }
  return pts.sort((p, q) => p[1] - q[1]);
}
/** Where a zone's label sits (its top centre): a locked zone's middle; an open segment's inner curve (facing away)
 *  or just under its rim (facing the viewer); the open hub's front edge. Clear of buildings and most creatures. */
function labelPoint(zone, locked) {
  if (pictureOn()) {
    const poly = zonePolygon(zone), xs = poly.map(p => p[0]), ys = poly.map(p => p[1]);
    const [x, y] = locked ? [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2 - 12] : picToWorld(ISLAND_PICTURE.zones[zone].label);
    return [Math.min(worldSize().w - 64, Math.max(64, x)), Math.min(worldSize().h - 22, y)];
  }
  const [cx, cy] = ISLAND.center;
  if (zone === 'meadow') return locked ? [cx, cy - 12] : [cx, cy + ISLAND.hub * ISLAND.squash - 6];
  const { inner, outer } = ISLAND.ring, a = WORLD_ART.zones[zone].angle;
  const side = !locked && !facesViewer(zone) && Math.abs(Math.sin(a * RAD)) < 0.5; // Stone, Grove: the front corner
  if (side) { const [x, y] = islandPoint(a + 30 * Math.sign(Math.cos(a * RAD)), (inner + outer) / 2); return [Math.min(WORLD.w - 64, Math.max(64, x)), y]; }
  const [x, y] = islandPoint(a, locked ? (inner + outer) / 2 : facesViewer(zone) ? outer + 10 : inner - 4);
  return [Math.min(WORLD.w - 64, Math.max(64, x)), locked ? y - 12 : facesViewer(zone) ? y : y - 10];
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
export function fitScale(vw, vh) { const W = worldSize(); return Math.max(0.01, Math.min(vw / W.w, vh / W.h)); }

/**
 * Clamp a camera { x, y, z } (x, y: the world's top-left in viewport px; z: zoom, 1 = fit) for a vw x vh viewport:
 * z within [1, maxZ]; on an axis where the world is smaller than the viewport it is centred, otherwise its edges
 * never come inside the viewport (the island can't be lost off screen).
 */
/** The zoom limit: CONFIG's, but on the painted island never past ISLAND_FX.zoomCap.picPx device px per picture px (it goes
 *  soft beyond that, e.g. about 2x on a DPR-3 phone), and never below zoomCap.floor. */
export function maxZoom(vw, vh) {
  const cfg = U().worldMaxZoom;
  if (!pictureOn()) return cfg;
  const d = Math.min(3, globalThis.devicePixelRatio || 1), px = fitScale(vw, vh) * d * picK(), c = ISLAND_FX.zoomCap;
  return Math.min(cfg, Math.max(c.floor, c.picPx / px));
}

export function clampView(cam, vw, vh, maxZ = maxZoom(vw, vh)) {
  const z = Math.min(Math.max(Number(cam.z) || 1, 1), Math.max(1, maxZ));
  const s = fitScale(vw, vh) * z, cw = worldSize().w * s, ch = worldSize().h * s;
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

/** The starry backdrop (placeholder): night gradient from CSS, stars, far mountains and a cloud bank. */
function backdropHtml() {
  if (WORLD_ART.backdrop.src && !pictureOn()) return img(WORLD_ART.backdrop.src, 'wld-bg-img');
  const r = seq(7);
  const stars = Array.from({ length: 70 }, () => `<circle cx="${(r() * 1000).toFixed(0)}" cy="${(r() * 420).toFixed(0)}" r="${(0.6 + r() * 1.6).toFixed(1)}" fill="#fff" opacity="${(0.35 + r() * 0.6).toFixed(2)}"/>`).join('');
  // The painted island brings its own sky: round it, only stars over the CSS gradient that matches its edges.
  if (pictureOn()) return `<svg class="wld-bg" viewBox="0 0 1000 600" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">${stars}</svg>`;
  return `<svg class="wld-bg" viewBox="0 0 1000 600" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">
    ${stars}
    <path d="M0,470 L90,380 L160,430 L260,330 L350,420 L450,360 L560,440 L650,350 L760,430 L860,370 L1000,440 L1000,600 L0,600 Z" fill="#3b2f63" opacity=".75"/>
    <path d="M0,520 Q120,470 240,510 T480,505 T720,500 T1000,500 L1000,600 L0,600 Z" fill="#f3e9ff" opacity=".22"/>
    <path d="M0,560 Q160,520 320,555 T640,548 T1000,545 L1000,600 L0,600 Z" fill="#f3e9ff" opacity=".3"/>
  </svg>`;
}

/** A little code-drawn landmark per zone at (x, y) (placeholder art only). */
function zoneDeco(zone, x, y, col) {
  const d = shade(col, -0.35), l = shade(col, 0.45);
  switch (zone) {
    case 'ember': return `<path d="M${x - 14},${y + 8} l14,-26 l14,26 Z" fill="${d}" stroke="${PLUM}" stroke-width="2"/><path d="M${x - 4},${y - 10} l4,-8 l4,8 Z" fill="#ffc04d"/>`;
    case 'stone': return `<path d="M${x - 14},${y + 8} l10,-20 l14,6 l6,14 Z" fill="${d}" stroke="${PLUM}" stroke-width="2"/>`;
    case 'frost': return `<path d="M${x - 12},${y + 8} l12,-22 l12,22 Z" fill="#fff" stroke="${PLUM}" stroke-width="2"/>`;
    case 'tide': return `<ellipse cx="${x}" cy="${y + 2}" rx="22" ry="8" fill="${l}" stroke="${PLUM}" stroke-width="2"/>`;
    case 'meadow': return `<circle cx="${x}" cy="${y}" r="4" fill="#ffd75e" stroke="${PLUM}" stroke-width="1.5"/>`;
    default: return `<circle cx="${x}" cy="${y - 2}" r="11" fill="${d}" stroke="${PLUM}" stroke-width="2"/>`;
  }
}

/** The island base, the cog's paths, the zone patches and their art overlays (each clipped to its zone: the mask). */
function islandSvg(locked) {
  const r = seq(hash('world-island'));
  const [cx, cy] = ISLAND.center, rx = ISLAND.ring.outer + 4, ry = rx * ISLAND.squash, band = 16, k = ISLAND.squash;
  const pts = [];
  for (let i = 0; i <= 10; i++) {
    const t = i / 10, x = cx - rx + 2 * rx * t;
    const y = cy + band + Math.sin(Math.PI * t) * (230 + r() * 26) - 30 * Math.sin(Math.PI * t) ** 4;
    pts.push(`${x.toFixed(0)},${Math.min(474, y).toFixed(0)}`);
  }
  const under = `M${cx - rx},${cy} L${pts.join(' L')} L${cx + rx},${cy} Z`;
  const masks = ZONES.map(z => `<clipPath id="wld-mask-${z}"><path d="${zonePath(z)}"/></clipPath>`).join('');
  const overlay = z => {
    const ov = (z === 'meadow' ? WORLD_ART.hub : WORLD_ART.zones[z]).overlay;
    if (!ov?.src) return '';
    const [x, y, w, h] = ov.rect;
    return `<image href="${esc(ov.src)}" x="${x}" y="${y}" width="${w}" height="${h}" preserveAspectRatio="none" clip-path="url(#wld-mask-${z})"/>`;
  };
  const patch = z => {
    const col = locked.has(z) ? LOCK : ZONE_INFO[z].color, d = zonePath(z), lift = z === 'meadow' ? 8 : 6;
    let deco = '';
    if (!locked.has(z) && !overlay(z)) {
      if (z === 'meadow') deco = [[-84, -14], [86, -8], [-92, 22], [94, 26]].map(([x, y]) => zoneDeco(z, cx + x, cy + y, col)).join('');
      else { const [a0, a1] = segmentSpan(z); deco = [a0 + 6, a1 - 6].map(a => zoneDeco(z, ...islandPoint(a, (ISLAND.ring.inner + ISLAND.ring.outer) / 2), col)).join(''); }
    }
    return `<g class="wld-patch${locked.has(z) ? ' locked' : ''}" data-zone="${z}">
      <path d="${d}" transform="translate(0 ${lift})" fill="${shade(col, -0.4)}"/>
      <path d="${d}" fill="${shade(col, z === 'meadow' ? 0.1 : 0.2)}" stroke="${PLUM}" stroke-width="2.5" stroke-linejoin="round"/>
      ${overlay(z)}${deco}
    </g>`;
  };
  // The cog's paths: a sandy ring between the hub and the segments, and a spoke in each gap between two segments.
  const spokes = RING.map(z => {
    const a = segmentSpan(z)[1] + ISLAND.ring.gapDeg / 2, w = ISLAND.ring.gapDeg * 1.6;
    const p = [islandPoint(a - w, ISLAND.hub), islandPoint(a - w, rx - 2), islandPoint(a + w, rx - 2), islandPoint(a + w, ISLAND.hub)];
    return `<path d="M${p.map(q => q.map(v => v.toFixed(1)).join(',')).join(' L')} Z" fill="#e6d3a0"/>`;
  }).join('');
  const pathR = (ISLAND.hub + ISLAND.ring.inner) / 2 + 6;
  return `<svg class="wld-island" viewBox="0 0 ${WORLD.w} ${WORLD.h}" aria-hidden="true" focusable="false">
    <defs><linearGradient id="wld-rock" x1="0" y1="0" x2="1" y2=".4"><stop offset="0" stop-color="#b9a08a"/><stop offset="1" stop-color="#6f5a4c"/></linearGradient>${masks}</defs>
    ${WORLD_ART.base.src ? (() => { const [x, y, w, h] = WORLD_ART.base.rect; return `<image href="${esc(WORLD_ART.base.src)}" x="${x}" y="${y}" width="${w}" height="${h}" preserveAspectRatio="none"/>`; })()
    : `<path d="${under}" fill="url(#wld-rock)" stroke="${PLUM}" stroke-width="3" stroke-linejoin="round"/>
    <path d="M${cx - rx},${cy} A${rx},${ry} 0 0 0 ${cx + rx},${cy} L${cx + rx},${cy + band} A${rx},${ry} 0 0 1 ${cx - rx},${cy + band} Z" fill="#5d4a3a"/>
    <ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="#c9b27e" stroke="${PLUM}" stroke-width="3"/>
    ${spokes}
    <ellipse cx="${cx}" cy="${cy}" rx="${pathR}" ry="${pathR * k}" fill="#e6d3a0"/>`}
    ${RING.map(patch).join('')}
    ${patch('meadow')}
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
  const z = pictureOn() ? `;z-index:${Math.round(ay) + 1}` : ''; // the painted island: nearer the viewer is drawn in front
  return `<div class="wld-bld${facesViewer(zoneOfBiome(h.biome)) ? ' front' : ''}" data-hid="${esc(h.id)}" data-zone="${zoneOfBiome(h.biome)}" style="left:${(ax - w / 2).toFixed(1)}px;top:${(ay - ht).toFixed(1)}px;width:${w}px;height:${ht}px${z}">
    ${pic}<span class="wld-blv">Lv.${h.level}</span></div>`;
}

/** A creature's picture, world units (its tap box is larger: see .wld-mon in style.css); smaller on the painted island,
 *  whose zones are smaller than the cog's. */
const icon = () => (pictureOn() ? 40 : 50);

/** The tap areas: one SVG path per zone, the hub's ellipse or the curved ring segment (hit-tested by its shape). */
function hitSvg(byZone, locked) {
  const paths = ZONES.map(z => {
    const info = ZONE_INFO[z], n = byZone[z].length, lk = locked.has(z);
    const aria = lk ? `${info.label} zone, locked: build ${/^[aeiou]/i.test(info.label) ? 'an' : 'a'} ${info.label} habitat to open it`
      : `${info.label} zone, ${n} habitat${n === 1 ? '' : 's'}`;
    return `<path class="wld-zone${lk ? ' locked' : ''}${z === currentZone() ? ' on' : ''}" data-zone="${z}" role="button" tabindex="0" aria-label="${esc(aria)}" d="${zonePath(z)}"/>`;
  }).join('');
  const W = worldSize();
  return `<svg class="wld-hit" viewBox="0 0 ${W.w} ${W.h}">${paths}</svg>`;
}

function zoneHtml(zone, hids, locked) {
  const info = ZONE_INFO[zone], [lx, ly] = labelPoint(zone, locked);
  if (locked) return { under: '', over: `<div class="wld-label locked" data-zone="${zone}" style="left:${lx}px;top:${ly}px">🔒 ${info.label} · build a habitat</div>` };
  const anchors = zoneAnchors(zone);
  const at = hids.map((hid, i) => anchors[Math.min(i, anchors.length - 1)].map((v, k) => v + (i >= anchors.length ? (k ? 4 : 10) * (i - anchors.length + 1) : 0)));
  const blds = hids.map((hid, i) => buildingHtml(S.habitats[hid], at[i])).join('');
  const residents = hids.flatMap(hid => creaturesInHabitat(hid));
  const slots = zoneSlots(zone);
  const cap = Math.max(0, Math.min(U().worldMaxIconsPerZone, slots.length));
  const shown = residents.slice(0, cap);
  const wander = U().worldWanderMs;
  const mons = shown.map((c, i) => {
    const r = seq(hash(c.id)), [fx, fy] = slots[i], ICON = icon();
    const style = `left:${(fx - ICON / 2).toFixed(1)}px;top:${(fy - ICON).toFixed(1)}px;width:${ICON}px;height:${ICON}px;` + (pictureOn() ? `z-index:${Math.round(fy)};` : '') +
      `--wx:${(6 + r() * 10).toFixed(1)}px;--wy:${(2 + r() * 5).toFixed(1)}px;--wd:${Math.round(wander * (0.8 + r() * 0.5))}ms;animation-delay:-${Math.round(r() * wander)}ms`;
    return `<div class="wld-mon" data-cid="${esc(c.id)}" role="button" tabindex="0" aria-label="${esc(displayName(c))}" style="${style}"><span class="wld-foot"></span><div class="art"></div></div>`;
  }).join('');
  const more = residents.length - shown.length;
  return {
    under: blds,
    over: mons + trainerHtml(zone, slots) + keeperHtml(zone, hids, at, slots) + `<div class="wld-label" data-zone="${zone}" style="left:${lx.toFixed(0)}px;top:${ly.toFixed(0)}px">${info.icon} ${info.label}<span class="num"> ${residents.length}</span>${more > 0 ? `<b class="wld-more num">+${more}</b>` : ''}</div>`,
  };
}

/** Trainers brief: the zone's trainer, standing at its spot once a habitat there has a Keeper (trainers.js). A tap
 *  opens the lesson window. Its picture loads only now (lazy); if it can't load, a round element badge stands in. */
const trainerSpot = (zone, slots) => (pictureOn() ? picToWorld(TRAINER_ART[zone].spot) : (slots[slots.length - 1] || [WORLD.w / 2, WORLD.h / 2]).map((v, k) => v + (k ? 0 : 34)));
export const TRAINER_H = 50; // world units tall (creatures are 40-50): about 44 px with its tap box on a 390 px phone
function trainerHtml(zone, slots) {
  const art = TRAINER_ART[zone];
  if (!art || !trainerPresent(zone)) return '';
  const T = CONFIG.trainers;
  const [fx, fy] = trainerSpot(zone, slots);
  const w = TRAINER_H * 0.8;
  const style = `left:${(fx - w / 2).toFixed(1)}px;top:${(fy - TRAINER_H).toFixed(1)}px;width:${w.toFixed(1)}px;height:${TRAINER_H}px` + (pictureOn() ? `;z-index:${Math.round(fy)}` : '');
  const label = `${T.names[zone]}, the ${T.titles[zone]}`;
  return `<div class="wld-trainer" data-trainer="${zone}" role="button" tabindex="0" aria-label="${esc(label)}" title="${esc(label)}" style="${style}">
    <span class="wld-foot"></span><img src="${esc(art.sm)}" alt="" draggable="false" decoding="async">
</div>`;
}

/** Keepers on the islands (Eugene 20 Dec 2026): once a habitat of an element has a Keeper, that element's Keeper
 *  character stands at its post beside the zone's first hut (KEEPER_ART spot), clear of the huts' pictures, the
 *  labels and the trainer. Its 80 x 80 unit tap box (about 44 px at fit, like the trainer's) is drawn under the hut
 *  wherever they meet, so the hut keeps its whole tap area. It bobs by its own compositor CSS animation (own period and phase; still under
 *  reduced motion). A tap opens that island's zone panel (the Keeper line is there). Built only on a rebuild (the
 *  stage's signature holds each zone's Keeper hut), never on a tick. If its picture can't load it is removed. */
export const KEEPER_H = 48, KEEPER_GAP = 54; // world units: its height; hut anchor to its centre, sideways (clear of the hut's 58-wide box)
export function keeperHut(zone) {
  if (!KEEPER_ART[zone]) return null;
  return S.habitatOrder.find(hid => { const h = S.habitats[hid]; return h && zoneOfBiome(h.biome) === zone && (h.keeper | 0) >= 1; }) || null;
}
function keeperSpot(zone, hids, at, slots) {
  const hid = keeperHut(zone), i = hids.indexOf(hid);
  if (i < 0) return null;
  const [ax, ay] = at[0]; // the zone's first hut: the post stands beside it
  if (pictureOn()) return [...picToWorld(KEEPER_ART[zone].spot), ax, ay];
  // The code-drawn cog (the picture failed): beside the first hut, on the side away from the trainer.
  const [tx] = trainerSpot(zone, slots), side = trainerPresent(zone) && tx > ax ? -1 : 1;
  return [Math.min(worldSize().w - 24, Math.max(24, ax + side * KEEPER_GAP)), ay, ax, ay];
}
function keeperHtml(zone, hids, at, slots) {
  const art = KEEPER_ART[zone], spot = art && keeperSpot(zone, hids, at, slots);
  if (!spot) return '';
  const [fx, fy, ax, ay] = spot, w = KEEPER_H * 0.85, r = seq(hash('keeper-' + zone)), per = 3.6 + r() * 1.4;
  // Drawn by depth like the creatures, but under its hut wherever its tap box (80 x 80) meets the hut's (58 x 56 + the
  // islet's lift): the hut keeps its whole tap area.
  const meets = Math.abs(fx - ax) < 40 + 29 && fy + 20 > ay - 62 && fy - KEEPER_H - 12 < ay;
  const style = `left:${(fx - w / 2).toFixed(1)}px;top:${(fy - KEEPER_H).toFixed(1)}px;width:${w.toFixed(1)}px;height:${KEEPER_H}px` + (pictureOn() ? `;z-index:${meets ? Math.min(Math.round(fy), Math.round(ay)) : Math.round(fy)}` : '') +
    `;animation-duration:${(per / 2).toFixed(2)}s;animation-delay:-${(r() * per).toFixed(2)}s`;
  const label = `${ZONE_INFO[zone].label} Keeper: open the ${ZONE_INFO[zone].label} habitats`;
  return `<div class="wld-keeper" data-keeper="${zone}" data-hid="${esc(keeperHut(zone))}" role="button" tabindex="0" aria-label="${esc(label)}" title="${esc(label)}" style="${style}">
    <span class="wld-foot"></span><img src="${esc(art.sm)}" alt="" draggable="false" decoding="async">
</div>`;
}

let trainerOpener = () => {};
/** ui_trainers.js registers the lesson window (kept out of this module's imports: no cycle). */
export function setTrainerOpener(fn) { trainerOpener = fn; }

// --- The stage ----------------------------------------------------------------------------------------------------

let stage = null, builtSig = '';
let cam = { x: 0, y: 0, z: 1 };
let cb = { onZone: () => {}, onCreature: () => {}, onList: () => {} };

function signature() {
  return [S.habitatOrder.map(hid => { const h = S.habitats[hid]; return h ? `${hid}:${h.biome}:${h.level}:${creaturesInHabitat(hid).map(c => `${c.id}.${c.speciesId || ''}.${c.level || ''}`).join(',')}` : ''; }).join('|'),
    U().worldMaxIconsPerZone, pictureOn(), presentTrainers().join(), ZONES.map(keeperHut).join()].join('#');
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
  fx?.fxLayout(cam.x, cam.y, s, vw, vh);
}

// The ambient animation (assets/world/island-fx.js): loaded when the painted island first shows, never in the first
// download (the one-file offline build and a page opened from a file can't load it: the island just stays still).
let fx = null, fxLoad = null;
/** Resolves to the animation module (or null if it can't load); the tests read its fxStat. */
export function worldFx() {
  if (!fxLoad) fxLoad = ISLAND_FX.code && location.protocol !== 'file:' ? import(new URL(ISLAND_FX.code, location.href).href).then(m => {
    m.fxInit(ISLAND_FX, ISLAND_PICTURE, ISLAND_PICTURE_WORLD, { frame: etsaoFrame, dpr: effectDpr, budget: frameBudgetMs }); fx = m; // paced and scaled by ETSAO
    if (stage?.querySelector('.wld-fx')) { fx.fxMount(stage); applyCam(); }
    return m;
  }).catch(() => null) : Promise.resolve(null);
  return fxLoad;
}

/** The camera as the tests and the reset button see it: { x, y, z, s, vw, vh }. */
export function worldCamera() { const [vw, vh] = viewportSize(); return { ...cam, s: fitScale(vw, vh) * cam.z, vw, vh }; }
export function setWorldCamera(next) { cam = { ...cam, ...next }; applyCam(); return worldCamera(); }
export function resetWorldView() { cam = { x: 0, y: 0, z: 1 }; applyCam(); }

function rebuild() {
  const byZone = habitatsByZone();
  const locked = new Set(ZONES.filter(z => !byZone[z].length));
  const parts = ZONES.map(z => zoneHtml(z, byZone[z], locked.has(z)));
  const pic = pictureOn(), W = worldSize();
  stage.className = 'section wld-stage';
  stage.style.setProperty('--wld-wander-ms', `${U().worldWanderMs}ms`);
  stage.innerHTML = `
    <div class="wld-bar">
      <span class="wld-title">🏝️ Your island</span>
      <span class="wld-tools">
        <button id="wld-zoom-out" class="ghost" aria-label="Zoom out">−</button>
        <button id="wld-zoom-in" class="ghost" aria-label="Zoom in">+</button>
        <button id="wld-reset" class="ghost" aria-label="Reset the view"><svg class="ico" aria-hidden="true"><use href="#i-reset"/></svg></button>
        <button id="wld-list" class="ghost" aria-label="Show habitats as a list">☰ List</button>
      </span>
    </div>
    <div class="wld-viewport${pic ? ' art' : ''}" id="wld-viewport">
      <div class="wld-backdrop">${backdropHtml()}</div>
      <div class="wld-cam${pic ? ' art' : ''}" id="wld-cam" style="width:${W.w}px;height:${W.h}px">
        ${pic ? `<div class="wld-art" style="background-image:url('${esc(islandSrc())}')"></div><canvas class="wld-fx" aria-hidden="true"></canvas>` : islandSvg(locked)}
        ${hitSvg(byZone, locked)}
        ${parts.map(p => p.under).join('')}
        ${parts.map(p => p.over).join('')}
      </div>
    </div>
    <div class="wld-hint dim">Tap a zone for its habitats, a creature for its card. Drag to look around; pinch, scroll or +/− to zoom.</div>`;
  for (const im of stage.querySelectorAll('.wld-trainer img')) im.addEventListener('error', () => {
    const b = document.createElement('b'); b.className = 'wld-tbadge'; b.textContent = ZONE_INFO[im.closest('.wld-trainer').dataset.trainer].icon; im.replaceWith(b);
  }, { once: true });
  for (const im of stage.querySelectorAll('.wld-keeper img')) im.addEventListener('error', () => im.closest('.wld-keeper').remove(), { once: true });
  for (const el of stage.querySelectorAll('.wld-mon')) {
    const c = S.creatures[el.dataset.cid];
    if (c) mountArt(el.querySelector('.art'), c, { thumb: true });
  }
  if (pic) islandPictureReady();
  builtSig = signature();
  if (pic) { if (fx) fx.fxMount(stage); else worldFx(); } // the ambient animation
  applyCam();
}

/** Act on a tap (or Enter / Space) on `t`: a creature opens its window, a building or zone opens the zone panel. */
function activate(t) {
  if (!t || !t.closest) return false;
  const trn = t.closest('.wld-trainer');
  if (trn) { trainerOpener(trn.dataset.trainer); return true; }
  const kpr = t.closest('.wld-keeper');
  if (kpr) { setCurrentZone(kpr.dataset.keeper); cb.onZone(kpr.dataset.keeper, kpr.dataset.hid); return true; }
  const mon = t.closest('.wld-mon');
  if (mon && S.creatures[mon.dataset.cid]) { cb.onCreature(S.creatures[mon.dataset.cid]); return true; }
  const bld = t.closest('.wld-bld');
  if (bld) { setCurrentZone(bld.dataset.zone); cb.onZone(bld.dataset.zone, bld.dataset.hid); return true; }
  // On the painted island a zone's label is a tap target too (creatures can cover a small zone's ground).
  const zone = t.closest('.wld-zone') || (pictureOn() && t.closest('.wld-label'));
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
  else fx?.fxWake();
  return stage;
}

/** Scroll so the open zone's panel is in view (the tap that "opens" a zone). */
export function showZonePanel(panel) {
  panel?.scrollIntoView({ block: 'start', behavior: reducedMotion() ? 'auto' : 'smooth' });
}
