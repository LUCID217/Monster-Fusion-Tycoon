// ============================================================================
// tools/clips/music.mjs: the licensed music bed (brief 098).
//
// Eugene puts the tracks in tools/clips/music/ with a LICENCE.md; this only reads what is
// there (never downloads). The tracks are not committed (.gitignore): the repo is public.
// A clip takes one track, rotated in clip order. The music is mixed into the language files
// only (burn.mjs), never into the master, so it can change without cutting again.
// ============================================================================

import { existsSync, readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { CLIP, HERE, run } from './lib.mjs';

const LETTERS = 'abcdefghijklmnopqrstuvwxyz';

/**
 * Letter the tracks (pure): from an "a-<name>.mp3" name when every file has its own, else in
 * file-name order (named: false, so the hand-off can say so).
 */
export function letterTracks(names) {
  const mp3 = names.filter(n => /\.mp3$/i.test(n)).sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase(), 'en'));
  const own = mp3.map(n => /^([a-z])-/i.exec(n)?.[1].toLowerCase());
  const named = own.every(Boolean) && new Set(own).size === own.length;
  return { named, tracks: mp3.map((name, i) => ({ letter: named ? own[i] : LETTERS[i], name })) };
}

/** The tracks in tools/clips/music/: { tracks: [{ letter, name, file }], named, licence }. */
export function listMusic() {
  // (found whatever the folder's case: Windows doesn't mind, Linux does)
  // (CLIP_MUSIC_DIR: the tracks of another checkout of this repo, for a worktree, which has none of its own)
  const sub = readdirSync(HERE).find(n => n.toLowerCase() === 'music');
  const dir = process.env.CLIP_MUSIC_DIR || join(HERE, sub ?? 'music');
  if (!existsSync(dir)) return { tracks: [], named: true, licence: false };
  const names = readdirSync(dir);
  const { named, tracks } = letterTracks(names);
  return { named, licence: names.some(n => /^licen[cs]e\.md$/i.test(n)), tracks: tracks.map(t => ({ ...t, file: join(dir, t.name) })) };
}

/** ebur128 over a file (or part of it): { integrated, momentary: [{ t, m }] }. */
function ebur(file, pre = []) {
  const r = run('ffmpeg', ['-hide_banner', '-nostats', ...pre, '-i', file, '-map', '0:a:0', '-af', 'ebur128', '-f', 'null', '-']);
  const i = /I:\s*(-?[\d.]+)\s*LUFS/.exec(r.stderr.slice(r.stderr.lastIndexOf('Summary:')));
  if (!r.ok || !i) throw new Error(`loudness measure failed on ${file}`);
  return { integrated: Number(i[1]), momentary: [...r.stderr.matchAll(/ t:\s*([\d.]+)\s.*?M:\s*(-?[\d.]+)/g)].map(m => ({ t: Number(m[1]), m: Number(m[2]) })) };
}

/** Where a track's sound starts (its silent head is skipped, so the clip has music from frame 0). */
function headOf(file) {
  const r = run('ffmpeg', ['-hide_banner', '-nostats', '-t', '5', '-i', file, '-af', 'silencedetect=n=-45dB:d=0.02', '-f', 'null', '-']);
  const s = /silence_start:\s*(-?[\d.]+)/.exec(r.stderr), e = /silence_end:\s*([\d.]+)/.exec(r.stderr);
  return s && e && Number(s[1]) < 0.01 ? Number(e[1]) : 0;
}

/**
 * How to lay a track under one clip: the track plus { start, gainDb, stingLufs, makeupDb }. The gain puts the
 * music's loudness music.belowStingDb under the master's average reveal sting (its loudest 0.4 s).
 * makeupDb lifts sounds and music together back to audio.lufs: steady quiet music lowers a clip's measured loudness.
 */
