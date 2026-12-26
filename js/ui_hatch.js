// ============================================================================
// ui_hatch.js — tap-to-hatch. A bought egg is already a creature in state
// (shop.js decides it the moment you pay); this is the reveal the player
// performs: tap the egg CONFIG.tutorial.hatchTaps times, it cracks, out it
// comes. Pure presentation: closing early never loses the creature.
//
// Hatch juice (Eugene, 17 Dec 2026, CONFIG.ui.hatchJuice): each tap wobbles the egg harder, grows its cracks and
// throws shell chips with a crack sound rising in pitch; the last tap splits the shell along the crack with a soft
// flash and element-coloured sparkles, then the card pops out with the fusion reveal's ding (more sparkles for a
// rarer creature, NEW! for a first species). After the first crack a tap anywhere else skips to the card. Particles
// share the fusion reveal's glow sprites and sound (ui_fusion_reveal.js): one canvas drawn at the device pixel ratio
// (cap 3), no filters or shadowBlur, frames only while something moves. Reduced motion: no chips, sparkles, flash
// or split; the egg fades and the card fades in. Reads no game state, writes none: the result is already saved.
// ============================================================================

import { CONFIG, ELEMENTS } from './config.js';
import { effectDpr, dense, wake } from './etsao.js';
import { rarityColor, displayName } from './creature.js';
import { artImage } from './art.js';
import { clearLowToasts, esc, mountShowcase, warmSoon, levelText } from './ui.js';
import { gameAudio, gameOut, reducedMotion, glowSpriteFor, playRevealDing } from './ui_fusion_reveal.js';

const J = () => CONFIG.ui.hatchJuice;
let open = false;
let resolveDone = null;
let run = null; // the hatch on screen: { phase, raf, parts, ... }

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

/** Cracks drawn over the egg (viewBox 100x100 over the egg's middle), one stage a tap; each stage grows from where
 *  the last one ended. The last stage runs right round the egg: the shell splits along its first path. */
const CRACK_STAGES = [
  ['M47 1 L43 12 L46 16 L39 23 L42 26 L33 36 L34 41 L29 47', 'M39 23 L31 24 L25 30', 'M43 12 L51 14 L56 21'],
  ['M33 36 L45 34 L51 41 L58 39 L62 44 L71 45 L80 54', 'M51 41 L49 50 L53 54 L48 62', 'M71 45 L76 37 L84 34', 'M29 47 L19 50 L15 57'],
  ['M0 59 L15 57 L23 61 L32 53 L38 59 L42 58 L48 62 L59 53 L68 58 L73 56 L77 60 L80 54 L90 59 L100 56', 'M23 61 L25 68 L21 74', 'M68 58 L64 67 L69 74', 'M38 59 L35 66'],
];
const stageOf = i => CRACK_STAGES[Math.min(i, CRACK_STAGES.length - 1)];
/** Map a point of the crack box (viewBox units) to percent of the egg button (the box is inset 9% 18%). */
const toEgg = (x, y) => [18 + 0.64 * x, 9 + 0.64 * y];
/** The split line in egg-button percent, left to right. */
function splitLine() {
  return [...CRACK_STAGES[CRACK_STAGES.length - 1][0].matchAll(/(-?[\d.]+) (-?[\d.]+)/g)].map(m => toEgg(+m[1], +m[2]));
}

/** Small seeded generator (the source scan allows no unseeded random); seeded per hatch from the creature. */
function rng(seed) {
  let s = (seed >>> 0) || 0x9e3779b9;
  return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return ((s >>> 0) % 10000) / 10000; };
}

