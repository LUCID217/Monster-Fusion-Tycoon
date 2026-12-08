// ============================================================================
// tools/clips/cut.mjs: one text-free master per capture (brief 060 step 4).
//
//   node tools/clips/cut.mjs --raw <id>/raw --out <id>/master.mp4
//
// The capture's segments (hook, build-up, payoff) are joined with hard cuts that
// only drop waiting (loading, the fusion timer); nothing is sped up or slowed down.
// The last frame is held for the end card (~2 s). Length is kept to 15-30 s: a
// short clip holds its payoff longer, a long one drops middle segments.
// H.264 High, yuv420p (limited range: the screencast JPEGs are full range and are converted, or ffprobe reports yuvj420p), 30 fps, 1080×1920, -preset veryfast -crf 20, +faststart,
// with a silent AAC stereo track (some platforms refuse video with no audio).
// ============================================================================

import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { CLIP, args, run, isMain } from './lib.mjs';

/** Index of the frame on screen at time t (the last frame that arrived at or before t). */
export function frameAt(frames, t) {
  let lo = 0, hi = frames.length - 1;
  if (t <= frames[0].t) return 0;
  while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (frames[mid].t <= t) lo = mid; else hi = mid - 1; }
  return lo;
}

/**
 * Plan the cut: which frames, for how long. Pure (no ffmpeg), so it can be tested.
 * Returns { entries: [{ f, dur }], segments, body, tail, total }.
 */
export function planCut(cap, { minSec = CLIP.minSec, maxSec = CLIP.maxSec, endCardSec = CLIP.endCardSec, fps = CLIP.fps } = {}) {
  const frames = cap.frames;
  if (!frames?.length) throw new Error('capture has no frames');
  const first = frames[0].t;
  const last = cap.endT ?? frames[frames.length - 1].t;
  let segs = cap.segments
    .map(s => ({ ...s, a: Math.max(first, s.a), b: Math.min(last, s.b) }))
    .filter(s => s.b - s.a > 0.05)
    .sort((x, y) => x.a - y.a);
  if (!segs.length) throw new Error('capture has no usable segments');
  const len = () => segs.reduce((n, s) => n + (s.b - s.a), 0);

  // Too long: drop middle segments (never the hook or the payoff), then trim the hook's start.
  while (len() + endCardSec > maxSec && segs.length > 2) segs.splice(Math.floor(segs.length / 2), 1);
  if (len() + endCardSec > maxSec) segs[0].a += len() + endCardSec - maxSec;
  // Too short: hold the payoff longer while there is footage, then hold the last frame.
  let tail = endCardSec;
  const short = minSec - (len() + endCardSec);
  if (short > 0) {
    const end = segs[segs.length - 1];
    const extra = Math.min(short, last - end.b);
    end.b += extra;
    tail += short - extra;
  }

  const entries = [];
  for (const s of segs) {
    let i = frameAt(frames, s.a), cursor = s.a;
    while (cursor < s.b - 1e-6) {
      const next = i + 1 < frames.length ? frames[i + 1].t : Infinity;
      const end = Math.min(next, s.b);
      const dur = end - cursor;
      if (dur > 1e-4) {
        const prev = entries[entries.length - 1];
        if (prev && prev.f === frames[i].f) prev.dur += dur; else entries.push({ f: frames[i].f, dur });
      }
      cursor = end;
      if (end === next) i++;
    }
  }
  const body = entries.reduce((n, e) => n + e.dur, 0);
  entries[entries.length - 1].dur += tail; // the end card sits on the frozen last frame
  // Whole frames at 30 fps.
  const total = Math.round((body + tail) * fps) / fps;
  return { entries, segments: segs, body, tail, total, endCardFrom: Math.round((total - endCardSec) * fps) / fps };
}

/** ffconcat text for the planned frames. */
export function concatList(framesDir, entries) {
  const q = p => `'${resolve(framesDir, p).replace(/\\/g, '/').replace(/'/g, "'\\''")}'`;
  const lines = ['ffconcat version 1.0'];
  for (const e of entries) lines.push(`file ${q(e.f)}`, `duration ${e.dur.toFixed(5)}`);
  lines.push(`file ${q(entries[entries.length - 1].f)}`); // the concat demuxer needs the last file twice to honour its duration
  return lines.join('\n') + '\n';
}

/** Cut rawDir (frames/ + capture.json) into outFile. Returns the plan. */
export function cutMaster(rawDir, outFile) {
  const cap = JSON.parse(readFileSync(join(rawDir, 'capture.json'), 'utf8'));
  const plan = planCut(cap);
  const list = join(rawDir, 'cut.ffconcat');
  writeFileSync(list, concatList(join(rawDir, 'frames'), plan.entries));
  writeFileSync(join(rawDir, 'cut.json'), JSON.stringify({ ...plan, entries: plan.entries.length }, null, 1));
  const r = run('ffmpeg', ['-y', '-hide_banner', '-loglevel', 'error',
    '-f', 'concat', '-safe', '0', '-i', list,
    '-f', 'lavfi', '-i', 'anullsrc=channel_layout=stereo:sample_rate=48000',
    '-vf', `fps=${CLIP.fps},scale=${CLIP.width}:${CLIP.height}:flags=lanczos:in_range=pc:out_range=tv,setsar=1,format=yuv420p`,
    '-map', '0:v:0', '-map', '1:a:0', '-t', plan.total.toFixed(3),
    ...CLIP.encode, outFile]);
  if (!r.ok) throw new Error(`ffmpeg cut failed for ${rawDir}:\n${r.stderr.trim()}`);
  return plan;
}

if (isMain(import.meta.url)) {
  const a = args();
  if (!a.raw || !a.out) { console.log('usage: node tools/clips/cut.mjs --raw <id>/raw --out <id>/master.mp4'); process.exit(1); }
  const plan = cutMaster(a.raw, a.out);
  console.log(`${a.out}: ${plan.total.toFixed(2)} s (${plan.segments.length} segments, end card from ${plan.endCardFrom.toFixed(2)} s)`);
}
