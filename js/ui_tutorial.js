// ============================================================================
// ui_tutorial.js — Cinder's guided first run.
// A fire beast in a speech bubble walks a new keeper through the six core
// actions (ship item 16f). Each action step spotlights the real button and WAITS for the
// player to press it (learning by doing). Progress lives in S.tutorial so a
// reload resumes mid-tour.
//
// First run (no farewell gift paid yet) is interactive: taps outside the
// spotlight are blocked so nobody gets lost. A replay from ⚙️ is a relaxed
// tour: every step has a Next button and nothing is blocked or re-rewarded.
//
// ADR 0028 (2 Jan 2027): a new game opens on the fusion (FIRST_RUN). The same six actions, with the fusion first and the
// egg after it. Saves from before keep the tour they were on, and the replay keeps the older order.
// ============================================================================

import { CONFIG } from './config.js';
import { S, reserveCreatures, creaturesInHabitat, habitatCapacity, tutorialFreeEgg, tutorialFreeFusion, FIRST_RUN_BASE } from './state.js';
import { placeReserve } from './economy.js';
import { payFarewellGift } from './wallet.js';
import { saveGame } from './save.js';
import { clearLowToasts, switchTab, renderResources, renderActiveTab, toast, fmt, mountArt, COIN, ESS, REL } from './ui.js';
import { isHatchOpen } from './ui_hatch.js';
import { setRingVisitHook } from './ui_battle.js';
import { activeSpar, setCoached } from './sparring.js';
import { frame as paced } from './etsao.js';
import { DEX_TOTAL } from './dex.js';

const T = () => S.tutorial;
const $ = sel => document.querySelector(sel);
const tabBtn = t => $(`#tabs .tab[data-tab="${t}"]`);
const windowOpen = () => !$('#modal-backdrop')?.classList.contains('hidden');
const onTab = t => $('#tabs .tab.active')?.dataset.tab === t;
const hasOpenSlot = () => S.habitatOrder.some(hid => creaturesInHabitat(hid).length < habitatCapacity(S.habitats[hid]));

// --- The script ----------------------------------------------------------------
// say:    Cinder's line (string or fn).
// target: what to spotlight (selector or fn returning an element).
// tab:    the tab this step lives on (restored when resuming).
// base:   counter snapshot taken when the step starts; done(base) checks it.
// next:   a button label: the step advances when it's pressed.
// go:     a tab Cinder walks the keeper to ("Follow me →"); tapping the tab works too.
// tour:   false = skip this step in a replay (needs first-run state).
// under:  the target sits low on the screen, clear of the menu, with Cinder above it: what is above the target stays in view.

