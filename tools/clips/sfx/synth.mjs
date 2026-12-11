// ============================================================================
// tools/clips/sfx/synth.mjs: every clip sound, synthesised by our own code (brief 063).
// No samples, no downloads, no third-party or AI audio: sine waves, seeded noise and
// simple filters, written here. Same input, same bytes (the noise is seeded).
//
//   node tools/clips/sfx/synth.mjs [--out <dir>]   → one preview WAV per sound
//
// Sounds: whoosh (transitions), tap, crack, pop (hatch), sparkle (each reveal),
// rise (the fusion charging), flip (a Dex page), chime (the end card).
// Brief 087 (attention beats): riser (into each reveal, ends on it), thump (a low hit on
// the reveal), and a chime by rarity: chimeCommon < chimeUncommon < chimeRare (more notes,
// higher, longer).
// mixCues() lays them on a clip's timeline; cut.mjs then normalises the mix to
// about -14 LUFS with ffmpeg's loudnorm.
// ============================================================================

import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { rngFrom, args, isMain } from '../lib.mjs';

const TAU = Math.PI * 2;

/** Seeded white noise in [-1, 1]. */
function noise(n, seed) {
  const r = rngFrom(`sfx:${seed}`);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = r.next() * 2 - 1;
  return out;
}

/** State-variable band-pass with a centre frequency per sample (fc(i) in Hz). */
function bandpass(x, sr, fc, q = 1.2) {
  const out = new Float32Array(x.length);
  let low = 0, band = 0;
  for (let i = 0; i < x.length; i++) {
    const f = 2 * Math.sin(Math.PI * Math.min(fc(i), sr / 6) / sr);
    const high = x[i] - low - band / q;
    band += f * high;
    low += f * band;
    out[i] = band;
  }
  return out;
}

/** One-pole low-pass, to take the edge off. */
function lowpass(x, sr, hz) {
  const a = 1 - Math.exp(-TAU * hz / sr);
  let y = 0;
  const out = new Float32Array(x.length);
  for (let i = 0; i < x.length; i++) { y += a * (x[i] - y); out[i] = y; }
  return out;
}

/** Short fades at both ends so nothing clicks. */
function edges(x, sr = 48000, inMs = 2, outMs = 8) {
  const ni = Math.max(1, Math.round(sr * inMs / 1000)), no = Math.max(1, Math.round(sr * outMs / 1000));
  for (let i = 0; i < ni && i < x.length; i++) x[i] *= i / ni;
  for (let i = 0; i < no && i < x.length; i++) x[x.length - 1 - i] *= i / no;
  return x;
}

function peakTo(x, peak) {
  let m = 0;
  for (const v of x) m = Math.max(m, Math.abs(v));
  if (m > 0) for (let i = 0; i < x.length; i++) x[i] *= peak / m;
  return x;
}

/** A decaying sine ping with a gliding pitch. */
function ping(sr, sec, f0, f1, decaySec, partials = [[1, 1]]) {
  const n = Math.round(sr * sec);
  const out = new Float32Array(n);
  const ph = partials.map(() => 0);
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const f = f1 + (f0 - f1) * Math.exp(-t / (sec * 0.25));
    let v = 0;
    partials.forEach(([mult, amp], k) => { ph[k] += TAU * f * mult / sr; v += amp * Math.sin(ph[k]); });
    out[i] = v * Math.exp(-t / decaySec);
  }
  return out;
}

const mono = x => ({ L: x, R: x });

function normStereo(L, R, peak = 1) {
  let m = 0;
  for (let i = 0; i < L.length; i++) m = Math.max(m, Math.abs(L[i]), Math.abs(R[i]));
  if (m > 0) for (let i = 0; i < L.length; i++) { L[i] *= peak / m; R[i] *= peak / m; }
}

