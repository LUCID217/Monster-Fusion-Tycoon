// ============================================================================
// ui_menagerie.js — the Menagerie tab: habitats with their residents,
// collect button, per-second balance sheet, habitat upgrades/expansion,
// and the reserve pen for unplaced creatures.
// ============================================================================

import { CONFIG, ELEMENTS } from './config.js';
import { S, creaturesInHabitat, reserveCreatures, habitatCapacity } from './state.js';
import {
  totalPerSec, collectRevenue, upgradeCost, upgradeHabitat, addDecoration,
  placeCreature, buyHabitat, nextHabitatCost,
  themedExhibitElement, sellValue, sellCreature, rebiomeCost, rebiomeHabitat,
  moneyIssueOf, isSanctuary, perMin, chestsTotal, habitatPerSec, habitatHappiness, chestCap, chestFields,
  keeperNextCost, keeperUnlocked, buyKeeper, canTend, tendHabitat, collectHabitat, BAND_LABEL,
} from './economy.js';
import {
  registerTab, tabHTML, tabUnchanged, cardsKey, creatureCard, fmt, fmtSigned, esc, toast, switchTab, openModal,
  showCreatureModal, closeModal, confirmModal, renderResources, renderActiveTab, COIN, ESS, REL } from './ui.js';
import { saveGame } from './save.js';
import { trainerPresent } from './trainers.js';
import { KEEPER_ART } from './world_art.js';
import { openTrainer } from './ui_trainers.js';
import { allowanceText, spanText } from './limits.js';
import { chestBurst, tapShield } from './ui_burst.js';
import { artImage } from './art.js';
import { showShareModal } from './ui_share.js';
import { displayName } from './creature.js';
import { feedCandidates, safeDuplicates, feedDuplicate, feedProgress, cantFeed, canStillClimb, nextRarity } from './feeding.js';
import { homeShown, homeOn, mountHome, homeHabitatId, setHomeHabitat } from './ui_home.js';
import { islandsOn, mountIslands, currentHabitatId, setCurrentHabitat, showIslandDetail } from './ui_islands.js';
import {
  worldOn, menagerieView, setMenagerieView, mountWorld, habitatsByZone, zoneOfBiome, currentZone, setCurrentZone, ZONE_INFO,
  showZonePanel,
} from './ui_world.js';

registerTab('menagerie', render);

// Economy v14 (checklist 11): the "While you were away" report, shown at the top of the Menagerie until closed.
// Kept in memory only (never saved): it describes this page load's return.
let awayReport = null;
export function setAwayReport(rep) { awayReport = rep; }

function awayHtml() {
  if (!awayReport) return '';
  const r = awayReport, E = CONFIG.economy;
  const counted = r.away > r.seconds ? ` (${spanText(r.seconds * 1000)} counted)` : '';
  const full = r.full.length ? `<div class="good" style="font-size:.8rem">Full: ${r.full.map(esc).join(', ')}. A full chest stops filling until you collect.</div>` : '';
  // What waits for the keeper's tap now (report 126 E2: the Keeper never banks what came in while away).
  const waiting = S.habitatOrder.map(hid => S.habitats[hid]).filter(h => h && Math.floor(h.pool) >= 1);
  const total = waiting.reduce((n, h) => n + Math.floor(h.pool), 0);
  const list = waiting.length ? `<div class="away-list num" style="font-size:.8rem;margin-top:4px">${waiting.map(h =>
    `<div class="row spread"><span>🧰 ${esc(h.name)}</span><b class="gold">${fmt(Math.floor(h.pool))}</b></div>`).join('')}</div>` : '';
  return `<div class="section away-panel" id="away-panel">
    <h3 style="margin:0 0 4px">⏳ While you were away${r.away ? ` · ${spanText(r.away * 1000)}` : ''}${counted}</h3>
    <div><b class="gold num">+${fmt(Math.floor(r.earned))}</b> ${COIN} went into your island chests.</div>
    ${full}${list}
    <div class="dim" style="font-size:.78rem;margin-top:4px">Away time fills chests only: up to one full chest per island, and at most
      ${spanText(E.offlineCapSeconds * 1000)} counted. It waits in the chests for your tap; Keepers only bank what comes in while you play.</div>
    <div class="row" style="justify-content:flex-end;gap:6px;margin-top:6px">
      <button id="away-ok" class="ghost">Later</button>
      ${total >= 1 ? `<button id="away-collect" class="primary">🧰 Collect all ${fmt(total)}</button>` : ''}
    </div>
  </div>`;
}

