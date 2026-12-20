// ============================================================================
// ui_tutorial.js — Cinder's guided first run.
// A fire beast in a speech bubble walks a new keeper through every core
// action. Each action step spotlights the real button and WAITS for the
// player to press it (learning by doing). Progress lives in S.tutorial so a
// reload resumes mid-tour.
//
// First run (no farewell gift paid yet) is interactive: taps outside the
// spotlight are blocked so nobody gets lost. A replay from ⚙️ is a relaxed
// tour: every step has a Next button and nothing is blocked or re-rewarded.
// ============================================================================

import { CONFIG, ELEMENTS, ELEMENT_CYCLE, overcomesTarget } from './config.js';
import { S, reserveCreatures, creaturesInHabitat, habitatCapacity, tutorialFreeEgg, tutorialFreeFusion } from './state.js';
import { payFarewellGift } from './wallet.js';
import { allowanceRefillText } from './limits.js';
import { nextHabitatCost } from './economy.js';
import { saveGame } from './save.js';
import { switchTab, renderResources, renderActiveTab, toast, fmt, mountArt, COIN, ESS, REL } from './ui.js';
import { isHatchOpen } from './ui_hatch.js';
import { setRingVisitHook, setFightHold } from './ui_battle.js';
import { activeSpar } from './sparring.js';
import { DEX_TOTAL } from './dex.js';
import { frame as paced } from './etsao.js';

const T = () => S.tutorial;
const $ = sel => document.querySelector(sel);
const tabBtn = t => $(`#tabs .tab[data-tab="${t}"]`);
const onTab = t => $('#tabs .tab.active')?.dataset.tab === t;
const hasOpenSlot = () => S.habitatOrder.some(hid => creaturesInHabitat(hid).length < habitatCapacity(S.habitats[hid]));
const SPECIES = DEX_TOTAL; // every species in the Dex, hybrids included (brief 046)

// --- The script ----------------------------------------------------------------
// say:    Cinder's line (string or fn).
// target: what to spotlight (selector or fn returning an element).
// tab:    the tab this step lives on (restored when resuming).
// base:   counter snapshot taken when the step starts; done(base) checks it.
// next:   a button label: the step advances when it's pressed.
// go:     a tab Cinder walks the keeper to ("Follow me →"); tapping the tab works too.
// tour:   false = skip this step in a replay (needs first-run state).

