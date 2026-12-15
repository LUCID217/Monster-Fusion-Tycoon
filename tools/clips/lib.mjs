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
const BASE = JSON.parse(readFileSync(join(HERE, 'config.json'), 'utf8'));

/**
 * A profile's settings laid over the weekly ones (pure): objects merge key by key, anything else
 * (numbers, lists) replaces. The weekly settings are what config.json says outside "profiles".
 */
export function withProfile(base, name) {
  const { profiles = {}, ...weekly } = base;
  if (!name) return weekly;
  if (!profiles[name]) throw new Error(`no clip profile "${name}" in config.json (profiles: ${Object.keys(profiles).join(', ') || 'none'})`);
  const merge = (a, b) => {
    if (!b || typeof b !== 'object' || Array.isArray(b) || !a || typeof a !== 'object' || Array.isArray(a)) return b;
    const out = { ...a };
    for (const k of Object.keys(b)) out[k] = k in a ? merge(a[k], b[k]) : b[k];
    return out;
  };
  return merge(weekly, profiles[name]);
}

/** CLIP_PROFILE=calm-hd picks a profile from config.json "profiles"; unset: the weekly settings. */
export const PROFILE = process.env.CLIP_PROFILE || null;
export const CONFIG = withProfile(BASE, PROFILE);
// CLIP_LANGS=EN,ES,PT-BR: the languages of this run, whatever the profile says (they are also the upload set).
if (process.env.CLIP_LANGS) { CONFIG.langs = process.env.CLIP_LANGS.split(','); CONFIG.upload = { ...CONFIG.upload, langs: CONFIG.langs }; }

/** The pipeline's settings, in one place (brief 087: the shape, zoom, speed and beats are in config.json). */
export const CLIP = {
  profile: PROFILE,
  calm: !!CONFIG.calm,                // calm profile: no flash, no rotation kick, no whip (plain cuts)
  fps: CONFIG.fps,
  drawnFrames: CONFIG.drawnFrames,   // the drawn frames between the cut and ffmpeg: jpg (weekly) or png (lossless)
  width: 1080,
  height: 1920,
  minSec: CONFIG.length.minSec,
  maxSec: CONFIG.length.maxSec,
  targetSec: CONFIG.length.targetSec,
  endCardSec: CONFIG.endCardSec,     // the last ~1.5 s: the end card (2C logo, link in bio) over the frozen last frame
  pillFromSec: CONFIG.pillFromSec,   // the CTA pill from ~2 s until the end card
  hook: CONFIG.hook,                 // brief 087: the hook line from frame 0 (the logo is only on the end card)
  watermark: CONFIG.watermark,       // the small studio watermark, from frame 0 to the end card
  firstRevealBySec: CONFIG.firstRevealBySec,
  zoom: CONFIG.zoom,
  speed: CONFIG.speed,
  beats: CONFIG.beats,
  rarity: CONFIG.rarity,
  pop: CONFIG.pop,
  reveal: CONFIG.reveal,             // brief 098: reveal holds
  frame0: CONFIG.frame0,
  music: CONFIG.music,
  holdBeforeEndMaxSec: CONFIG.holdBeforeEndMaxSec,
  masterName: '_master-no-text.mp4', // brief 066: so nobody watches it as the finished clip
  idle: CONFIG.idle,
  audio: CONFIG.audio,
  // ffmpeg encode for the master and every language file (brief 060 step 4).
  encodeVideo: ['-c:v', 'libx264', '-profile:v', 'high', '-pix_fmt', 'yuv420p', '-color_range', 'tv', '-r', String(CONFIG.fps),
    '-preset', CONFIG.encode.preset, '-crf', String(CONFIG.encode.crf), '-movflags', '+faststart'],
  encodeAudio: ['-c:a', 'aac', '-b:a', '160k', '-ac', '2', '-ar', String(CONFIG.audio.sampleRate)],
  langs: CONFIG.langs,
};

/** Rank of a rarity in the game's order (unknown: -1). */
export const rarityRank = r => CONFIG.rarity.order.indexOf(String(r || '').toLowerCase());
CLIP.encode = [...CLIP.encodeVideo, ...CLIP.encodeAudio];

/**
 * The week's moments from the mix (brief 087: about 60% hatch, 30% fusion, 10% Dex): whole
 * clips by largest remainder (ties to the bigger share), spread out by smooth weighted turns
 * so the same moment doesn't run three in a row. Pure.
 */
export function weekMix(n, mix) {
  const keys = Object.keys(mix).filter(k => mix[k] > 0);
  const sum = keys.reduce((s, k) => s + mix[k], 0);
  const want = keys.map(k => ({ k, exact: n * mix[k] / sum }));
  want.forEach(w => { w.n = Math.floor(w.exact); });
  let left = n - want.reduce((s, w) => s + w.n, 0);
  [...want].sort((x, y) => (y.exact - y.n) - (x.exact - x.n) || mix[y.k] - mix[x.k]).forEach(w => { if (left > 0) { w.n++; left--; } });
  const cur = Object.fromEntries(keys.map(k => [k, 0])), out = [];
  const total = want.reduce((s, w) => s + w.n, 0);
  for (let i = 0; i < total; i++) {
    for (const w of want) cur[w.k] += w.n;
    const pick = want.filter(w => w.n > 0).sort((x, y) => cur[y.k] - cur[x.k])[0];
    cur[pick.k] -= total;
    out.push(pick.k);
  }
  return out;
}

/**
 * The hook line key for each clip (brief 098): the clip's moment's pool in turn, so the lines
 * spread evenly. A line that doesn't fit the hook box in every language is skipped for the next
 * in its pool; "3 EGGS" lines (needsEggs) only on 3-egg clips; never the line of the clip just
 * before. Pure. clips: [{ moment, eggs }]; fits(key) → bool. Returns [{ key, skipped: [keys] }].
 */
export function hookKeys(clips, pools, fits, needsEggs = { 'hatch.4': 3 }) {
  const at = {}, out = [];
  for (const { moment, eggs } of clips) {
    const pool = pools[moment], skipped = [];
    let pick = null;
    for (let tries = 0; tries < pool.length && !pick; tries++) {
      const key = `${moment}.${pool[(at[moment] = (at[moment] ?? -1) + 1) % pool.length]}`;
      if (!fits(key)) { skipped.push(key); continue; }
      if (needsEggs[key] && eggs !== needsEggs[key]) continue;
      if (pool.length > 1 && out.length && out[out.length - 1].key === key) continue;
      pick = key;
    }
    out.push({ key: pick ?? `${moment}.${pool[0]}`, skipped });
  }
  return out;
}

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
