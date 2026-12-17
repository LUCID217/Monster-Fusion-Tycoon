// ============================================================================
// devkit.js — in-game testing tools (brief 027). Only loads its panel when
// devKitOn() (a DEV_KIT_BUILD opened once with ?dev=1). Everything the kit
// creates lives in the dev save slot (devflags.js); while the real save is
// live, the tools that change the game are switched off.
//
// The kit only calls existing game functions. The few helpers below that build
// creatures or step time are debug-only and never run in normal play.
// See DEVKIT.md for what each button does.
// ============================================================================

import {
  CONFIG, ELEMENTS, ELEMENT_CYCLE, TYPES, TYPE_KEYS, CLASSES, CLASS_KEYS, STAGE_TIERS,
} from './config.js';
import { S, freshState } from './state.js';
import { saveGame, loadGame, wipeSave, storageOk, storeSet } from './save.js';
import { devKitOn, devSlot, setDevSlot, saveKey, devRuntime } from './devflags.js';
import { makeBaseCreature, speciesName, creatureName, pairOfTypes, displayName, growthFields } from './creature.js';
import { DEX_PAGES, dexKey } from './dex.js';
import { rollTraits } from './traits.js';
import { computeChild, childSeedFor, fusionOdds, registerDiscovery } from './fusion.js';
import { recordFusion } from './lineage.js';
import { economyTick, makeHabitat, habitatPerSec, chestCap } from './economy.js';
import { hashStr } from './rng.js';
import { allowanceCap, windowNo } from './limits.js';
import { artOptions, artStatus, intendedArtKey, resolveCreatureArt, stageOf, artImage, hybridPairOf, shownCode, creatureArtUrl } from './art.js';
import {
  openModal, closeModal, confirmModal, toast, renderResources, renderActiveTab, currentTab,
  lastShownCreature, esc, copyText,
} from './ui.js';
import { startTutorial, tutorialRunning } from './ui_tutorial.js';

const D = CONFIG.devkit;
const F = CONFIG.fusion;
const STAGES = ['baby', 'kid', 'teen'];
const BIOMES = ['meadow', ...ELEMENT_CYCLE];

// --- Time ------------------------------------------------------------------------

/** The economy tick, with the dev kit's "pause upkeep" applied (revenue still accrues).
 *  economyTick floors coins at 0, so the refund is exactly what it drained. */
export function tickEconomy(dt) {
  if (!devRuntime.upkeepPaused) { economyTick(dt); return; }
  // Economy v14: upkeep comes out of each island's chest, so pausing it puts the eaten coins back into the chests.
  const before = S.habitatOrder.map(hid => [S.habitats[hid], S.habitats[hid] ? habitatPerSec(S.habitats[hid]).maintenance : 0]);
  economyTick(dt);
  for (const [h, m] of before) if (h && m > 0) h.pool = Math.min(chestCap(h), h.pool + m * dt);
}

/** Jump the game clock forward: economy, the pending fusion timer and (for a day or more) the
 *  daily objectives and the 4-hour allowances. Eggs hatch instantly, so there is no hatch timer. */
export function fastForward(sec) {
  tickEconomy(sec);
  if (S.pendingFusion) {
    S.pendingFusion.resolveAt -= sec * 1000;
    S.pendingFusion.startedAt -= sec * 1000;
  }
  if (sec >= D.fastForwardSec[D.fastForwardSec.length - 1]) {
    S.objectives.dailyDate = null;      // re-rolled on the next tick (still seeded by today's date)
    if (S.battle) S.battle.dailyDate = null;
    // Brief 076: the 4-hour allowances (paid wins, essence and relic buys, Collect essence) refill to their caps.
    for (const k of Object.keys(CONFIG.limits.allowances)) {
      S.limits[k] = { left: allowanceCap(k), w: windowNo(Date.now(), CONFIG.limits.allowances[k].periodSeconds) };
    }
  }
}

// --- Creatures ---------------------------------------------------------------------

/** The tier that first shows each stage, from STAGE_TIERS. */
export function stageTiers() {
  return { baby: 1, kid: STAGE_TIERS.babyMaxTier + 1, teen: STAGE_TIERS.kidMaxTier + 1 };
}

/** A creature built to order (not added anywhere). Stats grow with the tier like a fused child's. Its level is the
 *  first level of the stage its tier would draw (brief 058), so "one of each stage" still gives a baby, kid and teen. */