// Ship item 16 f (Eugene, 20 Dec 2026): six actions, nothing else. Collect coins, the free egg, hatch it, pick two
// parents, fuse, place. Everything else (rarity and upkeep, building habitats, the gear menu, the Ring) is taught the
// first time the keeper meets it (currency hints, the Keeper's Advisor, How to play, Cinder's Ring tour).
const STEPS = [
  {
    id: 'hello', tab: 'menagerie',
    say: () => `Hi, keeper! I'm <b>Cinder</b>. 🔥 Let's hatch and fuse your first monster.
      There are <b>${DEX_TOTAL}</b> to discover!`,
    next: "Let's go!",
  },
  {
    id: 'collect', tab: 'menagerie', target: '#btn-collect',
    say: 'Your monsters earn coins. Tap <b>Collect</b> to bank them!',
    base: () => S.counters.collects, done: b => S.counters.collects > b,
  },
  {
    id: 'shop-tab', target: () => tabBtn('shop'), go: 'shop',
    say: () => tutorialFreeEgg() ? 'Your first egg is on me. To the <b>Shop</b>!' : 'To the <b>Shop</b> for an egg!',
    done: () => onTab('shop'),
  },
  {
    id: 'buy-egg', tab: 'shop', target: '#buy-egg',
    say: () => tutorialFreeEgg() ? 'Tap the <b>Mystery egg</b>. It\u2019s free!' : 'Tap the <b>Mystery egg</b>.',
    base: () => S.counters.eggsBought, done: b => S.counters.eggsBought > b,
  },
  {
    // Cinder steps aside for the whole hatch (16b): the hatch screen says "Tap the egg" itself.
    id: 'hatch', skip: () => !isHatchOpen(),
    say: `Tap the egg ${CONFIG.tutorial.hatchTaps} times to crack it open!`,
    done: () => !isHatchOpen(),
  },
  {
    id: 'den-tab', target: () => tabBtn('den'), go: 'den',
    say: 'Now the fun part: <b>Fusion</b>!',
    done: () => onTab('den'),
  },
  {
    id: 'pick', tab: 'den', target: '#den-roster', tour: false,
    also: ['#den-a', '#den-b'],
    say: 'Tap <b>two monsters</b> to pick the parents.',
    done: () => !!$('#btn-fuse') || !!S.pendingFusion,
  },
  {
    id: 'fuse', tab: 'den', target: '#tab-den .den-result', tour: false,
    also: ['#den-roster', '#den-a', '#den-b'],
    rewind: () => !$('#btn-fuse') && !S.pendingFusion ? 'pick' : null,
    say: () => tutorialFreeFusion()
      ? 'That\u2019s what you\u2019ll get. Tap <b>Fuse!</b> This one\u2019s free and quick.'
      : 'That\u2019s what you\u2019ll get. Tap <b>Fuse!</b>',
    base: () => S.counters.fusions, done: b => S.counters.fusions > b,
  },
  {
    id: 'fusing', tab: 'den', target: '#tab-den .fuse-wait', tour: false,
    say: 'Fusing… ✨',
    done: () => !S.pendingFusion,
  },
  {
    id: 'island-tab', target: () => tabBtn('menagerie'), go: 'menagerie',
    say: 'New monsters wait in the <b>Reserve pen</b>, earning nothing. Let\u2019s give them a home!',
    done: () => onTab('menagerie'),
  },
  {
    id: 'place', tab: 'menagerie', target: '#btn-autoplace', tour: false,
    skip: () => !reserveCreatures().length || !hasOpenSlot(),
    say: 'Tap <b>Auto-place</b> to put them to work.',
    base: () => reserveCreatures().length, done: b => reserveCreatures().length < b,
  },
  {
    id: 'gift',
    enter: payGift,
    say: () => `You're a natural! I'll pop up when there's something new to show you, and ⚙️ has <b>How to play</b>.`
      + (T().giftGiven && !giftPaidNow ? '' : ` Here's <b>${fmt(CONFIG.tutorial.farewellGiftCoins)} coins</b> for the road. 🎁`),
    next: 'Thanks Cinder!',
  },
];

// ADR 0028: a new game's first run. The player's first tap in the game picks a monster; Cinder says hello on the same card, and
// says what the fusion costs before the Fuse tap. Everybody is put to work in one go, after the egg.
const step = (id, over = {}) => ({ ...STEPS.find(s => s.id === id), ...over });
const FIRST_RUN = [
  step('pick', {
    under: true,
    say: () => `Hi, keeper! I'm <b>Cinder</b>. 🔥 Tap <b>two monsters</b> to fuse them into a new one.
      There are <b>${DEX_TOTAL}</b> to discover!`,
  }),
  step('fuse', {
    under: true,
    say: () => 'You give up <b>both</b> of these to make <b>one new monster</b>. Tap <b>Fuse!</b>'
      + (tutorialFreeFusion() ? ' This one\u2019s free.' : ''),
  }),
  step('fusing'),
  step('shop-tab'),
  step('buy-egg'),
  step('hatch'),
  step('island-tab'),
  step('place'),
  step('collect'),
  step('gift'),
];
export const FIRST_RUN_STEPS = FIRST_RUN.map(s => s.id); // for tests

// Ship item 16f: S.tutorial.step keeps no save change. This tour stores its step as STEP_BASE + index; a save from the
// old 23-step tour (or a fresh save, step 0) holds an old index below STEP_BASE, mapped here to the step that carries on
// from the same place. Its base (a counter snapshot) is kept only when the old step was the same step.
const STEP_BASE = 100;
const OLD_STEPS = ['hello', 'expect', 'collect', 'den-tab', 'den', 'shop-tab', 'buy-egg', 'hatch', 'menagerie-tab', 'place',
  'den-tab-2', 'pick', 'fuse', 'fusing', 'reveal', 'rarity', 'menagerie-tab-2', 'place-2', 'build', 'build-pick', 'gear', 'bye', 'gift'];
