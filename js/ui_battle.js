// ============================================================================
// ui_battle.js — the Sparring Ring tab and the fight screen (brief 006).
// The tab picks a fighter (and a tap charge, brief 067); the fight plays in the modal (the 1s tab re-render
// never touches it). Builder moves fire on their own every CONFIG.battle.stepMs;
// the keeper taps the energy bar to fill it and taps a special to fire it on the
// fighter's next action. Both kinds of tap go to finishSpar(), which replays them.
// Brief 069 (Eugene, option A): four move buttons in a fixed order, 1 the basic
// (lit as "auto"; tapping it cancels a queued special), 2-3 the class moves,
// 4 the element special. Bar taps count on basic turns only, so while a special
// is set to fire the bar is dimmed and taps show no "+N".
// Brief 073 (the Ring feels live): a bar tap shows on the bar at once; a special
// queued for your turn fires within CONFIG.battle.fireMs; hits shake, crits
// flash, numbers float; the rival's signalled big move shows on its card
// ("Winding up") and the class move that answers it glows. The engine and its
// order of actions are untouched: the page only changes when it calls stepBattle().
// Closing the modal mid-fight walks away: no reward, no penalty.
// ============================================================================

import { CONFIG, ELEMENTS } from './config.js';
import { S } from './state.js';
import { registerTab, tabHTML, cardsKey, creatureCard, mountArt, openModal, closeModal, esc, fmt, toast, renderResources, renderActiveTab, elementIcons, movesHtml, levelText, COIN, ESS, REL } from './ui.js';
import { startBattle, stepBattle, cantUse, moveInfo, moveInfoFor, moveDesc, moveCostOf, matchupMult, tapGain, tapMultOf, tapEnergy, isAnswer } from './battle.js';
import { beginSpar, finishSpar, abandonSpar, activeSpar, winReward, paidWinsLeft, tapChargeKeys, tapChargesOwned, buyTapCharge } from './sparring.js';
import { allowanceText, refillsInMs, spanText, clockBehind, CLOCK_MOVED_BACK } from './limits.js';

/** When the next paid win comes (brief 076: the 4-hour clock); while the clock guard holds, that it moved back (brief 079). */
const refillText = () => (clockBehind() ? `on hold, ${CLOCK_MOVED_BACK}` : `in ${spanText(refillsInMs('paidWins'))}`);
import { saveGame } from './save.js';
import { adButtonHtml, onAdButton, breakPoint } from './ui_ads.js'; // ADR 0020
import { displayName } from './creature.js';
import { xpFightsLeft } from './growth.js';

registerTab('ring', render);

const B = CONFIG.battle;
let pickedId = null;
let pickedCharge = null; // the tap charge chosen for the next fight (a CONFIG.shop.tapCharges key), or null

// Hooks for Cinder's Ring tour (ui_tutorial.js registers them; this module never imports it).
let ringVisitHook = null;      // called whenever the Ring tab renders
let fightHold = () => false;   // true = hold the fight still while Cinder explains
export function setRingVisitHook(fn) { ringVisitHook = fn; }
export function setFightHold(fn) { fightHold = fn; }

