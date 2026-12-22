// ============================================================================
// ui_trainers.js — the trainer's lesson window and Cinder's trainer hint (trainers brief, 20 Dec 2026).
// Opened by tapping a trainer on the island (ui_world.js) or "Visit" in its zone panel (ui_menagerie.js). Lists the
// trainer's element monsters with their next lesson (level gate, price, or Free for the first ever) and a Give XP
// button that spends the trainers' XP pool up to the monster's next level; every other monster can be given XP here
// too. Logic lives in trainers.js; words and numbers come from CONFIG.trainers.
// ============================================================================

import { CONFIG, ELEMENTS } from './config.js';
import { S } from './state.js';
import { openModal, closeModal, esc, fmt, toast, renderResources, renderActiveTab, mountArt, levelText, COIN, ESS, screenBusy } from './ui.js';
import { saveGame } from './save.js';
import { tapShield } from './ui_burst.js';
import { displayName, levelOf, xpToNext } from './creature.js';
import { moveOf, lessonRank, isMastered } from './battle.js';
import { TRAINER_ART } from './world_art.js';
import { setTrainerOpener } from './ui_world.js';
import { nextLesson, lessonBlock, learnLesson, giveTrainerXp, xpOffer, xpBlock, poolXp, firstLessonFree, presentTrainers, trainerRecord, trainerPresent } from './trainers.js';

const T = CONFIG.trainers;
setTrainerOpener(el => openTrainer(el));

/** "Flare Burst 26 → 30 power" / "becomes Inferno Burst": what the next lesson does to `c`'s element special. */
function lessonEffect(c, next) {
  const id = CONFIG.battle.elementMoves[c.element][1];
  const now = moveOf(c, id);
  if (next.signature) { const sig = T.signature[c.element]; return `${now.name} becomes ${sig.icon} <b>${esc(sig.name)}</b> (${sig.power} power, ${sig.cost}⚡)`; }
  const L = T.lessons[next.rank - 1], base = CONFIG.battle.moves[id];
  return `${now.name}: ${now.power} → <b>${Math.round(base.power * (L.powerMult ?? 1))}</b> power${L.costMult && L.costMult !== 1 ? `, ${now.cost} → <b>${Math.round(base.cost * L.costMult)}</b>⚡` : ''}`;
}

/** Three lesson pips (filled for each lesson taken), or the Mastered mark. */
export function lessonPips(c) {
  if (isMastered(c)) return `<span class="trn-mastered">⭐ ${esc(T.masteredLabel)}</span>`;
  const r = lessonRank(c);
  return `<span class="trn-pips" aria-label="${r} of ${T.lessons.length} lessons">${T.lessons.map((_, i) => `<i class="${i < r ? 'on' : ''}"></i>`).join('')}</span>`;
}

const costText = (cost, free) => free ? '<b>Free</b>' : `${fmt(cost.coins)} ${COIN} + ${fmt(cost.essence)} ${ESS}`;

function rowHtml(c, el) {
  const mine = c.element === el;
  const next = mine ? nextLesson(c) : null;
  const block = mine ? lessonBlock(c) : null;
  const lv = levelOf(c) ?? 1;
  let lesson = '';
  if (mine && !next) lesson = '';
  else if (mine) {
    const label = `Lesson ${next.rank} · ${costText(next.cost, next.free)}`;
    const gate = lv < next.level ? `Lv ${next.level} needed` : '';
    lesson = `<div class="trn-effect dim">${lessonEffect(c, next)}</div>
      <button class="primary trn-learn" data-cid="${esc(c.id)}" ${block ? 'disabled' : ''} title="${esc(block || 'Take the lesson')}">📜 ${gate || label}</button>`;
  }
  const offer = xpOffer(c), xb = xpBlock(c);
  // Launch L4: a disabled button's reason is shown as text too (a phone has no hover for the title).
  const xpBtn = xpToNext(lv) === null ? '' : `<button class="trn-xp" data-cid="${esc(c.id)}" ${xb ? 'disabled' : ''} title="${esc(xb || 'Spend pool XP up to its next level')}">✨ +${fmt(offer)} XP</button>${xb ? `<div class="dim trn-why" style="font-size:.74rem">${esc(xb)}</div>` : ''}`;
  return `<div class="trn-row" data-cid="${esc(c.id)}">
    <div class="art trn-thumb"></div>
    <div class="trn-info"><b>${esc(displayName(c))}</b> <span class="dim num">${levelText(c)}</span> ${mine ? lessonPips(c) : ''}
      ${lesson}</div>
    <div class="trn-btns">${xpBtn}</div>
  </div>`;
}