// --- sound: a soft eggshell crack, higher each tap (WebAudio, synthesised; follows the game's one sound switch) ---
function playCrack(step) {
  const ctx = gameAudio();
  if (!ctx) return;
  const j = J(), hz = j.crackHz[Math.min(step, j.crackHz.length - 1)], v = j.volume;
  try {
    const t = ctx.currentTime + 0.01;
    // The snap: a very short burst of fixed noise through a band-pass tuned to the step.
    const len = Math.floor(ctx.sampleRate * 0.045), buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (((i * 7919 + step * 131) % 2003) / 1001.5 - 1) * Math.pow(1 - i / len, 2);
    const ns = ctx.createBufferSource(), nf = ctx.createBiquadFilter(), ng = ctx.createGain();
    ns.buffer = buf; nf.type = 'bandpass'; nf.frequency.value = hz * 4; nf.Q.value = 1.4; ng.gain.value = v * 2.2;
    ns.connect(nf).connect(ng).connect(gameOut(ctx)); ns.start(t);
    // The tock: a quick shell-like knock that drops a little.
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'triangle'; o.frequency.setValueAtTime(hz, t); o.frequency.exponentialRampToValueAtTime(hz * 0.7, t + 0.08);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.1);
    o.connect(g).connect(gameOut(ctx)); o.start(t); o.stop(t + 0.12);
  } catch { /* sound is a nicety */ }
}

// --- particles: one canvas over the whole overlay ---------------------------------------------------------------
function sizeFx(cv) {
  const dpr = effectDpr(); // ETSAO render scale: drawn smaller, upscaled to full size
  const w = cv.clientWidth, h = cv.clientHeight;
  if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
  const g = cv.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { g, w, h };
}

function frame(now) {
  const r = run;
  if (!r || r.phase === 'closed') return;
  const dt = Math.min(50, now - (r.last || now)); r.last = now;
  const { g, w, h } = sizeFx(r.fx);
  g.clearRect(0, 0, w, h);
  for (const q of r.parts) {
    q.age += dt; if (q.age > q.life) continue;
    q.vy += q.grav * dt / 1000; q.vx *= 0.985; q.x += q.vx * dt / 1000; q.y += q.vy * dt / 1000; q.rot += q.spin * dt / 1000;
    const a = 1 - q.age / q.life;
    if (q.kind === 'chip') {
      g.globalAlpha = Math.min(1, a * 1.6);
      g.save(); g.translate(q.x, q.y); g.rotate(q.rot);
      g.beginPath(); g.moveTo(-q.size, -q.size * 0.6); g.lineTo(q.size, -q.size * 0.3); g.lineTo(q.size * 0.1, q.size * 0.8); g.closePath();
      const face = g.createLinearGradient(-q.size, -q.size, q.size, q.size);
      face.addColorStop(0, '#fffdf1'); face.addColorStop(.4, q.col);
      face.addColorStop(.48, '#ffe9a0'); face.addColorStop(1, '#96521a');
      g.fillStyle = face; g.fill(); g.lineWidth = .7; g.strokeStyle = '#fff4c6'; g.stroke();
      g.restore();
    } else if (q.glitter) {
      g.globalAlpha = a * (0.5 + 0.5 * Math.sin(q.age / 40 + q.spin));
      g.fillStyle = q.col; g.save(); g.translate(q.x, q.y); g.rotate(q.rot); g.fillRect(-q.size / 2, -q.size / 2, q.size, q.size); g.restore();
    } else {
      g.globalAlpha = a; const s = q.size * 2.2;
      g.drawImage(glowSpriteFor(q.col), q.x - s, q.y - s, s * 2, s * 2);
    }
  }
  g.globalAlpha = 1;
  r.parts = r.parts.filter(q => q.age <= q.life);
  r.raf = r.parts.length ? requestAnimationFrame(frame) : 0;
}
function kick() { if (run && !run.raf && run.parts.length) { run.last = performance.now(); run.raf = requestAnimationFrame(frame); } }

/** Shell chips flung from the newest crack. */
function throwChips(r, step) {
  const j = J(), n = dense(j.chipsPerTap[Math.min(step, j.chipsPerTap.length - 1)]);
  wake();
  const b = r.egg.getBoundingClientRect(), paths = stageOf(step);
  for (let i = 0; i < n; i++) {
    const pts = [...paths[i % paths.length].matchAll(/(-?[\d.]+) (-?[\d.]+)/g)];
    const m = pts[Math.floor(r.rnd() * pts.length)];
    const [px, py] = toEgg(+m[1], +m[2]);
    const x = b.left + b.width * px / 100, y = b.top + b.height * py / 100;
    const out = x < b.left + b.width / 2 ? -1 : 1;
    r.parts.push({ kind: 'chip', x, y, vx: out * (60 + r.rnd() * 160), vy: -120 - r.rnd() * 200, grav: 900, life: 500 + r.rnd() * 350,
      age: 0, size: 3 + r.rnd() * 3 + step, rot: r.rnd() * 6, spin: (r.rnd() - 0.5) * 18, col: r.shell[i % 3] });
  }
  r.spawned += n;
}