function render(panel) {
  const { revenue, maintenance, net } = totalPerSec();
  const H = CONFIG.habitats;
  const canExpand = S.habitatOrder.length < H.maxHabitats;
  const reserve = reserveCreatures();
  let keptGrid = null; // the reserve cards already on the page, when none of them changed

  // Ship item 17: the home screen is one habitat full screen with its own floating Collect; the away report, the
  // guide and the Advisor wait below it.
  const home = homeShown();
  // 1. Earnings first: the one button a player taps most (collects every island's chest).
  const inChests = Math.floor(chestsTotal());
  let html = home ? '' : awayHtml() + `
    <div class="section earn-hero">
      <div class="earn-rate">
        <div class="dim">Earning</div>
        <div class="big num ${net >= 0 ? 'good' : 'bad'}">${net >= 0 ? '+' : '−'}${Math.abs(perMin(net))}<span class="dim" style="font-size:.85rem"> ${COIN}/min</span></div>
        ${maintenance > 0 ? `<div class="dim num" style="font-size:.76rem">earns ${perMin(revenue)} · eats ${perMin(maintenance)} (from chests)</div>` : ''}
        <div class="dim limit-line" data-limit="collectEssence">${ESS} from Collect: ${allowanceText('collectEssence')}</div>
      </div>
      <button id="btn-collect" class="primary" ${inChests < 1 ? 'disabled' : ''}>
        ${COIN} Collect ${fmt(inChests)}
      </button>
    </div>`;

  // 2. Next step coaching: teaches the loop in context instead of a rulebook.
  let lead = guideHtml(reserve);

  // 3. Keeper's Advisor: name every creature that's costing money, and why.
  const issues = Object.values(S.creatures)
    .map(c => ({ c, why: moneyIssueOf(c) }))
    .filter(x => x.why);
  if (issues.length) {
    lead += `
    <div class="section warn-box">
      <h3 style="margin-bottom:4px">🩺 Keeper's Advisor: you're losing coins</h3>
      ${issues.slice(0, 3).map(({ c, why }) =>
        `<div class="wline"><b>${esc(displayName(c))}</b> ${why}</div>`).join('')}
      ${issues.length > 3 ? `<div class="dim" style="font-size:.8rem">…and ${issues.length - 3} more.</div>` : ''}
      <div class="dim" style="font-size:.76rem;margin-top:4px">Tap a creature for its full breakdown.</div>
    </div>`;
  }

  // 4. Habitats: creatures first, settings behind "Manage". Brief 092: with islands on, the islands sit here
  // (a stage that persists across ticks) and only the middle island's habitat is shown, as its detail.
  // World island (17 Dec 2026): the whole menagerie as one island with five element zones; the open zone's
  // habitats are shown below it. The keeper's List toggle (kept outside the save) gives the old list.
  const world = !home && worldOn() && menagerieView() !== 'list';
  const islands = !home && !worldOn() && islandsOn();
  const backHome = !home && homeOn() && S.habitatOrder.length ? `<div class="home-bar"><button id="home-back" class="primary">🏡 Home</button></div>` : '';
  const top = home ? '' : backHome + html + lead;
  html = home ? awayHtml() + lead : '';
  const zone = world ? currentZone() : null;
  const shown = home ? [homeHabitatId()] : world ? habitatsByZone()[zone] : islands ? [currentHabitatId()].filter(Boolean) : S.habitatOrder;
  if (world) html += zonePanelHtml(zone);
  else if (worldOn()) html += `<div class="row spread wld-listbar"><h3 style="margin:0">🏠 Habitats</h3><button id="wld-island" class="ghost">🏝️ Island</button></div>`;
  for (const hid of shown) html += habitatHtml(S.habitats[hid], islands);

  // 5. Expansion: right under the habitats so it's easy to find.
  html += `
    <details class="section" id="expand-box">
      <summary style="cursor:pointer;font-weight:600">🏗️ Build a new habitat
        ${canExpand ? `<span class="dim">— <b class="gold num">${fmt(nextHabitatCost())}</b> ${COIN}</span>` : '<span class="dim">— maximum reached</span>'}</summary>
      ${canExpand ? `<div class="dim" style="font-size:.8rem;margin-top:6px">Meadows are free to run. Element habitats earn more from matching creatures but charge upkeep.</div>
      <div class="biome-pick" id="biome-buttons">
        ${CONFIG.habitats.biomes.map(b =>
          `<button data-biome="${b}">${ELEMENTS[b]?.icon || '🌾'} ${biomeLabel(b)}</button>`).join('')}
      </div>` : ''}
    </details>`;

  // 6. Reserve pen (only when it has someone in it).
  if (reserve.length) {
    html += `
    <div class="section">
      <div class="row spread">
        <h3 style="margin:0">🎒 Reserve pen <span class="dim">(${reserve.length})</span></h3>
        <button id="btn-autoplace" class="primary" title="Fill open habitat slots, matching elements first">🪄 Auto-place</button>
      </div>
      <div class="dim" style="font-size:.8rem;margin:4px 0 8px">Creatures here earn nothing and eat nothing.</div>
      <div class="card-grid" id="reserve-grid"></div>
    </div>`;
  }

  if (islands || world || home) {
    // The stage is kept, never rebuilt by the tick: only the parts above and below it are.
    const hostId = home ? 'home-host' : world ? 'wld-host' : 'isl-host';
    let topEl = panel.querySelector(':scope > #hab-top'), botEl = panel.querySelector(':scope > #hab-bottom');
    if (!topEl || !botEl || !panel.querySelector(`:scope > #${hostId}`)) {
      panel.innerHTML = `<div id="hab-top"></div><div id="${hostId}"></div><div id="hab-bottom"></div>`;
      topEl = panel.querySelector('#hab-top'); botEl = panel.querySelector('#hab-bottom');
    }
    // Launch fixes M3: on a tick, unchanged markup is kept and numbers are patched in place (ui.js tabHTML); the
    // stage below is signature-checked by mountWorld/mountIslands as before.
    // The creature cards are added after the markup (wireHabitat, the reserve grid), so their data is a key of its own.
    const cardKey = cardKeyOf(shown, reserve);
    const same = cardKey === lastCardKey && tabUnchanged([[topEl, top], [botEl, html]]);
    lastCardKey = cardKey;
    if (!same) tabHTML(topEl, top, false);
    if (home) {
      mountHome(panel.querySelector('#home-host'), {
        onCreature: openCreature,
        onManage: openManage,
        onCollect: e => collectTap(e, panel),
        onWorld: () => { setMenagerieView('island'); renderActiveTab(); window.scrollTo(0, 0); },
        onChange: renderActiveTab,
        onTrainer: openTrainer,
        onBuild: () => { const x = panel.querySelector('#expand-box'); if (x) { x.open = true; x.scrollIntoView({ block: 'center' }); } },
      });
    } else if (world) {
      mountWorld(panel.querySelector('#wld-host'), {
        onZone: () => { renderActiveTab(); showZonePanel(panel.querySelector('#wld-zone-panel')); },
        onCreature: openCreature,
        onList: () => { setMenagerieView('list'); renderActiveTab(); },
      });
    } else {
      mountIslands(panel.querySelector('#isl-host'), {
        onOpen: () => { renderActiveTab(); showIslandDetail(); },
        onCreature: openCreature,
        onChange: renderActiveTab,
      });
    }
    if (same) return;
    // Collect and an island swipe change nothing in the reserve: its cards move over as they are, not rebuilt.
    const reserveKey = `${JSON.stringify(CONFIG.cards)}|${cardsKey(reserve)}`;
    if (reserveKey === lastReserve.key && reserve.every((c, i) => c === lastReserve.list[i])) keptGrid = botEl.querySelector('#reserve-grid');
    lastReserve = { key: reserveKey, list: reserve };
    tabHTML(botEl, html, false);
  } else {
    const cardKey = cardKeyOf(shown, reserve), keep = cardKey === lastCardKey;
    lastCardKey = cardKey;
    if (tabHTML(panel, top + html, keep)) return; // open <details> survive the tick via renderActiveTab()
  }

  panel.querySelector('#away-ok')?.addEventListener('click', () => { awayReport = null; render(panel); });
  panel.querySelector('#away-collect')?.addEventListener('click', e => {
    const btn = e.currentTarget;
    if (btn.disabled) return;
    btn.disabled = true; tapShield(e); // pays once; a quick second tap lands nowhere
    const got = collectRevenue();
    if (got > 0) { chestBurst(btn, got, { big: true }); toast(`Collected <b class="gold">${fmt(got)}</b> ${COIN}`, 'gold', { low: true }); }
    awayReport = null; renderResources(); render(panel);
  });

  // -- wire: collect (the home screen's own Collect is wired by ui_home.js through onCollect)
  panel.querySelector('.earn-hero #btn-collect')?.addEventListener('click', e => collectTap(e, panel));
  panel.querySelector('#home-back')?.addEventListener('click', () => { setMenagerieView('home'); renderActiveTab(); window.scrollTo(0, 0); });

  // -- wire: guide strip
  panel.querySelector('#guide-go')?.addEventListener('click', e => {
    const to = e.currentTarget.dataset.go;
    if (to === 'autoplace') return autoPlace(panel);
    if (to === 'expand') { panel.querySelector('#expand-box').open = true; panel.querySelector('#expand-box').scrollIntoView({ behavior: 'smooth' }); return; }
    switchTab(to);
  });

  // -- wire: habitats
  for (const hid of shown) wireHabitat(panel, S.habitats[hid]);
  panel.querySelector('#wld-island')?.addEventListener('click', () => { setMenagerieView('island'); renderActiveTab(); });
  panel.querySelector('#wld-build')?.addEventListener('click', e => buildIn(panel, e.currentTarget.dataset.biome));
  panel.querySelector('#wld-trainer')?.addEventListener('click', e => openTrainer(e.currentTarget.dataset.trainer));

  // -- wire: expansion
  panel.querySelector('#biome-buttons')?.querySelectorAll('button').forEach(btn =>
    btn.addEventListener('click', () => buildIn(panel, btn.dataset.biome)));

  panel.querySelector('#btn-autoplace')?.addEventListener('click', () => autoPlace(panel));

  // -- wire: reserve creatures
  const grid = panel.querySelector('#reserve-grid');
  if (grid && keptGrid) grid.replaceWith(keptGrid);
  else if (grid) for (const c of reserve) grid.appendChild(creatureCard(c, { showNet: true, list: true, onClick: openCreature }));
}

