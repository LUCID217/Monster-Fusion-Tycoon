// ============================================================================
// ui_collection.js — the Collection tab: the open-ended discovery log.
// Every species signature ever created/hatched/imported is remembered here,
// even after the creature itself is gone. Art regenerates deterministically
// from the stored seed + traits.
// ============================================================================

import { CONFIG, ELEMENTS, ELEMENT_CYCLE, TYPE_KEYS, TYPES, CLASS_KEYS, CLASSES } from './config.js';
import { S } from './state.js';
import { registerTab, mountArt, esc, openModal, closeModal, setDexWarmList, currentTab } from './ui.js';
import { tryImportString } from './ui_share.js';
import { speciesName, speciesSignature, displayName, bodyLabel, hybridFamily } from './creature.js';
import { devKitOn } from './devflags.js';
import { DEX_PAGES, DEX_PER_ELEMENT, DEX_TOTAL, dexKey, rebuildDex } from './dex.js';

registerTab('collection', render);

// v5: the collection is a finite dex — 5 elements × 5 bodies × 5 classes =
// 125 slots in canonical order. Undiscovered slots show as ??? silhouettes.
// (Secret recipes, a later pass, will add hidden "???" slots beyond these.)
const ALL_SPECIES = [];
for (const element of ELEMENT_CYCLE) for (const type of TYPE_KEYS) for (const cls of CLASS_KEYS) {
  ALL_SPECIES.push({ element, type, cls });
}
export const DEX_SIZE = ALL_SPECIES.length;

// Tab-local UI state (not saved).
let dexEl = null;   // element page being viewed; defaults to the first with a find
let lastKey = '';   // skip re-rendering when nothing visible changed

const isFound = sp => !!S.discovered[speciesSignature(sp)];

/** The element page the Dex shows: the one last opened, or before any, the first with a find. */
const dexElement = () => dexEl || ELEMENT_CYCLE.find(el => ALL_SPECIES.some(sp => sp.element === el && isFound(sp))) || ELEMENT_CYCLE[0];

/** A found cell's creature-shaped object for the art, rebuilt from its discovery record (no id). */
const dexCreature = (sp, e) => ({ seed: e.seed, rarity: e.rarity, tier: e.tier, ...sp });

// Brief 041: the found cells of the element page the Dex opens on, for ui.js to warm at idle (at most one page, 25).
setDexWarmList(() => {
  if (devKitOn()) return bookWarmList();
  const el = dexElement();
  return ALL_SPECIES.filter(sp => sp.element === el && isFound(sp)).map(sp => dexCreature(sp, S.discovered[speciesSignature(sp)]));
});