export function planMusic(track, master, duration, reveals) {
  const start = headOf(track.file);
  const bed = ebur(track.file, ['-ss', start.toFixed(3), '-t', duration.toFixed(3)]);
  const last = bed.momentary[bed.momentary.length - 1]?.t ?? 0;
  if (last < duration - 0.3) throw new Error(`music "${track.name}" is too short: ${last.toFixed(1)} s for a ${duration.toFixed(1)} s clip`);
  const m = ebur(master).momentary;
  const peaks = reveals.map(r => Math.max(...m.filter(x => x.t >= r.t + 0.1 && x.t <= r.t + 0.8).map(x => x.m)));
  const sting = peaks.reduce((a, b) => a + b, 0) / peaks.length;
  const plan = { ...track, start: +start.toFixed(3), gainDb: +(sting - CLIP.music.belowStingDb - bed.integrated).toFixed(2), stingLufs: +sting.toFixed(1), makeupDb: 0 };
  const mix = run('ffmpeg', ['-hide_banner', '-nostats', '-i', master, '-i', track.file, '-filter_complex', `${musicFilter(plan, 1, duration, duration - CLIP.endCardSec)};[a]ebur128[m]`, '-map', '[m]', '-f', 'null', '-']);
  const loud = /I:\s*(-?[\d.]+)\s*LUFS/.exec(mix.stderr.slice(mix.stderr.lastIndexOf('Summary:')));
  if (!mix.ok || !loud) throw new Error(`loudness measure failed on ${master} with ${track.name}`);
  plan.makeupDb = +Math.min(CLIP.music.maxMakeupDb, Math.max(0, CLIP.audio.lufs - Number(loud[1]))).toFixed(2);
  return plan;
}

/** The ffmpeg filter that mixes the bed (input number `bed`) under the master's sound (input 0) into [a] (pure). */
export function musicFilter(plan, bed, duration, endFrom) {
  const M = CLIP.music, f = v => Number(v).toFixed(3);
  return `[${bed}:a]atrim=start=${f(plan.start)}:duration=${f(duration)},asetpts=PTS-STARTPTS,aresample=${CLIP.audio.sampleRate},aformat=channel_layouts=stereo,`
    + `volume=${plan.gainDb}dB,afade=t=in:st=0:d=${f(M.fadeInSec)},afade=t=out:st=${f(endFrom)}:d=${f(duration - endFrom)}[bed];`
    + `[0:a][bed]amix=inputs=2:normalize=0:duration=first,volume=${plan.makeupDb || 0}dB,alimiter=limit=${M.peakLimit}:level=0:latency=1[a]`;
}

const SR = 8000;
/** Mono samples of a file at 8 kHz (what is below 4 kHz survives the AAC encodes best). */
function pcm(file, { start = 0, duration }) {
  const r = spawnSync('ffmpeg', ['-loglevel', 'error', '-ss', start.toFixed(3), '-i', file, '-t', duration.toFixed(3), '-map', '0:a:0', '-ac', '1', '-ar', String(SR), '-f', 'f32le', '-'], { maxBuffer: 1 << 26, windowsHide: true });
  if (r.status !== 0) throw new Error(`could not read the sound of ${file}`);
  return new Float32Array(r.stdout.buffer.slice(r.stdout.byteOffset, r.stdout.byteOffset + (r.stdout.length & ~3)));
}

/** How well x contains y: the best correlation over a small shift, and y's gain in x in dB (pure). */
export function match(x, y, maxShift = 400) {
  let best = { r: -1, gainDb: -Infinity };
  const end = Math.min(x.length, y.length) - maxShift;
  for (let s = -maxShift; s <= maxShift; s++) {
    let xy = 0, xx = 0, yy = 0;
    for (let i = maxShift; i < end; i += 3) { const a = x[i + s], b = y[i]; xy += a * b; xx += a * a; yy += b * b; }
    const r = xx && yy ? xy / Math.sqrt(xx * yy) : 0;
    if (r > best.r) best = { r, gainDb: 20 * Math.log10(Math.max(1e-9, xy / yy)) };
  }
  return best;
}

/**
 * Which track is under a language file: what is left of its sound once the master's is taken away,
 * matched against every track. Returns [{ letter, r, gainDb }], best first.
 */
export function identifyMusic(file, master, tracks, duration, makeupDb = 0) {
  const d = duration - CLIP.endCardSec - 0.2;                    // before the fade-out
  const a = pcm(file, { duration: d }), b = pcm(master, { duration: d });
  const k = 10 ** (-makeupDb / 20); // (the mix was lifted as a whole)
  const left = Float32Array.from({ length: Math.min(a.length, b.length) }, (_, i) => a[i] * k - b[i]);
  return tracks.map(t => ({ letter: t.letter, ...match(left, pcm(t.file, { start: headOf(t.file), duration: d })) })).sort((x, y) => y.r - x.r);
}
