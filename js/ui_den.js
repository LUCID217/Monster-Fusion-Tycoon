// ============================================================================
// ui_den.js — the Breeding Den tab: pick two parents, see cost + odds flavor,
// start the fusion, watch the timer, get the dramatic reveal.
// ============================================================================

import { CONFIG, ELEMENTS, TYPES, CLASSES, feedsTarget } from './config.js';
import { S } from './state.js';
import { fusionCost, fusionTimeSec, canFuse, startFusion, fusionOdds } from './fusion.js';
import { classRecipeTableHtml, elementCycleHtml } from './ui_help.js';
import {
  registerTab, creatureCard, mountArt, fmt, esc, toast, renderResources, warmSoon, levelText, depthText, currentTab,
} from './ui.js';
import { rarityColor, displayName, hybridFamily, pairOfTypes, levelOf } from './creature.js';
import { saveGame } from './save.js';
import { playFusionReveal, revealEnabled, revealOpen, prewarmReveal, runMiniHelix } from './ui_fusion_reveal.js';

registerTab('den', render);

// Den-local selection state (not saved — it's just UI).
let pickA = null, pickB = null;
let lastRevealId = null; // creature id to show a one-time reveal animation for
let revealStartedAt = 0;  // when that reveal began (the den re-renders every tick)
let queuedReveal = null; // { id, isNew }: a fusion that resolved off the den plays its reveal when the den opens
let sortBy = 'newest';   // roster sort: newest | level | tier | rarity | power
let filterEl = '';       // roster element filter ('' = all)

const RARITY_ORDER = CONFIG.rarity.order;

function sortedRoster() {
  let list = Object.values(S.creatures);
  if (filterEl) list = list.filter(c => c.element === filterEl);
  const cmp = {
    newest: (a, b) => b.bornAt - a.bornAt,
    level: (a, b) => (levelOf(b) ?? 1) - (levelOf(a) ?? 1),
    tier: (a, b) => b.tier - a.tier,
    rarity: (a, b) => RARITY_ORDER.indexOf(b.rarity) - RARITY_ORDER.indexOf(a.rarity),
    power: (a, b) => b.stats.power - a.stats.power,
  }[sortBy];
  return list.sort(cmp);
}

function render(panel) {
  // A fusion in progress owns the whole stage.
  if (S.pendingFusion) return renderPending(panel);
  if (queuedReveal) startReveal();

  const roster = sortedRoster();
  // Drop stale picks (parent may have been consumed/released).
  if (pickA && !S.creatures[pickA]) pickA = null;
  if (pickB && !S.creatures[pickB]) pickB = null;

  const a = pickA ? S.creatures[pickA] : null;
  const b = pickB ? S.creatures[pickB] : null;

  let costHtml = `<span class="dim">${!a && !b ? 'Tap two creatures below to pick the parents.'
    : 'Now pick a second creature.'} Tap a parent again to remove it.</span>`;
  let fuseBtn = '';
  if (a && b) {
    const check = canFuse(a, b);
    if (check.ok) {
      const cost = fusionCost(a, b);
      costHtml = `<div class="cost">Cost <b class="gold num">${fmt(cost.coins)}</b> 🪙 +
        <b class="num" style="color:var(--essence)">${fmt(cost.essence)}</b> 💠 · ⏱️ ${Math.round(fusionTimeSec(a, b))}s</div>
        ${previewHtml(a, b)}
        <div class="bad" style="margin-top:6px;font-size:.8rem">⚠️ Both parents are used up.</div>`;
      fuseBtn = `<button id="btn-fuse" class="primary">🧬 Fuse!</button>`;
    } else {
      costHtml = `<span class="bad">${check.why}</span>`;
    }
  }

  panel.innerHTML = `
    ${lastRevealId && S.creatures[lastRevealId] ? revealHtml(S.creatures[lastRevealId]) : ''}
    <div class="section">
      <h2>🧬 Fusion Chamber</h2>
      <div class="den-stage">
        <div class="den-slot ${a ? 'filled' : ''}" id="den-a">${a ? '' : '<span style="font-size:1.6rem">🥚</span>Parent 1'}</div>
        <div class="den-x">+</div>
        <div class="den-slot ${b ? 'filled' : ''}" id="den-b">${b ? '' : '<span style="font-size:1.6rem">🥚</span>Parent 2'}</div>
      </div>
      <div class="den-result">${costHtml}${fuseBtn ? `<div style="margin-top:10px">${fuseBtn}</div>` : ''}</div>
      <details class="den-rules" style="margin-top:10px">
        <summary class="dim" style="cursor:pointer">📜 How fusion decides element, body and class</summary>
        ${elementCycleHtml()}
        ${classRecipeTableHtml()}
      </details>
    </div>
    <div class="section">
      <div class="row spread">
        <h3 style="margin:0">Your creatures <span class="dim">(${roster.length})</span></h3>
        <div class="row">
          <select id="den-sort" title="Sort roster">
            ${['newest', 'level', 'tier', 'rarity', 'power'].map(k =>
              `<option value="${k}" ${sortBy === k ? 'selected' : ''}>Sort: ${k === 'tier' ? 'fusion depth' : k}</option>`).join('')}
          </select>
          <select id="den-filter" title="Filter by element">
            <option value="">All elements</option>
            ${Object.entries(ELEMENTS).map(([k, e]) =>
              `<option value="${k}" ${filterEl === k ? 'selected' : ''}>${e.icon} ${e.label}</option>`).join('')}
          </select>
        </div>
      </div>
      <div class="card-grid" id="den-roster" style="margin-top:10px">
        ${roster.length < 2 ? '<div class="dim">You need at least two creatures. Hatch eggs in the Shop.</div>' : ''}
      </div>
    </div>`;

  // Selected parents in the stage slots.
  if (a) panel.querySelector('#den-a').appendChild(creatureCard(a, { onClick: () => { pickA = null; render(panel); } }));
  if (b) panel.querySelector('#den-b').appendChild(creatureCard(b, { onClick: () => { pickB = null; render(panel); } }));

  // Roster picker.
  const grid = panel.querySelector('#den-roster');
  for (const c of roster) {
    grid.appendChild(creatureCard(c, {
      selected: c.id === pickA || c.id === pickB,
      onClick: cc => {
        if (cc.id === pickA) pickA = null;
        else if (cc.id === pickB) pickB = null;
        else if (!pickA) pickA = cc.id;
        else if (!pickB) pickB = cc.id;
        else pickB = cc.id; // both full: replace B
        render(panel);
      },
    }));
  }

  panel.querySelector('#den-sort').addEventListener('change', e => { sortBy = e.target.value; render(panel); });
  panel.querySelector('#den-filter').addEventListener('change', e => { filterEl = e.target.value; render(panel); });

  panel.querySelector('#btn-fuse')?.addEventListener('click', () => {
    prewarmReveal([a?.element, b?.element].filter(Boolean)); // the tap wakes audio and draws the glow sprites
    const res = startFusion(pickA, pickB);
    if (!res.ok) return toast(res.why, 'bad');
    pickA = pickB = null;
    lastRevealId = null;
    toast('The Fusion Chamber begins to glow… 🔮');
    saveGame(); renderResources(); render(panel);
  });
}

