// ============================================================================
// sound.js — the game's one mute switch (ship item 8). A device setting kept under its own key beside the save
// (CONFIG.portal.muteKey), never in it: no save change. The 🔊 button is fixed above every screen and overlay.
// The shared WebAudio context (ui_fusion_reveal.js) asks muted() before every sound and is suspended while muted
// or while the tab is hidden.
// ============================================================================

import { CONFIG } from './config.js';
import { storeGet, storeSet } from './save.js';

// One mute owner (release review L2): the keeper's own choice plus holds (a portal's muteAudio, an ad on screen). The
// sound is off while the keeper chose it or any hold is on; a hold never touches the keeper's stored choice.
let keeper = storeGet(CONFIG.portal.muteKey) === '1';
const holds = new Set();
let isMuted = keeper;
const listeners = [];

export function muted() { return isMuted; }
export function onMuteChange(fn) { listeners.push(fn); }
function apply() {
  isMuted = keeper || holds.size > 0;
  paint();
  for (const fn of listeners) fn(isMuted);
}
/** The keeper's own switch (stored beside the save). */
export function setMuted(on) {
  keeper = !!on;
  storeSet(CONFIG.portal.muteKey, keeper ? '1' : null);
  apply();
}
/** Hold the sound off (`on`) or let it go for one owner ('portal', 'ad'); the keeper's choice is untouched. */
export function holdMute(owner, on) {
  if (on) holds.add(owner); else holds.delete(owner);
  apply();
}

function paint() {
  const b = document.getElementById('btn-mute');
  if (!b) return;
  b.textContent = isMuted ? '🔇' : '🔊';
  b.setAttribute('aria-pressed', String(isMuted));
  b.setAttribute('aria-label', isMuted ? 'Sound off: tap to turn it on' : 'Sound on: tap to mute');
  b.title = isMuted ? 'Sound off' : 'Mute';
}

export function wireMute() {
  const b = document.getElementById('btn-mute');
  if (!b) return;
  b.addEventListener('click', e => { e.stopPropagation(); setMuted(!isMuted); });
  paint();
}
