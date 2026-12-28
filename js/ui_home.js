// Painted home stages. Habitat and visual preferences live on this device.
// Only the economy reads actual residents. The World map is still the management view.
import { CONFIG, ELEMENTS } from './config.js';
import { S, creaturesInHabitat } from './state.js';
import { mountArt, esc, fmt, COIN, REL, openModal, closeModal, toast, renderResources } from './ui.js';
import { chestsTotal, habitatPerSec, perMin, chestCap, keeperNextCost, keeperUnlocked, buyKeeper } from './economy.js';
import { trainerPresent } from './trainers.js';
import { KEEPER_ART, TRAINER_ART, islandSrc, ISLAND_FX } from './world_art.js';
import { onModeChange } from './mode.js';
import { creatureHiSrc, creatureHiUrl } from './art.js';
import { displayName } from './creature.js';
import { storeGet, storeSet, saveGame } from './save.js';
import { zoneOfBiome, menagerieView, worldOn } from './ui_world.js';
import { dense } from './etsao.js';
import { tapShield } from './ui_burst.js';
import { currentGoal, goalName } from './goal.js';
import { openGoal } from './ui_goal.js';
import { liveHtml, coverBox } from './live_scene.js';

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
/** The scenery is always the habitat's own element (Eugene 22 Dec 2026); an older stored scenery choice is ignored. */
const sceneOf = hid => zoneOfBiome(S.habitats[hid].biome);
/** Who may stand on this habitat's island: its own residents of its own element (Eugene 22 Dec). A Meadow takes any. */
function islandResidents(hid) {
  const biome = S.habitats[hid].biome;
  return creaturesInHabitat(hid).filter(c => zoneOfBiome(biome) === 'meadow' || c.element === biome);
}
const prefs = new Map();
function view(hid) {
  if (!prefs.has(hid)) {
    let v;
    try { v = JSON.parse(storeGet('mft_ui_view_' + hid)); } catch { /* damaged preference */ }
    prefs.set(hid, {
      ids: Array.isArray(v?.ids) ? [...new Set(v.ids.filter(id => typeof id === 'string'))].slice(0, H().maxCreatures) : [],
    });
  }
  return prefs.get(hid);
}
const fits = (id, hid) => Object.prototype.hasOwnProperty.call(S.creatures, id) && islandResidents(hid).includes(S.creatures[id]);
function applyView(hid, changes) {
  if (changes.ids) changes = { ...changes, ids: changes.ids.filter(id => fits(id, hid)) };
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
  const keep = v.ids.filter(id => fits(id, hid));
  if (keep.length !== v.ids.length) { v.ids = keep; storeSet('mft_ui_view_' + hid, JSON.stringify(v)); }
  return keep;
}
/** Zones: go to your habitat of an element (22 Dec 2026; it used to repaint the scenery, which put monsters on islands
 *  of the wrong element). An element with no habitat yet leads to Build. */
function livingNote(id) {
  const all = creaturesInHabitat(id).length, here = islandResidents(id).length;
  return here === all ? `${all} living here` : `${all} living here, ${here} on show`;
}
function zones(hid) {
  const by = Object.fromEntries(Object.keys(scenes).map(z => [z, S.habitatOrder.filter(id => sceneOf(id) === z)]));
  const tile = (z, id, name, note) => `<button ${id ? `data-home="${esc(id)}" aria-pressed="${id === hid}"` : `data-build="${z}"`}>
      <span class="tw-scene" data-zone="${z}"></span>${esc(name)}<small>${note}</small></button>`;
  const m = openModal(`<h2>Go to an island</h2>
    <div class="tw-grid">${Object.entries(scenes).map(([z, label]) => by[z].length
      ? by[z].map(id => tile(z, id, S.habitats[id].name, livingNote(id))).join('')
      : tile(z, null, label, 'Not built yet')).join('')}</div>
    <button class="tw-close">Close</button>`);
  m.querySelector('.tw-close').onclick = closeModal;
  for (const b of m.querySelectorAll('[data-home]')) b.onclick = () => {
    setHomeHabitat(b.dataset.home); closeModal(); cb.onChange?.();
  };
  for (const b of m.querySelectorAll('[data-build]')) b.onclick = () => { closeModal(); cb.onBuild?.(); };
}

// --- Keeper and trainer on the home screen (Eugene 22 Dec: they could not be hired or seen from here) ----------------
const costText = c => [c.coins ? `${fmt(c.coins)} ${COIN}` : '', c.relics ? `${c.relics} ${REL}` : ''].filter(Boolean).join(' + ');
const canPay = c => (!c.coins || S.resources.coins >= c.coins) && (!c.relics || S.resources.relics >= c.relics);
const collectsLeft = () => { const U = CONFIG.economy.keeperUnlock; return Math.max(0, U.at - (S.counters[U.counter] || 0)); };