/** The trainer's window for element `el`. */
export function openTrainer(el) {
  if (!T.elements.includes(el)) return;
  if (!trainerPresent(el)) { toast(`Hire a Keeper on an ${ELEMENTS[el].label} habitat and ${T.names[el]} arrives.`, 'bad'); return; }
  const all = Object.values(S.creatures);
  const sortLv = (a, b) => (levelOf(b) ?? 1) - (levelOf(a) ?? 1) || String(a.id).localeCompare(String(b.id));
  const mine = all.filter(c => c.element === el).sort(sortLv);
  const others = all.filter(c => c.element !== el).sort(sortLv);
  const art = TRAINER_ART[el];
  const first = firstLessonFree();
  const m = openModal(`
    <div class="trn" data-trainer="${el}" style="--el:${ELEMENTS[el].color}">
      <div class="trn-head">
        <div class="trn-portrait"><img src="${esc(art.lg)}" alt="${esc(T.names[el])}" draggable="false" decoding="async"></div>
        <div class="trn-who"><h2>${esc(T.names[el])}</h2><div class="dim">${ELEMENTS[el].icon} ${esc(T.titles[el])}</div>
          <p class="trn-say">“${esc(T.greetings[el])}”</p></div>
      </div>
      <div class="trn-pool num">✨ XP pool <b class="gold">${fmt(poolXp())}</b> <span class="dim">· Tend islands to fill it; fusions and feeding add more.</span></div>
      ${first ? `<div class="trn-free good">🎁 Your first lesson is free!</div>` : ''}
      <h3>📜 Lessons for ${ELEMENTS[el].label} monsters</h3>
      <div class="dim trn-how">Each lesson powers up ${ELEMENTS[el].label}'s special (its third action in the Ring): at Lv ${T.lessons.map(l => l.level).join(', ')}. All three: ⭐ ${esc(T.masteredLabel)}.</div>
      <div class="trn-list" id="trn-mine">${mine.length ? mine.map(c => rowHtml(c, el)).join('') : `<div class="dim">No ${ELEMENTS[el].label} monsters yet: hatch or fuse one.</div>`}</div>
      ${others.length ? `<details class="trn-others"><summary>✨ Give XP to your other monsters (${others.length})</summary>
        <div class="trn-list">${others.map(c => rowHtml(c, el)).join('')}</div></details>` : ''}
      <button class="ghost trn-close" id="trn-close">Close</button>
    </div>`);
  for (const row of m.querySelectorAll('.trn-row')) { const c = S.creatures[row.dataset.cid]; if (c) mountArt(row.querySelector('.trn-thumb'), c, { thumb: true }); }
  m.querySelector('#trn-close').addEventListener('click', closeModal);
  m.querySelectorAll('.trn-learn').forEach(b => b.addEventListener('click', e => {
    tapShield(e); // one tap, one lesson: the redraw puts the next button under the finger
    const c = S.creatures[b.dataset.cid];
    const r = c ? learnLesson(c) : { ok: false, why: 'No such monster.' };
    if (!r.ok) return toast(esc(r.why), 'bad');
    const name = moveOf(c, CONFIG.battle.elementMoves[c.element][1]).name;
    toast(r.mastered ? `⭐ ${esc(displayName(c))} is ${esc(T.masteredLabel)}! Its special is now ${esc(name)}.`
      : `📜 ${esc(displayName(c))} learned lesson ${r.rank}${r.free ? ' (free)' : ''}: ${esc(name)} hits harder.`, 'gold');
    saveGame(); renderResources(); renderActiveTab(); openTrainer(el);
  }));
  m.querySelectorAll('.trn-xp').forEach(b => b.addEventListener('click', e => {
    tapShield(e); // one tap, one helping: the redraw puts the next button under the finger
    const c = S.creatures[b.dataset.cid];
    const r = c ? giveTrainerXp(c) : { ok: false, why: 'No such monster.' };
    if (!r.ok) return toast(esc(r.why), 'bad');
    toast(`✨ ${esc(displayName(c))} +${fmt(r.gained)} XP${r.to > r.from ? `: now Lv ${r.to}!` : ''}`, 'gold');
    const open = m.querySelector('.trn-others')?.open;
    saveGame(); renderActiveTab(); openTrainer(el);
    if (open) { const d = document.querySelector('#modal .trn-others'); if (d) d.open = true; }
  }));
  return m;
}

// --- Cinder's trainer hint (once per save, S.trainers.hinted) -------------------------------------------------------
let shown = null, repeated = false; // the hint on screen { el, read }; whether it has come back once
/** Call once a tick: the first time a trainer is on the island, Cinder says so (never while the screen is busy, ui.js).
 *  Taken off the screen before it was read, it comes back once, this session. */
export function checkTrainerHint() {
  const rec = S.trainers;
  if (shown?.el.isConnected) return;
  const again = !!shown && !shown.read && !repeated;
  if (!rec || (rec.hinted === true && !again)) return;
  const here = presentTrainers();
  if (!here.length || screenBusy() || document.querySelector('#toasts .money-hint')) return;
  if (again) repeated = true;
  trainerRecord().hinted = true;
  saveGame();
  const el = here[0];
  const box = document.getElementById('toasts');
  if (!box) return;
  const n = document.createElement('div');
  n.className = 'toast money-hint trainer-hint';
  n.setAttribute('role', 'status');
  n.innerHTML = `<div class="money-hint-head">🔥 <b>Cinder</b> <span class="dim">· ${ELEMENTS[el].icon} ${esc(T.titles[el])}</span></div>
    <div class="money-hint-text"><b>${esc(T.names[el])}</b> has come to your island! Trainers teach your ${ELEMENTS[el].label} monsters
      a stronger special from level ${T.lessons[0].level}, and spend your XP pool on any monster. Your first lesson is free!</div>
    <div class="money-hint-actions"><button class="ghost money-ok">Got it</button><button class="primary money-more">Meet ${esc(T.names[el])}</button></div>`;
  const hint = { el: n, read: false };
  const done = () => { hint.read = true; n.remove(); };
  n.querySelector('.money-ok').addEventListener('click', done);
  n.querySelector('.money-more').addEventListener('click', () => { done(); openTrainer(el); });
  box.appendChild(n);
  shown = hint;
  setTimeout(() => { if (n.isConnected) done(); }, CONFIG.ui.moneyHintMs * 2);
}
