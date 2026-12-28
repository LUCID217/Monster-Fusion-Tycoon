// ============================================================================
// ui.js — UI core: tab registry, shared widgets (creature cards, modal,
// toasts, resource bar). Per-tab renderers live in ui_*.js files and register
// themselves via registerTab(), so tabs can ship incrementally.
// ============================================================================

import { setMusicScene, sfx } from './music.js';
import { CONFIG, ELEMENTS, CLASSES } from './config.js';
import { S } from './state.js';
import {
  generateCreatureArt, peekCreatureArt, isThumbUrl as isThumb, artKey, intendedArtKey, shownCode, stageOf,
} from './art.js';
import { rarityColor, displayName, freshName, bodyLabel, levelOf, xpToNext, grown, grownStats, growthMult } from './creature.js';
import { incomeBreakdown, happinessBreakdown, inSanctuary, isExotic, perMin, bandOf, BAND_LABEL } from './economy.js';
import { generationOf, lineageRecord } from './lineage.js';
import { isFavourite, setFavourite } from './favourite.js';
import { saveGame } from './save.js';
import { artLimit } from './warm.js';
import { iconize, stripEmoji, icon } from './ui_icons.js'; // launch fixes M3: a patched text gets its icons at once
const HAS_EMOJI = /\p{Extended_Pictographic}/u;

// ui_lineage.js registers its modal here on import (mirrors the tab
// registry pattern — keeps ui.js from importing a ui_* module).
let lineageOpener = null;
export function setLineageOpener(fn) { lineageOpener = fn; }
import { traitsOf, traitChips } from './traits.js';
import { movesOf, moveInfoFor, moveDesc, moveCostOf, maxHpOf, energyGainOf, critChanceOf, battlePassives } from './battle.js';

// --- Tab registry ------------------------------------------------------------

const tabRenderers = {}; // name -> render(panelEl)
let activeTab = 'menagerie';

/** The visible tab's name (the dev kit's bug note reads it). */
export function currentTab() { return activeTab; }

/** The creature whose detail view was opened last (the dev kit's bug note reads it). Not saved. */
export let lastShownCreature = null;

export function registerTab(name, renderFn) { tabRenderers[name] = renderFn; }

// Ship item 16a: each tab keeps its own scroll. Leaving a tab remembers where it was; coming back puts it there again
// (a first visit opens at the top); tapping the tab you are already on goes back to its top. Not saved.
const tabScroll = {};

const TAB_MUSIC = { den: 'fusion', ring: 'ring' }; // every other screen plays the theme (js/music.js)

export function switchTab(name) {
  if (name !== activeTab) { tabScroll[activeTab] = window.scrollY; clearLowToasts(); }
  activeTab = name;
  setMusicScene(TAB_MUSIC[name] || 'theme');
  document.querySelectorAll('#tabs .tab').forEach(b =>
    b.classList.toggle('active', b.dataset.tab === name));
  document.querySelectorAll('#main .panel').forEach(p =>
    p.classList.toggle('active', p.id === `tab-${name}`));
  const panel = document.getElementById(`tab-${name}`);
  renderActiveTab({ show: true });
  window.scrollTo(0, tabScroll[name] || 0); // no 'instant' behaviour: Chrome 89 refuses that value
  repaintShown(panel);
  panel?.dispatchEvent(new CustomEvent('tabshown')); // a screen restarts what stops while it is hidden
}


// Brief 072 (report 093 F1): a press that is still down when the tick rebuilds the tab used to land its release on a
// new button, so no click fired (13% of 100 ms presses were lost). While a pointer is down inside the visible panel
// the rebuild waits; it runs once the pointer is released, cancelled or leaves the window.
const pressesInPanel = new Set(); // pointerIds pressed inside the visible panel
let renderWaiting = false;        // a rebuild was skipped while a press was down

function releasePress(e) {
  if (e && e.pointerId !== undefined) pressesInPanel.delete(e.pointerId); else pressesInPanel.clear();
  if (pressesInPanel.size || !renderWaiting) return;
  renderWaiting = false;
  // After the click this release produces has been handled (a mouse click follows pointerup in the same task).
  setTimeout(renderActiveTab, 0);
}
document.addEventListener('pointerdown', e => {
  const panel = document.getElementById(`tab-${activeTab}`);
  if (panel && e.target instanceof Node && panel.contains(e.target)) pressesInPanel.add(e.pointerId);
}, true);
for (const type of ['pointerup', 'pointercancel']) window.addEventListener(type, releasePress, true);
document.documentElement.addEventListener('pointerleave', () => releasePress(null));
window.addEventListener('blur', () => releasePress(null));
document.addEventListener('visibilitychange', () => releasePress(null));