const OLD_TO_NEW = { expect: 'collect', 'den-tab': 'shop-tab', den: 'shop-tab', 'menagerie-tab': 'den-tab', place: 'den-tab', 'den-tab-2': 'den-tab',
  reveal: 'island-tab', rarity: 'island-tab', 'menagerie-tab-2': 'island-tab', 'place-2': 'place',
  build: 'gift', 'build-pick': 'gift', gear: 'gift', bye: 'gift' };
/** The main tour's step index for a stored S.tutorial.step (old tour or new); exported for the save test. */
export function mainStepOf(stored) {
  const n = Number.isInteger(stored) && stored >= 0 ? stored : 0;
  if (n >= STEP_BASE) return Math.min(n - STEP_BASE, STEPS.length - 1);
  const old = OLD_STEPS[Math.min(n, OLD_STEPS.length - 1)];
  const id = OLD_TO_NEW[old] || old;
  return Math.max(0, STEPS.findIndex(st => st.id === id));
}
/** The id of the main tour step a stored S.tutorial.step resumes at (tests, the dev kit). */
export function mainStepId(stored) { return STEPS[mainStepOf(stored)].id; }
export const MAIN_STEP_BASE = STEP_BASE;
let giftPaidNow = false; // the gift step pays on entering it; its line says so even though giftGiven is now true

const stepIndex = id => tour.steps.findIndex(s => s.id === id);
const val = v => (typeof v === 'function' ? v() : v);


// --- Cinder's Ring tour (brief 008) --------------------------------------------
// Three short steps in the lobby: read the rival, choose a fighter, start. The fight itself teaches the one skill that
// matters: its first warning waits for the keeper (ui_battle.js, S.battle.coached).

const RING_STEPS = [
  {
    id: 'ring-hello', tab: 'ring', target: '#ring-scout',
    say: `Welcome to the <b>Sparring Ring</b>! 🥊 This is your <b>wild rival</b> and the big move it likes to use.
      It's friendly: <b>nobody gets hurt</b>, and not winning <b>costs nothing</b>.`,
    next: 'Who fights?',
  },
  {
    id: 'ring-pick', tab: 'ring', target: '#ring-roster',
    say: 'Tap a monster to choose it. <b>Advantage</b> means its element hits this rival harder.',
    next: 'Got it',
  },
  {
    id: 'spar', tab: 'ring', target: '#btn-spar',
    say: `Energy charges by itself. When the rival <b>warns</b> of its big move, your <b>counter glows</b>: I'll hold the
      first one so you can try it. Tap <b>Start sparring</b>!`,
    done: () => !!$('#fight'),
  },
];

const MAIN_TOUR = {
  steps: STEPS,
  state: () => S.tutorial,
  getStep: () => mainStepOf(S.tutorial.step),
  setStep: i => { S.tutorial.step = STEP_BASE + i; },
  // A skipping first-timer still gets the farewell gift.
  onSkip: () => {
    if (S.tutorial.giftGiven) return;
    payGift();
    toast(`🔥 Cinder: "Off you go then! Take <b>${fmt(CONFIG.tutorial.farewellGiftCoins)} coins</b> for the road."`, 'gold');
  },
};
// A new game's first run. Skipping it after the fusion can leave nobody at work (both parents may have been the two earners):
// then whoever waits in the pen is put to work, so the islands always earn. The free egg stays on offer (state.js tutorialFreeEgg).
const FIRST_TOUR = {
  ...MAIN_TOUR,
  steps: FIRST_RUN,
  getStep: () => Math.max(0, Math.min(S.tutorial.step - FIRST_RUN_BASE, FIRST_RUN.length - 1)),
  setStep: i => { S.tutorial.step = FIRST_RUN_BASE + i; },
  onSkip: () => {
    MAIN_TOUR.onSkip();
    if (!Object.values(S.creatures).some(c => c.habitatId !== null)) placeReserve();
    if (onTab('den') && !S.pendingFusion) switchTab('menagerie'); // home, where the monsters are; a fusion under way is watched to its end
  },
};
const RING_TOUR = { steps: RING_STEPS, state: () => S.battle.tour, getStep: () => S.battle.tour.step || 0, setStep: i => { S.battle.tour.step = i; } };
let tour = MAIN_TOUR;