/** The sound bank. Each returns { L, R } Float32Arrays at sample rate sr, peak about 1. */
export const SOUNDS = {
  /** Air rushing past: noise through a band-pass sweeping up then settling, swelling in and out. */
  whoosh(sr) {
    const sec = 0.75, n = Math.round(sr * sec);
    const fc = i => { const t = i / n; return 350 + 2600 * Math.sin(Math.PI * Math.min(1, t * 1.15)) ** 1.5; };
    const env = i => { const t = i / n; return t < 0.35 ? (t / 0.35) ** 1.6 : Math.exp(-(t - 0.35) * 6); };
    const L = bandpass(noise(n, 'whoosh-l'), sr, fc, 1.4), R = bandpass(noise(n, 'whoosh-r'), sr, i => fc(i) * 1.06, 1.4);
    for (let i = 0; i < n; i++) { L[i] *= env(i); R[i] *= env(i); }
    return { L: edges(peakTo(lowpass(L, sr, 7000), 1), sr, 5, 30), R: edges(peakTo(lowpass(R, sr, 7000), 1), sr, 5, 30) };
  },
  /** A soft finger tap: a short wooden knock, low and rounded. */
  tap(sr) {
    const body = ping(sr, 0.09, 520, 300, 0.022, [[1, 1], [2.3, 0.25]]);
    const click = lowpass(noise(body.length, 'tap'), sr, 2500);
    for (let i = 0; i < body.length; i++) body[i] += 0.35 * click[i] * Math.exp(-i / (sr * 0.004));
    return mono(edges(peakTo(body, 1), sr, 0.5, 10));
  },
  /** Eggshell cracking: three tiny bright snaps close together. */
  crack(sr) {
    const sec = 0.16, n = Math.round(sr * sec);
    const nz = bandpass(noise(n, 'crack'), sr, () => 2600, 2.2);
    const out = new Float32Array(n);
    for (const [at, amp, d] of [[0, 1, 0.012], [0.028, 0.6, 0.009], [0.061, 0.4, 0.014]]) {
      const s0 = Math.round(at * sr);
      for (let i = s0; i < n; i++) out[i] += amp * nz[i] * Math.exp(-(i - s0) / (sr * d));
    }
    return mono(edges(peakTo(lowpass(out, sr, 6500), 1), sr, 0.3, 10));
  },
  /** The shell bursting: a round pop with a quick downward pitch. */
  pop(sr) {
    const p = ping(sr, 0.18, 820, 170, 0.05, [[1, 1], [1.5, 0.2]]);
    const air = lowpass(noise(p.length, 'pop'), sr, 3000);
    for (let i = 0; i < p.length; i++) p[i] += 0.25 * air[i] * Math.exp(-i / (sr * 0.012));
    return mono(edges(peakTo(p, 1), sr, 0.5, 20));
  },
  /** A reveal: a quick run of high bell pings, panned left and right, over a soft shimmer. */
  sparkle(sr) {
    const sec = 0.85, n = Math.round(sr * sec);
    const L = new Float32Array(n), R = new Float32Array(n);
    const notes = [1567.98, 2093.0, 2349.32, 2637.02, 3135.96, 3520.0, 4186.01];
    notes.forEach((f, k) => {
      const at = Math.round(sr * k * 0.045);
      const p = ping(sr, 0.5, f, f, 0.12 + 0.02 * (k % 3), [[1, 1], [2.01, 0.18]]);
      const pan = k % 2 ? 0.35 : -0.35;
      for (let i = 0; i < p.length && at + i < n; i++) { L[at + i] += p[i] * (1 - pan) * 0.5; R[at + i] += p[i] * (1 + pan) * 0.5; }
    });
    const sh = bandpass(noise(n, 'sparkle'), sr, () => 6000, 3);
    for (let i = 0; i < n; i++) { const e = 0.12 * Math.sin(Math.PI * Math.min(1, i / n * 1.2)) * Math.exp(-i / (sr * 0.3)); L[i] += sh[i] * e; R[i] -= sh[i] * e; }
    normStereo(L, R);
    return { L: edges(lowpass(L, sr, 9000), sr), R: edges(lowpass(R, sr, 9000), sr) };
  },
  /** Charging up: a gentle rising tone with a swish. */
  rise(sr) {
    const sec = 0.45, n = Math.round(sr * sec);
    const out = new Float32Array(n);
    let ph = 0;
    const sw = bandpass(noise(n, 'rise'), sr, i => 600 + 2400 * (i / n), 1.5);
    for (let i = 0; i < n; i++) {
      const t = i / n;
      ph += TAU * (330 * Math.pow(3.2, t)) / sr;
      const env = Math.sin(Math.PI * Math.min(1, t * 1.05)) ** 1.2;
      out[i] = env * (0.7 * Math.sin(ph) + 0.15 * Math.sin(2 * ph) + 0.5 * sw[i]);
    }
    return mono(edges(peakTo(lowpass(out, sr, 6000), 1), sr, 5, 30));
  },
  /** A page turning: a short papery swish. */
  flip(sr) {
    const sec = 0.32, n = Math.round(sr * sec);
    const x = bandpass(noise(n, 'flip'), sr, i => 900 + 2200 * (i / n), 0.9);
    for (let i = 0; i < n; i++) { const t = i / n; x[i] *= t < 0.3 ? t / 0.3 : Math.exp(-(t - 0.3) * 7); }
    return mono(edges(peakTo(lowpass(x, sr, 6000), 1), sr, 2, 20));
  },
  /** The end card: a short bright chime, a major arpeggio on soft bell partials. */
  chime(sr) {
    const sec = 1.3, n = Math.round(sr * sec);
    const L = new Float32Array(n), R = new Float32Array(n);
    [1046.5, 1318.51, 1567.98, 2093.0].forEach((f, k) => {
      const at = Math.round(sr * k * 0.07);
      const p = ping(sr, sec, f, f, 0.42, [[1, 1], [2.0, 0.22], [3.01, 0.08]]);
      const pan = [-0.25, 0.25, -0.1, 0.1][k];
      for (let i = 0; i < p.length && at + i < n; i++) { L[at + i] += p[i] * (1 - pan) * 0.5; R[at + i] += p[i] * (1 + pan) * 0.5; }
    });
    normStereo(L, R);
    return { L: edges(lowpass(L, sr, 9000), sr, 1, 60), R: edges(lowpass(R, sr, 9000), sr, 1, 60) };
  },
  /** Into a reveal: noise and a tone sweeping up for RISER_SEC, swelling, cut clean at the end (the reveal hits there). */
  riser(sr) {
    const n = Math.round(sr * RISER_SEC);
    const out = new Float32Array(n);
    const sw = bandpass(noise(n, 'riser'), sr, i => 500 + 5200 * (i / n) ** 1.6, 1.8);
    let ph = 0;
    for (let i = 0; i < n; i++) {
      const t = i / n;
      ph += TAU * (220 * Math.pow(4, t)) / sr;
      out[i] = (t ** 1.8) * (0.8 * sw[i] + 0.35 * Math.sin(ph) + 0.12 * Math.sin(2.01 * ph));
    }
    return mono(edges(peakTo(lowpass(out, sr, 9000), 1), sr, 20, 3));
  },
  /** A low hit on the reveal: a sine drop from 140 to 45 Hz with a soft click on top. */
  thump(sr) {
    const p = ping(sr, 0.32, 140, 45, 0.11, [[1, 1], [2, 0.12]]);
    const click = lowpass(noise(p.length, 'thump'), sr, 1800);
    for (let i = 0; i < p.length; i++) p[i] += 0.2 * click[i] * Math.exp(-i / (sr * 0.006));
    return mono(edges(peakTo(p, 1), sr, 0.5, 30));
  },
  /** Reveal chimes by rarity: common two notes, uncommon three and higher, rare five, higher and longer. */
  chimeCommon: sr => bell(sr, [783.99, 1046.5], 0.08, 0.6, 0.22),
  chimeUncommon: sr => bell(sr, [1046.5, 1318.51, 1567.98], 0.065, 0.8, 0.3),
  chimeRare: sr => bell(sr, [1046.5, 1318.51, 1567.98, 2093.0, 2637.02], 0.055, 1.1, 0.42),
};