function render(panel) {
  if (devKitOn()) return renderBook(panel); // brief 046 Part A: the storybook Dex is a dev-kit prototype
  const disc = S.discovered;
  const found = Object.keys(disc).length;
  if (!dexEl) dexEl = dexElement();
  const key = [found, Object.values(disc).reduce((n, e) => n + (e.count || 0), 0), dexEl].join('|');
  if (key === lastKey && panel.querySelector('#dex-grid')) return;
  lastKey = key;

  const countFor = el => ALL_SPECIES.filter(sp => sp.element === el && isFound(sp)).length;
  const E = ELEMENTS[dexEl];

  // Grid: rows = body type, columns = class. Same layout as the 5/5/5 design.
  let grid = `<div></div>${CLASS_KEYS.map(k =>
    `<div class="dex-head" title="${CLASSES[k].label}: ${CLASSES[k].role}">${CLASSES[k].icon}<small>${CLASSES[k].label}</small></div>`).join('')}`;
  for (const t of TYPE_KEYS) {
    grid += `<div class="dex-head" title="${TYPES[t].label}">${TYPES[t].icon}<small>${TYPES[t].label}</small></div>`;
    for (const k of CLASS_KEYS) {
      const sp = { element: dexEl, type: t, cls: k };
      const e = disc[speciesSignature(sp)];
      grid += e
        ? `<div class="dex-cell found" data-sig="${speciesSignature(sp)}" style="--rarity:${CONFIG.rarity.colors[e.rarity]}" title="${esc(speciesName(sp))}"></div>`
        : `<div class="dex-cell" title="Undiscovered ${E.label} ${TYPES[t].label} ${CLASSES[k].label}">?</div>`;
    }
  }

  panel.innerHTML = `
    <div class="section">
      <div class="row spread">
        <h2 style="margin:0">📖 Species dex</h2>
        <span><b class="num">${found}</b> <span class="dim">/ ${DEX_SIZE} species</span></span>
      </div>
      <div class="dex-progress"><div style="width:${(100 * found / DEX_SIZE).toFixed(1)}%"></div></div>
    </div>
    <div class="dex-tabs">
      ${ELEMENT_CYCLE.map(el => `<button class="dex-tab ${el === dexEl ? 'active' : ''}" data-el="${el}" style="--el:${ELEMENTS[el].color}">
        <span class="di">${ELEMENTS[el].icon}</span>${ELEMENTS[el].label}<span class="dim num" style="font-size:.68rem">${countFor(el)}/25</span></button>`).join('')}
    </div>
    <div class="section">
      <div class="dim" style="font-size:.8rem;margin-bottom:8px">${E.icon} <b style="color:var(--text)">${E.label}</b>: rows are body types, columns are classes. Tap a creature to see it.</div>
      <div class="dex-grid" id="dex-grid">${grid}</div>
    </div>
    <details class="section">
      <summary style="cursor:pointer;font-weight:600">📥 Import a friend's creature</summary>
      <div class="row" style="margin-top:8px">
        <input type="text" id="import-box" placeholder="Paste a share string or link" style="flex:1;min-width:0">
        <button id="import-btn" class="primary">View</button>
      </div>
    </details>`;

  panel.querySelectorAll('.dex-tab').forEach(b =>
    b.addEventListener('click', () => { dexEl = b.dataset.el; render(panel); }));

  const doImport = () => tryImportString(panel.querySelector('#import-box').value);
  panel.querySelector('#import-btn').addEventListener('click', doImport);
  panel.querySelector('#import-box').addEventListener('keydown', e => { if (e.key === 'Enter') doImport(); });

  // Mount art in found cells; tap shows the species card.
  panel.querySelectorAll('.dex-cell.found').forEach(cell => {
    const e = disc[cell.dataset.sig];
    const sp = ALL_SPECIES.find(x => speciesSignature(x) === cell.dataset.sig);
    // Rebuild a minimal creature-shaped object so the art stub can draw it.
    mountArt(cell, dexCreature(sp, e), { thumb: true }); // brief 028: Dex = 128px thumbnails
    cell.addEventListener('click', () => showSpecies(sp, e));
  });
}

function showSpecies(sp, e) {
  const m = openModal(`
    <div style="text-align:center">
      <div class="art-big"></div>
      <h2 style="margin-bottom:2px">${esc(speciesName(sp))}</h2>
      <div class="dim">${ELEMENTS[sp.element].icon} ${ELEMENTS[sp.element].label} ·
        ${TYPES[sp.type].icon} ${TYPES[sp.type].label} · ${CLASSES[sp.cls].icon} ${CLASSES[sp.cls].label}</div>
      <div style="margin-top:8px">Best found: <span class="rarity-tag" style="--rarity:${CONFIG.rarity.colors[e.rarity]}">${e.rarity}</span> tier ${e.tier}</div>
      <div class="dim" style="margin-top:4px">Seen ${e.count} time${e.count === 1 ? '' : 's'}</div>
    </div>
    <div class="row" style="justify-content:flex-end;margin-top:12px"><button id="sp-close">Close</button></div>`);
  mountArt(m.querySelector('.art-big'), { seed: e.seed, rarity: e.rarity, tier: e.tier, ...sp });
  m.querySelector('#sp-close').addEventListener('click', closeModal);
}

// ============================================================================
// STORYBOOK DEX: PROTOTYPE (brief 046 Part A). Dev kit only; the release build never runs it.
// Each element is a book of pages: Base, then the hybrid families (DEX_PAGES in dex.js). The keeper
// turns the page by swipe (touch), drag (mouse), the arrow buttons, the dots or the arrow keys.
// Nothing here writes to the save: what is found is worked out on the spot from the save as it is
// (rebuildDex), which is the rule Part B's migration would run once.
// ============================================================================

let bookPage = 0;     // page of the open book (kept when the element changes, so a family can be compared across elements)
let bookKey = '';     // skip re-rendering when nothing the Dex shows changed
let bookView = null;  // { key, discovered } from the last rebuildDex()

