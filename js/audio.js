// ============================================================================
// audio.js — the game's one WebAudio context, its effects bus and its two small instruments (a tone, a run of notes).
// Moved out of ui_fusion_reveal.js (23 Dec 2026) so the soundtrack and the menu sounds can use it without pulling in the
// UI modules. Everything here goes quiet with the 🔊 switch (sound.js) and a hidden tab.
// ============================================================================

import { CONFIG } from './config.js';
import { muted, onMuteChange } from './sound.js';

let actx = null;
// Every effect goes through one bus: twice as loud as it was, so it sits on top of the music, with a limiter so a chest,
// a fanfare and a win landing together never crackle (23 Dec 2026).
const outs = new WeakMap();
function bus(ctx) {
  const g = ctx.createGain(), c = ctx.createDynamicsCompressor();
  g.gain.value = 2; c.threshold.value = -10; c.ratio.value = 8; c.attack.value = 0.003; c.release.value = 0.12;
  g.connect(c).connect(ctx.destination);
  return g;
}
/** Where a sound effect connects (the music has its own level and skips this). */
export function gameOut(ctx) { return outs.get(ctx) || ctx.destination; }
/** The one shared WebAudio context (null when CONFIG.ui.fusionReveal.sound is off or audio is missing). Also used by
 *  the chest burst (ui_burst.js), so the game keeps one context and one sound switch. */
export function gameAudio() {
  if (!CONFIG.ui.fusionReveal.sound || muted() || document.visibilityState === 'hidden') return null;
  try {
    if (!actx) { const A = window.AudioContext || window.webkitAudioContext; if (!A) return null; actx = new A(); outs.set(actx, bus(actx)); }
    // 'interrupted' is Safari's own state (iPhone: a call, the lock screen); no other browser reports it.
    if (actx.state === 'suspended' || actx.state === 'interrupted') actx.resume().catch(() => {});
    return actx;
  } catch { return null; }
}
// Mute and a hidden tab both suspend the context, so nothing already playing keeps sounding.
const quiet = () => { if (actx && (muted() || document.visibilityState === 'hidden')) actx.suspend().catch(() => {}); };
onMuteChange(quiet);
document.addEventListener('visibilitychange', quiet);
// iPhone only: after a call or the lock screen, any tap brings the sound back (not just the buttons that make one).
document.addEventListener('pointerup', () => { if (actx && actx.state === 'interrupted') gameAudio(); }, true);
export function tone(ctx, freq, at, len, peak, type = 'sine') {
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.value = freq;
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(peak, at + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, at + len);
  o.connect(g).connect(gameOut(ctx));
  o.start(at); o.stop(at + len + 0.05);
}
/** A short run of notes on the shared context (the Ring's sounds): { notes, gapS, lenS, peak, type }. */
export function playNotes({ notes, gapS, lenS, peak, type }) {
  const ctx = gameAudio();
  if (!ctx) return;
  notes.forEach((freq, i) => tone(ctx, freq, ctx.currentTime + 0.02 + i * gapS, lenS, peak, type));
}