function staffHtml(hid) {
  const h = S.habitats[hid], T = CONFIG.trainers, lv = h.keeper | 0;
  const face = (art, icon) => art ? `<img src="${art.lg}" alt="" decoding="async">` : `<b>${icon}</b>`;
  const next = keeperNextCost(h);
  const note = lv ? `Lv ${lv}` : keeperUnlocked() ? `Hire · ${costText(next)}` : `${collectsLeft()} collects to go`;
  const tr = TRAINER_ART[h.biome], here = tr && trainerPresent(h.biome);
  return `<button class="hm-staff keeper${lv ? '' : ' away'}" id="hm-keeper" aria-label="Keeper: ${lv ? 'level ' + lv : 'not hired'}">
      <span class="hm-face">${face(KEEPER_ART[h.biome], '🧑‍🌾')}</span><span class="hm-tag">Keeper<small>${note}</small></span></button>
    ${tr ? `<button class="hm-staff trainer${here ? '' : ' away'}" id="hm-trainer" aria-label="Trainer ${esc(T.names[h.biome])}: ${here ? 'open lessons' : 'arrives with the Keeper'}">
      <span class="hm-face">${face(tr, '📜')}</span><span class="hm-tag">Trainer<small>${esc(T.names[h.biome])} · ${here ? 'lessons' : 'locked'}</small></span></button>` : ''}`;
}

/** A trainer who has not arrived yet: who they are, what they teach, how to bring them (they are not the Keeper). */
function trainerWindow(hid) {
  const h = S.habitats[hid], T = CONFIG.trainers, el = h.biome, L = T.lessons.map(l => l.level);
  const m = openModal(`<h2>${esc(T.names[el])}, the ${esc(T.titles[el])}</h2>
    <div class="hm-kwin"><img src="${TRAINER_ART[el].lg}" alt=""><div>
      <p>Teaches your ${esc(scenes[el])} monsters a stronger special move at levels ${L.slice(0, -1).join(', ')} and ${L[L.length - 1]}.</p>
      <p><b>Arrives when you hire this island's Keeper.</b></p></div></div>
    <div class="tw-actions"><button class="tw-close">Close</button><button id="hm-to-keeper" class="primary">See the Keeper</button></div>`);
  m.querySelector('.tw-close').onclick = closeModal;
  m.querySelector('#hm-to-keeper').onclick = e => { tapShield(e); keeperWindow(hid); };
}

