// ============================================================================
// music.js — the soundtrack and the small sounds of the menus (Eugene, 23 Dec 2026).
// Loops: assets/music/{theme,fusion,ring}.mp3, composed and rendered by tools/music/make_music.py (all our own notes).
// The screen picks the loop (the Fusion Chamber and the Ring have their own) and the change is a crossfade. The
// theme is fetched and decoded as soon as the first screen is up, so it comes in the moment sound is allowed: at once where the
// browser lets a page play, otherwise on the player's first touch (the title screen, ui_start.js).
// Everything runs on the game's one audio context (audio.js), so the 🔊 switch and a hidden tab silence it.
// Music on/off is a device setting beside the save (CONFIG.music.key), like mute: no save change.
// ============================================================================

import { CONFIG } from './config.js';
import { storeGet, storeSet } from './save.js';
import { muted, onMuteChange } from './sound.js';
import { gameAudio, playNotes } from './audio.js';

// The build adds a content hash to each path; the one-file offline build has no music (null).
export const MUSIC_FILES = {
  theme: 'assets/music/theme.mp3',
  fusion: 'assets/music/fusion.mp3',
  ring: 'assets/music/ring.mp3',
  reveal: 'assets/music/reveal.mp3',
};

const M = () => CONFIG.music;
const buffers = new Map(); // name -> Promise<AudioBuffer|null>, newest last (decoded music is large: few are kept)
let want = 'theme';        // the loop this screen asks for
let now = null;            // { name, src, gain } playing
let touched = false;       // the first touch has happened
let on = storeGet(M().key) !== '0';
let duckUntil = 0;
let first = true;          // the first loop of the visit comes straight in

export function musicOn() { return on; }
/** For tests: what plays and what is wanted. */
export function musicState() { return { on, want, playing: now?.name ?? null, loaded: [...buffers.keys()] }; }

export function setMusicOn(v) {
  on = !!v;
  storeSet(M().key, on ? null : '0');
  if (on) sync(); else stop(M().fadeS / 2);
  paintButton();
}

/** The loop for a screen: 'theme', 'fusion' or 'ring'. */
export function setMusicScene(name) {
  want = MUSIC_FILES?.[name] ? name : 'theme';
  sync();
}

// No request that can only fail (it would log an error each time): a file:// copy has no music, an offline page waits.
const canFetch = () => /^https?:$/.test(location.protocol) && navigator.onLine !== false;

// The files as they came (2.3 MB in all): kept, so a screen's loop never waits for the network a second time.
const files = new Map();
function bytes(name) {
  if (!files.has(name)) {
    const p = fetch(MUSIC_FILES[name]).then(r => (r.ok ? r.arrayBuffer() : null)).catch(() => null);
    files.set(name, p);
    p.then(b => { if (!b) files.delete(name); });
  }
  return files.get(name);
}
/** Once the first loop plays: fetch the others, so the Fusion Chamber and the Ring open with theirs. */
async function fetchRest() { if (canFetch()) for (const n of Object.keys(MUSIC_FILES)) await bytes(n); }

function load(ctx, name) {
  let p = buffers.get(name);
  if (!p && !canFetch()) return Promise.resolve(null);
  if (p) buffers.delete(name);
  else {
    p = bytes(name).then(b => (b ? (ctx || quietDecoder()).decodeAudioData(b.slice(0)) : null)).catch(() => null); // a copy: decoding empties it
    p.then(b => { if (!b && buffers.get(name) === p) buffers.delete(name); }); // no signal: asked for again on the next change
  }
  buffers.set(name, p);
  const loops = [...buffers.keys()].filter(k => k !== 'reveal');
  if (loops.length > M().keepLoops) buffers.delete(loops[0]);
  return p;
}

/** Decodes before any touch: an offline context needs no permission to make sound, because it makes none. */
function quietDecoder() { const O = window.OfflineAudioContext || window.webkitOfflineAudioContext; return new O(2, 1, 44100); }
/** Have this screen's loop ready before it may play. */
export function readyMusic() { if (!navigator.connection?.saveData && on && !muted() && MUSIC_FILES) load(null, want).catch(() => {}); }

/** May this page make sound without a touch? (An installed game or a site the player uses a lot: often. A phone's browser: no.) */
export async function soundAllowed() {
  const ctx = on && MUSIC_FILES && gameAudio();
  if (!ctx) return false;
  for (let i = 0; i < 6 && ctx.state !== 'running'; i++) await new Promise(r => setTimeout(r, 50));
  return ctx.state === 'running';
}
/** The player is in (`now`: their tap, or a browser that allows sound): the loop starts. Without it, the next touch does. */
export function beginMusic(now) { if (now) { touched = true; gameAudio(); sync(); } }