/** What the storybook shows as found: the proposed rebuild of the save's discoveries (cached until the save's Dex data changes). */
function bookDiscovered() {
  const key = [Object.keys(S.discovered).length, Object.values(S.discovered).reduce((n, e) => n + (e.count || 0), 0),
    Object.keys(S.lineage).length, Object.keys(S.creatures).length, S.pendingFusion ? 1 : 0].join('|');
  if (!bookView || bookView.key !== key || bookView.of !== S) bookView = { key, of: S, discovered: rebuildDex(S).discovered };
  return bookView.discovered;
}

/** The species of one page row: a base body's or a hybrid family's five classes, for an element. */
const rowSpecies = (element, row) => CLASS_KEYS.map(cls => row.pair ? { element, pair: row.pair, cls } : { element, type: row.type, cls });
const pageSpecies = (element, page) => page.rows.flatMap(row => rowSpecies(element, row));

/** A found cell's creature-shaped object for the art. A hybrid species carries its pair (art.js hybridPairOf). */
const bookCreature = (sp, e) => sp.pair
  ? { seed: e.seed, rarity: e.rarity, tier: e.tier, element: sp.element, type: e.type, cls: sp.cls, dexPair: sp.pair }
  : dexCreature(sp, e);

const bookElement = () => {
  const disc = bookDiscovered();
  return dexEl || ELEMENT_CYCLE.find(el => DEX_PAGES.some(p => pageSpecies(el, p).some(sp => disc[dexKey(sp)]))) || ELEMENT_CYCLE[0];
};

/** The found cells of the page the book is open at, for ui.js to warm at idle (one page, as before). */
function bookWarmList() {
  const disc = bookDiscovered(), el = bookElement();
  return pageSpecies(el, DEX_PAGES[bookPage]).filter(sp => disc[dexKey(sp)]).map(sp => bookCreature(sp, disc[dexKey(sp)]));
}

const pairLabel = pair => pair.split('_').map(t => TYPES[t].label).join(' × ');
const pairIcons = pair => pair.split('_').map(t => TYPES[t].icon).join('');