export function buildCreature({ type, cls, element, tier = 1, rarity = 'common', seed = null }) {
  const c = makeBaseCreature({ element, rarity, seed });
  c.type = type;
  c.cls = cls;
  c.tier = Math.max(1, Math.min(F.maxTier, tier | 0));
  c.level = { baby: 1, kid: CONFIG.growth.stageMinLevel.kid, teen: CONFIG.growth.stageMinLevel.teen }[stageOf({ tier: c.tier })];
  const grow = 1 + F.statTierBonus * (c.tier - 1);
  for (const k of Object.keys(c.stats)) c.stats[k] = Math.min(F.statCap, Math.max(1, Math.round(c.stats[k] * grow)));
  c.traits = rollTraits(c);
  c.name = speciesName(c);
  return c;
}

/** Problems with a creature's shape ([] = valid). The same checks a save must pass to load cleanly. */
export function creatureProblems(c) {
  const p = [];
  const R = CONFIG.rarity.order;
  if (!c || typeof c !== 'object') return ['not an object'];
  if (typeof c.id !== 'string' || !c.id) p.push('id');
  if (!Number.isInteger(c.seed) || c.seed < 0) p.push('seed');
  if (!ELEMENTS[c.element]) p.push('element');
  if (!TYPES[c.type]) p.push('type');
  if (!CLASSES[c.cls]) p.push('class');
  if (!Number.isInteger(c.tier) || c.tier < 1 || c.tier > F.maxTier) p.push('tier');
  if (!R.includes(c.rarity)) p.push('rarity');
  for (const k of ['power', 'charm', 'vitality']) {
    if (!Number.isFinite(c.stats?.[k]) || c.stats[k] < 1 || c.stats[k] > F.statCap) p.push(`stats.${k}`);
  }
  if (!Array.isArray(c.traits)) p.push('traits');
  if (c.name !== speciesName(c) && c.name !== creatureName(c, hybridPairOf(c))) p.push('name');
  if (c.habitatId !== null && !S.habitats[c.habitatId]) p.push('habitatId');
  return p;
}

/** Add a creature to the den (reserve). With `partner` (another body), it is recorded as fused from
 *  that body and its own, so it draws the pair's hybrid art (the lineage ledger only gains a record). */
export function spawnCreature(opts) {
  const c = buildCreature(opts);
  S.creatures[c.id] = c;
  if (opts.partner && TYPES[opts.partner]) {
    const parentTier = Math.max(1, c.tier - 1);
    const a = buildCreature({ ...opts, tier: parentTier });
    const b = buildCreature({ ...opts, type: opts.partner, tier: parentTier });
    recordFusion(c, a, b);
    c.name = creatureName(c, pairOfTypes(c.type, opts.partner)); // named like a real fusion (brief 029)
  }
  registerDiscovery(c);
  return c;
}

// --- Art ------------------------------------------------------------------------------

/** Every image key the game can ask for: body x class x stage x element, and every hybrid pair
 *  (two different bodies, sorted) x class x element. */
export function allArtKeys() {
  const keys = [];
  for (const t of TYPE_KEYS) for (const k of CLASS_KEYS) for (const s of STAGES) for (const e of ELEMENT_CYCLE) {
    keys.push({ key: `${t}_${k}_${s}_${e}`, bodies: [t], cls: k, stage: s, element: e });
  }
  const sorted = [...TYPE_KEYS].sort();
  for (let i = 0; i < sorted.length; i++) for (let j = i + 1; j < sorted.length; j++) {
    for (const k of CLASS_KEYS) for (const e of ELEMENT_CYCLE) {
      const pair = `${sorted[i]}_${sorted[j]}`;
      keys.push({ key: `hybrid_${pair}_${k}_${e}`, bodies: [sorted[i], sorted[j]], cls: k, stage: 'hybrid', element: e });
    }
  }
  return keys.map(x => ({ ...x, status: artStatus(x.key) }));
}

/** "Run all pairs": what fusing body A x body B gives for one class and element (both parents of that
 *  class and element, tier 1), and which image the child draws. */
export function allPairsTable(cls, element) {
  const rows = [];
  for (const ta of TYPE_KEYS) for (const tb of TYPE_KEYS) {
    const seedOf = t => hashStr(`devkit|${t}|${cls}|${element}`) >>> 0;
    const a = buildCreature({ type: ta, cls, element, seed: seedOf(ta) });
    const b = buildCreature({ type: tb, cls, element, seed: seedOf(tb + '|b') });
    const child = Object.assign(computeChild(a, b, hashStr(`devkit-pair|${ta}|${tb}|${cls}|${element}`) >>> 0), growthFields());
    const pair = ta === tb ? null : [ta, tb].sort().join('_');
    const intended = intendedArtKey(child, pair);
    const drawn = resolveCreatureArt(child, pair);
    rows.push({
      a: ta, b: tb, pair, intended, status: artStatus(intended),
      drawnKey: drawn?.key || null, uri: drawn?.thumb || null,
      fallback: !drawn || drawn.key !== intended,
      child: { type: child.type, cls: child.cls, element: child.element, tier: child.tier },
    });
  }
  return rows;
}