function render(panel) {
  ringVisitHook?.();
  const rec = S.battle;
  const creatures = Object.values(S.creatures);
  if (pickedId && !S.creatures[pickedId]) pickedId = null;
  const picked = pickedId ? S.creatures[pickedId] : null;
  const left = paidWinsLeft();
  if (tabHTML(panel, `
    <div class="section">
      <h2 style="margin-bottom:2px"><i class="tw-icon" data-tab="ring"></i> Sparring Ring</h2>
      <div class="dim" style="font-size:.8rem">Pick a creature and fight a wild rival. Basic moves fire on their own:
        <b>tap the ⚡ bar</b> on basic turns to fill it. When the rival is <b>winding up</b> a big move,
        <b>answer it</b> with your glowing class move: perfect timing makes it stronger, but used with nothing to
        answer, it fires the rival up. Losing costs nothing.</div>
      <div class="ring-stats">
        <span>🏆 <b class="num">${rec.wins}</b> won</span>
        <span>💪 <b class="num">${rec.losses}</b> close call${rec.losses === 1 ? '' : 's'}</span>
        <span>🔥 streak <b class="num">${rec.streak}</b> (best ${rec.bestStreak})</span>
      </div>
      <div class="dim" style="font-size:.8rem" id="ring-paid">Paid wins: <b>${allowanceText('paidWins')}</b>${left > 0
        ? '' : '. Spar for fun until then.'}</div>
      <div class="dim" style="font-size:.8rem" id="ring-xp">${xpFightsLeft() > 0
        ? `Fights that give XP today: <b>${xpFightsLeft()}/${B.xp.fullFightsPerDay}</b> (a win +${B.xp.win} XP, a close call +${B.xp.loss})`
        : `All ${B.xp.fullFightsPerDay} XP fights used today. XP comes back tomorrow.`}</div>
    </div>
    ${picked ? `<div class="section" id="ring-pick">
      <div class="row spread"><b>${esc(displayName(picked))}</b><span class="dim">${elementIcons(picked)} ${levelText(picked)}</span></div>
      ${movesHtml(picked)}
      <div class="dim" style="font-size:.78rem;margin:6px 0">⏸️ While it spars, ${esc(displayName(picked))} earns nothing in its habitat.
        ${left > 0 ? `A win pays <b>${fmt(winReward(picked).coins)} ${COIN} + ${winReward(picked).essence} ${ESS}</b>.` : ''}</div>
      ${chargesHtml()}
      <button id="btn-spar" class="primary" style="width:100%;padding:12px;font-size:1rem">🥊 Spar!${pickedCharge ? ` (⚡×${CONFIG.battle.tap.multipliers[pickedCharge]})` : ''}</button>
    </div>` : ''}
    <div class="section">
      <h3 style="margin:0 0 6px">Choose your fighter</h3>
      ${creatures.length ? '<div class="card-grid" id="ring-roster"></div>' : '<div class="dim">No creatures yet. Hatch an egg in the Shop.</div>'}
    </div>`, true, `${cardsKey(creatures)}|${pickedId}`)) return; // launch fixes M3: a tick keeps unchanged markup and cards
  const grid = panel.querySelector('#ring-roster');
  if (grid) for (const c of creatures) {
    grid.appendChild(creatureCard(c, { selected: c.id === pickedId, onClick: () => { pickedId = c.id; render(panel); } }));
  }
  panel.querySelector('#btn-spar')?.addEventListener('click', () => startFight(picked));
  panel.querySelector('#ring-charges')?.addEventListener('click', e => {
    const buy = e.target.closest('button[data-buy]');
    if (buy) {
      const res = buyTapCharge(buy.dataset.buy);
      if (!res.ok) { toast(res.why, 'bad'); return; }
      pickedCharge = buy.dataset.buy;
      saveGame(); renderResources(); render(panel);
      return;
    }
    if (e.target.closest('button[data-ad]')) { onAdButton('tapCharge'); return; }
    const use = e.target.closest('button[data-use]');
    if (use) { pickedCharge = use.dataset.use === '' ? null : use.dataset.use; render(panel); }
  });
}

/** The tap charges block (brief 067): what each costs, how many are held, which one the next fight uses.
 *  Bought here, in the Ring, until the Meadow store arrives (build C). */
function chargesHtml() {
  if (pickedCharge && tapChargesOwned(pickedCharge) < 1) pickedCharge = null;
  const T = CONFIG.battle.tap;
  const rows = tapChargeKeys().map(k => {
    const own = tapChargesOwned(k);
    const cost = CONFIG.shop.tapCharges[k].essence;
    return `<div class="charge-row${pickedCharge === k ? ' on' : ''}">
      <button class="charge-use" data-use="${k}" ${own ? '' : 'disabled'}>⚡×${T.multipliers[k]} <span class="dim">(${own})</span></button>
      <button class="ghost charge-buy" data-buy="${k}" ${S.resources.essence >= cost ? '' : 'disabled'}>Buy ${cost} ${ESS}</button></div>`;
  }).join('');
  return `<div class="charges" id="ring-charges">
    <div class="row spread"><b style="font-size:.85rem">⚡ Tap charges</b>
      <button class="charge-use${pickedCharge ? '' : ' on'}" data-use="">No charge</button></div>
    <div class="dim" style="font-size:.74rem">One fight each: every tap on the energy bar adds ×N energy (up to
      ${T.energyCapPerAction}⚡ a move). Used up when the fight starts.</div>
    <div class="charge-grid">${rows}</div>
    ${adButtonHtml('tapCharge')}
  </div>`;
}