function renderBook(panel) {
  const disc = bookDiscovered();
  const found = Object.keys(disc).length;
  if (!dexEl) dexEl = bookElement();
  const key = [bookView.key, dexEl].join('|');
  if (key === bookKey && panel.querySelector('#dex-strip')) return;
  bookKey = key;

  const E = ELEMENTS[dexEl];
  const foundIn = (el, page) => pageSpecies(el, page).filter(sp => disc[dexKey(sp)]).length;
  const countFor = el => DEX_PAGES.reduce((n, p) => n + foundIn(el, p), 0);

  const pageHtml = (page, i) => {
    let grid = `<div></div>${CLASS_KEYS.map(k =>
      `<div class="dex-head" title="${CLASSES[k].label}: ${CLASSES[k].role}">${CLASSES[k].icon}<small>${CLASSES[k].label}</small></div>`).join('')}`;
    for (const row of page.rows) {
      grid += row.pair
        ? `<div class="dex-head dex-family" title="${esc(hybridFamily(row.pair))}: ${pairLabel(row.pair)}">${pairIcons(row.pair)}<small>${esc(hybridFamily(row.pair))}</small></div>`
        : `<div class="dex-head" title="${TYPES[row.type].label}">${TYPES[row.type].icon}<small>${TYPES[row.type].label}</small></div>`;
      for (const sp of rowSpecies(dexEl, row)) {
        const e = disc[dexKey(sp)];
        const name = e ? displayName(bookCreature(sp, e))
          : `Undiscovered ${E.label} ${row.pair ? hybridFamily(row.pair) : TYPES[row.type].label} ${CLASSES[sp.cls].label}`;
        grid += e
          ? `<div class="dex-cell found" role="button" tabindex="0" data-key="${dexKey(sp)}" style="--rarity:${CONFIG.rarity.colors[e.rarity]}" title="${esc(name)}" aria-label="${esc(name)}"></div>`
          : `<div class="dex-cell" title="${esc(name)}">?</div>`;
      }
    }
    return `<div class="dex-page" data-page="${i}"><div class="dex-grid${i ? ' dex-hybrids' : ''}">${grid}</div></div>`;
  };

  panel.innerHTML = `
    <div class="section">
      <div class="row spread">
        <h2 style="margin:0">📖 Species dex</h2>
        <span><b class="num">${found}</b> <span class="dim">/ ${DEX_TOTAL} species</span></span>
      </div>
      <div class="dex-progress"><div style="width:${(100 * found / DEX_TOTAL).toFixed(1)}%"></div></div>
    </div>
    <div class="dex-tabs">
      ${ELEMENT_CYCLE.map(el => `<button class="dex-tab ${el === dexEl ? 'active' : ''}" data-el="${el}" style="--el:${ELEMENTS[el].color}">
        <span class="di">${ELEMENTS[el].icon}</span>${ELEMENTS[el].label}<span class="dim num" style="font-size:.68rem">${countFor(el)}/${DEX_PER_ELEMENT}</span></button>`).join('')}
    </div>
    <div class="section dex-book" id="dex-book" style="--el:${E.color};--dex-turn:${CONFIG.ui.dexTurnMs}ms">
      <div class="dex-pagebar">
        <button class="dex-arrow" id="dex-prev" aria-label="Previous page">‹</button>
        <div class="dex-pagetitle">${E.icon} <b id="dex-page-title"></b> <span class="dim num" id="dex-page-count"></span></div>
        <button class="dex-arrow" id="dex-next" aria-label="Next page">›</button>
      </div>
      <div class="dex-viewport" id="dex-viewport">
        <div class="dex-strip" id="dex-strip">${DEX_PAGES.map(pageHtml).join('')}</div>
      </div>
      <div class="dex-dots">${DEX_PAGES.map((p, i) =>
        `<button class="dex-dot" data-page="${i}" aria-label="Page ${i + 1}: ${p.title}"></button>`).join('')}</div>
      <div class="dim dex-hint">Swipe or tap the arrows to turn the page.</div>
    </div>
    <details class="section">
      <summary style="cursor:pointer;font-weight:600">📥 Import a friend's creature</summary>
      <div class="row" style="margin-top:8px">
        <input type="text" id="import-box" placeholder="Paste a share string or link" style="flex:1;min-width:0">
        <button id="import-btn" class="primary">View</button>
      </div>
    </details>`;

  panel.querySelectorAll('.dex-tab').forEach(b =>
    b.addEventListener('click', () => { dexEl = b.dataset.el; renderBook(panel); }));
  const doImport = () => tryImportString(panel.querySelector('#import-box').value);
  panel.querySelector('#import-btn').addEventListener('click', doImport);
  panel.querySelector('#import-box').addEventListener('keydown', e => { if (e.key === 'Enter') doImport(); });

  panel.querySelector('#dex-prev').addEventListener('click', () => turnPage(-1));
  panel.querySelector('#dex-next').addEventListener('click', () => turnPage(1));
  panel.querySelectorAll('.dex-dot').forEach(d => d.addEventListener('click', () => showPage(+d.dataset.page)));
  wireDrag(panel.querySelector('#dex-viewport'), panel.querySelector('#dex-strip'));

  // Mount art in found cells; a tap (or Enter / Space) shows the species window.
  panel.querySelectorAll('.dex-cell.found').forEach(cell => {
    const sp = keySpecies(cell.dataset.key), e = disc[cell.dataset.key];
    mountArt(cell, bookCreature(sp, e), { thumb: true });
    const open = () => showBookSpecies(sp, e);
    cell.addEventListener('click', open);
    cell.addEventListener('keydown', ev => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); open(); } });
  });
  showPage(bookPage, { animate: false });
}

/** A species from its Dex key (the reverse of dexKey). */
function keySpecies(key) {
  for (const el of ELEMENT_CYCLE) for (const p of DEX_PAGES) for (const sp of pageSpecies(el, p)) if (dexKey(sp) === key) return sp;
  return null;
}

/** Put page i on screen: slide the strip, and bring the title, count, dots and arrows in line. No re-render. */
function showPage(i, { animate = true } = {}) {
  const book = document.getElementById('dex-book'), strip = document.getElementById('dex-strip');
  if (!book || !strip) return;
  bookPage = Math.max(0, Math.min(DEX_PAGES.length - 1, i));
  strip.classList.toggle('dex-still', !animate);
  strip.style.transform = `translateX(${-100 * bookPage}%)`;
  const pages = [...strip.children];
  pages.forEach((p, n) => { p.inert = n !== bookPage; }); // pages off screen can't be tabbed into
  book.querySelector('#dex-page-title').textContent = DEX_PAGES[bookPage].title;
  book.querySelector('#dex-page-count').textContent =
    `${pages[bookPage].querySelectorAll('.dex-cell.found').length}/${pages[bookPage].querySelectorAll('.dex-cell').length}`;
  book.querySelectorAll('.dex-dot').forEach((d, n) => {
    d.classList.toggle('active', n === bookPage);
    d.setAttribute('aria-current', n === bookPage ? 'page' : 'false');
  });
  book.querySelector('#dex-prev').disabled = bookPage === 0;
  book.querySelector('#dex-next').disabled = bookPage === DEX_PAGES.length - 1;
}
const turnPage = by => showPage(bookPage + by);

