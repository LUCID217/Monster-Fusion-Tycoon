// ============================================================================
// ui_collection.js — the Collection tab: the open-ended discovery log.
// Every species signature ever created/hatched/imported is remembered here,
// even after the creature itself is gone. Art regenerates deterministically
// from the stored seed + traits.
// ============================================================================

import { CONFIG, ELEMENTS, ELEMENT_CYCLE, TYPE_KEYS, TYPES, CLASS_KEYS, CLASSES } from './config.js';
import { S } from './state.js';
import { registerTab, mountArt, esc, openModal, closeModal, setDexWarmList } from './ui.js';
import { tryImportString } from './ui_share.js';
import { speciesName, speciesSignature } from './creature.js';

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
  const el = dexElement();
  return ALL_SPECIES.filter(sp => sp.element === el && isFound(sp)).map(sp => dexCreature(sp, S.discovered[speciesSignature(sp)]));
});

function render(panel) {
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
