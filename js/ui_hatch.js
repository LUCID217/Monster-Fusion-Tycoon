// ============================================================================
// ui_hatch.js — tap-to-hatch. A bought egg is already a creature in state
// (shop.js decides it the moment you pay); this is the reveal the player
// performs: tap the egg CONFIG.tutorial.hatchTaps times, it cracks, out it
// comes. Pure presentation: closing early never loses the creature.
// ============================================================================

import { CONFIG } from './config.js';
import { rarityColor, displayName } from './creature.js';
import { artImage } from './art.js';
import { esc, mountShowcase, warmSoon, levelText } from './ui.js';

let open = false;
let resolveDone = null;

/** True while the hatch overlay is on screen (the tutorial waits on this). */
export function isHatchOpen() { return open; }

function layer() {
  let el = document.getElementById('hatch');
  if (!el) {
    el = document.createElement('div');
    el.id = 'hatch';
    el.className = 'hidden';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-modal', 'true');
    document.body.appendChild(el);
  }
  return el;
}

/** Cracks drawn over the egg; one more path shows with each tap. */
const CRACKS = [
  'M50 18 L44 34 L54 42 L46 58',
  'M30 52 L40 56 L36 68 L48 72',
  'M70 48 L60 58 L68 66 L58 78',
];

/**
 * Show the hatch overlay for a creature that just came out of an egg.
 * eggKey: 'mystery' | element key | 'radiant'. Resolves when the player closes it.
 */
export function showHatch(creature, { eggKey = 'mystery', isNew = false } = {}) {
  const taps = CONFIG.tutorial.hatchTaps;
  const el = layer();
  const egg = artImage('egg', eggKey) || artImage('egg', 'mystery');
  let count = 0;
  open = true;
  warmSoon(); // brief 041: its card in the Reserve pen is ready by the time the egg is tapped open
  el.innerHTML = `
    <div class="hatch-card">
      <div class="hatch-title" id="hatch-title">Tap the egg to hatch it!</div>
      <button class="hatch-egg" id="hatch-egg" aria-label="Tap the egg">
        ${egg ? `<img src="${egg}" alt="">` : '<span style="font-size:96px">🥚</span>'}
        <svg class="hatch-cracks" viewBox="0 0 100 100" aria-hidden="true">
          ${CRACKS.slice(0, taps).map((d, i) => `<path data-crack="${i}" d="${d}"/>`).join('')}
        </svg>
      </button>
      <div class="hatch-dots" id="hatch-dots">${Array.from({ length: taps }, () => '<span></span>').join('')}</div>
      <div class="hatch-result hidden" id="hatch-result">
        <div class="hatch-art" id="hatch-art"></div>
        <h2 style="color:${rarityColor(creature)};margin:4px 0">${esc(displayName(creature))}</h2>
        <div class="dim">${levelText(creature)} · ${esc(creature.rarity)}${isNew ? ' · <span class="gold">✦ New species!</span>' : ''}</div>
        <div class="dim" style="font-size:.82rem;margin-top:4px">It's waiting in your Reserve pen.</div>
        <button id="hatch-done" class="primary" style="margin-top:12px;padding:10px 34px">Yay!</button>
      </div>
    </div>`;
  el.classList.remove('hidden');

  const eggBtn = el.querySelector('#hatch-egg');
  eggBtn.addEventListener('click', () => {
    if (count >= taps) return;
    count++;
    el.querySelectorAll('#hatch-dots span')[count - 1]?.classList.add('on');
    el.querySelector(`[data-crack="${count - 1}"]`)?.classList.add('on');
    eggBtn.classList.remove('wobble'); void eggBtn.offsetWidth; eggBtn.classList.add('wobble');
    if (count < taps) {
      el.querySelector('#hatch-title').textContent = count === taps - 1 ? 'One more tap!' : 'Keep tapping!';
      return;
    }
    eggBtn.classList.add('burst');
    el.querySelector('#hatch-title').textContent = 'It hatched!';
    setTimeout(() => {
      eggBtn.classList.add('hidden');
      el.querySelector('#hatch-dots').classList.add('hidden');
      el.querySelector('#hatch-result').classList.remove('hidden');
      mountShowcase(el.querySelector('#hatch-art'), creature);
    }, 280);
  });

  return new Promise(resolve => {
    resolveDone = resolve;
    el.addEventListener('click', e => {
      if (e.target.closest('#hatch-done')) closeHatch();
    });
  });
}

export function closeHatch() {
  const el = layer();
  el.classList.add('hidden');
  el.innerHTML = '';
  open = false;
  const r = resolveDone; resolveDone = null;
  r?.();
}