// First Ring visit: Cinder shows up (once the first-run tour is over).
setRingVisitHook(() => {
  if (!running && S.tutorial.done && S.battle?.tour && !S.battle.tour.done && !activeSpar()) startRingTour();
});
// --- Engine -------------------------------------------------------------------------

let running = false;
let interactive = true;   // first run: block taps outside the spotlight
let shownStep = -1;       // step whose bubble is on screen
let scrolledFor = -1;     // step we already scrolled the target into view for
let pollId = null, rafId = 0; // rafId: the spotlight loop's generation (a stale loop stops itself)

/** Is the guided tour on screen right now? */
export function tutorialRunning() { return running; }

/** Start (or resume, after a reload) the first-run tutorial. */
export function startTutorial() {
  if (running) return;
  tour = S.tutorial.step >= FIRST_RUN_BASE ? FIRST_TOUR : MAIN_TOUR;
  begin(!S.tutorial.giftGiven, { resume: true });
}

/** Replay from ⚙️: a relaxed tour from the top, no rewards repeated. */
export function replayTutorial() {
  if (running) return;
  Object.assign(S.tutorial, { done: false, step: 0, base: null });
  saveGame();
  startTutorial();
}

/** Cinder's Ring tour: on the first Ring visit, or replayed from ⚙️. Always
 *  starts from the top (a fight can't survive a reload), is hands-on, and brings the counter lesson back. */
export function startRingTour() {
  if (running || activeSpar()) return;
  tour = RING_TOUR;
  setCoached(false);
  Object.assign(S.battle.tour, { done: false, step: 0, base: null });
  running = true; // before switchTab: rendering the Ring tab must not start the tour again
  switchTab('ring');
  begin(true, { resume: false });
}

function begin(isInteractive, { resume }) {
  running = true;
  clearLowToasts({ hints: true });
  interactive = isInteractive;
  ensureLayer();
  loadCinder();
  if (resume && tour === MAIN_TOUR && S.tutorial.step < STEP_BASE) { // an old tour's save: carry on from the mapped step
    const old = OLD_STEPS[Math.min(S.tutorial.step || 0, OLD_STEPS.length - 1)];
    if ((OLD_TO_NEW[old] || old) !== old) S.tutorial.base = null;
  }
  enterStep(resume ? Math.min(tour.getStep(), tour.steps.length - 1) : 0, { resume });
  pollId = setInterval(poll, 200);
  // ETSAO idle capping: the spotlight follows its target at full rate while the keeper is touching things, 30 fps when calm.
  const gen = ++rafId;
  const frame = () => { if (!running || gen !== rafId) return; placeSpotlight(); paced(frame); };
  paced(frame);
}

function enterStep(i, { resume = false } = {}) {
  // Skip steps that make no sense right now (or in a replay).
  while (i < tour.steps.length && ((!interactive && tour.steps[i].tour === false) || tour.steps[i].skip?.())) i++;
  if (i >= tour.steps.length) return finish();
  const st = tour.steps[i];
  tour.setStep(i);
  if (!resume || tour.state().base == null) tour.state().base = st.base ? st.base() : null;
  if (st.tab && !onTab(st.tab) && (resume || st.next)) switchTab(st.tab);
  st.enter?.();
  saveGame();
  renderBubble(i);
}

function advance() { enterStep(tour.getStep() + 1); }

function poll() {
  if (!running) return;
  const st = tour.steps[tour.getStep()];
  if (!st) return finish();
  if (st.done && st.done(tour.state().base)) return advance(); // progress wins over a rewind
  // Follow Cinder: if the keeper ends up on another screen, bring them back to him.
  if (interactive && st.tab && !onTab(st.tab) && !isHatchOpen()) switchTab(st.tab);
  const back = st.rewind?.();
  if (back) return enterStep(stepIndex(back));
  // Lines that depend on live state (hatch progress, affordability) refresh in place.
  const text = document.getElementById('tut-text');
  if (text && typeof st.say === 'function') {
    const html = st.say();
    if (text.dataset.html !== html) { text.innerHTML = html; text.dataset.html = html; }
  }
  if (typeof st.next === 'function') {
    const b = document.getElementById('tut-next'); const label = st.next();
    if (b && b.textContent !== label) b.textContent = label;
  }
}