const STEPS = [
  {
    id: 'hello', tab: 'menagerie',
    say: () => `Hi there, keeper! I'm <b>Cinder</b>. 🔥 Welcome to your very own monster menagerie!
      I've put <b>${fmt(CONFIG.economy.startingCoins)} coins</b> in your purse to get you started.`,
    next: 'Hi Cinder!',
  },
  {
    id: 'expect',
    say: `Here's how it works: your monsters <b>earn coins</b>, you spend coins on <b>eggs</b>,
      then <b>fuse</b> two monsters into a brand-new one. There are <b>${SPECIES}</b> to discover!
      Let me show you around. It only takes a minute.`,
    next: "Let's go!",
  },
  {
    id: 'collect', tab: 'menagerie', target: '#btn-collect',
    say: `This is your <b>Menagerie</b>. Monsters living in a pen earn coins, and they pile up right here.
      Tap <b>Collect</b> to bank them!`,
    base: () => S.counters.collects, done: b => S.counters.collects > b,
  },
  {
    id: 'den-tab', target: () => tabBtn('den'), go: 'den',
    say: 'Next stop: the <b>Fusion Chamber</b>. Follow me!',
    done: () => onTab('den'),
  },
  {
    id: 'den', tab: 'den', target: '#tab-den .den-stage',
    say: `The Fusion Chamber is where the magic happens. You pick <b>two monsters</b> and <b>fuse</b> them into a new one.
      We'll do that in a moment. First, let's get you another monster.`,
    next: 'OK!',
  },
  {
    id: 'shop-tab', target: () => tabBtn('shop'), go: 'shop',
    say: 'This way to the <b>Shop</b>!',
    done: () => onTab('shop'),
  },
  {
    id: 'buy-egg', tab: 'shop', target: '#buy-egg',
    say: () => tutorialFreeEgg()
      ? `Eggs hatch into new monsters. Your first one's on me! Tap the <b>Mystery egg</b>.`
      : 'Eggs hatch into new monsters. Tap the <b>Mystery egg</b> to buy one.',
    base: () => S.counters.eggsBought, done: b => S.counters.eggsBought > b,
  },
  {
    id: 'hatch', skip: () => !isHatchOpen(), // shown whenever an egg is waiting (first run or replay)
    target: () => $('#hatch-result:not(.hidden) #hatch-done') || $('#hatch-egg'),
    say: () => $('#hatch-result:not(.hidden)')
      ? 'Look who it is! Tap <b>Yay!</b> to welcome them.'
      : `Ooh, it's wobbling! <b>Tap the egg ${CONFIG.tutorial.hatchTaps} times</b> to crack it open.`,
    done: () => !isHatchOpen(),
  },
  {
    id: 'menagerie-tab', target: () => tabBtn('menagerie'), go: 'menagerie',
    say: `New monsters wait in the <b>Reserve pen</b>, where they earn nothing.
      Let's go give yours a home in the <b>Menagerie</b>.`,
    done: () => onTab('menagerie'),
  },
  {
    id: 'place', tab: 'menagerie', target: '#btn-autoplace', tour: false,
    skip: () => !reserveCreatures().length || !hasOpenSlot(),
    say: 'Tap <b>Auto-place</b> to move monsters from the Reserve pen into a pen with room.',
    base: () => reserveCreatures().length, done: b => reserveCreatures().length < b,
  },
  {
    id: 'den-tab-2', target: () => tabBtn('den'), go: 'den',
    say: 'Now for the fun part. Back to the <b>Fusion Chamber</b> we go!',
    done: () => onTab('den'),
  },
  {
    id: 'pick', tab: 'den', target: '#den-roster', tour: false,
    also: ['#den-a', '#den-b'],
    say: 'Tap <b>two monsters</b> under <i>Your creatures</i> to pick them as parents.',
    done: () => !!$('#btn-fuse') || !!S.pendingFusion,
  },
  {
    id: 'fuse', tab: 'den', target: '#btn-fuse', tour: false,
    also: ['#den-roster', '#den-a', '#den-b'],
    rewind: () => !$('#btn-fuse') && !S.pendingFusion ? 'pick' : null,
    say: () => tutorialFreeFusion()
      ? `Below the parents you can see the odds of what you'll get. Now tap <b>Fuse!</b>
         This first one's free, and quick.`
      : 'Below the parents you can see the odds. Now tap <b>Fuse!</b>',
    base: () => S.counters.fusions, done: b => S.counters.fusions > b,
  },
  {
    id: 'fusing', tab: 'den', target: '#tab-den .fusion-progress', tour: false,
    say: 'The Fusion Chamber is glowing… your two monsters are fusing into something new! ✨',
    done: () => !S.pendingFusion,
  },
  {
    id: 'reveal', tab: 'den', target: '#tab-den .section', tour: false,
    say: `A brand-new monster! A fusion mixes the parents' <b>element</b>, <b>body</b> and <b>class</b>,
      so keep experimenting to fill your <b>Bestiary</b>. Real fusions cost coins and take longer.`,
    next: 'Awesome!',
  },
  {
    id: 'rarity', tab: 'den',
    say: () => {
      const R = CONFIG.economy.earnPerMinByRarity, pct = Math.round(CONFIG.habitats.sanctuaryExoticRevenueMult * 100);
      return `Here's a big tip! <b>Rarer monsters earn way more</b> (a Rare makes about
        ${Math.round(R.rare / R.common)}× a Common). But from <b>Uncommon</b> up they also <b>cost upkeep</b>,
        eaten out of their island's chest. 🌾 Meadows charge no upkeep, but Rare and better only earn ${pct}% there.`;
    },
    next: 'Good to know!',
  },
  {
    id: 'menagerie-tab-2', target: () => tabBtn('menagerie'), go: 'menagerie',
    say: 'Back to the <b>Menagerie</b> we go!',
    done: () => onTab('menagerie'),
  },
  {
    id: 'place-2', tab: 'menagerie', target: '#btn-autoplace', tour: false,
    skip: () => !reserveCreatures().length || !hasOpenSlot(),
    say: `Your new monster is waiting in the Reserve pen, earning nothing. Tap <b>Auto-place</b>
      to put it to work. The rarest go in first, since they cost upkeep.`,
    base: () => reserveCreatures().length, done: b => reserveCreatures().length < b,
  },
  {
    id: 'build', tab: 'menagerie', target: '#expand-box',
    say: `When your pens fill up, build a <b>new habitat</b>. Meadows are free to run.
      Element habitats (like my 🔥 Ember Ridge!) pay more for matching monsters, but charge upkeep.
      If you ever start losing coins, the <b>Keeper's Advisor</b> will tell you who and why.
      Tap <b>Build a new habitat</b>.`,
    done: () => !!$('#expand-box')?.open,
  },
  {
    id: 'build-pick', tab: 'menagerie', target: '#biome-buttons', tour: false,
    also: ['#expand-box > summary'],
    skip: () => !$('#biome-buttons'),
    rewind: () => $('#expand-box') && !$('#expand-box').open ? 'build' : null,
    say: () => S.resources.coins >= nextHabitatCost()
      ? 'Pick a biome to build it. A 🌾 <b>Meadow</b> is the safe choice, or pick your favourite element!'
      : `A new habitat costs <b>${fmt(nextHabitatCost())} coins</b>. Come back when you've saved up!`,
    next: () => S.resources.coins >= nextHabitatCost() ? 'Maybe later' : 'Got it',
    base: () => S.habitatOrder.length, done: b => S.habitatOrder.length > b,
  },
  {
    id: 'gear', target: '#btn-menu',
    say: `If you ever get stuck, tap the <b>⚙️ gear</b> up top. It has <b>How to play</b>, saving,
      and you can take this tour with me again any time.`,
    next: 'Got it',
  },
  {
    id: 'bye',
    say: "That's everything! You're a natural. Go fuse something amazing. See you around, keeper! 🔥",
    next: 'Bye Cinder!',
  },
  {
    id: 'gift', tour: false,
    skip: () => T().giftGiven,
    enter: payGift,
    say: () => `Oh wait! I almost forgot… here, take <b>${fmt(CONFIG.tutorial.farewellGiftCoins)} coins</b>
      for the road. Happy hatching! 🎁`,
    next: 'Thanks Cinder!',
  },
];

