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

import { CONFIG } from './config.js';
import { S, reserveCreatures, creaturesInHabitat, habitatCapacity, tutorialFreeEgg, tutorialFreeFusion } from './state.js';
import { nextHabitatCost } from './economy.js';
import { saveGame } from './save.js';
import { generateCreatureArt } from './art.js';
import { switchTab, renderResources, renderActiveTab, toast, fmt } from './ui.js';
import { isHatchOpen } from './ui_hatch.js';

const T = () => S.tutorial;
const $ = sel => document.querySelector(sel);
const tabBtn = t => $(`#tabs .tab[data-tab="${t}"]`);
const onTab = t => $('#tabs .tab.active')?.dataset.tab === t;
const hasOpenSlot = () => S.habitatOrder.some(hid => creaturesInHabitat(hid).length < habitatCapacity(S.habitats[hid]));
const SPECIES = 125;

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
    say: 'Next stop: the <b>Den</b>. Follow me!',
    done: () => onTab('den'),
  },
  {
    id: 'den', tab: 'den', target: '#tab-den .den-stage',
    say: `The Den is where the magic happens. You pick <b>two monsters</b> and <b>fuse</b> them into a new one.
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
    say: 'Now for the fun part. Back to the <b>Den</b> we go!',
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
    say: 'The Den is glowing… your two monsters are fusing into something new! ✨',
    done: () => !S.pendingFusion,
  },
  {
    id: 'reveal', tab: 'den', target: '#tab-den .section', tour: false,
    say: `A brand-new monster! A fusion mixes the parents' <b>element</b>, <b>body</b> and <b>class</b>,
      so keep experimenting to fill your <b>Dex</b>. Real fusions cost coins and take longer.`,
    next: 'Awesome!',
  },
  {
    id: 'rarity', tab: 'den',
    say: () => {
      const R = CONFIG.economy.rarityRevenuePerSec, pct = Math.round(CONFIG.habitats.sanctuaryExoticRevenueMult * 100);
      return `Here's a big tip! <b>Rarer monsters earn way more</b> (a Rare makes about
        ${Math.round(R.rare / R.common)}× a Common). But from <b>Uncommon</b> up they also <b>cost upkeep</b>,
        even waiting in the Reserve pen. 🌾 Meadows charge no upkeep, but Rare and better only earn ${pct}% there.`;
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

const stepIndex = id => STEPS.findIndex(s => s.id === id);
const val = v => (typeof v === 'function' ? v() : v);

// --- Engine -------------------------------------------------------------------------

let running = false;
let interactive = true;   // first run: block taps outside the spotlight
let shownStep = -1;       // step whose bubble is on screen
let scrolledFor = -1;     // step we already scrolled the target into view for
let pollId = null, rafId = null;
let cinderSvg = '';

/** Is the guided tour on screen right now? */
export function tutorialRunning() { return running; }

/** Start (or resume, after a reload) the tutorial. */
export function startTutorial() {
  if (running) return;
  running = true;
  interactive = !T().giftGiven;
  ensureLayer();
  loadCinder();
  enterStep(Math.min(T().step || 0, STEPS.length - 1), { resume: true });
  pollId = setInterval(poll, 200);
  const frame = () => { placeSpotlight(); rafId = requestAnimationFrame(frame); };
  rafId = requestAnimationFrame(frame);
}

/** Replay from ⚙️: a relaxed tour from the top, no rewards repeated. */
export function replayTutorial() {
  if (running) return;
  Object.assign(T(), { done: false, step: 0, base: null });
  saveGame();
  startTutorial();
}

function enterStep(i, { resume = false } = {}) {
  // Skip steps that make no sense right now (or in a replay).
  while (i < STEPS.length && ((!interactive && STEPS[i].tour === false) || STEPS[i].skip?.())) i++;
  if (i >= STEPS.length) return finish();
  const st = STEPS[i];
  T().step = i;
  if (!resume || T().base == null) T().base = st.base ? st.base() : null;
  if (st.tab && !onTab(st.tab) && (resume || st.next)) switchTab(st.tab);
  st.enter?.();
  saveGame();
  renderBubble(i);
}

function advance() { enterStep(T().step + 1); }

function poll() {
  if (!running) return;
  const st = STEPS[T().step];
  if (!st) return finish();
  if (st.done && st.done(T().base)) return advance(); // progress wins over a rewind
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
  if (skipped && !T().giftGiven) {
    payGift();
    toast(`🔥 Cinder: "Off you go then! Take <b>${fmt(CONFIG.tutorial.farewellGiftCoins)} coins</b> for the road."`, 'gold');
  }
  Object.assign(T(), { done: true, base: null });
  running = false;
  clearInterval(pollId); cancelAnimationFrame(rafId);
  document.getElementById('tut')?.remove();
  saveGame();
  renderActiveTab();
}

function payGift() {
  if (T().giftGiven) return;
  T().giftGiven = true;
  S.resources.coins += CONFIG.tutorial.farewellGiftCoins;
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
    if (e.target.id === 'tut-go') { const st = STEPS[T().step]; if (st?.go) { window.scrollTo(0, 0); switchTab(st.go); } }
  });
  // First run: taps outside the spotlight (and Cinder) do nothing.
  document.addEventListener('click', guardClick, true);
}

function loadCinder() {
  const paint = () => { const c = document.getElementById('tut-cinder'); if (c && cinderSvg) c.innerHTML = cinderSvg; };
  if (cinderSvg) return paint();
  // Cinder is an Ember Beast with no class gear: just a friendly fire pup.
  generateCreatureArt({ id: 'cinder', element: 'ember', type: 'beast', cls: 'none', rarity: 'rare', tier: 1, seed: 7, stats: {} })
    .then(r => { cinderSvg = r.svg; paint(); })
    .catch(() => { cinderSvg = '<span style="font-size:40px">🔥</span>'; paint(); });
}

function renderBubble(i) {
  const st = STEPS[i];
  shownStep = i;
  scrolledFor = -1;
  const text = document.getElementById('tut-text');
  const html = val(st.say);
  text.innerHTML = html; text.dataset.html = html;
  document.getElementById('tut-count').textContent = `· ${STEPS.slice(0, i + 1).filter(s => interactive || s.tour !== false).length}/${STEPS.filter(s => interactive || s.tour !== false).length}`;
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
  const st = STEPS[T().step];
  const spot = document.getElementById('tut-spot');
  const dim = document.getElementById('tut-dim');
  const bubble = document.getElementById('tut-bubble');
  if (!st || !spot) return;
  // An egg waiting to hatch always comes first: Cinder steps aside until it's open.
  const layer = document.getElementById('tut');
  const aside = isHatchOpen() && st.id !== 'hatch';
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
  if (scrolledFor !== T().step) {
    scrolledFor = T().step;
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
  if (t.closest('#tut-bubble') || t.closest('#toasts')) return;
  const st = STEPS[T().step];
  if (st && !st.next || (st && st.id === 'build-pick')) {
    const { all } = targetsOf(st);
    if (all.some(el => el.contains(t))) return;
  }
  e.preventDefault();
  e.stopPropagation();
  const bubble = document.getElementById('tut-bubble');
  bubble?.classList.remove('nudge'); void bubble?.offsetWidth; bubble?.classList.add('nudge');
}
