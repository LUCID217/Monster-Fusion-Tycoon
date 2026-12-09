// ============================================================================
// tools/clips/cut.mjs: one text-free master per capture (brief 060 step 4).
//
//   node tools/clips/cut.mjs --raw <id>/raw --out <id>/_master-no-text.mp4
//
// Brief 063: 8-12 s (config.json). The moment's recipe (recipes.mjs) picks windows of
// real footage: hook, action, payoff. They are joined with hard cuts; still stretches
// longer than idle.keepSec are cut down (waits, never the payoff hold). Nothing is sped
// up or slowed down. The last frame is held for the end card (~1.8 s).
// The sounds (sfx/synth.mjs, made by our own code) are mixed to the cut and normalised
// to about -14 LUFS (two-pass loudnorm).
// H.264 High, yuv420p (limited range: the screencast JPEGs are full range and are converted, or ffprobe reports yuvj420p), 30 fps, 1080×1920, -preset veryfast -crf 20, +faststart, AAC stereo 48 kHz.
// ============================================================================

import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { CLIP, args, run, isMain } from './lib.mjs';
import { recipeFor, idleIn, HATCH } from './recipes.mjs';
import { mixCues, writeWav } from './sfx/synth.mjs';

/** Index of the frame on screen at time t (the last frame that arrived at or before t). */
export function frameAt(frames, t) {
  let lo = 0, hi = frames.length - 1;
  if (t <= frames[0].t) return 0;
  while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (frames[mid].t <= t) lo = mid; else hi = mid - 1; }
  return lo;
}

/**
 * Plan the cut (brief 063): the moment's recipe picks windows of real footage, still
 * stretches longer than CLIP.idle.keepSec are cut down (never in the payoff), and the
 * total is fitted to CLIP.minSec-CLIP.maxSec including the end card. Pure (no ffmpeg),
 * so it can be tested.
 * Returns { entries: [{ f, dur }], segments, intervals, body, tail, total, endCardFrom, cues }.
 * cues: the sounds on the clip's own timeline [{ t, sfx, gain }].
 */
export function planCut(cap, { minSec = CLIP.minSec, maxSec = CLIP.maxSec, endCardSec = CLIP.endCardSec, fps = CLIP.fps, keepSec = CLIP.idle.keepSec } = {}) {
  const frames = cap.frames;
  if (!frames?.length) throw new Error('capture has no frames');
  const recipe = recipeFor(cap);
  const intervalsOf = ws => {
    const out = [];
    for (const w of ws) {
      let pieces = [{ a: w.a, b: w.b }];
      // Still stretches are cut in collapse windows; in the payoff only before collapseBefore (never its hold).
      const limit = w.payoff ? (w.collapseBefore ?? -Infinity) : (w.collapse ? Infinity : -Infinity);
      for (const idle of idleIn(recipe.act, w.a, w.b)) {
        if (idle.b - idle.a <= keepSec || idle.b > limit + 1e-6) continue;
        const cutA = idle.a + keepSec, cutB = idle.b >= w.b - 1e-6 ? w.b : idle.b - 0.04;
        if (cutB - cutA < 0.05) continue;
        pieces = pieces.flatMap(p => (cutB <= p.a || cutA >= p.b) ? [p] : [{ a: p.a, b: cutA }, { a: cutB, b: p.b }].filter(q => q.b - q.a > 1e-3));
      }
      out.push(...pieces.map(p => ({ ...p, label: w.label })));
    }
    return out;
  };
  const len = ivs => ivs.reduce((n, i) => n + (i.b - i.a), 0);

  let windows = recipe.windows.map(w => ({ ...w }));
  let ivs = intervalsOf(windows);
  // Too long: shorten the payoff hold down to its minimum, then drop the optional windows.
  const shrinkPayoff = () => {
    const pay = windows[windows.length - 1];
    if (len(ivs) + endCardSec > maxSec && pay.minB !== undefined) {
      pay.b = Math.max(pay.minB, pay.b - (len(ivs) + endCardSec - maxSec));
      ivs = intervalsOf(windows);
    }
  };
  shrinkPayoff();
  if (len(ivs) + endCardSec > maxSec && windows.some(w => w.optional)) {
    windows = recipe.windows.filter(w => !w.optional).map(w => ({ ...w }));
    ivs = intervalsOf(windows);
    shrinkPayoff();
  }
  const pay = windows[windows.length - 1];
  if (len(ivs) + endCardSec > maxSec + 1e-6) throw new Error(`${cap.moment}: ${(len(ivs) + endCardSec).toFixed(2)} s even at its shortest (limit ${maxSec} s)`);
  // Too short: hold the payoff longer while there is footage, then freeze the last frame.
  let tail = endCardSec;
  const short = minSec - (len(ivs) + endCardSec);
  if (short > 0) {
    const extra = Math.max(0, Math.min(short, (pay.maxB ?? pay.b) - pay.b));
    pay.b += extra;
    ivs = intervalsOf(windows);
    tail += Math.max(0, minSec - (len(ivs) + endCardSec));
  }

  const entries = [];
  const mapped = [];
  let out = 0;
  for (const s of ivs) {
    mapped.push({ ...s, out });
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
    out += s.b - s.a;
  }
  const body = entries.reduce((n, e) => n + e.dur, 0);
  entries[entries.length - 1].dur += tail; // the end card sits on the frozen last frame
  const total = Math.round((body + tail) * fps) / fps; // whole frames
  const endCardFrom = Math.round((total - endCardSec) * fps) / fps;

  // Sounds: the recipe's events that survive the cut, on the clip's clock, plus the title and end card.
  const toOut = t => { const m = mapped.find(x => t >= x.a - 1e-6 && t < x.b); return m ? m.out + (t - m.a) : null; };
  const cues = [{ t: 0, sfx: 'whoosh', gain: 1 }];
  for (const e of recipe.events) {
    const t = toOut(e.t);
    if (t !== null && t < endCardFrom - 0.05) cues.push({ t: +t.toFixed(3), sfx: e.sfx, gain: e.gain });
  }
  cues.push({ t: +endCardFrom.toFixed(3), sfx: 'chime', gain: 1 });
  cues.sort((x, y) => x.t - y.t);

  return { entries, segments: windows, intervals: mapped, body, tail, total, endCardFrom, cues, pictureLateSec: recipe.pictureLateSec ?? 0 };
}