/** Skip button or the last step: close the tour. A skipping first-timer still gets the gift. */
function finish({ skipped = false } = {}) {
  if (skipped) tour.onSkip?.();
  // Brief 053: the main tour explains coins, so a keeper who goes all the way through it needs no coin hint.
  if (!skipped && tour !== RING_TOUR && S.moneyHints) S.moneyHints.coins = true;
  Object.assign(tour.state(), { done: true, base: null });
  running = false;
  clearInterval(pollId); rafId++;
  document.getElementById('tut')?.remove();
  saveGame();
  renderActiveTab();
  if (tour !== RING_TOUR && !skipped) window.scrollTo(0, 0);
}

function payGift() {
  if (!payFarewellGift()) return;
  giftPaidNow = true;
  renderResources();
  saveGame();
}

// --- Drawing ---------------------------------------------------------------------------

function ensureLayer() {
  if (document.getElementById('tut')) return;
  const el = document.createElement('div');
  el.id = 'tut';
  el.innerHTML = `
    <div id="tut-dim"></div>
    <div id="tut-spot" class="hidden"></div>
    <div id="tut-bubble" role="dialog" aria-live="polite">
      <div class="tut-cinder" id="tut-cinder"></div>
      <div class="tut-body">
        <div class="tut-name">Cinder <span class="dim" id="tut-count"></span></div>
        <div class="tut-text" id="tut-text"></div>
        <p class="tut-hint" id="tut-hint" role="status"></p>
        <div class="tut-actions"><button id="tut-skip" class="ghost">Skip tutorial</button><span id="tut-next-slot"></span></div>
      </div>
    </div>`;
  document.body.appendChild(el);
  el.querySelector('#tut-skip').addEventListener('click', () => finish({ skipped: true }));
  el.querySelector('#tut-next-slot').addEventListener('click', e => {
    if (e.target.id === 'tut-next') advance();
    if (e.target.id === 'tut-go') { const st = tour.steps[tour.getStep()]; if (st?.go) { window.scrollTo(0, 0); switchTab(st.go); } }
  });
  // First run: taps outside the spotlight (and Cinder) do nothing.
  document.addEventListener('click', guardClick, true);
}

// Brief 104 (Eugene, 13 Dec): Cinder is the baby Cindermira Tender's approved picture (was Cinderhound) (beast_tender_baby_ember),
// loaded through the normal creature art path, so it's cached like any creature. While it loads, or if it can't,
// the box shows 🔥 (css .tut-cinder.art-loading).
const CINDER = { id: 'cinder', name: 'Cinder', element: 'ember', type: 'beast', cls: 'tender', rarity: 'rare', tier: 1, seed: 7, stats: {} };

function loadCinder() {
  const box = document.getElementById('tut-cinder');
  if (!box || box.dataset.artState) return; // mounted once; the art path keeps it drawn
  mountArt(box, CINDER);
}

function renderBubble(i) {
  const st = tour.steps[i];
  shownStep = i;
  document.getElementById('tut-hint').textContent = '';
  scrolledFor = -1;
  const text = document.getElementById('tut-text');
  const html = val(st.say);
  text.innerHTML = html; text.dataset.html = html;
  document.getElementById('tut-count').textContent = `· ${tour.steps.slice(0, i + 1).filter(s => interactive || s.tour !== false).length}/${tour.steps.filter(s => interactive || s.tour !== false).length}`;
  // A replay always offers Next; the first run only where the step needs no action.
  const label = val(st.next) || (!interactive && !st.go ? 'Next' : '');
  document.getElementById('tut-next-slot').innerHTML = st.go
    ? `<button id="tut-go" class="primary">Follow me →</button>`
    : label ? `<button id="tut-next" class="primary">${label}</button>` : '';
  const bubble = document.getElementById('tut-bubble');
  bubble.classList.toggle('no-next', !st.go && !label); // nothing to press here: Skip goes up beside the name, and the card is shorter
  bubble.classList.remove('pop'); void bubble.offsetWidth; bubble.classList.add('pop');
  loadCinder();
}

function targetsOf(st) {
  const main = typeof st.target === 'function' ? st.target() : (st.target ? $(st.target) : null);
  const extra = (st.also || []).map(s => $(s)).filter(Boolean);
  return { main, all: [main, ...extra].filter(Boolean) };
}

const TOP_PX = 58; // css #tut-bubble.top: just under the top bar

