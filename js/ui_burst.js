// ============================================================================
// ui_burst.js — the chest burst when a keeper taps Collect (report 126 E2, Eugene 17 Dec: the island's chest pops
// open, coins and gold sparkles shower out and fly to the coin counter, with a chest-pop and coin-shower sound;
// bigger for a fuller chest, one big burst for Collect all).
// Cheap: plain divs moved by transform and opacity (Web Animations, run on the compositor), no filters, no canvas
// shadows, pointer-events none, removed when done. DOM layers draw at the device pixel ratio, so they are sharp on
// a DPR 3 phone. Reduced motion: no chest and no particles; the sound follows the game's one sound switch
// (CONFIG.ui.fusionReveal.sound), as the fusion reveal's does. Presentation only: reads no game state, writes none.
// ============================================================================

import { CONFIG } from './config.js';
import { gameAudio, gameOut, reducedMotion } from './ui_fusion_reveal.js';

const B = () => CONFIG.ui.coinBurst;

/** How many coins one burst draws: more for more coins (log scale), more again for a fuller chest or Collect all. */
export function burstCoins(amount, { big = false, fill = 0 } = {}) {
  const b = B();
  if (!(amount >= 1)) return 0;
  const raw = b.min + b.perDecade * Math.log10(amount) * (big ? 1.5 : 1) + (big ? 0 : 4 * Math.min(1, Math.max(0, fill)));
  return Math.max(b.min, Math.min(big ? b.maxBig : b.max, Math.round(raw)));
}

function part(cls, x, y) {
  const el = document.createElement('div');
  el.className = cls;
  el.setAttribute('aria-hidden', 'true');
  el.style.left = `${x}px`; el.style.top = `${y}px`;
  document.body.appendChild(el);
  return el;
}

/** Gold stars that spray out of a point, twinkle and fade where they are. */
function sparkle(x0, y0, m, grow) {
  const b = B();
  for (let i = 0; i < m; i++) {
    const el = part('spark-burst', x0, y0 - 10);
    const ang = -Math.PI / 2 + (((i * 0.618) % 1) - 0.5) * Math.PI * 1.7;
    const r = b.spreadPx * grow * (0.8 + ((i * 53) % 10) / 12);
    const sx = Math.cos(ang) * r, sy = Math.sin(ang) * r, s = 0.7 + ((i * 29) % 10) / 14;
    const anim = el.animate([
      { transform: 'translate(-50%, -50%) scale(.2) rotate(0deg)', opacity: 0 },
      { transform: `translate(calc(-50% + ${sx * 0.6}px), calc(-50% + ${sy * 0.6}px)) scale(${s * 1.3}) rotate(45deg)`, opacity: 1, offset: 0.3 },
      { transform: `translate(calc(-50% + ${sx}px), calc(-50% + ${sy + 14}px)) scale(${s * 0.4}) rotate(90deg)`, opacity: 0 },
    ], { duration: b.durationMs + 200, delay: 100 + (i % 6) * 40, easing: 'ease-out', fill: 'backwards' });
    anim.onfinish = anim.oncancel = () => el.remove();
  }
}
/** A small spray of gold stars over element `from` (a reached Bestiary goal). None under reduced motion. */
export function sparkleOver(from) {
  if (!from || reducedMotion() || typeof document.body.animate !== 'function') return;
  const r = from.getBoundingClientRect();
  sparkle(r.left + r.width / 2, r.top + r.height / 2, B().max, 1);
}

/**
 * Pop a chest open over element `from`, shower coins and sparkles out of it and fly the coins to the coin counter.
 * `fill` (0-1) is how full the chest was. Returns the number of coins drawn (0 under reduced motion).
 * The sound plays either way.
 */