// --- The fight ---------------------------------------------------------------

let timer = null;
let lastFight = null; // the last fight played on this page (brief 073: tests replay it)

/** The last fight this page played: what finishSpar() was given and what the page showed. For tests. */
export function fightRecord() { return lastFight; }

function startFight(fighter) {
  if (!fighter) return;
  const charge = pickedCharge && tapChargesOwned(pickedCharge) > 0 ? pickedCharge : null;
  const r = beginSpar(fighter.id, undefined, charge);
  if (!r.ok) { toast(r.why, 'bad'); return; }
  pickedCharge = null; // a charge is for one fight
  saveGame();
  renderResources();
  // The page shows what the sealed boost gives; finishSpar() reads the boost itself, never this.
  const mult = tapMultOf(r.spar.boost);
  const b = startBattle(r.fighter, r.rival, r.spar.seed, r.spar.boost);
  const sparId = r.spar.id;
  let queued = null;
  let barTaps = 0; // taps on the energy bar for the fighter's next action
  lastFight = { seed: r.spar.seed, boost: r.spar.boost, fighter: r.fighter, rival: r.rival, b };
  const m = openModal(`
    <div class="fight" id="fight" data-spar="${sparId}">
      <div class="fighter foe">${sideHtml(b.foe, 'Rival')}</div>
      <div class="fight-log" id="fight-log"><div class="dim">${matchupLine(b)}</div></div>
      <div class="fighter you">${sideHtml(b.you, 'You', mult)}</div>
      <div class="specials" id="specials">
        ${buttonOrder(b.you.moves).map((id, i) => { const mv = moveInfoFor(b.you.c, id); const basic = i === 0; return `<button data-move="${id}"${basic ? ' data-basic="1"' : ''} title="${esc(moveDesc(id, b.you.c))}">
          <span class="mk">${i + 1}</span><span class="mi">${mv.icon}</span><span class="mn">${mv.name}</span><span class="dim">${basic ? 'Basic · auto' : `${moveCostOf(b.you.c, id)}⚡`}</span></button>`; }).join('')}
      </div>
      <div class="row spread" style="margin-top:8px">
        <span class="dim" style="font-size:.74rem" id="fight-hint">${HINT}</span>
        <button id="fight-leave" class="ghost">🏳️ Leave</button>
      </div>
    </div>`);
  mountArt(m.querySelector('.fighter.foe .fart'), b.foe.c);
  mountArt(m.querySelector('.fighter.you .fart'), b.you.c);
  const root = m.querySelector('#fight');

  const refresh = () => {
    // Brief 073: the bar shows a tap at once. Taps that will count (basic turns only) show as a lighter part of
    // the bar on top of the energy the engine holds; the engine adds them when the fighter's action fires.
    const pending = !b.over && !specialNext() ? Math.min(B.maxEnergy - b.you.energy, tapEnergy(barTaps, mult).energy) : 0;
    for (const f of [b.you, b.foe]) {
      const el = root.querySelector(`.fighter.${f.side}`);
      el.querySelector('.hp > div').style.width = `${100 * f.hp / f.maxHp}%`;
      setText(el.querySelector('.hp-num'), `${f.hp}/${f.maxHp}${f.shield ? ` +${f.shield}🛡️` : ''}`);
      el.querySelector('.en > div').style.width = `${100 * f.energy / B.maxEnergy}%`;
      const pend = f === b.you ? pending : 0;
      el.querySelector('.en > .pend')?.style.setProperty('width', `${100 * pend / B.maxEnergy}%`);
      el.querySelector('.en-num').textContent = String(f.energy + pend); // the bolt icon sits after it in the markup
      setText(el.querySelector('.fx'), statusIcons(f));
    }
    // The rival's signalled big move (or, after Seer foresight, its next move) on its card.
    const wind = root.querySelector('#windup');
    const next = b.over ? null : b.foe.signal || b.foe.shown;
    wind.classList.toggle('hidden', !next);
    wind.classList.toggle('signal', !!(next && b.foe.signal));
    if (next) { const mv = moveInfo(next); wind.textContent = b.foe.signal ? `⚠️ Winding up: ${mv.icon} ${mv.name}` : `👁️ Next: ${mv.icon} ${mv.name}`; }
    for (const btn of root.querySelectorAll('#specials button')) {
      if (btn.dataset.basic) { btn.disabled = b.over; btn.classList.toggle('queued', !queued); continue; }
      const why = cantUse(b, 'you', btn.dataset.move);
      btn.disabled = b.over || !!why;
      btn.classList.toggle('queued', queued === btn.dataset.move);
      btn.classList.toggle('answer', !b.over && !!b.foe.signal && !why && isAnswer(btn.dataset.move));
    }
    // Taps count on basic turns only (brief 069): dim the bar while a special is set to fire.
    const off = specialNext();
    root.querySelector('#tap-energy').classList.toggle('off', off);
    root.querySelector('#fight-hint').textContent = off ? 'Basic turns only: the ⚡ bar fills again after your special. Tap 1 Basic to cancel it.' : HINT;
  };
  // Will the fighter's next action be a special? The engine decides from the same state when it steps.
  const specialNext = () => !!queued && !cantUse(b, 'you', queued);

  const stop = () => { clearTimeout(timer); timer = null; };
  let dueAt = 0;
  const schedule = ms => { clearTimeout(timer); dueAt = performance.now() + ms; timer = setTimeout(tick, ms); };
  // A special queued for the fighter's turn fires within a beat (brief 073). Only the wait changes: the same
  // stepBattle() call comes next either way, so the order of actions and the replay are the same.
  const fireSoon = () => {
    const beat = Math.min(B.fireMs, B.stepMs);
    if (timer && b.next === 'you' && specialNext() && dueAt - performance.now() > beat) schedule(beat);
  };
  const done = () => {
    stop();
    const res = finishSpar(sparId, b.taps);
    saveGame();
    renderResources();
    const won = res.ok && res.winner === 'you';
    // The banner covers the fight's own box: keep that box as tall as it was with the move buttons in it, so the
    // card has room for its two buttons (Eugene 21 Dec: "the sparring doesn't quite fit").
    const keepH = root.offsetHeight;
    root.querySelector('#specials').remove();
    root.querySelector('#fight-hint').closest('.row').remove(); // the banner carries the buttons now
    root.insertAdjacentHTML('beforeend', won ? winBanner(b, res) : closeBanner(b, res));
    // ...taller if the card needs it, but never taller than the window can show at once, so both buttons are on
    // screen without scrolling; anything that still can't fit scrolls inside the card above them. One measure, once.
    const card = root.querySelector('#fight-result');
    const win = root.closest('#modal');
    const cs = win ? getComputedStyle(win) : null;
    const room = cs ? (parseFloat(cs.maxHeight) || win.clientHeight) - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom) - 4 : Infinity;
    const body = card.querySelector('.fb-body'), acts = card.querySelector('.fb-actions'), ccs = getComputedStyle(card);
    const need = body.scrollHeight + acts.offsetHeight + parseFloat(getComputedStyle(acts).marginTop)
      + parseFloat(ccs.paddingTop) + parseFloat(ccs.paddingBottom) - 12;
    const fitH = Math.round(Math.max(0, Math.min(Math.max(keepH, need), room)));
    root.style.minHeight = `${fitH}px`;
    card.style.bottom = 'auto'; card.style.height = `${fitH + 12}px`; // inset -6px on every side, as before
    card.scrollIntoView?.({ block: 'nearest' });
    // Closing the result is a natural break (ADR 0020): an interstitial may show there, never during the fight.
    root.querySelector('#fight-leave').addEventListener('click', () => { closeModal(); breakPoint('ring'); });
    root.querySelector('#fight-again').addEventListener('click', () => {
      closeModal();
      breakPoint('ring').then(() => {
        const again = S.creatures[b.you.c.id];
        if (again) startFight(again);
      });
    });
  };

  root.querySelector('#specials').addEventListener('click', e => {
    const btn = e.target.closest('button[data-move]');
    if (!btn || btn.disabled) return;
    // The Basic button cancels a queued special (UI only: the replay records a special only when one is tapped).
    queued = btn.dataset.basic || queued === btn.dataset.move ? null : btn.dataset.move;
    refresh();
    fireSoon();
  });
  root.querySelector('#fight-leave').addEventListener('click', () => { closeModal(); });
  // Tap to fill (brief 067): a tap counts toward the fighter's next action; a "+N" pops only for a tap that counts.
  // Brief 069: on an action where a special fires the engine ignores bar taps, so they aren't kept or shown.
  root.querySelector('#tap-energy').addEventListener('click', () => {
    if (b.over || specialNext()) return;
    const add = tapGain(barTaps + 1, mult);
    if (add <= 0) return; // past the taps or the energy an action can take: nothing happens
    barTaps++;
    const pop = document.createElement('span');
    pop.className = 'tap-pop';
    pop.textContent = `+${add}⚡`;
    pop.style.left = `${20 + (barTaps * 17) % 60}%`;
    root.querySelector('#tap-energy').appendChild(pop);
    setTimeout(() => pop.remove(), 700);
    refresh(); // the bar moves on the tap (brief 073)
  });

  function tick() {
    timer = null;
    // The modal was closed (Leave, backdrop, Escape) or replaced: walk away.
    if (!root.isConnected || document.getElementById('modal-backdrop').classList.contains('hidden')) {
      stop();
      if (!b.over && activeSpar()?.id === sparId) { abandonSpar(); saveGame(); toast('🏳️ You left the ring. No reward, no penalty.'); }
      renderActiveTab();
      return;
    }
    if (fightHold()) { schedule(B.stepMs); return; } // Cinder is talking: the fight waits
    const tap = b.next === 'you' ? queued : null;
    const bar = b.next === 'you' ? barTaps : 0;
    if (b.next === 'you') { queued = null; barTaps = 0; }
    const events = stepBattle(b, tap, bar);
    const log = root.querySelector('#fight-log');
    // Newest action on top, its lines in order.
    for (const ev of [...events].reverse()) {
      log.insertAdjacentHTML('afterbegin', `<div class="ev ev-${ev.kind} ${ev.side ? 'ev-' + ev.side : ''}">${esc(ev.text)}</div>`);
    }
    while (log.children.length > 7) log.lastElementChild.remove();
    hitFeedback(root, events);
    refresh();
    if (b.over) { done(); return; }
    // Your turn next: a special already queued fires within a beat; after a signal you get longer to answer.
    if (b.next === 'you' && specialNext()) schedule(Math.min(B.fireMs, B.stepMs));
    else if (b.next === 'you' && b.foe.signal) schedule(B.stepMs * B.signalSteps);
    else schedule(B.stepMs);
  }

  refresh();
  stop();
  schedule(B.stepMs);
}