/**
 * The first moment, after the blank card between egg and creature, where the last egg's
 * creature picture has appeared (brief 066): its ink (255 minus mean brightness in
 * CLIP.hatchPicture.box) back to inkShare of the settled picture's. Pure: inks is
 * [{ t, ink }] in time order, ending on the settled picture. null when it can't tell.
 */
export function pictureAppeared(inks, share = CLIP.hatchPicture.inkShare) {
  if (inks.length < 3) return null;
  const settled = inks[inks.length - 1].ink;
  if (!(settled > 5)) return null; // no picture to wait for (it never loaded): leave the hold as it was
  let low = 0;
  for (let i = 1; i < inks.length; i++) if (inks[i].ink < inks[low].ink) low = i;
  for (let i = low; i < inks.length; i++) if (inks[i].ink >= share * settled) return inks[i].t;
  return null;
}

/** Ink of each frame in [a, b] inside the hatch picture's box, from one ffmpeg run. */
function pictureInks(rawDir, frames, a, b) {
  const pick = frames.filter(f => f.t >= a && f.t <= b);
  if (pick.length < 3) return [];
  const list = join(rawDir, 'picture.ffconcat');
  writeFileSync(list, concatList(join(rawDir, 'frames'), pick.map(f => ({ f: f.f, dur: 1 / CLIP.fps }))));
  const { x, y, w, h } = CLIP.hatchPicture.box;
  const r = run('ffmpeg', ['-hide_banner', '-nostats', '-f', 'concat', '-safe', '0', '-i', list,
    '-vf', `crop=${w}:${h}:${x}:${y},signalstats,metadata=print:key=lavfi.signalstats.YAVG:file=-`, '-f', 'null', '-']);
  const ys = [...r.stdout.matchAll(/YAVG=([\d.]+)/g)].map(m => Number(m[1]));
  if (!r.ok || ys.length < pick.length) return [];
  return pick.map((f, i) => ({ t: f.t, ink: 255 - ys[i] }));
}

/**
 * Brief 066: for a hatch capture, set cap.pictureAt to when the last egg's creature picture
 * has appeared, so the payoff hold starts on it (recipes.mjs). Needs ffmpeg; other moments
 * and captures it can't read are returned unchanged.
 */