/** The burst: element sparkles out of the egg's middle, plus bigger shell chips; more for a rarer creature. */
function throwSparkles(r) {
  const j = J(), tier = Math.max(0, CONFIG.rarity.order.indexOf(r.creature.rarity));
  const n = dense(j.sparkles[Math.min(tier, j.sparkles.length - 1)]);
  const b = r.egg.getBoundingClientRect(), cx = b.left + b.width / 2, cy = b.top + b.height * 0.52;
  const cols = ['#ffd36b', '#ffffff', r.col, r.col2, rarityColor(r.creature)];
  for (let i = 0; i < n; i++) {
    const a = r.rnd() * Math.PI * 2, sp = 90 + r.rnd() * 260;
    r.parts.push({ kind: 'spark', x: cx + Math.cos(a) * 18, y: cy + Math.sin(a) * 18, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 90,
      grav: 260, life: 800 + r.rnd() * 700, age: 0, size: 2.6 + r.rnd() * 3.6, rot: 0, spin: r.rnd() * 6, glitter: i % 3 === 0, col: cols[i % cols.length] });
  }
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (r.rnd() - 0.5) * Math.PI * 1.6, sp = 160 + r.rnd() * 200;
    r.parts.push({ kind: 'chip', x: cx, y: cy, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, grav: 900, life: 600 + r.rnd() * 300,
      age: 0, size: 5 + r.rnd() * 4, rot: r.rnd() * 6, spin: (r.rnd() - 0.5) * 20, col: r.shell[i % 3] });
  }
  r.spawned += n + 10;
}

/** Split the shell along the crack: a top half flies up and tips, the bottom half drops; both fade. */
function splitShell(r, src) {
  const line = splitLine();
  const poly = pts => `polygon(${pts.map(([x, y]) => `${x.toFixed(1)}% ${y.toFixed(1)}%`).join(', ')})`;
  const top = poly([[0, 0], [100, 0], [100, line[line.length - 1][1]], ...[...line].reverse(), [0, line[0][1]]]);
  const bot = poly([[0, line[0][1]], ...line, [100, line[line.length - 1][1]], [100, 100], [0, 100]]);
  for (const [clip, kf] of [
    [top, [{ transform: 'translate(0,0) rotate(0)', opacity: 1 }, { transform: 'translate(-14px,-70px) rotate(-28deg)', opacity: 0 }]],
    [bot, [{ transform: 'translate(0,0) rotate(0)', opacity: 1 }, { transform: 'translate(8px,40px) rotate(10deg) scale(.92)', opacity: 0 }]],
  ]) {
    const half = document.createElement('img');
    half.className = 'hatch-half'; half.src = src; half.alt = ''; half.style.clipPath = clip;
    r.egg.appendChild(half);
    half.animate(kf, { duration: J().burstMs + 120, easing: 'cubic-bezier(.2,.7,.4,1)', fill: 'forwards' });
  }
}

/**
 * Show the hatch overlay for a creature that just came out of an egg.
 * eggKey: 'mystery' | element key | 'radiant'. Resolves when the player closes it.
 */