// --- Progress ------------------------------------------------------------------------

/** Fill every Dex slot that is still empty: all the base and hybrid species (brief 046). Returns how many it added. */
export function unlockDex() {
  let n = 0;
  for (const element of ELEMENT_CYCLE) for (const page of DEX_PAGES) for (const row of page.rows) for (const cls of CLASS_KEYS) {
    // A hybrid species' entry holds its pair, and the body its best specimen took after (here: the pair's first).
    const sp = row.pair ? { element, type: row.pair.split('_')[0], cls, pair: row.pair } : { element, type: row.type, cls };
    const sig = dexKey(sp);
    if (S.discovered[sig]) continue;
    S.discovered[sig] = { name: creatureName(sp, row.pair || null), ...sp, rarity: 'common', seed: 0, tier: 1, firstAt: Date.now(), count: 1 };
    n++;
  }
  return n;
}

export function unlockHabitats() {
  const have = new Set(S.habitatOrder.map(id => S.habitats[id].biome));
  let n = 0;
  for (const biome of BIOMES) {
    if (have.has(biome) || S.habitatOrder.length >= CONFIG.habitats.maxHabitats) continue;
    const h = makeHabitat(biome);
    S.habitats[h.id] = h;
    S.habitatOrder.push(h.id);
    S.counters.habitatsBuilt++;
    n++;
  }
  return n;
}

export function setDailies(done) {
  for (const d of S.objectives.daily || []) {
    d.baseline = done ? S.counters[d.counter] - d.target : S.counters[d.counter];
    if (!done) d.claimed = false;
  }
}

// --- Bug note --------------------------------------------------------------------------

export function buildId() {
  return document.querySelector('meta[name="mft-build"]')?.content || 'source (not bundled)';
}

export function bugNote() {
  const modalOpen = !document.getElementById('modal-backdrop')?.classList.contains('hidden');
  const c = lastShownCreature && S.creatures[lastShownCreature.id] ? lastShownCreature : null;
  const lines = [
    'MFT bug note',
    `build ${buildId()} · save v${S.version} (${devSlot()} save) · ${new Date().toISOString()}`,
    `screen: ${currentTab()}${modalOpen ? ' (a dialog is open)' : ''}${document.getElementById('devkit')?.classList.contains('open') ? ' (dev kit open)' : ''}`,
  ];
  if (c) {
    const drawn = resolveCreatureArt(c);
    lines.push(`creature: ${displayName(c)} · ${c.rarity} · tier ${c.tier} (${stageOf(c)}) · id ${c.id}`);
    lines.push(`code: ${shownCode(intendedArtKey(c))} · draws ${drawn ? `${shownCode(drawn.key)} (${artStatus(drawn.key)})` : 'the older layered design (no image)'}`);
  } else {
    lines.push('creature: none selected (open a creature first to include it)');
  }
  lines.push(`provisional art ${artOptions.allowProvisional ? 'on' : 'off'} · ${location.href.split('#')[0]}`);
  lines.push('what is wrong: ');
  return lines.join('\n');
}

/** Copy and say so (ui.js copyText does the copying; brief 072). */
function copyAndSay(text, area) {
  copyText(text, area).then(ok => toast(ok ? '📋 Copied. Paste it to chat.' : 'Select the text and copy it.', ok ? '' : 'bad'));
}

export function showBugNote() {
  const text = bugNote();
  const m = openModal(`<h3 style="margin-top:0">🐞 Report this</h3>
    <div class="dim" style="font-size:.8rem">Add what's wrong on the last line, then copy and paste it to chat.</div>
    <textarea id="dk-note" class="dk-text" rows="9">${esc(text)}</textarea>
    <div class="row" style="justify-content:flex-end;gap:10px"><button id="dk-note-close">Close</button>
      <button id="dk-note-copy" class="primary">📋 Copy</button></div>`);
  const area = m.querySelector('#dk-note');
  m.querySelector('#dk-note-close').addEventListener('click', closeModal);
  m.querySelector('#dk-note-copy').addEventListener('click', () => copyAndSay(area.value, area));
}

// --- Panel UI ------------------------------------------------------------------------------