// --- Render on change (launch fixes M3, 20 Dec 2026) --------------------------------------------------------------
// The 1 s tick used to rebuild the whole visible tab (one long task about every 3 s at CPU x4 on the island). Now a
// renderer sets its markup through tabHTML(): on a tick, markup that is the same as what the element shows is left
// alone, and markup that differs only in text or attribute values (coins, timers, chest bars) is patched in place on
// the nodes the last full set made. Anything else (a tag added, removed or renamed) is a full rebuild, as before.
// Every patch first checks that the node still holds the old value, so a node the page changed since falls back to a
// full rebuild. Actions (renderActiveTab() without { tick: true }) always rebuild.
let ticking = false;
const tabShown = new WeakMap(); // element -> { html, tok, own, els } from its last full set
const VOID = /^<(area|base|br|col|embed|hr|img|input|link|meta|param|source|track|wbr)\b/i;
const split = html => html.split(/(<[^>]*>)/);
let decoder = null;
const decode = t => { if (!/&/.test(t)) return t; if (!decoder) decoder = document.createElement('textarea'); decoder.innerHTML = t; return decoder.value; };
const attrsOf = tag => { const m = /^<([^\s/>]+)([^]*?)\/?>$/.exec(tag); if (!m) return null;
  const out = new Map(); for (const a of m[2].matchAll(/([^\s="'/>]+)(?:="([^"]*)")?/g)) out.set(a[1], a[2] === undefined ? '' : decode(a[2])); return { name: m[1], attrs: out }; };

/** Map each tag token of `tok` to its element's index in document order (text tokens map to null). */
function ownersOf(tok) {
  const own = new Array(tok.length).fill(null); let n = 0;
  for (let i = 1; i < tok.length; i += 2) {
    const t = tok[i];
    if (t.startsWith('</') || t.startsWith('<!')) continue;
    own[i] = n++;
  }
  return { own, n };
}
const ATTR_ICON = new Set(['title', 'aria-label', 'placeholder', 'alt']); // ui_icons.js strips emoji from these
/** Swap the emoji of one text node for icons now (as the ui_icons observer would) and return the nodes it became. */
function iconGroup(t) {
  if (!HAS_EMOJI.test(t.data)) return [t];
  const p = t.parentNode, before = t.previousSibling, after = t.nextSibling;
  iconize(t);
  const out = [];
  for (let x = before ? before.nextSibling : p.firstChild; x && x !== after; x = x.nextSibling) out.push(x);
  return out;
}

/** Patch `el` from its last full set to `html` (text and attribute values only). True when `el` now shows `html`. */
function tryPatch(el, html, key = '') {
  const rec = tabShown.get(el);
  if (!rec || !el.isConnected || rec.key !== key) return false;
  // The element still holds the nodes of its last full set (nothing else set its markup since, e.g. the den's brewing screen).
  const kids = el.childNodes;
  if (kids.length !== rec.kids.length || rec.kids.some((k, i) => kids[i] !== k)) return false;
  if (rec.html === html) return true;
  if (!rec.els) return false;
  const tok = split(html);
  if (tok.length !== rec.tok.length) return false;
  const jobs = [];
  for (let i = 0; i < tok.length; i++) {
    const a = rec.tok[i], b = tok[i];
    if (a === b) continue;
    if (i % 2 === 0) { // text: the nodes this token became (icons included) are swapped for the new text's
      const g = rec.groups && rec.groups[i];
      if (!a || !b || !g || !g.length) return false;
      const p = g[0].parentNode;
      if (!p || g.some(x => x.parentNode !== p) || g.map(x => x.textContent).join('') !== rec.gtext[i]) return false;
      jobs.push(() => {
        const t = document.createTextNode(decode(b));
        p.insertBefore(t, g[0]);
        for (const x of g) x.remove();
        const ng = iconGroup(t);
        rec.groups[i] = ng; rec.gtext[i] = ng.map(x => x.textContent).join('');
      });
    } else { // a tag: same element and attribute names, new values
      const A = attrsOf(a), B = attrsOf(b), e = rec.els[rec.own[i]];
      if (!A || !B || A.name !== B.name || !e || !e.isConnected) return false;
      // `disabled` may come or go (a button affordable again); any other attribute added or dropped is a rebuild.
      const dA = A.attrs.has('disabled'), dB = B.attrs.has('disabled');
      if (dA !== dB) {
        if (e.hasAttribute('disabled') !== dA) return false;
        jobs.push(() => e.toggleAttribute('disabled', dB));
        A.attrs.delete('disabled'); B.attrs.delete('disabled');
      }
      if (A.attrs.size !== B.attrs.size) return false;
      for (const [k, v] of B.attrs) {
        if (!A.attrs.has(k)) return false;
        const old = A.attrs.get(k);
        if (old === v) continue;
        if (k === 'id') return false; // a new id is a different element: rebuild
        const cur = e.getAttribute(k);
        if (cur !== old && !(ATTR_ICON.has(k) && cur === stripEmoji(old))) return false;
        jobs.push(() => e.setAttribute(k, v));
      }
    }
  }
  for (const j of jobs) j();
  rec.html = html; rec.tok = tok; rec.kids = [...el.childNodes];
  return true;
}

/**
 * Set a tab element's markup. Returns true when, on a tick, the element already shows it (or was patched to it): the
 * caller then skips its wiring, because the nodes and their listeners are the ones from the last full set. Returns
 * false after a full set (the caller wires as usual). `mayPatch` false forces a full set. `key` names what the caller
 * adds after the markup (creature cards: cardsKey()); a different key is a full set.
 */
export function tabHTML(el, html, mayPatch = true, key = '') {
  if (ticking && mayPatch && tryPatch(el, html, key)) return true;
  el.innerHTML = html;
  const tok = split(html), { own, n } = ownersOf(tok);
  const els = [...el.querySelectorAll('*')];
  const rec = { html, key, tok, own, els: els.length === n ? els : null, groups: null, gtext: null }; // parser fix-up: never patched
  if (rec.els) {
    // The text nodes in order, one per non-empty text token (else no text is patched), with their icons swapped now.
    const texts = [], w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let x = w.nextNode(); x; x = w.nextNode()) texts.push(x);
    const idx = []; for (let i = 0; i < tok.length; i += 2) if (tok[i]) idx.push(i);
    if (texts.length === idx.length) {
      rec.groups = new Array(tok.length); rec.gtext = new Array(tok.length);
      idx.forEach((ti, j) => { const g = iconGroup(texts[j]); rec.groups[ti] = g; rec.gtext[ti] = g.map(x => x.textContent).join(''); });
    }
  }
  rec.kids = [...el.childNodes];
  tabShown.set(el, rec);
  return false;
}
/** What a list of creature cards shows, as a tabHTML() key: what a card draws (not values that drift every tick and no
 *  card shows, like happiness or XP inside a level). */
export function cardsKey(list) {
  return list.filter(Boolean).map(c => JSON.stringify([c.id, displayName(c), c.element, c.type, c.cls, c.rarity, c.tier,
    levelText(c), intendedArtKey(c), grownStats(c), c.traits, c.skills, isFavourite(c), perMin(incomeBreakdown(c).net)])).join('|');
}

/** True when, on a tick, every [el, html] pair already shows (or was patched to) its markup; nothing is set otherwise
 *  needed beyond the patches. Use before tabHTML() when one renderer fills several elements and wires them together. */
export function tabUnchanged(pairs) {
  if (!ticking) return false;
  for (const [el, html] of pairs) if (!el || !tryPatch(el, html)) return false;
  return true;
}

// Safety net: a picture box released while off screen that is back in view without its picture (the observer
// should have drawn it; the old every-second rebuild always healed it) makes this tick a full rebuild.
function releasedInView(panel) {
  for (const a of panel.querySelectorAll('.art[data-art-state="released"]')) {
    const r = a.getBoundingClientRect();
    if (r.width > 0 && r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth) return true;
  }
  return false;
}

/** Re-render only the visible tab. The 1 s tick passes { tick: true }: then unchanged markup is kept (see tabHTML). */
export function renderActiveTab(opts) {
  // `show`: the player came back to a screen. It is still built, so only what changed is patched, as on a tick (23 Dec 2026).
  const show = !!(opts && opts.show === true);
  let tick = show || !!(opts && opts.tick === true);
  const panel = document.getElementById(`tab-${activeTab}`);
  if (!panel) return;
  if (tick && !show && releasedInView(panel)) tick = false; // see releasedInView
  if (pressesInPanel.size) { renderWaiting = true; return; } // brief 072: never rebuild under a finger
  // Don't clobber a text field the player is typing in (import box, etc.) —
  // the periodic tick re-render would wipe their input mid-keystroke.
  const ae = document.activeElement;
  if (ae && panel.contains(ae) && ['INPUT', 'TEXTAREA', 'SELECT'].includes(ae.tagName)) return;
  const fn = tabRenderers[activeTab];
  // The 1s tick re-renders the tab; keep any <details> the player opened open.
  const openIdx = [...panel.querySelectorAll('details')].map((d, i) => d.open ? i : -1).filter(i => i >= 0);
  if (!fn) { panel.innerHTML = `<div class="section dim">🚧 Under construction.</div>`; return; }
  const imgs = new Map(); // src -> the <img> elements shown before this render (reused below)
  for (const img of panel.querySelectorAll('img[src]')) {
    const k = img.getAttribute('src');
    if (!imgs.has(k)) imgs.set(k, []);
    imgs.get(k).push(img);
  }
  ticking = tick;
  try { fn(panel); } finally { ticking = false; }
  document.getElementById("toasts")?.classList.toggle("above-collect", !!panel.querySelector("#home-host"));
  keepImages(panel, imgs);
  const after = panel.querySelectorAll('details');
  for (const i of openIdx) if (after[i]) after[i].open = true;
}

/** Brief 091: the faux 3D menus are CSS scoped to html.faux3d; CONFIG.ui.faux3d decides whether it is set. */
export function applyLook() {
  document.documentElement.classList.toggle('faux3d', CONFIG.ui.faux3d === true);
  // Look test (28 Dec 2026, branch look/bright-twilight): ?look=a or ?look=b tries a brighter palette (end of style.css). Without it nothing changes.
  const look = new URLSearchParams(location.search).get('look');
  if (look === 'a' || look === 'b') document.documentElement.dataset.look = look;
}

/** The tab bar: a tap on another tab switches to it (its scroll kept); a tap on the tab you are on scrolls it to its top. */
export function wireTabs() {
  document.querySelectorAll('#tabs .tab').forEach(btn =>
    btn.addEventListener('click', () => {
      if (btn.dataset.tab === activeTab) { tabScroll[activeTab] = 0; renderActiveTab(); window.scrollTo(0, 0); return; } // instant: a smooth scroll would fight a scroll that follows it
      switchTab(btn.dataset.tab);
    }));
}

// --- Formatting --------------------------------------------------------------

/** Compact number: 1234 -> 1.23k, 5,600,000 -> 5.6M. */
export function fmt(n) {
  const abs = Math.abs(n);
  if (abs >= 1e9) return (n / 1e9).toFixed(2) + 'B';
  if (abs >= 1e6) return (n / 1e6).toFixed(2) + 'M';
  if (abs >= 1e4) return (n / 1e3).toFixed(1) + 'k';
  if (abs >= 100) return Math.round(n).toString();
  return (Math.round(n * 10) / 10).toString();
}

export function fmtSigned(n) { return (n >= 0 ? '+' : '') + fmt(n); }

/** Compact species chips: element + class icon (with hover labels). */
export function elementIcons(c) {
  const e = ELEMENTS[c.element], k = CLASSES[c.cls];
  return `<span title="${e?.label || '?'}">${e?.icon || '❓'}</span><span title="${k ? `${k.label}: ${k.role}` : '?'}">${k?.icon || ''}</span>`;
}

/** One-line species identity: "🔥 Ember · 🐾 Beast · 🪓 Brute". */
export function speciesLine(c) {
  const e = ELEMENTS[c.element], k = CLASSES[c.cls];
  // Body from the same pair the art uses: a fused cross-body creature reads "🪶 Avian × 🐈 Pouncer" (brief 029).
  return [e && `${e.icon} ${e.label}`, bodyLabel(c), k && `${k.icon} ${k.label}`].filter(Boolean).join(' · ');
}

export function esc(s) {
  return String(s).replace(/[&<>"']/g, ch =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
}

// --- Resource bar ------------------------------------------------------------

/** The twilight look (UI direction C, 20 Dec 2026; was the journal look of 17 Dec). The baked star tiles and the
 * display font are separate files that load after the first paint, never in the first download: html.tex turns the
 * star layers on and html.ff swaps the display font in once it has arrived (until then a matching serif fallback shows,
 * so text is never invisible). Body text is the system sans, so it costs nothing. The one-file offline build has no
 * files beside it, so it keeps the painted sky gradient and the fallback font. Called once at boot. */
export function mountCurrencyIcons() {
  if (document.querySelector('meta[data-offline-file]')) return;
  const root = document.documentElement;
  const go = () => {
    root.classList.add('tex');
    const f = document.fonts;
    if (!f || !f.load) return;
    f.load('800 1em "MFT Display"').then(faces => { if (faces.length) root.classList.add('ff'); }, () => {});
  };
  requestAnimationFrame(() => setTimeout(go, 0));
}

/** A currency icon (coin, essence, relic) as inline HTML: one component for every place a currency is shown. The picture
 * is a CSS background (assets/ui/*-48/96.webp), so it is crisp at any device pixel ratio. Brief 053's PNG art retired. */
const CUR_TEXT = { coin: '🪙', essence: '💠', relic: '🏺' }; // kept as hidden text: copy, find-in-page and the tests read it
export function currencyIcon(key) {
  return `<i class="cic cic-${key}" aria-hidden="true">${CUR_TEXT[key] || ''}</i>`;
}
export const COIN = currencyIcon('coin'), ESS = currencyIcon('essence'), REL = currencyIcon('relic');

export function renderResources() {
  document.querySelector('#res-coins b').textContent = fmt(S.resources.coins);
  document.querySelector('#res-essence b').textContent = fmt(S.resources.essence);
  document.querySelector('#res-relics b').textContent = fmt(S.resources.relics);
}

// --- Async art mounting ------------------------------------------------------
// Cards show the loading shape at once (brief 039: a pale block, a CSS class on the box); art swaps in when
// the promise resolves. A picture that fails to load is never drawn or pooled: the box keeps the loading shape
// and asks again after CONFIG.artDelivery.retryMs, then at the last of those waits while it is on screen (brief 043),
// and at once when the phone comes back online or the tab is shown again (no-signal shape once the list is used up).

// Brief 028: art is drawn only once its box is near the screen, and released again when it scrolls far
// away, so a long list (Dex, Den, Menagerie) holds only the pictures in view. Boxes up to 128 device pixels
// wide get the 128px thumbnail, bigger ones the 512px image (CONFIG.artDelivery); thumbnail lists (the Dex) always 128px.
//
// Tabs rebuild their HTML on every income tick. So that a rebuild never redraws a picture (no new <image>,
// no new decode, no loading-shape frame), each drawn art node is kept in a small pool keyed by creature id +
// art key (which includes the picture and its size): a re-mount of the same creature with the same art
// moves the existing node into the new card at once. Pictures are decoded (img.decode()) before they are
// swapped in, and the decoded images are kept in a small cache by URL, so nothing shows a blank frame.
const pendingArt = new WeakMap(); // el -> { creature, thumb }, for boxes waiting to come into view
const watched = new Set(); // observed boxes, swept when they leave the page
let artObserver = null;
const artNodes = new Map(); // poolId -> { key: artKey(creature, size), size, node }; oldest first
const decodedImages = new Map(); // url -> Promise<HTMLImageElement> (.ready once decoded); oldest first
const lastSize = new Map(); // art identity -> the picture size last drawn for it (for cards built off-page); oldest first

const failedArt = new Map(); // brief 039: poolId -> { tries, next } for pictures that failed to load; oldest first
const retryBoxes = new Map(); // brief 039: el -> { creature, thumb }, boxes waiting to ask again for a failed picture
const arriving = new Map(); // brief 054: a download still coming (its arrival promise) -> Map(el -> job), the boxes waiting on it

const STILL_COMING = Symbol('still coming'); // decodeImage(): the decode timeout passed before the download ended

const lruTouch = (map, k, v, max) => { map.delete(k); map.set(k, v); while (map.size > max) map.delete(map.keys().next().value); };
// Decoded pictures: small ones (64 KB each) and big ones (1 MB) have a limit each, so the whole Book never pushes out a monster.
function touchDecoded(url, p) {
  decodedImages.delete(url); decodedImages.set(url, p);
  const small = isThumb(url), max = small ? artLimit('decodedThumbs') : artLimit('decodedCache');
  let n = 0; for (const u of decodedImages.keys()) if (isThumb(u) === small) n++;
  if (n > max) for (const u of decodedImages.keys()) if (isThumb(u) === small) { decodedImages.delete(u); break; }
}
// Creature id when it has one; Dex cells and lineage snapshots (no id) by their art identity instead.
const poolId = (creature, thumb) => `${creature.id ?? artKey(creature, 0)}|${thumb ? 1 : 0}`;

/** Resolve once the picture at url is loaded and decoded (cached by URL); never rejects. Resolves with the image,
 *  or null when the download failed (the cache entry is dropped, so the next ask starts a new download). Brief 043
 *  (report 059 F1): a download still going after CONFIG.artDelivery.decodeTimeoutMs resolves with { stillComing },
 *  a promise on that same download (the image once its bytes arrive, null if it fails), with `since` (when it started)
 *  and, once it has ended, `done`, `img` and `givenUp`, so a caller such as warming stops waiting while a card keeps waiting.
 *  The entry stays cached meanwhile: a re-mount joins the same download (one request), and is marked ready if it
 *  arrives. A timeout never stands in for success.
 *  Brief 054 (report 063 F1): a download with no end (no bytes, connection never closed) is given up after the last
 *  CONFIG.artDelivery.retryMs wait: cancelled (its src cleared, which frees the connection), dropped from the cache and
 *  resolved as failed, so its cards join the normal retry schedule. */
function decodeImage(url) {
  let p = decodedImages.get(url);
  if (!p) {
    const img = new Image(), since = Date.now();
    img.decoding = 'async';
    img.src = url;
    let giveUp = null;
    const coming = { stillComing: null, since, done: false, img: null, givenUp: false };
    const loaded = (typeof img.decode === 'function' ? img.decode() : new Promise((ok, no) => { img.onload = ok; img.onerror = no; }))
      .then(() => img, () => null);
    const hung = new Promise(ok => { giveUp = setTimeout(() => { coming.givenUp = true; img.removeAttribute('src'); ok(null); }, CONFIG.artDelivery.retryMs[CONFIG.artDelivery.retryMs.length - 1]); });
    const arrival = Promise.race([loaded, hung]).then(got => {
      clearTimeout(giveUp);
      coming.done = true; coming.img = got;
      if (got) { p.ready = true; return got; }
      if (decodedImages.get(url) === p) decodedImages.delete(url);
      return null;
    });
    coming.stillComing = arrival;
    const stalled = new Promise(ok => setTimeout(() => ok(STILL_COMING), CONFIG.artDelivery.decodeTimeoutMs));
    p = Promise.race([arrival, stalled]).then(how => how === STILL_COMING ? coming : how);
  }
  touchDecoded(url, p);
  return p;
}

/** The picture size a box needs (128 or 512), or null while the box has no width yet (built off-page). */
function boxSize(el, thumb) {
  if (thumb) return 128;
  const px = (el.clientWidth || 0) * (window.devicePixelRatio || 1);
  return px ? (px <= CONFIG.artDelivery.thumbMaxDevicePx ? 128 : 512) : null;
}
const artMarkup = result => result.kind === 'url' ? `<img src="${esc(result.url)}" alt="" style="width:100%;height:100%">` : result.svg;
const markupUrls = svg => [...svg.matchAll(/(?:href|src)="([^"]+)"/g)].map(m => m[1].replace(/&amp;/g, '&'));

/** Brief 039: the loading shape (a pale block in the card's colours with a soft shimmer, all CSS: no body shape,
 *  no "?"), or with noSignal the no-signal shape (the same block with a small no-signal mark). */
function showLoading(el, noSignal = false) {
  el.replaceChildren();
  el.classList.add('art-loading');
  el.classList.toggle('art-nosignal', noSignal);
}
const clearLoading = el => el.classList.remove('art-loading', 'art-nosignal');
// No signal: every listed retry used up, or the phone says it is offline.
const noSignal = f => !!f && (f.tries > CONFIG.artDelivery.retryMs.length || (typeof navigator !== 'undefined' && navigator.onLine === false));
/** Whether a box may ask for this art now: never failed, or its next retry is due. */
const mayPaint = (creature, thumb) => { const f = failedArt.get(poolId(creature, thumb)); return !f || f.next <= Date.now(); };

/** Brief 039 (report 053 F2): a picture failed to load. Nothing is drawn or pooled; the box keeps the loading
 *  shape and waits, and is asked again after the next CONFIG.artDelivery.retryMs wait. Brief 043 (report 059 F3):
 *  once the list is used up it keeps asking at the last wait (no-signal shape meanwhile), through the observer, so
 *  only a box on screen is asked for. A phone with bars but no data never says it went offline. */
function artFailed(el, creature, thumb, waited = 0) {
  const id = poolId(creature, thumb), f = failedArt.get(id) || { tries: 0, next: 0 };
  const waits = CONFIG.artDelivery.retryMs, wait = waits[Math.min(f.tries++, waits.length - 1)];
  // Brief 054: a download the page gave up after hanging has already waited; its wait counts from when it was asked
  // for, so it is asked again at once. One that failed by itself (the connection dropped) waits as usual.
  const left = Math.max(0, wait - waited);
  f.next = Date.now() + left;
  lruTouch(failedArt, id, f, CONFIG.artDelivery.nodePool);
  el.dataset.artState = 'waiting';
  showLoading(el, noSignal(f));
  waitToRetry(el, { creature, thumb });
  setTimeout(retryFailed, left + 20);
}

/** Put a box on the waiting list for a failed picture. Brief 043 (report 059 F4): boxes that have left the page are
 *  dropped here, so cards replaced by every re-render never pile up while pictures can't load. */
function waitToRetry(el, job) {
  for (const old of retryBoxes.keys()) if (!old.isConnected) retryBoxes.delete(old);
  retryBoxes.set(el, job);
}

/** Ask the observer about every box waiting on a failed picture: one near the screen whose retry is due is
 *  painted again (a box on a hidden screen or far away waits until it is in view). */
function retryFailed() {
  for (const [el, job] of retryBoxes) {
    if (!el.isConnected || el.dataset.artState !== 'waiting') { retryBoxes.delete(el); continue; }
    el.classList.toggle('art-nosignal', noSignal(failedArt.get(poolId(job.creature, job.thumb))));
    if (!artObserver) { if (mayPaint(job.creature, job.thumb)) { retryBoxes.delete(el); el.dataset.artState = 'shown'; paintArt(el, job.creature, job.thumb); } continue; }
    artObserver.unobserve(el); artObserver.observe(el); // the observer reports it again at once
  }
}

/** Brief 054 (report 063 F2): put a box on the waiting list of a download still coming, one list per download (not
 *  one waiting task per card, which kept every card a re-render replaced in memory while the download hung). Boxes
 *  that have left the page are dropped when one is added, as waitToRetry() does. When the download ends, the boxes
 *  still on the page are painted (it arrived) or join the retry schedule (it failed or was given up). */
function waitForArrival(coming, el, job) {
  const { stillComing: arrival, since } = coming;
  let boxes = arriving.get(arrival);
  if (!boxes) {
    arriving.set(arrival, boxes = new Map());
    arrival.then(img => {
      arriving.delete(arrival);
      for (const [box, j] of boxes) {
        if (!box.isConnected || box.dataset.artState !== 'shown') continue; // re-rendered, removed or released meanwhile
        if (img) paintArt(box, j.creature, j.thumb); else artFailed(box, j.creature, j.thumb, coming.givenUp ? Date.now() - since : 0);
      }
    });
  }
  for (const old of boxes.keys()) if (!old.isConnected) boxes.delete(old);
  boxes.set(el, job);
}

/** Every failed picture is due now, with a fresh set of retries. */
function retryAllNow() { for (const f of failedArt.values()) { f.tries = 0; f.next = 0; } retryFailed(); }

if (typeof window !== 'undefined') {
  window.addEventListener('online', retryAllNow); // back online
  window.addEventListener('offline', retryFailed); // shows the no-signal mark on boxes still waiting
  // Brief 043 (report 059 F3): the tab shown again counts like back online (a weak signal may never fire online).
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') retryAllNow(); });
}

/** A picture that came late eases in instead of popping. */
function fadeIn(el) { el.classList.add('art-late'); setTimeout(() => el.classList.remove('art-late'), 260); }

/** Put drawn art into its box and remember the node for reuse. */
function showArt(el, creature, thumb, size, svg) {
  clearLoading(el);
  el.innerHTML = svg;
  const node = el.firstElementChild;
  if (node) lruTouch(artNodes, poolId(creature, thumb), { key: artKey(creature, size), size, node }, CONFIG.artDelivery.nodePool);
  lruTouch(lastSize, artKey(creature, 0), size, CONFIG.artDelivery.nodePool);
}

function paintArt(el, creature, thumb = false) {
  const size = boxSize(el, thumb) ?? 512;
  el.dataset.artSize = size;
  generateCreatureArt(creature, { size }).then(async result => {
    const svg = artMarkup(result);
    const decoded = await Promise.all(markupUrls(svg).map(decodeImage)); // decode first: the swap below never shows a blank frame
    if (!el.isConnected || el.dataset.artState !== 'shown') return; // re-rendered, removed or released meanwhile
    // Brief 043 (report 059 F1): a download still going after the decode timeout is not drawn or pooled. The box
    // keeps the loading shape and waits on that same download: drawn when its bytes arrive, retried if it fails.
    // Brief 054 (report 063 F2): it waits on the download's one waiting list, not in a task of its own.
    const coming = decoded.find(d => d && d.stillComing && !d.done);
    if (coming) return waitForArrival(coming, el, { creature, thumb });
    const images = decoded.map(d => (d && d.stillComing ? d.img : d)); // a download that ended after the timeout
    if (images.some(img => !img)) return artFailed(el, creature, thumb); // brief 039: never draw or pool a failed picture
    failedArt.delete(poolId(creature, thumb));
    retryBoxes.delete(el);
    showArt(el, creature, thumb, size, svg);
    fadeIn(el);
  }).catch(() => { /* art failing must never break play: the loading shape stays */ });
}

/**
 * Brief 034 fix 3: when this creature's art is already worked out and every picture in it is decoded, draw it
 * now, before the next frame, instead of the loading shape that waits for the observer (whose first report comes
 * after paint). A box built off-page uses the size last drawn for this art. Returns whether it drew.
 */
function drawIfReady(el, creature, thumb) {
  const size = boxSize(el, thumb) ?? lastSize.get(artKey(creature, 0));
  const result = size && peekCreatureArt(creature, { size });
  if (!result) return false;
  const svg = artMarkup(result), urls = markupUrls(svg);
  if (!urls.every(u => decodedImages.get(u)?.ready)) return false;
  for (const u of urls) touchDecoded(u, decodedImages.get(u));
  el.dataset.artSize = size;
  el.dataset.artState = 'shown';
  showArt(el, creature, thumb, size, svg);
  return true;
}

function release(el) {
  el.dataset.artState = 'released';
  const job = pendingArt.get(el);
  const id = job && poolId(job.creature, job.thumb);
  if (id && artNodes.get(id)?.node.parentNode === el) artNodes.delete(id); // far offscreen: let the picture go
  showLoading(el);
}

function observer() {
  if (artObserver || typeof IntersectionObserver !== 'function') return artObserver;
  artObserver = new IntersectionObserver(entries => {
    for (const { target: el, isIntersecting, boundingClientRect: box } of entries) {
      const job = pendingArt.get(el);
      if (!job || !el.isConnected) { artObserver.unobserve(el); watched.delete(el); continue; }
      if (isIntersecting && el.dataset.artState !== 'shown') {
        // Brief 039: a picture that failed waits for its next timed ask (or for back online / the tab shown again).
        if (!mayPaint(job.creature, job.thumb)) { el.dataset.artState = 'waiting'; waitToRetry(el, job); continue; }
        el.dataset.artState = 'shown'; paintArt(el, job.creature, job.thumb);
      }
      // Brief 034 fix 1: a box with no size is on a hidden screen (display:none), not scrolled away. Keep its
      // picture, so switching back to that screen shows it at once instead of the loading shape.
      else if (!isIntersecting && el.dataset.artState === 'shown' && (box.width > 0 || box.height > 0)) release(el);
    }
  // scrollMargin: the same head start inside a sideways tray (its own edges cut a root margin off), where the browser has it.
  }, { rootMargin: CONFIG.artDelivery.rootMargin, scrollMargin: CONFIG.artDelivery.rootMargin });
  return artObserver;
}

/** The player is back on this screen: every box in or near view that gave its picture away (to a card on another screen) or let
 *  it go gets it back before the first frame, when the picture is still ready. The observer does the rest. */
function repaintShown(panel) {
  if (!panel) return;
  for (const el of watched) {
    if (el.dataset.artState === 'shown' || !panel.contains(el)) continue;
    const job = pendingArt.get(el), r = el.getBoundingClientRect(), m = 300;
    if (!job || !r.width || r.bottom < -m || r.top > innerHeight + m || r.right < -m || r.left > innerWidth + m) continue;
    if (!mayPaint(job.creature, job.thumb)) continue;
    const reuse = reusableArt(job.creature, job.thumb);
    if (reuse) { clearLoading(el); el.replaceChildren(reuse.node); el.dataset.artSize = reuse.size; el.dataset.artState = 'shown'; }
    else drawIfReady(el, job.creature, job.thumb);
  }
}

/** Whether a box is on a screen the player can't see. A box in a tab panel is hidden when its panel isn't the
 *  active one: a class check, so a tab switch never forces a layout per card. Anywhere else (a modal, a test
 *  holder) it falls back to asking for its boxes, which does lay out. */
function onHiddenScreen(el) {
  const panel = el.closest('#main .panel');
  return panel ? !panel.classList.contains('active') : el.getClientRects().length === 0;
}

/** The creature's already-drawn art node, if its art has not changed since, so the caller can put it straight
 *  into a new card. Brief 034 fix 2: it is moved, even out of a box on a hidden screen (which then waits to
 *  redraw if it comes back); only a box still visible on screen keeps it, and the new card gets a copy. Either
 *  way the pool then points at the node in the new card, so the next re-render finds the one on screen. */
function reusableArt(creature, thumb) {
  const id = poolId(creature, thumb), hit = artNodes.get(id);
  if (!hit || hit.key !== artKey(creature, hit.size)) return null;
  const old = hit.node.parentNode;
  let node = hit.node;
  if (old && old.isConnected && !onHiddenScreen(old)) node = hit.node.cloneNode(true); // still on screen
  else if (old && old.isConnected) { showLoading(old); old.dataset.artState = 'waiting'; }
  lruTouch(artNodes, id, { ...hit, node }, CONFIG.artDelivery.nodePool);
  return { size: hit.size, node };
}

export function mountArt(el, creature, { thumb = false } = {}) {
  const io = observer();
  const reuse = reusableArt(creature, thumb);
  let drawn = !!reuse;
  retryBoxes.delete(el);
  if (reuse) { clearLoading(el); el.replaceChildren(reuse.node); el.dataset.artSize = reuse.size; el.dataset.artState = 'shown'; }
  else if (drawIfReady(el, creature, thumb)) drawn = true;
  else {
    const f = failedArt.get(poolId(creature, thumb)); // brief 039: a card rebuilt while its picture waits to retry
    showLoading(el, noSignal(f));
    if (f) waitToRetry(el, { creature, thumb });
  }
  if (!io) { if (!drawn) { el.dataset.artState = 'shown'; paintArt(el, creature, thumb); } return; } // very old browser: draw now
  if (watched.size > CONFIG.artDelivery.sweepAt) {
    for (const w of watched) if (!w.isConnected) { io.unobserve(w); watched.delete(w); }
  }
  if (pendingArt.has(el)) io.unobserve(el);
  pendingArt.set(el, { creature, thumb });
  watched.add(el);
  if (!drawn) el.dataset.artState = 'waiting';
  io.observe(el);
}

// --- Warming the keeper's pictures (brief 041, report 053 root cause A) -------------------------------------
// The first visit to a screen used to show the loading shape while its pictures downloaded and decoded. At an idle
// moment after boot (and after a hatch or fusion) the art of the keeper's own creatures is worked out and their
// pictures decoded at the size their cards use, and that size is remembered (lastSize), so a card drawn later,
// on screen or off, finds everything ready and drawIfReady() puts the picture in before the first frame.

/** The picture size (128 or 512) a creature card's art box needs here, measured on a hidden probe card so it
 *  follows the CSS and the screen's pixel ratio; one layout per warm, never per card. */
function cardArtSize() {
  const card = document.createElement('div');
  card.className = 'creature-card';
  card.style.cssText = 'position:absolute;left:-9999px;top:0;visibility:hidden';
  card.innerHTML = '<div class="art"></div>';
  document.body.appendChild(card);
  const size = boxSize(card.firstElementChild, false);
  card.remove();
  return size ?? 512;
}

/**
 * Work out the art and decode the pictures of up to `max` creatures, at the size their cards use (thumb: the
 * Dex's 128px). Each creature whose pictures all decoded has that size remembered, so its card draws at once.
 * Pictures that failed or are waiting to retry are left to brief 039's retry. Resolves with how many were warmed;
 * never rejects. generateCreatureArt() stays the single async art boundary.
 */
export async function warmArt(creatures, { thumb = false, max = artLimit('warmMax') } = {}) {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return 0;
  const size = thumb ? 128 : cardArtSize();
  const list = creatures.filter(c => !failedArt.has(poolId(c, thumb))).slice(0, Math.max(0, max));
  const warmed = await Promise.all(list.map(async c => {
    try {
      const urls = markupUrls(artMarkup(await generateCreatureArt(c, { size })));
      await Promise.all(urls.map(decodeImage));
      if (!urls.every(u => decodedImages.get(u)?.ready)) return false; // failed, or stalled past the decode timeout
      if (!thumb) lruTouch(lastSize, artKey(c, 0), size, CONFIG.artDelivery.nodePool);
      return true;
    } catch { return false; }
  }));
  return warmed.filter(Boolean).length;
}

// The Dex registers the creatures of the element tab it last opened (ui_collection.js), as the lineage modal does.
let dexWarmList = null;
export function setDexWarmList(fn) { dexWarmList = fn; }

/** The addresses of the creature pictures decoded so far (never one still on its way: it would be asked for twice). */
export function warmedPictures() { return [...decodedImages].filter(([u, p]) => p.ready && u.includes('/creatures/')).map(([u]) => u); }

let warmQueued = false;
/** At the next idle moment: warm the keeper's own creatures, newest first (up to artLimit('warmMax')), then
 *  every found species in the Book (small pictures, with a limit of their own). Calls while one is queued are merged. Resolves when the warm is done. */
export function warmSoon() {
  if (warmQueued) return warmQueued;
  warmQueued = new Promise(done => {
    const run = async () => {
      warmQueued = false;
      await warmArt(Object.values(S.creatures).reverse());
      // A few at a time, the open page first, so a full Book never floods the connection.
      const book = dexWarmList ? dexWarmList().slice(0, artLimit('decodedThumbs')) : [];
      for (let i = 0; i < book.length; i += 25) await warmArt(book.slice(i, i + 25), { thumb: true });
      done();
    };
    if (typeof requestIdleCallback === 'function') requestIdleCallback(run, { timeout: CONFIG.artDelivery.warmIdleMs });
    else setTimeout(run, CONFIG.artDelivery.warmIdleMs); // no idle callback (Safari): wait the same longest time
  });
  return warmQueued;
}

/** After a tab rebuilds its HTML: put back the <img> elements it already had for the same picture, so a
 *  tick never re-creates (and re-decodes) an egg or icon picture. */
function keepImages(panel, before) {
  if (!before.size) return;
  for (const img of panel.querySelectorAll('img[src]')) {
    const list = before.get(img.getAttribute('src'));
    const old = list?.shift();
    if (!old) continue;
    for (const a of img.attributes) if (old.getAttribute(a.name) !== a.value) old.setAttribute(a.name, a.value);
    img.replaceWith(old);
  }
}

// --- Showcase card (briefs 047, 090) -------------------------------------------
// ui_card.js registers its builder here on import (as ui_lineage.js does), so ui.js never imports a ui_* module.
let showcaseBuilder = null;
export function setShowcaseBuilder(fn) { showcaseBuilder = fn; }

/** A creature in the empty box `host`: a showcase card (opts: see ui_card.js), or with cards off the plain picture
 *  (.art-big). Returns the card, or null. */
export function mountShowcase(host, c, opts = {}) {
  if (CONFIG.cards.enabled && showcaseBuilder) {
    const { card, art } = showcaseBuilder(c, opts);
    host.classList.remove('art-big');
    host.classList.add('showcase-slot');
    host.replaceChildren(card);
    mountArt(art, c);
    return card;
  }
  host.classList.add(opts.artClass ?? 'art-big');
  mountArt(host, c);
  return null;
}

/** Ship item 5: the one full card alone in a window (Bestiary stages); back() runs on its Back button. */
export function openCardView(c, meta, back) {
  const m = openModal(`<div class="showcase-host" id="card-view-host"></div>
    <div class="row" style="justify-content:flex-end;margin-top:12px"><button id="card-view-close">Back</button></div>`);
  mountShowcase(m.querySelector('#card-view-host'), c, { full: true, meta });
  m.querySelector('#card-view-close').onclick = back;
}

/** Brief 102: list cards in the menagerie and Dex (CONFIG.cards.lists under cards.enabled). */
export function listCardsOn() {
  return !!(CONFIG.cards.enabled && CONFIG.cards.lists === true && showcaseBuilder);
}

/** Brief 102: a still list card for `c` in `host`, picture through the art pool (thumb: 128 px). */
export function mountListCard(host, c, { thumb = false, ...opts } = {}) {
  const { card, art } = showcaseBuilder(c, { ...opts, list: true });
  host.replaceChildren(card);
  mountArt(art, c, { thumb });
  return card;
}

// --- Creature card widget ----------------------------------------------------

/** A creature tile. opts: onClick(c), selected, showNet, list (brief 102: a list card, same hooks), onInfo(c) (ship
 *  item 5: an "i" button opening the card, where a tap on the tile picks: the fusion list). */
// Rarity pips (UI finishing pass): the same count as the card's plaque (ui_card.js rarityPips), 1 common .. 6 mythic.
const pipsHtml = r => `<div class="sc-pips cc-pips" aria-hidden="true">${'<i></i>'.repeat(Math.max(1, CONFIG.rarity.order.indexOf(r) + 1))}</div>`;

export function creatureCard(c, opts = {}) {
  const card = document.createElement('div');
  card.className = 'creature-card' + (opts.selected ? ' selected' : '');
  card.style.setProperty('--rarity', rarityColor(c));
  card.dataset.rarity = CONFIG.rarity.colors[c.rarity] ? c.rarity : 'common'; // the journal tile's rim metal (style.css)
  card.dataset.code = shownCode(intendedArtKey(c)); // shown under the card only with the dev kit's "show codes" switch
  if (isFavourite(c)) card.classList.add('is-fav');
  const favHtml = isFavourite(c) ? `<span class="cc-fav" role="img" aria-label="Favourite">${icon('star')}</span>` : '';
  const { net } = incomeBreakdown(c);
  const netHtml = opts.showNet
    ? `<div class="net num ${net >= 0 ? 'good' : 'bad'}">${net >= 0 ? '+' : '−'}${Math.abs(perMin(net))}/min</div>` : '';
  if (opts.list && listCardsOn()) {
    card.classList.add('list-card');
    mountListCard(card, c, { artClass: 'art', foot: netHtml });
    card.insertAdjacentHTML('beforeend', favHtml);
    if (opts.onClick) card.addEventListener('click', () => opts.onClick(c));
    return card;
  }
  card.innerHTML = `
    <div class="art"></div>
    <div class="cname">${esc(displayName(c))}</div>
    ${pipsHtml(card.dataset.rarity)}
    <div class="cmeta">${elementIcons(c)} ${levelText(c)} · <span class="rarity-tag" style="--rarity:${rarityColor(c)}">${esc(c.rarity)}</span> ${traitChips(c)}</div>
    ${netHtml}${favHtml}`;
  mountArt(card.querySelector('.art'), c);
  if (opts.onClick) card.addEventListener('click', () => opts.onClick(c));
  if (opts.onInfo) {
    const b = card.appendChild(document.createElement('button'));
    b.className = 'cc-info';
    b.textContent = 'i';
    b.onclick = e => { e.stopPropagation(); opts.onInfo(c); };
  }
  return card;
}

// --- Level and fusion depth (brief 058, Eugene's E4) ----------------------------
// Cards show "Lv 7 · rare"; the fusion tier stays as data and shows as "Fusion depth 3" in the creature window,
// the den and the lineage tree.

/** "Lv 7" for a creature (level 1 for anything with no level). */
export function levelText(c) {
  return `Lv ${levelOf(c) ?? 1}`;
}

/** "Fusion depth 3": what the tier is called on screen. */
export function depthText(c) {
  return `Fusion depth ${c.tier || 1}`;
}

const STAGE_LABEL = { baby: 'Baby', kid: 'Kid', teen: 'Teen' };

/** The creature window's growth line: stage, level and the XP bar to the next level. */
function growthHtml(c) {
  const lv = levelOf(c) ?? 1;
  const need = xpToNext(lv);
  const xp = Number.isFinite(c.xp) ? c.xp : 0;
  const stage = STAGE_LABEL[stageOf(c)];
  const nextStage = lv < CONFIG.growth.stageMinLevel.kid ? ['kid', CONFIG.growth.stageMinLevel.kid]
    : lv < CONFIG.growth.stageMinLevel.teen ? ['teen', CONFIG.growth.stageMinLevel.teen] : null;
  return `<div class="growth" id="growth-line">
    <div class="row spread"><span>🌱 <b>${stage}</b> · Lv ${lv}${need === null ? ' (max)' : ''}</span>
      <span class="dim num">${need === null ? '' : `${xp}/${need} XP`}</span></div>
    ${need === null ? '' : `<div class="track xp"><div style="width:${Math.min(100, 100 * xp / need).toFixed(1)}%"></div></div>`}
    <div class="dim" style="font-size:.74rem">${nextStage ? `Becomes a ${nextStage[0]} at Lv ${nextStage[1]}. ` : ''}Sparring gives XP.
      ${lv > 1 ? `Lv ${lv}: stats ×${growthMult(c).toFixed(2)} for income, happiness and the Ring (fusion uses the base stats).` : ''}</div>
  </div>`;
}

// --- Sparring moves panel (brief 006) ----------------------------------------

/** A creature's 4 moves with energy costs, built from CONFIG.battle. */
export function movesHtml(c) {
  return `<div class="moves">${movesOf(c).map(id => {
    const m = moveInfoFor(c, id); // trainer lessons shape the element special (CONFIG.trainers)
    const tag = m.lesson ? ` <span class="htag gold mv-lesson">${CONFIG.trainers.lessonLabels[m.lesson - 1]}</span>` : '';
    return `<div class="move${m.builder ? ' builder' : ''}"><span class="mi">${m.icon}</span>
      <span class="mn"><b>${m.name}</b>${tag} <span class="dim">${m.builder ? 'auto' : `${moveCostOf(c, id)}⚡`}</span><br>
      <span class="dim md">${esc(moveDesc(id, c))}</span></span></div>`;
  }).join('')}</div>`;
}

/** Moves + energy section for the creature detail view. */
function sparringSection(c) {
  const p = battlePassives(c);
  const g = grown(c); // brief 058: the Ring reads the grown stats
  return `<div class="section" style="margin-bottom:10px" id="moves-panel">
    <div class="row spread"><b>🥊 Sparring moves</b>
      <span class="dim" style="font-size:.76rem">❤️ ${maxHpOf(g)} HP · ⚡ 0–${CONFIG.battle.maxEnergy}, +${energyGainOf(g)} per basic · ${Math.round(critChanceOf(g) * 100)}% crit</span></div>
    ${movesHtml(c)}
    ${p.list.length ? `<div class="dim" style="font-size:.74rem;margin-top:4px">In the ring: ${p.list.map(t => esc(t.desc)).join(' · ')}</div>` : ''}
  </div>`;
}

// --- Modal -------------------------------------------------------------------

const backdrop = () => document.getElementById('modal-backdrop');
const modalEl = () => document.getElementById('modal');

export function openModal(html) {
  clearLowToasts({ hints: true }); // nothing low-priority sits over a window (a fight and its result are windows)
  modalEl().innerHTML = html;
  if (backdrop().classList.contains('hidden')) sfx('open');
  backdrop().classList.remove('hidden');
  modalEl().scrollTop = 0; // a new window opens at its top, with its card in view
  return modalEl();
}
export function closeModal() { backdrop().classList.add('hidden'); }

export function wireModal() {
  backdrop().addEventListener('click', e => { if (e.target === backdrop()) closeModal(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closeModal(); });
}

const DOWNLOAD_URL_LIFETIME_MS = 10000; // how long a download's blob URL stays valid (not tuning)

/** Start a download of `text` as a file, exactly as given (brief 036: a save before it is deleted). The page
 *  can't see whether the browser saved it (sandboxed embeds and some in-app browsers drop it silently), so
 *  callers must never tell the keeper it was saved (report 051). */
export function downloadText(filename, text) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), DOWNLOAD_URL_LIFETIME_MS);
}

/** Copy `text` to the clipboard. Resolves true only once the browser confirms it; false where it refuses.
 *  With `area` (a text box holding the text), a refused clipboard falls back to selecting it and the old copy command
 *  (the dev kit's notes; brief 072 made this the one copy helper). */
export async function copyText(text, area = null) {
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) { await navigator.clipboard.writeText(text); return true; }
  } catch { /* the fallback below */ }
  if (!area) return false;
  area.focus(); area.select();
  try { return document.execCommand('copy'); } catch { return false; }
}