// --- Hit feedback (brief 073): from the events the engine already emits -------

const COUNTER_WORDS = { block: 'Blocked!', break: 'Broken!', ward: 'Warded!', fizzle: 'Fizzled!', timed: 'Perfect timing!' };

/** Shake the creature that's hit, flash a critical, float damage and heal numbers, "miss" / "blocked" words. */
function hitFeedback(root, events) {
  let n = 0;
  for (const ev of events) {
    if (!ev.side) continue;
    const card = root.querySelector(`.fighter.${ev.side}`);
    if (!card) continue;
    if (ev.kind === 'damage') {
      if (ev.hp === 0 && ev.amount > 0) { floatText(card, 'blocked', 'fl-word', n++); continue; }
      restart(card.querySelector('.fart'), 'shake');
      if (ev.crit) restart(card, 'crit');
      floatText(card, `-${ev.hp ?? ev.amount}${ev.crit ? '!' : ''}`, ev.crit ? 'fl-dmg fl-crit' : 'fl-dmg', n++);
    } else if (ev.kind === 'heal' && ev.amount > 0) floatText(card, `+${ev.amount}`, 'fl-heal', n++);
    else if (ev.kind === 'dodge') floatText(card, 'miss', 'fl-word', n++);
    else if (ev.kind === 'fizzle') floatText(card, 'fizzle', 'fl-word', n++);
    else if (ev.kind === 'counter') floatText(card, COUNTER_WORDS[ev.how] || 'Countered!', 'fl-word fl-counter', n++);
    else if (ev.kind === 'windup') restart(card, 'winding');
  }
}

