// ============================================================================
// ui_battle.js: the Sparring Ring tab and the fight screen (rules: ADR 0021).
// The lobby shows the rival and its big move before the keeper chooses a fighter. The fight plays in the modal (the
// 1 s tab re-render never touches it): basics fire on their own every CONFIG.battle.stepMs and charge energy; the
// keeper has three actions, the class counter, the other class skill and the element special. A tapped action is
// queued for the fighter's next turn; a second tap cancels it. When the rival warns of its big move the keeper gets
// CONFIG.battle.warningMs to answer; something already queued stays queued, and one tap switches to the counter.
// The first warning a keeper can answer waits for them, as a lesson (S.battle.coached).
// Every choice goes to finishSpar(), which replays the fight and decides the result; the page only shows it.
// Leaving mid-fight walks away: no reward, no penalty.
// ============================================================================

import { CONFIG, ELEMENTS } from './config.js';
import { S } from './state.js';
import {
  registerTab, tabHTML, cardsKey, mountArt, openModal, closeModal, showCreatureModal, esc, fmt, toast,
  renderResources, renderActiveTab, levelText, COIN, ESS,
} from './ui.js';
import {
  startBattle, stepBattle, cantUse, counterOf, isAnswer, answerText, moveInfoFor, moveDesc, moveTag, moveCostOf,
  movesOf, makeOpponent, matchupMult,
} from './battle.js';
import {
  beginSpar, currentRival, newRivalOffer, nextRival, rivalXpFor, riskMult, finishSpar, abandonSpar, activeSpar, winReward, paidWinsLeft, isCoached, setCoached,
} from './sparring.js';
import { allowanceText, refillsInMs, spanText, clockBehind, CLOCK_MOVED_BACK } from './limits.js';
import { saveGame } from './save.js';
import { canAfford } from './wallet.js';
import { breakPoint, adButtonHtml, onAdButton } from './ui_ads.js'; // ADR 0020
import { displayName, grown, levelOf, xpToNext } from './creature.js';
import { xpFightsLeft } from './growth.js';
import { resolveCreatureArt } from './art.js';
import { mirrorInRing } from './art_facing.js';
import { reducedMotion, playNotes } from './ui_fusion_reveal.js';

registerTab('ring', renderLobby);

// What the lobby shows (never saved): the picked fighter and the seed of the rival on offer.
let pickedId = null;

// Cinder's Ring tour registers itself here (ui_tutorial.js; this module never imports it).
let ringVisitHook = null; // called whenever the Ring tab renders
export function setRingVisitHook(fn) { ringVisitHook = fn; }

const elementLabel = c => ELEMENTS[c.element]?.label ?? '';
const nameOf = c => esc(displayName(c));
const sceneOf = c => `--scene:var(--zone-${c.element})`;

/** When the next paid win comes (brief 076: the 4-hour clock); while the clock guard holds, that it moved back. */
const refillText = () => (clockBehind() ? `on hold, ${CLOCK_MOVED_BACK}` : `in ${spanText(refillsInMs('paidWins'))}`);

// --- The lobby -----------------------------------------------------------------

function renderLobby(panel) {
  ringVisitHook?.();
  const creatures = Object.values(S.creatures);
  if (!creatures.length) {
    tabHTML(panel, `<div class="section">${lobbyHead()}<div class="dim">No monsters yet. Hatch an egg in the Shop.</div></div>`);
    return;
  }
  const fighter = S.creatures[pickedId] || creatures[0];
  pickedId = fighter.id;
  const rivalSeed = currentRival().seed, rival = makeOpponent(grown(fighter), rivalSeed);
  const railAt = panel.querySelector('#ring-roster')?.scrollLeft;
  const key = `${cardsKey(creatures)}|${pickedId}|${rivalSeed}`;
  if (tabHTML(panel, lobbyHtml(creatures, fighter, rival), true, key)) return; // a tick keeps unchanged markup

  mountArt(panel.querySelector('#ring-scout .rg-art'), rival);
  const rail = panel.querySelector('#ring-roster');
  for (const tile of rail.querySelectorAll('button')) mountArt(tile.querySelector('.rg-art'), S.creatures[tile.dataset.id]);
  if (railAt !== undefined) rail.scrollLeft = railAt;
  rail.addEventListener('click', e => {
    const tile = e.target.closest('button[data-id]');
    if (!tile) return;
    pickedId = tile.dataset.id;
    renderLobby(panel);
    panel.querySelector('#ring-roster [aria-pressed="true"]')?.focus({ preventScroll: true });
  });
  panel.querySelector('#ring-card').addEventListener('click', () => showCreatureModal(fighter));
  panel.querySelectorAll('[data-rival]').forEach(b => b.addEventListener('click', () => { bringRival(b.dataset.rival || null); document.querySelector('#ring-new-rival')?.focus({ preventScroll: true }); }));
  panel.querySelector('#ring-rival-more [data-ad]')?.addEventListener('click', () => onAdButton('rivals'));
  panel.querySelector('#btn-spar').addEventListener('click', () => startFight(fighter.id, { coach: !isCoached() }));
  panel.querySelector('#btn-practise').addEventListener('click', () => startFight(fighter.id, { coach: true }));
}