export function withPicture(cap, rawDir) {
  if (cap.moment !== 'hatch' || Number.isFinite(cap.pictureAt)) return cap;
  const eggs = cap.segments.filter(s => /^egg \d+$/.test(s.label));
  const last = eggs[eggs.length - 1];
  if (!last) return cap;
  // From the third tap (the hold and the wait after it are capture.mjs's fixed waits) to the end of the hold.
  const tap3 = last.b - HATCH.holdLast - HATCH.waitAfterTap;
  const t = pictureAppeared(pictureInks(rawDir, cap.frames, tap3 - 0.2, last.b));
  return t === null ? cap : { ...cap, pictureAt: t };
}

/** ffconcat text for the planned frames. */
export function concatList(framesDir, entries) {
  const q = p => `'${resolve(framesDir, p).replace(/\\/g, '/').replace(/'/g, "'\\''")}'`;
  const lines = ['ffconcat version 1.0'];
  for (const e of entries) lines.push(`file ${q(e.f)}`, `duration ${e.dur.toFixed(5)}`);
  lines.push(`file ${q(entries[entries.length - 1].f)}`); // the concat demuxer needs the last file twice to honour its duration
  return lines.join('\n') + '\n';
}

/** Two-pass loudness normalisation settings for ffmpeg's loudnorm (pass 1 measures). */
function loudnormFilter(wav) {
  const { lufs, truePeakDb } = CLIP.audio;
  const base = `loudnorm=I=${lufs}:TP=${truePeakDb}:LRA=11`;
  const r = run('ffmpeg', ['-hide_banner', '-nostats', '-i', wav, '-af', `${base}:print_format=json`, '-f', 'null', '-']);
  const m = /\{[\s\S]*?\}/.exec(r.stderr.slice(r.stderr.lastIndexOf('[Parsed_loudnorm')));
  if (!r.ok || !m) throw new Error(`loudnorm measure failed on ${wav}:\n${r.stderr.trim().slice(-600)}`);
  const j = JSON.parse(m[0]);
  return `${base}:measured_I=${j.input_i}:measured_TP=${j.input_tp}:measured_LRA=${j.input_lra}:measured_thresh=${j.input_thresh}:offset=${j.target_offset}:linear=true,aresample=${CLIP.audio.sampleRate}`;
}

/** Cut rawDir (frames/ + capture.json) into outFile, with the sound mix. Returns the plan. */
export function cutMaster(rawDir, outFile, cap = null) {
  cap = withPicture(cap ?? JSON.parse(readFileSync(join(rawDir, 'capture.json'), 'utf8')), rawDir);
  const plan = planCut(cap);
  const list = join(rawDir, 'cut.ffconcat');
  writeFileSync(list, concatList(join(rawDir, 'frames'), plan.entries));
  const wav = join(rawDir, 'sfx-mix.wav');
  writeWav(wav, mixCues(plan.cues, plan.total, CLIP.audio.sampleRate), CLIP.audio.sampleRate);
  writeFileSync(join(rawDir, 'cut.json'), JSON.stringify({ ...plan, entries: plan.entries.length }, null, 1));
  const r = run('ffmpeg', ['-y', '-hide_banner', '-loglevel', 'error',
    '-f', 'concat', '-safe', '0', '-i', list,
    '-i', wav,
    '-vf', `fps=${CLIP.fps},scale=${CLIP.width}:${CLIP.height}:flags=lanczos:in_range=pc:out_range=tv,setsar=1,format=yuv420p`,
    '-af', loudnormFilter(wav),
    '-map', '0:v:0', '-map', '1:a:0', '-t', plan.total.toFixed(3),
    ...CLIP.encode, outFile]);
  if (!r.ok) throw new Error(`ffmpeg cut failed for ${rawDir}:\n${r.stderr.trim()}`);
  return plan;
}

if (isMain(import.meta.url)) {
  const a = args();
  if (!a.raw || !a.out) { console.log('usage: node tools/clips/cut.mjs --raw <id>/raw --out <id>/_master-no-text.mp4'); process.exit(1); }
  const plan = cutMaster(a.raw, a.out);
  console.log(`${a.out}: ${plan.total.toFixed(2)} s (${plan.segments.length} segments, end card from ${plan.endCardFrom.toFixed(2)} s)`);
}