const stepIndex = id => tour.steps.findIndex(s => s.id === id);
const val = v => (typeof v === 'function' ? v() : v);


// --- Cinder's Ring tour (brief 008) --------------------------------------------
// Written for keepers who have never played a fighting game. Hands-on: they
// pick a fighter and start a real fight, which holds still until Cinder has
// finished explaining it; the fight only begins when the tour ends.

/** "🔥 Ember beats ❄️ Frost, ❄️ Frost beats 🌿 Grove, …" built from the cycle. */
function beatsChain() {
  const out = [];
  let el = ELEMENT_CYCLE[0];
  for (let i = 0; i < ELEMENT_CYCLE.length; i++) {
    const t = overcomesTarget(el);
    out.push(`${ELEMENTS[el].icon} ${ELEMENTS[el].label} beats ${ELEMENTS[t].icon} ${ELEMENTS[t].label}`);
    el = t;
  }
  return out.join(', ');
}

const backToStart = () => (!$('#fight') ? 'spar' : null);

const RING_STEPS = [
  {
    id: 'ring-hello', tab: 'ring',
    say: `Welcome to the <b>Sparring Ring</b>! 🥊 Here your monsters practise against wild monsters.
      It's a friendly game: <b>nobody gets hurt</b>, and not winning <b>costs you nothing</b>.`,
    next: 'Show me!',
  },
  {
    id: 'ring-pick', tab: 'ring', target: '#ring-roster',
    say: 'First, choose who fights. <b>Tap any of your monsters</b> below.',
    done: () => !!$('#ring-pick'),
  },
  {
    id: 'ring-moves', tab: 'ring', target: '#ring-pick .moves',
    say: `Every monster knows <b>4 moves</b>. The one marked <i>auto</i> happens all by itself.
      The other three are <b>specials</b>: big moves that <b>you</b> choose when to use.`,
    next: 'Got it',
  },
  {
    id: 'spar', tab: 'ring', target: '#btn-spar',
    say: 'Ready? Tap <b>Spar!</b> to start the fight.',
    done: () => !!$('#fight'),
  },
  {
    id: 'ring-you', target: '#fight .fighter.you', rewind: backToStart,
    say: `This is <b>your monster</b>. The <b style="color:var(--good)">green bar</b> is its health.
      The <b style="color:var(--gold)">yellow bar</b> is <b>energy ⚡</b>. <b>Tap the bar to fill it!</b>
      Your monster does its <b>basic move</b> on its own, and each basic turn the bar fills a bit, plus a little more
      for every tap. Taps only count on basic turns.`,
    next: 'OK',
  },
  {
    id: 'ring-foe', target: '#fight .fighter.foe', rewind: backToStart,
    say: `Up top is the <b>wild monster</b>. Empty its <b style="color:var(--good)">green bar</b> before it empties yours,
      and you win! The two monsters take turns, all on their own.`,
    next: 'OK',
  },
  {
    id: 'ring-elements', target: '#fight-log', rewind: backToStart,
    say: () => `One more thing: <b>elements</b>. ${beatsChain()}. A monster hits
      <b>×${CONFIG.battle.overcomeMult}</b> harder against the one it beats. This box tells you who has the edge,
      and shows each move as it happens.`,
    next: 'Got it',
  },
  {
    id: 'ring-specials', target: '#specials', rewind: backToStart,
    say: `These are your <b>four moves</b>. <b>1 Basic</b> is lit: your monster uses it on its own.
      <b>2 and 3</b> are your class moves, <b>4</b> your element special. A special <b>lights up</b> once your energy
      bar ⚡ is full enough; tap it and it fires on your turn (tap <b>1 Basic</b> to change your mind).
      The trick: watch the wild monster. When it's <b>winding up</b> a big move, the class move that answers it
      <b>glows</b>. Tap it for perfect timing! Used with nothing to answer, it fires the rival up, so keep energy
      for that answer and fire <b>4</b> when you have some to spare.`,
    next: 'Got it',
  },
  {
    id: 'ring-rewards', rewind: backToStart,
    say: () => `<b>Win</b> and you earn ${COIN} coins and ${ESS} essence (${allowanceRefillText('paidWins')}). <b>Don't win?</b> No problem at all:
      it costs nothing, so just tap <b>Rematch</b> and try again!`,
    next: 'Good to know!',
  },
  {
    id: 'ring-go', rewind: backToStart,
    say: `That's everything! When you tap <b>Let's fight!</b> the fight begins and I'll step aside.
      Tap the <b>⚙️ gear</b> any time to take this tour with me again. Go get 'em! 🔥`,
    next: "Let's fight!",
  },
];

