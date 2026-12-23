// ============================================================================
// ui_collection.js — the Collection tab: the storybook Dex (brief 046).
// Every species ever hatched or fused is remembered here, even after the
// creature itself is gone. Art regenerates deterministically from the stored
// seed. 375 species: per element 25 base + 50 hybrid, on three pages
// (DEX_PAGES in dex.js): Base, Hybrids I, Hybrids II. The keeper turns the page
// by swipe (touch), drag (mouse), the arrow buttons, the dots or the arrow keys.
// Undiscovered species show as "?" cells: a tap opens the goal window (ui_goal.js).
// (Secret recipes, a later pass, will add hidden "???" slots beyond these.)
// ============================================================================

import { CONFIG, ELEMENTS, ELEMENT_CYCLE, TYPES, CLASS_KEYS, CLASSES } from './config.js';
import { S } from './state.js';
import { registerTab, tabHTML, mountArt, mountShowcase, mountListCard, listCardsOn, esc, openModal, closeModal, setDexWarmList, currentTab, openCardView } from './ui.js';
import { tryImportString } from './ui_share.js';
import { displayName, bodyLabel, hybridFamily } from './creature.js';
import { DEX_PAGES, DEX_PER_ELEMENT, DEX_TOTAL, dexKey, speciesOfKey } from './dex.js';
import { currentGoal } from './goal.js';
import { openGoal, goalBarHtml } from './ui_goal.js';

registerTab('collection', renderBook);

// Tab-local UI state (not saved).
let dexEl = null;     // element book being viewed; defaults to the first with a find
let bookPage = 0;     // page of the open book (kept when the element changes, so a family can be compared across elements)
let bookKey = '';     // skip re-rendering when nothing the Dex shows changed

/** The species of one page row: a base body's or a hybrid family's five classes, for an element. */
const rowSpecies = (element, row) => CLASS_KEYS.map(cls => row.pair ? { element, pair: row.pair, cls } : { element, type: row.type, cls });
const pageSpecies = (element, page) => page.rows.flatMap(row => rowSpecies(element, row));

/** A found cell's creature-shaped object for the art, rebuilt from its Dex entry (no id). A hybrid species
 *  carries its pair (art.js hybridPairOf) and the body its best specimen took after (for the fallback picture). */
const bookCreature = (sp, e) => sp.pair
  ? { seed: e.seed, rarity: e.rarity, tier: e.tier, level: bestLevelOf(e), element: sp.element, type: e.type, cls: sp.cls, dexPair: sp.pair }
  : { seed: e.seed, rarity: e.rarity, tier: e.tier, level: bestLevelOf(e), ...sp };

/** Brief 058: the best level any creature of the species reached (v11 `bestLevel`); a cell shows that stage. */
const bestLevelOf = e => Number.isInteger(e.bestLevel) ? e.bestLevel : 1;

/** The three growth stages and the level that first shows each (CONFIG.growth.stageMinLevel). */
const STAGE_CARDS = () => [
  { stage: 'baby', label: 'Baby', minLevel: 1 },
  { stage: 'kid', label: 'Kid', minLevel: CONFIG.growth.stageMinLevel.kid },
  { stage: 'teen', label: 'Teen', minLevel: CONFIG.growth.stageMinLevel.teen },
];

/**
 * Brief 058 (design section 7, Eugene's E7): a base species shows its baby, kid and teen pictures; a stage no
 * creature of it has reached yet is blacked out (the real picture drawn dark, no new art). A hybrid species has one
 * picture at every level, so it shows that picture once (above) and three stage chips instead.
 */
function stageCardsHtml(sp, e) {
  const best = bestLevelOf(e);
  if (sp.pair) {
    return `<div class="stage-chips" id="stage-chips">${STAGE_CARDS().map(s =>
      `<span class="stage-chip${best >= s.minLevel ? ' open' : ''}" data-stage="${s.stage}">${s.label} ${best >= s.minLevel ? '✓' : '🔒'}</span>`).join('')}</div>
      ${best < CONFIG.growth.stageMinLevel.teen ? '<div class="dim stage-hint">Level up by sparring to grow it.</div>' : ''}`;
  }
  return `<div class="stage-cards" id="stage-cards">${STAGE_CARDS().map(s => {
    const open = best >= s.minLevel;
    return `<div class="stage-card${open ? '' : ' locked'}" data-stage="${s.stage}">
      <div class="stage-art"></div>
      <div class="stage-name">${s.label}${open ? '' : ` · Lv ${s.minLevel}`}</div>
      ${open ? '' : '<div class="dim stage-hint">Level up by sparring to find out</div>'}
    </div>`;
  }).join('')}</div>`;
}

/** The element book the Dex shows: the one last opened, or before any, the first with a find. */
const bookElement = () => dexEl
  || ELEMENT_CYCLE.find(el => DEX_PAGES.some(p => pageSpecies(el, p).some(sp => S.discovered[dexKey(sp)]))) || ELEMENT_CYCLE[0];