function placeSpotlight() {
  if (!running) return;
  const st = tour.steps[tour.getStep()];
  const spot = document.getElementById('tut-spot');
  const dim = document.getElementById('tut-dim');
  const bubble = document.getElementById('tut-bubble');
  if (!st || !spot) return;
  // An egg waiting to hatch always comes first: Cinder steps aside until it's open. Ship item 16b: that includes his own
  // hatch step, so neither his dim, his spotlight nor his bubble ever covers or darkens the hatch or its reveal card
  // (the hatch screen says "Tap the egg" itself).
  const layer = document.getElementById('tut');
  const aside = isHatchOpen() || windowOpen() || !!document.getElementById('fusion-reveal');
  layer.classList.toggle('aside', aside);
  if (aside) return;
  const { main } = targetsOf(st);
  const r = main?.getBoundingClientRect();
  if (!main || !r || (r.width === 0 && r.height === 0)) {
    spot.classList.add('hidden');
    // First run with a missing target: dim and wait. A replay never blocks taps.
    dim.classList.toggle('hidden', !interactive);
    bubble.classList.remove('top');
    return;
  }
  if (scrolledFor !== tour.getStep()) {
    scrolledFor = tour.getStep();
    const tabsTop = document.getElementById('tabs').getBoundingClientRect().top;
    if (st.under) {
      const top = TOP_PX + bubble.offsetHeight + 8, room = tabsTop - 12;
      let by = Math.max(0, r.bottom - room);
      if (r.top - by < top) by = r.top - top; // no room for all of it: its top wins
      if (by) window.scrollBy({ top: by, behavior: 'smooth' });
    } else if (r.top < 60 || r.bottom > tabsTop - 4) main.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }
  dim.classList.add('hidden');
  spot.classList.remove('hidden');
  const pad = 6;
  Object.assign(spot.style, {
    left: `${r.left - pad}px`, top: `${r.top - pad}px`,
    width: `${r.width + pad * 2}px`, height: `${r.height + pad * 2}px`,
  });
  // Keep Cinder out of the way: top of the screen when the target is low, and vice versa.
  bubble.classList.toggle('top', !!st.under || r.top + r.height / 2 > window.innerHeight * 0.5);
}

function guardClick(e) {
  if (!running || !interactive) return;
  const t = e.target;
  if (isHatchOpen() && t.closest('#hatch')) return; // hatching is never blocked
  if (windowOpen() && t.closest('#modal-backdrop')) return; // nor is a window the keeper opened (a monster's card): it must close again
  if (t.closest('#fusion-reveal')) return;
  if (t.closest('#tut-bubble') || t.closest('#toasts') || t.closest('#btn-mute')) return; // mute works anywhere
  // A quick keeper can tap what comes next before the 0.2 s check has moved Cinder on: move him on now, so the tap counts.
  if (tour.steps[tour.getStep()]?.done?.(tour.state().base)) { advance(); if (!running) return; }
  const st = tour.steps[tour.getStep()];
  if (st && !st.next || (st && st.id === 'build-pick')) {
    const { all } = targetsOf(st);
    if (all.some(el => el.contains(t))) return;
  }
  // Eugene 22 Dec: "the menu buttons down the bottom don't work". A menu tap always answers: it leaves the Ring tour and
  // goes where it was asked to; in the first tour Cinder says how to get there.
  // The tour's dim layer lies over the menu, so the button is found under the tap.
  const under = e.detail > 0 ? document.elementsFromPoint(e.clientX, e.clientY) : [t];
  const menu = under.map(x => x.closest('#tabs .tab')).find(Boolean);
  if (menu && tour === RING_TOUR) {
    e.preventDefault(); e.stopPropagation();
    if (menu.dataset.tab === 'ring') return;
    finish();
    switchTab(menu.dataset.tab);
    toast('🔥 Cinder: "See you in the Ring! Tap the gear to take my Ring tour again."', '', { low: true });
    return;
  }
  if (menu) document.getElementById('tut-hint').textContent = 'The menu opens after this short tour. Do this step, or tap Skip tutorial.';
  e.preventDefault();
  e.stopPropagation();
  const bubble = document.getElementById('tut-bubble');
  bubble?.classList.remove('nudge'); void bubble?.offsetWidth; bubble?.classList.add('nudge');
}
