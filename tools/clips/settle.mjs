// ============================================================================
// tools/clips/settle.mjs: when each captured reveal has settled (brief 098).
//
//   node tools/clips/settle.mjs --raw <id>/raw
//
// The game pops a revealed creature in (it fades and grows; the den even redraws it once or
// twice), so "the picture is on screen" is up to 1.5 s before it is sharp. This compares each
// frame's picture box with the reveal's last frame and writes, per event in capture.json,
// settledAt: the first frame from which the picture no longer changes (frame clock).
// The cut starts each reveal just before it, and the self-check counts sharp time from it.
// ============================================================================

import { readFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { CONFIG, args, isMain } from './lib.mjs';

const N = 96;                 // the picture box is compared at N x N grey pixels
const BLANK = 235;            // mean grey of the egg's box over which the egg has gone (a white card; a full egg is far darker)
const SAME = 1.0;             // mean difference (0-255) under which two frames show the same picture
const MOVING = 48;            // a pixel of the picture box moving this much (0-255) from one frame to the next: the picture is visibly moving

/** The picture box of one frame as N x N grey bytes. */
function grabFile(file, box, width) {
  const k = width / CONFIG.capture.viewport.width;
  const crop = `crop=${Math.floor(box.w * k)}:${Math.floor(box.h * k)}:${Math.ceil(box.x * k)}:${Math.ceil(box.y * k)},scale=${N}:${N}:flags=area,format=gray`;
  const r = spawnSync('ffmpeg', ['-loglevel', 'error', '-i', file, '-vf', crop, '-f', 'rawvideo', '-'], { maxBuffer: 1 << 20, windowsHide: true });
  if (r.status !== 0 || r.stdout.length !== N * N) throw new Error(`could not read ${file}: ${r.stderr}`);
  return r.stdout;
}

/** The same, read once per picture: stepped frames with the same hash are the same pixels. */
const seen = new Map();
function grab(file, box, width, hash = null) {
  if (!hash) return grabFile(file, box, width);
  const key = `${hash}:${box.x},${box.y},${box.w},${box.h}`;
  if (!seen.has(key)) { if (seen.size > 4000) seen.clear(); seen.set(key, grabFile(file, box, width)); }
  return seen.get(key);
}

/** First index from which every later difference is at most `same` (pure). */
export function settleIndex(diffs, same = SAME) {
  let i = diffs.length;
  while (i > 0 && diffs[i - 1] <= same) i--;
  return i;
}

/**
 * Where a reveal's last run-in starts (pure). The live den can play a fusion reveal's fade-in two or three
 * times over (the card goes blank and comes in again). diffs: each frame's distance from the settled picture;
 * settle: settleIndex(diffs). Returns the index of the frame the last run starts from (its blankest frame).
 */
export function lastRunIndex(diffs, settle = settleIndex(diffs)) {
  let i = Math.min(settle, diffs.length - 1);
  while (i > 0 && diffs[i - 1] >= diffs[i]) i--;
  return i;
}

/** Adds settledAt to every reveal event of cap (frames in rawDir/frames). Returns true when anything was added. */
export function addSettled(cap, rawDir) {
  let added = false;
  const width = cap.viewport.width * cap.viewport.deviceScaleFactor;
  for (const e of cap.events || []) {
    const fusion = e.fuseAt !== undefined;
    if (!e.artAt || !e.boxes?.art || (e.settledAt && (!fusion || e.popAt))) continue;
    const end = (e.doneAt ?? e.endAt) - 0.05;
    const inside = cap.frames.filter((f, i) => f.t <= end && (cap.frames[i + 1]?.t ?? Infinity) > e.artAt);
    const ref = grab(join(rawDir, 'frames', inside[inside.length - 1].f), e.boxes.art, width, inside[inside.length - 1].h);
    const diffs = inside.map(f => {
      const g = grab(join(rawDir, 'frames', f.f), e.boxes.art, width, f.h);
      let s = 0;
      for (let i = 0; i < g.length; i++) s += Math.abs(g[i] - ref[i]);
      return s / g.length;
    });
    const si = settleIndex(diffs);
    e.settledAt = Math.max(e.artAt, inside[si].t);
    // A fusion reveal (calm profile): popAt is where its last run-in is visibly moving: from the last time the card
    // went blank, the first frame in which some pixel of the picture moves by MOVING or more.
    if (fusion) {
      const pix = k => grab(join(rawDir, 'frames', inside[k].f), e.boxes.art, width, inside[k].h);
      const step = k => { const a = pix(k), b = pix(k - 1); let m = 0; for (let i = 0; i < a.length; i++) m = Math.max(m, Math.abs(a[i] - b[i])); return m; };
      let k = Math.max(1, lastRunIndex(diffs, si) + 1);
      while (k < si && step(k) < MOVING) k++;
      e.popAt = Math.min(e.settledAt, Math.max(e.artAt, inside[k].t));
    }
    // A hatch: the egg leaves a blank card for a moment before the creature pops in. eggGoneAt: the first such frame.
    if (e.taps?.length && e.boxes.egg) {
      const gone = cap.frames.filter(f => f.t > e.taps[e.taps.length - 1] && f.t <= e.artAt + 0.1).find(f => {
        const g = grab(join(rawDir, 'frames', f.f), e.boxes.egg, width, f.h), mean = g.reduce((s, v) => s + v, 0) / g.length;
        return mean > BLANK;
      });
      e.eggGoneAt = gone?.t ?? e.revealAt;
    }
    added = true;
  }
  return added;
}

/** Read capture.json, measure if needed, write it back. Returns the capture. */
export function settleCapture(rawDir, cap = null) {
  const file = join(rawDir, 'capture.json');
  cap = cap ?? JSON.parse(readFileSync(file, 'utf8'));
  if (addSettled(cap, rawDir)) writeFileSync(file, JSON.stringify(cap, null, 1));
  return cap;
}

if (isMain(import.meta.url)) {
  const a = args();
  if (!a.raw) { console.log('usage: node tools/clips/settle.mjs --raw <id>/raw'); process.exit(1); }
  for (const e of settleCapture(a.raw).events) if (e.settledAt) console.log(`${e.label}: settled ${(e.settledAt - e.artAt).toFixed(2)} s after its picture appeared`);
}