function restart(el, cls) {
  if (!el) return;
  el.classList.remove(cls);
  void el.offsetWidth; // restart the CSS animation
  el.classList.add(cls);
}

function floatText(card, text, cls, i) {
  const span = document.createElement('span');
  span.className = `fl ${cls}`;
  span.textContent = text;
  span.style.top = `${30 + (i % 3) * 18}%`;
  span.style.animationDelay = `${(i % 4) * 0.08}s`;
  card.appendChild(span);
  setTimeout(() => span.remove(), 1000);
}

// --- Result banners: a win is a party; a loss is never called a loss ----------

const CLOSE_TITLES = ['So close!', 'Nearly had it!', 'Almost!'];        // rival left on a sliver of HP
const BRAVE_TITLES = ['What a fight!', 'Good scrap!', 'Great effort!'];  // rival still had plenty left

/** Cosmetic confetti: fixed positions from the index (no randomness). */
function confetti() {
  const bits = ['🎉', '✨', '🪙', '⭐', '🎊', '💠'];
  return `<div class="confetti" aria-hidden="true">${Array.from({ length: 14 }, (_, i) =>
    `<span style="left:${(i * 37) % 100}%;animation-delay:${(i % 7) * 0.12}s">${bits[i % bits.length]}</span>`).join('')}</div>`;
}