/** Collect every island's chest (the hero's Collect and the home screen's floating one). */
function collectTap(e, panel) {
  const btn = e.currentTarget;
  if (btn.disabled) return;
  btn.disabled = true; tapShield(e); // pays once
  const ess0 = S.resources.essence;
  const got = collectRevenue();
  if (got > 0) chestBurst(btn, got, { big: true });
  const ess = S.resources.essence - ess0; // 0 once the 4-hour collectEssence allowance is used (brief 076)
  if (got > 0) toast(`Collected <b class="gold">${fmt(got)}</b> ${COIN}${ess > 0 ? ` (+${ess} ${ESS})` : ''}`, 'gold', { low: true });
  renderResources(); render(panel);
}

// Launch fixes M3: what the creature cards on this screen show (each creature's data and its net per minute). A tick
// keeps the screen only while this is unchanged.
let lastCardKey = '';
let lastReserve = { key: null, list: [] };
function cardKeyOf(hids, reserve) {
  return cardsKey([...hids.flatMap(hid => creaturesInHabitat(hid)), ...reserve]);
}

/** Build a habitat of `biome` (the expansion box, or a locked zone's panel); its zone opens. */
function buildIn(panel, biome) {
  const res = buyHabitat(biome);
  if (!res.ok) return toast(res.why, 'bad');
  toast(`Built <b>${esc(res.habitat.name)}</b>!`);
  setCurrentHabitat(res.habitat.id); // brief 092: the new island comes to the middle
  if (homeOn()) setHomeHabitat(res.habitat.id);
  setCurrentZone(zoneOfBiome(res.habitat.biome)); // world island: its zone's panel opens
  saveGame(); renderResources(); render(panel);
}