/** Bring the next rival into the lobby (free after a win, else a skip or `pay`). True when a new one is there. */
function bringRival(pay = null) {
  const res = nextRival(pay);
  if (!res.ok) { toast(res.why, 'bad'); return false; }
  saveGame();
  renderResources();
  renderActiveTab();
  return true;
}

/** The new-rival button, with what it costs; with no free skip left, every way to get another (ADR 0023). */
function newRivalHtml() {
  const o = newRivalOffer();
  if (o.free) return `<button id="ring-new-rival" class="primary" data-rival="">Next rival · beaten!</button>`;
  if (o.left) return `<button id="ring-new-rival" class="ghost" data-rival="">New rival · ${o.left} left</button>`;
  const when = clockBehind() ? `on hold, ${CLOCK_MOVED_BACK}` : `in ${spanText(refillsInMs('newRivals'))}`;
  const buy = (k, icon) => `<button ${k === 'coins' ? 'id="ring-new-rival" ' : ''}class="ghost" data-rival="${k}" ${canAfford({ [k]: o.price[k] }) ? '' : 'disabled'}>${fmt(o.price[k])} ${icon}</button>`;
  return `<div id="ring-rival-more"><small>Beat this rival and the next one is free. Or bring a new one:</small>
    <div class="row">${o.price ? buy('coins', COIN) + buy('essence', ESS) : ''}</div>
    ${adButtonHtml('rivals')}<small class="dim">${CONFIG.limits.allowances.newRivals.refill} free ones ${when}</small></div>`;
}

function lobbyHead() {
  const rec = S.battle;
  return `<div class="rg-head"><h2><i class="tw-icon" data-tab="ring"></i> Sparring Ring</h2>
    <span class="dim"><b class="num">${rec.wins}</b> won · streak <b class="num">${rec.streak}</b></span></div>`;
}

function lobbyHtml(creatures, fighter, rival) {
  const threat = moveInfoFor(rival, movesOf(rival)[1]);
  const counter = counterOf(fighter);
  const cost = moveCostOf(fighter, counter);
  return `<div class="section rg-lobby">
    ${lobbyHead()}
    <div class="rg-scout" id="ring-scout" style="${sceneOf(rival)}">
      <div class="rg-art"></div>
      <div class="rg-scout-info">
        <span class="rg-label">Wild rival · ${elementLabel(rival)}</span>
        <b class="rg-name">${nameOf(rival)}</b>
        <span>Big move: ${threat.icon} <b>${threat.name}</b> <span class="dim">(${moveTag(threat.id)})</span></span>
        ${newRivalHtml()}
      </div>
    </div>
    <h3>Choose your fighter</h3>
    <div id="ring-roster">${creatures.map(c => tileHtml(c, c.id === fighter.id, rival)).join('')}</div>
    <div id="ring-pick">
      <div class="row spread"><b>${nameOf(fighter)}</b><span class="dim">${levelText(fighter)}</span>
        <button id="ring-card" class="ghost">View card</button></div>
      <p><b class="gold">${moveInfoFor(fighter, counter).name}</b> is the counter: it ${answerText(counter)}.
        ${isCoached() ? `Keep ${cost} energy ready for it.` : 'The first warning waits for you, so you can try it.'}</p>
      <button id="btn-spar" class="primary">Start sparring</button>
      <div class="rg-rewards" id="ring-rewards">${rewardsLine(fighter, rival)}</div>
    </div>
    <details class="rg-rules"><summary>Rules and rewards</summary>${rulesHtml()}</details>
  </div>`;
}