const opt = (v, label, sel) => `<option value="${esc(v)}"${String(v) === String(sel) ? ' selected' : ''}>${esc(label)}</option>`;
const typeOpts = sel => TYPE_KEYS.map(t => opt(t, `${TYPES[t].icon} ${TYPES[t].label}`, sel)).join('');
const clsOpts = sel => CLASS_KEYS.map(k => opt(k, `${CLASSES[k].icon} ${CLASSES[k].label}`, sel)).join('');
const elOpts = sel => ELEMENT_CYCLE.map(e => opt(e, `${ELEMENTS[e].icon} ${ELEMENTS[e].label}`, sel)).join('');
const rarOpts = sel => CONFIG.rarity.order.map(r => opt(r, r, sel)).join('');
const tierOpts = sel => Array.from({ length: F.maxTier }, (_, i) => i + 1)
  .map(t => opt(t, `T${t} · ${stageOf({ tier: t })}`, sel)).join('');
const STATUS_LABEL = { approved: 'APPROVED', provisional: 'PROVISIONAL', missing: 'MISSING' };

let panel = null;
const ui = { gFilter: { body: '', cls: '', element: '', stage: '', status: '' }, pairs: { cls: CLASS_KEYS[0], element: ELEMENT_CYCLE[0] } };

function canEdit() { return devSlot() === 'dev'; }

function refreshGame() { saveGame(); renderResources(); renderActiveTab(); }

function section(id, title, body, open = false) {
  return `<details class="dk-sec" data-sec="${id}"${open ? ' open' : ''}><summary>${title}</summary><div class="dk-body">${body}</div></details>`;
}

function renderPanel() {
  const edit = canEdit();
  const lock = edit ? '' : ' disabled';
  const real = devSlot() === 'real';
  const badge = document.getElementById('test-art-badge');
  const cur = (k, icon) => `<div class="dk-row"><span>${icon} <b>${Math.floor(S.resources[k]).toLocaleString()}</b></span>
      ${(D[`add${k[0].toUpperCase()}${k.slice(1)}`] || []).map(n => `<button data-add="${k}" data-n="${n}"${lock}>+${n.toLocaleString()}</button>`).join('')}
      <input type="number" min="0" class="dk-num" data-set-in="${k}" placeholder="set"${lock}><button data-set="${k}"${lock}>Set</button></div>`;
  panel.querySelector('.dk-content').innerHTML = `
    <div class="dk-slot ${real ? 'bad' : 'good'}">${real ? '⚠️ REAL save is live: tools that change the game are off.' : '🧪 DEV save is live: your real save is untouched.'}
      <button id="dk-slot">${real ? 'Switch to dev save' : 'Switch to real save'}</button></div>
    ${section('gallery', '🖼️ Art gallery', `<div id="dk-gallery-filters"></div><div id="dk-gallery-count" class="dim"></div><div id="dk-gallery" class="dk-grid"></div>`)}
    ${section('spawn', '🥚 Spawn', `
      <div class="dk-form"><label>Body<select id="sp-type">${typeOpts(TYPE_KEYS[0])}</select></label>
        <label>Class<select id="sp-cls">${clsOpts(CLASS_KEYS[0])}</select></label>
        <label>Element<select id="sp-el">${elOpts(ELEMENT_CYCLE[0])}</select></label>
        <label>Tier<select id="sp-tier">${tierOpts(1)}</select></label>
        <label>Rarity<select id="sp-rar">${rarOpts('common')}</select></label>
        <label>Fused with<select id="sp-partner">${opt('', 'nothing (not a hybrid)', '')}${typeOpts('').replace(' selected', '')}</select></label></div>
      <div class="dk-row"><button id="sp-one" class="primary"${lock}>Spawn it</button>
        <button id="sp-stages"${lock}>One of every stage</button></div>
      <div class="dim dk-small">Goes to the reserve pen. "Fused with" another body makes it a hybrid of the two (draws the hybrid art).</div>`)}
    ${section('fusion', '🧬 Fusion tester', `
      <div class="dim dk-small">Nothing is spent or consumed. Pick from your creatures or build a parent.</div>
      ${['a', 'b'].map(s => `<div class="dk-parent"><b>Parent ${s.toUpperCase()}</b>
        <select id="ft-${s}-roster">${opt('', 'custom (below)', '')}${Object.values(S.creatures).map(c => opt(c.id, `${displayName(c)} · T${c.tier} · ${c.rarity}`, '')).join('')}</select>
        <div class="dk-form"><select id="ft-${s}-type">${typeOpts(s === 'a' ? TYPE_KEYS[0] : TYPE_KEYS[1])}</select>
          <select id="ft-${s}-cls">${clsOpts(CLASS_KEYS[0])}</select><select id="ft-${s}-el">${elOpts(ELEMENT_CYCLE[0])}</select>
          <select id="ft-${s}-tier">${tierOpts(1)}</select><select id="ft-${s}-rar">${rarOpts('common')}</select></div></div>`).join('')}
      <button id="ft-go" class="primary">Fuse (preview)</button><div id="ft-out"></div>
      <hr><b>Run all pairs</b>
      <div class="dk-form"><select id="pr-cls">${clsOpts(ui.pairs.cls)}</select><select id="pr-el">${elOpts(ui.pairs.element)}</select>
        <button id="pr-go">Run</button></div><div id="pr-out"></div>`)}
    ${section('res', '💰 Resources', cur('coins', '🪙') + cur('essence', '💠') + cur('relics', '🏺'))}
    ${section('time', '⏩ Time', `<div class="dk-row">${D.fastForwardSec.map(s => `<button data-ff="${s}"${lock}>+${s >= 86400 ? `${s / 86400} day` : `${s / 3600} hour`}</button>`).join('')}</div>
      <label class="dk-check"><input type="checkbox" id="dk-pause"${devRuntime.upkeepPaused ? ' checked' : ''}${lock}> Pause upkeep (revenue still comes in)</label>
      <div class="dim dk-small">Fast-forward runs the economy, the fusion timer and (for a day) the dailies and paid Ring wins. Eggs hatch instantly, so they have no timer.</div>`)}
    ${section('progress', '🏁 Progress', `<div class="dk-row">
      <button id="pg-dex"${lock}>Unlock whole Bestiary</button><button id="pg-hab"${lock}>Unlock all habitats</button>
      <button id="pg-tut-done"${lock}>Finish tutorial</button><button id="pg-tut-reset"${lock}>Reset tutorial</button>
      <button id="pg-daily-done"${lock}>Dailies done</button><button id="pg-daily-undo"${lock}>Dailies not done</button>
      <button id="pg-ms-undo"${lock}>Clear milestone claims</button></div>`)}
    ${section('save', '💾 Save tools', `
      <div class="dk-small">Save v${S.version} (game v${CONFIG.save.schemaVersion}) · slot <b>${devSlot()}</b> (<code>${esc(saveKey())}</code>) · build <code>${esc(buildId())}</code>${storageOk() ? '' : ' · ⚠️ no storage here'}</div>
      <div class="dk-row"><button id="sv-reset-dev">Reset DEV save</button><button id="sv-reset-real" class="bad">Reset REAL save</button></div>
      <div class="dk-row"><button id="sv-export">Export this save</button><button id="sv-import">Import into this slot</button></div>
      <textarea id="sv-text" class="dk-text" rows="4" placeholder="Exported save text appears here; paste a save here to import it."></textarea>`)}
    ${section('toggles', '🎚️ Toggles', `
      <label class="dk-check"><input type="checkbox" id="tg-badge"${badge && !badge.hidden ? ' checked' : ''}${badge ? '' : ' disabled'}> Show the TEST ART badge</label>
      <label class="dk-check"><input type="checkbox" id="tg-prov"${artOptions.allowProvisional ? ' checked' : ''}> Allow provisional art (this visit only)</label>
      <label class="dk-check"><input type="checkbox" id="tg-codes"${document.body.classList.contains('dk-codes') ? ' checked' : ''}> Show creature codes under every creature</label>`)}
  `;
  wirePanel();
}