/**
 * Deterministic pre-fusion intel, axis by axis — read straight from
 * fusionOdds(), the same numbers computeChild rolls against. Shows what CAN
 * happen without spoiling what WILL (the sealed seed decides that).
 */
export function previewHtml(a, b) {
  const R = CONFIG.rarity;
  const o = fusionOdds(a, b);
  const tier = Math.min(CONFIG.fusion.maxTier, Math.max(a.tier, b.tier) + 1);
  const pct = p => `${Math.round(p * 100)}%`;
  const el = k => `${ELEMENTS[k]?.icon || '❓'} ${ELEMENTS[k]?.label || k}`;
  const ty = k => `${TYPES[k]?.icon || ''} ${TYPES[k]?.label || k}`;
  const elOdds = Object.entries(o.elementOdds).map(([k, p]) => `${el(k)} ${pct(p)}`).join(' / ');
  const elLine = {
    same: `Same element: stays ${el(a.element)}`,
    feeds: `${el(feedsTarget(a.element) === b.element ? a.element : b.element)} feeds ${el(Object.keys(o.elementOdds)[0])} → child is ${el(Object.keys(o.elementOdds)[0])}, stats ×${o.statMult.toFixed(2)}`,
    volatile: `<span class="gold">⚡ Volatile!</span> ${elOdds} · stats ×${o.statMult.toFixed(2)}`,
    other: `Weighted dice: ${elOdds}`,
  }[o.bond];
  const typeLine = Object.keys(o.typeOdds).length === 1
    ? `Same body: stays ${ty(a.type)}`
    : Object.entries(o.typeOdds).map(([k, p]) => `${ty(k)} ${pct(p)}`).join(' / ') + ' <span class="dim">(rarer parent favoured)</span>';
  const k = CLASSES[o.cls];
  const family = hybridFamily(pairOfTypes(a.type, b.type)); // brief 029: the name follows the hybrid art
  return `<div class="den-preview">
    <div><b>Element</b> · ${elLine} <span class="dim">(${pct(o.mutationChance)} mutation)</span></div>
    <div><b>Body</b> · ${typeLine}</div>
    ${family ? `<div><b>Hybrid</b> · a ${family}, whatever body it takes</div>` : ''}
    <div><b>Class</b> · ${k.icon} ${k.label} <span class="dim">(${k.role})</span></div>
    <div><b>Fusion depth</b> ${tier} · <b>Rarity</b> ${R.order.filter(r => o.rarityOdds[r] > 0.0005)
      .map(r => `<span style="color:${R.colors[r]}">${r} ${pct(o.rarityOdds[r])}</span>`).join(' / ')}</div>
  </div>`;
}

