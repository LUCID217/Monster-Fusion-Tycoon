// ============================================================================
// ui_den.js — the Breeding Den tab: pick two parents, see cost + odds flavor,
// start the fusion, watch the timer, get the dramatic reveal.
// ============================================================================

import { CONFIG, ELEMENTS, TYPES, CLASSES, feedsTarget } from './config.js';
import { S } from './state.js';
import { fusionCost, fusionTimeSec, canFuse, startFusion, fusionOdds } from './fusion.js';
import { fusionXpRefund } from './growth.js';
import { lessonRank } from './battle.js';
import { isTrained } from './goal.js';
import { isFavourite, FAVOURITE_WHY } from './favourite.js';
import { classRecipeTableHtml, elementCycleHtml } from './ui_help.js';
import {
  registerTab, tabHTML, cardsKey, creatureCard, mountArt, levelText, showCreatureModal, fmt, esc, toast, confirmModal, renderResources, renderActiveTab, warmSoon, currentTab, COIN, ESS, REL } from './ui.js';
import { rarityColor, displayName, hybridFamily, pairOfTypes, levelOf, speciesName } from './creature.js';
import { saveGame } from './save.js';
import { breakPoint } from './ui_ads.js';
import { sfx } from './music.js';
import { liveHtml, keepTime } from './live_scene.js';
import { mirrorInRing } from './art_facing.js';
import { resolveCreatureArt } from './art.js';
import { playFusionReveal, revealEnabled, openFusionHelix, prewarmReveal, runMiniHelix, reducedMotion } from './ui_fusion_reveal.js';

registerTab('den', render);
// Back on this screen without a redraw: the clouds carry on, the helix turns again, and nobody on a stand pops in twice.
document.getElementById('tab-den')?.addEventListener('tabshown', e => {
  const p = e.currentTarget, cv = p.querySelector('.den-core');
  keepTime(p.querySelector('.den-live'));
  if (cv) turnHelix(cv);
});

// Den-local selection state (not saved — it's just UI).
let pickA = null, pickB = null;
let slotAt = 'a';        // the stand the next tapped monster goes to (tap a stand to choose it)
const standing = { a: null, b: null }; // who the last redraw showed on each stand: only a new arrival pops in
let trayAt = 0;          // how far along the tray is scrolled, kept when the chamber redraws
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

const canPick = id => !!S.creatures[id] && !isFavourite(S.creatures[id]);

/** Put two parents in the Fusion Chamber's slots, ready to review (the Bestiary goal). Never starts the fusion. */
export function planPair(aId, bId) {
  pickA = aId; pickB = bId;
}

function turnHelix(cv) {
  const a = S.creatures[pickA], b = S.creatures[pickB];
  runMiniHelix(cv, [a?.element, b?.element], { power: a && b ? 0.75 : a || b ? 0.35 : 0.12 });
}

