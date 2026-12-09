// ============================================================================
// tools/clips/lib.mjs: small shared helpers for the marketing clip pipeline
// (brief 060). No game code is imported: the tool only reads the live game.
// ============================================================================

import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';

export const HERE = dirname(fileURLToPath(import.meta.url));
export const ROOT = join(HERE, '..', '..');

/** Playwright, found the same way tests/run.mjs finds it (NODE_PATH works for require, not for import). */
export function playwright() {
  const require = createRequire(import.meta.url);
  return require('playwright');
}

/** Clip shape and sound settings (brief 063): lengths and timings live in config.json, not in code. */
export const CONFIG = JSON.parse(readFileSync(join(HERE, 'config.json'), 'utf8'));

/** The pipeline's settings, in one place. */
export const CLIP = {
  fps: 30,
  width: 1080,
  height: 1920,
  minSec: CONFIG.length.minSec,
  maxSec: CONFIG.length.maxSec,
  logo: CONFIG.logo,                 // brief 066: the 2C logo 0 to ~2.2 s over gameplay already moving
  watermark: CONFIG.watermark,       // brief 066: the studio watermark from the logo's fade-out to the end card
  endCardSec: CONFIG.endCardSec,     // the last ~2 s: end card over the frozen last frame
  pillFromSec: CONFIG.pillFromSec,   // the CTA pill from ~2.3 s (after the logo) until the end card
  hatchPicture: CONFIG.hatchPicture, // brief 066: where the hatch card's creature picture is, to start the payoff hold on it
  masterName: '_master-no-text.mp4', // brief 066: renamed from master.mp4 so nobody watches it as the finished clip
  idle: CONFIG.idle,
  audio: CONFIG.audio,
  // ffmpeg encode for the master and every language file (brief 060 step 4).
  encodeVideo: ['-c:v', 'libx264', '-profile:v', 'high', '-pix_fmt', 'yuv420p', '-color_range', 'tv', '-r', '30',
    '-preset', 'veryfast', '-crf', '20', '-movflags', '+faststart'],
  encodeAudio: ['-c:a', 'aac', '-b:a', '160k', '-ac', '2', '-ar', String(CONFIG.audio.sampleRate)],
  langs: ['EN', 'ES', 'PT-BR', 'ID', 'FIL'],
};
CLIP.encode = [...CLIP.encodeVideo, ...CLIP.encodeAudio];

/** Seeded PRNG (mulberry32), so a run with the same seed picks the same eggs, pairs and pages. */
export function rngFrom(seed) {
  let a = hashSeed(String(seed)) >>> 0;
  const next = () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    int: (lo, hi) => lo + Math.floor(next() * (hi - lo + 1)), // inclusive
    pick: arr => arr[Math.floor(next() * arr.length)],
    shuffle: arr => { const a2 = [...arr]; for (let i = a2.length - 1; i > 0; i--) { const j = Math.floor(next() * (i + 1)); [a2[i], a2[j]] = [a2[j], a2[i]]; } return a2; },
  };
}

export function hashSeed(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

/** Simple --key value / --flag argument reader. */
export function args(argv = process.argv.slice(2)) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) continue;
    const k = a.slice(2);
    const v = argv[i + 1];
    if (v === undefined || v.startsWith('--')) out[k] = true; else { out[k] = v; i++; }
  }
  return out;
}

/** Run a command; returns { ok, code, stdout, stderr }. Never goes through a shell (paths have spaces). */
export function run(cmd, argv, { quiet = true } = {}) {
  const r = spawnSync(cmd, argv, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, windowsHide: true });
  if (r.error) return { ok: false, code: -1, stdout: '', stderr: String(r.error.message) };
  if (!quiet) process.stdout.write(r.stdout || '');
  return { ok: r.status === 0, code: r.status, stdout: r.stdout || '', stderr: r.stderr || '' };
}

export function hasTool(name) {
  return run(name, ['-version']).ok;
}

/** ffprobe a file into { width, height, fps, codec, pixFmt, duration, hasAudio }. */
export function probe(file) {
  const r = run('ffprobe', ['-v', 'error', '-print_format', 'json', '-show_streams', '-show_format', file]);
  if (!r.ok) throw new Error(`ffprobe failed on ${file}: ${r.stderr.trim()}`);
  const j = JSON.parse(r.stdout);
  const v = j.streams.find(s => s.codec_type === 'video') || {};
  const [n, d] = String(v.r_frame_rate || v.avg_frame_rate || '0/1').split('/').map(Number);
  return {
    width: v.width, height: v.height, codec: v.codec_name, pixFmt: v.pix_fmt, profile: v.profile,
    fps: d ? n / d : 0,
    duration: Number(j.format?.duration ?? v.duration ?? 0),
    hasAudio: j.streams.some(s => s.codec_type === 'audio'),
  };
}

export const sleep = ms => new Promise(r => setTimeout(r, ms));

/** True when the module at `url` (pass import.meta.url) is the script node was started with. */
export function isMain(url) {
  return !!process.argv[1] && resolve(process.argv[1]).toLowerCase() === resolve(fileURLToPath(url)).toLowerCase();
}