/** How long the riser runs before the reveal it leads into (cut.mjs places it to end on the reveal). */
export const RISER_SEC = 0.5;

/** A bell arpeggio: notes `gap` s apart, `sec` long, each decaying over `decay` s, panned left and right. */
function bell(sr, notes, gap, sec, decay) {
  const n = Math.round(sr * sec);
  const L = new Float32Array(n), R = new Float32Array(n);
  notes.forEach((f, k) => {
    const at = Math.round(sr * k * gap);
    const p = ping(sr, sec, f, f, decay, [[1, 1], [2.0, 0.2], [3.01, 0.07]]);
    const pan = (k % 2 ? 0.3 : -0.3) * (k === notes.length - 1 ? 0.3 : 1);
    for (let i = 0; i < p.length && at + i < n; i++) { L[at + i] += p[i] * (1 - pan) * 0.5; R[at + i] += p[i] * (1 + pan) * 0.5; }
  });
  normStereo(L, R);
  return { L: edges(lowpass(L, sr, 9000), sr, 1, 40), R: edges(lowpass(R, sr, 9000), sr, 1, 40) };
}

/** Each sound's level in the mix before normalisation (they are all made at peak 1). */
export const LEVEL = { whoosh: 0.5, tap: 0.35, crack: 0.4, pop: 0.45, sparkle: 0.4, rise: 0.22, flip: 0.4, chime: 0.6,
  riser: 0.3, thump: 0.75, chimeCommon: 0.4, chimeUncommon: 0.5, chimeRare: 0.6 };