function renderPending(panel) {
  const p = S.pendingFusion;
  // startedAt is persisted by startFusion; fall back for saves from before it was.
  const total = p.resolveAt - (p.startedAt ?? (p.startedAt = Date.now()));
  const remaining = Math.max(0, p.resolveAt - Date.now());
  const pct = total > 0 ? 100 * (1 - remaining / total) : 100;
  // The den re-renders every tick: update the brewing screen in place so its helix keeps spinning.
  const live = panel.querySelector('.fusion-progress[data-seed]');
  if (live && live.dataset.seed === String(p.childSeed)) {
    live.querySelector('.fusion-bar > div').style.width = `${pct.toFixed(1)}%`;
    live.querySelector('.fusion-left').textContent = `${Math.ceil(remaining / 1000)}s remaining`;
    return;
  }
  panel.innerHTML = `
    <div class="section fusion-progress" data-seed="${esc(String(p.childSeed))}">
      <h2>🔮 Fusion in progress…</h2>
      <div class="dim">${esc(displayName(p.parentSnapshotA))} × ${esc(displayName(p.parentSnapshotB))}</div>
      ${revealEnabled() ? '<canvas class="fusion-helix-mini" aria-hidden="true"></canvas>' : ''}
      <div class="fusion-bar"><div style="width:${pct.toFixed(1)}%"></div></div>
      <div class="num dim fusion-left">${Math.ceil(remaining / 1000)}s remaining</div>
    </div>`;
  const cv = panel.querySelector('.fusion-helix-mini');
  if (cv) runMiniHelix(cv, [p.parentSnapshotA.element, p.parentSnapshotB.element]);
  // main.js's tick calls tryResolveFusion(); reveal happens on next render.
}

/** Play the big fusion reveal for the queued newborn (the child already exists and is saved). */
function startReveal() {
  const q = queuedReveal; queuedReveal = null;
  const c = q && S.creatures[q.id];
  if (!c || revealOpen()) return;
  playFusionReveal(c, { isNew: q.isNew }).then(() => { revealStartedAt = Date.now(); });
}

/** First render after a fusion resolves shows the newborn full-width. */
function revealHtml(c) {
  // The den re-renders every tick, which would restart a CSS animation each time.
  // Resume it at the elapsed offset instead, and stop after CONFIG.ui.revealPops pops.
  const { revealPops, revealPopMs } = CONFIG.ui;
  const elapsed = Date.now() - revealStartedAt;
  const popping = elapsed < revealPops * revealPopMs;
  const animStyle = popping
    ? `animation-duration:${revealPopMs}ms;animation-iteration-count:${revealPops};animation-delay:-${elapsed}ms;` : '';
  return `
    <div class="section${popping ? ' reveal' : ''}" style="${animStyle}text-align:center;border-color:${rarityColor(c)}">
      <div class="dim">A new creature emerges!</div>
      <div class="art-big" id="reveal-art" style="width:120px;height:120px;margin:6px auto"></div>
      <h2 style="color:${rarityColor(c)}">${esc(displayName(c))}</h2>
      <div class="dim">${levelText(c)} · ${c.rarity} · ${depthText(c)}${c.mutated ? ' · <span class="gold">⚡ unexpected mutation!</span>'
        : c.bond === 'feeds' ? ' · 🌱 a nurtured birth' : c.bond === 'volatile' ? ' · ⚡ born of a volatile pairing' : ''}</div>
    </div>`;
}

/** Called from the main loop when a fusion resolves, so any tab can toast it. */
export function onFusionResolved(child, isNewSpecies) {
  lastRevealId = child.id;
  revealStartedAt = Date.now();
  warmSoon(); // brief 041: the newborn's card on every screen is ready at the next idle moment
  if (revealEnabled()) { // the big reveal shows who it is: the toast never spoils it
    queuedReveal = { id: child.id, isNew: !!isNewSpecies };
    if (currentTab() === 'den') return startReveal();
    return toast('🧬 Your fusion is ready! Open the <b>Fusion Chamber</b> to meet it.', 'gold');
  }
  toast(`🧬 <b style="color:${rarityColor(child)}">${esc(displayName(child))}</b> is born!` +
    (isNewSpecies ? ' <span class="gold">✦ New species discovered!</span>' : ''), 'gold');
}

// Post-reveal art mount happens after render; watch for the container.
const observer = new MutationObserver(() => {
  const el = document.getElementById('reveal-art');
  if (el && lastRevealId && S.creatures[lastRevealId] && !el.dataset.mounted) {
    el.dataset.mounted = '1';
    mountArt(el, S.creatures[lastRevealId]);
  }
});
observer.observe(document.body, { childList: true, subtree: true });