function wirePanel() {
  const $ = sel => panel.querySelector(sel);
  const on = (sel, fn) => $(sel)?.addEventListener('click', fn);
  on('#dk-slot', () => {
    const to = devSlot() === 'dev' ? 'real' : 'dev';
    confirmModal(`Switch to the <b>${to.toUpperCase()}</b> save? The page reloads.`, () => {
      saveGame(); setDevSlot(to); location.reload();
    }, 'Switch');
  });
  // Gallery: built when opened (625 images).
  $('[data-sec="gallery"]').addEventListener('toggle', e => { if (e.target.open) renderGallery(); });
  // Spawn.
  const spawnOpts = () => ({
    type: $('#sp-type').value, cls: $('#sp-cls').value, element: $('#sp-el').value,
    tier: +$('#sp-tier').value, rarity: $('#sp-rar').value, partner: $('#sp-partner').value || null,
  });
  on('#sp-one', () => { const c = spawnCreature(spawnOpts()); refreshGame(); toast(`🥚 Spawned ${esc(displayName(c))} (T${c.tier}, ${shownCode(intendedArtKey(c))}).`); });
  on('#sp-stages', () => {
    const o = spawnOpts();
    for (const t of Object.values(stageTiers())) spawnCreature({ ...o, tier: t });
    refreshGame(); toast('🥚 Spawned baby, kid and teen.');
  });
  // Fusion tester.
  for (const s of ['a', 'b']) {
    $(`#ft-${s}-roster`).addEventListener('change', e => {
      const c = S.creatures[e.target.value];
      if (!c) return;
      $(`#ft-${s}-type`).value = c.type; $(`#ft-${s}-cls`).value = c.cls; $(`#ft-${s}-el`).value = c.element;
      $(`#ft-${s}-tier`).value = c.tier; $(`#ft-${s}-rar`).value = c.rarity;
    });
  }
  on('#ft-go', () => renderFusionPreview());
  on('#pr-go', () => { ui.pairs = { cls: $('#pr-cls').value, element: $('#pr-el').value }; renderPairs(); });
  // Resources.
  panel.querySelectorAll('[data-add]').forEach(b => b.addEventListener('click', () => {
    S.resources[b.dataset.add] += +b.dataset.n; refreshGame(); renderPanel(); keepOpen('res');
  }));
  panel.querySelectorAll('[data-set]').forEach(b => b.addEventListener('click', () => {
    const v = Number($(`[data-set-in="${b.dataset.set}"]`).value);
    if (!Number.isFinite(v) || v < 0) return toast('Enter a number of 0 or more.', 'bad');
    S.resources[b.dataset.set] = v; refreshGame(); renderPanel(); keepOpen('res');
  }));
  // Time.
  panel.querySelectorAll('[data-ff]').forEach(b => b.addEventListener('click', () => {
    fastForward(+b.dataset.ff); refreshGame(); toast(`⏩ ${b.textContent.trim()} later.`);
  }));
  $('#dk-pause')?.addEventListener('change', e => { devRuntime.upkeepPaused = e.target.checked; });
  // Progress.
  on('#pg-dex', () => { const n = unlockDex(); refreshGame(); toast(`📖 ${n} species added to the Bestiary.`); });
  on('#pg-hab', () => { const n = unlockHabitats(); refreshGame(); toast(`🏞️ ${n} habitats added.`); });
  on('#pg-tut-done', () => {
    document.getElementById('tut-skip')?.click();
    S.tutorial.done = true; refreshGame(); toast('Tutorial marked finished.');
  });
  on('#pg-tut-reset', () => {
    if (tutorialRunning()) document.getElementById('tut-skip')?.click();
    S.tutorial = freshState().tutorial; refreshGame(); closePanel(); startTutorial();
  });
  on('#pg-daily-done', () => { setDailies(true); refreshGame(); toast('🎯 Dailies complete (claim them in Objectives).'); });
  on('#pg-daily-undo', () => { setDailies(false); refreshGame(); toast('🎯 Dailies reset.'); });
  on('#pg-ms-undo', () => { S.objectives.milestonesClaimed = {}; refreshGame(); toast('Milestone claims cleared.'); });
  // Save tools.
  on('#sv-reset-dev', () => confirmModal('Reset the <b>DEV</b> save? Your real save is not touched.', () => {
    if (devSlot() === 'dev') { wipeSave(); location.reload(); return; }
    storeSet(D.saveKey, null);
    toast('DEV save reset.');
  }, 'Reset DEV save'));
  on('#sv-reset-real', () => confirmModal('Reset your <b>REAL</b> save (the one you normally play)? This cannot be undone.', () => {
    if (devSlot() === 'real') { wipeSave(); location.reload(); return; }
    storeSet(CONFIG.save.key, null);
    toast('REAL save reset.');
  }, 'Reset REAL save'));
  on('#sv-export', () => { const t = $('#sv-text'); t.value = JSON.stringify(S); copyAndSay(t.value, t); });
  on('#sv-import', () => {
    const raw = $('#sv-text').value.trim();
    let save;
    try { save = JSON.parse(raw); } catch { return toast('That is not save text.', 'bad'); }
    if (!save || typeof save !== 'object' || !save.creatures) return toast('That is not save text.', 'bad');
    confirmModal(`Replace the <b>${devSlot().toUpperCase()}</b> save with the pasted one? The page reloads.`, () => {
      if (!storeSet(saveKey(), raw)) return toast('Could not write the save.', 'bad');
      loadGame();     // adopt (and migrate) it now, so the save on reload keeps it
      location.reload();
    }, 'Import');
  });
  // Toggles.
  $('#tg-badge')?.addEventListener('change', e => { const b = document.getElementById('test-art-badge'); if (b) b.hidden = !e.target.checked; });
  $('#tg-prov').addEventListener('change', e => { artOptions.allowProvisional = e.target.checked; renderActiveTab(); });
  $('#tg-codes').addEventListener('change', e => { document.body.classList.toggle('dk-codes', e.target.checked); });
}