const cache = new Map();
export function sound(name, sr) {
  if (!SOUNDS[name]) throw new Error(`unknown sound "${name}"`);
  const k = `${name}@${sr}`;
  if (!cache.has(k)) cache.set(k, SOUNDS[name](sr));
  return cache.get(k);
}

/** Lay cues [{ t, sfx, gain }] on a stereo timeline of totalSec. Returns { L, R } with peak ≤ 0.9. */
export function mixCues(cues, totalSec, sr = 48000) {
  const n = Math.round(totalSec * sr);
  const L = new Float32Array(n), R = new Float32Array(n);
  for (const c of cues) {
    const s = sound(c.sfx, sr), g = (c.gain ?? 1) * LEVEL[c.sfx];
    const at = Math.round(c.t * sr);
    for (let i = 0; i < s.L.length && at + i < n; i++) { if (at + i < 0) continue; L[at + i] += g * s.L[i]; R[at + i] += g * s.R[i]; }
  }
  let m = 0;
  for (let i = 0; i < n; i++) m = Math.max(m, Math.abs(L[i]), Math.abs(R[i]));
  if (m > 0.9) for (let i = 0; i < n; i++) { L[i] *= 0.9 / m; R[i] *= 0.9 / m; }
  return { L, R };
}

/** 32-bit float stereo WAV. */
export function writeWav(file, { L, R }, sr = 48000) {
  const n = L.length, data = n * 2 * 4;
  const b = Buffer.alloc(44 + data);
  b.write('RIFF', 0); b.writeUInt32LE(36 + data, 4); b.write('WAVE', 8);
  b.write('fmt ', 12); b.writeUInt32LE(16, 16); b.writeUInt16LE(3, 20); b.writeUInt16LE(2, 22);
  b.writeUInt32LE(sr, 24); b.writeUInt32LE(sr * 8, 28); b.writeUInt16LE(8, 32); b.writeUInt16LE(32, 34);
  b.write('data', 36); b.writeUInt32LE(data, 40);
  for (let i = 0; i < n; i++) { b.writeFloatLE(L[i], 44 + i * 8); b.writeFloatLE(R[i], 48 + i * 8); }
  writeFileSync(file, b);
}

if (isMain(import.meta.url)) {
  const a = args();
  const dir = a.out || join('output', 'clips', '_sfx');
  mkdirSync(dir, { recursive: true });
  for (const name of Object.keys(SOUNDS)) {
    const s = sound(name, 48000);
    writeWav(join(dir, `${name}.wav`), { L: Float32Array.from(s.L, v => v * 0.8), R: Float32Array.from(s.R, v => v * 0.8) });
  }
  console.log(`${Object.keys(SOUNDS).length} sounds → ${dir}`);
}
