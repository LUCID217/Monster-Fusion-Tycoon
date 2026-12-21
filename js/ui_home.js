// Painted home stages. Habitat and visual preferences live on this device.
// Only the economy reads actual residents. The World map is still the management view.
import { CONFIG, ELEMENTS } from './config.js';
import { S, creaturesInHabitat } from './state.js';
import { mountArt, esc, fmt, COIN, openModal, closeModal } from './ui.js';
import { chestsTotal, habitatPerSec, perMin } from './economy.js';
import { creatureHiSrc } from './art.js';
import { displayName } from './creature.js';
import { storeGet, storeSet } from './save.js';
import { zoneOfBiome, menagerieView, worldOn } from './ui_world.js';
import { dense } from './etsao.js';

const H = () => CONFIG.ui.home;
const reducedMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/** The habitat home screen is switched on (CONFIG.ui.home.enabled) with the World map it opens (CONFIG.ui.world). */
export function homeOn() { return H().enabled === true && worldOn(); }
export function homeShown() { return homeOn() && menagerieView() === 'home' && S.habitatOrder.length > 0; }

let openHid = storeGet('mft_ui_habitat');
export function homeHabitatId() {
  if (!openHid || !S.habitatOrder.includes(openHid)) openHid = S.habitatOrder[0] || null;
  return openHid;
}
export function setHomeHabitat(hid) {
  if (S.habitatOrder.includes(hid)) {
    openHid = hid;
    storeSet('mft_ui_habitat', hid);
  }
}


const scenes = { meadow: 'Meadow', ember: 'Ember', stone: 'Stone', frost: 'Frost', tide: 'Tide', grove: 'Grove' };
const prefs = new Map();
function view(hid) {
  if (!prefs.has(hid)) {
    let v;
    try { v = JSON.parse(storeGet('mft_ui_view_' + hid)); } catch { /* damaged preference */ }
    prefs.set(hid, {
      zone: Object.keys(scenes).includes(v?.zone) ? v.zone : zoneOfBiome(S.habitats[hid].biome),
      ids: Array.isArray(v?.ids) ? [...new Set(v.ids.filter(id => typeof id === 'string'))].slice(0, H().maxCreatures) : [],
    });
  }
  return prefs.get(hid);
}
function applyView(hid, changes) {
  if (changes.ids) changes = { ...changes, ids: changes.ids.filter(id => S.creatures[id]?.habitatId === hid) };
  const v = Object.assign(view(hid), changes);
  storeSet('mft_ui_view_' + hid, JSON.stringify(v));
  closeModal();
  sig = '';
  cb.onChange?.();
}
// A habitat's favourites are only ever its own residents (Eugene 21 Dec: "the monsters displayed on the home screen
// aren't locked for their zones"). One that moved out, was sold or was fused away drops out of the set for good.
function featured(hid) {
  const v = view(hid);
  const keep = v.ids.filter(id => Object.prototype.hasOwnProperty.call(S.creatures, id) && S.creatures[id].habitatId === hid);
  if (keep.length !== v.ids.length) { v.ids = keep; storeSet('mft_ui_view_' + hid, JSON.stringify(v)); }
  return keep;
}
function zones(hid) {
  const m = openModal(`<h2>Island zones</h2>
    <p>Choose the scenery for ${esc(S.habitats[hid].name)}. Your income and habitats stay the same.</p>
    <div class="tw-grid">${Object.entries(scenes).map(([id, label]) =>
      `<button data-scene="${id}" aria-pressed="${id === view(hid).zone}"><span class="tw-scene" data-zone="${id}"></span>${label}</button>`).join('')}</div>
    ${S.habitatOrder.length > 1 ? `<h3>Switch habitat</h3><div class="tw-grid">${S.habitatOrder.map(id =>
      `<button data-home="${esc(id)}" aria-pressed="${id === hid}">${esc(S.habitats[id].name)}</button>`).join('')}</div>` : ''}
    <button class="tw-close">Close</button>`);
  m.querySelector('.tw-close').onclick = closeModal;
  for (const b of m.querySelectorAll('[data-scene]')) b.onclick = () => applyView(hid, { zone: b.dataset.scene });
  for (const b of m.querySelectorAll('[data-home]')) b.onclick = () => {
    setHomeHabitat(b.dataset.home); closeModal(); cb.onChange?.();
  };
}
function display(hid) {
  const ids = featured(hid), roster = creaturesInHabitat(hid), max = H().maxCreatures;
  const m = openModal(`<h2>Display monsters</h2>
    <p>Pick up to ${max} of ${esc(S.habitats[hid].name)}'s residents to show here, in display order.</p>
    <div class="tw-grid tw-picks">${roster.map(c => `<button data-pick="${esc(c.id)}"><span class="art"></span>${esc(displayName(c))}<small>Lv ${c.level} · ${esc(c.rarity)}</small></button>`).join('') || 'No monsters live here yet. Move one in from the World map.'}</div>
    <div class="tw-actions"><button class="tw-close">Cancel</button><button id="hm-auto">Auto</button><button id="hm-apply" class="primary"></button></div>`);
  const items = [...m.querySelectorAll('[data-pick]')], apply = m.querySelector('#hm-apply');
  function refresh() {
    apply.textContent = ids.length ? `Show ${ids.length} / ${max}` : 'Use residents';
    items.forEach(b => {
      const pos = ids.indexOf(b.dataset.pick);
      b.setAttribute('aria-pressed', String(pos >= 0));
      b.dataset.rank = pos < 0 ? '' : String(pos + 1);
      b.disabled = pos < 0 && ids.length >= max;
    });
  }
  items.forEach((b, i) => {
    mountArt(b.querySelector('.art'), roster[i], { thumb: true });
    b.onclick = () => {
      const pos = ids.indexOf(b.dataset.pick);
      if (pos < 0) ids.push(b.dataset.pick); else ids.splice(pos, 1);
      refresh();
    };
  });
  refresh();
  m.querySelector('.tw-close').onclick = closeModal;
  m.querySelector('#hm-auto').onclick = () => { ids.length = 0; refresh(); };
  apply.onclick = () => applyView(hid, { ids });
}

