// ============================================================================
// sound.js — the game's one mute switch (ship item 8). A device setting kept under its own key beside the save
// (CONFIG.portal.muteKey), never in it: no save change. The 🔊 button is fixed above every screen and overlay.
// The shared WebAudio context (ui_fusion_reveal.js) asks muted() before every sound and is suspended while muted
// or while the tab is hidden.
// ============================================================================

import { CONFIG } from './config.js';
import { storeGet, storeSet } from './save.js';

let isMuted = storeGet(CONFIG.portal.muteKey) === '1';
const listeners = [];

export function muted() { return isMuted; }
export function onMuteChange(fn) { listeners.push(fn); }
/** device: false (a portal's own mute, portal.js) changes the sound now without touching the keeper's stored choice. */
export function setMuted(on, { device = true } = {}) {
  isMuted = !!on;
  if (device) storeSet(CONFIG.portal.muteKey, isMuted ? '1' : null);
  paint();
  for (const fn of listeners) fn(isMuted);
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