function render(panel) {
  // A fusion in progress owns the whole stage.
  if (S.pendingFusion) return renderPending(panel);
  if (queuedReveal) startReveal();

  const roster = sortedRoster();
  // Drop stale picks (a parent may have been consumed, sold or locked as a favourite since).
  if (!canPick(pickA)) pickA = null;
  if (!canPick(pickB)) pickB = null;

  const a = pickA ? S.creatures[pickA] : null;
  const b = pickB ? S.creatures[pickB] : null;

  if (a && !b) slotAt = 'b'; else if (b && !a) slotAt = 'a';
  let costHtml = `<span class="dim">${!a && !b ? 'Tap two monsters below to pick the parents.' : 'Now pick a second monster.'}</span>`;
  let fuseBtn = '';
  if (a && b) {
    const check = canFuse(a, b);
    if (check.ok) {
      const cost = fusionCost(a, b);
      // Ship item 16e: the outcome first, then Fuse (with its cost); the full genetics wait behind one tap.
      costHtml = `${outcomeHtml(a, b)}`;
      fuseBtn = `<button id="btn-fuse" class="primary den-fuse"><span class="den-fuse-label">Fuse!</span><span class="den-fuse-cost num">${fmt(cost.coins)} ${COIN}${cost.essence ? ` + ${fmt(cost.essence)} ${ESS}` : ''} · ${Math.round(fusionTimeSec(a, b))}s</span></button>
        <details class="den-genetics"><summary class="dim">🧬 Full genetics</summary>${previewHtml(a, b)}${elementCycleHtml()}${classRecipeTableHtml()}</details>`;
    } else {
      costHtml = `<span class="bad">${check.why}</span>`;
    }
  }

  const oldTray = panel.querySelector('#den-roster');
  if (oldTray) trayAt = oldTray.scrollLeft;
  const stand = (id, c, n) => `<div class="den-slot ${c ? 'filled' : ''} ${slotAt === id ? 'active' : ''}" id="den-${id}" role="button" tabindex="0" aria-label="${c ? `Parent ${n}: ${esc(displayName(c))}. Tap to send it back` : `Parent ${n}: empty`}">
          ${c ? `<div class="den-mon"></div><div class="den-plate"><b>${esc(displayName(c))}</b><small>${levelText(c)}</small></div>`
    : `<span class="tw-egg"></span><span class="den-plate">Parent ${n}</span>`}</div>`;
  if (tabHTML(panel, `
    <div class="den-scene">
      <h2 class="den-title"><i class="tw-icon" data-tab="den"></i> Fusion Chamber</h2>
      <div class="den-stage ${a && b ? 'ready' : ''}">
        <div class="live den-live" aria-hidden="true">${liveHtml('fusion')}</div>
        ${stand('a', a, 1)}
        <div class="den-x" aria-hidden="true"><canvas class="den-core"></canvas></div>
        ${stand('b', b, 2)}
      </div>
      <div class="den-result">${costHtml}${fuseBtn ? `<div style="margin-top:10px">${fuseBtn}</div>` : ''}</div>
      <div class="den-tray">
        <div class="den-tray-head">
          <h3>Monsters <span class="dim">${roster.length}</span></h3>
          <select id="den-sort" title="Sort roster">
            ${['newest', 'level', 'tier', 'rarity', 'power'].map(k =>
              `<option value="${k}" ${sortBy === k ? 'selected' : ''}>${{ newest: 'Newest', level: 'Level', tier: 'Fusion depth', rarity: 'Rarity', power: 'Power' }[k]}</option>`).join('')}
          </select>
          <select id="den-filter" title="Filter by element">
            <option value="">All elements</option>
            ${Object.entries(ELEMENTS).map(([k, e]) =>
              `<option value="${k}" ${filterEl === k ? 'selected' : ''}>${e.icon} ${e.label}</option>`).join('')}
          </select>
        </div>
        <div class="card-grid" id="den-roster">
          ${roster.length < 2 ? '<div class="dim">You need at least two creatures. Hatch eggs in the Shop.</div>' : ''}
        </div>
      </div>
      ${a && b ? '' : `<details class="den-rules">
        <summary>📜 How fusion decides element, body and class</summary>
        ${elementCycleHtml()}
        ${classRecipeTableHtml()}
      </details>`}
    </div>`, true, `${cardsKey(roster)}|${pickA}|${pickB}|${slotAt}`)) return; // launch fixes M3: a tick keeps unchanged markup and cards

  keepTime(panel.querySelector('.den-live')); // a redraw never makes the clouds jump

  // The two stands: a monster stands on its side of the rune circle; a tap sends it back to the tray.
  for (const [id, c] of [['a', a], ['b', b]]) {
    const el = panel.querySelector(`#den-${id}`);
    if (c) {
      const mon = el.querySelector('.den-mon');
      // Parent 1 looks right and Parent 2 looks left, at the helix, whichever was picked first (Eugene, 23 Dec 2026).
      mon.classList.toggle('mirror', mirrorInRing(resolveCreatureArt(c)?.key, id === 'a' ? 'you' : 'rival'));
      mon.classList.toggle('new', standing[id] !== c.id);
      mon.addEventListener('animationend', () => mon.classList.remove('new'), { once: true });
      mountArt(mon, c);
    }
    standing[id] = c?.id ?? null;
    const tap = () => {
      slotAt = id;
      if (c) { if (id === 'a') pickA = null; else pickB = null; sfx('unpick'); } else sfx('tap');
      render(panel);
    };
    el.addEventListener('click', tap);
    el.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); tap(); } });
  }
  // The core between them: the helix, in the colours of whoever is standing there.
  turnHelix(panel.querySelector('.den-core'));

  // The tray: every monster, side by side.
  const grid = panel.querySelector('#den-roster');
  for (const c of roster) {
    grid.appendChild(creatureCard(c, {
      selected: c.id === pickA || c.id === pickB,
      onInfo: cc => showCreatureModal(cc),
      onClick: cc => {
        if (isFavourite(cc)) return toast(FAVOURITE_WHY, 'bad');
        if (cc.id === pickA) { pickA = null; slotAt = 'a'; sfx('unpick'); }
        else if (cc.id === pickB) { pickB = null; slotAt = 'b'; sfx('unpick'); }
        else {
          const second = slotAt === 'a' ? !!pickB : !!pickA; // the pair is made: the hook's next note
          if (slotAt === 'a') pickA = cc.id; else pickB = cc.id;
          sfx(second ? 'parentB' : 'parentA');
        }
        render(panel);
      },
    }));
  }
  grid.scrollLeft = trayAt;
  grid.addEventListener('wheel', e => { // a mouse wheel moves along the tray
    if (Math.abs(e.deltaY) <= Math.abs(e.deltaX) || grid.scrollWidth <= grid.clientWidth) return;
    const to = grid.scrollLeft + e.deltaY;
    if (to < 0 && grid.scrollLeft <= 0 || to > grid.scrollWidth - grid.clientWidth && grid.scrollLeft >= grid.scrollWidth - grid.clientWidth - 1) return; // at its end: the page scrolls
    e.preventDefault();
    grid.scrollLeft = to;
  }, { passive: false });

  panel.querySelector('#den-sort').addEventListener('change', e => { sortBy = e.target.value; render(panel); });
  panel.querySelector('#den-filter').addEventListener('change', e => { filterEl = e.target.value; render(panel); });

  panel.querySelector('#btn-fuse')?.addEventListener('click', () => {
    if (isTrained(a) || isTrained(b)) confirmModal(trainedWarningHtml(a, b), () => fuse(a.id, b.id), 'Fuse them');
    else fuse(a.id, b.id);
  });
}