function tileHtml(c, on, rival) {
  const edge = matchupMult(c.element, rival.element);
  const [cls, word] = edge > 1 ? ['good', 'Advantage'] : edge < 1 ? ['bad', `Risky ×${CONFIG.battle.riskyWinMult}`] : ['dim', 'Even'];
  return `<button data-id="${esc(c.id)}" aria-pressed="${on}"><span class="rg-art"></span>
    <b>${nameOf(c)}</b><small>${elementLabel(c)} · ${levelText(c)}</small><em class="${cls}">${word}</em></button>`;
}

/** What this fighter can still learn from this rival. */
function xpLine(fighter, rival) {
  if (xpFightsLeft() <= 0) return 'today\'s XP is all earned';
  const { win, loss } = rivalXpFor(fighter, rival);
  return win <= 0 ? 'no more XP from this rival: meet a new one' : loss > 0 ? `+${win} XP (or +${loss} for trying)` : `+${win} XP if you win this time`;
}

function rewardsLine(fighter, rival) {
  const pay = winReward(fighter, rival), risky = riskMult(fighter, rival) > 1;
  const coins = paidWinsLeft() > 0 ? `Win: ${fmt(pay.coins)} ${COIN} + ${pay.essence} ${ESS}` : `Next paid win ${refillText()}`;
  return `${risky ? `<b class="gold">Risky: a win pays ×${CONFIG.battle.riskyWinMult}</b><br>` : ''}${coins} · ${xpLine(fighter, rival)}`;
}

function rulesHtml() {
  const X = CONFIG.battle.xp;
  return `<p>Basic moves fire on their own and charge your energy. Tap an action to use it on your next turn; tap it
      again to change your mind. When the rival glows with a warning, your counter lights up: used in time, it stops the
      big move and leaves the rival exposed for extra damage.</p>
    <p>An element that beats the other hits ×${CONFIG.battle.overcomeMult}. Win a Risky fight and it pays ×${CONFIG.battle.riskyWinMult} coins and XP. The rival always matches your fighter's level.
      While it spars, your fighter earns nothing on its island. Not winning costs nothing.</p>
    <p id="ring-paid">Paid wins: <b>${allowanceText('paidWins')}</b></p>
    <p id="ring-xp">${xpFightsLeft() > 0
      ? `Fights that give XP today: <b>${xpFightsLeft()}/${X.fullFightsPerDay}</b> (a win +${X.win} XP, a close call +${X.loss})`
      : `All ${X.fullFightsPerDay} XP fights used today. XP comes back tomorrow.`}</p>
    <p>Each rival has one win's XP to teach each fighter. Beat it and the next rival is free; to skip one you haven't beaten
      you have ${CONFIG.limits.allowances.newRivals.refill} free goes every 4 hours.</p>
    <button id="btn-practise" class="ghost">Spar with a practice pause</button>`;
}

// --- The fight -------------------------------------------------------------------

let lastFight = null; // the last fight played on this page (tests replay it)

/** The last fight this page played: what it started from and what the page showed. For tests. */
export function fightRecord() { return lastFight; }

/** The fight's three actions, in button order: the class counter, the other class skill, the element special. */
export function actionsOf(c) {
  const [, special, ...skills] = movesOf(c);
  return [counterOf(c), skills.find(id => !isAnswer(id)), special];
}

/**
 * Open a fight. `rival` (with its `seed`) is a rematch against the same rival; `coach` makes the first warning a lesson.
 * One view object `v` holds what the screen is doing; the fight itself is v.b (battle.js).
 */