const an = w => (/^[aeiou]/i.test(w) ? 'an' : 'a');

/** The open zone's heading, or, for a zone with no habitat yet, its unlock condition and a Build button. */
function zonePanelHtml(zone) {
  const el = ZONE_INFO[zone], hids = habitatsByZone()[zone];
  if (hids.length) {
    return `<div class="section wld-zone-panel" id="wld-zone-panel" data-zone="${zone}" style="--biome:${el.color}">
      <h3 style="margin:0">${el.icon} ${el.label} zone <span class="dim">· ${hids.length} habitat${hids.length === 1 ? '' : 's'}</span></h3>
      <div class="dim" style="font-size:.78rem">${el.label} habitats stand here. Tap another zone on the island to see its habitats.</div>
      ${trainerLine(zone)}
    </div>`;
  }
  const full = S.habitatOrder.length >= CONFIG.habitats.maxHabitats, cost = nextHabitatCost();
  const upkeep = CONFIG.habitats.sanctuaryBiomes.includes(zone) ? 'it charges no upkeep' : 'it charges upkeep';
  const happy = zone === 'meadow' ? 'Any creature can live there' : `${el.label} creatures are happiest there`;
  return `<div class="section wld-zone-panel locked" id="wld-zone-panel" data-zone="${zone}" style="--biome:${el.color}">
    <h3 style="margin:0">🔒 ${el.icon} ${el.label} zone</h3>
    <div class="dim" style="font-size:.82rem;margin:4px 0 8px">Locked: build ${an(el.label)} ${el.label} habitat to open this zone. ${happy}; ${upkeep}.</div>
    ${full ? '<div class="dim">Your menagerie is at its maximum number of habitats.</div>'
      : `<button id="wld-build" class="primary" data-biome="${zone}" ${S.resources.coins < cost ? 'disabled' : ''}>🏗️ Build ${an(el.label)} ${el.label} habitat · <b class="num">${fmt(cost)}</b> ${COIN}</button>`}
  </div>`;
}

/** Trainers brief: the zone's trainer button once it has arrived, or how to bring it (element zones only). */
function trainerLine(zone) {
  const T = CONFIG.trainers;
  if (!T.elements.includes(zone)) return '';
  if (trainerPresent(zone)) return `<button id="wld-trainer" class="primary trn-visit" data-trainer="${zone}">📜 Visit ${esc(T.names[zone])}, the ${esc(T.titles[zone])}</button>`;
  return `<div class="dim trn-arrives" style="font-size:.78rem;margin-top:4px">Hire a Keeper on an ${esc(ELEMENTS[zone].label)} habitat and ${esc(T.names[zone])}, the ${esc(T.titles[zone])}, arrives to teach lessons.</div>`;
}

const biomeLabel = b => ELEMENTS[b]?.label || (b.charAt(0).toUpperCase() + b.slice(1));

/** Auto-place: rarest first (they cost upkeep even in reserve), each into an
 *  element-matching habitat if one has room, otherwise any open slot. */
function autoPlace(panel) {
  let moved = 0;
  const ord = CONFIG.rarity.order;
  const queue = reserveCreatures().sort((a, b) => ord.indexOf(b.rarity) - ord.indexOf(a.rarity));
  for (const c of queue) {
    const open = S.habitatOrder
      .map(hid => S.habitats[hid])
      .filter(h => creaturesInHabitat(h.id).length < habitatCapacity(h));
    const match = open.find(h => c.element === h.biome);
    const target = match || open[0];
    if (target && placeCreature(c, target.id).ok) moved++;
  }
  toast(moved ? `🪄 Placed ${moved} creature${moved > 1 ? 's' : ''}.` : 'No open habitat slots.', moved ? '' : 'bad', { low: moved > 0 });
  if (moved) { saveGame(); render(panel); }
}