/** Start the fusion of these two parents. startFusion() checks everything again (gone, favourite, a fusion already
 *  running, the price), so a second tap or a stale window changes nothing. */
function fuse(aId, bId) {
  if (S.pendingFusion) return;
  const elements = [S.creatures[aId]?.element, S.creatures[bId]?.element].filter(Boolean);
  prewarmReveal(elements); // the tap wakes audio and draws the glow sprites
  const res = startFusion(aId, bId);
  if (!res.ok) { toast(res.why, 'bad'); return renderActiveTab(); }
  pickA = pickB = null; slotAt = 'a'; trayAt = 0;
  sfx('fuse');
  toast('The Fusion Chamber begins to glow… 🔮', '', { low: true });
  saveGame(); renderResources(); renderActiveTab();
  openFusionHelix(elements); // full-screen helix; a tap after 2.5 s returns here
}

/** What a trained pair loses, exactly: both parents, their levels and lessons, and the XP that reaches the pool. */
export function trainedWarningHtml(a, b) {
  const xp = fusionXpRefund(a, b);
  const parent = c => {
    const n = lessonRank(c);
    return `<li><b>${esc(displayName(c))}</b> · Lv ${levelOf(c) ?? 1}${n ? ` · ${n} lesson${n === 1 ? '' : 's'}` : ''}</li>`;
  };
  return `<div id="fuse-warning">Both parents are gone for good:
    <ul class="fuse-lost">${parent(a)}${parent(b)}</ul>
    <div>The child starts at <b>level 1</b>.${lessonRank(a) || lessonRank(b) ? ' Their lessons end with them.' : ''}</div>
    <div>${xp > 0 ? `<b class="num">${fmt(xp)} XP</b> goes to your XP pool.` : 'No XP goes to your XP pool.'}</div></div>`;
}

/**
 * Ship item 16e: what the fusion will make, in the order a keeper decides by: the species name (certain for a cross-body
 * hybrid, the most likely one otherwise), what is guaranteed (hybrid family or body, and class), each element's chance
 * with the mutation chance, the chance of rare or better, and that both parents are consumed. Every number is read from
 * fusionOdds(), the one odds source the roll uses; element chances are after mutation, so the line adds up to 100%.
 */
