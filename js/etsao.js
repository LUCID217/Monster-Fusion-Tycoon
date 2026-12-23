// ============================================================================
// etsao.js — ETSAO core (ETS Adaptive Optimisation), JS edition.
// Measures frame time on start and while effects play, and steps render scale, effect density and frame pacing
// up or down (CONFIG.etsao.tiers) to keep frame times even. Render scale only shrinks effect canvases' backing
// store: the browser upscales them to full size, and every bit of UI (DOM text, buttons, cards) stays native.
// Idle capping: loops that run through frame() drop to CONFIG.etsao.idleFps once nothing has been touched for
// idleAfterMs, and jump back to full rate on the next touch. Presentation only: reads no game state, writes none,
// saves nothing, sends nothing. No allocation per frame (fixed ring buffer, one queue swapped in place).
// ============================================================================

import { CONFIG } from './config.js';

const C = () => CONFIG.etsao;
const now = () => performance.now();

let tier = 0;
let refreshHz = 60;
let refreshMs = 1000 / 60;                      // the screen's own frame time (median of the last window)
let sinceRun = 1e9, steady = false;             // screen frames since the loops last ran; a queued loop asked never to idle
let lastInput = -1e9;
let calm = 0, slow = 0;                         // windows in a row with headroom / over budget (one hitch never steps)
const ring = new Float32Array(64), scratch = new Float32Array(64);
let filled = 0, head = 0;
let lastTs = 0, lastRun = 0, pumping = false, probeUntil = 0;
let queue = [], spare = [];

const T = () => C().tiers[Math.min(tier, C().tiers.length - 1)];

/** Backing-store scale for effect canvases (1 = device pixels, capped at DPR 3). The canvas keeps its CSS size, so a
 *  lower scale is upscaled smoothly rather than shown smaller; never below 1 device pixel per CSS pixel. */
export function renderScale() { return C().enabled ? T().scale : 1; }
/** The device pixel ratio an effect canvas should draw at: DPR (cap 3) x render scale, at least 1. */
export function effectDpr() { return Math.max(1, Math.min(3, globalThis.devicePixelRatio || 1) * renderScale()); }
/** Multiplier for particle and sparkle counts (1 = full). */
export function effectDensity() { return C().enabled ? T().density : 1; }
/** Scale a particle count by effect density (at least 1 when n > 0). */
export function dense(n) { return n > 0 ? Math.max(1, Math.round(n * effectDensity())) : 0; }
/** Frame rate effect loops are paced to while busy (the lowest tier holds a steady 30). */
export function busyFps() { return C().enabled ? Math.min(T().fps, refreshHz >= 100 && C().highRefresh ? 120 : 60) : 1000; }
/** The frame time loops through frame() are paced to right now, in ms (idle or busy). */
export function frameBudgetMs() { return C().enabled ? 1000 / (isIdle() ? C().idleFps : busyFps()) : 1000 / 60; }
/** True when nothing has been touched for idleAfterMs: loops through frame() run at idleFps. */
export function isIdle() { return C().enabled && now() - lastInput > C().idleAfterMs; }
/** The current state, for tests and the dev kit. */
export function etsaoState() { return { tier, refreshHz, scale: renderScale(), density: effectDensity(), idle: isIdle(), samples: filled }; }
/** Tests: force a tier. */
export function setTier(i) { tier = Math.max(0, Math.min(C().tiers.length - 1, i | 0)); }

/** Run cb on a coming animation frame, paced: idleFps when idle, busyFps otherwise. Call again from cb to loop.
 *  steady: a loop somebody is watching (the Fusion Chamber's helix) keeps the busy rate; dropping it to idleFps after
 *  three seconds without a touch read as a stutter (Eugene, 23 Dec 2026). */
export function frame(cb, always = false) {
  queue.push(cb);
  if (always) steady = true;
  if (!pumping) { pumping = true; requestAnimationFrame(pump); }
}

/** Is it time to run? Every n-th screen frame, counted, so the gaps are even on any screen: comparing times ran 1, 2, 1, 2
 *  frames apart at 144 or 165 Hz. The clock only catches up after dropped frames. (Exported for the tests.) */
export function isDue(frames, elapsed, fps, screenMs) {
  return frames >= Math.max(1, Math.round(1000 / fps / screenMs)) || elapsed >= 1000 / fps + screenMs / 2;
}

function pump(ts) {
  const dt = lastTs ? ts - lastTs : 0;
  lastTs = ts;
  const idle = isIdle() && !steady;
  if (!idle && dt > 0 && dt < 250) sample(dt); // idle frames are capped on purpose; a long gap is a hidden tab
  const fps = idle ? C().idleFps : busyFps();
  sinceRun++;
  const due = isDue(sinceRun, ts - lastRun, fps, refreshMs) || !queue.length;
  if (due && queue.length) {
    lastRun = ts; sinceRun = 0; steady = false;
    const run = queue; queue = spare; spare = run;   // swap in place: callbacks queued now run next frame
    for (let i = 0; i < run.length; i++) run[i](ts);
    run.length = 0;
  }
  if (queue.length || ts < probeUntil) requestAnimationFrame(pump);
  else { pumping = false; lastTs = 0; }
}

function sample(dt) {
  ring[head] = dt; head = (head + 1) % ring.length; if (filled < ring.length) filled++;
  if (head % C().windowFrames !== 0 || filled < C().windowFrames) return;
  const n = C().windowFrames;
  for (let i = 0; i < n; i++) scratch[i] = ring[(head - n + i + ring.length) % ring.length];
  const win = scratch.subarray(0, n); win.sort();
  const median = win[n >> 1];
  if (median > 0) refreshMs = Math.max(2, Math.min(1000 / 60, median)); // slower than 60 Hz is a busy device, not the screen
  const p90 = win[Math.floor(n * 0.9)];
  if (median > 0 && median < 10.5) refreshHz = 120; // a 90/120 Hz screen
  const budget = 1000 / busyFps();
  if (p90 > budget * C().stepDownAt) { calm = 0; if (++slow >= C().stepDownWindows && tier < C().tiers.length - 1) { tier++; slow = 0; } }
  else if (p90 < budget * C().stepUpAt && tier > 0) { slow = 0; if (++calm >= C().stepUpWindows) { tier--; calm = 0; } }
  else { calm = 0; slow = 0; }
}

/** Start: wire the touch listeners and measure a short probe of frames (picks the starting tier). */
export function startEtsao() {
  if (!C().enabled || typeof window === 'undefined') return;
  const touch = () => { lastInput = now(); };
  for (const ev of ['pointerdown', 'keydown', 'wheel', 'touchstart']) window.addEventListener(ev, touch, { passive: true, capture: true });
  document.addEventListener('visibilitychange', () => { lastTs = 0; }); // the hidden gap is not a slow frame
  // The probe waits for the first view to settle (boot decodes are not the device's frame rate), then measures
  // full-rate frames for probeMs.
  setTimeout(() => {
    touch();
    probeUntil = now() + C().probeMs;
    if (!pumping) { pumping = true; requestAnimationFrame(pump); }
  }, C().probeDelayMs);
}

/** Mark the game busy (an effect started): full frame rate until idleAfterMs after this. */
export function wake() { lastInput = now(); }