/**
 * The single "what should I do next?" hint. Reads lifetime counters only
 * (UI, no state of its own) and disappears once the core loop is learned.
 */
function guideHtml(reserve) {
  if (!S.tutorial.done) return ''; // Cinder is doing the coaching
  const n = S.counters;
  const openSlots = S.habitatOrder.some(hid => creaturesInHabitat(hid).length < habitatCapacity(S.habitats[hid]));
  let step = null;
  if (!n.collects) step = ['👆', 'Your creatures have been earning. Tap <b>Collect</b> to bank the coins.', null, null];
  else if (reserve.length && openSlots) step = ['🎒', 'A creature is waiting in the reserve pen, where it earns nothing. Move it into a habitat.', 'autoplace', '🪄 Place it'];
  else if (!n.eggsBought) step = ['🥚', 'Hatch your first egg in the Shop to grow your menagerie.', 'shop', 'Go to Shop'];
  else if (!n.fusions) step = ['🧬', 'Fuse two creatures in the Fusion Chamber to discover a new species.', 'den', 'Go to Fusion Chamber'];
  else if ((n.habitatsBuilt || 0) <= 1 && S.resources.coins >= nextHabitatCost()) step = ['🏗️', 'You can afford a new habitat. Element habitats earn more from matching creatures.', 'expand', 'Build one'];
  if (!step) return '';
  const [icon, text, go, label] = step;
  return `<div class="guide"><span class="gstep">${icon}</span><span class="gtext">${text}</span>
    ${go ? `<button id="guide-go" class="primary" data-go="${go}">${label}</button>` : ''}</div>`;
}

function habitatHtml(h, detail = false) {
  const residents = creaturesInHabitat(h.id);
  const cap = habitatCapacity(h);
  const biomeCol = ELEMENTS[h.biome]?.color || '#7a8a5a';
  const themed = themedExhibitElement(h.id);
  return `
    <div class="habitat${detail ? ' isl-detail' : ''}${artImage('habitat', h.biome) ? ' has-art' : ''}" style="--biome:${biomeCol}${artImage('habitat', h.biome) ? `;--habitat-art:url('${artImage('habitat', h.biome)}')` : ''}" data-habitat="${esc(h.id)}" data-zone="${zoneOfBiome(h.biome)}">
      <div class="habitat-head">
        <span class="hname">${ELEMENTS[h.biome]?.icon || '🌾'} ${esc(h.name)}</span>
        <span class="htag num">${residents.length}/${cap}</span>
        <span class="htag">Lv.${h.level}${h.decorations ? ' · ' + '🌸'.repeat(h.decorations) : ''}</span>
        ${isSanctuary(h)
          ? `<span class="htag good" title="Sanctuary: residents cost no upkeep. Rare+ creatures earn ${Math.round(CONFIG.habitats.sanctuaryExoticRevenueMult * 100)}% here.">🕊️ no upkeep</span>` : ''}
        ${themed
          ? `<span class="htag gold" title="All residents share an element: +${Math.round(CONFIG.habitats.themedExhibitBonus * 100)}% revenue">${ELEMENTS[themed]?.icon || ''} themed +${Math.round(CONFIG.habitats.themedExhibitBonus * 100)}%</span>` : ''}
        <button class="hb-manage ghost" data-h="${esc(h.id)}" title="Upgrade, decorate or change biome">… Manage</button>
      </div>
      ${chestHtml(h)}
      <div class="habitat-slots"></div>
    </div>`;
}