export function chestBurst(from, amount, { big = false, fill = 0 } = {}) {
  if (!(amount >= 1)) return 0;
  playChestSound(amount, { big });
  const b = B();
  if (!from || reducedMotion()) return 0;
  const to = document.getElementById('res-coins');
  if (!to || typeof document.body.animate !== 'function') return 0;
  const a = from.getBoundingClientRect(), c = to.getBoundingClientRect();
  const x0 = a.left + a.width / 2, y0 = a.top + a.height / 2, x1 = c.left + 14, y1 = c.top + c.height / 2;
  const grow = big ? 1.4 : 1 + 0.25 * Math.min(1, Math.max(0, fill));
  // The chest: the painted treasure chest (the same picture as the Collect button, Eugene 21 Dec: not the old flat
  // placeholder) pops up with a golden glow behind it, gives a little shake as the coins burst out, then fades.
  const chest = part('chest-pop' + (big ? ' big' : ''), x0, y0);
  const zone = from.closest('[data-zone]')?.dataset.zone; // each island has its own chest
  if (zone) chest.dataset.zone = zone;
  chest.innerHTML = '<span class="chest-glow"></span><span class="chest-art"></span>';
  const pop = chest.animate([
    { transform: 'translate(-50%, -50%) scale(.3) rotate(0deg)', opacity: 0 },
    { transform: 'translate(-50%, -60%) scale(1.15) rotate(-6deg)', opacity: 1, offset: 0.2 },
    { transform: 'translate(-50%, -60%) scale(1.05) rotate(5deg)', opacity: 1, offset: 0.32 },
    { transform: 'translate(-50%, -60%) scale(1) rotate(0deg)', opacity: 1, offset: 0.7 },
    { transform: 'translate(-50%, -60%) scale(.9) rotate(0deg)', opacity: 0 },
  ], { duration: b.durationMs + 300, easing: 'ease-out' });
  pop.onfinish = pop.oncancel = () => chest.remove();
  chest.querySelector('.chest-glow').animate([{ transform: 'scale(.4)', opacity: 0 }, { transform: 'scale(1.2)', opacity: 1, offset: 0.35 }, { transform: 'scale(1.5)', opacity: 0 }],
    { duration: b.durationMs, delay: 80, fill: 'backwards', easing: 'ease-out' });
  // The coins: a fan out of the open lid, then to the counter.
  const n = burstCoins(amount, { big, fill });
  for (let i = 0; i < n; i++) {
    const el = part('coin-burst', x0, y0 - 8);
    // Golden-ratio spread so neighbours land apart: a fountain out of the lid, not a queue.
    const ang = -Math.PI / 2 + (((i * 0.618034) % 1) - 0.5) * Math.PI * 1.4;
    const r = b.spreadPx * grow * (0.5 + ((i * 37) % 10) / 14);
    const sx = Math.cos(ang) * r, sy = Math.sin(ang) * r;
    const anim = el.animate([
      { transform: 'translate(-50%, -50%) scale(.4)', opacity: 0 },
      { transform: `translate(calc(-50% + ${sx}px), calc(-50% + ${sy}px)) scale(1.1)`, opacity: 1, offset: 0.35 },
      { transform: `translate(calc(-50% + ${x1 - x0}px), calc(-50% + ${y1 - y0 + 8}px)) scale(.6)`, opacity: 0.9 },
    ], { duration: b.durationMs, delay: 120 + ((i * 7) % n) * b.staggerMs, easing: 'cubic-bezier(.3,.7,.4,1)', fill: 'backwards' });
    anim.onfinish = anim.oncancel = () => el.remove();
  }
  sparkle(x0, y0, Math.round(n * b.sparkleRatio), grow);
  to.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.18)' }, { transform: 'scale(1)' }], { duration: 260, delay: b.durationMs + 140 });
  return n;
}

// --- sound (WebAudio, synthesised: no asset, no download) ---------------------------------------------------------
/** A soft wooden pop as the lid flips, then a shower of coin chinks (more for more coins). Gentle; scales a little
 *  with the amount. Silent when the game's sound switch is off. */
export function playChestSound(amount, { big = false } = {}) {
  const ctx = gameAudio();
  if (!ctx) return false;
  const b = B();
  try {
    const v = Math.min(b.volumeMax, b.volume * (1 + b.volumePerDecade * Math.log10(Math.max(1, amount))));
    const t = ctx.currentTime + 0.02;
    // The pop: a quick downward sine thump plus a short filtered noise click.
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'sine'; o.frequency.setValueAtTime(220, t); o.frequency.exponentialRampToValueAtTime(90, t + 0.12);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v * 1.6, t + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
    o.connect(g).connect(gameOut(ctx)); o.start(t); o.stop(t + 0.2);
    const len = Math.floor(ctx.sampleRate * 0.05), buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (((i * 7919) % 2003) / 1001.5 - 1) * (1 - i / len); // fixed noise, no Math.random
    const ns = ctx.createBufferSource(), nf = ctx.createBiquadFilter(), ng = ctx.createGain();
    ns.buffer = buf; nf.type = 'bandpass'; nf.frequency.value = 1800; ng.gain.value = v * 0.9;
    ns.connect(nf).connect(ng).connect(gameOut(ctx)); ns.start(t + 0.1);
    // The shower: metallic chinks (two close partials each), spread over ~0.6 s, rising a little.
    const n = Math.max(b.chinksMin, Math.min(b.chinksMax, Math.round(b.chinksMin + 3 * Math.log10(Math.max(1, amount)) * (big ? 1.4 : 1))));
    const notes = [2349, 2637, 2960, 3136, 3520, 3951];
    for (let i = 0; i < n; i++) {
      const at = t + 0.16 + (i / n) * 0.6 + ((i * 13) % 5) * 0.008, f = notes[(i * 5) % notes.length];
      for (const [mul, lvl] of [[1, 0.5], [2.76, 0.18]]) {
        const co = ctx.createOscillator(), cg = ctx.createGain();
        co.type = 'triangle'; co.frequency.value = f * mul;
        cg.gain.setValueAtTime(0.0001, at); cg.gain.exponentialRampToValueAtTime(v * lvl, at + 0.004); cg.gain.exponentialRampToValueAtTime(0.0001, at + 0.14);
        co.connect(cg).connect(gameOut(ctx)); co.start(at); co.stop(at + 0.18);
      }
    }
    return true;
  } catch { return false; }
}

/** Swallow a tap that lands where the Collect tap did, for a moment after the panel redraws, so the second tap of a
 *  quick double tap does not hit whatever button slid under the finger (seen in testing: Collect all's second tap
 *  opened the Shop). Taps anywhere else go through. */
let shield = null, shieldOn = false;
export function tapShield(e, ms = B().tapShieldMs) {
  if (!e || typeof e.clientX !== 'number') return;
  shield = { x: e.clientX, y: e.clientY, until: performance.now() + ms };
  if (shieldOn) return;
  shieldOn = true;
  document.addEventListener('click', ev => {
    if (!shield || performance.now() >= shield.until) return;
    const r = B().tapShieldPx;
    if (Math.abs(ev.clientX - shield.x) <= r && Math.abs(ev.clientY - shield.y) <= r) { ev.stopPropagation(); ev.preventDefault(); }
  }, true);
}