const MAIN_TOUR = {
  steps: STEPS,
  state: () => S.tutorial,
  // A skipping first-timer still gets the farewell gift.
  onSkip: () => {
    if (S.tutorial.giftGiven) return;
    payGift();
    toast(`🔥 Cinder: "Off you go then! Take <b>${fmt(CONFIG.tutorial.farewellGiftCoins)} coins</b> for the road."`, 'gold');
  },
};
const RING_TOUR = { steps: RING_STEPS, state: () => S.battle.tour };
let tour = MAIN_TOUR;

// First Ring visit: Cinder shows up (once the first-run tour is over).
setRingVisitHook(() => {
  if (!running && S.tutorial.done && S.battle?.tour && !S.battle.tour.done && !activeSpar()) startRingTour();
});
// Strict order: the whole Ring tour first, then the fight, then the result.
// While the Ring tour is on screen the fight never moves.
setFightHold(() => running && tour === RING_TOUR);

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
  tour = MAIN_TOUR;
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
 *  starts from the top (a fight can't survive a reload) and is hands-on. */
export function startRingTour() {
  if (running || activeSpar()) return;
  tour = RING_TOUR;
  Object.assign(S.battle.tour, { done: false, step: 0, base: null });
  running = true; // before switchTab: rendering the Ring tab must not start the tour again
  switchTab('ring');
  begin(true, { resume: false });
}

function begin(isInteractive, { resume }) {
  running = true;
  interactive = isInteractive;
  ensureLayer();
  loadCinder();
  enterStep(resume ? Math.min(tour.state().step || 0, tour.steps.length - 1) : 0, { resume });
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
  tour.state().step = i;
  if (!resume || tour.state().base == null) tour.state().base = st.base ? st.base() : null;
  if (st.tab && !onTab(st.tab) && (resume || st.next)) switchTab(st.tab);
  st.enter?.();
  saveGame();
  renderBubble(i);
}

function advance() { enterStep(tour.state().step + 1); }

function poll() {
  if (!running) return;
  const st = tour.steps[tour.state().step];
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
  if (!skipped && tour === MAIN_TOUR && S.moneyHints) S.moneyHints.coins = true;
  Object.assign(tour.state(), { done: true, base: null });
  running = false;
  clearInterval(pollId); rafId++;
  document.getElementById('tut')?.remove();
  saveGame();
  renderActiveTab();
}

function payGift() {
  if (!payFarewellGift()) return;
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
        <div class="tut-actions"><button id="tut-skip" class="ghost">Skip tutorial</button><span id="tut-next-slot"></span></div>
      </div>
    </div>`;
  document.body.appendChild(el);
  el.querySelector('#tut-skip').addEventListener('click', () => finish({ skipped: true }));
  el.querySelector('#tut-next-slot').addEventListener('click', e => {
    if (e.target.id === 'tut-next') advance();
    if (e.target.id === 'tut-go') { const st = tour.steps[tour.state().step]; if (st?.go) { window.scrollTo(0, 0); switchTab(st.go); } }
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
  bubble.classList.remove('pop'); void bubble.offsetWidth; bubble.classList.add('pop');
  loadCinder();
}

function targetsOf(st) {
  const main = typeof st.target === 'function' ? st.target() : (st.target ? $(st.target) : null);
  const extra = (st.also || []).map(s => $(s)).filter(Boolean);
  return { main, all: [main, ...extra].filter(Boolean) };
}

function placeSpotlight() {
  if (!running) return;
  const st = tour.steps[tour.state().step];
  const spot = document.getElementById('tut-spot');
  const dim = document.getElementById('tut-dim');
  const bubble = document.getElementById('tut-bubble');
  if (!st || !spot) return;
  // An egg waiting to hatch always comes first: Cinder steps aside until it's open. Ship item 16b: that includes his own
  // hatch step, so neither his dim, his spotlight nor his bubble ever covers or darkens the hatch or its reveal card
  // (the hatch screen says "Tap the egg" itself).
  const layer = document.getElementById('tut');
  const aside = isHatchOpen();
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
  if (scrolledFor !== tour.state().step) {
    scrolledFor = tour.state().step;
    const tabsTop = document.getElementById('tabs').getBoundingClientRect().top;
    if (r.top < 60 || r.bottom > tabsTop - 4) main.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }
  dim.classList.add('hidden');
  spot.classList.remove('hidden');
  const pad = 6;
  Object.assign(spot.style, {
    left: `${r.left - pad}px`, top: `${r.top - pad}px`,
    width: `${r.width + pad * 2}px`, height: `${r.height + pad * 2}px`,
  });
  // Keep Cinder out of the way: top of the screen when the target is low, and vice versa.
  bubble.classList.toggle('top', r.top + r.height / 2 > window.innerHeight * 0.5);
}

function guardClick(e) {
  if (!running || !interactive) return;
  const t = e.target;
  if (isHatchOpen() && t.closest('#hatch')) return; // hatching is never blocked
  if (t.closest('#tut-bubble') || t.closest('#toasts') || t.closest('#btn-mute')) return; // mute works anywhere
  const st = tour.steps[tour.state().step];
  if (st && !st.next || (st && st.id === 'build-pick')) {
    const { all } = targetsOf(st);
    if (all.some(el => el.contains(t))) return;
  }
  e.preventDefault();
  e.stopPropagation();
  const bubble = document.getElementById('tut-bubble');
  bubble?.classList.remove('nudge'); void bubble?.offsetWidth; bubble?.classList.add('nudge');
}
