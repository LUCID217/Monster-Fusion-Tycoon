// ============================================================================
// mode.js — Golden Dusk and Night mode (Eugene, 28 Dec 2026). Everybody starts on Golden Dusk, players from before it too;
// Night mode is the look the game had until then, kept for whoever likes to play in the dark. A device setting under its own key
// beside the save (CONFIG.ui.mode.key), never in it: no save change. The colours are one set of names with two sets of
// values (css/style.css, "TWO SETS OF COLOURS"); this file only puts .night on <html>. index.html does the same before the
// first paint, so a night player never sees a flash of day.
// ============================================================================
import { CONFIG } from './config.js';
import { storeGet, storeSet } from './save.js';

// The line under "Night mode" says what a tap brings. A matching pair, one line each on a phone (Eugene, 30 Dec 2026: the old
// "Put the monsters down" sounded like the vet). Swap the words here; index.html holds a copy of the day one for the first paint.
export const MODE_LINES = { toNight: 'Nigh-nighs, little monsters', toDay: 'Wakey wakey, little monsters' };

const root = () => document.documentElement;
const listeners = [];
export function isNight() { return root().classList.contains('night'); }
/** Called after a change of mode, with true for night. */
export function onModeChange(fn) { listeners.push(fn); }

function paint() {
  const on = isNight(), b = document.getElementById('btn-night');
  if (b) {
    b.setAttribute('aria-checked', String(on));
    b.querySelector('.nm-ico use').setAttribute('href', on ? '#i-moon' : '#i-sun');
    b.querySelector('.nm-line').textContent = on ? MODE_LINES.toDay : MODE_LINES.toNight;
  }
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', on ? '#1a1046' : '#256f8b');
}
function apply(on) {
  root().classList.toggle('night', on);
  paint();
  for (const fn of listeners) fn(on);
}
let want = null; // the last choice made, so a second tap during the fade turns it back
/** The switch: at once, under a short dusk that swells and clears. Kept for next time where the browser allows it. */
export function setNight(on) {
  want = on;
  storeSet(CONFIG.ui.mode.key, on ? 'night' : null);
  document.getElementById('mode-fade')?.remove();
  const turn = () => { if (want === on && isNight() !== on) apply(on); };
  const veil = document.createElement('div');
  if (matchMedia('(prefers-reduced-motion: reduce)').matches || !veil.animate) return turn();
  veil.id = 'mode-fade'; veil.setAttribute('aria-hidden', 'true');
  document.body.append(veil);
  const ms = CONFIG.ui.mode.fadeMs; // the colours change while the veil is at its fullest
  veil.animate([{ opacity: 0 }, { opacity: .96, offset: .45 }, { opacity: .96, offset: .6 }, { opacity: 0 }], { duration: ms, easing: 'ease-in-out' }).onfinish = () => veil.remove();
  setTimeout(turn, ms / 2);
}

export function wireMode() {
  // index.html set the class already; this repeats it for a page that skipped that line.
  root().classList.toggle('night', storeGet(CONFIG.ui.mode.key) === 'night');
  document.getElementById('btn-night')?.addEventListener('click', e => { e.stopPropagation(); setNight(!(want ?? isNight())); }); // the menu stays open, so the switch can be seen to move
  paint();
}