function winBanner(b, res) {
  const r = res.reward;
  return `<div class="fight-banner win" id="fight-result">
    ${confetti()}
    <div class="fb-body">
    <div class="fb-icon">🏆</div>
    <div class="fb-title">VICTORY!</div>
    <div class="fb-sub">${esc(displayName(b.you.c))} wins!</div>
    ${r ? `<div class="fb-reward"><span>+${fmt(r.coins)} ${COIN}</span><span>+${r.essence} ${ESS}</span></div>`
      : `<div class="fb-sub">Bragging rights! Next paid win: ${refillText()}.</div>`}
    ${S.battle.streak > 1 ? `<div class="fb-streak">🔥 ${S.battle.streak} wins in a row!</div>` : ''}
    ${xpLine(res.xp)}
    </div>
    <div class="fb-actions"><button id="fight-again" class="primary">🥊 Fight again</button><button id="fight-leave">Back to the ring</button></div>
  </div>`;
}

/** What a fight's XP did (brief 058): XP gained, a level-up, a new stage. */
function xpLine(xp) {
  if (!xp) return '';
  if (xp.capped) return `<div class="fb-xp dim">No XP: today's ${B.xp.fullFightsPerDay} XP fights are used.</div>`;
  const stage = xp.stageUp ? ` <b class="gold">Now a ${xp.stageUp}!</b>` : '';
  const up = xp.to > xp.from ? ` · <b>Level up! Lv ${xp.to}</b>${stage}` : '';
  const pool = xp.toPool > 0 ? ` · ${xp.toPool} to the XP pool` : '';
  return `<div class="fb-xp" id="fight-xp">+${xp.gained} XP${up}${pool}</div>`;
}