function startFight(creatureId, { seed = currentRival().seed, rival = null, coach = false } = {}) {
  const started = beginSpar(creatureId, seed, { rival, coach });
  if (!started.ok) { toast(started.why, 'bad'); return; }
  saveGame();
  renderResources();
  const b = startBattle(started.fighter, started.rival, started.spar.seed, { coach });
  lastFight = { seed, coach, fighter: started.fighter, rival: started.rival, b };

  const modal = openModal(fightHtml(b, started.spar.id));
  modal.classList.add('ring-modal');
  const v = {
    b, sparId: started.spar.id, creatureId, seed, rival: started.rival, modal, root: modal.querySelector('#fight'),
    counter: counterOf(b.you.c), actions: actionsOf(b.you.c),
    queued: null,     // the action the fighter uses on its next turn
    paused: false, over: false,
    lesson: false, taught: false, // the lesson's warning is waiting for the keeper / has been shown
    timer: null, dueAt: 0, left: 0, clock: null, // the wait before the next action, and its bar
    missed: 0, broke: 0, // warnings let through with a counter ready / without the energy (the losing tip)
  };
  for (const [side, creature] of [['you', S.creatures[creatureId]], ['foe', started.rival]]) {
    const actor = part(v, `.rg-actor.${side}`);
    actor.classList.toggle('mirror', mirrorInRing(resolveCreatureArt(creature)?.key, side));
    mountArt(actor.querySelector('.rg-art'), creature);
  }
  wireFight(v);
  nextTurn(v);
}

const part = (v, sel) => v.root.querySelector(sel);

function fightHtml(b, sparId) {
  const energyMax = CONFIG.battle.maxEnergy;
  const meter = f => `<div class="rg-meter ${f.side}">
      <span class="rg-label">${f.side === 'you' ? 'You' : 'Rival'} · ${elementLabel(f.c)}</span>
      <b>${nameOf(f.c)}</b><div class="rg-bar hp"><i></i></div><small class="num"></small><small class="rg-status"></small></div>`;
  const button = (id, i) => {
    const m = moveInfoFor(b.you.c, id);
    return `<button data-move="${id}" title="${esc(moveDesc(id, b.you.c))}"><span>${m.icon} <span class="num">${moveCostOf(b.you.c, id)}</span></span>
      <b>${m.name}</b><small></small><span class="rg-key" aria-hidden="true">${i + 1}</span></button>`;
  };
  return `<div id="fight" data-spar="${sparId}" style="${sceneOf(b.foe.c)}">
    <div class="rg-head"><button id="fight-leave" class="ghost">Leave</button><b>Sparring Ring</b><button id="fight-pause" class="ghost">Pause</button></div>
    <div class="rg-field">
      <div class="rg-meters">${meter(b.you)}${meter(b.foe)}</div>
      <div class="rg-actors"><div class="rg-actor you"><div class="rg-art"></div></div><div class="rg-actor foe"><div class="rg-art"></div></div></div>
      <div id="fight-line"></div>
    </div>
    <div class="rg-controls">
      <div id="fight-signal" role="status"><b></b><small></small><div class="rg-clock"><i></i></div></div>
      <div class="rg-energy"><b>Energy</b><div class="rg-bar"><i></i></div><span class="num"></span><span class="dim">/${energyMax}</span></div>
      <div id="fight-actions">${actionsOf(b.you.c).map(button).join('')}</div>
    </div>
  </div>`;
}