/** Economy v14: the island's chest, Keeper, Tend and "earns X, eats Y, nets Z" (one block, every view). */
function chestHtml(h) {
  chestFields(h);
  const E = CONFIG.economy;
  const { revenue, maintenance, net } = habitatPerSec(h);
  const cap = chestCap(h), pool = Math.floor(h.pool);
  const { avg, band } = habitatHappiness(h);
  const residents = creaturesInHabitat(h.id).length;
  const pct = Math.max(0, Math.min(100, Math.round(100 * pool / cap)));
  const next = keeperNextCost(h);
  const costText = c => [c.coins ? `${fmt(c.coins)} ${COIN}` : '', c.relics ? `${c.relics} ${REL}` : ''].filter(Boolean).join(' + ');
  const affordable = c => (!c.coins || S.resources.coins >= c.coins) && (!c.relics || S.resources.relics >= c.relics);
  // Keepers on the islands (20 Dec 2026): the element's Keeper as a small portrait (its 360 px tier, a CSS background:
  // nothing shows if it can't load).
  const kpic = h.keeper >= 1 && KEEPER_ART[h.biome] ? `<span class="hb-kpic" style="background-image:url('${KEEPER_ART[h.biome].lg}')" aria-hidden="true"></span>` : '';
  const keeperLine = h.keeper >= 1
    ? `${kpic}🧑‍🌾 Keeper Lv ${h.keeper}: banks every coin while you play; the chest fills while you are away`
    : '🧑‍🌾 No Keeper: tap Collect to bank this chest';
  const keeperBtn = !next ? '<span class="htag gold">Keeper max</span>'
    : !keeperUnlocked() ? `<button class="hb-keeper ghost" disabled title="Collect ${E.keeperUnlock.at} times to unlock">🔒 Keeper (collect ${E.keeperUnlock.at}×)</button>`
      : `<button class="hb-keeper" data-h="${esc(h.id)}" ${affordable(next) ? '' : 'disabled'}>${h.keeper ? `⬆️ Keeper Lv ${h.keeper + 1}` : '🧑‍🌾 Hire Keeper'} · ${costText(next)}</button>`;
  const tendOk = canTend(h) && residents > 0;
  return `<div class="hb-chest" data-chest="${h.id}">
    <div class="hb-econ num"><span>Earns <b class="good">${perMin(revenue)}</b>, eats <b class="bad">${perMin(maintenance)}</b>, nets <b class="${net >= 0 ? 'good' : 'bad'}">${net >= 0 ? '' : '−'}${Math.abs(perMin(net))}</b> ${COIN}/min</span>
      ${residents ? `<span class="hb-band hb-${band}" title="Island happiness ${avg} (residents' average)">${BAND_LABEL[band]} ${avg}</span>` : ''}</div>
    <div class="hb-bar" title="Chest ${fmt(pool)} of ${fmt(cap)}"><div style="width:${pct}%"></div></div>
    <div class="dim hb-chest-line num">🧰 Chest ${fmt(pool)} / ${fmt(cap)}${band === 'joyful' && residents ? ` (Joyful +${Math.round(E.bands.joyfulChestBonus * 100)}%)` : ''}${pool >= cap ? ' · full' : ''}</div>
    <div class="dim hb-chest-line">${keeperLine}</div>
    <div class="hb-actions">
      <button class="hb-collect primary" data-h="${esc(h.id)}" ${pool < 1 ? 'disabled' : ''}>${COIN} Collect ${fmt(pool)}</button>
      <button class="hb-tend" data-h="${esc(h.id)}" ${tendOk ? '' : 'disabled'} title="Once every 4 h: +${E.tend.happiness} happiness to every resident, +${E.tend.poolXp} XP to the trainers' XP pool">${canTend(h) ? `🤲 Tend +${E.tend.happiness}` : '🤲 Tended ✔'}</button>
      ${keeperBtn}
    </div>
  </div>`;
}

function wireHabitat(panel, h) {
  const root = panel.querySelector(`[data-habitat="${esc(h.id)}"]`);
  if (!root) return;
  root.querySelector('.hb-collect')?.addEventListener('click', e => {
    const btn = e.currentTarget;
    if (btn.disabled) return;
    btn.disabled = true; tapShield(e); // pays once: the chest is emptied below and the panel redrawn
    const ess0 = S.resources.essence, fill = Math.min(1, (h.pool || 0) / Math.max(1, chestCap(h)));
    const got = collectHabitat(h);
    if (got > 0) chestBurst(btn, got, { fill });
    const ess = S.resources.essence - ess0;
    if (got > 0) toast(`Collected <b class="gold">${fmt(got)}</b> ${COIN}${ess > 0 ? ` (+${ess} ${ESS})` : ''}`, 'gold', { low: true });
    renderResources(); render(panel);
  });
  root.querySelector('.hb-tend')?.addEventListener('click', () => {
    const res = tendHabitat(h);
    if (!res.ok) return toast(res.why, 'bad');
    toast(`🤲 Tended ${esc(h.name)}: +${res.happiness} happiness until the next 4-hour window, +${res.xp} XP to the trainers' XP pool.`, '', { low: true });
    saveGame(); render(panel);
  });
  root.querySelector('.hb-keeper[data-h]')?.addEventListener('click', () => {
    const had = trainerPresent(h.biome);
    const res = buyKeeper(h);
    if (!res.ok) return toast(res.why, 'bad');
    toast(`🧑‍🌾 ${esc(h.name)}'s Keeper is now level ${res.level}: chest holds ${fmt(chestCap(h))}.`, 'gold');
    if (!had && trainerPresent(h.biome)) { const T = CONFIG.trainers; toast(`📜 ${esc(T.names[h.biome])}, the ${esc(T.titles[h.biome])}, has arrived on your island! Tap them for lessons.`, 'gold', { low: true, still: () => true }); }
    saveGame(); renderResources(); render(panel);
  });
  const slots = root.querySelector('.habitat-slots');
  const residents = creaturesInHabitat(h.id);
  for (const c of residents) slots.appendChild(creatureCard(c, { showNet: true, list: true, onClick: openCreature }));
  const cap = habitatCapacity(h);
  for (let i = residents.length; i < cap; i++) {
    const empty = document.createElement('div');
    empty.className = 'slot-empty';
    empty.textContent = 'Empty';
    slots.appendChild(empty);
  }
  root.querySelector('.hb-manage').addEventListener('click', () => openManage(h));
}

