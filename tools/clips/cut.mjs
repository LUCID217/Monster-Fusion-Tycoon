// ============================================================================
// tools/clips/cut.mjs: one text-free master per capture (briefs 060, 063, 087).
//
//   node tools/clips/cut.mjs --raw <id>/raw --out <id>/_master-no-text.mp4
//
// Brief 087 (the attention cut): the moment's recipe (recipes.mjs) picks pieces of real
// footage in order, each at its speed (1.3x for taps, cracks and reveal animations; 1x for
// holds, the fusion timer and the odds). planClip() lays them end to end, frames each piece
// on its action (the creature fills about 62% of the width at each reveal), and puts the
// attention beats on the clip's own clock: a punch-in on taps and presses, a rotation kick
// on cracks, a whip between eggs or rounds, a white flash and a rarity pop on each reveal,
// the end card. Every beat has its own sound (sfx/synth.mjs, made by our own code), kept on
// its real event after the speed-up and never pitched up.
// render.mjs draws each output frame (crop, zoom, kicks, flash, ring) in Chromium; ffmpeg
// encodes them with the sound mix normalised to about -14 LUFS.
// H.264 High, yuv420p (limited range), 30 fps, 1080×1920, -preset veryfast -crf 20, +faststart, AAC stereo 48 kHz.
// ============================================================================

import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { CLIP, CONFIG, args, run, isMain } from './lib.mjs';
import { recipeFor, popFor } from './recipes.mjs';
import { mixCues, writeWav, RISER_SEC } from './sfx/synth.mjs';

const VW = CONFIG.capture.viewport.width, VH = CONFIG.capture.viewport.height;
const ASPECT = CLIP.height / CLIP.width;

/** Index of the frame on screen at time t (the last frame that arrived at or before t). */
export function frameAt(frames, t) {
  let lo = 0, hi = frames.length - 1;
  if (t <= frames[0].t) return 0;
  while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (frames[mid].t <= t) lo = mid; else hi = mid - 1; }
  return lo;
}

/**
 * The crop for a piece, in the capture's CSS px ({ x, y, w, h }, 9:16), pure.
 * creature: the picture fills CONFIG.zoom.creatureShare of the width, the anchor's centre at
 *           CONFIG.zoom.creatureY of the height (clear of the hook band and the pill);
 * action:   the anchor fills CONFIG.zoom.actionShare of the width or height, centred.
 * Kept inside the screen when it fits.
 */
export function cropFor(piece, zoom = CLIP.zoom) {
  const A = piece.anchor;
  let w;
  if (piece.mode === 'creature') w = piece.art.w / zoom.creatureShare;
  else w = Math.max(A.w / zoom.actionShare, (A.h / zoom.actionShare) / ASPECT);
  w = Math.min(w, VW, VH / ASPECT);
  const h = w * ASPECT;
  const cx = A.x + A.w / 2, cy = A.y + A.h / 2;
  let x = cx - w / 2;
  let y = piece.mode === 'creature' ? cy - zoom.creatureY * h : cy - h / 2;
  x = Math.min(Math.max(0, x), VW - w);
  y = Math.min(Math.max(0, y), VH - h);
  return { x: +x.toFixed(2), y: +y.toFixed(2), w: +w.toFixed(2), h: +h.toFixed(2) };
}

/** A box (CSS px) in clip pixels under a crop. */
export function toClip(box, crop) {
  const k = CLIP.width / crop.w;
  return { x: (box.x - crop.x) * k, y: (box.y - crop.y) * k, w: box.w * k, h: box.h * k };
}

/** The visual of one output frame: punch scale, rotation, whip slide and blur, flash, ring (pure). */
function beatState(t, beats, fps = CLIP.fps) {
  const B = CLIP.beats;
  const s = { scale: 1, rot: 0, dx: 0, blur: 0, flash: 0, ring: null };
  for (const b of beats) {
    const k = Math.round((t - b.t) * fps); // frames since the beat
    if (b.visual === 'punch' || b.visual === 'flash') {
      const n = B.punch.frames, peak = b.punchScale ?? B.punch.scale;
      if (k >= 0 && k < n) { const amp = k < 2 ? [0.65, 1][k] : (1 - (k - 1) / (n - 1)) ** 1.5; s.scale *= 1 + (peak - 1) * amp; }
    }
    if (b.visual === 'flash' && k >= 0 && k < B.flash.frames) s.flash = Math.max(s.flash, B.flash.opacity * (k === 0 ? 1 : 0.45));
    if (b.visual === 'rotate') {
      const n = B.rotate.frames;
      if (k >= 0 && k < n) s.rot += (b.dir || 1) * B.rotate.deg * Math.sin(Math.PI * (k + 1) / (n + 1));
    }
    if (b.visual === 'whip') {
      const half = B.whip.frames / 2;
      if (k >= -half && k < 0) { const u = (k + half + 1) / half; s.dx = -0.38 * u * u; s.blur = B.whip.blurPx * u; }
      else if (k >= 0 && k < half) { const u = 1 - k / half; s.dx = 0.38 * u * u; s.blur = B.whip.blurPx * u; }
    }
    if (b.visual === 'flash' && b.pop && k >= 0 && k < B.pop.frames) {
      const u = k / (B.pop.frames - 1);
      s.ring = { color: b.ringColor, u, from: B.pop.ringFrom, to: B.pop.ringTo, box: b.artBox };
    }
  }
  // A rotation needs a little more zoom so the corners stay filled.
  if (s.rot) { const r = Math.abs(s.rot) * Math.PI / 180; s.scale *= Math.cos(r) + ASPECT * Math.sin(r); }
  return s;
}