export function showHatch(creature, { eggKey = 'mystery', isNew = false } = {}) {
  if (run) teardownRun();
  const taps = CONFIG.tutorial.hatchTaps;
  const juice = !!J()?.enabled;
  const reduced = reducedMotion();
  const fancy = juice && !reduced;
  const el = layer();
  const egg = artImage('egg', eggKey) || artImage('egg', 'mystery'); // the art lookup: new egg art swaps in here
  const color = rarityColor(creature);
  let count = 0;
  open = true;
  clearLowToasts({ hints: true });
  warmSoon(); // brief 041: its card in the Reserve pen is ready by the time the egg is tapped open
  // Use the same vertices as the final split. The small wedge where a
  // branch breaks away exposes a bright inner face beneath the amber lip.
  const facets = [
    'M39 23 L46 16 L42 24 L33 36 L39 25 L31 24 Z',
    'M45 34 L51 41 L58 39 L52 43 L49 50 L49 42 Z M71 45 L76 37 L74 44 L80 54 Z',
    'M32 53 L38 59 L35 66 L36 59 Z M59 53 L68 58 L64 67 L65 58 Z',
  ];
  const crackSvg = juice
    ? CRACK_STAGES.slice(0, Math.max(1, taps)).map((ps, i) => `<path class="facet" data-crack="${i}" d="${facets[i]}"/>` + ps.map((d, j) =>
      ['lip', 'gold', 'light'].map(layer => `<path class="${layer}${j ? ' fork' : ''}" data-crack="${i}" pathLength="1" d="${d}"/>`).join('')).join('')).join('')
    : CRACK_STAGES.map(s => s[0]).slice(0, taps).map((d, i) => `<path data-crack="${i}" d="${d}"/>`).join('');
  el.innerHTML = `
    <div class="hatch-card">
      <div class="hatch-title" id="hatch-title">${esc(ELEMENTS[eggKey]?.label || (eggKey === 'radiant' ? 'Radiant' : 'Mystery'))} egg</div>
      <button class="hatch-egg${juice ? ' juice' : ''}" id="hatch-egg" aria-label="Tap the egg">
        ${egg ? `<img class="hatch-whole" src="${egg}" alt="">` : '<span class="hatch-whole" style="font-size:96px">🥚</span>'}
        <svg class="hatch-cracks" viewBox="0 0 100 100" aria-hidden="true">${crackSvg}</svg>
      </button>
      <div class="hatch-dots" id="hatch-dots">${Array.from({ length: taps }, () => '<span></span>').join('')}</div>
      <div class="hatch-prompt">Tap the egg to hatch it!</div>
      <div class="hatch-skip dim hidden" id="hatch-skip">Tap outside the egg to skip</div>
      <div class="hatch-result hidden" id="hatch-result">
        ${isNew && juice ? '<div class="hatch-new">NEW!</div>' : ''}
        <div class="hatch-art" id="hatch-art"></div>
        <h2 style="margin:4px 0">${esc(displayName(creature))}</h2>
        <div class="dim">${levelText(creature)} · <span class="rarity-tag" style="--rarity:${color}">${esc(creature.rarity)}</span>${isNew ? ' · <span class="gold">✦ New species!</span>' : ''}</div>
        <div class="dim" style="font-size:.82rem;margin-top:4px">It's waiting in your Reserve pen.</div>
        <button id="hatch-done" class="primary" style="margin-top:12px;padding:10px 34px">Yay!</button>
      </div>
    </div>
    ${fancy ? '<canvas class="hatch-fx" aria-hidden="true"></canvas>' : ''}`;
  el.classList.remove('hidden');
  el.classList.toggle('reduced', juice && reduced);
  el.dataset.stage = '0'; el.dataset.phase = 'crack'; el.dataset.fx = '0';

  const eggBtn = el.querySelector('#hatch-egg');
  const elem = ELEMENTS[creature.element];
  const r = run = { phase: 'crack', raf: 0, last: 0, parts: [], spawned: 0, creature, egg: eggBtn, fx: el.querySelector('.hatch-fx'),
    rnd: rng((creature.seed ?? 0) ^ 0x5bd1e995), col: elem?.color || '#ffd36b', col2: elem?.palette?.[2] || '#ffffff',
    shell: [ELEMENTS[eggKey]?.color || elem?.color || '#e9dcc0', ELEMENTS[eggKey]?.palette?.[3] || '#f6eedc', '#ffffff'], timers: [] };
  const later = (fn, ms) => r.timers.push(setTimeout(fn, ms));

  const showResult = () => {
    if (r.phase === 'result' || r.phase === 'closed') return; // the card shows exactly once
    r.phase = 'result'; el.dataset.phase = 'result';
    eggBtn.classList.add('hidden');
    el.querySelector('#hatch-dots').classList.add('hidden');
    el.querySelector('#hatch-skip').classList.add('hidden');
    const res = el.querySelector('#hatch-result');
    res.classList.remove('hidden');
    if (juice) res.classList.add(reduced ? 'fade' : 'pop');
    mountShowcase(el.querySelector('#hatch-art'), creature);
    // The sticker sits on the picture's corner, under the header however tall it is, so it never covers the name (27 Dec 2026).
    const badge = res.querySelector('.hatch-new'), pic = res.querySelector('.sc-window');
    if (badge && pic) { let y = 0; for (let n = pic; n && n !== res; n = n.offsetParent) y += n.offsetTop; badge.style.setProperty('--at', `${y + 4}px`); }
    if (juice) {
      playRevealDing(Math.max(0, CONFIG.rarity.order.indexOf(creature.rarity)));
      const done = el.querySelector('#hatch-done');
      done.disabled = true; // a rapid tap on the egg can't close the card before it is seen
      later(() => { done.disabled = false; }, J().doneLockMs);
    }
  };

  const crack = () => {
    if (r.phase !== 'crack' || count >= taps) return;
    count++;
    el.dataset.stage = String(count);
    el.querySelectorAll('#hatch-dots span')[count - 1]?.classList.add('on');
    el.querySelectorAll(`[data-crack="${count - 1}"]`).forEach(p => p.classList.add('on'));
    if (juice) {
      playCrack(count - 1);
      if (!reduced) {
        const k = count / taps, deg = 6 + 12 * k;
        eggBtn.animate([{ transform: 'rotate(0) scale(1)' }, { transform: `rotate(${-deg}deg) scale(${1 + 0.05 * k}, ${1 - 0.04 * k})` },
          { transform: `rotate(${deg * 0.8}deg)` }, { transform: `rotate(${-deg * 0.35}deg)` }, { transform: 'rotate(0) scale(1)' }],
          { duration: 360, easing: 'ease-out' });
        throwChips(r, count - 1); el.dataset.fx = String(r.spawned); kick();
      }
      if (count === 1) el.querySelector('#hatch-skip').classList.remove('hidden');
    } else { eggBtn.classList.remove('wobble'); void eggBtn.offsetWidth; eggBtn.classList.add('wobble'); }
    if (count < taps) {
      el.querySelector('#hatch-title').textContent = count === taps - 1 ? 'One more tap!' : 'Keep tapping!';
      return;
    }
    el.querySelector('#hatch-title').textContent = 'It hatched!';
    r.phase = 'burst'; el.dataset.phase = 'burst';
    if (!juice) { eggBtn.classList.add('burst'); later(showResult, 280); return; }
    if (reduced) { eggBtn.classList.add('fadeout'); later(showResult, 250); return; }
    eggBtn.classList.add('split');
    if (egg) splitShell(r, egg);
    throwSparkles(r); el.dataset.fx = String(r.spawned); kick();
    const b = eggBtn.getBoundingClientRect();
    const flash = document.createElement('div');
    flash.className = 'hatch-flash'; flash.setAttribute('aria-hidden', 'true');
    flash.style.left = `${b.left + b.width / 2}px`; flash.style.top = `${b.top + b.height / 2}px`;
    flash.style.setProperty('--hc', r.col);
    el.appendChild(flash);
    flash.animate([{ opacity: 0, transform: 'translate(-50%,-50%) scale(.4)' }, { opacity: 0.75, transform: 'translate(-50%,-50%) scale(1)', offset: 0.3 },
      { opacity: 0, transform: 'translate(-50%,-50%) scale(1.5)' }], { duration: J().flashMs, easing: 'ease-out', fill: 'forwards' })
      .onfinish = () => flash.remove();
    later(showResult, J().burstMs);
  };

  el.onclick = e => {
    if (e.target.closest('#hatch-done')) { if (r.phase === 'result') closeHatch(); return; }
    if (r.phase === 'crack' && e.target.closest('#hatch-egg')) return crack();
    // Tap-to-skip: after the first crack, a tap anywhere else (or any tap during the burst) goes straight to the card.
    if (juice && ((r.phase === 'crack' && count >= 1) || r.phase === 'burst')) showResult();
  };

  return new Promise(resolve => { resolveDone = resolve; });
}

function teardownRun() {
  const r = run; run = null;
  if (!r) return;
  r.phase = 'closed';
  if (r.raf) cancelAnimationFrame(r.raf);
  r.timers.forEach(clearTimeout);
}

export function closeHatch() {
  teardownRun();
  const el = layer();
  el.classList.add('hidden');
  el.innerHTML = '';
  el.onclick = null;
  open = false;
  const r = resolveDone; resolveDone = null;
  r?.();
}
