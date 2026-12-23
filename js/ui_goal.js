// ============================================================================
// ui_goal.js: the Bestiary goal on screen (22 Dec 2026; the logic is goal.js). The goal window opens from a "?" cell or
// the suggestion in the Bestiary and from the chip on the home screen: the best owned pair with its real chance, or why
// there is none yet. "Review this pair" only puts the two parents in the Fusion Chamber: the keeper presses Fuse there.
// ============================================================================

import { CONFIG, ELEMENTS, TYPES, CLASSES } from './config.js';
import { S, session } from './state.js';
import { saveGame } from './save.js';
import { openModal, closeModal, switchTab, renderActiveTab, toast, esc, fmt, mountArt, levelText, screenBusy, COIN, ESS } from './ui.js';
import { displayName } from './creature.js';
import { canAfford } from './wallet.js';
import { fusionCost } from './fusion.js';
import { goalPlan, goalName, currentGoal, setGoal, suggestedGoal } from './goal.js';
import { planPair, revealWaiting } from './ui_den.js';
import { sparkleOver } from './ui_burst.js';
import { playRevealDing } from './ui_fusion_reveal.js';

/** A chance as a keeper reads it: whole percents, one decimal under 10%, never "0%" for something possible. */
export function chanceText(p) {
  const pct = 100 * p;
  if (pct >= 10) return `${Math.round(pct)}%`;
  return pct < 0.1 ? 'under 0.1%' : `${+pct.toFixed(1)}%`;
}

const kindLine = sp => `${ELEMENTS[sp.element].icon} ${ELEMENTS[sp.element].label} · ${sp.pair
  ? sp.pair.split('_').map(t => TYPES[t].label).join(' × ') : `${TYPES[sp.type].icon} ${TYPES[sp.type].label}`} · ${CLASSES[sp.cls].icon} ${CLASSES[sp.cls].label}`;

function pairHtml(plan) {
  const a = S.creatures[plan.pair.aId], b = S.creatures[plan.pair.bId], cost = fusionCost(a, b);
  const side = c => `<div class="goal-parent"><div class="art"></div><b>${esc(displayName(c))}</b><small>${levelText(c)} · ${esc(c.rarity)}</small></div>`;
  const price = `${fmt(cost.coins)} ${COIN}${cost.essence ? ` + ${fmt(cost.essence)} ${ESS}` : ''}`;
  return `<div class="goal-pair">${side(a)}<span class="goal-plus">+</span>${side(b)}</div>
    <div class="goal-chance"><b class="num">${chanceText(plan.pair.p)}</b> chance with your best pair</div>
    <div class="dim goal-note">Fusing costs ${price}${canAfford(cost) ? '' : ', more than you have now'}. Both parents are used up.${
      S.pendingFusion ? ' The Fusion Chamber is busy: you can fuse them when it finishes.' : ''}</div>`;
}

/** Open the goal window for a species (a Dex key). A found one has nothing to plan, so nothing opens. */
export function openGoal(key) {
  const plan = key && goalPlan(key);
  if (!plan || plan.found) return null;
  const pinned = currentGoal() === key;
  const m = openModal(`<div class="goal-win" data-goal="${esc(key)}">
    <div class="dim">${pinned ? 'Your Bestiary goal' : 'Not found yet'}</div>
    <h2>${esc(goalName(key))}</h2>
    <div class="dim">${kindLine(plan.sp)}</div>
    ${plan.pair ? pairHtml(plan) : `<div class="goal-why" id="goal-why">${esc(plan.why)}</div>
      ${plan.sp.pair ? '' : `<div class="dim goal-note">The Shop's ${ELEMENTS[plan.sp.element].label} eggs can hatch it too.</div>`}`}
    <div class="goal-actions">
      ${plan.pair ? '<button id="goal-review" class="primary">Review this pair</button>' : ''}
      <button id="goal-pin"${plan.pair ? '' : ' class="primary"'}>${pinned ? 'Clear goal' : 'Set as my goal'}</button>
      <button id="goal-close">Close</button>
    </div></div>`);
  if (plan.pair) {
    const boxes = m.querySelectorAll('.goal-parent .art');
    mountArt(boxes[0], S.creatures[plan.pair.aId]);
    mountArt(boxes[1], S.creatures[plan.pair.bId]);
    m.querySelector('#goal-review').addEventListener('click', () => {
      closeModal();
      planPair(plan.pair.aId, plan.pair.bId);
      switchTab('den');
      window.scrollTo(0, 0);
    });
  }
  m.querySelector('#goal-pin').addEventListener('click', () => {
    const res = setGoal(pinned ? null : key);
    if (!res.ok) return toast(res.why, 'bad');
    saveGame(); closeModal(); renderActiveTab();
    toast(pinned ? 'Goal cleared.' : `Goal set: <b>${esc(goalName(key))}</b>. It shows on your island.`, 'gold', { low: true });
  });
  m.querySelector('#goal-close').addEventListener('click', closeModal);
  return m;
}

/** The Bestiary's goal line: the pinned goal, and one new species within reach. */
export function goalBarHtml() {
  const goal = currentGoal(), next = suggestedGoal();
  const row = (id, label, key, p) => `<button class="goal-row" id="${id}" data-goal="${esc(key)}"><small>${label}</small>
    <b>${esc(goalName(key))}</b>${p === null ? '' : `<span class="num">${chanceText(p)}</span>`}</button>`;
  const rows = (goal ? row('goal-now', 'Your goal', goal, null) : '') + (next && next.key !== goal ? row('goal-next', 'Try next', next.key, next.p) : '');
  return `<div class="goal-bar">${rows}${goal ? '' : '<div class="dim goal-tip">Tap a ? to make it your goal.</div>'}</div>`;
}

/** Call once a tick: a small celebration for a goal just reached, once its hatch or reveal has been seen and closed. */
export function celebrateGoal() {
  if (!session.goalFound || revealWaiting() || screenBusy()) return;
  const name = goalName(session.goalFound);
  session.goalFound = null;
  toast(`Goal reached! <b>${esc(name)}</b> is in your Bestiary.`, 'gold goal-found');
  playRevealDing(CONFIG.rarity.order.indexOf('rare'));
  sparkleOver(document.querySelector('#toasts .goal-found:last-child'));
}