function closeBanner(b, res = {}) {
  const share = b.foe.hp / b.foe.maxHp;
  const left = Math.max(1, Math.round(100 * share));
  const close = share <= B.closeCallHp;
  const titles = close ? CLOSE_TITLES : BRAVE_TITLES;
  const title = titles[b.seed % titles.length];
  return `<div class="fight-banner close" id="fight-result">
    <div class="fb-body">
    <div class="fb-icon">💪</div>
    <div class="fb-title">${title}</div>
    <div class="fb-sub">${close
      ? `${esc(displayName(b.foe.c))} was down to just ${left}% HP!`
      : `${esc(displayName(b.you.c))} gave it everything. Next one's yours!`}</div>
    ${xpLine(res.xp)}
    <div class="fb-tip">Tip: watch the rival's card. When it's <b>winding up</b>, tap your glowing class move to answer it,
      and keep enough ⚡ for that answer. Used with nothing to answer, it fires the rival up. Rematches are free!</div>
    </div>
    <div class="fb-actions"><button id="fight-again" class="primary">🥊 Rematch</button><button id="fight-leave">Back to the ring</button></div>
  </div>`;
}

/** The fight's move buttons in their fixed order (brief 069, option A): 1 the element builder (the basic),
 *  2 and 3 the class's two moves, 4 the element special. `moves` is movesOf(): [builder, special, class0, class1]. */
export function buttonOrder(moves) {
  const [builder, special, class0, class1] = moves;
  return [builder, class0, class1, special];
}

// Text that may carry emoji (drawn as icons by ui_icons.js) is only rewritten when it changes, so a fight's paint
// doesn't rebuild the same icons every beat.
function setText(el, v) { if (el.dataset.v !== v) { el.dataset.v = v; el.textContent = v; } }

const HINT = 'Tap the ⚡ bar on basic turns. Rival winding up? Answer with your glowing move. Tap 1 Basic to cancel.';

/** One side of the fight. The keeper's side (`mult` given) has its energy bar as a big tap target (brief 067). */
function sideHtml(f, label, mult = null) {
  const el = ELEMENTS[f.c.element];
  const energy = mult === null
    ? '<div class="bar en"><div></div></div><div class="num tiny"><span class="en-num"></span>⚡</div><div id="windup" class="windup hidden"></div>'
    : `<button id="tap-energy" class="en-tap" aria-label="Tap to fill energy">
        <div class="bar en"><div></div><div class="pend"></div></div>
        <span class="tap-label"><span class="num en-num"></span>⚡ · Tap to fill${mult > 1 ? ` <b>×${mult}</b>` : ''}</span>
      </button>`;
  return `<div class="fart"></div>
    <div class="finfo">
      <div class="fname"><span class="dim">${label}</span> <b>${esc(displayName(f.c))}</b> ${el ? el.icon : ''} <span class="fx"></span></div>
      <div class="bar hp"><div></div></div><div class="num tiny hp-num"></div>
      ${energy}
    </div>`;
}

function statusIcons(f) {
  const icons = { burn: '🔥', chill: '🥶', thorns: '🌵', vulnerable: '💔', taunted: '📣', weakened: '🌀', foresight: '👁️', braced: '🛡️', ward: '🫧' };
  return Object.keys(f.status).map(k => icons[k] || '').join('');
}

function matchupLine(b) {
  const m = matchupMult(b.you.c.element, b.foe.c.element);
  const r = matchupMult(b.foe.c.element, b.you.c.element);
  const yE = ELEMENTS[b.you.c.element], fE = ELEMENTS[b.foe.c.element];
  if (m > 1) return `${yE.icon} ${yE.label} beats ${fE.icon} ${fE.label}: you have the edge! Your hits land ×${m}.`;
  if (r > 1) return `${fE.icon} ${fE.label} beats ${yE.icon} ${yE.label}: the rival has the edge, its hits land ×${r}. Use your specials!`;
  return 'Neither element beats the other: an even fight!';
}
