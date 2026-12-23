// ============================================================================
// ui_start.js — the title screen (Eugene, 23 Dec 2026: "no gap between pressing to start the experience and the experience
// beginning"). Browsers allow no sound before a touch, so where the music may not start by itself the first touch is the
// player's own "Tap to begin": the theme is already loaded (music.js) and comes in on that tap, as the game fades up.
// Where sound is allowed (an installed game, a player the browser knows) or not wanted (muted, Music: off), it steps aside.
// It is in index.html, so it is the first thing painted and also covers the game while its pictures arrive.
// ============================================================================
import { CONFIG } from './config.js';
import { muted } from './sound.js';
import { musicOn, soundAllowed, beginMusic } from './music.js';
import { liveHtml, coverBox } from './live_scene.js';

const el = () => document.getElementById('start');
/** True while the title screen is up (no ad, hint or gameplay event yet). */
export function startShown() { const s = el(); return !!s && !s.classList.contains('gone'); }

function leave(done) {
  const s = el();
  if (!s || s.classList.contains('gone')) return;
  s.classList.add('gone');
  setTimeout(() => s.remove(), CONFIG.ui.start.fadeMs + 100);
  done?.();
}

/** Show it or step aside; `done` runs once, when the game is in the player's hands. */
export async function openStart(done) {
  const s = el();
  if (!s) return done?.();
  // __mftNoStart: the test suite's switch (set before the page loads), so a test starts in the game.
  if (!CONFIG.ui.start.enabled || window.__mftNoStart || muted() || !musicOn()) { beginMusic(false); return leave(done); }
  const box = s.querySelector('.live');
  if (box) { box.innerHTML = liveHtml('meadow', { fx: false }); coverBox(box, 'meadow', innerWidth, innerHeight); }
  const go = e => {
    if (e.type === 'keydown' && (e.ctrlKey || e.metaKey || e.altKey || e.key === 'Tab')) return;
    e.preventDefault(); e.stopPropagation(); // nothing under the title hears this tap
    off();
    beginMusic(true);
    leave(done);
  };
  // On the window, in the capture phase: first in line, before any screen that filters taps (the tour does).
  const off = () => { removeEventListener('click', go, true); removeEventListener('keydown', go, true); };
  addEventListener('click', go, true); addEventListener('keydown', go, true);
  s.classList.add('ready');
  if (await soundAllowed()) { if (startShown()) { off(); beginMusic(true); leave(done); } }
}