function keeperWindow(hid) {
  const h = S.habitats[hid], lv = h.keeper | 0, next = keeperNextCost(h), art = KEEPER_ART[h.biome], open = keeperUnlocked();
  const E = CONFIG.economy, T = CONFIG.trainers, tr = TRAINER_ART[h.biome];
  const m = openModal(`<h2>${esc(h.name)}'s Keeper</h2>
    <div class="hm-kwin">${art ? `<img src="${art.lg}" alt="">` : ''}<div>
      <p>${lv ? `Level ${lv}. Banks every coin while you play. While you are away the chest holds ${fmt(chestCap(h))} ${COIN}.` : 'Banks every coin this island earns while you play, and gives it a bigger chest for when you are away.'}</p>
      ${next ? `<p>${lv ? `Level ${lv + 1}` : 'Hired'}: the chest holds <b>${fmt(E.chestByKeeper[lv + 1])}</b> ${COIN}.</p>` : '<p>Top level.</p>'}
      ${tr && !lv ? `<p>${esc(T.names[h.biome])}, the ${esc(T.titles[h.biome])}, arrives with the first Keeper.</p>` : ''}
      ${open ? '' : `<p><b>${collectsLeft()} more collects</b> to unlock Keepers.</p>`}</div></div>
    <div class="tw-actions"><button class="tw-close">Close</button>
      ${next ? `<button id="hm-hire" class="primary" ${open && canPay(next) ? '' : 'disabled'}>${lv ? 'Level up' : 'Hire'} · ${costText(next)}</button>` : ''}</div>`);
  m.querySelector('.tw-close').onclick = closeModal;
  const hire = m.querySelector('#hm-hire');
  if (hire) hire.onclick = e => {
    if (hire.disabled) return;
    hire.disabled = true; tapShield(e); // a quick second tap lands nowhere once the window has closed
    const had = trainerPresent(h.biome), res = buyKeeper(h);
    if (!res.ok) { hire.disabled = false; return toast(res.why, 'bad'); }
    toast(`🧑‍🌾 ${esc(h.name)}'s Keeper is now level ${res.level}: chest holds ${fmt(chestCap(h))}.`, 'gold');
    if (!had && trainerPresent(h.biome) && S.trainers?.hinted) toast(`📜 ${esc(T.names[h.biome])}, the ${esc(T.titles[h.biome])}, has arrived on your island!`, 'gold', { low: true, still: () => true });
    saveGame(); renderResources(); closeModal(); sig = ''; cb.onChange?.();
  };
}
function display(hid) {
  const ids = featured(hid), roster = islandResidents(hid), max = H().maxCreatures;
  const m = openModal(`<h2>Display monsters</h2>
    <p>Pick up to ${max} of ${esc(S.habitats[hid].name)}'s residents to show here, in display order.</p>
    <div class="tw-grid tw-picks">${roster.map(c => `<button data-pick="${esc(c.id)}"><span class="art"></span>${esc(displayName(c))}<small>Lv ${c.level} · ${esc(c.rarity)}</small></button>`).join('') || (creaturesInHabitat(hid).length ? `Only ${esc(scenes[sceneOf(hid)])} monsters show on this island. The others living here still earn coins.` : 'No monsters live here yet. Move one in from the World map.')}</div>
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
  return islandResidents(hid).slice().sort((a, b) => R.indexOf(b.rarity) - R.indexOf(a.rarity)).slice(0, H().maxCreatures);
}

// --- Scenery and big pictures, ready before they are needed (Eugene 22 Dec: "0.5-1.5 sec load time between changes") ---
// This habitat's scene and its neighbours' are kept as decoded <img> layers, and the neighbours' residents' big pictures
// are decoded too, so an arrow, swipe or Zones tap only fades. A scene not here yet shows its 300 px copy at once.
const SCENE_RETRY_MS = 5000; // a scene that failed is asked for again after this long
let retryAt = 0;             // 0 = nothing to ask for again
const SCENES_KEPT = 4, HI_KEPT = 16; // full scenes are ~9 MB each decoded, big creature pictures ~4 MB
let scenesEl = null, bodyEl = null, wantZone = '';
const layers = new Map(), smalls = new Map(), hiPics = new Map();

function sceneUrl(zone, small) {
  const v = getComputedStyle(document.documentElement).getPropertyValue(`--zone-${zone}${small ? '-sm' : ''}`).trim();
  return v.replace(/^url\(\s*["']?|["']?\s*\)$/g, '');
}
function picture(src) {
  const img = new Image();
  img.decoding = 'async'; img.alt = ''; img.src = src;
  const p = { img, ready: false };
  p.done = img.decode().then(() => { p.ready = true; return true; }, () => false);
  return p;
}
function layer(zone) {
  let l = layers.get(zone);
  if (l) { layers.delete(zone); layers.set(zone, l); return l; } // most recently used last
  l = picture(sceneUrl(zone, false));
  layers.set(zone, l);
  l.img.setAttribute('aria-hidden', 'true');
  scenesEl.appendChild(l.img);
  l.done.then(ok => {
    if (ok) { if (wantZone === zone) lightUp(zone); } else { layers.delete(zone); l.img.remove(); sceneFailed(zone); }
  });
  return l;
}
function small(zone) {
  if (!smalls.has(zone)) {
    const p = picture(sceneUrl(zone, true));
    smalls.set(zone, p);
    p.done.then(ok => { if (!ok) { smalls.delete(zone); sceneFailed(zone); } else if (wantZone === zone && !layers.get(zone)?.ready) soften(zone); });
  }
  return smalls.get(zone);
}
function soften(zone) {
  scenesEl.style.backgroundImage = `url("${sceneUrl(zone, true)}")`;
  for (const l of layers.values()) l.img.classList.remove('on');
}
/** Golden Dusk and Night have paintings of their own: let go of the old set and ask for the new one. */
onModeChange(() => {
  for (const l of layers.values()) l.img.remove();
  layers.clear(); smalls.clear(); backdrops = null; warmed = ''; retryAt = 0;
  if (!scenesEl) return;
  scenesEl.style.backgroundImage = '';
  const zone = wantZone; wantZone = '';
  if (zone) showScene(zone);
  sig = ''; if (host?.isConnected) cb.onChange?.();
});
function lightUp(zone) { for (const [z, l] of layers) l.img.classList.toggle('on', z === zone); }
/** The moving bits over this island's painting, behind the creatures. */
function showLive(zone, W, Hh) {
  let box = scenesEl.querySelector('.live');
  if (!box) { box = document.createElement('div'); box.className = 'live'; scenesEl.appendChild(box); }
  if (box.dataset.zone !== zone) { box.dataset.zone = zone; box.innerHTML = liveHtml(zone); }
  coverBox(box, zone, W, Hh);
}
/** A picture of `zone` failed. With neither one here, the plain backdrop shows, never the previous island; both are
 *  asked for again on a tick (retryScene) or as soon as the phone is back online. */
function sceneFailed(zone) {
  if (zone !== wantZone) return;
  retryAt = Date.now() + SCENE_RETRY_MS;
  if (layers.has(zone) || smalls.has(zone)) return; // the other one is here or still coming
  scenesEl.style.backgroundImage = '';
  for (const l of layers.values()) l.img.classList.remove('on');
}
function retryScene() {
  if (!retryAt || Date.now() < retryAt || navigator.onLine === false || !host?.isConnected) return;
  retryAt = 0;
  showScene(wantZone);
}
window.addEventListener('online', () => { if (retryAt) { retryAt = 1; retryScene(); } });
function showScene(zone) {
  if (zone === wantZone && layers.get(zone)?.ready) return;
  if (zone !== wantZone) retryAt = 0;
  wantZone = zone;
  if (layer(zone).ready) lightUp(zone);
  else if (small(zone).ready) soften(zone); // otherwise the last island stays until either picture is here
}
/** A creature's big picture, decoded and kept for the next visit; null if it has none. Kept by the picture's own
 *  address: a portal copy reads it out of a pack, which gives a new blob: address every time it is asked. */
function hiPicture(c) {
  const key = creatureHiUrl(c);
  if (!key) return null;
  let p = hiPics.get(key);
  if (p) hiPics.delete(key);
  else {
    const fresh = p = { img: null, ready: false, src: '' };
    p.done = creatureHiSrc(c).then(src => {
      if (!src) return false;
      const q = picture(src);
      fresh.src = src; fresh.img = q.img;
      return q.done;
    }).catch(() => false).then(ok => {
      fresh.ready = ok;
      if (!ok) { if (hiPics.get(key) === fresh) hiPics.delete(key); letGo(fresh); }
      return ok;
    });
  }
  hiPics.set(key, p);
  while (hiPics.size > HI_KEPT) { const [k, old] = hiPics.entries().next().value; hiPics.delete(k); old.done.then(() => letGo(old)); }
  return p;
}
function letGo(p) { if (p.src.startsWith('blob:')) URL.revokeObjectURL(p.src); }
/** The next idle moment, or after CONFIG.artDelivery.warmIdleMs at the latest (Safari has no idle callback). */
function idle() {
  const ms = CONFIG.artDelivery.warmIdleMs;
  return new Promise(go => { if (typeof requestIdleCallback === 'function') requestIdleCallback(() => go(), { timeout: ms }); else setTimeout(go, ms); });
}
const bigPictures = hid => Promise.all(residentsOf(hid).map(c => hiPicture(c)?.done));
let warmed = '', backdrops = null;
/** Once this island is up: its neighbours, then every small copy, then the Fusion and Ring backdrops. */
async function warmAround(hid) {
  const order = S.habitatOrder, i = order.indexOf(hid), n = order.length;
  const near = n > 1 ? [...new Set([order[(i + 1) % n], order[(i - 1 + n) % n]])] : [];
  const key = [hid, ...near.map(id => id + residentsOf(id).map(c => c.id + c.level))].join();
  if (key === warmed) return;
  warmed = key;
  await Promise.all([layers.get(wantZone)?.done, bigPictures(hid)]); // what the player is looking at comes first
  await idle();
  if (warmed !== key) return;
  await Promise.all(Object.keys(scenes).map(z => small(z).done));
  for (const id of near) {
    if (warmed !== key) return; // the player has moved on
    layer(sceneOf(id));
    await bigPictures(id);
  }
  if (warmed !== key) return;
  if (!backdrops) { // the Fusion and Ring backdrops and the World map
    backdrops = ['fusion', 'stone'].map(z => picture(getComputedStyle(document.documentElement).getPropertyValue(`--tw-zone-${z}`).trim().replace(/^url\(\s*["']?|["']?\s*\)$/g, '')));
    for (const src of [islandSrc(), ISLAND_FX.src]) backdrops.push(picture(src));
  }
  layer(sceneOf(hid));
  for (const [z, l] of layers) { if (layers.size <= SCENES_KEPT) break; if (z !== wantZone) { layers.delete(z); l.img.remove(); } }
}

function signature(hid, w, h) {
  return [hid, w, h, S.habitatOrder.join(','), S.habitats[hid]?.biome, S.habitats[hid]?.keeper | 0, trainerPresent(S.habitats[hid]?.biome), currentGoal(), residentsOf(hid).map(c => `${c.id}:${c.rarity}:${c.level}:${c.type}`).join(',')].join('|');
}

function seeded(seed) { let x = (seed * 2654435761) >>> 0 || 1; return () => { x ^= x << 13; x ^= x >>> 17; x ^= x << 5; return ((x >>> 0) % 10000) / 10000; }; }

function build(hid) {
  const h = S.habitats[hid];
  const W = host.clientWidth, Hh = host.clientHeight;
  const zone = sceneOf(hid);
  host.dataset.zone = zone;
  showScene(zone);
  showLive(zone, W, Hh);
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
  const goal = currentGoal();
  bodyEl.innerHTML = `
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
    ${mons.length ? '' : `<div class="hm-empty">${zone === 'meadow' ? 'No monsters here yet' : `No ${scenes[zone]} monsters here yet`}</div>`}
    <div class="hm-top">
      <button id="hm-world" class="hm-chip" aria-label="World map">World</button>
      <div class="hm-name"><b>${esc(h.name)}</b><span class="hm-rate num" id="hm-rate"></span></div>
      <button class="hm-chip" id="hm-display">Display</button>
    </div>
    <button class="hm-chip" id="hm-zones">Zones · ${scenes[zone]} ▾</button>
    ${goal ? `<button class="hm-chip" id="hm-goal" aria-label="Bestiary goal: ${esc(goalName(goal))}"><small>Goal</small> ${esc(goalName(goal))}</button>` : ''}
    <div class="hm-staffs" id="hm-staffs"></div>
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
  warmAround(hid);
}

// The stage's creatures are big: after the card picture, the full card's 1024 px picture takes over once decoded
// (in a box of its own beside the card picture's, which the art module may redraw at any time).
function upgradePicture(box, c) {
  const p = hiPicture(c);
  if (!p) return;
  const put = () => {
    if (!box.isConnected) return;
    box.replaceChildren(p.img.isConnected ? p.img.cloneNode() : p.img); // two of one species share a picture
    box.parentElement.classList.add('hi');
  };
  if (p.ready) put(); else p.done.then(ok => { if (ok) put(); });
}

/** The two numbers that change on a tick: the chest total on Collect and the habitat's rate. */
function patch(hid) {
  retryScene();
  const btn = host.querySelector('#btn-collect');
  const inChests = Math.floor(chestsTotal());
  const label = `${S.habitatOrder.length > 1 ? 'Collect all' : 'Collect'} ${COIN} ${fmt(inChests)}`;
  if (btn && btn.dataset.label !== label) { btn.dataset.label = label; btn.innerHTML = label; }
  if (btn) btn.disabled = inChests < 1;
  const staffs = host.querySelector('#hm-staffs'), sh = staffHtml(hid);
  if (staffs && staffs.dataset.k !== sh) { staffs.dataset.k = sh; staffs.innerHTML = sh; }
  const hire = document.getElementById('hm-hire'), up = hire && keeperNextCost(S.habitats[hid]); // an open Keeper window follows the purse
  if (up) hire.disabled = !(keeperUnlocked() && canPay(up));
  const { net } = habitatPerSec(S.habitats[hid]);
  const rate = host.querySelector('#hm-rate');
  const pool = Math.floor(S.habitats[hid].pool || 0), cap = chestCap(S.habitats[hid]);
  const r = `${net >= 0 ? '+' : '−'}${Math.abs(perMin(net))} ${COIN}/min<small class="${pool >= cap ? 'full' : ''}">Chest ${fmt(pool)} / ${fmt(cap)}${pool >= cap ? ' · full' : ''}</small>`;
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
  host.querySelector('#hm-staffs').onclick = e => {
    const hid = homeHabitatId(), el = S.habitats[hid].biome;
    if (e.target.closest('#hm-keeper')) keeperWindow(hid);
    else if (e.target.closest('#hm-trainer')) { if (trainerPresent(el)) cb.onTrainer?.(el); else trainerWindow(hid); }
  };
  const goal = host.querySelector('#hm-goal');
  if (goal) goal.onclick = () => openGoal(currentGoal());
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
    scenesEl = document.createElement('div'); scenesEl.className = 'hm-scenes'; scenesEl.setAttribute('aria-hidden', 'true');
    bodyEl = document.createElement('div'); bodyEl.className = 'hm-body';
    host.replaceChildren(scenesEl, bodyEl);
    for (const l of layers.values()) scenesEl.appendChild(l.img); // back from another view: still decoded
    wantZone = '';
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