function stop(fadeS) {
  if (!now) return;
  const { src, gain } = now, t = gain.context.currentTime;
  now = null;
  gain.gain.cancelScheduledValues(t);
  gain.gain.setTargetAtTime(0, t, fadeS / 4);
  try { src.stop(t + fadeS * 1.5); } catch { /* already stopped */ }
}

async function sync() {
  if (!on || !touched || !MUSIC_FILES || now?.name === want) return;
  const ctx = gameAudio();
  if (!ctx) return; // muted or hidden: the switch or the tab coming back asks again
  const name = want, buf = await load(ctx, name);
  if (!buf || !on || want !== name || now?.name === name) return;
  stop(M().fadeS);
  const src = ctx.createBufferSource(), gain = ctx.createGain(), t = ctx.currentTime;
  // The file holds rollS of the loop's end, the loop, then rollS of its start (make_music.py), so looping one whole
  // loop length from the middle of the first roll is seamless whatever padding the MP3 decoder adds.
  const roll = M().rollS, lead = roll / 2;
  src.buffer = buf; src.loop = true;
  src.loopStart = lead; src.loopEnd = lead + M().loopS[name];
  gain.gain.setValueAtTime(0, t);
  gain.gain.setTargetAtTime(level(ctx), t, first ? M().firstFadeS / 3 : M().fadeS / 3);
  first = false;
  src.connect(gain).connect(ctx.destination);
  src.start(t, roll);
  now = { name, src, gain };
  fetchRest();
}

const level = ctx => M().volume * (ctx.currentTime < duckUntil ? M().duck : 1);

/** Dip the music under something that matters, for `s` seconds. */
function duck(ctx, s) {
  duckUntil = ctx.currentTime + s;
  if (!now) return;
  now.gain.gain.cancelScheduledValues(ctx.currentTime);
  now.gain.gain.setTargetAtTime(M().volume * M().duck, ctx.currentTime, 0.08);
  now.gain.gain.setTargetAtTime(M().volume, duckUntil, 0.5);
}

/** The newborn's fanfare: the whole hook. Resolves false when it can't play (the caller's ding still does). */
export async function playFanfare() {
  const ctx = gameAudio();
  if (!ctx || !on || !MUSIC_FILES) return false;
  const buf = await load(ctx, 'reveal');
  if (!buf || !gameAudio()) return false;
  const src = ctx.createBufferSource(), g = ctx.createGain();
  g.gain.value = M().fanfareVolume;
  src.buffer = buf; src.connect(g).connect(ctx.destination); src.start();
  duck(ctx, buf.duration * 0.8);
  return true;
}
/** Fetch the fanfare while a fusion brews, so it lands with the card. */
export function warmFanfare() { const ctx = on && MUSIC_FILES && gameAudio(); if (ctx) load(ctx, 'reveal'); }

// --- menu sounds --------------------------------------------------------------------------------------------------
/** One of CONFIG.ui.sfx's short sounds. */
export function sfx(name) { if (!touched) return; const s = CONFIG.ui.sfx[name]; if (s) playNotes(s); }

// Buttons that already make their own sound (the chest, the eggs, the Ring's moves, Fuse, picking a parent).
const OWN_SOUND = '#btn-collect, #btn-collect-all, .hb-collect, #btn-fuse, .den-slot, #den-roster, #hatch, .ring-modal .move, .rg-moves, #btn-mute, [data-quiet]';
function onClick(e) {
  const t = e.target instanceof Element ? e.target : null;
  if (!t || t.closest(OWN_SOUND)) return;
  const b = t.closest('button, [role="button"], summary, select, .creature-card, .habitat-pin');
  if (!b || b.disabled) return;
  if (b.matches('.tab')) sfx('tab');
  else if (b.matches('.primary')) sfx('confirm');
  else if (/close|back|cancel|skip/i.test(b.id + ' ' + b.className) || /^(close|back|cancel|not now)\b/i.test(b.textContent.trim())) sfx('back');
  else sfx('tap');
}

function paintButton() {
  const b = document.getElementById('btn-music');
  if (!b) return;
  b.textContent = on ? '🎵 Music: on' : '🎵 Music: off';
  b.setAttribute('aria-pressed', String(on));
}

export function wireMusic() {
  document.addEventListener('click', onClick, true);
  const onTouch = () => { touched = true; sync(); };
  for (const ev of ['pointerup', 'keydown', 'click']) document.addEventListener(ev, onTouch, { once: true, capture: true });
  onMuteChange(m => { if (!m) resume(); });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') resume(); });
  window.addEventListener('online', resume);
  document.getElementById('btn-music')?.addEventListener('click', () => setMusicOn(!on));
  paintButton();
}
function resume() { if (on && touched && !muted()) { gameAudio(); sync(); } } // gameAudio() wakes the suspended context