function wireFight(v) {
  part(v, '#fight-actions').addEventListener('click', e => {
    const btn = e.target.closest('button[data-move]');
    if (btn && !btn.disabled) chooseAction(v, btn.dataset.move);
  });
  part(v, '#fight-pause').addEventListener('click', () => (v.paused ? resume(v) : pause(v)));
  part(v, '#fight-leave').addEventListener('click', closeModal);
  const onHidden = () => { if (document.visibilityState === 'hidden') pause(v); };
  const onKey = e => {
    if (v.over || e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
    const btn = part(v, '#fight-actions').children[Number(e.key) - 1];
    if (btn) btn.click();
    else if (e.key === 'p' || e.key === 'P') part(v, '#fight-pause').click();
  };
  document.addEventListener('visibilitychange', onHidden);
  document.addEventListener('keydown', onKey);
  // The window can close in several ways (Leave, Escape, a tap outside, another window over it): one place notices.
  const backdrop = v.modal.parentElement;
  const watch = new MutationObserver(() => {
    if (v.root.isConnected && !backdrop.classList.contains('hidden')) return;
    watch.disconnect();
    document.removeEventListener('visibilitychange', onHidden);
    document.removeEventListener('keydown', onKey);
    if (!document.getElementById('fight') || backdrop.classList.contains('hidden')) v.modal.classList.remove('ring-modal');
    walkAway(v);
  });
  watch.observe(backdrop, { attributes: true, attributeFilter: ['class'] });
  watch.observe(v.modal, { childList: true });
}

/** The window went away. A fight still on is walked away from; a settled one is already counted. */
function walkAway(v) {
  clearTimeout(v.timer);
  if (v.over) return;
  v.over = true;
  if (activeSpar()?.id !== v.sparId) return;
  abandonSpar();
  saveGame();
  toast('🏳️ You left the ring. No reward, no penalty.');
  renderActiveTab();
}

// --- Time: one action, then a wait, then the next ----------------------------------

const warned = v => v.b.next === 'you' && !!v.b.foe.signal;
/** The counter is open only on the keeper's own warned turn, never while the rival's big move is landing. */
const canUse = (v, id) => !cantUse(v.b, 'you', id) && (id !== v.counter || warned(v));

/** Set up the wait before the next action. A warning gets longer; the lesson's warning waits for the keeper. */
function nextTurn(v) {
  if (warned(v)) {
    v.lesson = v.b.coach && !v.taught && canUse(v, v.counter);
    if (v.lesson) v.taught = true;
    sound('warning');
  }
  wait(v, warned(v) ? CONFIG.battle.warningMs : CONFIG.battle.stepMs);
  paint(v);
}

function wait(v, ms) {
  clearTimeout(v.timer);
  v.clock?.cancel();
  v.clock = null;
  v.left = ms;
  if (v.paused || v.lesson) return;
  v.dueAt = performance.now() + ms;
  v.clock = part(v, '.rg-clock i').animate([{ transform: 'scaleX(1)' }, { transform: 'scaleX(0)' }], { duration: ms, fill: 'forwards' });
  v.timer = setTimeout(() => act(v), ms);
}

function pause(v) {
  if (v.paused || v.over) return;
  v.paused = true;
  clearTimeout(v.timer);
  v.clock?.pause();
  if (!v.lesson) v.left = Math.max(CONFIG.ui.ring.resumeMinMs, v.dueAt - performance.now());
  paint(v);
}

function resume(v) {
  if (!v.paused || v.over) return;
  v.paused = false;
  wait(v, v.left);
  paint(v);
}

/** A tap on an action: queue it, or cancel it if it was queued. On a warning a tap on the counter replaces whatever
 *  was queued. In the lesson the counter goes at once. */
function chooseAction(v, id) {
  if (v.over || v.paused) return;
  v.queued = v.queued === id ? null : id;
  if (v.lesson && v.queued === v.counter) {
    v.lesson = false;
    setCoached(true);
    act(v);
    return;
  }
  paint(v);
}

function act(v) {
  if (v.over || v.paused || v.lesson) return;
  const { b } = v;
  const mine = b.next === 'you';
  const choice = mine ? v.queued : null;
  if (mine) v.queued = null;
  const letThrough = !warned(v) || choice === v.counter ? null : canUse(v, v.counter) ? 'missed' : 'broke';
  const before = b.counters;
  const events = stepBattle(b, choice);
  if (letThrough && b.foe.signal && !b.foe.status.taunted) v[letThrough]++; // a big move stopped some other way wasn't let through
  showAction(v, events, b.counters > before);
  if (b.over) settle(v);
  else nextTurn(v);
}

// --- What the screen shows -----------------------------------------------------------

function setText(el, text) { // emoji become icons (ui_icons.js): only rewrite what changed
  if (el.dataset.v !== text) { el.dataset.v = text; el.textContent = text; }
}

const STATUS_WORDS = {
  burn: 'burning', chill: 'chilled', thorns: 'thorns', vulnerable: 'exposed', taunted: 'silenced', weakened: 'weakened',
  foresight: 'foresight', braced: 'braced', ward: 'warded',
};

function paint(v) {
  const { b } = v;
  for (const f of [b.you, b.foe]) {
    const meter = part(v, `.rg-meter.${f.side}`);
    meter.querySelector('.rg-bar i').style.width = `${100 * f.hp / f.maxHp}%`;
    setText(meter.querySelector('small'), `${f.hp}/${f.maxHp} HP${f.shield ? ` +${f.shield} shield` : ''}`);
    setText(meter.querySelector('.rg-status'), Object.keys(f.status).map(k => STATUS_WORDS[k]).join(' · '));
  }
  part(v, '.rg-energy .rg-bar i').style.width = `${100 * b.you.energy / CONFIG.battle.maxEnergy}%`;
  setText(part(v, '.rg-energy .num'), String(b.you.energy));
  const warning = warned(v);
  for (const btn of part(v, '#fight-actions').children) {
    const id = btn.dataset.move, queued = v.queued === id, isCounter = id === v.counter;
    btn.disabled = v.over || v.paused || (v.lesson && !isCounter) || (!queued && !canUse(v, id));
    btn.classList.toggle('queued', queued);
    btn.classList.toggle('answer', warning && isCounter && !queued && !btn.disabled);
    btn.setAttribute('aria-pressed', String(queued));
    setText(btn.querySelector('small'), queued ? 'Queued' : isCounter && !warning ? 'On a warning' : moveTag(id, b.you.c));
  }
  setText(part(v, '#fight-pause'), v.paused ? 'Resume' : 'Pause');
  const signal = part(v, '#fight-signal');
  const [title, text] = signalText(v);
  signal.classList.toggle('alarm', warning && !v.paused);
  setText(signal.querySelector('b'), title);
  setText(signal.querySelector('small'), text);
  part(v, '.rg-actor.foe').classList.toggle('winding', !!b.foe.signal && !v.over);
}

/** The two lines of the signal box: what is happening, and what the keeper can do about it. */
function signalText(v) {
  const { b } = v;
  const name = id => moveInfoFor(b.you.c, id).name;
  const counter = name(v.counter), cost = moveCostOf(b.you.c, v.counter);
  if (v.paused) return ['Paused', 'Resume when you\'re ready.'];
  if (warned(v)) {
    const title = `Warning! ${moveInfoFor(b.foe.c, b.foe.signal).name} is coming`;
    if (v.queued === v.counter) return [title, `${counter} is ready.`];
    if (v.lesson) return [title, `Take your time. Tap ${counter}: it ${answerText(v.counter)}.`];
    if (b.you.status.taunted) return [title, 'You are silenced, so only your basic can fire.'];
    if (!canUse(v, v.counter)) return [title, `${counter} needs ${cost} energy. Save some for next time.`];
    if (v.queued) return [title, `${name(v.queued)} is queued. Tap ${counter} to counter instead.`];
    return [title, `Tap ${counter} to counter!`];
  }
  if (v.queued) {
    const short = b.you.energy - moveCostOf(b.you.c, v.queued) < cost;
    return [`${name(v.queued)} is queued`, short ? 'Leaves too little to counter. Tap again to cancel.' : 'Tap again to cancel.'];
  }
  const next = b.foe.shown ? `Foresight: ${moveInfoFor(b.foe.c, b.foe.shown).name} is next.` : `Keep ${cost} energy for ${counter}.`;
  return [b.next === 'you' ? 'Your turn' : 'Rival\'s turn', next];
}

const COUNTER_WORDS = { block: 'Blocked!', break: 'Interrupted!', ward: 'Warded!', fizzle: 'Fizzled!' };

/** One action's look and sound, from the events the engine emits. */
function showAction(v, events, countered) {
  const { b } = v;
  const move = events.find(e => e.kind === 'move');
  const side = move?.side ?? 'foe';
  const said = events.find(e => e.kind === 'counter') || events.find(e => e.kind === 'dodge') || events.find(e => e.kind === 'fizzle');
  const info = move ? moveInfoFor(b[side].c, move.move) : null;
  const line = part(v, '#fight-line');
  setText(line, said ? said.text : info ? `${side === 'you' ? 'You' : 'Rival'}: ${info.name}` : '');
  line.classList.toggle('counter', countered);

  let n = 0;
  for (const e of events) {
    const actor = e.side && part(v, `.rg-actor.${e.side}`);
    if (!actor) continue;
    if (e.kind === 'damage') {
      const soaked = e.hp === 0 && e.amount > 0;
      if (soaked) floatText(actor, 'soaked', 'fl-word', n++);
      else floatText(actor, `-${e.hp ?? e.amount}${e.crit ? '!' : ''}`, e.crit ? 'fl-dmg fl-crit' : 'fl-dmg', n++);
      flinch(actor, e.side);
    } else if (e.kind === 'heal' && e.amount > 0) floatText(actor, `+${e.amount}`, 'fl-heal', n++);
    else if (e.kind === 'dodge') floatText(actor, 'Dodged!', 'fl-word fl-counter', n++);
    else if (e.kind === 'fizzle') floatText(actor, 'fizzle', 'fl-word', n++);
    else if (e.kind === 'counter') floatText(actor, COUNTER_WORDS[e.how], 'fl-word fl-counter', n++);
  }
  if (move) lunge(part(v, `.rg-actor.${side}`), side);
  sound(countered ? 'counter' : info?.builder ? 'hit' : 'skill');
}

function floatText(actor, text, cls, i) {
  const R = CONFIG.ui.ring;
  const span = document.createElement('span');
  span.className = `fl ${cls}`;
  span.textContent = text;
  span.style.top = `${R.floatTopPct + (i % R.floatRows) * R.floatRowPct}%`;
  span.style.animationDelay = `${i * R.floatStaggerMs}ms`;
  actor.appendChild(span);
  setTimeout(() => span.remove(), R.floatMs);
}

/** The attacker leans toward its rival; only the actor moves, so a mirrored picture still goes the right way. */
function lunge(actor, side) {
  if (reducedMotion()) return;
  const R = CONFIG.ui.ring;
  const x = side === 'you' ? R.lungePct : -R.lungePct;
  actor.animate([{ transform: 'none' }, { transform: `translateX(${x}%) scale(${R.lungeScale})` }, { transform: 'none' }],
    { duration: R.lungeMs, easing: 'ease-out' });
}

function flinch(actor, side) {
  if (reducedMotion()) return;
  const R = CONFIG.ui.ring;
  const x = side === 'you' ? -R.flinchPct : R.flinchPct;
  actor.querySelector('.rg-art').animate([{ transform: `translateX(${x}%)`, opacity: 0.6 }, { transform: 'none', opacity: 1 }],
    { duration: R.flinchMs, delay: R.flinchDelayMs });
}

/** The Ring's sounds go through the game's one audio context, so mute and a hidden tab silence them too. */
function sound(name) { playNotes(CONFIG.ui.ring.sounds[name]); }

// --- The result ------------------------------------------------------------------------

const CLOSE_TITLES = ['So close!', 'Nearly had it!', 'Almost!'];        // rival left on a sliver of HP
const BRAVE_TITLES = ['What a fight!', 'Good scrap!', 'Great effort!']; // rival still had plenty left

function settle(v) {
  v.over = true;
  clearTimeout(v.timer);
  const res = finishSpar(v.sparId, v.b.taps); // the replay decides who won and what it pays
  saveGame();
  renderResources();
  renderActiveTab();
  if (!res.ok) { closeModal(); toast(res.why, 'bad'); return; }
  const won = res.winner === 'you';
  sound(won ? 'win' : 'close');
  v.root.innerHTML = resultHtml(v, res, won);
  mountArt(part(v, '.rg-art'), S.creatures[v.creatureId]);
  const again = coach => startFight(v.creatureId, { seed: v.seed, rival: v.rival, coach });
  part(v, '#fight-again').addEventListener('click', () => again(!isCoached()));
  part(v, '#fight-next')?.addEventListener('click', () => { if (bringRival()) closeModal(); });
  part(v, '#fight-practise')?.addEventListener('click', () => again(true));
  // Closing the result is a natural break (ADR 0020): an interstitial may show there, never before a rematch or practice.
  part(v, '#fight-leave').addEventListener('click', () => { closeModal(); breakPoint('ring'); });
}

function resultHtml(v, res, won) {
  const { b } = v;
  const close = b.foe.hp / b.foe.maxHp <= CONFIG.battle.closeCallHp;
  const titles = close ? CLOSE_TITLES : BRAVE_TITLES;
  const counters = `${res.counters} big move${res.counters === 1 ? '' : 's'} countered`;
  const pay = res.reward ? `+${fmt(res.reward.coins)} ${COIN} +${res.reward.essence} ${ESS}` : '';
  return `<div id="fight-result" class="${won ? 'win' : 'close'}">
    ${won ? confetti() : ''}
    <div class="rg-result-top"><span class="rg-label">${counters}</span>
      <h2>${won ? 'Victory!' : titles[b.seed % titles.length]}</h2><div class="rg-art"></div></div>
    <div class="rg-result-body">
      ${pay ? `<div class="rg-pay">${pay}</div>` : ''}
      ${won && res.capped ? `<p>Bragging rights! Next paid win ${refillText()}.</p>` : ''}
      ${xpHtml(S.creatures[v.creatureId], res.xp)}
      <p id="fight-tip">${won ? winLine(b) : tipHtml(v, close)}</p>
    </div>
    <div class="rg-result-actions">
      ${won ? '<button id="fight-next" class="primary">Next rival</button>' : ''}
      <button id="fight-again" ${won ? '' : 'class="primary"'}>Rematch${won && !res.xp.capped ? ' (no XP)' : ''}</button>
      ${won ? '' : '<button id="fight-practise">Practise the counter</button>'}
      <button id="fight-leave">Back to the Ring</button>
    </div>
  </div>`;
}

const winLine = b => `${b.you.hp} HP to spare${S.battle.streak > 1 ? ` · ${S.battle.streak} wins in a row!` : '.'}`;

/** One thing to do differently next time, picked from how this fight went. */
function tipHtml(v, close) {
  const { b } = v;
  const counter = `<b>${moveInfoFor(b.you.c, v.counter).name}</b>`, special = `<b>${moveInfoFor(b.you.c, v.actions[2]).name}</b>`;
  const lead = close ? `${nameOf(b.foe.c)} was down to ${b.foe.hp} HP. ` : '';
  if (v.missed > 0) return `${lead}Next time, tap ${counter} when it glows: ${v.missed} warning${v.missed === 1 ? '' : 's'} went unanswered.`;
  if (v.broke > 0) return `${lead}Keep ${moveCostOf(b.you.c, v.counter)} energy back, so ${counter} is ready when the warning comes.`;
  if (matchupMult(b.you.c.element, b.foe.c.element) < 1) return `${lead}${elementLabel(b.foe.c)} resists ${elementLabel(b.you.c)}. Try a fighter marked Advantage.`;
  return `${lead}Good counters! Spend spare energy on ${special} right after one, while the rival is exposed.`;
}

/** What the fight's XP did (brief 058): XP gained, the bar to the next level, a level-up, a new stage. */
function xpHtml(c, xp) {
  const X = CONFIG.battle.xp;
  if (xp.spent) return '<div class="rg-xp" id="fight-xp">No more XP from this rival. Meet a new one!</div>';
  if (xp.capped) return `<div class="rg-xp" id="fight-xp">No XP: today's ${X.fullFightsPerDay} XP fights are used.</div>`;
  const level = levelOf(c) ?? 1, need = xpToNext(level);
  const up = xp.to > xp.from ? ` · <b class="gold">Level up! Lv ${xp.to}</b>${xp.stageUp ? ` <b class="gold">Now a ${xp.stageUp}!</b>` : ''}` : '';
  const pool = xp.toPool > 0 ? ` · ${xp.toPool} to the XP pool` : '';
  const bar = need === null ? '' : `<div class="rg-bar xp"><i style="width:${Math.min(100, 100 * c.xp / need)}%"></i></div>
    <small>${need - c.xp} XP to level ${level + 1}${landmark(level)}</small>`;
  return `<div class="rg-xp" id="fight-xp"><b>+${xp.gained} XP</b>${up}${pool}${bar}</div>`;
}

function landmark(level) {
  const { kid, teen } = CONFIG.growth.stageMinLevel;
  if (level < kid) return ` · grows into a kid at ${kid}`;
  if (level < teen) return ` · grows into a teen at ${teen}`;
  return ` · signature move at ${CONFIG.growth.maxLevel}`;
}

/** Cosmetic confetti: fixed positions from the index (no randomness). */
function confetti() {
  const bits = ['🎉', '✨', '🪙', '⭐', '🎊', '💠'], R = CONFIG.ui.ring;
  return `<div class="confetti" aria-hidden="true">${Array.from({ length: R.confetti }, (_, i) =>
    `<span style="left:${(i * 37) % 100}%;animation-delay:${(i % 7) * 0.12}s">${bits[i % bits.length]}</span>`).join('')}</div>`;
}