function keepOpen(sec) { const d = panel.querySelector(`[data-sec="${sec}"]`); if (d) d.open = true; }

function tile(key, uri, status, label = shownCode(key)) {
  return `<button class="dk-tile ${status}" data-key="${esc(key)}" title="${esc(shownCode(key))}">
    ${uri ? `<img src="${uri}" alt="" loading="lazy">` : '<span class="dk-miss">?</span>'}
    <span class="dk-tag">${STATUS_LABEL[status]}</span><span class="dk-key">${esc(label)}</span></button>`;
}

function renderGallery() {
  const box = panel.querySelector('#dk-gallery-filters');
  const f = ui.gFilter;
  const sel = (k, opts) => `<select data-gf="${k}">${opt('', `all ${{ body: 'bodies', cls: 'classes', element: 'elements', stage: 'stages', status: 'statuses' }[k]}`, f[k])}${opts}</select>`;
  box.innerHTML = `<div class="dk-form">
    ${sel('body', TYPE_KEYS.map(t => opt(t, TYPES[t].label, f.body)).join(''))}
    ${sel('cls', CLASS_KEYS.map(k => opt(k, CLASSES[k].label, f.cls)).join(''))}
    ${sel('element', ELEMENT_CYCLE.map(e => opt(e, ELEMENTS[e].label, f.element)).join(''))}
    ${sel('stage', [...STAGES, 'hybrid'].map(s => opt(s, s, f.stage)).join(''))}
    ${sel('status', Object.keys(STATUS_LABEL).map(s => opt(s, STATUS_LABEL[s], f.status)).join(''))}</div>`;
  box.querySelectorAll('[data-gf]').forEach(s => s.addEventListener('change', () => { f[s.dataset.gf] = s.value; renderGallery(); }));
  const list = allArtKeys().filter(x => (!f.body || x.bodies.includes(f.body)) && (!f.cls || x.cls === f.cls)
    && (!f.element || x.element === f.element) && (!f.stage || x.stage === f.stage) && (!f.status || x.status === f.status));
  const count = s => list.filter(x => x.status === s).length;
  panel.querySelector('#dk-gallery-count').textContent =
    `${list.length} images: ${count('approved')} approved, ${count('provisional')} provisional, ${count('missing')} missing`;
  const grid = panel.querySelector('#dk-gallery');
  grid.innerHTML = list.map(x => tile(x.key, creatureArtUrl(x.key, 128), x.status)).join('');
  grid.querySelectorAll('.dk-tile').forEach(t => t.addEventListener('click', () => showArt(t.dataset.key)));
}