// Split large groups across two rows, leaving the horizon visible above them.
function standSpots(n, zone) {
  const feet = zone === 'meadow' ? .59 : .535;
  const back = n > 2 ? Math.floor(n / 2) : 0;
  return Array.from({ length: n }, (_, i) => {
    const far = i < back, count = far ? back : n - back;
    const j = far ? i : i - back;
    return [.5 + (j - (count - 1) / 2) * (count === 3 ? .29 : .42), feet + (far ? -.105 : back ? .045 : 0), far ? .86 : 1];
  });
}

// --- Stage ---------------------------------------------------------------------------------------------------------

let host = null, cb = {}, sig = '', io = null;

function residentsOf(hid) {
  const ids = featured(hid);
  if (ids.length) return ids.map(id => S.creatures[id]);
  const R = CONFIG.rarity.order;
  return creaturesInHabitat(hid).slice().sort((a, b) => R.indexOf(b.rarity) - R.indexOf(a.rarity)).slice(0, H().maxCreatures);
}

function signature(hid, w, h) {
  return [hid, view(hid).zone, w, h, S.habitatOrder.join(','), S.habitats[hid]?.biome, residentsOf(hid).map(c => `${c.id}:${c.rarity}:${c.level}:${c.type}`).join(',')].join('|');
}

function seeded(seed) { let x = (seed * 2654435761) >>> 0 || 1; return () => { x ^= x << 13; x ^= x >>> 17; x ^= x << 5; return ((x >>> 0) % 10000) / 10000; }; }

function build(hid) {
  const h = S.habitats[hid];
  const W = host.clientWidth, Hh = host.clientHeight;
  const zone = view(hid).zone;
  host.dataset.zone = zone;
  const mons = residentsOf(hid);
  const size = Math.round(Math.min(Hh * (mons.length > 2 ? .28 : .39), W * (H().creatureWidth[mons.length] || H().creatureWidth[1])));
  const spots = standSpots(mons.length, zone);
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
    <div class="hm-sky" aria-hidden="true">${sparks}</div>
    <button class="hm-ground" id="hm-ground" aria-label="Manage ${esc(h.name)}"></button>
    ${mons.map((c, i) => {
      const [fx, fy, sc] = spots[i];
      const s = Math.round(size * sc);
      const left = Math.round(W * fx - s / 2), top = Math.round(fy * Hh - s * 0.9);
      const roam = Math.round(W * H().wander * (0.6 + rnd() * 0.4)) * (i % 2 ? -1 : 1);
      return `<button class="hm-mon" data-id="${esc(c.id)}" aria-label="${esc(displayName(c))}" style="left:${left}px;top:${top}px;width:${s}px;height:${s}px;z-index:${Math.round(fy * 100)};--roam:${roam}px;--wd:${(H().wanderSec[0] + rnd() * (H().wanderSec[1] - H().wanderSec[0])).toFixed(1)}s;--wdelay:-${(rnd() * 8).toFixed(1)}s">
        <span class="hm-mon-in"><span class="hm-shadow"></span><span class="art hm-art"></span><span class="hm-hi-box"></span></span></button>`;
    }).join('')}
    ${mons.length ? '' : `<div class="hm-empty">No monsters here yet</div>`}
    <div class="hm-top">
      <button id="hm-world" class="hm-chip" aria-label="World map">World</button>
      <div class="hm-name"><b>${esc(h.name)}</b><span class="hm-rate num" id="hm-rate"></span></div>
      <button class="hm-chip" id="hm-display">Display</button>
    </div>
    <button class="hm-chip" id="hm-zones">Zones · ${scenes[zone]} ▾</button>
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
  const label = `Collect ${COIN} ${fmt(inChests)}`;
  if (btn && btn.dataset.label !== label) { btn.dataset.label = label; btn.innerHTML = label; }
  if (btn) btn.disabled = inChests < 1;
  const { net } = habitatPerSec(S.habitats[hid]);
  const rate = host.querySelector('#hm-rate');
  const r = `${net >= 0 ? '+' : '−'}${Math.abs(perMin(net))} ${COIN}/min`;
  if (rate && rate.dataset.r !== r) { rate.dataset.r = r; rate.innerHTML = r; rate.classList.toggle('bad', net < 0); }
}

function step(d) {
  const order = S.habitatOrder, i = order.indexOf(homeHabitatId());
  setHomeHabitat(order[(i + d + order.length) % order.length]);
  sig = '';
  cb.onChange?.();
}

function wire() {
  host.querySelector('#hm-zones').onclick = () => zones(homeHabitatId());
  host.querySelector('#hm-display').onclick = () => display(homeHabitatId());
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