/** Swipe (touch) and drag (mouse) on the pages: the strip follows the pointer, then turns or springs back. */
function wireDrag(viewport, strip) {
  let drag = null;       // { x, y, dx, on } while a pointer is down
  let justDragged = false;
  viewport.addEventListener('pointerdown', e => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    drag = { x: e.clientX, y: e.clientY, dx: 0, on: false };
  });
  viewport.addEventListener('pointermove', e => {
    if (!drag) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (!drag.on) {
      if (Math.abs(dx) < CONFIG.ui.dexTapSlopPx) return;
      if (Math.abs(dy) > Math.abs(dx)) { drag = null; return; } // a vertical scroll, not a page turn
      drag.on = true;
      viewport.setPointerCapture?.(e.pointerId);
      strip.classList.add('dex-still');
    }
    const atEdge = (dx > 0 && bookPage === 0) || (dx < 0 && bookPage === DEX_PAGES.length - 1);
    drag.dx = dx;
    strip.style.transform = `translateX(calc(${-100 * bookPage}% + ${(atEdge ? dx * CONFIG.ui.dexEdgeDrag : dx).toFixed(1)}px))`;
  });
  const end = () => {
    if (!drag) return;
    const { dx, on } = drag;
    drag = null;
    if (!on) return;
    justDragged = true;
    setTimeout(() => { justDragged = false; }, 0);
    const far = Math.abs(dx) > viewport.clientWidth * CONFIG.ui.dexSwipeFraction;
    showPage(bookPage + (far ? (dx < 0 ? 1 : -1) : 0));
  };
  viewport.addEventListener('pointerup', end);
  viewport.addEventListener('pointercancel', end);
  // The click that ends a drag must not open the cell under the pointer.
  viewport.addEventListener('click', e => { if (justDragged) { e.stopPropagation(); e.preventDefault(); } }, true);
}

// Arrow keys turn the page while the Dex is the screen in front (not while typing, and not under a window).
if (typeof document !== 'undefined') {
  document.addEventListener('keydown', e => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    if (!devKitOn() || currentTab() !== 'collection' || !document.getElementById('dex-strip')) return;
    if (!document.getElementById('modal-backdrop')?.classList.contains('hidden')) return;
    const t = e.target;
    if (t && (['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName) || t.isContentEditable)) return;
    e.preventDefault();
    turnPage(e.key === 'ArrowRight' ? 1 : -1);
  });
}

/** The species window for a storybook cell: a hybrid shows its family name, both bodies and its hybrid picture. */
function showBookSpecies(sp, e) {
  const c = bookCreature(sp, e);
  const m = openModal(`
    <div style="text-align:center">
      <div class="art-big"></div>
      <h2 style="margin-bottom:2px">${esc(displayName(c))}</h2>
      <div class="dim">${ELEMENTS[sp.element].icon} ${ELEMENTS[sp.element].label} ·
        ${bodyLabel(c)} · ${CLASSES[sp.cls].icon} ${CLASSES[sp.cls].label}</div>
      ${sp.pair ? `<div class="dim" style="font-size:.8rem;margin-top:3px">Hybrid: fuse ${pairLabel(sp.pair).replace(' × ', ' with ')} to make one</div>` : ''}
      <div style="margin-top:8px">Best found: <span class="rarity-tag" style="--rarity:${CONFIG.rarity.colors[e.rarity]}">${e.rarity}</span> tier ${e.tier}</div>
      <div class="dim" style="margin-top:4px">Seen ${e.count} time${e.count === 1 ? '' : 's'}</div>
    </div>
    <div class="row" style="justify-content:flex-end;margin-top:12px"><button id="sp-close">Close</button></div>`);
  mountArt(m.querySelector('.art-big'), c);
  m.querySelector('#sp-close').addEventListener('click', closeModal);
}