export function outcomeHtml(a, b) {
  const R = CONFIG.rarity;
  const o = fusionOdds(a, b);
  const pct = p => `${Math.round(p * 100)}%`;
  const top = odds => Object.entries(odds).sort((x, y) => y[1] - x[1])[0][0];
  const k = CLASSES[o.cls];
  const family = Object.keys(o.typeOdds).length > 1 ? hybridFamily(pairOfTypes(a.type, b.type)) : null;
  const sureType = Object.keys(o.typeOdds).length === 1 ? Object.keys(o.typeOdds)[0] : null;
  const likelyEl = top(o.elementOdds);
  const certainEl = Object.keys(o.elementOdds).length === 1 && o.mutationChance === 0;
  const name = family ? `${family} ${k.label}` : speciesName({ element: likelyEl, type: sureType || top(o.typeOdds), cls: o.cls });
  const named = family || certainEl;
  const sure = family ? `${esc(family)} family` : sureType ? `${TYPES[sureType].icon} ${TYPES[sureType].label} body` : '';
  const els = Object.entries(o.elementOdds).map(([el, p]) => `${ELEMENTS[el].icon} ${ELEMENTS[el].label} <b class="num">${pct(p * (1 - o.mutationChance))}</b>`).join(' · ');
  const rareAt = R.order.indexOf('rare');
  const rarePlus = R.order.reduce((t, r, i) => t + (i >= rareAt ? (o.rarityOdds[r] || 0) : 0), 0);
  return `<div class="den-outcome">
    <div class="do-name">${named ? '' : '<span class="dim">Likely</span> '}<b>${esc(name)}</b></div>
    <div class="do-sure">Guaranteed: ${sure ? `${sure} · ` : ''}${k.icon} ${k.label}</div>
    <div class="do-els">${els}${o.mutationChance > 0 ? ` · ✨ mutation <b class="num">${pct(o.mutationChance)}</b>` : ''}</div>
    <div class="do-rare">Rare or better: <b class="num">${pct(rarePlus)}</b></div>
    <div class="do-warn">⚠️ Both parents are consumed.</div>
  </div>`;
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
      .map(r => `<span>${r} ${pct(o.rarityOdds[r])}</span>`).join(' / ')}</div>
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
    const mini = live.querySelector('.fusion-helix-mini');
    if (mini && !mini.dataset.running && !reducedMotion()) runMiniHelix(mini, [p.parentSnapshotA.element, p.parentSnapshotB.element]); // back on this tab
    return;
  }
  panel.innerHTML = `
    <div class="den-scene fusing"><div class="section fusion-progress" data-seed="${esc(String(p.childSeed))}">
      <h2>🔮 Fusion in progress…</h2>
      <div class="dim">${esc(displayName(p.parentSnapshotA))} × ${esc(displayName(p.parentSnapshotB))}</div>
      ${revealEnabled() ? '<canvas class="fusion-helix-mini" aria-hidden="true"></canvas>' : ''}
      <div class="fusion-bar"><div style="width:${pct.toFixed(1)}%"></div></div>
      <div class="num dim fusion-left">${Math.ceil(remaining / 1000)}s remaining</div>
    </div></div>`;
  const cv = panel.querySelector('.fusion-helix-mini');
  if (cv) runMiniHelix(cv, [p.parentSnapshotA.element, p.parentSnapshotB.element]);
  // main.js's tick calls tryResolveFusion(); reveal happens on next render.
}

/** True while a newborn waits for its reveal: nothing else may say who it is yet. */
export function revealWaiting() { return queuedReveal !== null; }

/** The payoff for the queued newborn (the child already exists and is saved). */
function startReveal() {
  const q = queuedReveal; queuedReveal = null;
  const c = q && S.creatures[q.id];
  if (c) playFusionReveal(c, { isNew: q.isNew }).then(closed => { if (closed) breakPoint('fusion'); }); // ADR 0020: a natural break
}

/** Called from the main loop when a fusion resolves, so any tab can toast it. */
export function onFusionResolved(child, isNewSpecies) {
  warmSoon(); // brief 041: the newborn's card on every screen is ready at the next idle moment
  if (revealEnabled()) { // the big reveal shows who it is: the toast never spoils it
    queuedReveal = { id: child.id, isNew: !!isNewSpecies };
    if (currentTab() === 'den') return startReveal();
    return toast('🧬 Your fusion is ready! Open the <b>Fusion Chamber</b> to meet it.', 'gold', { low: true, still: () => !!queuedReveal });
  }
  toast(`🧬 <b style="color:${rarityColor(child)}">${esc(displayName(child))}</b> is born!` +
    (isNewSpecies ? ' <span class="gold">✦ New species discovered!</span>' : ''), 'gold');
}