/**
 * In-game confirmation dialog. Never use window.confirm(): sandboxed
 * embeds/viewers block native dialogs silently (confirm() returns false),
 * which makes buttons look dead. This modal works everywhere. Returns the modal element.
 */
export function confirmModal(messageHtml, onYes, yesLabel = 'Yes, do it') {
  const m = openModal(`
    <h3 style="margin-top:0">Are you sure?</h3>
    <div style="margin:10px 0">${messageHtml}</div>
    <div class="row" style="justify-content:flex-end;gap:10px">
      <button id="cfm-no">Cancel</button>
      <button id="cfm-yes" class="primary">${yesLabel}</button>
    </div>`);
  m.querySelector('#cfm-no').addEventListener('click', closeModal);
  m.querySelector('#cfm-yes').addEventListener('click', () => { closeModal(); onYes(); });
  return m;
}

/** Detail modal for a creature: art, stats, income breakdown, actions. */
export function showCreatureModal(c, extraActionsHtml = '', wireExtra = null) {
  lastShownCreature = c;
  const { revenue, maintenance, net } = incomeBreakdown(c);
  const hb = happinessBreakdown(c);
  const hp = hb.total;
  const stat = (label, v) => `
    <div class="statbar"><span class="label">${label}</span>
      <div class="track"><div style="width:${Math.min(100, v / 2)}%"></div></div>
      <span class="num">${v}</span></div>`;
  const owned = S.creatures[c.id] === c;
  const m = openModal(`
    <div style="text-align:center;position:relative">
      ${owned ? `<button id="btn-fav" class="fav-star" aria-label="Favourite">${icon('star')}</button>` : ''}
      <div class="showcase-host" id="creature-showcase"></div>
      ${owned ? '<div class="dim fav-note" id="fav-note" aria-live="polite"></div>' : ''}
      <h2 style="margin-bottom:2px">${esc(displayName(c))}</h2>
      <div class="cmeta dim">${elementIcons(c)} ${levelText(c)} ·
        <span class="rarity-tag" style="--rarity:${rarityColor(c)}">${esc(c.rarity)}</span> · ${depthText(c)}
        ${c.mutated ? ' · <span class="gold">⚡ mutant</span>' : ''}</div>
      <div class="dim" style="font-size:.8rem;margin-top:3px">${speciesLine(c)}</div>
      ${CLASSES[c.cls] ? `<div class="dim" style="font-size:.76rem">${CLASSES[c.cls].icon} ${CLASSES[c.cls].label}: ${CLASSES[c.cls].role}</div>` : ''}
      ${c.legacyName && c.type !== 'wyrm' ? `<div class="dim" style="font-size:.72rem">Formerly known as ${esc(freshName(c.legacyName))}</div>` : ''}
      ${(() => {
        // Prefer the lineage ledger (authoritative); fall back to the legacy
        // parents-names field for pre-v4 creatures whose fusions predate it.
        const rec = lineageRecord(c.id);
        const from = rec ? [displayName(rec.a), displayName(rec.b)] : c.parents?.map(freshName);
        return from
          ? `<div class="dim" style="margin-top:4px">Fused from ${esc(from[0])} × ${esc(from[1])} · Gen ${generationOf(c.id)}</div>`
          : '<div class="dim" style="margin-top:4px">Wild-born</div>';
      })()}
      ${lineageOpener ? `<div style="margin-top:6px"><button id="btn-lineage" class="ghost">🌳 Lineage</button></div>` : ''}
    </div>
    ${growthHtml(c)}
    ${CONFIG.cards.enabled ? '' : `<div style="margin:12px 0">
      ${(gs => `${stat('Power', gs.power)}${stat('Charm', gs.charm)}${stat('Vitality', gs.vitality)}`)(grownStats(c))}
    </div>`}
    ${traitsOf(c).length ? `<div class="section" style="margin-bottom:10px">
      ${traitsOf(c).map(t => `<div class="row spread" style="margin:2px 0">
        <span>${t.icon} <b>${t.name}</b> <span class="dim" style="font-size:.72rem">${t.boon ? '' : 'burden'}</span></span>
        <span class="dim" style="font-size:.8rem">${t.desc}</span></div>`).join('')}
    </div>` : ''}
    ${sparringSection(c)}
    <div class="section" style="margin-bottom:10px">
      <div class="row spread"><span>😊 Happiness</span><b class="num">${c.habitatId !== null ? BAND_LABEL[bandOf(hp)] + ' · ' : ''}${hp}/100</b></div>
      <details style="margin:2px 0 8px">
        <summary class="dim" style="cursor:pointer;font-size:.8rem">Why? (happiness breakdown)</summary>
        <div style="font-size:.8rem;margin-top:4px">
          ${hb.parts.map(([label, v]) => `<div class="row spread">
            <span class="dim">${esc(label)}</span>
            <span class="num ${v > 0 ? 'good' : v < 0 ? 'bad' : 'dim'}">${v > 0 ? '+' : ''}${v}</span></div>`).join('')}
          ${c.habitatId !== null ? `<div class="dim" style="margin-top:4px">Grumpy under ${CONFIG.economy.bands.grumpyBelow} earns ×${CONFIG.economy.bands.grumpyMult}, Content ×${CONFIG.economy.bands.contentMult}, Joyful at ${CONFIG.economy.bands.joyfulAt}+ earns ×${CONFIG.economy.bands.joyfulMult}.</div>` : ''}
        </div>
      </details>
      <div class="row spread"><span class="good">Revenue</span><b class="num good">+${perMin(revenue)}/min</b></div>
      <div class="row spread"><span class="bad">Upkeep</span><b class="num bad">−${perMin(maintenance)}/min</b></div>
      <div class="dim" style="font-size:.76rem;margin:2px 0 4px">
        ${inSanctuary(c)
          ? `🕊️ Housed in a sanctuary — no upkeep while it stays here.${isExotic(c) ? ` The trade-off: ${esc(c.rarity)} creatures only earn ${Math.round(CONFIG.habitats.sanctuaryExoticRevenueMult * 100)}% in a sanctuary; an elemental habitat pays more but eats ${fmt(CONFIG.economy.upkeepPerMinByRarity[c.rarity])}/min base upkeep from its island's chest.` : ''}`
          : maintenance === 0
            ? `${esc(c.rarity)} creatures are free to keep — upkeep starts at uncommon and grows steeply with rarity.`
            : `Upkeep comes out of its island's chest (never your purse) in elemental habitats, but NOT in meadow sanctuaries. Base ${fmt(CONFIG.economy.upkeepPerMinByRarity[c.rarity])}/min for ${esc(c.rarity)}, reduced by vitality${c.cls === 'brute' ? ', ×' + CONFIG.classes.brute.maintMult + ' for a Brute' : ''}${(c.traits || []).length ? ', modified by traits' : ''}.`}
      </div>
      <div class="row spread"><span>Net</span><b class="num ${net >= 0 ? 'good' : 'bad'}">${net >= 0 ? '+' : '−'}${Math.abs(perMin(net))}/min</b></div>
    </div>
    ${extraActionsHtml}
    <div class="row" style="justify-content:flex-end;margin-top:10px">
      <button id="modal-close">Close</button>
    </div>`);
  mountShowcase(m.querySelector('#creature-showcase'), c, { full: true });
  m.querySelector('#modal-close').addEventListener('click', closeModal);
  m.querySelector('#btn-lineage')?.addEventListener('click', () => lineageOpener(c));
  if (wireExtra) wireExtra(m);
  if (owned) wireFavourite(m, c);
  return m;
}

/** The star in the creature window: lock or unlock a favourite, and Sell follows it. */
function wireFavourite(m, c) {
  const star = m.querySelector('#btn-fav'), sell = m.querySelector('#btn-release');
  const show = () => {
    const on = isFavourite(c);
    star.setAttribute('aria-pressed', String(on));
    m.querySelector('#fav-note').textContent = on ? 'Favourite: safe from selling, fusion and being fed.' : 'Tap the star to keep it safe.';
    if (sell) sell.disabled = on;
  };
  show();
  star.addEventListener('click', () => {
    const res = setFavourite(c.id, !isFavourite(c));
    if (!res.ok) return toast(res.why, 'bad');
    show(); saveGame(); renderActiveTab();
  });
}

// --- Toasts ------------------------------------------------------------------

// Low-priority toasts and Cinder's hints never sit over her tour, a hatch, a fusion, a fight or its result (22 Dec 2026).
// main.js says when one of those is on screen. Everything else (refusals, purchases, save and storage warnings) always
// shows at once and is never cleared early.
let busyScreen = () => false;
export function setBusyScreen(fn) { busyScreen = fn; }
/** Whether something is on screen that hints and low-priority toasts must not cover. */
export function screenBusy() { return busyScreen(); }

const waiting = []; // low-priority toasts held until the screen is free: { msg, cls, still, until }

/**
 * Show a message. opts.low: low priority, dropped while the screen is busy and cleared by a tab change.
 * opts.still (with low): hold it instead of dropping it, and show it later if still() is true then.
 */
export function toast(msg, cls = '', { low = false, still = null } = {}) {
  if (low && screenBusy()) {
    if (still) waiting.push({ msg, cls, still, until: Date.now() + CONFIG.ui.lowToastWaitMs });
    return;
  }
  const box = document.getElementById('toasts');
  const t = document.createElement('div');
  t.className = `toast ${cls}${low ? ' low' : ''}`;
  t.innerHTML = msg;
  box.appendChild(t);
  if (cls === 'bad') sfx('bad'); else if (cls === 'gold') sfx('good');
  setTimeout(() => t.remove(), 4200);
}

/** Call once a tick: show the next held toast once the screen is free. */
export function showHeldToast() {
  if (!waiting.length || screenBusy()) return;
  const w = waiting.shift();
  if (Date.now() < w.until && w.still()) toast(w.msg, w.cls, { low: true });
}

/** Take low-priority toasts off the screen; with `hints`, Cinder's hints too (each comes back later, ui_money.js). */
export function clearLowToasts({ hints = false } = {}) {
  document.querySelectorAll(hints ? '#toasts .toast.low, #toasts .money-hint' : '#toasts .toast.low').forEach(t => t.remove());
}