/** Habitat settings: upgrade, decorate, change biome. One modal, plain words. */
function openManage(h) {
  const H = CONFIG.habitats;
  const coins = S.resources.coins;
  const upCost = h.level < H.maxLevel ? upgradeCost(h) : null;
  const rbCost = rebiomeCost(h);
  const m = openModal(`
    <h3 style="margin-top:0">${ELEMENTS[h.biome]?.icon || '🌾'} ${esc(h.name)}</h3>
    <div class="dim" style="font-size:.82rem">Level ${h.level} · ${habitatCapacity(h)} slots</div>
    <div class="manage-list">
      <div class="manage-row">
        <div class="mtext"><b>⬆️ Upgrade</b>${upCost === null ? 'Maximum level reached.' : 'More slots for more monsters.'}</div>
        ${upCost === null ? '' : `<button id="mg-up" class="primary" ${coins < upCost ? 'disabled' : ''}>${fmt(upCost)} ${COIN}</button>`}
      </div>
      <div class="manage-row">
        <div class="mtext"><b>🌸 Decorate</b>${h.decorations < H.maxDecorations
          ? `Makes residents happier (${h.decorations}/${H.maxDecorations}).` : 'Fully decorated.'}</div>
        ${h.decorations < H.maxDecorations ? `<button id="mg-dec" class="primary" ${coins < H.decorationCost ? 'disabled' : ''}>${fmt(H.decorationCost)} ${COIN}</button>` : ''}
      </div>
      <div class="manage-row" style="display:block">
        <div class="mtext"><b>🔁 Change biome</b>Keeps upgrades and decorations. Costs ${fmt(rbCost)} ${COIN}.</div>
        <div class="biome-pick">
          ${H.biomes.filter(b => b !== h.biome).map(b =>
            `<button data-rb="${b}" ${coins < rbCost ? 'disabled' : ''}>${ELEMENTS[b]?.icon || '🌾'} ${biomeLabel(b)}</button>`).join('')}
        </div>
      </div>
    </div>
    <div class="row" style="justify-content:flex-end"><button id="mg-close">Close</button></div>`);
  const done = msg => { toast(msg); saveGame(); renderResources(); openManage(h); };
  m.querySelector('#mg-close').addEventListener('click', closeModal);
  m.querySelector('#mg-up')?.addEventListener('click', () => {
    const res = upgradeHabitat(h);
    if (!res.ok) return toast(res.why, 'bad');
    done(`${esc(h.name)} upgraded to Lv.${h.level}!`);
  });
  m.querySelector('#mg-dec')?.addEventListener('click', () => {
    const res = addDecoration(h);
    if (!res.ok) return toast(res.why, 'bad');
    done(`Decoration added to ${esc(h.name)} 🌸`);
  });
  m.querySelectorAll('[data-rb]').forEach(btn => btn.addEventListener('click', () => {
    const res = rebiomeHabitat(h, btn.dataset.rb);
    if (!res.ok) return toast(res.why, 'bad');
    done(`Converted to ${esc(h.name)} ${ELEMENTS[btn.dataset.rb]?.icon || ''}`);
  }));
}

/** Creature modal with a "move to habitat" action row. */
function openCreature(c) {
  const options = S.habitatOrder.map(hid => {
    const h = S.habitats[hid];
    const full = creaturesInHabitat(hid).length >= habitatCapacity(h);
    return `<option value="${hid}" ${hid === c.habitatId ? 'selected' : ''} ${full && hid !== c.habitatId ? 'disabled' : ''}>
      ${ELEMENTS[h.biome]?.icon || '🌾'} ${esc(h.name)}${full && hid !== c.habitatId ? ' (full)' : ''}</option>`;
  }).join('');
  const extra = `
    <div class="row">
      <label class="dim">Lives in:</label>
      <select id="move-select">
        <option value="" ${c.habitatId === null ? 'selected' : ''}>🎒 Reserve pen</option>
        ${options}
      </select>
      ${CONFIG.ui.sharing ? '<button id="btn-share" class="ghost" title="Export as a share string">📤 Share</button>' : ''}
      <button id="btn-release" class="ghost bad" title="Retire this creature for coins">💰 Sell ${fmt(sellValue(c))}</button>
    </div>
    ${feedRowHtml(c)}
    <div class="dim" style="margin-top:6px">Tip: creatures are happiest in habitats matching their element.</div>`;
  showCreatureModal(c, extra, m => {
    m.querySelector('#move-select').addEventListener('change', e => {
      const target = e.target.value === '' ? null : e.target.value;
      const res = placeCreature(c, target);
      if (!res.ok) return toast(res.why, 'bad');
      toast(target ? `${esc(displayName(c))} moved in.` : `${esc(displayName(c))} sent to reserve.`);
      saveGame(); closeModal();
    });
    m.querySelector('#btn-share')?.addEventListener('click', () => showShareModal(c));
    m.querySelector('#btn-feed')?.addEventListener('click', () => openFeed(c));
    m.querySelector('#btn-release').addEventListener('click', () => {
      confirmModal(
        `Sell <b>${esc(displayName(c))}</b> for <b class="gold">${fmt(sellValue(c))}</b> ${COIN}? This is permanent.`,
        () => {
          const res = sellCreature(c);
          if (!res.ok) return toast(res.why, 'bad');
          toast(`${esc(displayName(c))} retired to a loving farm. <b class="gold">+${fmt(res.value)}</b> ${COIN}`, 'gold');
          saveGame(); renderResources();
        },
        '💰 Sell');
    });
  });
}