/**
 * Plan the clip (brief 087). Pure (no ffmpeg, no browser), so it can be tested.
 * Returns { pieces, total, endCardFrom, frames: [{ src, crop, ...beatState }], beats, cues,
 *           reveals: [{ t, share, box, rarity, isNew, pop }], pops, flashes, maxSpeed }.
 * Times on the clip's own clock unless they say capture clock.
 */
export function planClip(cap, { fps = CLIP.fps } = {}) {
  const frames = cap.frames;
  if (!frames?.length) throw new Error('capture has no frames');
  const recipe = recipeFor(cap);
  // 1. Pieces end to end, each with its crop.
  let out = 0;
  const pieces = recipe.pieces.map(p => {
    const q = { ...p, out0: out, crop: cropFor(p) };
    out += (p.b - p.a) / p.speed;
    q.out1 = out;
    return q;
  });
  const body = Math.round(out * fps) / fps;
  const total = Math.round((body + CLIP.endCardSec) * fps) / fps;
  const endCardFrom = +(total - CLIP.endCardSec).toFixed(4);
  const toOut = t => {
    for (const p of pieces) if (t >= p.a - 1e-6 && t <= p.b + 1e-6) return p.out0 + (t - p.a) / p.speed;
    return null;
  };
  const pieceAtOut = t => pieces.find(p => t >= p.out0 - 1e-9 && t < p.out1) ?? pieces[pieces.length - 1];

  // 2. Beats on the clip's clock: the recipe's (dropped if their footage was cut), a whip at
  //    every change of group, and the end card.
  const beats = [];
  const cues = [];
  for (const b of recipe.beats) {
    const t = toOut(b.t);
    if (t === null || t >= endCardFrom - 0.05) continue;
    if (b.riser) { cues.push({ t: +Math.max(0, t - RISER_SEC).toFixed(3), sfx: 'riser', gain: t - RISER_SEC < 0 ? 0 : 0.8 }); continue; }
    const p = pieceAtOut(Math.min(t + 1e-4, body - 1e-4));
    const beat = { ...b, t: +t.toFixed(4) };
    if (b.visual === 'flash') {
      beat.punchScale = { big: CLIP.beats.punch.scale, small: 1.1, none: 1.06 }[b.level] ?? 1.06;
      beat.artBox = p.art ? toClip(p.art, p.crop) : null;
      beat.ringColor = b.pop ? (b.pop.kind === 'new' ? '#FFD23F' : CLIP.rarity.colors[b.rarity] || '#FFD23F') : null;
    }
    beats.push(beat);
  }
  for (let i = 1; i < pieces.length; i++) {
    // (not where the footage already has a whip, such as a Dex page turn, within 0.1 s)
    if (pieces[i].group !== pieces[i - 1].group && !beats.some(b => b.visual === 'whip' && Math.abs(b.t - pieces[i].out0) < 0.1)) beats.push({ t: +pieces[i].out0.toFixed(4), visual: 'whip', sfx: [['whoosh', 0.9]] });
  }
  beats.push({ t: endCardFrom, visual: 'endcard', sfx: [['chime', 1]] });
  beats.sort((x, y) => x.t - y.t);
  for (const b of beats) for (const [sfx, gain] of b.sfx) if (gain > 0) cues.push({ t: +b.t.toFixed(3), sfx, gain });
  cues.sort((x, y) => x.t - y.t);

  // 3. Every output frame: the source frame, the crop and the beat state. The end card sits on the last gameplay frame.
  const outFrames = [];
  const nBody = Math.round(body * fps), nAll = Math.round(total * fps);
  for (let i = 0; i < nAll; i++) {
    const t = Math.min(i, nBody - 1) / fps;
    const p = pieceAtOut(t + 1e-6);
    const tc = p.a + (t - p.out0) * p.speed;
    const st = i < nBody ? beatState(i / fps, beats, fps) : { scale: 1, rot: 0, dx: 0, blur: 0, flash: 0, ring: null };
    outFrames.push({ src: frames[frameAt(frames, tc)].f, crop: p.crop, ...st, art: p.art ? toClip(p.art, p.crop) : null, revealed: null, piece: p.label });
  }

  // 4. Reveals: when each picture is on screen and how wide it is in the clip.
  const reveals = recipe.reveals.map(r => {
    const t = toOut(r.t);
    if (t === null) return null;
    const p = pieceAtOut(t + 1e-4);
    const box = toClip(r.box, p.crop);
    return { t: +t.toFixed(3), share: +(box.w / CLIP.width).toFixed(3), box, rarity: r.rarity, isNew: r.isNew, name: r.name, label: r.label, pop: popFor(r) };
  }).filter(Boolean);
  // The picture counts as on screen from its reveal to the end of its group.
  for (const r of reveals) {
    const groupEnd = Math.max(...pieces.filter(p => p.group === r.label).map(p => p.out1));
    for (let i = 0; i < outFrames.length; i++) if (i / fps >= r.t - 1e-6 && i / fps < Math.min(groupEnd, endCardFrom)) outFrames[i].revealed = r.label;
  }
  // A pop stays at most beats.pop.textSec, and never past its own creature (the next cut).
  const pops = beats.filter(b => b.visual === 'flash' && b.pop).map(b => {
    const p = pieceAtOut(b.t + 1e-4);
    const groupEnd = Math.max(...pieces.filter(q => q.group === p.group).map(q => q.out1));
    return { t: b.t, until: +Math.min(b.t + CLIP.beats.pop.textSec, groupEnd, endCardFrom).toFixed(4), kind: b.pop.kind, isNew: b.pop.isNew };
  });
  const flashes = beats.filter(b => b.visual === 'flash').map(b => b.t);
  return {
    moment: cap.moment, pieces, body, total, endCardFrom, frames: outFrames, beats, cues, reveals, pops, flashes,
    maxSpeed: Math.max(...pieces.map(p => p.speed)),
    holdBeforeEnd: reveals.length ? +(endCardFrom - reveals[reveals.length - 1].t).toFixed(3) : null,
  };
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

/** The plan as written to cut.json (no per-frame list, which is long). */
export const planSummary = plan => ({ ...plan, frames: plan.frames.length, pieces: plan.pieces.map(({ anchor, art, ...p }) => p) });

/**
 * Cut rawDir (frames/ + capture.json) into outFile: plan, draw the frames (render.mjs, in
 * the given browser), mix the sounds, encode. Returns the plan.
 */
export async function cutMaster(rawDir, outFile, browser, cap = null) {
  const { renderFrames } = await import('./render.mjs');
  cap = cap ?? JSON.parse(readFileSync(join(rawDir, 'capture.json'), 'utf8'));
  const plan = planClip(cap);
  const outDir = join(rawDir, 'out');
  rmSync(outDir, { recursive: true, force: true }); // drawn frames are a by-product of this cut, redrawn every time
  mkdirSync(outDir, { recursive: true });
  await renderFrames(browser, join(rawDir, 'frames'), plan.frames, outDir);
  const wav = join(rawDir, 'sfx-mix.wav');
  writeWav(wav, mixCues(plan.cues, plan.total, CLIP.audio.sampleRate), CLIP.audio.sampleRate);
  writeFileSync(join(rawDir, 'cut.json'), JSON.stringify(planSummary(plan), null, 1));
  const r = run('ffmpeg', ['-y', '-hide_banner', '-loglevel', 'error',
    '-framerate', String(CLIP.fps), '-i', join(outDir, '%05d.jpg'),
    '-i', wav,
    '-vf', `scale=${CLIP.width}:${CLIP.height}:in_range=pc:out_range=tv,setsar=1,format=yuv420p`,
    '-af', loudnormFilter(wav),
    '-map', '0:v:0', '-map', '1:a:0', '-t', plan.total.toFixed(3),
    ...CLIP.encode, outFile]);
  if (!r.ok) throw new Error(`ffmpeg cut failed for ${rawDir}:\n${r.stderr.trim()}`);
  if (readdirSync(outDir).length !== plan.frames.length) throw new Error(`${rawDir}: drew ${readdirSync(outDir).length} frames, planned ${plan.frames.length}`);
  return plan;
}

if (isMain(import.meta.url)) {
  const a = args();
  if (!a.raw || !a.out) { console.log('usage: node tools/clips/cut.mjs --raw <id>/raw --out <id>/_master-no-text.mp4'); process.exit(1); }
  const { playwright } = await import('./lib.mjs');
  const browser = await playwright().chromium.launch();
  try {
    const plan = await cutMaster(a.raw, a.out, browser);
    console.log(`${a.out}: ${plan.total.toFixed(2)} s (${plan.pieces.length} pieces, ${plan.beats.length} beats, end card from ${plan.endCardFrom.toFixed(2)} s)`);
  } finally { await browser.close(); }
}