function showArt(key) {
  const uri = creatureArtUrl(key, 256);
  const status = artStatus(key);
  const img = (px, bg = '') => uri
    ? `<div class="dk-art" style="width:${px}px;height:${px}px${bg ? `;background-image:url('${bg}')` : ''}"><img src="${uri}" alt=""></div>`
    : `<div class="dk-art dk-miss" style="width:${px}px;height:${px}px">?</div>`;
  const m = openModal(`<h3 style="margin-top:0;word-break:break-all">${esc(shownCode(key))}</h3>
    <div class="dk-small"><span class="dk-tag ${status}">${STATUS_LABEL[status]}</span>
      ${status === 'missing' ? ' The game draws the fallback (the body\'s stage image, or the older design).' : ''}
      ${status === 'provisional' && !artOptions.allowProvisional ? ' Provisional art is switched off, so the game draws the fallback.' : ''}</div>
    <div class="dk-row" style="align-items:flex-end">${img(220)}${img(64)}</div>
    <div class="dk-grid">${BIOMES.map(b => `<div class="dk-hab">${img(96, artImage('habitat', b))}<span class="dim dk-small">${b}</span></div>`).join('')}</div>
    <div class="row" style="justify-content:flex-end;gap:10px"><button id="dk-art-close">Close</button><button id="dk-art-copy" class="primary">📋 Copy code</button></div>`);
  m.querySelector('#dk-art-close').addEventListener('click', closeModal);
  m.querySelector('#dk-art-copy').addEventListener('click', () => copyAndSay(`${shownCode(key)} (${STATUS_LABEL[status]})`));
}

function parentFrom(s) {
  const $ = sel => panel.querySelector(sel);
  const id = $(`#ft-${s}-roster`).value;
  if (S.creatures[id]) return S.creatures[id];
  const o = { type: $(`#ft-${s}-type`).value, cls: $(`#ft-${s}-cls`).value, element: $(`#ft-${s}-el`).value,
    tier: +$(`#ft-${s}-tier`).value, rarity: $(`#ft-${s}-rar`).value };
  return buildCreature({ ...o, seed: hashStr(`devkit|${s}|${Object.values(o).join('|')}`) >>> 0 });
}