// Brief 041, widened 23 Dec 2026: every found cell for ui.js to warm at idle, the open page first, then the rest of that
// element, then the others, so no page or element tab loads as it is opened.
setDexWarmList(() => {
  const el = bookElement(), here = DEX_PAGES[bookPage];
  const pages = [here, ...DEX_PAGES.filter(p => p !== here)].map(p => pageSpecies(el, p));
  for (const other of ELEMENT_CYCLE) if (other !== el) for (const p of DEX_PAGES) pages.push(pageSpecies(other, p));
  return pages.flat().filter(sp => S.discovered[dexKey(sp)]).map(sp => bookCreature(sp, S.discovered[dexKey(sp)]));
});

const pairLabel = pair => pair.split('_').map(t => TYPES[t].label).join(' × ');
const pairIcons = pair => pair.split('_').map(t => TYPES[t].icon).join('');

function renderBook(panel) {
  const disc = S.discovered;
  const found = Object.keys(disc).length;
  if (!dexEl) dexEl = bookElement();
  const goal = currentGoal(), goalBar = goalBarHtml(); // kept answers: nothing is worked out unless the roster changed
  const key = [goalBar, found, Object.values(disc).reduce((n, e) => n + (e.count || 0), 0), Object.values(disc).reduce((n, e) => n + bestLevelOf(e), 0), dexEl].join('|');
  if (key === bookKey && panel.querySelector('#dex-strip')) return;
  bookKey = key;

  const E = ELEMENTS[dexEl];
  const foundIn = (el, page) => pageSpecies(el, page).filter(sp => disc[dexKey(sp)]).length;
  const countFor = el => DEX_PAGES.reduce((n, p) => n + foundIn(el, p), 0);

  const asCard = listCardsOn() ? ' as-card' : ''; // brief 102: found and undiscovered cells in the list card's shape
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
          ? `<div class="dex-cell found${asCard}" role="button" tabindex="0" data-key="${dexKey(sp)}" style="--rarity:${CONFIG.rarity.colors[e.rarity]}" title="${esc(name)}" aria-label="${esc(name)}"></div>`
          : `<div class="dex-cell unfound${asCard}${dexKey(sp) === goal ? ' goal' : ''}" role="button" tabindex="0" data-key="${dexKey(sp)}" title="${esc(name)}" aria-label="${esc(name)}${dexKey(sp) === goal ? ', your goal' : ''}">?</div>`;
      }
    }
    return `<div class="dex-page" data-page="${i}"><div class="dex-grid${i ? ' dex-hybrids' : ''}">${grid}</div></div>`;
  };

  if (tabHTML(panel, `
    <div class="section">
      <div class="row spread">
        <h2 style="margin:0"><i class="tw-icon" data-tab="collection"></i> Bestiary</h2>
        <span><b class="num">${found}</b> <span class="dim">/ ${DEX_TOTAL} species</span></span>
      </div>
      <div class="dex-progress"><div style="width:${(100 * found / DEX_TOTAL).toFixed(1)}%"></div></div>
      ${goalBar}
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
    ${CONFIG.ui.sharing ? `<details class="section">
      <summary style="cursor:pointer;font-weight:600">📥 Import a friend's creature</summary>
      <div class="row" style="margin-top:8px">
        <input type="text" id="import-box" placeholder="Paste a share string or link" style="flex:1;min-width:0">
        <button id="import-btn" class="primary">View</button>
      </div>
    </details>` : ''}`, true, JSON.stringify(disc))) return; // launch fixes M3: a tick keeps unchanged markup

  panel.querySelectorAll('.dex-tab').forEach(b =>
    b.addEventListener('click', () => { dexEl = b.dataset.el; renderBook(panel); }));
  if (CONFIG.ui.sharing) { // hidden for launch (CONFIG.ui.sharing)
    const doImport = () => tryImportString(panel.querySelector('#import-box').value);
    panel.querySelector('#import-btn').addEventListener('click', doImport);
    panel.querySelector('#import-box').addEventListener('keydown', e => { if (e.key === 'Enter') doImport(); });
  }

  panel.querySelector('#dex-prev').addEventListener('click', () => turnPage(-1));
  panel.querySelector('#dex-next').addEventListener('click', () => turnPage(1));
  panel.querySelectorAll('.dex-dot').forEach(d => d.addEventListener('click', () => showPage(+d.dataset.page)));
  wireDrag(panel.querySelector('#dex-viewport'), panel.querySelector('#dex-strip'));

  panel.querySelectorAll('.goal-row').forEach(b => b.addEventListener('click', () => openGoal(b.dataset.goal)));
  const strip = panel.querySelector('#dex-strip');
  const unfoundAt = ev => ev.target.closest('.dex-cell.unfound');
  strip.addEventListener('click', ev => { const cell = unfoundAt(ev); if (cell) openGoal(cell.dataset.key); });
  strip.addEventListener('keydown', ev => {
    const cell = unfoundAt(ev);
    if (cell && (ev.key === 'Enter' || ev.key === ' ')) { ev.preventDefault(); openGoal(cell.dataset.key); }
  });

  // Mount art in found cells; a tap (or Enter / Space) shows the species window.
  panel.querySelectorAll('.dex-cell.found').forEach(cell => {
    const sp = speciesOfKey(cell.dataset.key), e = disc[cell.dataset.key];
    const bc = bookCreature(sp, e);
    if (asCard) mountListCard(cell, bc, { thumb: true, meta: '', artClass: 'dex-art', className: 'dex-mini' }); // frame, rarity edge, name
    else mountArt(cell, bc, { thumb: true });
    const open = () => showBookSpecies(sp, e);
    cell.addEventListener('click', open);
    cell.addEventListener('keydown', ev => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); open(); } });
  });
  showPage(bookPage, { animate: false });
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
    if (currentTab() !== 'collection' || !document.getElementById('dex-strip')) return;
    if (!document.getElementById('modal-backdrop')?.classList.contains('hidden')) return;
    const t = e.target;
    if (t && (['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName) || t.isContentEditable)) return;
    e.preventDefault();
    turnPage(e.key === 'ArrowRight' ? 1 : -1);
  });
}