// --- Feeding duplicates (brief 067, design ring-and-growth 2a) -----------------------

/** The creature window's feed line: duplicates fed toward the next rarity, and the button. */
function feedRowHtml(c) {
  if (!canStillClimb(c)) {
    return `<div class="dim" style="font-size:.76rem;margin-top:6px" id="feed-row">🍖 Feeding duplicates stops at
      ${CONFIG.rarityUp.maxRarity}: only fusion goes higher.</div>`;
  }
  const { copies, need } = feedProgress(c);
  return `<div class="row spread" style="margin-top:8px" id="feed-row">
    <span class="dim" style="font-size:.78rem">🍖 Duplicates fed: <b class="num">${copies}/${need}</b> toward ${nextRarity(c)}</span>
    <button id="btn-feed" class="ghost">🍖 Feed a duplicate</button></div>`;
}

/** "Feed a duplicate": the owned creatures of the same species that can be fed into `c`. */
function openFeed(c) {
  const why = cantFeed(c);
  const list = why ? [] : feedCandidates(c);
  const { copies, need } = feedProgress(c);
  const safe = why ? 0 : safeDuplicates(c);
  const m = openModal(`
    <h3 style="margin-top:0">🍖 Feed a duplicate</h3>
    <div class="dim" style="font-size:.8rem">Feed <b>${esc(displayName(c))}</b> another of its species (not rarer than it).
      The one you feed is used up; ${Math.round(CONFIG.growth.feedXpRefund * 100)}% of its XP goes to your XP pool.
      ${need !== null ? `<b>${copies}/${need}</b> fed toward ${nextRarity(c)}.` : ''}</div>
    <div id="feed-list" style="margin:10px 0">${why
      ? `<div class="bad" id="feed-why">${esc(why)}</div>`
      : list.length ? '<div class="card-grid" id="feed-grid"></div>'
        : '<div class="dim" id="feed-why">No duplicates of this species to feed yet. Hatch or fuse another one!</div>'}
      ${safe ? `<div class="dim" id="feed-safe">${safe === 1 ? 'One favourite is' : `${safe} favourites are`} kept safe and not listed.</div>` : ''}</div>
    <div class="row" style="justify-content:flex-end"><button id="feed-close">Close</button></div>`);
  const grid = m.querySelector('#feed-grid');
  if (grid) for (const food of list) grid.appendChild(creatureCard(food, { onClick: () => confirmFeed(c, food) }));
  m.querySelector('#feed-close').addEventListener('click', () => openCreature(c));
}

/** "an uncommon", "a legendary". */
const aOrAn = w => `${/^[aeiou]/i.test(w) ? 'an' : 'a'} ${w}`;

/** Confirm one feed. Shows what it does, and the new rarity's upkeep when this feed makes the step. */
function confirmFeed(c, food) {
  const { copies, need } = feedProgress(c);
  const steps = copies + 1 >= need;
  const next = nextRarity(c);
  const upkeep = CONFIG.economy.upkeepPerMinByRarity[next]; // shown as written in CONFIG, per minute
  const sanctuary = CONFIG.habitats.sanctuaryBiomes.map(b => ELEMENTS[b]?.label || (b[0].toUpperCase() + b.slice(1))).join(' or ');
  confirmModal(`Feed <b>${esc(displayName(food))}</b> (${food.rarity}, Lv ${food.level ?? 1}) to <b>${esc(displayName(c))}</b>?
    It is used up for good.<br><br>${steps
      ? `<b class="gold">${esc(displayName(c))} becomes ${next}!</b> Each stat +${CONFIG.creatures.baseStatPerRarity}, traits re-rolled for ${next}.<br>
        <span class="bad" id="feed-upkeep">${upkeep > 0 ? `Upkeep: ${aOrAn(next)} eats ${upkeep}/min outside a ${sanctuary}.` : `${aOrAn(next)[0].toUpperCase()}${aOrAn(next).slice(1)} bills no upkeep.`}</span>`
      : `${copies + 1}/${need} fed toward ${next}. Upkeep at ${next}: ${upkeep}/min outside a ${sanctuary}.`}`,
  () => {
    const res = feedDuplicate(c.id, food.id);
    if (!res.ok) { toast(res.why, 'bad'); return; }
    toast(res.stepped ? `🍖 ${esc(displayName(c))} is now <b class="gold">${res.rarity}</b>!` : `🍖 Fed: ${res.copies}/${res.need} toward ${nextRarity(c)}.`, res.stepped ? 'gold' : '');
    saveGame(); renderResources();
    openCreature(c);
  }, '🍖 Feed');
}