function renderFusionPreview() {
  const a = parentFrom('a'), b = parentFrom('b');
  const out = panel.querySelector('#ft-out');
  if (a === b) { out.innerHTML = '<div class="bad">Pick two different creatures.</div>'; return; }
  const odds = fusionOdds(a, b);
  const child = Object.assign(computeChild(a, b, childSeedFor(a, b)), growthFields()); // a real child starts at level 1
  const pair = a.type === b.type ? null : [a.type, b.type].sort().join('_');
  const intended = intendedArtKey(child, pair);
  const drawn = resolveCreatureArt(child, pair);
  const pct = o => Object.entries(o).filter(([, v]) => v > 0).map(([k, v]) => `${k} ${Math.round(v * 100)}%`).join(', ');
  out.innerHTML = `<div class="dk-row" style="align-items:flex-start">
      ${tile(intended, drawn?.uri, artStatus(intended), drawn && drawn.key !== intended ? `fallback: ${shownCode(drawn.key)}` : shownCode(intended))}
      <div class="dk-small"><b>${esc(creatureName(child, pair))}</b><br>${child.rarity} · tier ${child.tier} (${stageOf(child)})${child.mutated ? ' · mutated' : ''}<br>
        Body odds: ${esc(pct(odds.typeOdds))}<br>Element odds: ${esc(pct(odds.elementOdds))}<br>
        Image: <code>${esc(shownCode(intended))}</code>${drawn ? (drawn.key === intended ? '' : ` <span class="bad">missing, draws ${esc(shownCode(drawn.key))}</span>`) : ' <span class="bad">no image, draws the older design</span>'}<br>
        <span class="dim">This roll uses the seed a real fusion would use right now.</span></div></div>`;
  out.querySelector('.dk-tile')?.addEventListener('click', () => showArt(intended));
}

function renderPairs() {
  const rows = allPairsTable(ui.pairs.cls, ui.pairs.element);
  const out = panel.querySelector('#pr-out');
  const bad = rows.filter(r => r.fallback || r.status === 'missing').length;
  out.innerHTML = `<div class="dk-small ${bad ? 'bad' : 'good'}">${rows.length} pairs, ${bad} missing or drawing a fallback.</div>
    <div class="dk-scroll"><table class="dk-pairs"><tr><th></th>${TYPE_KEYS.map(t => `<th>${TYPES[t].icon}</th>`).join('')}</tr>
    ${TYPE_KEYS.map(ta => `<tr><th>${TYPES[ta].icon}</th>${TYPE_KEYS.map(tb => {
      const r = rows.find(x => x.a === ta && x.b === tb);
      return `<td class="${r.fallback ? 'missing' : r.status}" data-key="${esc(r.intended)}" title="${esc(shownCode(r.intended))}${r.fallback ? ` (draws ${shownCode(r.drawnKey) || 'older design'})` : ''}">
        ${r.uri ? `<img src="${r.uri}" alt="" loading="lazy">` : '?'}<span>${r.fallback ? 'MISSING' : STATUS_LABEL[r.status]}</span></td>`;
    }).join('')}</tr>`).join('')}</table></div>
    <div class="dim dk-small">Rows are parent A's body, columns parent B's. Tap a cell for its image.</div>`;
  out.querySelectorAll('td[data-key]').forEach(td => td.addEventListener('click', () => showArt(td.dataset.key)));
}

function openPanel() { renderPanel(); panel.classList.add('open'); }
function closePanel() { panel.classList.remove('open'); }

/** Mount the dev kit (only when devKitOn()). Safe to call once at boot. */
export function initDevKit() {
  if (!devKitOn() || document.getElementById('devkit')) return;
  const btns = document.createElement('div');
  btns.id = 'devkit-btns';
  btns.innerHTML = `<button id="devkit-btn" title="Dev kit">🛠️</button><button id="devkit-report" title="Report this">🐞</button>`;
  document.body.appendChild(btns);
  panel = document.createElement('aside');
  panel.id = 'devkit';
  panel.innerHTML = `<div class="dk-head"><b>🛠️ Dev kit</b><span class="dim dk-small">${devSlot()} save</span><button id="devkit-close">✕</button></div>
    <div class="dk-content"></div>`;
  document.body.appendChild(panel);
  document.getElementById('devkit-btn').addEventListener('click', () => (panel.classList.contains('open') ? closePanel() : openPanel()));
  document.getElementById('devkit-close').addEventListener('click', closePanel);
  document.getElementById('devkit-report').addEventListener('click', showBugNote);
  if (devSlot() === 'dev') toast('🧪 Dev kit on: playing the DEV save (your real save is untouched).');
}