/** Brief 090: the Dex window's line under a species card: its best find (Dex records keep no stats). */
const bestMeta = (sp, e) => `${ELEMENTS[sp.element].icon}${CLASSES[sp.cls].icon} Best: <span class="sc-rarity">${esc(e.rarity)}</span> · Lv ${bestLevelOf(e)}`;

const stageMeta = (sp, s) => `${ELEMENTS[sp.element].icon}${CLASSES[sp.cls].icon} ${s.label} · Lv ${s.minLevel}`;

/** The species window for a Dex cell: a hybrid shows its family name, both bodies and its hybrid picture.
 *  Brief 090: with showcase cards on, the hybrid's picture is a card, and a base species' stage cards are small
 *  cards (an unreached stage blacked out, with its unlock hint). */
function showBookSpecies(sp, e) {
  const c = bookCreature(sp, e);
  const cards = CONFIG.cards.enabled;
  const m = openModal(`
    <div style="text-align:center">
      ${sp.pair ? '<div class="showcase-host" id="dex-showcase"></div>' : ''}
      <h2 style="margin-bottom:2px">${esc(displayName(c))}</h2>
      <div class="dim">${ELEMENTS[sp.element].icon} ${ELEMENTS[sp.element].label} ·
        ${bodyLabel(c)} · ${CLASSES[sp.cls].icon} ${CLASSES[sp.cls].label}</div>
      ${sp.pair ? `<div class="dim" style="font-size:.8rem;margin-top:3px">Hybrid: fuse ${pairLabel(sp.pair).replace(' × ', ' with ')} to make one</div>` : ''}
      ${stageCardsHtml(sp, e)}
      <div style="margin-top:8px">Best found: <span class="rarity-tag" style="--rarity:${CONFIG.rarity.colors[e.rarity]}">${esc(e.rarity)}</span>
        · Lv ${bestLevelOf(e)} · fusion depth ${e.tier}</div>
      <div class="dim" style="margin-top:4px">Seen ${e.count} time${e.count === 1 ? '' : 's'}</div>
    </div>
    <div class="row" style="justify-content:flex-end;margin-top:12px"><button id="sp-close">Close</button></div>`);
  const own = Object.values(S.creatures).find(x => dexKey(x) === dexKey(sp));
  if (sp.pair) mountShowcase(m.querySelector('#dex-showcase'), c, { meta: bestMeta(sp, e), full: true });
  else for (const s of STAGE_CARDS()) {
    const slot = m.querySelector(`.stage-card[data-stage="${s.stage}"]`);
    const stageC = { ...c, level: s.minLevel, stats: own?.stats }; // stats: one the keeper owns (Dex records keep none)
    const locked = slot.classList.contains('locked');
    if (!locked) { // ship item 5: a reached stage opens its full card; Back returns here
      const open = () => openCardView(stageC, stageMeta(sp, s), () => showBookSpecies(sp, e));
      slot.setAttribute('role', 'button');
      slot.tabIndex = 0;
      slot.onclick = open;
      slot.onkeydown = ev => { if (ev.key === 'Enter') open(); };
    }
    if (!cards) { mountArt(slot.querySelector('.stage-art'), stageC); continue; }
    // The slot keeps its .stage-card hooks; its contents become a small showcase card (the picture box keeps .stage-art).
    const host = document.createElement('div');
    slot.replaceChildren(host);
    slot.classList.add('as-card');
    mountShowcase(host, stageC, { mini: true, locked, artClass: 'stage-art',
      title: `<span class="stage-name">${s.label}${locked ? ` · Lv ${s.minLevel}` : ''}</span>`,
      hint: locked ? 'Level up by sparring to find out' : '' });
  }
  m.querySelector('#sp-close').addEventListener('click', closeModal);
}
